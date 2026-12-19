import test from 'node:test';
import assert from 'node:assert/strict';
import {checkArchitecture} from './check-architecture.mjs';

const cheek = 'src/zeta/official-cheek.js';
const view = 'src/zeta/official-cheek-view.js';
const player = 'src/zeta/official-player.js';
const geometry = 'src/character/face-geometry.mjs';
const zones = 'src/character/official-zones.mjs';
const check = (files, scripts = []) => checkArchitecture(new Map(Object.entries(files)), scripts);

test('policy diagnostics point to code, ignoring comments, text and data field names', () => {
  const data = '// chrome.storage\nconst info = {document: "window"}; info.document;';
  assert.deepEqual(check({[cheek]: data}), []);
  for (const code of ['document.body', 'chrome?.storage', 'window.location', 'globalThis["document"]',
    'const {chrome} = globalThis', 'fetch("/")', 'const x = `value ${document.title}`']) {
    const errors = check({[cheek]: data + '\n' + code});
    assert.match(errors[0], /official-cheek\.js:3 .*인자로 전달/);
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
  for (const file of [model, geometry]) {
    const errors = check({...files, [file]: files[file] + '; globalThis.ZetaOfficialInput'}, [input]);
    assert.ok(errors.some(message => message.startsWith(file + ':1 ') && /ZetaOfficialInput.*프레임/.test(message)));
  }
  const early = "globalThis.ZetaOfficialGeometry; import('./face-auto.mjs')";
  assert.match(check({...files, [detector]: early}, [input])[0], /ZetaOfficialGeometry.*프레임/);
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

test('policies may destructure only named policy APIs from globalThis', () => {
  const hair = 'src/zeta/official-hair.js';
  const files = {[cheek]: 'globalThis.ZetaOfficialCheek = {}'};
  for (const read of [
    'const {ZetaOfficialCheek: api} = globalThis',
    'let api; ({[`ZetaOfficialCheek`]: api} = globalThis)',
    'function init({ZetaOfficialCheek: api} = globalThis) { return api; } init();',
  ]) {
    assert.deepEqual(check({...files, [hair]: read}, [cheek, hair]), []);
    assert.match(check({...files, [hair]: read}, [hair, cheek])[0], /먼저 로드/);
    assert.match(check({[view]: files[cheek], [hair]: read})[0], /역방향/);
  }
  for (const key of ['document', '...rest', '[key]: value']) {
    const read = 'const {ZetaOfficialCheek, ' + key + '} = globalThis';
    assert.ok(check({...files, [hair]: read}).some(message => message.includes('globalThis')));
  }
  const fallback = 'const {ZetaOfficialCheek = document} = globalThis';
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
