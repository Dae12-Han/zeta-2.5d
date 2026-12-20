import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, posix} from 'node:path';
import {fileURLToPath} from 'node:url';
import {checkArchitecture} from './check-architecture.mjs';

const math = 'src/zeta/official-touch-math.js';
const hair = 'src/zeta/official-hair.js';
const cheek = 'src/zeta/official-cheek.js';
const view = 'src/zeta/official-cheek-view.js';
const player = 'src/zeta/official-player.js';
const geometry = 'src/character/face-geometry.mjs';
const zones = 'src/character/official-zones.mjs';
const check = (files, scripts = []) => checkArchitecture(new Map(Object.entries(files)), scripts);

test('the CLI reports violations even when launched through a linked directory', t => {
  const dir = mkdtempSync(join(tmpdir(), 'architecture test '));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const scripts = join(dir, 'scripts');
  mkdirSync(scripts);
  mkdirSync(join(dir, 'src/zeta'), {recursive: true});
  mkdirSync(join(dir, 'extension'));
  writeFileSync(join(dir, cheek), 'document.body;');
  writeFileSync(join(dir, 'extension/manifest.json'), JSON.stringify({content_scripts: [{js: [cheek]}]}));
  copyFileSync(new URL('./check-architecture.mjs', import.meta.url), join(scripts, 'check-architecture.mjs'));
  symlinkSync(fileURLToPath(new URL('../node_modules', import.meta.url)), join(dir, 'node_modules'), 'junction');
  symlinkSync(scripts, join(dir, 'linked scripts'), 'junction');

  const run = () => spawnSync(process.execPath, [join(dir, 'linked scripts/check-architecture.mjs')], {encoding: 'utf8'});
  const environment = run();
  assert.ifError(environment.error);
  assert.equal(environment.status, 1, environment.stderr);
  assert.match(environment.stderr, /official-cheek\.js:1 .*document/);

  writeFileSync(join(dir, cheek), '');
  writeFileSync(join(dir, hair), "\nrequire('./official-cheek.js');");
  const sibling = run();
  assert.equal(sibling.status, 1, sibling.stderr);
  assert.match(sibling.stderr, /official-hair\.js:2 역방향 의존 application → application .*official-cheek\.js/);

  writeFileSync(join(dir, hair), '');
  const clean = run();
  assert.equal(clean.status, 0, clean.stderr);
});

// Each row uses a different source and target even within one role.
// No frame, ordering or cycle errors can stand in for a forbidden dependency.
const targets = {
  domain: math,
  application: cheek,
  adapters: 'src/zeta/official-toggle-view.js',
  infrastructure: 'src/zeta/official-detector-client.js',
  bootstrap: 'src/character/detect.mjs',
};
for (const [role, source, allowed] of [
  ['domain', 'src/zeta/official-draft.js', ['domain']],
  ['application', hair, ['domain']],
  ['adapters', 'src/zeta/official-hover.js', ['domain', 'application', 'adapters']],
  ['infrastructure', 'src/zeta/official-player-dom.js', ['domain', 'infrastructure']],
  ['bootstrap', player, ['domain', 'application', 'adapters', 'infrastructure']],
]) {
  test(role + ' checks all five dependency directions', () => {
    for (const [targetRole, target] of Object.entries(targets)) {
      const path = posix.relative(posix.dirname(source), target);
      const errors = check({[source]: "\nrequire('./" + path + "');", [target]: ''});
      const direction = role + ' → ' + targetRole;
      if (allowed.includes(targetRole)) {
        assert.deepEqual(errors, [], direction);
      } else {
        assert.equal(errors.length, 1, direction);
        assert.ok(errors[0].startsWith(source + ':2 역방향 의존 ' + direction), errors[0]);
        assert.ok(errors[0].includes(target), errors[0]);
      }
    }
  });
}

test('domain and application ignore local names, comments and data but reject environment access', () => {
  const data = '// chrome.storage\nconst info = {document: "window"}; info.document;';
  for (const file of [math, cheek]) {
    assert.deepEqual(check({[file]: data + 'function read(document) { return document.body; }'}), []);
    for (const code of ['document.body', 'chrome?.storage', 'window.location', 'globalThis["document"]',
      'const {chrome} = globalThis', 'fetch("/")', 'const x = `value ${document.title}`']) {
      const errors = check({[file]: data + '\n' + code});
      assert.equal(errors.length, 1, code);
      assert.ok(errors[0].startsWith(file + ':3 '), errors[0]);
      assert.match(errors[0], /인자로 전달/);
    }
  }
  assert.deepEqual(check({[view]: 'document.createElement("canvas")'}), []);
});

test('local bindings and object keys do not hide real global references elsewhere', () => {
  const fn = 'function move(history = [], {document}) { return {history, document}; }';
  assert.deepEqual(check({[cheek]: fn}), []);
  const errors = check({[cheek]: fn + '\nhistory.back(); const x = {document};'});
  assert.equal(errors.length, 2);
  assert.match(errors[0], /:2 .*history/);
  assert.match(errors[1], /:2 .*document/);
});

test('gesture policies receive viewport measurements and time from their caller', () => {
  for (const name of ['devicePixelRatio', 'innerWidth', 'innerHeight', 'performance', 'ResizeObserver']) {
    const errors = check({[cheek]: `const read = () => ${name}`});
    assert.match(errors[0], new RegExp(`official-cheek.js:1 .*${name}`));
  }
  assert.deepEqual(check({
    [cheek]: 'function snap(x, devicePixelRatio) { return x * devicePixelRatio; }',
    [view]: 'const viewport = [innerWidth, innerHeight, devicePixelRatio, performance.now()];',
  }), []);
});

test('the detector frame cannot use a global published only in player content scripts', () => {
  const detector = 'src/character/detect.mjs';
  const model = 'src/character/face-auto.mjs';
  const input = 'src/zeta/official-input.js';
  const api = 'globalThis.ZetaOfficialInput = {}';
  const files = {
    [input]: api,
    [player]: 'globalThis.ZetaOfficialInput',
    [detector]: "import './face-auto.mjs'",
    [model]: '',
  };
  const scripts = [input, player];
  assert.deepEqual(check(files, scripts), []);
  for (const file of [detector, model]) {
    const errors = check({...files, [file]: 'const {ZetaOfficialInput} = window'}, scripts);
    assert.equal(errors.length, 1);
    assert.ok(errors[0].startsWith(file + ':1 '));
    assert.match(errors[0], /ZetaOfficialInput.*프레임/);
  }
  assert.deepEqual(check({
    [detector]: "import './face-auto.mjs'; globalThis.ZetaOfficialLocal",
    [model]: 'globalThis.ZetaOfficialLocal = {}',
  }), []);
});

test('lazy detector modules and their imports still execute in the detector frame', () => {
  const detector = 'src/character/detect.mjs';
  const model = 'src/character/face-auto.mjs';
  const input = 'src/zeta/official-input.js';
  const files = {
    [detector]: "const model = await import('./face-auto.mjs')",
    [model]: "import './face-geometry.mjs'; globalThis.ZetaOfficialGeometry",
    [geometry]: 'globalThis.ZetaOfficialGeometry = {}',
    [input]: 'globalThis.ZetaOfficialInput = {}',
  };
  assert.deepEqual(check(files, [input]), []);
  for (const file of [model, geometry]) {
    const errors = check({...files, [file]: files[file] + '; globalThis.ZetaOfficialInput'}, [input]);
    assert.ok(errors.some(message => message.startsWith(file + ':1 ') && /ZetaOfficialInput.*프레임/.test(message)));
  }
  const early = "globalThis.ZetaOfficialGeometry; import('./face-auto.mjs')";
  assert.match(check({...files, [detector]: early}, [input])[0], /ZetaOfficialGeometry.*프레임/);
});

test('static import, re-export, dynamic import and require respect ownership', () => {
  for (const code of [
    "import '../zeta/official-cheek-view.js'",
    "export * from '../zeta/official-cheek-view.js'",
    "import('../zeta/official-cheek-view.js')",
    "require('../zeta/official-cheek-view.js')",
  ]) {
    const errors = check({[geometry]: '\n' + code, [view]: ''});
    assert.equal(errors.length, 1, code);
    assert.match(errors[0], /face-geometry\.mjs:2 역방향 의존 domain → adapters .*official-cheek-view\.js/);
  }
  assert.match(check({[view]: "require('./official-player.js')", [player]: ''})[0], /역방향/);
  assert.match(check({[view]: 'import(target)'})[0], /문자열/);
  assert.match(check({[geometry]: "import 'node:fs'"})[0], /상대 경로/);
  assert.match(check({'src/new.js': ''})[0], /src\/new\.js:1 .*역할/);
});

test('constant template paths resolve like quoted paths, but interpolated paths stay unknown', () => {
  for (const load of ['require', 'import']) {
    const read = load + '(`./official-cheek.js`)';
    assert.deepEqual(check({[view]: read, [cheek]: ''}), []);
    const reverse = load + '(`./official-cheek-view.js`)';
    assert.match(check({[cheek]: reverse, [view]: ''})[0], /역방향/);
    assert.match(check({[view]: load + '(`./${name}.js`)'})[0], /문자열/);
  }
});

test('application can destructure domain APIs in manifest order', () => {
  const files = {[math]: 'globalThis.ZetaOfficialTouchMath = {}'};
  for (const read of [
    'const {ZetaOfficialTouchMath: api} = globalThis',
    'let api; ({[`ZetaOfficialTouchMath`]: api} = globalThis)',
    'function init({ZetaOfficialTouchMath: api} = globalThis) { return api; } init();',
  ]) {
    assert.deepEqual(check({...files, [hair]: read}, [math, hair]), []);
    assert.match(check({...files, [hair]: read}, [hair, math])[0], /먼저 로드/);
    assert.match(check({[view]: files[math], [hair]: read})[0], /역방향/);
  }
  for (const key of ['document', '...rest', '[key]: value']) {
    const read = 'const {ZetaOfficialTouchMath, ' + key + '} = globalThis';
    assert.ok(check({...files, [hair]: read}).some(message => message.includes('globalThis')));
  }
  const fallback = 'const {ZetaOfficialTouchMath = document} = globalThis';
  assert.match(check({...files, [hair]: fallback})[0], /document/);
});

test('a sibling session cannot be consumed even with a valid provider and load order', () => {
  for (const read of [
    'ZetaOfficialCheek',
    'globalThis.ZetaOfficialCheek',
    'const {ZetaOfficialCheek: api} = globalThis',
    'let api; ({["ZetaOfficialCheek"]: api} = globalThis)',
    'function init({ZetaOfficialCheek: api} = globalThis) { return api; }',
  ]) {
    const errors = check({[cheek]: 'globalThis.ZetaOfficialCheek = {}', [hair]: '\n' + read}, [cheek, hair]);
    assert.equal(errors.length, 1, read);
    assert.match(errors[0], /official-hair\.js:2 역방향 의존 application → application .*official-cheek\.js/);
  }
  const local = 'function run(ZetaOfficialCheek, require) { require("./official-cheek.js"); return ZetaOfficialCheek; }';
  assert.deepEqual(check({[hair]: local}), []);
});

test('the detector SDK exception is limited to the designated model and bundle', () => {
  const model = 'src/character/face-auto.mjs';
  const sdk = "import '../../vendor/mediapipe/vision_bundle.mjs'";
  assert.deepEqual(check({[model]: sdk}), []);
  assert.match(check({[geometry]: sdk})[0], /face-geometry\.mjs:1 .*상대 경로/);
  assert.match(check({[model]: sdk.replace('vision_bundle', 'other')})[0], /face-auto\.mjs:1 .*상대 경로/);
});

test('even valid layer dependencies cannot form a cycle', () => {
  const files = {[geometry]: 'export const n = 1', [zones]: "import './face-geometry.mjs'"};
  assert.deepEqual(check(files), []);
  files[geometry] = "export * from './official-zones.mjs'";
  assert.match(check(files)[0], /순환 의존 .*face-geometry.*official-zones.*face-geometry/);
});

test('direct browser global reads check the provider and manifest order across spellings', () => {
  for (const read of [
    'window.ZetaOfficialCheek',
    'self["ZetaOfficialCheek"]',
    'globalThis[`ZetaOfficialCheek`]',
    'const {ZetaOfficialCheek: api} = globalThis',
    'let api; ({["ZetaOfficialCheek"]: api} = window)',
    'function init({ZetaOfficialCheek: api} = globalThis) { return api; } init();',
    'const init = ({["ZetaOfficialCheek"]: api} = self) => api; init();',
  ]) {
    const files = {[view]: read, [cheek]: 'globalThis.ZetaOfficialCheek = {}'};
    assert.deepEqual(check(files, [cheek, view]), []);
    assert.match(check(files, [view, cheek])[0], /먼저 로드/, read);
    assert.match(check({[view]: read})[0], /제공 모듈/, read);
  }
  const local = 'function read(window, self, globalThis) { const {ZetaOfficialX} = self; return window.ZetaOfficialY || globalThis.ZetaOfficialZ; }';
  assert.deepEqual(check({[cheek]: local}), []);
  assert.deepEqual(check({[view]: 'function init(window, {ZetaOfficialX} = window) { return ZetaOfficialX; }'}), []);
});

test('classic top-level this and lexical arrows resolve providers and dependencies', () => {
  const files = {[cheek]: 'globalThis.ZetaOfficialCheek = {}'};
  for (const read of [
    'this.ZetaOfficialCheek',
    'this?.["ZetaOfficialCheek"]',
    '(() => { "use strict"; const {ZetaOfficialCheek: api} = this; return api; })()',
    'let api; ({ZetaOfficialCheek: api} = this)',
    'const read = ({ZetaOfficialCheek: api} = this) => api',
    'class Example { [this.ZetaOfficialCheek.name] = 1; }',
  ]) {
    const errors = check({...files, [hair]: '\n' + read}, [cheek, hair]);
    assert.equal(errors.length, 1, read);
    assert.match(errors[0], /official-hair\.js:2 역방향 의존 application → application .*official-cheek\.js/);
  }
  const pair = {[math]: 'this.ZetaOfficialTouchMath = {}', [hair]: 'const {ZetaOfficialTouchMath} = this'};
  assert.deepEqual(check(pair, [math, hair]), []);
  assert.match(check(pair, [hair, math])[0], /먼저 로드/);
  assert.match(check({[view]: 'this.ZetaOfficialUnknown'})[0], /제공 모듈/);
  assert.match(check({...files, [view]: 'this.ZetaOfficialCheek = {}'})[0], /중복/);
});

test('classic this respects pure modules and local receiver boundaries', () => {
  for (const code of ['this.document', 'const {document} = this', '(() => this.chrome)()', 'const scope = this']) {
    const errors = check({[math]: code});
    assert.equal(errors.length, 1, code);
    assert.match(errors[0], /official-touch-math\.js:1 .*인자로 전달/);
  }
  const local = [
    'function read() { return () => this.ZetaOfficialLocal; }',
    'const object = {read() { return this.ZetaOfficialLocal; }};',
    'class Example { field = () => this.ZetaOfficialLocal; static { this.ZetaOfficialLocal; } }',
    'const read = function({ZetaOfficialLocal} = this) { return ZetaOfficialLocal; };'
  ];
  for (const code of local) assert.deepEqual(check({[hair]: code}), [], code);
  assert.deepEqual(check({[geometry]: 'const value = this?.ZetaOfficialLocal;'}), []);
});

test('browser globals share a provider registry and dependency graph', () => {
  const files = {
    [view]: 'window.ZetaOfficialView = self.ZetaOfficialPlayer',
    [player]: 'self.ZetaOfficialPlayer = globalThis.ZetaOfficialView',
  };
  const errors = check(files);
  assert.ok(errors.some(message => message.includes('역방향')));
  assert.ok(errors.some(message => message.includes('순환')));
  assert.match(check({...files, [cheek]: 'globalThis.ZetaOfficialView = {}'})[0], /중복/);
});

test('classic scripts register each API once, before its packaged consumers', () => {
  const files = {
    [view]: 'globalThis.ZetaOfficialCheekView = globalThis["ZetaOfficialCheek"]',
    [cheek]: 'globalThis.ZetaOfficialCheek = {}',
  };
  assert.deepEqual(check(files, [cheek, view]), []);
  assert.match(check(files, [cheek, cheek, view])[0], /manifest.*official-cheek\.js.*중복/);
  assert.match(check(files, [cheek, view, player])[0], /파일을 찾을 수 없습니다/);
  assert.deepEqual(check(files), []); // Test-only pair, intentionally not packaged.
  for (const scripts of [[view], [view, cheek]]) assert.match(check(files, scripts)[0], /먼저 로드/);
  assert.match(check({[view]: files[view]})[0], /제공 모듈/);
  assert.match(check({...files, [player]: files[cheek]})[0], /중복/);
  files[cheek] += '; globalThis.ZetaOfficialCheekView.draw()';
  const errors = check(files);
  assert.ok(errors.some(message => message.includes('역방향')));
  assert.ok(errors.some(message => message.includes('순환')));
});
