import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {devNull, tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {analyzeArchitecture, checkArchitecture} from './check-architecture.mjs';

const cli = fileURLToPath(new URL('./architecture-diff.mjs', import.meta.url));
const draft = 'src/zeta/official-draft.js';
const hover = 'src/zeta/official-hover.js';
const old = 'src/zeta/old draft.js';
const publish = 'globalThis.ZetaOfficialDraft = {};';
const read = 'globalThis.ZetaOfficialDraft;';
const manifest = 'extension/manifest.json';

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'architecture diff '));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
  env.GIT_CONFIG_GLOBAL = devNull;
  env.GIT_CONFIG_NOSYSTEM = '1';
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
    ...args], {cwd, env, encoding: 'utf8'}).trim();
  git('init', '-q', '--template=');
  for (const dir of ['src/zeta', 'extension', 'scripts']) mkdirSync(join(cwd, dir), {recursive: true});
  function write(path, content) {
    writeFileSync(join(cwd, path), content);
  }
  function commit(files, scripts = [draft, hover]) {
    write(manifest, JSON.stringify({content_scripts: [{js: scripts}]}));
    for (const [path, content] of Object.entries(files)) write(path, content);
    git('add', '.');
    git('commit', '-qm', 'snapshot');
    return git('rev-parse', 'HEAD');
  }
  function run(...args) {
    const result = spawnSync(process.execPath, [cli, ...args], {cwd, env, encoding: 'utf8'});
    assert.ifError(result.error);
    return result;
  }
  function compare(...args) {
    const result = run(...args);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  }
  function unavailable(...args) {
    const result = run(...args);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /비교 불가/);
    assert.doesNotMatch(result.stdout, /추가 참조|삭제 참조/);
    return result.stderr;
  }
  return {git, write, commit, compare, unavailable};
}

test('one analyzer resolves unregistered historical modules and retains absolute violations', () => {
  const files = new Map([[hover, read + "require('./old draft.js');"], [old, publish]]);
  const analysis = analyzeArchitecture(files, [old, hover]);
  assert.deepEqual(analysis.dependencies.get(hover), new Set([old]));
  assert.match(analysis.errors[0], /역할/);
  assert.deepEqual(analysis.errors, checkArchitecture(files, [old, hover]));
  const forbidden = new Map([[draft, 'globalThis.ZetaOfficialHover;'], [hover, 'globalThis.ZetaOfficialHover = {};']]);
  assert.deepEqual(analyzeArchitecture(forbidden, []).dependencies.get(draft), new Set([hover]));
  assert.match(checkArchitecture(forbidden, [])[0], /역방향 의존/);
});

test('PR comparison tracks classic this even when a sibling dependency is forbidden', t => {
  const {commit, compare} = fixture(t);
  const cheek = 'src/zeta/official-cheek.js', hair = 'src/zeta/official-hair.js';
  const files = {[cheek]: 'globalThis.ZetaOfficialCheek = {};', [hair]: ''};
  const base = commit(files, [cheek, hair]);
  files[hair] = '(() => { const {ZetaOfficialCheek} = this; })();';
  const target = commit(files, [cheek, hair]);
  assert.ok(compare(base, target).includes('추가 참조 (1)\n  ' + hair + ' → ' + cheek));
  files[hair] = 'globalThis.ZetaOfficialCheek;';
  const equivalent = commit(files, [cheek, hair]);
  assert.ok(compare(target, equivalent).includes('추가 참조 (0)\n삭제 참조 (0)'));
});

test('a forbidden store-to-session edge remains comparable and fails the absolute check', t => {
  const {commit, compare} = fixture(t);
  const store = 'src/zeta/official-calibration-store.js';
  const session = 'src/zeta/official-calibration.js';
  const scripts = [session, store];
  const files = {[session]: 'globalThis.ZetaOfficialCalibration = {};', [store]: ''};
  const base = commit(files, scripts);
  files[store] = 'globalThis.ZetaOfficialCalibration;';
  const target = commit(files, scripts);
  assert.ok(compare(base, target).includes('추가 참조 (1)\n  ' + store + ' → ' + session));
  const errors = checkArchitecture(new Map(Object.entries(files)), scripts);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /official-calibration-store\.js:1 역방향 의존 infrastructure → application .*official-calibration\.js/);
});

test('committed trees only, same source, moved lines and repeated reads of an allowed API', t => {
  const {git, write, commit, compare} = fixture(t);
  const base = commit({[draft]: publish, [hover]: '', 'src/zeta/ignored.test.cjs': 'invalid(',
    'scripts/check-architecture.mjs': 'throw new Error("must never run");'});
  const added = commit({[hover]: read + read + "require('./official-draft.js');"});
  const moved = commit({[hover]: '\n\n' + read + 'function selectFace() {}'});
  write(hover, 'invalid(');
  write(manifest, '{}');
  const before = git('status', '--porcelain');
  const same = compare(base, base);
  assert.match(same, /추가 참조 \(0\)/);
  assert.match(same, /삭제 참조 \(0\)/);
  assert.ok(!same.includes(hover));
  const forward = compare(base, added);
  assert.ok(forward.includes(base) && forward.includes(added));
  assert.ok(forward.includes('추가 참조 (1)\n  ' + hover + ' → ' + draft));
  assert.match(forward, /삭제 참조 \(0\)/);
  const reverse = compare(added, base);
  assert.ok(reverse.includes('삭제 참조 (1)\n  ' + hover + ' → ' + draft));
  const unchanged = compare(added, moved);
  assert.match(unchanged, /추가 참조 \(0\)/);
  assert.match(unchanged, /삭제 참조 \(0\)/);
  assert.ok(unchanged.includes('직접 참조가 그대로인 수정 파일 (1)\n  ' + hover));
  assert.equal(git('status', '--porcelain'), before);
  assert.equal(git('rev-parse', 'HEAD'), moved);
});

test('a moved provider changes the edge of an untouched consumer', t => {
  const {git, commit, compare} = fixture(t);
  const base = commit({[old]: publish, [hover]: read}, [old, hover]);
  git('mv', old, draft);
  const target = commit({});
  const output = compare(base, target);
  assert.ok(output.includes('삭제 모듈 (1)\n  ' + old));
  assert.ok(output.includes('추가 모듈 (1)\n  ' + draft));
  assert.ok(output.includes('삭제 참조 (1)\n  ' + hover + ' → ' + old));
  assert.ok(output.includes('추가 참조 (1)\n  ' + hover + ' → ' + draft));
});

test('bad inputs, missing history and incomplete graphs never produce an empty report', t => {
  const {git, commit, unavailable} = fixture(t);
  const base = commit({[draft]: publish, [hover]: ''});
  unavailable(base);
  for (const bad of ['HEAD', base.slice(0, 8), '0'.repeat(40), git('rev-parse', 'HEAD^{tree}')]) {
    unavailable(bad, base);
  }
  const missing = commit({[hover]: 'ZetaOfficialMissing;'});
  assert.match(unavailable(base, missing), /ZetaOfficialMissing/);
  const syntax = commit({[hover]: 'invalid('});
  assert.ok(unavailable(syntax, base).includes(hover));
  const broken = commit({[hover]: ''}, ['src/missing.js']);
  assert.match(unavailable(base, broken), /missing.js/);
});

test('PR comparison verifies checkout and its first parent, local comparison accepts other commits', t => {
  const {git, commit, compare, unavailable} = fixture(t);
  const root = commit({[draft]: publish, [hover]: ''});
  const base = commit({[hover]: '// base'});
  const head = commit({[hover]: read});
  const merge = git('commit-tree', 'HEAD^{tree}', '-p', base, '-p', head, '-m', 'test merge');
  git('update-ref', 'HEAD', merge);
  assert.match(compare('--pr', base, merge), /추가 참조 \(1\)/);
  assert.match(unavailable('--pr', head, merge), /첫 부모/);
  assert.match(unavailable('--pr', base, head), /HEAD/);
  assert.match(compare(root, head), /추가 참조 \(1\)/);
});
