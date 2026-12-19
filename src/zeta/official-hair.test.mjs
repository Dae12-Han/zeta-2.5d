import test from 'node:test';
import assert from 'node:assert/strict';
import hair from './official-hair.js';

const point = (dx = 0, dy = 0, id = 1) => ({id, x: 150 + dx, y: 66 + dy});
const target = (overrides = {}, token = Symbol()) => ({
  token, zone: {
    part: 'hair', x: 150, y: 66, rx: 35, ry: 20, faceWidth: 100, faceTop: 100,
    source: {x: 0, y: 0, width: 300, height: 400}, ...overrides
  }
});

function fixture(options = {}) {
  const actions = [], handles = [], views = [], frames = [], resets = [];
  const session = hair.createHairSession({
    begin(t, invalidate) {
      if (options.unavailable) return null;
      const handle = {
        invalidate, cancelled: 0, disposed: 0,
        valid: () => !handle.cancelled && (options.inputValid?.() ?? true),
        cancel() { handle.cancelled++; options.cancel?.(); },
        watchView(id, notify) {
          if (options.noWatch) return null;
          if (options.watchError) throw new Error('cannot observe');
          options.watch?.();
          handle.replace = () => notify(id);
          if (options.stale) handle.replace();
          return {
            valid: () => !handle.disposed && !handle.hidden && (options.viewValid?.() ?? true),
            dispose() { handle.disposed++; options.dispose?.(); }
          };
        },
        commit(action) {
          actions.push(action);
          return options.commit?.() ?? false;
        }
      };
      handles.push(handle);
      options.begin?.();
      return handle;
    },
    prepare(view) {
      views.push(view);
      return options.prepare?.(view) ?? true;
    },
    present(frame) {
      frames.push(frame);
      return options.present?.(frame) ?? true;
    },
    reset(id) { resets.push(id); options.reset?.(); }
  });
  return {session, actions, handles, views, frames, resets};
}

test('T16: only a stroke commits, counting the final sample and the shorter diameter', () => {
  for (const [zone, dx, dy, stroke] of [
    [{}, 0, 0, false], [{}, 5, 0, false], [{}, 5.625, 0, false],
    [{}, 6, 0, true], [{}, 5, 4, true], [{}, -35, 0, true],
    [{ry: 6}, 2, 0, false], [{ry: 6}, 3, 0, true], [{ry: 6}, 4, 0, true],
    [{rx: 6}, 0, -3, true], [{ry: 10.5}, 5.24, 0, false], [{ry: 10.5}, 5.25, 0, true]
  ]) {
    const {session, actions, frames, handles} = fixture(), t = target(zone);
    assert.equal(session.down(point(), t), true);
    assert.deepEqual(actions, []);
    assert.equal(session.up(point(dx, dy), t), 'handled');
    session.up(point(dx, dy), t);
    assert.deepEqual(actions, stroke ? ['M2'] : []);
    assert.equal(handles[0].cancelled, stroke ? 0 : 1);
    assert.equal(frames.length, 1);
    const {delta, ...frame} = frames[0];
    assert.ok(Math.abs(delta.x - dx) < 1e-12 && Math.abs(delta.y - dy) < 1e-12);
    assert.deepEqual(frame, {
      generation: 1, phase: stroke ? 'release' : 'tap',
      point: {x: 150 + dx, y: 66 + dy}, peakPoint: {x: 150 + dx, y: 66 + dy}
    });
  }
});

test('ignores accumulated jitter and samples, releases and presses from other pointers', () => {
  const {session, actions, frames} = fixture(), t = target();
  session.down(point(), t);
  assert.equal(session.down(point(1, 0, 2), t), false);
  session.move(point(10, 0, 2));
  session.up(point(10, 0, 2), t);
  for (const dx of [5, -5, 5, -5]) session.move(point(dx), [point(20, 0, 2)]);
  assert.deepEqual(frames, []);
  assert.equal(session.up(point(), t), 'handled');
  assert.equal(frames[0].phase, 'tap');
  assert.deepEqual(actions, []);
});

test('T11: a return retains the stroke, but painted extremes are never replayed', () => {
  for (const coalesced of [false, true]) {
    const {session, actions, frames, views} = fixture(), t = target();
    session.down(point(), t);
    if (coalesced) session.move(point(), [point(30, 0, 2), point(-20), point(8)]);
    else session.move(point(-20));
    session.move(point(2));
    assert.deepEqual(frames.at(-1).peakPoint, {x: 130, y: 66});
    assert.deepEqual(frames.at(-1).delta, {x: 2, y: 0});
    views[0].painted([{x: -2, y: 0}]);
    session.move(point());
    assert.deepEqual(actions, []);
    assert.deepEqual(frames.at(-1).peakPoint, {x: 150, y: 66});
    assert.equal(frames.at(-1).phase, 'drag');
    session.up(point(), t);
    assert.equal(frames.at(-1).phase, 'release');
    assert.deepEqual(actions, ['M2']);
  }
});

test('T11: keep an unpainted excursion beyond the edge in raw viewport coordinates', () => {
  const {session, actions, frames} = fixture(), t = target({y: 66.005});
  const edge = {id: 1, x: 184, y: 66.005};
  session.down(edge, t);
  session.move(edge, [{...edge, x: 192}]);
  session.up(edge, t);
  assert.deepEqual(frames.map(f => f.phase), ['drag', 'release']);
  for (const frame of frames) {
    assert.deepEqual(frame.peakPoint, {x: 192, y: 66.005});
    assert.deepEqual(frame.delta, {x: 0, y: 0});
  }
  assert.deepEqual(actions, ['M2']);
});

test('T07: reject missing, unsupported, clipped or unsafe patches before taking input', () => {
  const {session, handles} = fixture();
  for (const t of [null, {}, {...target(), token: null}, target({part: 'left'}), target({part: 'right'}),
    target({part: 'nose'}), target({source: null}), target({rx: 0}), target({ry: -1}),
    target({x: NaN}), target({faceWidth: Infinity}), target({faceTop: undefined}),
    target({faceTop: 86.99}), target({y: 66.005, faceTop: 87}),
    target({source: {x: 115, y: 0, width: 185, height: 400}})]) {
    assert.equal(session.down(point(), t), false);
  }
  assert.equal(session.down(point(35.01), target()), false);
  assert.equal(session.down(point(30, 14), target()), false);
  assert.equal(handles.length, 0);
  assert.equal(session.down(point(), target({faceTop: 87})), true);
});

test('T07: require the original ellipse, current pick, actor, part and scale at release', () => {
  for (const end of [() => null, () => target(), t => target({part: 'left'}, t.token),
    t => target({x: 100}, t.token), t => target({rx: 36}, t.token),
    t => target({source: {...t.zone.source, width: 310}}, t.token), t => t]) {
    const {session, handles, actions, frames, resets} = fixture(), t = target();
    session.down(point(34), t);
    session.move(point(42));
    const picked = end(t);
    // A translated pick may cover the release even though the original ellipse does not.
    if (picked === t) t.zone.x += 15;
    assert.equal(session.up(point(picked === t ? 42 : 20), picked), 'cancelled');
    assert.deepEqual(frames.map(f => f.phase), ['drag']);
    assert.deepEqual(resets, [1]);
    assert.equal(handles[0].cancelled, 1);
    assert.equal(handles[0].disposed, 1);
    assert.deepEqual(actions, []);
  }
});

test('failed input, watcher or view setup releases every acquired resource', () => {
  for (const options of [{unavailable: true}, {noWatch: true}, {stale: true},
    {prepare: () => false}, {prepare(view) { view.stop(); return true; }}]) {
    const {session, handles, actions, views, resets} = fixture(options), t = target();
    assert.equal(session.down(point(), t), false);
    session.up(point(7), t);
    assert.deepEqual(actions, []);
    if (handles.length) {
      assert.equal(handles[0].cancelled, 1);
      assert.equal(handles[0].disposed, options.noWatch ? 0 : 1);
    }
    assert.equal(resets.length, views.length);
  }
});

test('T06/T30: invalidation, cancellation or a failed drag cannot revive on a late up', () => {
  for (const interrupt of [
    f => f.session.cancel(), f => f.handles[0].invalidate(), f => f.handles[0].replace(),
    f => f.views[0].stop(), f => { f.handles[0].hidden = true; },
    f => { f.handles[0].valid = () => false; }, f => f.session.move(point(8))
  ]) {
    const f = fixture({present: frame => frame.phase !== 'drag'}), t = target();
    let cancelled = 0;
    f.session.down(point(), t, () => cancelled++);
    interrupt(f);
    f.session.up(point(8), t);
    f.session.cancel();
    assert.equal(cancelled, 1);
    assert.equal(f.handles[0].cancelled, 1);
    assert.equal(f.handles[0].disposed, 1);
    assert.deepEqual(f.resets, [1]);
    assert.deepEqual(f.actions, []);
    assert.ok(f.session.down(point(), t));
    f.handles[0].invalidate();
    f.session.up(point(8), t);
    assert.deepEqual(f.actions, ['M2']);
  }
});

test('release is synchronous and cannot be committed twice or undone by failed presentation', () => {
  const t = target();
  const {session, actions, resets, frames} = fixture({
    commit() {
      session.up(point(7), t);
      return Promise.resolve(false);
    },
    present() {
      session.up(point(9), t);
      return false;
    }
  });
  session.down(point(), t);
  assert.equal(session.up(point(6), t), 'handled');
  assert.deepEqual(actions, ['M2']);
  assert.equal(frames.length, 1);
  assert.deepEqual(resets, [1]);
});

test('T23: a duplicate or tap keeps the recovery watcher until replacement or cancellation', () => {
  const {session, actions, handles, views, resets, frames} = fixture(), t = target();
  for (const dx of [6, 6, 6, 0]) {
    session.down(point(), t);
    session.up(point(dx), t);
    handles.at(-1).invalidate();
    assert.equal(views.at(-1).valid(), true);
  }
  assert.deepEqual(actions, ['M2', 'M2', 'M2']);
  assert.deepEqual(frames.map(f => f.phase), ['release', 'release', 'release', 'tap']);
  handles.at(-1).replace();
  session.cancel();
  assert.deepEqual(resets, [1, 2, 3, 4]);
  assert.ok(handles.every(h => h.disposed === 1));
});

test('re-grab copies only the last painted field and starts a new distance history', () => {
  const {session, views, actions, handles, resets, frames} = fixture(), t = target();
  const field = [{x: 2, y: 1}];
  session.down(point(), t);
  session.up(point(10), t);
  views[0].painted([{x: 3, y: 1}]);
  views[0].painted(field);
  // The renderer may reuse its buffer to compute a frame it has not painted yet.
  field[0].x = 9;
  session.down(point(), t);
  field[0].x = 0;
  assert.deepEqual(views[1].carry, [{x: 2, y: 1}]);
  handles[0].replace();
  handles[0].invalidate();
  views[0].stop();
  views[0].painted(field);
  assert.equal(views[0].valid(), false);
  assert.equal(views[1].valid(), true);
  assert.deepEqual(resets, [1]);
  session.up(point(), t);
  assert.deepEqual(actions, ['M2']);
  assert.equal(frames.at(-1).phase, 'tap');
  session.cancel();
  assert.deepEqual(resets, [1, 2]);
});

test('do not carry across actors, resized or stale views, or rejected starts', () => {
  for (const next of [() => target(), t => target({ry: 18}, t.token), t => t, () => null]) {
    const {session, views, resets, handles} = fixture(), t = target();
    session.down(point(), t);
    session.up(point(9), t);
    views[0].painted([{x: 2, y: 1}]);
    const picked = next(t);
    if (picked === t) handles[0].hidden = true;
    assert.equal(session.down(point(), picked), !!picked);
    assert.deepEqual(resets, [1]);
    if (picked) assert.equal(views[1].carry, null);
  }
});

test('validation can re-enter up or invalidate the owner before commit', () => {
  for (const stale of [true, false]) {
    const {session, handles, actions} = fixture(), t = target();
    session.down(point(), t);
    handles[0].valid = () => {
      session.up(point(8), t);
      if (stale) handles[0].invalidate();
      return true;
    };
    assert.equal(session.up(point(8), t), stale ? 'cancelled' : 'handled');
    assert.deepEqual(actions, stale ? [] : ['M2']);
  }
});

test('adapter exceptions clean up the failed generation and allow a new stroke', () => {
  for (const stage of ['watchError', 'prepare', 'present']) {
    const options = {[stage]() { throw new Error('adapter unavailable'); }};
    const {session, actions, handles, resets} = fixture(options), t = target();
    assert.equal(session.down(point(), t), stage === 'present');
    session.move(point(8));
    session.up(point(8), t);
    assert.deepEqual(actions, []);
    assert.equal(handles[0].cancelled, 1);
    assert.equal(handles[0].disposed, stage === 'watchError' ? 0 : 1);
    assert.deepEqual(resets, stage === 'watchError' ? [] : [1]);
    delete options[stage];
    assert.ok(session.down(point(), t));
    assert.equal(session.up(point(8), t), 'handled');
    assert.deepEqual(actions, ['M2']);
  }
});

test('T06: a transient editor mismatch during movement ends the press immediately', () => {
  let editor = true, cancelled = 0;
  const {session, frames, actions, resets} = fixture({inputValid: () => editor}), t = target();
  session.down(point(), t, () => cancelled++);
  editor = false;
  session.move(point(8));
  editor = true;
  session.up(point(8), t);
  assert.deepEqual(actions, []);
  assert.deepEqual(frames, []);
  assert.deepEqual(resets, [1]);
  assert.equal(cancelled, 1);
});

test('an invalid frame ends its generation even if the next check would pass', () => {
  for (const key of ['inputValid', 'viewValid']) {
    let valid = true;
    const {session, views, actions, resets} = fixture({[key]: () => valid}), t = target();
    session.down(point(), t);
    valid = false;
    assert.equal(views[0].valid(), false);
    valid = true;
    assert.equal(views[0].valid(), false);
    session.up(point(8), t);
    assert.deepEqual(actions, []);
    assert.deepEqual(resets, [1]);
    assert.ok(session.down(point(), t));
    assert.equal(views[0].valid(), false);
    assert.equal(views[1].valid(), true);
  }
});

test('a throwing validity check cannot leave a preparing or ending session behind', () => {
  for (const key of ['inputValid', 'viewValid']) {
    for (const phase of ['down', 'up']) {
      let fail = phase === 'down';
      const {session, handles, actions, resets} = fixture({
        [key]() {
          if (fail) throw new Error('unavailable');
          return true;
        }
      }), t = target();
      assert.equal(session.down(point(), t), phase !== 'down');
      if (phase === 'up') {
        fail = true;
        assert.equal(session.up(point(8), t), 'cancelled');
      }
      assert.equal(handles[0].disposed, 1);
      assert.equal(handles[0].cancelled, 1);
      assert.deepEqual(resets, [1]);
      fail = false;
      assert.ok(session.down(point(), t));
      session.up(point(8), t);
      assert.deepEqual(actions, ['M2']);
    }
  }
});

test('a cleanup failure cannot skip pointer release or cancel the next gesture', () => {
  for (const key of ['dispose', 'reset']) {
    const {session, handles, resets} = fixture({[key]() { throw new Error(key); }}), t = target();
    let cancelled = 0;
    session.down(point(), t, () => cancelled++);
    session.cancel();
    session.cancel();
    assert.equal(handles[0].disposed, 1);
    assert.equal(handles[0].cancelled, 1);
    assert.deepEqual(resets, [1]);
    assert.equal(cancelled, 1);
    assert.ok(session.down(point(), t));
    assert.equal(session.up(point(8), t), 'handled');
  }
});

test('cancel during input or watcher setup rejects the press and closes late resources', () => {
  for (const stage of ['begin', 'watch']) {
    const options = {[stage]() { session.cancel(); }};
    const {session, handles, views, actions, resets} = fixture(options), t = target();
    assert.equal(session.down(point(), t), false);
    session.move(point(8));
    session.up(point(8), t);
    assert.deepEqual(actions, []);
    assert.equal(views.length, 0);
    assert.deepEqual(resets, []);
    assert.equal(handles[0].cancelled, 1);
    assert.equal(handles[0].disposed, stage === 'watch' ? 1 : 0);
    delete options[stage];
    assert.ok(session.down(point(), t));
    assert.equal(session.up(point(8), t), 'handled');
    assert.deepEqual(actions, ['M2']);
  }
});

test('a nested down cannot claim the pointer while another press is starting', () => {
  for (const stage of ['begin', 'watch']) {
    let nested;
    const options = {[stage]() {
      delete options[stage];
      nested = session.down(point(0, 0, 2), t);
    }};
    const {session, handles, views} = fixture(options), t = target();
    assert.ok(session.down(point(), t));
    assert.equal(nested, false);
    session.cancel();
    assert.equal(handles.length, 1);
    assert.equal(handles[0].disposed, 1);
    assert.equal(views.length, 1);
  }
});

test('release during move validation consumes the latest peak without a trailing drag', () => {
  for (const key of ['inputValid', 'viewValid']) {
    for (const dx of [0, 8]) {
      const options = {};
      const {session, actions, frames, views, resets} = fixture(options), t = target();
      session.down(point(), t);
      let result;
      options[key] = () => {
        delete options[key];
        result = session.up(point(dx), t);
        // The player may have closed the input handle inside the nested up.
        return key !== 'inputValid';
      };
      session.move(point(8));
      session.up(point(dx), t);
      assert.equal(result, 'handled');
      assert.deepEqual(actions, ['M2']);
      assert.deepEqual(frames.map(f => f.phase), ['release']);
      assert.deepEqual(frames[0].peakPoint, {x: 158, y: 66});
      assert.deepEqual(resets, []);
      assert.equal(views[0].valid(), true);
    }
  }
});

test('throwing commit or tap cancellation closes the view without retrying the action', () => {
  for (const stage of ['commit', 'cancel']) {
    const options = {[stage]() { throw new Error(stage); }};
    const {session, views, handles, actions, resets, frames} = fixture(options), t = target();
    const dx = stage === 'commit' ? 8 : 0;
    session.down(point(), t);
    session.move(point(dx));
    assert.equal(session.up(point(dx), t), 'handled');
    // Verify automatic cleanup before any explicit cancel or new press.
    assert.equal(handles[0].disposed, 1);
    assert.deepEqual(resets, [1]);
    assert.equal(views[0].valid(), false);
    session.up(point(dx), t);
    session.cancel();
    assert.deepEqual(actions, dx ? ['M2'] : []);
    assert.deepEqual(frames.map(f => f.phase), dx ? ['drag'] : []);
    assert.deepEqual(resets, [1]);
    assert.equal(handles[0].disposed, 1);
    assert.equal(handles[0].cancelled, 1);
    delete options[stage];
    assert.ok(session.down(point(), t));
    assert.equal(session.up(point(6), t), 'handled');
    assert.equal(frames.at(-1).phase, 'release');
  }
});

const {hairField, hairMesh, blendHair, recoverHair, hairPatch} = hair;
const length = v => Math.hypot(v.x, v.y);
const strongest = field => field.map(length).indexOf(Math.max(...field.map(length)));

test('M2: the brush follows the hand, fixes neighboring boundary cells and caps vector length', () => {
  const {zone} = target({y: 66.005});
  const {cy, ...patch} = hairPatch(zone);
  assert.deepEqual(patch, {left: 114, top: 45, width: 72, height: 43, cx: 36});
  assert.ok(Math.abs(cy - 21.005) < 1e-12);
  for (const sign of [-1, 1]) {
    const field = hairField(zone, {...zone, x: zone.x + sign * 20}, {x: 12, y: 16});
    assert.equal(field.length, 121);
    assert.equal(strongest(field), 60 + sign * 3);
    assert.ok(Math.abs(length(field[strongest(field)]) - 2.976) < .001);
    for (const [i, v] of field.entries()) {
      const u = i % 11 - 5, w = Math.floor(i / 11) - 5;
      if (Math.hypot(Math.abs(u) + 1, Math.abs(w) + 1) > 5 || u * sign <= 0) {
        assert.equal(length(v), 0);
      }
      assert.ok(length(v) <= 3 + 1e-12);
    }
  }
});

test('M2: 35% follow, radial cap, tap and raw excursion beyond the edge', () => {
  const {zone} = target();
  assert.equal(hairField(zone, zone, {x: 8, y: 0})[60].x, 2.8);
  const center = hairField(zone, zone, {x: -30, y: 40})[60];
  assert.ok(Math.abs(center.x + 1.8) < 1e-12 && Math.abs(center.y - 2.4) < 1e-12);
  assert.deepEqual(hairField(zone, zone, {x: 3, y: -1}, true)[60], {x: 0, y: .5});
  const delta = {x: 8, y: 0};
  const outside = hairField(zone, point(42), delta);
  assert.deepEqual(outside, hairField(zone, point(35), delta));
  assert.ok(Math.max(...outside.map(length)) > 2.5);
});

test('M2: halve displacement on unsafe triangles and abort beyond 1/16', () => {
  for (const [ry, expected] of [[20, 3], [4, 1.5], [.5, .1875], [.1, null]]) {
    const {zone} = target({ry});
    const field = hairField(zone, zone, {x: 0, y: 20});
    const mesh = hairMesh(zone, field);
    if (!expected) {
      assert.equal(mesh, null);
      continue;
    }
    assert.equal(mesh.triangles.length, 200);
    assert.equal(mesh.field[60].y, expected);
    for (const {p, q, r} of mesh.triangles) {
      const area = (q.X - p.X) * (r.Y - p.Y) - (q.Y - p.Y) * (r.X - p.X);
      assert.ok(area > .02 * (zone.rx * zone.ry / 25));
      if (p.y !== p.Y) assert.ok(Math.hypot(p.X / zone.rx, p.Y / zone.ry) <= 1);
    }
  }
});

test('M2: re-grab blends over 80ms and recovery is monotone without rebound', () => {
  const start = [{x: -2, y: 4}], end = [{x: 4, y: 0}];
  assert.deepEqual(blendHair(start, end, 0), start);
  assert.deepEqual(blendHair(start, end, 40), [{x: 1, y: 2}]);
  assert.deepEqual(blendHair(start, end, 80), end);
  for (const [tap, duration] of [[false, 230], [true, 130]]) {
    let previous = Infinity;
    for (let ms = 0; ms < duration; ms++) {
      const [v] = recoverHair(start, ms, tap);
      assert.ok(v.x < 0 && v.y > 0 && length(v) < previous);
      if (ms === duration / 2) assert.deepEqual(v, {x: -.5, y: 1});
      previous = length(v);
    }
    assert.equal(recoverHair(start, duration, tap), null);
  }
});
