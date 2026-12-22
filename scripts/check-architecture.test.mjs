import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, posix} from 'node:path';
import {fileURLToPath} from 'node:url';
import {checkArchitecture} from './check-architecture.mjs';

const cheek = 'src/zeta/official-cheek.js';
const view = 'src/zeta/official-cheek-view.js';
const player = 'src/zeta/official-player.js';
const geometry = 'src/character/face-geometry.mjs';
const zones = 'src/character/official-zones.mjs';
const touchMath = 'src/zeta/official-touch-math.js';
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
  const result = run();
  assert.ifError(result.error);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /official-cheek\.js:1 .*document/);

  writeFileSync(join(dir, cheek), "require('./official-cheek-view.js');");
  writeFileSync(join(dir, view), '');
  const forbidden = run();
  assert.ifError(forbidden.error);
  assert.equal(forbidden.status, 1, forbidden.stderr);
  assert.match(forbidden.stderr, /official-cheek\.js:1 역방향 의존 \(application → adapters\).*official-cheek-view\.js/);
  assert.doesNotMatch(forbidden.stderr, /document|의존 대상을 확인/);

  writeFileSync(join(dir, cheek), "require('./official-touch-math.js');");
  writeFileSync(join(dir, touchMath), '');
  const allowed = run();
  assert.ifError(allowed.error);
  assert.equal(allowed.status, 0, allowed.stderr);
  assert.match(allowed.stdout, /Architecture verified: 3 modules/);
});

test('domain and application report environment access without flagging comments, text or data keys', () => {
  const data = '// chrome.storage\nconst info = {document: "window"}; info.document;';
  for (const file of [touchMath, cheek]) {
    assert.deepEqual(check({[file]: data}), []);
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
  const foreignApi = '; globalThis.ZetaOfficialInput';
  const modelErrors = check({...files, [model]: files[model] + foreignApi}, [input]);
  assert.equal(modelErrors.length, 1);
  assert.match(modelErrors[0], /face-auto\.mjs:1 ZetaOfficialInput.*프레임/);
  const geometryErrors = check({...files, [geometry]: files[geometry] + foreignApi}, [input]);
  assert.equal(geometryErrors.length, 2);
  assert.match(geometryErrors[0], /face-geometry\.mjs:1 ZetaOfficialInput.*프레임/);
  assert.match(geometryErrors[1], /face-geometry\.mjs:1 역방향 의존 \(domain → infrastructure\).*official-input\.js/);
  const early = "globalThis.ZetaOfficialGeometry; import('./face-auto.mjs')";
  const earlyErrors = check({...files, [detector]: early}, [input]);
  assert.equal(earlyErrors.length, 1);
  assert.match(earlyErrors[0], /ZetaOfficialGeometry.*프레임/);
});

test('the five-layer matrix accepts only the documented direct dependencies', () => {
  const representatives = {
    domain: [touchMath, geometry],
    application: [cheek, 'src/zeta/official-action-session.js'],
    adapters: [view, 'src/zeta/official-hover.js'],
    infrastructure: ['src/zeta/official-input.js', 'src/character/face-auto.mjs'],
    bootstrap: [player, 'src/character/detect.mjs'],
  };
  const permitted = {
    domain: ['domain'],
    application: ['domain'],
    adapters: ['domain', 'application', 'adapters'],
    infrastructure: ['domain', 'infrastructure'],
    bootstrap: ['domain', 'application', 'adapters', 'infrastructure'],
  };
  for (const [fromLayer, [from]] of Object.entries(representatives)) {
    for (const [toLayer, [, to]] of Object.entries(representatives)) {
      const edge = fromLayer + ' → ' + toLayer;
      const relative = './' + posix.relative(posix.dirname(from), to);
      const errors = check({[from]: 'require(' + JSON.stringify(relative) + ')', [to]: ''});
      if (permitted[fromLayer].includes(toLayer)) {
        assert.deepEqual(errors, [], edge);
      } else {
        assert.deepEqual(errors, [
          `${from}:1 역방향 의존 (${edge}) → ${to}. 조립 진입점에서 필요한 동작을 주입하세요.`
        ], edge);
      }
    }
  }
});

test('only the face adapter can import the bundled MediaPipe SDK', () => {
  const model = 'src/character/face-auto.mjs';
  const sdk = "import '../../vendor/mediapipe/vision_bundle.mjs'";
  assert.deepEqual(check({[model]: sdk}), []);
  for (const files of [{[geometry]: sdk}, {[model]: "import '../../vendor/mediapipe/other.mjs'"}]) {
    const errors = check(files);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /실제 소스의 상대 경로/);
  }
});

test('static import, re-export, dynamic import and require respect ownership', () => {
  for (const code of [
    "import '../zeta/official-cheek-view.js'",
    "export * from '../zeta/official-cheek-view.js'",
    "import('../zeta/official-cheek-view.js')",
    "require('../zeta/official-cheek-view.js')",
  ]) {
    assert.match(check({[geometry]: code, [view]: ''})[0], /역방향 의존/);
  }
  assert.match(check({[view]: "require('./official-player.js')", [player]: ''})[0], /역방향/);
  assert.match(check({[view]: 'import(target)'})[0], /문자열/);
  assert.match(check({[geometry]: "import 'node:fs'"})[0], /상대 경로/);
  assert.match(check({'src/new.js': ''})[0], /역할/);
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

test('application modules may destructure named domain APIs from globalThis', () => {
  const hair = 'src/zeta/official-hair.js';
  const files = {[touchMath]: 'globalThis.ZetaOfficialTouchMath = {}'};
  for (const read of [
    'const {ZetaOfficialTouchMath: api} = globalThis',
    'let api; ({[`ZetaOfficialTouchMath`]: api} = globalThis)',
    'function init({ZetaOfficialTouchMath: api} = globalThis) { return api; } init();',
  ]) {
    assert.deepEqual(check({...files, [hair]: read}, [touchMath, hair]), []);
    const wrongOrder = check({...files, [hair]: read}, [hair, touchMath]);
    assert.equal(wrongOrder.length, 1);
    assert.match(wrongOrder[0], /official-touch-math\.js를 소비자보다 먼저 로드/);
    for (const [provider, layer] of [[cheek, 'application'], [view, 'adapters']]) {
      const errors = check({[provider]: files[touchMath], [hair]: read}, [provider, hair]);
      assert.deepEqual(errors, [
        `${hair}:1 역방향 의존 (application → ${layer}) → ${provider}. 조립 진입점에서 필요한 동작을 주입하세요.`
      ]);
    }
  }
  for (const key of ['document', '...rest', '[key]: value']) {
    const read = 'const {ZetaOfficialTouchMath, ' + key + '} = globalThis';
    assert.ok(check({...files, [hair]: read}).some(message => message.includes('globalThis')));
  }
  const fallback = 'const {ZetaOfficialTouchMath = document} = globalThis';
  assert.match(check({...files, [hair]: fallback})[0], /document/);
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
  const hair = 'src/zeta/official-hair.js';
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
    assert.match(errors[0], /official-hair\.js:2 역방향 의존 \(application → application\) .*official-cheek\.js/);
  }
  const pair = {[touchMath]: 'this.ZetaOfficialTouchMath = {}', [hair]: 'const {ZetaOfficialTouchMath} = this'};
  assert.deepEqual(check(pair, [touchMath, hair]), []);
  assert.match(check(pair, [hair, touchMath])[0], /먼저 로드/);
  assert.match(check({[view]: 'this.ZetaOfficialUnknown'})[0], /제공 모듈/);
  assert.match(check({...files, [view]: 'this.ZetaOfficialCheek = {}'})[0], /중복/);
});

test('classic this respects pure modules and local receiver boundaries', () => {
  for (const code of ['this.document', 'const {document} = this', '(() => this.chrome)()', 'const scope = this']) {
    const errors = check({[touchMath]: code});
    assert.equal(errors.length, 1, code);
    assert.match(errors[0], /official-touch-math\.js:1 .*인자로 전달/);
  }
  const hair = 'src/zeta/official-hair.js';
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
