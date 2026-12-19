import test from 'node:test';
import assert from 'node:assert/strict';
import cheek from './official-cheek.js';

const point = (x = 0, y = 0, id = 1) => ({x, y, id});
const target = (part = 'left', radius = 12) => ({
  token: Symbol(), zone: {part, x: 0, y: 0, rx: 14, ry: radius}
});

function fixture({ready = true, render = true, prepare} = {}) {
  const actions = [], frames = [], resets = [], handles = [];
  const session = cheek.createCheekSession({
    prepare,
    begin(t, invalidate) {
      if (!ready) return null;
      const handle = {
        invalidate, cancelled: false, disposed: false,
        valid: () => !handle.cancelled,
        cancel() { handle.cancelled = true; },
        watchView(id, notify) {
          handle.replace = () => notify(id);
          return {valid: () => !handle.disposed, dispose() { handle.disposed = true; }};
        },
        commit(action) { actions.push(action); return false; }
      };
      handles.push(handle);
      return handle;
    },
    present(frame) { frames.push(frame); return render; },
    reset(id) { resets.push(id); }
  });
  return {session, actions, frames, resets, handles};
}

test('T12/T42: the final sample counts, with a smaller threshold on narrow cheeks', () => {
  for (const [ry, distance, action] of [
    [12, 5, 'M9'], [12, 5.625, 'M9'], [12, 6, 'M10'],
    [6, 2, 'M9'], [6, 3, 'M10'], [6, 4, 'M10']
  ]) {
    const {session, actions} = fixture();
    const t = target('right', ry);
    assert.equal(session.down(point(), t), true);
    assert.deepEqual(actions, []);
    session.up(point(distance), t);
    session.up(point(distance), t);
    assert.deepEqual(actions, [action]);
  }
});

test('T19: maximum Euclidean travel survives a return and ignores other pointers', () => {
  const {session, actions, frames} = fixture(), t = target();
  session.down(point(), t);
  assert.equal(session.down(point(1, 0, 2), t), false);
  for (const p of [point(5, 4), point(-8), point(), point(9), point()]) session.move(p);
  assert.equal(frames.at(-1).dx, 0);
  assert.deepEqual(actions, []);
  session.up(point(), t);
  session.down(point(), t);
  session.move(point(10, 0, 2));
  session.up(point(9, 0, 2), t);
  session.up(point(), t);
  assert.deepEqual(actions, ['M10', 'M9']);
});

test('a coalesced return crosses the threshold but presents only the current position', () => {
  const {session, actions, frames} = fixture(), t = target();
  session.down(point(), t);
  session.move(point(), [point(8, 0, 2), point(5, 4), point()]);
  assert.equal(frames.length, 1);
  assert.equal(frames[0].peak, Math.hypot(5, 4));
  assert.equal(frames[0].dx, 0);
  session.up(point(), t);
  assert.deepEqual(actions, ['M10']);
});

test('unsupported, unavailable or ambiguous starts are not owned', () => {
  const {session, handles} = fixture();
  for (const t of [null, target('hair'), target('nose')]) assert.equal(session.down(point(), t), false);
  assert.equal(session.down(point(15), target()), false);
  assert.equal(handles.length, 0);
  assert.equal(fixture({ready: false}).session.down(point(), target()), false);
});

test('T28/T40: require the original ellipse, actor and cheek, even if layout changes', () => {
  const {session, handles, actions} = fixture();
  const t = target();
  for (const end of [null, target(), {...t, zone: target('right').zone}, t]) {
    session.down(point(), t, () => {});
    if (end === t) t.zone.rx = 30;
    session.up(end === t ? point(20) : point(), end);
    assert.ok(handles.at(-1).cancelled && handles.at(-1).disposed);
  }
  assert.deepEqual(actions, []);
});

test('cancel, stale input and failed presentation never commit; a new press can start', () => {
  const {session, handles, actions, resets} = fixture({render: false}), t = target();
  for (const interrupt of [() => session.cancel(), () => handles.at(-1).invalidate(),
    () => handles.at(-1).cancel(), () => session.move(point(8))]) {
    session.down(point(), t, () => {});
    interrupt();
    session.up(point(), t);
  }
  assert.deepEqual(actions, []);
  assert.equal(resets.length, 4);
  session.down(point(), t);
  handles[0].invalidate();
  session.up(point(), t);
  assert.deepEqual(actions, ['M9']);
});

test('a duplicate still presents; late disposal cannot clear the next generation', () => {
  const {session, handles, actions, frames, resets} = fixture(), t = target();
  session.down(point(), t);
  session.up(point(), t);
  assert.equal(frames[0].action, 'M9');
  assert.ok(session.viewValid(1));
  session.down(point(), t);
  handles[0].replace();
  session.finishView(1);
  assert.ok(session.viewValid(2));
  session.up(point(), t);
  handles[1].replace();
  assert.deepEqual(resets, [1, 2]);
  assert.deepEqual(actions, ['M9', 'M9']);
  assert.equal(session.viewValid(2), false);
});

test('T27: current displacement follows 50% of motion, with a radial 6% cap', () => {
  const zone = {faceWidth: 100, part: 'left'};
  const drag = (dx, dy) => cheek.pose({zone, dx, dy, dragging: true});
  assert.deepEqual(drag(10, -5), {x: 5, y: -2.5, pinch: 0});
  const diagonal = drag(30, 40);
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.y) - 6) < 1e-9);
  assert.deepEqual(drag(0, 0), {x: 0, y: 0, pinch: 0});
  assert.equal(cheek.recover(diagonal, 'M10', 0).x, diagonal.x);
  assert.ok(cheek.recover(diagonal, 'M10', 120).x < diagonal.x);
  assert.equal(cheek.recover(diagonal, 'M10', 250), null);
  const poke = cheek.pose({zone, dx: 2, dy: 3, action: 'M9'});
  assert.ok(poke.pinch > 0);
  assert.ok(Math.abs(poke.x - 1.75) < 1e-9);
  assert.equal(cheek.pose({zone: {...zone, part: 'right'}, action: 'M9'}).x, -poke.x);
  assert.ok(cheek.recover(poke, 'M9', 100).pinch < poke.pinch);
  assert.equal(cheek.recover(poke, 'M9', 150), null);
});

test('only the last painted pose of the same cheek survives a re-grab', () => {
  const views = [];
  const {session, actions} = fixture({prepare: view => { views.push(view); return true; }});
  const t = target();
  session.down(point(), t);
  session.up(point(7), t);
  const last = {x: 1.5, y: 0, pinch: 0};
  views[0].painted(last);
  session.down(point(), t);
  assert.deepEqual(views[1].carry, last);
  views[0].stop();
  session.up(point(), t);
  assert.deepEqual(actions, ['M10', 'M9']);
  views[1].painted(last);
  session.down(point(), {...t, zone: {...t.zone, part: 'right'}});
  assert.equal(views[2].carry, undefined);
  views[2].stop();
  session.up(point(), t);
  assert.equal(actions.length, 2);
  assert.equal(fixture({prepare: () => false}).session.down(point(), t), false);
});

test('T27: only the painted ellipse expands and nearby facial features stay pinned', () => {
  const hit = {part: 'left', x: 50, y: 40, rx: 13, ry: 10, faceWidth: 100};
  assert.equal(cheek.reactionZone(hit), hit);
  const shape = {x: -.16, y: .08, fixed: [[-.2, .02], [.06, .07]]};
  const zone = {...hit, shape};
  const painted = cheek.reactionZone(zone);
  assert.deepEqual([painted.x, painted.y, painted.rx, painted.ry], [42, 44, 21.5, 26]);
  assert.deepEqual(zone, {...hit, shape});
  const free = {...painted, fixed: []};
  assert.ok(cheek.falloff(free, 0, 14) > .4);
  assert.ok(cheek.falloff(free, -8, 0) < cheek.falloff(free, 8, 0));
  assert.ok(cheek.falloff(painted, 0, 0) < cheek.falloff(free, 0, 0));
  assert.equal(cheek.falloff(painted, painted.rx, 0), 0);
  for (const [x, y] of shape.fixed) {
    assert.equal(cheek.falloff(painted, hit.x + x * 100 - painted.x, hit.y + y * 100 - painted.y), 0);
  }
});
