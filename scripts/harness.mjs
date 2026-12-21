// Local development observations. No commands, arguments, prompts or command output are captured.
import {execFileSync} from 'node:child_process';
import {createHash, randomUUID} from 'node:crypto';
import {
  existsSync, linkSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, unlinkSync, writeFileSync,
} from 'node:fs';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual, parseArgs} from 'node:util';

const skills = ['scope-guard', 'pr-review', 'pjt-dev-spec'];
const findings = ['defect', 'caught', 'missed', 'inconclusive'];
const now = () => new Date().toISOString();
const disabled = () => Boolean(process.env.CI) || process.env.ZETA_HARNESS === 'off';

function ensure(condition, message) {
  if (!condition) throw new Error(message);
}

function sharedFolder() {
  const common = execFileSync('git', ['rev-parse', '--git-common-dir'], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
  }).replace(/\r?\n$/, '');
  ensure(common, 'Git 공용 폴더를 찾을 수 없습니다.');
  return resolve(common, 'zeta-harness');
}

function folder() {
  if (process.env.ZETA_HARNESS_DIR) return resolve(process.env.ZETA_HARNESS_DIR);
  const dir = sharedFolder();
  ensure(!lstatSync(dir, {throwIfNoEntry: false})?.isSymbolicLink(), '공용 기록 폴더가 심볼릭 링크입니다.');
  return dir;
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

// Publish a complete file without replacing another writer's finish record.
function publish(path, data) {
  const temp = path + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(temp, data, {flag: 'wx', mode: 0o600});
    linkSync(temp, path);
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
  }
}

function save(name, event) {
  const dir = folder();
  mkdirSync(dir, {recursive: true, mode: 0o700});
  // The root ignore rule may disappear when the developer switches branches.
  const ignore = join(dir, '.gitignore');
  if (dir === resolve('.harness') && !existsSync(ignore)) {
    try { publish(ignore, '*\n'); } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  publish(join(dir, name + '.json'), JSON.stringify({version: 1, at: now(), ...event}) + '\n');
}

function openTask(id) {
  ensure(/^[a-f0-9-]{36}$/.test(id), '작업 ID를 확인하세요.');
  const dir = folder();
  const start = JSON.parse(readFileSync(join(dir, id + '.start.json'), 'utf8'));
  ensure(start.id === id && !existsSync(join(dir, id + '.finish.json')), '이미 마친 작업입니다.');
  return start;
}

// Logging is best effort. In particular, an unwritable log must never mask a failed check.
export function beginVerification() {
  if (disabled()) return null;
  try {
    let id = process.env.ZETA_TASK || null;
    if (id) {
      try { openTask(id); } catch {
        console.warn('[기록] 작업 ID를 연결할 수 없어 검증만 기록합니다.');
        id = null;
      }
    }
    return {id, startedAt: now(), ...revision()};
  } catch (error) {
    console.warn('[기록] 검증 시작 정보를 읽지 못했습니다.', error.code ?? '기록 오류');
    return null;
  }
}

export function recordVerification(run, start = beginVerification()) {
  if (!start || disabled()) return;
  try {
    const end = revision();
    const changed = end.head !== start.head || end.dirty !== start.dirty || end.guidance !== start.guidance;
    save(randomUUID() + '.verify', {type: 'verify', ...start, ...run,
      ...(changed ? {endRevision: end} : {})});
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

// Older writers trimmed the fields after comparing the raw arguments.
function distinctObservations(items) {
  const seen = new Set();
  return items.filter(({kind, source, rule, evidence}) => {
    const key = JSON.stringify([kind, source, rule, evidence]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function finish(id, options) {
  const task = openTask(id);
  const applied = [...new Set(options.skill ?? [])];
  ensure(applied.every(name => skills.includes(name)), '적용한 저장소 스킬 이름을 확인하세요.');
  const pr = number(options.pr, 1) ?? task.pr;
  ensure(!task.pr || pr === task.pr, '시작한 PR과 다른 번호입니다.');
  const entries = [];
  for (const kind of findings) {
    for (const entry of options[kind] ?? []) {
      const [source, rule, evidence, ...rest] = entry.split('|').map(s => s.trim());
      ensure((source === 'AGENTS.md' || applied.includes(source)) && rule && evidence && !rest.length &&
        entry.length <= 300 && !/[\r\n]/.test(entry), '적용한 지침|규칙 또는 검사 ID|관찰 근거 형식을 확인하세요.');
      entries.push({kind, source, rule, evidence});
    }
  }
  const observations = distinctObservations(entries);
  const round = options.rework ?? null;
  ensure(round === null || (pr && /^[\w.-]{1,80}$/.test(round)), '재수정에는 PR 번호와 리뷰 회차 ID가 필요합니다.');
  save(id + '.finish', {type: 'finish', id, pr, ...revision(), applied, observations, round,
    status: options.partial ? 'partial' : 'done', tokens: number(options.tokens, 0)});
  return `기록 완료 · ${id} · 관찰 ${observations.length}건`;
}

function validEvent(event, name) {
  if (event?.version !== 1 || !name.endsWith('.' + event.type + '.json')) return false;
  if (event.type === 'verify') {
    return ['verify', 'verify:full'].includes(event.mode) && typeof event.passed === 'boolean' &&
      Number.isSafeInteger(event.durationMs) && event.durationMs >= 0;
  }
  if (name !== event.id + '.' + event.type + '.json') return false;
  if (event.pr !== null && !(Number.isSafeInteger(event.pr) && event.pr > 0)) return false;
  if (event.type === 'start') return ['design', 'implement', 'review', 'fix'].includes(event.kind);
  return ['done', 'partial'].includes(event.status) &&
    (event.tokens === null || (Number.isSafeInteger(event.tokens) && event.tokens >= 0)) &&
    (event.round === null || typeof event.round === 'string') &&
    Array.isArray(event.applied) && Array.isArray(event.observations) &&
    event.observations.every(item => findings.includes(item?.kind) &&
      [item.source, item.rule, item.evidence].every(field => typeof field === 'string' && field.trim()));
}

function legacyFolders() {
  const list = execFileSync('git', ['worktree', 'list', '--porcelain', '-z'], {encoding: 'utf8'});
  const dirs = [];
  for (const entry of list.split('\0\0')) {
    const [path, ...fields] = entry.split('\0');
    if (!path.startsWith('worktree ') || fields.includes('bare') ||
        fields.some(field => field.startsWith('prunable'))) continue;
    dirs.push(join(path.slice('worktree '.length), '.harness'));
  }
  return dirs;
}

function collectFiles(candidates, all, destination = null) {
  const directories = new Set();
  const skippedDirectories = [];
  const files = new Map();
  const conflicts = new Set();
  const ambiguousTaskIds = new Set();
  let skippedFiles = 0;
  let duplicateFiles = 0;
  const configured = process.env.ZETA_HARNESS_DIR ? folder() : null;
  for (const candidate of candidates) {
    let dir, names;
    try {
      if (all && candidate !== configured && lstatSync(candidate).isSymbolicLink()) {
        skippedDirectories.push(candidate);
        continue;
      }
      dir = all ? realpathSync(candidate) : candidate;
      if (directories.has(dir)) continue;
      names = readdirSync(dir).sort();
      directories.add(dir);
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      if (!all) throw error;
      skippedDirectories.push(candidate);
      continue;
    }
    for (const name of names) {
      if (!/^[0-9a-f-]{36}\.(start|finish|verify)\.json$/.test(name)) continue;
      const path = join(dir, name);
      let event, data;
      try {
        ensure(!all || lstatSync(path).isFile(), '일반 파일이 아닙니다.');
        data = readFileSync(path);
        event = JSON.parse(data.toString('utf8'));
        ensure(validEvent(event, name), '유효하지 않은 기록입니다.');
      } catch {
        if (dir === destination) conflicts.add(name);
        skippedFiles++;
        continue;
      }
      // Verification IDs identify tasks. Only the filename identifies a single attempt.
      const previous = files.get(name);
      if (!previous) {
        files.set(name, {event, data, sources: [dir]});
      } else if (!isDeepStrictEqual(previous.event, event)) {
        conflicts.add(name);
        if (event.type === 'finish' && previous.event.pr !== event.pr) ambiguousTaskIds.add(event.id);
      } else {
        previous.sources.push(dir);
      }
    }
  }
  // A PR can be assigned at finish but an existing PR cannot be changed.
  for (const [name, {event}] of files) {
    if (event.type !== 'finish') continue;
    const startName = event.id + '.start.json';
    const start = files.get(startName)?.event;
    if (!conflicts.has(startName) && start?.pr && event.pr && start.pr !== event.pr) {
      conflicts.add(name);
      ambiguousTaskIds.add(event.id);
    }
  }
  for (const name of conflicts) files.delete(name);
  for (const {sources} of files.values()) {
    const copies = sources.filter(dir => dir !== destination).length;
    duplicateFiles += Math.max(0, copies - 1);
  }
  if (skippedFiles) console.warn(`[기록] 읽지 못하거나 지원하지 않는 파일 ${skippedFiles}건을 제외했습니다.`);
  if (skippedDirectories.length) console.warn(`[기록] 읽지 못하거나 지원하지 않는 폴더 ${skippedDirectories.length}곳을 제외했습니다.`);
  if (conflicts.size) console.warn(`[기록] 내용이 충돌하는 기록 ${conflicts.size}건을 제외했습니다.`);
  const report = {directories: [...directories], skippedDirectories, skippedFiles, duplicateFiles,
    conflicts: [...conflicts]};
  return {files, ambiguousTaskIds, report};
}

function migrate() {
  ensure(!process.env.ZETA_HARNESS_DIR, '이관할 때는 ZETA_HARNESS_DIR 설정을 해제하세요.');
  const directory = folder();
  mkdirSync(directory, {recursive: true, mode: 0o700});
  const target = realpathSync(directory);
  const {files, report} = collectFiles([...legacyFolders(), target], true, target);
  report.directories = report.directories.filter(dir => dir !== target);
  // A conflicting start or finish makes the whole task ambiguous across stores.
  const blocked = new Set();
  function blockTask(name) {
    if (!name.endsWith('.verify.json')) blocked.add(name.split('.')[0]);
  }
  for (const name of report.conflicts) blockTask(name);
  let copied = 0;
  let existing = 0;
  // Publish starts before their counterparts so a racing start conflict blocks later writes.
  const order = {start: 0, finish: 1, verify: 2};
  const entries = [...files].sort(([, a], [, b]) => order[a.event.type] - order[b.event.type]);
  for (const [name, {event, data, sources}] of entries) {
    if (blocked.has(event.id)) continue;
    if (sources.includes(target)) {
      if (sources.length > 1) existing++;
      continue;
    }
    const path = join(directory, name);
    try {
      publish(path, data);
      copied++;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      // A concurrent writer may have published the same filename since discovery.
      if (matchesFile(path, event)) existing++;
      else {
        report.conflicts.push(name);
        blockTask(name);
      }
    }
  }
  return {directory, ...report, copied, existing};
}

function matchesFile(path, event) {
  try {
    return lstatSync(path).isFile() && isDeepStrictEqual(JSON.parse(readFileSync(path, 'utf8')), event);
  } catch {
    return false;
  }
}

function readEvents(all) {
  const directory = all ? sharedFolder() : folder();
  const candidates = all ? legacyFolders() : [];
  if (all && process.env.ZETA_HARNESS_DIR) candidates.push(folder());
  candidates.push(directory);
  const {files, ambiguousTaskIds, report} = collectFiles(new Set(candidates), all);
  const {skippedFiles, ...info} = report;
  const events = [];
  for (const {event, sources} of files.values()) {
    if (event.type === 'finish') event.observations = distinctObservations(event.observations);
    if (all) event.directories = sources;
    events.push(event);
  }
  return {events, ambiguousTaskIds, source: all ? info : {directory}, skippedFiles};
}

function summary(options) {
  const pr = number(options.pr, 1);
  const {events, ambiguousTaskIds, source, skippedFiles} = readEvents(options['all-worktrees']);
  const ends = new Map(events.filter(e => e.type === 'finish').map(e => [e.id, e]));
  const tasks = events.filter(e => e.type === 'start').map(start => {
    const end = ends.get(start.id);
    return {id: start.id, pr: end?.pr ?? start.pr, start, end};
  }).filter(t => !pr || t.pr === pr);
  // Runs contain only a task ID. A remaining start cannot disambiguate conflicting PRs.
  const ids = new Set(tasks.map(t => t.id).filter(id => !ambiguousTaskIds.has(id)));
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
  return {...source, skippedFiles, pr, tasks: tasks.length, open: tasks.length - closed.length,
    done: closed.filter(e => e.status === 'done').length, partial: closed.filter(e => e.status === 'partial').length,
    verification, unlinkedRuns: runs.filter(r => !ids.has(r.id)).length,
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
    ...(action === 'summary' ? {details: {type: 'boolean'}, 'all-worktrees': {type: 'boolean'}} : {}),
    ...(action === 'finish' ? {skill: repeated, tokens: string, rework: string, partial: {type: 'boolean'},
      ...Object.fromEntries(findings.map(k => [k, repeated]))} : {}),
  }});
  if (action === 'summary' && !positionals.length) return summary(values);
  if (disabled()) return;
  if (action === 'migrate' && !positionals.length && values.pr === undefined) return migrate();
  if (action === 'start' && positionals.length === 1) return start(positionals[0], values);
  if (action === 'finish' && positionals.length === 1) return finish(positionals[0], values);
  throw new Error('node scripts/harness.mjs start <kind> | finish <id> | migrate | summary [--all-worktrees] [--pr N] [--details]');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const result = harness(...process.argv.slice(2));
    if (process.argv[2] === 'migrate' && (!result || result.skippedFiles ||
        result.skippedDirectories.length || result.conflicts.length)) {
      console.error('[기록] 이관이 완료되지 않았습니다. 원본 작업 트리를 보존하세요.');
      process.exitCode = 1;
    }
    if (result !== undefined) console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2));
  } catch (error) {
    console.error('[기록]', error.message);
    process.exitCode = 1;
  }
}
