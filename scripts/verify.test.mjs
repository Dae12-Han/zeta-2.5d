import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {mkdtempSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {harness, recordVerification} from './harness.mjs';

const script = fileURLToPath(new URL('./verify.mjs', import.meta.url));

// Exercise the real runner and its exit code without recursively invoking npm test.
function verify(t, args, fail = '', extra = {}, onFirstStep = '') {
  const dir = mkdtempSync(join(tmpdir(), 'verify test '));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const npm = join(dir, 'npm.cjs');
  writeFileSync(npm, `
    const [command, task] = process.argv.slice(2);
    if (command !== 'run') process.exit(2);
    if (task === 'check:repo') { ${onFirstStep} }
    console.log('ran ' + task);
    if (task === process.env.FAIL_TASK) {
      console.error('fixture failure');
      process.exit(7);
    }
  `);
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: dir, env: {...process.env, ZETA_HARNESS_DIR: join(dir, 'records'), ZETA_TASK: '', CI: '', ZETA_HARNESS: 'off',
      npm_execpath: npm, FAIL_TASK: fail, ...extra}, encoding: 'utf8',
  });
  assert.ifError(result.error);
  const ran = [...result.stdout.matchAll(/^ran (.+)$/gm)].map(match => match[1]);
  return {...result, ran};
}

test('basic checks skip asset preparation, extension builds and Chromium', t => {
  const result = verify(t, []);
  assert.equal(result.status, 0);
  assert.deepEqual(result.ran, ['check:repo', 'check:architecture', 'test:unit']);
  assert.match(result.stdout, /기본 통과/);
});

test('full verification checks the freshly built extension before opening Chromium', t => {
  const result = verify(t, ['--full']);
  assert.equal(result.status, 0);
  assert.deepEqual(result.ran, [
    'check:repo', 'check:architecture', 'assets:verify', 'test', 'build', 'check:build', 'build:pages', 'test:browser',
  ]);
  assert.match(result.stdout, /전체 통과/);
});

test('a failed build preserves diagnostics and prevents testing stale files', t => {
  const result = verify(t, ['--full'], 'build');
  assert.equal(result.status, 7);
  assert.deepEqual(result.ran, ['check:repo', 'check:architecture', 'assets:verify', 'test', 'build']);
  assert.match(result.stderr, /fixture failure/);
  assert.match(result.stderr, /\[FAIL\] npm run build/);
  assert.match(result.stderr, /미실행.*check:build.*test:browser/);
  assert.doesNotMatch(result.stdout, /전체 통과/);
});

test('a misspelled flag cannot silently select basic verification', t => {
  const result = verify(t, ['--ful']);
  assert.equal(result.status, 2);
  assert.deepEqual(result.ran, []);
});

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'harness test '));
  const env = {CI: '', ZETA_TASK: '', ZETA_HARNESS: '', ZETA_HARNESS_DIR: join(dir, 'events')};
  const previous = process.env;
  process.env = {...previous, ...env};
  t.after(() => {
    process.env = previous;
    rmSync(dir, {recursive: true, force: true});
  });
  const summary = (...args) => harness('summary', '--details', ...args);
  return {env, dir, summary};
}

test('attempts preserve failed steps, skips and durations without logging child output', t => {
  const {env, summary} = fixture(t);
  const id = harness('start', 'review', '--pr', '37');
  env.ZETA_TASK = id;
  assert.equal(verify(t, ['--full'], 'build', env).status, 7);
  assert.equal(verify(t, [], '', env).status, 0);
  harness('finish', id, '--skill', 'pr-review', '--defect', 'pr-review|T21|two edits instead of one');
  const report = summary('--pr', '37');
  assert.equal(report.done, 1);
  assert.equal(report.verification.verify.passed, 1);
  assert.equal(report.verification['verify:full'].failed, 1);
  assert.equal(report.unlinkedRuns, 0);
  const full = report.runs.find(r => !r.passed);
  assert.equal(full.steps.at(-1).exit, 7);
  assert.equal(full.steps.at(-1).check, 'build');
  assert.ok(full.durationMs >= 0 && full.steps.every(step => step.durationMs >= 0));
  assert.deepEqual(full.skipped, ['check:build', 'build:pages', 'test:browser']);
  assert.doesNotMatch(JSON.stringify(report), /fixture failure/);
  assert.equal(report.agentReported.defect, 1);
  assert.equal(report.agentReported.tokens, null);
  assert.equal(report.agentReported.unmeasuredTasks, 1);
});

test('independent tasks, partial work, repeat observations and review rounds stay distinct', t => {
  const {summary} = fixture(t);
  const a = harness('start', 'review', '--pr', '17');
  const b = harness('start', 'fix', '--pr', '17');
  harness('start', 'design');
  assert.throws(() => harness('finish', a, '--pr', '18'));
  assert.throws(() => harness('finish', a, '--caught', 'pr-review|T3|unexpected write'));
  assert.throws(() => harness('finish', a, '--tokens', '-1'));
  assert.throws(() => harness('finish', a, '--defect', 'AGENTS.md|T3|'));
  assert.equal(summary().open, 3);
  const note = 'pr-review|T3|guard removed, unexpected write';
  harness('finish', b, '--skill', 'pr-review', '--rework', 'r1', '--tokens', '112',
    '--caught', note, '--caught', note);
  assert.throws(() => harness('finish', b));
  harness('finish', a, '--skill', 'scope-guard', '--partial', '--rework', 'r1',
    '--missed', 'scope-guard|T2|old check passed with extra click',
    '--inconclusive', 'scope-guard|T4|browser unavailable');
  assert.equal(summary().open, 1);
  const report = summary('--pr', '17');
  assert.equal(report.tasks, 2);
  assert.equal(report.partial, 1);
  const {agentReported: stats} = report;
  assert.equal(stats.reworkRounds, 1);
  assert.equal(stats.tokens, 112);
  assert.equal(stats.measuredTasks, 1);
  assert.equal(stats.caught, 1);
  assert.equal(stats.bySource['scope-guard'].missed, 1);
  assert.equal(stats.inconclusive, 1);
  assert.equal(stats.defect, 0);
  assert.equal(summary('--pr', '18').tasks, 0);
});

test('CI and opt-out skip logging, invalid context never claims another task', t => {
  const {summary} = fixture(t);
  const id = harness('start', 'implement');
  harness('finish', id);
  const check = {mode: 'verify', passed: true, durationMs: 10, steps: [], skipped: []};
  for (const [key, value] of [['CI', 'true'], ['ZETA_HARNESS', 'off']]) {
    process.env[key] = value;
    recordVerification(check);
    process.env[key] = '';
  }
  assert.equal(summary().runs.length, 0);
  process.env.ZETA_TASK = id;
  const warn = t.mock.method(console, 'warn', () => {});
  recordVerification(check);
  assert.equal(warn.mock.callCount(), 1);
  assert.equal(summary().unlinkedRuns, 1);
  assert.equal(summary().runs[0].id, null);
  assert.equal(summary().runs[0].guidance, summary().records[0].start.guidance);
});

test('storage errors do not change success or failure of verification', t => {
  for (const [fail, code] of [['', 0], ['check:architecture', 7]]) {
    const result = verify(t, [], fail, {ZETA_HARNESS: '', ZETA_HARNESS_DIR: script});
    assert.equal(result.status, code);
    assert.match(result.stderr, /기록/);
  }
});

test('local evidence stays out of Git when a checkout lacks the root ignore rule', t => {
  const {dir} = fixture(t);
  const previous = process.cwd();
  process.chdir(dir);
  try {
    delete process.env.ZETA_HARNESS_DIR;
    const git = (...args) => execFileSync('git', args, {encoding: 'utf8'});
    git('init', '-q');
    writeFileSync('.gitignore', '/.harness/\n');
    const id = harness('start', 'review');
    harness('finish', id, '--defect', 'AGENTS.md|probe|two changes');
    assert.equal(harness('summary').agentReported.defect, 1);
    rmSync('.gitignore');
    assert.equal(git('add', '-n', '-A'), '');
  } finally {
    process.chdir(previous);
  }
});

test('a running check keeps its original PR and guidance when the task closes mid-run', t => {
  const {env, summary} = fixture(t);
  env.ZETA_TASK = harness('start', 'review', '--pr', '80');
  const cli = fileURLToPath(new URL('./harness.mjs', import.meta.url));
  const result = verify(t, [], '', env, `
    require('node:child_process').execFileSync(process.execPath, [
      ${JSON.stringify(cli)}, 'finish', process.env.ZETA_TASK
    ]);
    require('node:fs').writeFileSync('AGENTS.md', 'changed during validation');
  `);
  assert.equal(result.status, 0, result.stderr);
  const report = summary('--pr', '80');
  assert.equal(report.done, 1);
  assert.equal(report.verification.verify.attempts, 1);
  assert.equal(report.runs[0].id, env.ZETA_TASK);
  assert.ok(report.runs[0].endRevision.guidance);
  assert.notEqual(report.runs[0].guidance, report.runs[0].endRevision.guidance);
  assert.equal(summary().unlinkedRuns, 0);
});

test('corrupt records cannot hide valid tasks or poison PR summaries', t => {
  const {env, summary} = fixture(t);
  const id = harness('start', 'review', '--pr', '19');
  harness('finish', id, '--tokens', '80');
  const directory = env.ZETA_HARNESS_DIR;
  assert.equal(readdirSync(directory).length, 2);
  writeFileSync(join(directory, id + '.verify.json'), '{"version":');
  const other = harness('start', 'fix', '--pr', '20');
  writeFileSync(join(directory, other + '.finish.json'), JSON.stringify({
    type: 'finish', id: other, version: 1, pr: 20, status: 'done', tokens: '12',
  }));
  writeFileSync(join(directory, '.unfinished.tmp'), '{');
  const warn = t.mock.method(console, 'warn', () => {});
  const report = summary('--pr', '19');
  assert.equal(report.done, 1);
  assert.equal(report.agentReported.tokens, 80);
  assert.equal(report.skippedFiles, 2);
  assert.ok(warn.mock.callCount());
  assert.equal(summary().open, 1);
  assert.equal(summary().agentReported.tokens, 80);
});

test('deduplication uses trimmed fields and preserves different observations and outcomes', t => {
  const {env, summary} = fixture(t);
  const id = harness('start', 'review');
  harness('finish', id, '--defect', 'AGENTS.md|T1|two writes',
    '--defect', ' AGENTS.md | T1 | two writes ', '--defect', 'AGENTS.md|T1|lost input',
    '--missed', 'AGENTS.md|T1|two writes');
  const {end} = summary().records[0];
  assert.equal(end.observations.length, 3);
  // A previous version stored duplicates with the same normalized fields.
  end.observations.push(end.observations[0]);
  writeFileSync(join(env.ZETA_HARNESS_DIR, id + '.finish.json'), JSON.stringify(end));
  const stats = summary().agentReported;
  assert.equal(stats.defect, 2);
  assert.equal(stats.missed, 1);
});
