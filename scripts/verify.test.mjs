import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {
  copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync,
  symlinkSync, writeFileSync,
} from 'node:fs';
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

function withWorktrees(t, run) {
  const {dir, summary, env} = fixture(t);
  const previous = process.cwd();
  try {
    process.chdir(dir);
    const git = (...args) => execFileSync('git', args);
    git('init', '-q');
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', '-c', 'commit.gpgsign=false',
      'commit', '-q', '--allow-empty', '-m', 'fixture');
    const root = realpathSync(dir);
    const linked = join(root, '작업 트리');
    git('worktree', 'add', '-q', '--detach', linked);
    delete process.env.ZETA_HARNESS_DIR;
    const all = (...args) => summary('--all-worktrees', ...args);
    run({root, linked, shared: env.ZETA_HARNESS_DIR, summary, all, git});
  } finally {
    process.chdir(previous);
  }
}

test('worktree summary joins split records before PR filtering and keeps local reads isolated', t => {
  withWorktrees(t, ({root, linked, shared, summary, all}) => {
    const main = join(root, '.harness');
    const other = join(linked, '.harness');
    assert.equal(all().tasks, 0);
    assert.ok(!existsSync(main) && !existsSync(other));
    process.env.ZETA_HARNESS_DIR = main;
    const id = harness('start', 'review');
    process.env.ZETA_TASK = id;
    recordVerification({mode: 'verify', durationMs: 20, passed: true});
    harness('finish', id, '--pr', '73', '--rework', 'r1', '--tokens', '12');
    assert.equal(all().done, 1);
    process.chdir(linked);
    process.env.ZETA_HARNESS_DIR = other;
    assert.equal(summary().tasks, 0);
    const fix = harness('start', 'fix', '--pr', '73');
    harness('finish', fix, '--rework', 'r1', '--caught', 'AGENTS.md|test|guard removed');
    renameSync(join(main, id + '.finish.json'), join(other, id + '.finish.json'));
    assert.equal(summary().tasks, 1);
    assert.equal(summary().records[0].start.directories, undefined);
    process.env.ZETA_HARNESS_DIR = shared;
    harness('start', 'design', '--pr', '74');
    process.env.ZETA_TASK = '';
    recordVerification({mode: 'verify:full', durationMs: 5, passed: false});
    assert.equal(summary().directory, shared);
    assert.equal(summary().open, 1);
    const total = all();
    assert.equal(total.tasks, 3);
    assert.equal(total.unlinkedRuns, 1);
    assert.equal(total.verification['verify:full'].failed, 1);
    const report = all('--pr', '73');
    assert.equal(report.done, 2);
    assert.equal(report.open, 0);
    assert.equal(report.agentReported.tokens, 12);
    assert.equal(report.agentReported.caught, 1);
    assert.equal(report.agentReported.reworkRounds, 1);
    assert.equal(report.runs.length, 1);
    assert.deepEqual(report.runs[0].directories, [main]);
    const task = report.records.find(r => r.id === id);
    assert.deepEqual(task.start.directories, [main]);
    assert.deepEqual(task.end.directories, [other]);
    assert.throws(() => harness('start', 'review', '--all-worktrees'));
  });
});

test('worktree copies count once, separate attempts survive, and conflicts never pick a winner', t => {
  withWorktrees(t, ({root, linked, all}) => {
    const warn = t.mock.method(console, 'warn', () => {});
    const main = join(root, '.harness');
    const other = join(linked, '.harness');
    process.env.ZETA_HARNESS_DIR = main;
    const id = harness('start', 'implement', '--pr', '7');
    process.env.ZETA_TASK = id;
    recordVerification({mode: 'verify', durationMs: 10, passed: false});
    const file = readdirSync(main).find(name => name.endsWith('.verify.json'));
    const source = join(main, file);
    const original = readFileSync(source, 'utf8');
    process.chdir(linked);
    process.env.ZETA_HARNESS_DIR = other;
    const second = harness('start', 'fix');
    copyFileSync(source, join(other, file));
    copyFileSync(source, join(other, second + '.verify.json'));
    copyFileSync(join(main, id + '.start.json'), join(other, id + '.start.json'));
    process.env.ZETA_HARNESS_DIR = main;
    const report = all('--pr', '7');
    assert.equal(report.verification.verify.failed, 2);
    assert.equal(report.tasks, 1);
    assert.equal(report.duplicateFiles, 2);
    assert.deepEqual(report.directories, [main, other]);
    assert.deepEqual(report.records[0].start.directories, [main, other]);
    assert.equal(report.verification.verify.durationMs, 20);
    writeFileSync(join(other, file), JSON.stringify({...JSON.parse(original), passed: true}));
    writeFileSync(join(other, second + '.finish.json'), '{');
    const conflict = all();
    assert.equal(conflict.skippedFiles, 1);
    assert.deepEqual(conflict.conflicts, [file]);
    assert.equal(conflict.verification.verify.attempts, 1);
    assert.ok(warn.mock.callCount());
    assert.equal(readFileSync(source, 'utf8'), original);
    rmSync(join(other, file));
    assert.equal(all().verification.verify.failed, 2);
    process.env.ZETA_HARNESS_DIR = source;
    assert.deepEqual(all().skippedDirectories, [source]);
    assert.equal(all().tasks, 2);
  });
});

test('worktree discovery leaves external logs out unless explicitly included', t => {
  withWorktrees(t, ({root, linked, shared, all}) => {
    t.mock.method(console, 'warn', () => {});
    process.env.ZETA_HARNESS_DIR = shared;
    harness('start', 'design');
    const alias = join(linked, '.harness');
    symlinkSync(shared, alias, 'junction');
    delete process.env.ZETA_HARNESS_DIR;
    assert.equal(all().tasks, 0);
    assert.deepEqual(all().skippedDirectories, [alias]);
    process.env.ZETA_HARNESS_DIR = alias;
    assert.equal(all().tasks, 1);
    assert.deepEqual(all().directories, [realpathSync(shared)]);
    assert.ok(!existsSync(join(root, '.harness')));
  });
});

test('shared records survive removal of the worktree that started and verified a task', t => {
  withWorktrees(t, ({root, linked, shared, summary, all, git}) => {
    process.chdir(linked);
    const id = harness('start', 'review', '--pr', '81');
    process.env.ZETA_TASK = id;
    recordVerification({mode: 'verify', durationMs: 15, passed: true});
    assert.equal(summary().directory, join(root, '.git', 'zeta-harness'));
    assert.ok(!existsSync(join(linked, '.harness')));
    assert.equal(git('status', '--porcelain').length, 0);
    process.chdir(root);
    git('worktree', 'remove', linked);
    assert.ok(!existsSync(linked));
    assert.equal(summary().open, 1);
    harness('finish', id, '--tokens', '20');
    const report = summary('--pr', '81');
    assert.equal(report.done, 1);
    assert.equal(report.runs[0].id, id);
    assert.equal(report.agentReported.tokens, 20);
    assert.equal(all().tasks, 1);
    process.env.ZETA_HARNESS_DIR = shared;
    assert.equal(summary().tasks, 0);
    harness('start', 'design');
    assert.equal(all().tasks, 2);
    delete process.env.ZETA_HARNESS_DIR;
    assert.equal(summary().tasks, 1);
  });
});

test('worktree summary skips a linked shared folder and still reads the remaining records', t => {
  withWorktrees(t, ({root, shared, summary, all}) => {
    t.mock.method(console, 'warn', () => {});
    const legacy = join(root, '.harness');
    const common = join(root, '.git', 'zeta-harness');
    process.env.ZETA_HARNESS_DIR = legacy;
    harness('start', 'review', '--pr', '74');
    process.env.ZETA_HARNESS_DIR = shared;
    harness('start', 'design', '--pr', '89');
    symlinkSync(shared, common, 'junction');

    delete process.env.ZETA_HARNESS_DIR;
    const automatic = all();
    assert.deepEqual(automatic.skippedDirectories, [common]);
    assert.equal(automatic.tasks, 1);
    assert.equal(all('--pr', '74').tasks, 1);
    assert.throws(() => summary(), /심볼릭 링크/);
    assert.throws(() => harness('start', 'review'), /심볼릭 링크/);
    assert.throws(() => harness('migrate'), /심볼릭 링크/);

    process.env.ZETA_HARNESS_DIR = shared;
    const explicit = all();
    assert.deepEqual(explicit.skippedDirectories, [common]);
    assert.equal(explicit.tasks, 2);
  });
});

test('migration preserves original bytes, distinct attempts and open tasks after worktree removal', t => {
  withWorktrees(t, ({root, linked, summary, all, git}) => {
    const legacy = join(linked, '.harness');
    process.chdir(linked);
    process.env.ZETA_HARNESS_DIR = legacy;
    const id = harness('start', 'fix');
    process.env.ZETA_TASK = id;
    recordVerification({mode: 'verify', durationMs: 11, passed: false});
    recordVerification({mode: 'verify', durationMs: 13, passed: true});
    const open = harness('start', 'review');
    harness('finish', id, '--pr', '37', '--defect', 'AGENTS.md|T5|observed twice');
    delete process.env.ZETA_HARNESS_DIR;
    process.chdir(root);
    const before = all('--pr', '37');
    const result = harness('migrate');
    assert.equal(result.copied, 5);
    for (const name of readdirSync(legacy).filter(name => name.endsWith('.json'))) {
      assert.deepEqual(readFileSync(join(result.directory, name)), readFileSync(join(legacy, name)));
    }
    assert.equal(harness('migrate').existing, 5);
    assert.equal(harness('migrate').copied, 0);
    assert.equal(all().duplicateFiles, 5);
    assert.equal(all().tasks, 2);
    git('worktree', 'remove', linked);
    harness('finish', open);
    assert.equal(summary().done, 2);
    const after = summary('--pr', '37');
    assert.deepEqual(after.verification, before.verification);
    assert.deepEqual(after.agentReported, before.agentReported);
    assert.equal(after.runs.length, 2);
    assert.equal(all().duplicateFiles, 0);
  });
});

test('migration never replaces conflicting files or imports damaged or opted-out records', t => {
  withWorktrees(t, ({root, linked, summary}) => {
    t.mock.method(console, 'warn', () => {});
    const current = harness('start', 'design', '--pr', '33');
    const destination = summary().directory;
    const original = readFileSync(join(destination, current + '.start.json'), 'utf8');
    const main = join(root, '.harness');
    const other = join(linked, '.harness');
    process.env.ZETA_HARNESS_DIR = main;
    const id = harness('start', 'fix', '--pr', '11');
    assert.throws(() => harness('migrate'));
    process.env.ZETA_HARNESS_DIR = other;
    const valid = harness('start', 'review');
    writeFileSync(join(other, valid + '.finish.json'), '{');
    for (const [dir, key] of [[main, id], [destination, current]]) {
      const name = key + '.start.json';
      const event = JSON.parse(readFileSync(join(dir, name), 'utf8'));
      writeFileSync(join(other, name), JSON.stringify({...event, pr: 99}));
    }
    delete process.env.ZETA_HARNESS_DIR;
    for (const [key, value] of [['CI', 'true'], ['ZETA_HARNESS', 'off']]) {
      process.env[key] = value;
      assert.equal(harness('migrate'), undefined);
      process.env[key] = '';
      assert.equal(summary().tasks, 1);
    }
    const report = harness('migrate');
    assert.equal(report.copied, 1);
    assert.equal(report.skippedFiles, 1);
    assert.deepEqual(report.conflicts.sort(), [id + '.start.json', current + '.start.json'].sort());
    assert.equal(readFileSync(join(destination, current + '.start.json'), 'utf8'), original);
    assert.equal(summary().tasks, 2);
    assert.equal(summary('--pr', '99').tasks, 0);
    assert.equal(summary('--pr', '11').tasks, 0);
    const cli = fileURLToPath(new URL('./harness.mjs', import.meta.url));
    const result = spawnSync(process.execPath, [cli, 'migrate'], {encoding: 'utf8'});
    assert.equal(result.status, 1);
    assert.equal(JSON.parse(result.stdout).conflicts.length, 2);
    assert.match(result.stderr, /원본 작업 트리/);
  });
});

test('migration holds the whole conflicting task while preserving unrelated work and retries', t => {
  withWorktrees(t, ({linked, summary, all}) => {
    t.mock.method(console, 'warn', () => {});
    const id = harness('start', 'review', '--pr', '11');
    const common = summary().directory;
    const name = id + '.start.json';
    const start = JSON.parse(readFileSync(join(common, name), 'utf8'));
    const legacy = join(linked, '.harness');
    process.env.ZETA_HARNESS_DIR = legacy;
    const independent = harness('start', 'design', '--pr', '33');
    process.env.ZETA_TASK = independent;
    recordVerification({mode: 'verify', durationMs: 8, passed: true});
    writeFileSync(join(legacy, name), JSON.stringify({...start, pr: 22}));
    process.env.ZETA_TASK = id;
    recordVerification({mode: 'verify', durationMs: 12, passed: false});
    harness('finish', id, '--defect', 'AGENTS.md|T1|two writes');
    delete process.env.ZETA_HARNESS_DIR;
    const report = harness('migrate');
    assert.equal(summary('--pr', '11').open, 1);
    assert.equal(summary('--pr', '22').tasks, 0);
    assert.deepEqual(summary().runs.map(run => run.id), [independent]);
    assert.equal(summary('--pr', '33').open, 1);
    assert.equal(report.copied, 2);
    assert.deepEqual(report.conflicts, [name]);
    assert.equal(harness('migrate').copied, 0);
    // A split finish must not redirect a pre-existing PR even without a duplicate filename.
    rmSync(join(legacy, name));
    assert.equal(all('--pr', '11').open, 1);
    assert.equal(all('--pr', '22').tasks, 0);
    assert.equal(all('--pr', '11').runs.length, 0);
    assert.equal(all('--pr', '22').runs.length, 0);
    assert.equal(all('--pr', '33').verification.verify.passed, 1);
    const pending = all();
    assert.equal(pending.verification.verify.failed, 1);
    assert.equal(pending.unlinkedRuns, 1);
    assert.equal(harness('migrate').copied, 0);
    assert.equal(summary('--pr', '11').open, 1);
    const finish = join(legacy, id + '.finish.json');
    writeFileSync(finish, JSON.stringify({...JSON.parse(readFileSync(finish, 'utf8')), pr: 11}));
    assert.equal(all('--pr', '11').verification.verify.failed, 1);
    assert.equal(all().unlinkedRuns, 0);
    assert.equal(harness('migrate').copied, 2);
    assert.equal(all('--pr', '11').verification.verify.attempts, 1);
    assert.equal(summary('--pr', '11').done, 1);
    assert.equal(summary('--pr', '11').runs.length, 1);
    assert.equal(harness('migrate').copied, 0);
  });
});

test('worktree runs without a usable start stay unlinked until the start is restored', t => {
  withWorktrees(t, ({linked, all, summary}) => {
    t.mock.method(console, 'warn', () => {});
    const id = harness('start', 'review', '--pr', '11');
    process.env.ZETA_TASK = id;
    recordVerification({mode: 'verify', durationMs: 12, passed: true});
    const name = id + '.start.json';
    const source = join(summary().directory, name);
    const data = readFileSync(source, 'utf8');
    const legacy = join(linked, '.harness');
    process.env.ZETA_HARNESS_DIR = legacy;
    harness('start', 'design');
    delete process.env.ZETA_HARNESS_DIR;
    writeFileSync(join(legacy, name), JSON.stringify({...JSON.parse(data), pr: 22}));
    assert.equal(all().runs.length, 1);
    assert.equal(all().unlinkedRuns, 1);
    assert.equal(all('--pr', '11').runs.length, 0);
    assert.equal(all('--pr', '22').runs.length, 0);
    rmSync(join(legacy, name));
    assert.equal(all().unlinkedRuns, 0);
    writeFileSync(source, '{');
    assert.equal(summary().unlinkedRuns, 1);
    writeFileSync(source, data);
    assert.equal(summary('--pr', '11').runs.length, 1);
    assert.equal(summary().unlinkedRuns, 0);
  });
});

test('worktree finish copies only make verification attribution ambiguous when PR numbers disagree', t => {
  withWorktrees(t, ({linked, all, summary}) => {
    t.mock.method(console, 'warn', () => {});
    const id = harness('start', 'review', '--pr', '11');
    process.env.ZETA_TASK = id;
    recordVerification({mode: 'verify', durationMs: 5, passed: true});
    harness('finish', id);
    const name = id + '.finish.json';
    const common = join(summary().directory, name);
    const end = JSON.parse(readFileSync(common, 'utf8'));
    const legacy = join(linked, '.harness');
    process.env.ZETA_HARNESS_DIR = legacy;
    harness('start', 'design');
    copyFileSync(common, join(legacy, name));
    delete process.env.ZETA_HARNESS_DIR;
    for (const [pr, expected] of [[11, 1], [22, 0], [11, 1]]) {
      writeFileSync(common, JSON.stringify({...end, pr, tokens: 12}));
      assert.deepEqual(all().conflicts, [name]);
      assert.equal(all('--pr', '11').runs.length, expected);
      assert.equal(all().unlinkedRuns, 1 - expected);
    }
  });
});
