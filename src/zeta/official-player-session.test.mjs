import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {setImmediate} from 'node:timers/promises';
import api from './official-player-session.js';
import settings from './official-touch-settings.js';
import calibration from './official-calibration.js';
import scene from './official-scene.js';
import hoverPolicy from './official-hover-policy.js';

function fixture() {
  const calls = [], mounts = [], closes = [];
  const player = api.createPlayerSession({
    resetBinding: () => calls.push('reset'),
    showToggle: enabled => calls.push(enabled ? 'on' : 'off'),
    detachToggle: () => calls.push('detach'),
    mount(generation) {
      const ports = {
        stop: () => calls.push('stop'),
        canEdit: token => token !== 'stale',
        cancelTouch: () => calls.push('cancelTouch'),
        pause: value => calls.push(value ? 'pause' : 'resume'),
        openEdit(token, close) {
          closes.push(close);
          calls.push('open');
          return () => {
            calls.push('abort');
            close(null);
          };
        },
        applyFace: (token, face) => calls.push([token, face]),
        notify: code => calls.push(code)
      };
      mounts.push({generation, ports});
      return ports;
    }
  });
  return {player, calls, mounts, closes};
}

test('same room is mounted once, toggles keep the editor binding and leave detaches once', () => {
  const {player, calls, mounts} = fixture();
  player.sync('A', true);
  player.sync('A', true);
  assert.equal(mounts.length, 1);
  calls.length = 0;
  player.sync('A', false);
  player.sync('A', false);
  assert.equal(calls.filter(c => c === 'stop').length, 1);
  assert.ok(calls.includes('off'));
  assert.ok(!calls.includes('reset') && !calls.includes('detach'));
  player.sync('A', true);
  assert.equal(mounts.length, 2);
  assert.notEqual(mounts[0].generation, mounts[1].generation);
  calls.length = 0;
  player.leave();
  player.leave();
  player.sync(null, true);
  assert.deepEqual(calls, ['stop', 'reset', 'detach']);
  player.sync('A', true);
  assert.equal(mounts.length, 3);
});

test('A → B → A invalidates a saving editor before synchronous abort and late success', () => {
  const {player, calls, mounts, closes} = fixture();
  player.sync('A', true);
  player.edit('actor');
  mounts[0].ports.openEdit = () => assert.fail('duplicate edit');
  player.edit('actor');
  player.sync('B', true);
  player.sync('A', true);
  assert.equal(mounts.length, 3);
  assert.equal(calls.filter(c => c === 'stop').length, 2);
  assert.equal(calls.filter(c => c === 'abort').length, 1);
  assert.ok(!calls.includes('resume'), 'an aborted generation must not restart hover');
  player.edit('actor');
  calls.length = 0;
  closes[0]('late');
  assert.equal(player.editing, true);
  assert.deepEqual(calls, []);
  closes[1]('new');
  closes[1]('duplicate');
  assert.deepEqual(calls, ['resume', ['actor', 'new'], 'saved']);
  assert.equal(player.editing, false);
});

test('reserve before cancellation, reject stale actors and release only the matching edit', () => {
  const {player, calls, mounts, closes} = fixture();
  player.sync('A', true);
  calls.length = 0;
  player.edit('stale');
  assert.deepEqual(calls, []);
  mounts[0].ports.cancelTouch = () => {
    assert.equal(player.editing, true);
    calls.push('cancelTouch');
    player.edit('other');
  };
  player.edit('first');
  player.cancelEdit();
  player.cancelEdit();
  assert.deepEqual(calls, ['cancelTouch', 'pause', 'open', 'abort', 'resume']);
  player.edit('second');
  closes[0]('stale');
  assert.equal(player.editing, true);
  closes[1](null);
  assert.equal(player.editing, false);
  assert.equal(calls.filter(c => c === 'resume').length, 2);
  assert.ok(!calls.includes('saved'));
});

test('a newer edit that closes during hover resume still owns the result', () => {
  const {player, calls, mounts, closes} = fixture();
  player.sync('A', true);
  player.edit('old');
  const {ports} = mounts[0];
  const pause = ports.pause;
  ports.pause = value => {
    ports.pause = pause;
    pause(value);
    player.edit('new');
    closes[1]('new face');
  };

  closes[0]('old face');
  assert.deepEqual(calls.filter(Array.isArray), [['new', 'new face']]);
  assert.equal(calls.filter(call => call === 'saved').length, 1);
  assert.equal(player.editing, false);
});

test('rejection, throwing open and synchronous close all allow an explicit retry', () => {
  const {player, calls, mounts} = fixture();
  player.sync('A', true);
  const {ports} = mounts[0];
  const open = ports.openEdit;
  ports.openEdit = () => null;
  player.edit('a');
  assert.equal(player.editing, false);
  ports.openEdit = () => { throw new Error('view unavailable'); };
  player.edit('b');
  assert.equal(calls.at(-1), 'openFailed');
  ports.openEdit = (token, close) => {
    close(null);
    return () => close('stale');
  };
  player.edit('c');
  assert.equal(calls.filter(c => c === 'resume').length, 3);
  ports.openEdit = open;
  player.edit('d');
  assert.equal(player.editing, true);
  player.leave();
  assert.equal(player.editing, false);
  assert.ok(!calls.includes('saved'));
});

// Run the real entry and watch cleanup without a browser. Only external events,
// rendering, gesture routing and persistence are simulated here.
test('player assembly releases watches on pagehide and cleans up a failed restart', async () => {
  const win = new EventTarget();
  win.top = win;
  win.navigation = new EventTarget();
  const visible = {getClientRects: () => [1], checkVisibility: () => true};
  const actor = {
    token: Symbol(), name: 'A', url: 'https://assets-labs.zeta-ai.io/assets/A.webp', width: 300, height: 400,
    bitmapSize: {width: 600, height: 800},
    image: {...visible, alt: 'A', closest: () => null, srcset: 'A.webp 2x', complete: true,
      naturalWidth: 300, naturalHeight: 400, getBoundingClientRect: () => ({width: 300, height: 400})}
  };
  actor.image.src = actor.url;
  const dialogue = {contains: () => true, parentElement: {querySelectorAll: () => [actor.image]}};
  const document = Object.assign(new EventTarget(), {
    querySelectorAll: () => ['Next', 'Report', 'Play directing'].map(title =>
      ({...visible, title, parentElement: dialogue, getAttribute: () => null})),
    createTreeWalker: () => ({nextNode: () => false})
  });
  const detectors = [], measured = [], resolved = [];
  const bindings = [], subscriptions = [], notices = [], watches = [], writes = [], applied = [];
  let change, calibrate, view, beginHair, beginCheek, reads = 0, pointers = 0, failHover = false;
  const context = {
    window: win, document, URL, NodeFilter: {}, AbortController, getComputedStyle: () => ({objectFit: 'contain'}),
    createImageBitmap: async image => {
      assert.equal(image, actor.image);
      return {...actor.bitmapSize, close() {}};
    },
    location: {origin: 'https://labs.zeta-ai.io', pathname: '/ko/vn/rooms/A'},
    MutationObserver: class {
      constructor() { this.disconnects = 0; watches.push(this); }
      observe() {}
      takeRecords() { return []; }
      disconnect() { this.disconnects++; }
    },
    chrome: {storage: {
      local: {async get() { reads++; return {}; }},
      onChanged: {addListener(fn) { change = fn; }}
    }},
    ZetaOfficialScene: scene, ZetaOfficialPlayerSession: api, ZetaOfficialTouchSettings: settings,
    ZetaOfficialInput: {createOfficialComposer({binding}) {
      binding.closest = () => null;
      bindings.push(binding);
      return {editor: () => binding, isComposing: () => false, editorState: () => ({node: binding, hasVisibleEditor: true})};
    }},
    ZetaOfficialToggleView: {createToggleView({onCalibrate}) {
      calibrate = onCalibrate;
      return {show() {}, detach() {}, setActors() {}, inform: message => notices.push(message)};
    }},
    ZetaOfficialTouchSurface: {createZoneIssue: () => () => null, supportsSurface: () => true},
    ZetaOfficialDetectorClient: {createDetectorClient() {
      const client = {
        requests: [], disposals: 0,
        detect({url}) {
          client.requests.push(url);
          return {promise: Promise.resolve({face: null}), cancel() {}};
        },
        dispose() { this.disposals++; }
      };
      detectors.push(client);
      return client;
    }},
    ZetaOfficialHover: {start({signal, registerPick, createResolution}) {
      subscriptions.push(signal);
      const actorFor = token => token === actor.token ? actor : null;
      const resolution = createResolution({
        actorFor, isCurrent: token => !!actorFor(token), needsOutline: () => false,
        onStatus() {}, onReady() {}, onResult: token => resolved.push(token)
      });
      signal.addEventListener('abort', resolution.dispose, {once: true});
      resolution.replace([{token: actor.token, url: actor.url, width: actor.width, height: actor.height}]);
      if (failHover) throw new Error('hover unavailable');
      registerPick({
        actorFor, pause() {},
        apply: (...args) => applied.push(args)
      });
    }},
    ZetaOfficialCalibration: calibration,
    ZetaOfficialCalibrationView: {openCalibration(options) {
      view = options;
      options.signal.addEventListener('abort', () => options.onClose(null), {once: true});
    }},
    ZetaOfficialCalibrationStore: {createCalibrationStore: () => ({
      read(url, size) { measured.push([url, size.width, size.height]); return null; },
      write: (url, face) => new Promise((resolve, reject) => writes.push({url, face, resolve, reject}))
    })},
    ZetaOfficialHoverPolicy: {...hoverPolicy, project: () => []},
    ZetaOfficialCheek: {createCheekSession({begin}) { beginCheek = begin; }}, ZetaOfficialCheekView: {createCheekView() {}},
    ZetaOfficialHair: {createHairSession({begin}) { beginHair = begin; }}, ZetaOfficialHairView: {createHairView() {}},
    ZetaOfficialTouchRouter: {createTouchRouter() {}},
    ZetaOfficialCheekPointer: {mount() { pointers++; return () => {}; }}
  };
  const run = name => runInNewContext(readFileSync(new URL(name, import.meta.url), 'utf8'), context);
  run('./official-draft.js');
  run('./official-action-session.js');
  run('./official-face-resolution.js');
  run('./official-dialogue-history.js');
  run('./official-player-dom.js');
  run('./official-calibration-dialog.js');
  run('./official-reply-highlight-view.js');
  run('./official-player.js');
  await setImmediate();
  const setting = value => change({officialTouchEnabled: {newValue: value}}, 'local');
  setting(true);
  assert.equal(pointers, 1);
  assert.deepEqual(measured, [[actor.url, 600, 800]]);
  assert.deepEqual(resolved, [actor.token]);
  assert.deepEqual(detectors[0].requests, [actor.url]);
  setting(false);
  assert.ok(subscriptions[0].aborted);
  setting(true);
  assert.equal(bindings[1], bindings[0]);
  const hair = beginHair({token: actor.token, zone: {part: 'hair'}});
  const cheek = beginCheek({token: actor.token, zone: {part: 'left'}});
  for (const handle of [hair, cheek]) assert.ok(!('image' in handle) && !('signal' in handle));
  cheek.cancel();
  assert.deepEqual(watches.map(w => w.disconnects), [1, 1]);
  watches.length = 0;
  const handle = context.ZetaOfficialPlayer.begin();
  const recovery = handle.watchView(1, () => {});
  win.dispatchEvent(new Event('pagehide'));
  setting(true);
  assert.equal(pointers, 2);
  assert.ok(subscriptions[1].aborted);
  assert.deepEqual(watches.map(w => w.disconnects), [1, 1]);
  handle.cancel();
  recovery.dispose();
  assert.deepEqual(watches.map(w => w.disconnects), [1, 1]);
  win.dispatchEvent(Object.assign(new Event('pageshow'), {persisted: true}));
  await setImmediate();
  assert.equal(reads, 2);
  assert.equal(pointers, 3);
  assert.deepEqual(detectors.map(d => d.requests), [[actor.url], [], [actor.url]]);
  assert.deepEqual(detectors.map(d => d.disposals), [1, 1, 0]);
  assert.notEqual(bindings[2], bindings[1]);

  calibrate(actor, {});
  const editor = view.session;
  assert.equal(context.ZetaOfficialPlayer.begin(), null);
  assert.ok(editor.draw({x: 0, y: 0}, {x: 200, y: 200}));
  const first = editor.apply();
  assert.equal(await editor.apply(), null);
  writes[0].reject(new Error('storage error'));
  await assert.rejects(first, /storage error/);
  assert.ok(editor.face);
  assert.equal(writes.length, 1);
  const retry = editor.apply();
  assert.equal(writes[1].face.width, 600);
  win.dispatchEvent(new Event('pagehide'));
  writes[1].resolve();
  assert.equal(await retry, null);
  assert.ok(view.signal.aborted);
  assert.deepEqual(detectors.map(d => d.disposals), [1, 1, 1]);
  assert.deepEqual(watches.map(w => w.disconnects), [1, 1, 1]);
  assert.deepEqual(applied, []);
  assert.ok(!notices.includes('보정한 위치를 저장했어요.'));

  failHover = true;
  win.dispatchEvent(Object.assign(new Event('pageshow'), {persisted: true}));
  await setImmediate();
  assert.ok(subscriptions[3].aborted, 'failed mount releases its hover subscription');
  assert.equal(detectors[3].disposals, 1);
  assert.equal(context.ZetaOfficialPlayer.begin(), null);
  assert.equal(pointers, 3);
  assert.match(notices.at(-1), /터치 기능을 시작하지 못했어요/);

  failHover = false;
  setting(true);
  assert.equal(bindings[4], bindings[3], 'retry keeps the binding for the same room');
  assert.equal(pointers, 4);
  assert.ok(!subscriptions[4].aborted);
  const recovered = context.ZetaOfficialPlayer.begin();
  assert.ok(recovered);
  recovered.cancel();
});

test('bitmap measurement reuses plain dimensions and closes decoded srcset and picture resources', async () => {
  let created = 0, closed = 0;
  const context = {
    ZetaOfficialScene: scene,
    async createImageBitmap(image) {
      created++;
      return {
        get width() { if (image.fail) throw new Error('size unavailable'); return 600; },
        height: 800,
        close() { closed++; }
      };
    }
  };
  for (const name of ['./official-dialogue-history.js', './official-player-dom.js']) {
    runInNewContext(readFileSync(new URL(name, import.meta.url), 'utf8'), context);
  }
  const {measureBitmap} = context.ZetaOfficialPlayerDOM;
  const actor = {width: 300, height: 400, image: {closest: () => null}};
  assert.deepEqual({...await measureBitmap(actor)}, {width: 300, height: 400});
  assert.equal(created, 0);
  actor.image = {closest: selector => selector === 'picture'};
  assert.deepEqual({...await measureBitmap(actor)}, {width: 600, height: 800});
  actor.image = {srcset: 'A.webp 2x', fail: true};
  await assert.rejects(measureBitmap(actor), /size unavailable/);
  assert.equal(created, 2);
  assert.equal(closed, 2);
});
