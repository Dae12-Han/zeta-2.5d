import test from 'node:test';
import assert from 'node:assert/strict';
import api from './official-action-session.js';
import cheek from './official-cheek.js';

const target = {token: Symbol()};
const tap = '*볼을 손가락으로 콕 찌른다.*';

function fixture() {
  const notices = [], watches = [], writes = [];
  const scene = {
    hasEditor: true, hasVisibleEditor: true, composing: false, focused: false,
    editorState: () => 'same', sameScene: () => true,
    watch(invalidate) {
      const watch = {invalidate, releases: 0, valid: () => !watch.releases, cancel() { this.releases++; }};
      watches.push(watch);
      return watch;
    },
    async stage(text) {
      writes.push(text);
      return {changed: true};
    }
  };
  const actions = api.createActionSession({
    captureAction: token => token === undefined || token === target.token ? {...scene} : null,
    notify: code => notices.push(code)
  });
  return {actions, notices, watches, writes, scene};
}

test('gesture IDs and isolated composer text share a single terminal commit, including re-entry', async () => {
  const {actions, writes, watches, scene} = fixture();
  let press, nested;
  scene.stage = (text, current) => {
    writes.push(text);
    assert.equal(current(), true);
    nested = press.commit('M2');
    return {changed: true};
  };
  press = actions.begin(target);
  assert.equal(await press.commit('M9'), true);
  assert.equal(await nested, false);
  assert.equal(await press.commit('M10'), false);
  press = actions.begin(target);
  assert.equal(await press.commit('unknown'), false);
  assert.equal(await press.commit('M2'), false);
  press = actions.begin();
  assert.equal(await press.commit('직접 지정한 지문'), true);
  assert.deepEqual(writes, [tap, '직접 지정한 지문']);
  assert.deepEqual(watches.map(w => w.releases), [1, 1, 1]);
});

test('T47: preview is fixed at press, ambiguous and unselected targets cannot start it', async () => {
  const {actions, scene, writes, notices} = fixture();
  scene.hasEditor = false;
  assert.equal(actions.begin(target), null);
  assert.equal(notices.at(-1), 'missing');
  scene.hasVisibleEditor = false;
  assert.equal(actions.begin(), null);
  assert.equal(actions.begin({token: Symbol()}), null);
  const preview = actions.begin(target);
  assert.equal(preview.preview, true);
  scene.hasEditor = true;
  scene.hasVisibleEditor = true;
  assert.equal(preview.valid(), true);
  assert.equal(await preview.commit('M10'), false);
  assert.deepEqual(writes, []);
  assert.equal(await actions.begin(target).commit('M10'), true);
  assert.deepEqual(writes, ['*볼을 살짝 잡아당긴다.*']);
});

test('cancellation, scene round trips and editor changes cannot be reversed by a later release', async () => {
  const {actions, scene, watches, writes, notices} = fixture();
  let invalidations = 0;
  const stale = actions.begin(target, () => invalidations++);
  watches[0].invalidate();
  watches[0].invalidate();
  assert.equal(invalidations, 1);
  assert.equal(await stale.commit('M2'), false);
  const cancelled = actions.begin(target);
  cancelled.cancel();
  assert.equal(await cancelled.commit('M9'), false);
  let state = 'same', same = true;
  scene.editorState = () => state;
  scene.sameScene = () => same;
  for (const changed of ['replaced', 'missing']) {
    const press = actions.begin(target);
    state = changed;
    assert.equal(press.valid(), false);
    assert.equal(notices.at(-1), changed);
    state = 'same';
    assert.equal(await press.commit('M9'), false);
  }
  const other = actions.begin(target);
  same = false;
  assert.equal(other.valid(), false);
  same = true;
  assert.equal(await other.commit('M9'), false);
  assert.deepEqual(writes, []);
  assert.ok(watches.every(w => w.releases === 1));
});

test('80ms confirmation cannot overwrite a deferred, rejected or subsequent press', async () => {
  for (const mode of ['deferred', 'unfocused', 'missing', 'next', 'cancel']) {
    const {actions, scene, watches, notices} = fixture();
    let reject, isCurrent;
    scene.stage = (text, current) => new Promise((_, fail) => { reject = fail; isCurrent = current; });
    const pending = actions.begin(target).commit('M2');
    assert.equal(actions.begin({token: Symbol()}), null);
    assert.equal(isCurrent(), true);
    scene.composing = mode === 'deferred' || mode === 'unfocused';
    scene.focused = mode === 'deferred';
    scene.hasEditor = mode !== 'missing';
    if (mode === 'cancel') actions.cancel();
    else {
      const next = actions.begin(target);
      if (scene.focused) assert.deepEqual(next, {deferred: true});
      else if (mode !== 'next') assert.equal(next, null);
      if (scene.composing) assert.equal(notices.at(-1), 'composing');
      if (mode === 'missing') assert.equal(notices.at(-1), 'missing');
    }
    assert.equal(isCurrent(), false);
    assert.equal(watches[0].releases, 1);
    const before = notices.slice();
    reject(new Error('late rejection'));
    assert.equal(await pending, false);
    assert.deepEqual(notices, before);
    if (mode === 'next') assert.equal(watches[1].releases, 0);
    actions.cancel();
    assert.ok(watches.every(w => w.releases === 1));
  }
});

test('duplicate and failed input leave visual recovery independent until disposal or session stop', async () => {
  const {actions, watches, notices, scene} = fixture();
  const invalid = [];
  let attempts = 0;
  scene.stage = () => {
    if (++attempts === 2) throw new Error('write failed');
    return {changed: attempts > 2};
  };
  const first = actions.begin(target);
  const view = first.watchView(1, id => invalid.push(id));
  assert.equal(await first.commit('M9'), false);
  assert.equal(view.valid(), true);
  view.dispose();
  view.dispose();
  const next = actions.begin(target);
  const recovery = next.watchView(2, id => invalid.push(id));
  assert.equal(await next.commit('M2'), false);
  assert.equal(notices.at(-1), 'failure');
  assert.equal(await next.commit('M2'), false);
  assert.equal(attempts, 2);
  assert.equal(recovery.valid(), true);
  actions.cancel();
  actions.cancel();
  assert.deepEqual(invalid, [2]);
  assert.equal(recovery.valid(), false);
  assert.ok(watches.every(w => w.releases === 1));
  assert.equal(await actions.begin(target).commit('M9'), true);
});

test('synchronous invalidation while installing either watch releases exactly once', () => {
  const {actions, scene, watches} = fixture();
  const install = scene.watch;
  let calls = 0;
  scene.watch = invalidate => {
    const watch = install(invalidate);
    invalidate();
    return watch;
  };
  assert.equal(actions.begin(target, () => calls++), null);
  scene.watch = install;
  const handle = actions.begin(target);
  handle.cancel();
  assert.equal(handle.watchView(1, () => calls++), null);
  let view = false;
  scene.watch = invalidate => {
    const watch = install(invalidate);
    if (view) invalidate();
    return watch;
  };
  const next = actions.begin(target);
  view = true;
  assert.equal(next.watchView(2, () => calls++), null);
  actions.cancel();
  assert.equal(calls, 2);
  assert.deepEqual(watches.map(w => w.releases), [1, 1, 1, 1]);
});

test('cheek cannot open a view after synchronous invalidation and accepts the next press', async () => {
  const {actions, scene, watches, writes} = fixture();
  const install = scene.watch;
  scene.watch = invalidate => {
    const watch = install(invalidate);
    if (watches.length === 2) invalidate();
    return watch;
  };
  let prepared = 0;
  const session = cheek.createCheekSession({
    begin: actions.begin,
    prepare() { prepared++; return true; },
    present: () => true,
    reset() {}
  });
  const point = {x: 0, y: 0, id: 1};
  const actor = {...target, zone: {part: 'left', x: 0, y: 0, rx: 14, ry: 12}};
  assert.equal(session.down(point, actor), false);
  assert.equal(prepared, 0);
  assert.deepEqual(watches.map(w => w.releases), [1, 1]);
  assert.equal(session.down(point, actor), true);
  assert.equal(await session.up(point, actor), true);
  assert.deepEqual(writes, [tap]);
  actions.cancel();
  assert.deepEqual(watches.map(w => w.releases), [1, 1, 1, 1]);
});

test('a cancelled press cannot restore a selection cleared by a cast change', () => {
  const {actions, scene, writes} = fixture();
  const events = [];
  let id = 0;
  scene.brighten = () => {
    const name = ++id;
    return {
      hide: () => events.push(['hide', name]),
      resume: () => events.push(['resume', name]),
      dispose: () => events.push(['dispose', name])
    };
  };
  const first = actions.begin(target);
  first.select();
  first.cancel(); // A hair tap has no text to commit.
  const next = actions.begin(target);
  actions.clearSelection();
  next.cancel();
  next.select();
  actions.clearSelection();
  assert.deepEqual(events, [['hide', 1], ['dispose', 1], ['dispose', 2]]);
  assert.deepEqual(writes, []);
});
