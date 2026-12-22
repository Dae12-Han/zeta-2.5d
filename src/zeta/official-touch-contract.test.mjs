import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {setImmediate} from 'node:timers/promises';
import {types} from 'node:util';
import {runInNewContext} from 'node:vm';

const point = {id: 1, x: 150, y: 66};
const end = {...point, x: 162};
const size = {width: 300, height: 400};
const bounds = {left: 0, top: 0, right: 300, bottom: 400, ...size};
const zone = {x: 150, y: 66, rx: 35, ry: 20};
const visible = {getClientRects: () => [1], checkVisibility: () => true};
const url = 'https://assets-labs.zeta-ai.io/assets/A.webp';

function scriptLoader(context) {
  return name => {
    const source = readFileSync(new URL('./official-' + name + '.js', import.meta.url), 'utf8');
    runInNewContext(source, context, {filename: 'official-' + name + '.js'});
  };
}

function keys(value, ...expected) {
  assert.deepEqual(Reflect.ownKeys(value).sort(), expected.sort());
}

function noReferences(value, forbidden, seen = new Set()) {
  assert.ok(!forbidden.includes(value), 'external reference in touch data');
  if (!value || !['object', 'function'].includes(typeof value) || seen.has(value)) return;
  seen.add(value);
  // The player runs in a VM context, so instanceof would miss its collections.
  if (types.isMap(value)) {
    for (const [key, item] of value) {
      noReferences(key, forbidden, seen);
      noReferences(item, forbidden, seen);
    }
  } else if (types.isSet(value)) {
    for (const item of value) noReferences(item, forbidden, seen);
  }
  for (const key of Reflect.ownKeys(value)) noReferences(value[key], forbidden, seen);
}

test('touch data checks cross-realm Map keys, values and Set entries even in cycles', () => {
  const image = {}, signal = {};
  const forbidden = [image, signal];
  const {map, set} = runInNewContext('({map: new Map(), set: new Set()})');
  map.set('links', set);
  set.add(map);
  const frame = {zone: {metadata: map}};
  noReferences(frame, forbidden);
  for (const leak of [() => map.set(image, 1), () => map.set(1, {image}), () => set.add({signal})]) {
    leak();
    assert.throws(() => noReferences(frame, forbidden), /external reference/);
    map.delete(image);
    map.delete(1);
  }
});

// Use the shipped entry, DOM adapter, policies, router, sessions and both views.
// Observe the arguments at each boundary without replacing their decisions.
async function mount(part) {
  const win = new EventTarget();
  win.top = win;
  win.navigation = new EventTarget();
  const rect = Object.create(bounds); // Like DOMRect, no own coordinate fields.
  const image = {...visible, alt: 'A', src: url, closest: () => null, isConnected: true,
    naturalWidth: 300, naturalHeight: 400, complete: true, getBoundingClientRect: () => rect};
  const images = [image];
  const dialogue = {contains: node => node !== image, parentElement: {querySelectorAll: () => images}};
  const editor = {closest: () => null};
  const actor = {token: Symbol(), name: 'A', url, image, dialogue};
  const state = {editor, actor, handles: [], watches: [], frames: [], surfaces: [], writes: [],
    selections: [], comparisons: [], disposed: 0};
  const document = Object.assign(new EventTarget(), {
    activeElement: editor,
    querySelectorAll: () => ['Next', 'Report', 'Play directing'].map(title =>
      ({...visible, title, parentElement: dialogue, getAttribute: () => null})),
    createTreeWalker: () => ({nextNode: () => false})
  });
  const context = {
    window: win, document, URL, NodeFilter: {}, AbortController, performance,
    getComputedStyle: () => ({objectFit: 'contain'}),
    location: {origin: 'https://labs.zeta-ai.io', pathname: '/ko/vn/rooms/A'},
    MutationObserver: class {
      observe() {}
      disconnect() {}
      takeRecords() { return []; }
    },
    queueMicrotask() {}, requestAnimationFrame: () => 1, cancelAnimationFrame() {}, setTimeout: () => 1, clearTimeout() {},
    chrome: {storage: {local: {async get() { return {}; }}, onChanged: {addListener() {}}}},
    ZetaOfficialInput: {createOfficialComposer: () => ({
      editor: () => state.editor, isComposing: () => !!state.composing,
      editorState: () => ({node: state.editor, hasVisibleEditor: !!state.editor || state.ambiguous}),
      async stage(text) { state.writes.push(text); return {changed: true}; }
    })},
    ZetaOfficialToggleView: {createToggleView: () => ({show() {}, detach() {}, setActors() {}, inform() {}})},
    ZetaOfficialDetectorClient: {createDetectorClient: () => ({dispose() {}})},
    ZetaOfficialCalibrationStore: {createCalibrationStore: () => ({})},
    ZetaOfficialHover: {start({registerPick}) {
      registerPick({actorFor: token => token === state.actor.token ? state.actor : null});
    }},
    ZetaOfficialCheekPointer: {mount({signal, session, imageFor}) {
      Object.assign(state, {signal, session, imageFor});
    }}
  };
  const run = scriptLoader(context);
  for (const name of ['draft', 'action-session', 'player-session', 'touch-settings', 'touch-math',
    'touch-router', 'scene', 'hair', 'cheek', 'touch-surface-layout', 'touch-surface']) run(name);
  context.ZetaOfficialTouchSurface = {...context.ZetaOfficialTouchSurface, openSurface(options) {
    state.surfaces.push(options);
    return {ctx: {canvas: size, isContextLost: () => false}, texture: size,
      offset: () => ({x: 0, y: 0}), dispose() { state.disposed++; }};
  }};
  const scene = context.ZetaOfficialScene;
  context.ZetaOfficialScene = {
    selectSprite(...args) { state.selections.push(args); return scene.selectSprite(...args); },
    sameScene(...args) { state.comparisons.push(args); return scene.sameScene(...args); }
  };
  for (const name of ['dialogue-history', 'player-dom', 'hair-view', 'cheek-view', 'calibration-dialog', 'reply-highlight-view']) run(name);
  for (const kind of ['Hair', 'Cheek']) {
    const key = 'ZetaOfficial' + kind, create = 'create' + kind + 'Session';
    const api = context[key];
    context[key] = {...api, [create](ports) {
      return api[create]({...ports,
        begin(...args) {
          const handle = ports.begin(...args);
          state.handles.push(handle);
          if (!handle || handle.deferred) return handle;
          return {...handle, watchView(...args) {
            const watch = handle.watchView(...args);
            state.watches.push(watch);
            return watch;
          }};
        },
        prepare(frame) {
          state.frames.push(frame);
          state.beforePrepare?.();
          return ports.prepare(frame);
        }
      });
    }};
  }
  // A future field on any upstream handle must stay outside both gesture sessions.
  const {createActionSession} = context.ZetaOfficialActionSession;
  context.ZetaOfficialActionSession = {createActionSession(options) {
    const actions = createActionSession(options);
    return {...actions, begin(...args) {
      const handle = actions.begin(...args);
      if (!handle) return null;
      if (handle.deferred) return {...handle, editor};
      return {...handle, image, watchView(...args) {
        const watch = handle.watchView(...args);
        return watch && {...watch, extra: {signal: state.signal}};
      }};
    }};
  }};
  run('player');
  await setImmediate();
  const target = {token: actor.token, zone: {...zone, part, faceWidth: 100, faceTop: 100, source: {x: 0, y: 0, ...size}}};
  const replace = () => {
    images[0] = {...image};
    state.actor = {...actor, token: Symbol(), image: images[0]};
  };
  return Object.assign(state, {win, images, target, replace, down: () => state.session.down(point, target),
    up: () => state.session.up(end, target), forbidden: [image, actor, dialogue, editor, state.signal, rect]});
}

for (const part of ['hair', 'left', 'right']) {
  test(part + ' keeps the initial token and exposes only value data and narrow callbacks', async () => {
    const m = await mount(part);
    assert.equal(m.down(), true);
    const [handle] = m.handles, [watch] = m.watches, [frame] = m.frames;
    noReferences([handle, watch, frame], m.forbidden);
    keys(handle, 'preview', 'valid', 'cancel', 'commit', 'select', 'watchView');
    keys(watch, 'valid', 'dispose');
    keys(frame, 'generation', 'token', 'zone', 'carry', 'valid', 'painted', 'stop');
    assert.equal(handle.preview, false);
    assert.equal(frame.token, m.target.token);
    assert.equal(m.surfaces[0].image, m.actor.image);
    await m.up();
    assert.equal(m.writes.length, 1);
    assert.ok(m.comparisons.length);
    for (const snapshot of m.comparisons.flat()) {
      keys(snapshot, 'key', 'dialogue', 'line', 'sprite');
      keys(snapshot.sprite, 'image', 'url', 'name');
      assert.equal(snapshot.dialogue, m.comparisons[0][0].dialogue);
      assert.equal(snapshot.sprite.image, m.comparisons[0][0].sprite.image);
    }
    noReferences([m.selections, m.comparisons], m.forbidden);
    m.win.dispatchEvent(new Event('pagehide'));
    assert.equal(m.disposed, 1);
    assert.ok(!m.imageFor(m.target.token));
  });

  test(part + ' rejects missing, substituted and expired tokens even for an identical portrait', async () => {
    const m = await mount(part);
    for (const token of [undefined, Symbol()]) {
      assert.equal(m.session.down(point, {...m.target, token}), false);
    }
    m.beforePrepare = m.replace;
    assert.equal(m.down(), false);
    assert.equal(m.down(), false);
    assert.equal(m.surfaces.length, 0);
    assert.equal(m.writes.length, 0);

    const held = await mount(part);
    assert.equal(held.down(), true);
    held.actor = {...held.actor, token: Symbol()};
    await held.up();
    assert.equal(held.writes.length, 0);
    assert.equal(held.disposed, 1);
  });

  test(part + ' preserves IME deferral and preview until release', async () => {
    const m = await mount(part);
    m.composing = true;
    assert.ok(m.down());
    keys(m.handles[0], 'deferred');
    assert.equal(m.handles[0].deferred, true);
    await m.up();
    assert.equal(m.frames.length, 0);
    m.composing = false;
    const editor = m.editor;
    m.editor = null;
    m.ambiguous = true;
    assert.equal(m.down(), false);
    m.ambiguous = false;
    assert.equal(m.down(), 'preview');
    assert.equal(m.handles.at(-1).preview, true);
    m.editor = editor;
    await m.up();
    assert.equal(m.writes.length, 0);
  });
}

test('hover passes tokens and numeric bounds, preserves dialogue-only zones and retires replaced actors', () => {
  const rect = Object.create(bounds);
  const image = {isConnected: true, complete: true, src: url, naturalWidth: 300, naturalHeight: 400,
    closest: () => null, getBoundingClientRect: () => rect};
  let actor = {image, url, dialogue: {contains: () => false}};
  let currentImage = image;
  const element = {style: {}, setAttribute() {}, append() {}, remove() {}, querySelectorAll: () => []};
  const frames = [], placements = [], projections = [], patches = [], picks = [], replacements = [];
  let refresh, resolutionPorts, dialogueChanges = 0, outlineCancels = 0;
  const context = {
    window: new EventTarget(), document: Object.assign(new EventTarget(), {
      createElement: tag => tag === 'img' ? Object.assign(new EventTarget(), {style: {}}) : element,
      elementFromPoint: () => currentImage
    }),
    chrome: {runtime: {getURL: path => 'chrome-extension://test/' + path}},
    CSSStyleSheet: class {}, MutationObserver: class { constructor(callback) { refresh = callback; } observe() {} },
    ResizeObserver: class { observe() {} disconnect() {} },
    getComputedStyle: () => ({}), devicePixelRatio: 1,
    requestAnimationFrame: fn => frames.push(fn), cancelAnimationFrame() {}
  };
  const run = scriptLoader(context);
  for (const name of ['scene', 'dialogue-history', 'player-dom', 'touch-math', 'touch-surface-layout', 'touch-surface', 'hair', 'hover-policy', 'hover-actors']) run(name);
  const policy = context.ZetaOfficialHoverPolicy;
  context.ZetaOfficialHoverPolicy = {...policy,
    placement(...args) { placements.push(args); return policy.placement(...args); },
    project(...args) { projections.push(args); return policy.project(...args); },
    pickTouch(...args) { picks.push(args[0]); return policy.pickTouch(...args); }
  };
  run('hover-occlusion');
  run('hand-cursor-view');
  run('hover');
  const {imageRect} = context.ZetaOfficialPlayerDOM;
  const zoneIssue = context.ZetaOfficialTouchSurface.createZoneIssue({
    hairPatch(...args) { patches.push(args); return context.ZetaOfficialHair.hairPatch(...args); }
  });
  let targets;
  context.ZetaOfficialHover.start({
    root: {querySelector: () => element}, signal: new AbortController().signal, imageRect,
    resolve: () => [actor], onActors() {}, registerPick: value => { targets = value; },
    onDialogueChange() { dialogueChanges++; },
    createResolution(ports) {
      resolutionPorts = ports;
      return {
        replace: actors => replacements.push(actors), requestOutline() {},
        cancelOutline() { outlineCancels++; }
      };
    }, zoneIssue,
    supportsSurface: node => node === currentImage
  });
  frames.shift()();
  assert.equal(targets.pick(point.x, point.y), null);
  assert.equal(placements.length, 1);
  const [{token}] = replacements[0];
  const face = {...size, faceWidth: 100, faceTop: 100, zones: [{...zone, part: 'hair'}]};
  const coverage = {...size, cols: 1, rows: 1, bits: Uint8Array.of(1)};
  resolutionPorts.onResult(token, {face});
  const hit = targets.pick(point.x, point.y);
  assert.equal(picks.at(-1)[0].actor, token);
  assert.equal(hit?.token, token);
  resolutionPorts.onResult(token, {coverage});
  const near = targets.pick(point.x + zone.rx + 1, point.y);
  assert.equal(near?.token, token);
  assert.equal(near.near, true);
  const release = targets.pick(point.x, point.y + 100, hit);
  assert.equal(release?.token, token);
  assert.equal(release.onPortrait, true);
  noReferences([hit, near, release], [actor, image, rect, coverage]);
  for (const [dimensions] of placements) assert.deepEqual({...dimensions}, size);
  assert.ok(projections.length && patches.length);
  for (const [, box] of [...placements, ...projections, ...patches]) assert.deepEqual({...box}, bounds);
  noReferences([picks, placements, projections, patches], [actor, image, rect]);

  function update() {
    // Drain older paint callbacks and the refresh requested by the observer.
    refresh();
    for (const callback of frames.splice(0)) callback();
  }

  const first = targets.actorFor(token);
  actor = {...actor, dialogue: {contains: () => false}};
  update();
  assert.equal(dialogueChanges, 1);
  assert.equal(outlineCancels, 1);
  assert.equal(replacements.length, 1);
  assert.equal(targets.actorFor(token), first);
  assert.equal(first.dialogue, actor.dialogue);
  assert.equal(first.face, face);
  assert.equal(targets.pick(point.x, point.y)?.token, token);

  currentImage = {...image};
  actor = {...actor, image: currentImage};
  update();
  assert.equal(replacements.length, 2);
  const [{token: replacement}] = replacements[1];
  assert.notEqual(replacement, token);
  assert.equal(targets.actorFor(token), undefined);
  assert.equal(resolutionPorts.isCurrent(token), false);
  resolutionPorts.onResult(token, {face});
  assert.equal(targets.actorFor(replacement).face, undefined);
  assert.equal(targets.pick(point.x, point.y), null);
  resolutionPorts.onResult(replacement, {face});
  assert.equal(targets.pick(point.x, point.y)?.token, replacement);
});
