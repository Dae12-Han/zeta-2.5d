import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {harness, recordVerification} from './harness.mjs';

const script = fileURLToPath(new URL('./verify.mjs', import.meta.url));

// Exercise the real runner and its exit code without recursively invoking npm test.
function verify(t, args, fail = '', extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'verify test '));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const npm = join(dir, 'npm.cjs');
  writeFileSync(npm, `
    const [command, task] = process.argv.slice(2);
    if (command !== 'run') process.exit(2);
    console.log('ran ' + task);
    if (task === process.env.FAIL_TASK) {
      console.error('fixture failure');
      process.exit(7);
    }
  `);
  const result = spawnSync(process.execPath, [script, ...args], {
    env: {...process.env, ZETA_HARNESS_DIR: join(dir, 'records'), ZETA_TASK: '', CI: '', ZETA_HARNESS: 'off',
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
  return {env, summary};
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
