// Local development observations. No commands, arguments, prompts or command output are captured.
import {execFileSync} from 'node:child_process';
import {createHash, randomUUID} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';

const skills = ['scope-guard', 'pr-review', 'pjt-dev-spec'];
const findings = ['defect', 'caught', 'missed', 'inconclusive'];
const folder = () => resolve(process.env.ZETA_HARNESS_DIR || '.harness');
const now = () => new Date().toISOString();
const disabled = () => Boolean(process.env.CI) || process.env.ZETA_HARNESS === 'off';

function ensure(condition, message) {
  if (!condition) throw new Error(message);
}

function revision() {
  function git(...args) {
    try {
      return execFileSync('git', args, {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}).trim();
    } catch {
      return null;
    }
  }
  const status = git('--no-optional-locks', 'status', '--porcelain');
  const hash = createHash('sha256');
  for (const file of ['AGENTS.md', ...skills.map(name => `.agents/skills/${name}/SKILL.md`)]) {
    hash.update(file).update('\0').update(existsSync(file) ? readFileSync(file) : '').update('\0');
  }
  return {head: git('rev-parse', '--verify', 'HEAD'), dirty: status === null ? null : !!status,
    guidance: hash.digest('hex')};
}

function save(name, event) {
  mkdirSync(folder(), {recursive: true, mode: 0o700});
  // Each verification gets a new file. Concurrent attempts cannot overwrite one another.
  writeFileSync(join(folder(), name + '.json'), JSON.stringify({version: 1, at: now(), ...event}) + '\n',
    {flag: 'wx', mode: 0o600});
}

function openTask(id) {
  ensure(/^[a-f0-9-]{36}$/.test(id), '작업 ID를 확인하세요.');
  const start = JSON.parse(readFileSync(join(folder(), id + '.start.json'), 'utf8'));
  ensure(start.id === id && !existsSync(join(folder(), id + '.finish.json')), '이미 마친 작업입니다.');
  return start;
}

// Logging is best effort. In particular, an unwritable log must never mask a failed check.
export function recordVerification(run) {
  if (disabled()) return;
  try {
    let id = process.env.ZETA_TASK || null;
    if (id) {
      try { openTask(id); } catch {
        console.warn('[기록] 작업 ID를 연결할 수 없어 검증만 기록합니다.');
        id = null;
      }
    }
    save(randomUUID() + '.verify', {type: 'verify', id, ...revision(), ...run});
  } catch (error) {
    console.warn('[기록] 검증 기록을 저장하지 못했습니다.', error.code ?? '기록 오류');
  }
}

function number(text, min) {
  if (text === undefined) return null;
  const n = Number(text);
  ensure(/^\d+$/.test(text) && Number.isSafeInteger(n) && n >= min, '정수 범위를 확인하세요.');
  return n;
}

function start(kind, options) {
  ensure(['design', 'implement', 'review', 'fix'].includes(kind), '작업 종류는 design, implement, review, fix 중 하나입니다.');
  const id = randomUUID();
  save(id + '.start', {type: 'start', id, kind, pr: number(options.pr, 1), ...revision()});
  return id;
}

function finish(id, options) {
  const task = openTask(id);
  const applied = [...new Set(options.skill ?? [])];
  ensure(applied.every(name => skills.includes(name)), '적용한 저장소 스킬 이름을 확인하세요.');
  const pr = number(options.pr, 1) ?? task.pr;
  ensure(!task.pr || pr === task.pr, '시작한 PR과 다른 번호입니다.');
  const observations = [];
  for (const kind of findings) {
    for (const entry of new Set(options[kind])) {
      const [source, rule, evidence, ...rest] = entry.split('|').map(s => s.trim());
      ensure((source === 'AGENTS.md' || applied.includes(source)) && rule && evidence && !rest.length &&
        entry.length <= 300 && !/[\r\n]/.test(entry), '적용한 지침|규칙 또는 검사 ID|관찰 근거 형식을 확인하세요.');
      observations.push({kind, source, rule, evidence});
    }
  }
  const round = options.rework ?? null;
  ensure(round === null || (pr && /^[\w.-]{1,80}$/.test(round)), '재수정에는 PR 번호와 리뷰 회차 ID가 필요합니다.');
  save(id + '.finish', {type: 'finish', id, pr, ...revision(), applied, observations, round,
    status: options.partial ? 'partial' : 'done', tokens: number(options.tokens, 0)});
  return `기록 완료 · ${id} · 관찰 ${observations.length}건`;
}

function summary(options) {
  const dir = folder();
  const pr = number(options.pr, 1);
  const events = [];
  for (const name of existsSync(dir) ? readdirSync(dir).sort() : []) {
    if (!/^[0-9a-f-]{36}\.(start|finish|verify)\.json$/.test(name)) continue;
    const event = JSON.parse(readFileSync(join(dir, name), 'utf8'));
    ensure(event.version === 1, '지원하지 않는 기록 버전입니다.');
    events.push(event);
  }
  const ends = new Map(events.filter(e => e.type === 'finish').map(e => [e.id, e]));
  const tasks = events.filter(e => e.type === 'start').map(start => {
    const end = ends.get(start.id);
    return {id: start.id, pr: end?.pr ?? start.pr, start, end};
  }).filter(t => !pr || t.pr === pr);
  const ids = new Set(tasks.map(t => t.id));
  const runs = events.filter(e => e.type === 'verify' && (!pr || ids.has(e.id)));
  const closed = tasks.filter(t => t.end).map(t => t.end);
  const measured = closed.filter(e => e.tokens !== null);
  const observations = closed.flatMap(e => e.observations);
  const counts = list => Object.fromEntries(findings.map(k => [k, list.filter(e => e.kind === k).length]));
  const verification = {};
  for (const mode of ['verify', 'verify:full']) {
    const attempts = runs.filter(r => r.mode === mode);
    verification[mode] = {attempts: attempts.length, passed: attempts.filter(r => r.passed).length,
      failed: attempts.filter(r => !r.passed).length,
      durationMs: attempts.reduce((total, r) => total + r.durationMs, 0)};
  }
  return {directory: dir, pr, tasks: tasks.length, open: tasks.length - closed.length,
    done: closed.filter(e => e.status === 'done').length, partial: closed.filter(e => e.status === 'partial').length,
    verification, unlinkedRuns: runs.filter(r => !r.id).length,
    agentReported: {...counts(observations),
      bySource: Object.fromEntries(['AGENTS.md', ...skills].map(s => [s, {
        tasks: s === 'AGENTS.md' ? closed.length : closed.filter(e => e.applied.includes(s)).length,
        ...counts(observations.filter(e => e.source === s)),
      }])),
      reworkRounds: new Set(closed.filter(e => e.round).map(e => e.pr + '/' + e.round)).size,
      tokens: measured.length ? measured.reduce((n, e) => n + e.tokens, 0) : null,
      measuredTasks: measured.length, unmeasuredTasks: closed.length - measured.length},
    ...(options.details ? {records: tasks, runs} : {})};
}

export function harness(action, ...args) {
  const string = {type: 'string'};
  const repeated = {type: 'string', multiple: true};
  const {positionals, values} = parseArgs({args, allowPositionals: true, options: {
    pr: string,
    ...(action === 'summary' ? {details: {type: 'boolean'}} : {}),
    ...(action === 'finish' ? {skill: repeated, tokens: string, rework: string, partial: {type: 'boolean'},
      ...Object.fromEntries(findings.map(k => [k, repeated]))} : {}),
  }});
  if (action === 'summary' && !positionals.length) return summary(values);
  if (disabled()) return;
  if (action === 'start' && positionals.length === 1) return start(positionals[0], values);
  if (action === 'finish' && positionals.length === 1) return finish(positionals[0], values);
  throw new Error('node scripts/harness.mjs start <kind> | finish <id> | summary [--pr N] [--details]');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const result = harness(...process.argv.slice(2));
    if (result !== undefined) console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2));
  } catch (error) {
    console.error('[기록]', error.message);
    process.exitCode = 1;
  }
}
