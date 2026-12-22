import {existsSync, readFileSync, readdirSync, realpathSync} from 'node:fs';
import path, {posix} from 'node:path';
import {parse} from 'acorn';
import {analyze} from 'eslint-scope';

// Classify whole production modules, including pure helpers colocated with a session.
const layers = new Map([
  ['src/character/face-geometry.mjs', 'domain'],
  ['src/character/official-zones.mjs', 'domain'],
  ['src/zeta/official-calibration-geometry.js', 'domain'],
  ['src/zeta/official-draft.js', 'domain'],
  ['src/zeta/official-gaze.js', 'domain'],
  ['src/zeta/official-hover-policy.js', 'domain'],
  ['src/zeta/official-scene.js', 'domain'],
  ['src/zeta/official-toggle-layout.js', 'domain'],
  ['src/zeta/official-touch-math.js', 'domain'],

  ['src/zeta/official-action-session.js', 'application'],
  ['src/zeta/official-calibration.js', 'application'],
  ['src/zeta/official-cheek.js', 'application'],
  ['src/zeta/official-face-resolution.js', 'application'],
  ['src/zeta/official-hair.js', 'application'],
  ['src/zeta/official-player-session.js', 'application'],
  ['src/zeta/official-touch-router.js', 'application'],
  ['src/zeta/official-touch-settings.js', 'application'],

  ['src/zeta/official-calibration-view.js', 'adapters'],
  ['src/zeta/official-cheek-pointer.js', 'adapters'],
  ['src/zeta/official-cheek-view.js', 'adapters'],
  ['src/zeta/official-gaze-view.js', 'adapters'],
  ['src/zeta/official-hair-view.js', 'adapters'],
  ['src/zeta/official-hover.js', 'adapters'],
  ['src/zeta/official-toggle-view.js', 'adapters'],
  ['src/zeta/official-touch-surface.js', 'adapters'],

  ['src/character/face-auto.mjs', 'infrastructure'],
  ['src/zeta/official-calibration-store.js', 'infrastructure'],
  ['src/zeta/official-detector-client.js', 'infrastructure'],
  ['src/zeta/official-input.js', 'infrastructure'],
  ['src/zeta/official-player-dom.js', 'infrastructure'],

  ['src/character/detect.mjs', 'bootstrap'],
  ['src/zeta/official-player.js', 'bootstrap'],
]);

// Port contracts currently live in injected arguments. There are no contract-only modules.
const allowedDependencies = {
  domain: ['domain'],
  application: ['domain'],
  adapters: ['adapters', 'application', 'domain'],
  infrastructure: ['infrastructure', 'domain'],
  bootstrap: ['domain', 'application', 'adapters', 'infrastructure'],
};

const browserGlobals = new Set(['globalThis', 'window', 'self']);
const environment = new Set([
  'window', 'document', 'chrome', 'browser', 'self', 'navigator', 'location', 'history',
  'parent', 'top', 'frames', 'screen', 'devicePixelRatio', 'innerWidth', 'innerHeight',
  'visualViewport', 'matchMedia', 'scrollX', 'scrollY', 'performance',
  'localStorage', 'sessionStorage', 'indexedDB', 'fetch', 'XMLHttpRequest', 'WebSocket',
  'Image', 'Element', 'HTMLElement', 'Node', 'DOMParser', 'OffscreenCanvas', 'MutationObserver',
  'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'addEventListener',
  'removeEventListener', 'ResizeObserver', 'IntersectionObserver', 'CSSStyleSheet', 'NodeFilter',
  'HTMLImageElement', 'DOMMatrixReadOnly', 'createImageBitmap', 'MessageChannel',
  'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'process', 'global', 'Buffer',
]);

function walk(node, visit, parent, topLevelThis = true) {
  if (!node?.type) return;
  // Arrows inherit this. A class field's computed key uses the enclosing
  // receiver, while its initializer and static blocks have their own.
  if (node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' ||
      node.type === 'StaticBlock' || (parent?.type === 'PropertyDefinition' && parent.value === node)) {
    topLevelThis = false;
  }
  visit(node, parent, topLevelThis);
  for (const child of Object.values(node)) {
    if (Array.isArray(child)) {
      for (const item of child) walk(item, visit, node, topLevelThis);
    } else walk(child, visit, node, topLevelThis);
  }
}

function staticString(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral' && !node.expressions.length) return node.quasis[0].value.cooked;
}

function modulePath(file, source) {
  const specifier = staticString(source);
  if (!specifier || !specifier.startsWith('./') && !specifier.startsWith('../')) return null;
  return posix.join(posix.dirname(file), specifier);
}

function apiName(key, computed) {
  const name = !computed && key?.type === 'Identifier' ? key.name : staticString(key);
  if (name?.startsWith('ZetaOfficial')) return name;
}

// Content scripts publish globals rather than ES exports. Resolve consumers only
// after all producers are known, independently of filesystem enumeration order.
export function checkArchitecture(sources, scripts) {
  const errors = [];
  for (const script of scripts) {
    if (!sources.has(script)) errors.push(`manifest에 등록한 ${script} 파일을 찾을 수 없습니다.`);
  }
  const providers = new Map();
  const references = [];
  const graph = new Map();
  const report = (file, node, message) => errors.push(`${file}:${node.loc.start.line} ${message}`);

  for (const [file, text] of sources) {
    const layer = layers.get(file);
    if (!layer) {
      errors.push(`${file} 모듈 역할을 확인하고 check-architecture.mjs의 layers에 등록하세요.`);
      continue;
    }
    const restrictEnvironment = layer === 'domain' || layer === 'application';
    graph.set(file, []);
    const sourceType = file.endsWith('.mjs') ? 'module' : 'script';
    const tree = parse(text, {
      sourceType, ecmaVersion: 'latest', ranges: true, locations: true, sourceFile: file,
    });
    // Only unresolved references are globals. In particular, history is also
    // the local parameter for pointer samples in both gesture policies.
    const scopes = analyze(tree, {sourceType, ecmaVersion: 2022, optimistic: true});
    const globals = new Set(scopes.globalScope.through.map(ref => ref.identifier));
    const classic = file.endsWith('.js');
    function globalName(node, topLevelThis) {
      if (classic && topLevelThis && node.type === 'ThisExpression') return 'globalThis';
      if (globals.has(node)) return node.name;
    }
    walk(tree, (node, parent, topLevelThis) => {
      const requireCall = node.type === 'CallExpression' && globals.has(node.callee) && node.callee.name === 'require';
      if (requireCall || node.source) {
        const target = modulePath(file, requireCall ? node.arguments[0] : node.source);
        if (file === 'src/character/face-auto.mjs' && target === 'vendor/mediapipe/vision_bundle.mjs') return;
        if (!target || !sources.has(target)) {
          report(file, node, '의존 대상을 확인할 수 없습니다. 실제 소스의 상대 경로를 문자열로 지정하세요.');
        } else references.push({file, node, target});
      }

      const receiver = node.type === 'MemberExpression' && globalName(node.object, topLevelThis);
      if (browserGlobals.has(receiver)) {
        const name = apiName(node.property, node.computed);
        if (name) {
          if (parent.type === 'AssignmentExpression' && parent.left === node && parent.operator === '=') {
            if (providers.has(name)) report(file, node, `${name} 등록이 중복됩니다. 소유 모듈을 하나만 두세요.`);
            providers.set(name, file);
          } else references.push({file, node, name});
        } else if (restrictEnvironment && receiver === 'globalThis') {
          report(file, node, (node.object.name ?? 'this') + ' 직접 접근을 제거하고 환경 값은 인자로 전달하세요.');
        }
      }
      const identifier = globalName(node, topLevelThis);
      if (!identifier) return;
      if (browserGlobals.has(identifier)) {
        const assignment = parent.type === 'AssignmentExpression' || parent.type === 'AssignmentPattern';
        const pattern = parent.type === 'VariableDeclarator' ? parent.id :
          assignment && parent.right === node ? parent.left : null;
        if (pattern?.type === 'ObjectPattern') {
          let onlyApis = pattern.properties.length > 0;
          for (const property of pattern.properties) {
            const name = apiName(property.key, property.computed);
            if (name) references.push({file, node: property, name});
            else onlyApis = false;
          }
          if (identifier === 'globalThis' && onlyApis) return;
        }
      }
      if (identifier === 'globalThis' && parent.object === node) return;
      if (identifier.startsWith('ZetaOfficial')) {
        references.push({file, node, name: identifier});
      } else if (restrictEnvironment && (identifier === 'globalThis' || environment.has(identifier))) {
        report(file, node, `순수 모듈의 ${node.name ?? 'this'} 접근을 어댑터로 옮기고 결과를 인자로 전달하세요.`);
      }
    });
  }

  // Lazy imports run in the detector's frame too, but their globals are not
  // available at startup. Neither global reads nor Node require load ES modules here.
  const imports = new Map();
  for (const edge of references) {
    const {file, node, target} = edge;
    if (!target || node.type === 'CallExpression') continue;
    if (!imports.has(file)) imports.set(file, []);
    imports.get(file).push(edge);
  }
  function detectorModules(includeDynamic) {
    const modules = new Set(['src/character/detect.mjs']);
    for (const file of modules) {
      for (const {node, target} of imports.get(file) ?? []) {
        if (includeDynamic || node.type !== 'ImportExpression') modules.add(target);
      }
    }
    return modules;
  }
  const startup = detectorModules(false);
  const detector = detectorModules(true);

  for (const {file, node, name, target} of references) {
    const to = name ? providers.get(name) : target;
    if (!to) {
      report(file, node, `${name} 제공 모듈이 없습니다. 전역 API 등록을 확인하세요.`);
      continue;
    }
    if (name && to === file) continue; // Idempotent startup guard.
    const frame = startup.has(file) ? startup : detector;
    if (name && frame.has(file) && !frame.has(to)) {
      report(file, node, `${name} 제공자가 얼굴 인식 프레임에 없습니다. 모듈 import 또는 프레임 통신을 사용하세요.`);
    }
    graph.get(file).push({to, node});
    const fromLayer = layers.get(file);
    const toLayer = layers.get(to);
    if (toLayer && !allowedDependencies[fromLayer].includes(toLayer)) {
      report(file, node, `역방향 의존 (${fromLayer} → ${toLayer}) → ${to}. 조립 진입점에서 필요한 동작을 주입하세요.`);
    }
    if (name && scripts.includes(file) && (!scripts.includes(to) || scripts.indexOf(to) >= scripts.indexOf(file))) {
      report(file, node, `manifest에서 ${to}를 소비자보다 먼저 로드하세요.`);
    }
  }

  const visited = new Set();
  function visit(file, stack) {
    if (visited.has(file)) return;
    visited.add(file);
    stack.push(file);
    for (const {to, node} of graph.get(file) ?? []) {
      if (stack.includes(to)) {
        const cycle = [...stack.slice(stack.indexOf(to)), to].join(' → ');
        report(file, node, `순환 의존 ${cycle}. 공통 규칙을 분리하거나 호출부에서 주입하세요.`);
      } else visit(to, stack);
    }
    stack.pop();
  }
  for (const file of graph.keys()) visit(file, []);
  return errors;
}

const entry = process.argv[1];
const script = realpathSync(new URL(import.meta.url));
if (entry && existsSync(entry) && realpathSync(entry) === script) {
  const root = path.resolve(path.dirname(script), '..');
  const read = file => readFileSync(path.join(root, file), 'utf8');
  const sources = new Map();
  function collect(directory) {
    for (const entry of readdirSync(path.join(root, directory), {withFileTypes: true})) {
      const file = posix.join(directory, entry.name);
      if (entry.isDirectory()) collect(file);
      else if (/\.[cm]?js$/.test(file) && !/\.test\.[cm]?js$/.test(file)) sources.set(file, read(file));
    }
  }
  collect('src');
  if (!sources.size) throw new Error('No product modules found');
  const manifest = JSON.parse(read('extension/manifest.json'));
  const errors = checkArchitecture(sources, manifest.content_scripts[0].js);
  if (errors.length) {
    console.error(errors.join('\n'));
    console.error('참고 문서: docs/CONVENTIONS.md#모듈-책임과-중앙화');
    process.exitCode = 1;
  } else console.log(`Architecture verified: ${sources.size} modules`);
}
