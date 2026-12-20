import {execFileSync} from 'node:child_process';
import {analyzeArchitecture, isProductModule} from './check-architecture.mjs';

const manifest = 'extension/manifest.json';

function git(...args) {
  return execFileSync('git', args, {encoding: 'utf8', stdio: 'pipe'});
}

function checkRevisions(args) {
  const pr = args[0] === '--pr';
  const revisions = pr ? args.slice(1) : args;
  if (revisions.length !== 2 || !revisions.every(sha => /^[0-9a-f]{40}$/.test(sha))) {
    throw new Error('기준과 대상에 전체 커밋 SHA를 하나씩 지정하세요.');
  }
  const [base, target] = revisions;
  for (const sha of revisions) {
    if (git('cat-file', '-t', sha).trim() !== 'commit') throw new Error(sha + '는 커밋이 아닙니다.');
  }
  if (pr) {
    const [head, ...parents] = git('log', '-1', '--format=%H %P', 'HEAD').trim().split(' ');
    if (head !== target) throw new Error('HEAD가 검증 대상 커밋과 다릅니다.');
    if (parents.length !== 2 || parents[0] !== base) {
      throw new Error('병합 커밋의 첫 부모가 PR 기준과 일치하는지 확인할 수 없습니다.');
    }
  }
  return {base, target};
}

// Read objects by ID. Never check out either tree or load code from those revisions.
const blobs = new Map();
function snapshot(sha) {
  const sources = new Map();
  let scripts;
  const entries = git('ls-tree', '-rz', '--full-tree', sha, '--', 'src', manifest);
  for (const entry of entries.split('\0')) {
    if (!entry) continue;
    const tab = entry.indexOf('\t');
    const file = entry.slice(tab + 1);
    if (file !== manifest && !isProductModule(file)) continue;
    const [mode, type, id] = entry.slice(0, tab).split(' ');
    if (type !== 'blob' || !mode.startsWith('100')) throw new Error(file + '의 파일 형식을 확인하세요.');
    if (!blobs.has(id)) blobs.set(id, git('cat-file', 'blob', id));
    const text = blobs.get(id);
    if (file === manifest) scripts = JSON.parse(text).content_scripts?.[0]?.js;
    else sources.set(file, text);
  }
  if (!sources.size) throw new Error(sha + '에서 제품 모듈을 찾을 수 없습니다.');
  if (!Array.isArray(scripts) || !scripts.every(file => typeof file === 'string')) {
    throw new Error(sha + '의 ' + manifest + '에서 콘텐츠 스크립트 목록을 확인할 수 없습니다.');
  }
  const {dependencies, unresolved} = analyzeArchitecture(sources, scripts);
  if (unresolved.length) throw new Error(sha + ' ' + unresolved.join('\n'));
  return {sources, dependencies};
}

function changes(before, after) {
  const modules = [];
  const edges = [];
  for (const [file, targets] of after.dependencies) {
    const previous = before.dependencies.get(file);
    if (!previous) modules.push(file);
    for (const target of targets) {
      if (!previous?.has(target)) edges.push([file, target]);
    }
  }
  return {modules, edges};
}

function printList(label, items) {
  console.log(`${label} (${items.length})`);
  for (const item of items.sort()) console.log('  ' + item.replaceAll('\n', '\\n').replaceAll('\r', '\\r'));
}

function compare(before, after) {
  const added = changes(before, after);
  const removed = changes(after, before);
  const changedConsumers = new Set([...added.edges, ...removed.edges].map(([file]) => file));
  const sameReferences = [];
  for (const [file, source] of after.sources) {
    if (before.sources.has(file) && before.sources.get(file) !== source && !changedConsumers.has(file)) {
      sameReferences.push(file);
    }
  }
  printList('추가 모듈', added.modules);
  printList('삭제 모듈', removed.modules);
  printList('추가 참조', added.edges.map(pair => pair.join(' → ')));
  printList('삭제 참조', removed.edges.map(pair => pair.join(' → ')));
  printList('직접 참조가 그대로인 수정 파일', sameReferences);
  console.log('콜백·별칭·객체 내부 전달과 layers 역할 변경은 실제 diff에서 확인하세요.');
}

try {
  const {base, target} = checkRevisions(process.argv.slice(2));
  console.log('기준 ' + base + ' → 대상 ' + target);
  compare(snapshot(base), snapshot(target));
} catch (error) {
  console.error('비교 불가 — ' + error.message.replaceAll(/[\r\n]+/g, ' '));
  process.exitCode = 1;
}
