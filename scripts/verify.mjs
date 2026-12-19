import {spawnSync} from 'node:child_process';
import {performance} from 'node:perf_hooks';

const args = process.argv.slice(2);
const full = args[0] === '--full';
const npm = process.env.npm_execpath;
if (!npm || args.length > 1 || (args.length && !full)) {
  console.error('Usage: npm run verify | npm run verify:full');
  process.exit(2);
}

const checks = ['check:repo', 'check:architecture'];
if (full) {
  checks.push('assets:verify', 'test', 'build', 'check:build', 'build:pages', 'test:browser');
} else {
  checks.push('test:unit');
}

const started = performance.now();
const elapsed = start => Math.round(performance.now() - start) + ' ms';
const mode = full ? '전체' : '기본';
console.log(`[검증] ${mode} · ${checks.join(' → ')}`);

for (const [index, check] of checks.entries()) {
  const time = performance.now();
  const result = spawnSync(process.execPath, [npm, 'run', check], {stdio: 'inherit'});
  if (result.error || result.status !== 0) {
    const cause = result.error?.message ?? result.signal ?? `exit ${result.status}`;
    console.error(`[FAIL] npm run ${check} (${cause}, ${elapsed(time)})`);
    const remaining = checks.slice(index + 1);
    if (remaining.length) console.error(`[미실행] ${remaining.join(', ')}`);
    process.exitCode = result.status || 1;
    break;
  }
  console.log(`[PASS] ${check} (${elapsed(time)})`);
}
console.log(`[검증] ${mode} ${process.exitCode ? '실패' : '통과'} · ${elapsed(started)}`);
