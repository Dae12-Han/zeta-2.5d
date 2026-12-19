import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const script = fileURLToPath(new URL('./verify.mjs', import.meta.url));

// Exercise the real runner and its exit code without recursively invoking npm test.
function verify(t, args, fail = '') {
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
    env: {...process.env, npm_execpath: npm, FAIL_TASK: fail}, encoding: 'utf8',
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
