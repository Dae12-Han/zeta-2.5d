import test from 'node:test';
import assert from 'node:assert/strict';
import hair from './official-hair.js';
import hairView from './official-hair-view.js';

const point = (x = 150, y = 66) => ({id: 1, x, y});
const target = {token: Symbol(), zone: {
  part: 'hair', x: 150, y: 66, rx: 35, ry: 20, faceWidth: 100, faceTop: 100,
  source: {x: 0, y: 0, width: 300, height: 400}
}};
const peak = field => Math.max(...field.map(v => Math.hypot(v.x, v.y)));

function fixture(inputMs = 0) {
  let time = 0, key = 0;
  const queue = new Map(), deadlines = new Map();
  const frames = [], disposed = [], actions = [], invalidations = [];
  const state = {offset: {x: 0, y: 0}, width: 72};
  const view = hairView.createHairView({
    now() {
      if (state.failClock) throw new Error('clock failed');
      return time;
    },
    after(ms, fn) {
      deadlines.set(fn, ms);
      return () => {
        deadlines.delete(fn);
        if (state.failDeadline) throw new Error('deadline cleanup failed');
      };
    },
    request(callback) { queue.set(++key, callback); return key; },
    cancel(id) {
      queue.delete(id);
      if (state.failCancel) throw new Error('frame cleanup failed');
    },
    openSurface({generation, token, patch}) {
      if (state.unavailable || token !== target.token) return null;
      const texture = {width: state.width, height: patch.height};
      return {
        texture, ctx: {canvas: {...texture}, isContextLost: () => state.lost},
        offset: () => state.offset, publish: () => !state.fail,
        dispose() { disposed.push(generation); }
      };
    },
    draw(surface, patch, mesh) {
      if (state.error) throw new Error('draw failed');
      frames.push(mesh.field);
    }
  });
  const session = hair.createHairSession({
    ...view,
    begin: () => ({
      valid: () => true,
      cancel() { time += inputMs; },
      commit(id) { time += inputMs; actions.push(id); return false; },
      watchView(id, invalidate) {
        invalidations.push(invalidate);
        return {valid: () => !state.stale, dispose() {}};
      }
    })
  });
  function tick(ms) {
    time = ms;
    const scheduled = [...queue.values()];
    queue.clear();
    for (const fn of scheduled) fn();
  }
  return {session, queue, deadlines, tick, frames, disposed, actions, state, invalidations};
}

test('coalesced edge return shows one peak frame, then follows the hand back to rest', () => {
  const {session, frames, tick, actions, queue} = fixture();
  assert.ok(session.down(point(184), target));
  tick(5);
  assert.equal(frames.length, 0);
  session.move(point(184), [point(192)]);
  session.move(point(184));
  assert.equal(queue.size, 1);
  tick(16);
  assert.equal(frames.length, 1);
  assert.ok(peak(frames[0]) > 2.5);
  tick(32);
  assert.equal(peak(frames[1]), 0);
  session.up(point(184), target);
  tick(48);
  assert.deepEqual(actions, ['M2']);
  assert.equal(peak(frames[2]), 0);
  tick(262);
  assert.equal(queue.size, 0);
});

test('release before first paint uses raw peak or final up once, timed from release', () => {
  for (const returned of [true, false]) {
    const {session, frames, tick, disposed, actions} = fixture();
    session.down(point(142), target);
    if (returned) session.move(point(142), [point(150)]);
    session.up(point(returned ? 142 : 150), target);
    assert.deepEqual(actions, ['M2']);
    tick(115);
    assert.ok(Math.abs(frames[0][60].x - .7) < 1e-10);
    tick(229);
    assert.ok(peak(frames[1]) < .001);
    tick(230);
    assert.deepEqual(disposed, [1]);
  }
});

test('a near release without carry uses the pending peak before or after a quiet frame', () => {
  for (const delay of [0, 16, 96]) {
    const {session, tick, frames, actions, queue} = fixture();
    session.down(point(142), target);
    session.move(point(142.25), [point()]);
    if (delay) tick(delay);
    session.up(point(142.25), target);
    tick(delay);
    assert.equal(frames.at(-1)[60].x, 2.8);
    tick(delay + 230);
    assert.equal(queue.size, 0);
    assert.deepEqual(actions, ['M2']);
  }
});

test('a visible first stroke needs no blend time and cannot replay on return', () => {
  const {session, tick, frames, actions} = fixture();
  session.down(point(142), target);
  session.move(point());
  tick(0);
  assert.equal(frames.at(-1)[60].x, 2.8);
  session.move(point(142));
  tick(16);
  assert.equal(peak(frames.at(-1)), 0);
  session.up(point(142), target);
  tick(32);
  assert.equal(peak(frames.at(-1)), 0);
  assert.deepEqual(actions, ['M2']);
});

test('a tap moves down without committing and disappears after 130ms', () => {
  const {session, frames, actions, tick, disposed} = fixture();
  session.down(point(), target);
  session.up(point(), target);
  tick(0);
  assert.deepEqual(frames[0][60], {x: 0, y: .5});
  tick(65);
  assert.deepEqual(frames[1][60], {x: 0, y: .125});
  tick(130);
  assert.deepEqual(actions, []);
  assert.deepEqual(disposed, [1]);
});

test('translation moves the brush relative to the patch and a still hand avoids redraw', () => {
  const {session, frames, state, tick} = fixture();
  session.down(point(), target);
  session.move(point(130));
  session.move(point(171));
  tick(16);
  tick(32);
  assert.equal(frames.length, 1);
  assert.equal(frames[0][63].x, 3);
  state.offset = {x: 42, y: 0};
  tick(48);
  assert.equal(frames[1][57].x, 3);
  assert.equal(frames[1][63].x, 0);
  session.cancel();
});

test('re-grab preserves the displayed frame, interpolates and isolates old callbacks', () => {
  const {session, tick, actions, frames, queue, disposed, invalidations} = fixture();
  session.down(point(140), target);
  session.up(point(), target);
  tick(46);
  const carry = frames.at(-1);
  const [late] = queue.values();
  session.down(point(160), target);
  assert.deepEqual(frames.at(-1), carry);
  invalidations[0]();
  late();
  session.move(point());
  tick(86);
  assert.ok(Math.abs(frames.at(-1)[60].x - (carry[60].x - 3) / 2) < 1e-10);
  tick(126);
  assert.equal(frames.at(-1)[60].x, -3);
  session.up(point(), target);
  tick(241);
  assert.equal(frames.at(-1)[60].x, -.75);
  assert.deepEqual(actions, ['M2', 'M2']);
  invalidations[1]();
  assert.deepEqual(disposed, [1, 2]);
  assert.equal(queue.size, 0);
});

test('an outside release drops queued paint and cancels without input', () => {
  const {session, tick, frames, queue, actions, disposed} = fixture();
  session.down(point(184), target);
  session.move(point(192));
  const [late] = queue.values();
  assert.equal(session.up(point(192), null), 'cancelled');
  late();
  tick(20);
  assert.deepEqual(frames, []);
  assert.deepEqual(actions, []);
  assert.equal(queue.size, 0);
  assert.deepEqual(disposed, [1]);
});

test('unsafe or unavailable surfaces are rejected and acquired resources released', () => {
  for (const issue of [{unavailable: true}, {failClock: true}, {lost: true}, {width: 1025}, {offset: null}]) {
    const {session, state, queue, disposed} = fixture();
    Object.assign(state, issue);
    assert.equal(session.down(point(), target), false);
    assert.deepEqual(disposed, issue.unavailable ? [] : [1]);
    assert.equal(queue.size, 0);
  }
});

test('view failure only prevents commits before release and never leaks frames', () => {
  for (const issue of [{fail: true}, {error: true}, {stale: true}, {lost: true}, {offset: null}]) {
    for (const released of [false, true]) {
      const {session, queue, actions, state, disposed, tick} = fixture();
      session.down(point(), target);
      session.move(point(160));
      if (released) session.up(point(160), target);
      Object.assign(state, issue);
      tick(16);
      session.up(point(160), target);
      assert.deepEqual(actions, released ? ['M2'] : []);
      assert.deepEqual(disposed, [1]);
      assert.equal(queue.size, 0);
    }
  }
});

test('a lost surface cancels a release even before the next frame', () => {
  for (const issue of [{lost: true}, {offset: null}]) {
    const {session, queue, actions, state, disposed} = fixture();
    session.down(point(), target);
    Object.assign(state, issue);
    assert.equal(session.up(point(160), target), 'cancelled');
    assert.deepEqual(actions, []);
    assert.deepEqual(disposed, [1]);
    assert.equal(queue.size, 0);
  }
});

test('the cleanup deadline survives a missed frame but cannot stop a re-grab', () => {
  const {session, deadlines, frames, tick, queue, disposed} = fixture();
  session.down(point(), target);
  session.up(point(), target);
  tick(10);
  const [[late, tap]] = deadlines;
  assert.equal(tap, 130);
  session.down(point(140), target);
  assert.equal(deadlines.size, 0);
  session.up(point(), target);
  const [[expire, drag]] = deadlines;
  assert.equal(drag, 230);
  late();
  assert.deepEqual(disposed, [1]);
  tick(20);
  assert.ok(peak(frames.at(-1)) > 2);
  expire();
  assert.deepEqual(disposed, [1, 2]);
  assert.equal(queue.size, 0);
  assert.equal(deadlines.size, 0);
});

test('a round trip already at rest does not suppress the next quick tap or stroke', () => {
  for (const drag of [false, true]) {
    const {session, frames, tick, actions} = fixture();
    session.down(point(184), target);
    session.move(point(184), [point(192)]);
    tick(16);
    tick(32);
    session.up(point(184), target);
    tick(48);
    assert.equal(peak(frames.at(-1)), 0);

    const start = drag ? point(142) : point();
    session.down(start, target);
    if (drag) session.move(start, [point()]);
    tick(64);
    if (drag) assert.equal(frames.at(-1)[60].x, 2.8);
    session.up(start, target);
    tick(80);
    if (!drag) assert.ok(frames.at(-1)[60].y > 0);
    assert.deepEqual(actions, drag ? ['M2', 'M2'] : ['M2']);
  }
});

test('each cleanup still runs after another fails, including during recovery', () => {
  for (const failure of ['failCancel', 'failDeadline']) {
    const {session, tick, state, queue, deadlines, disposed, actions} = fixture();
    session.down(point(), target);
    session.move(point(160));
    tick(16);
    if (failure === 'failDeadline') session.up(point(160), target);
    const [late] = queue.values();
    state[failure] = true;
    session.cancel();
    session.cancel();
    assert.equal(queue.size, 0);
    assert.equal(deadlines.size, 0);
    assert.deepEqual(disposed, [1]);
    state[failure] = false;
    assert.ok(session.down(point(), target));
    late();
    session.up(point(160), target);
    tick(246);
    assert.deepEqual(disposed, [1, 2]);
    assert.deepEqual(actions, failure === 'failDeadline' ? ['M2', 'M2'] : ['M2']);
  }
});

test('recovery and cleanup count synchronous input work from pointer release', () => {
  for (const [dx, duration, axis, initial] of [[8, 230, 'x', 2.8], [0, 130, 'y', .5]]) {
    for (const delay of [32, duration + 1]) {
      const {session, frames, actions, deadlines, tick, disposed, queue} = fixture(delay);
      session.down(point(150 - dx), target);
      tick(100);
      session.up(point(), target);
      assert.deepEqual(actions, dx ? ['M2'] : []);
      if (delay < duration) {
        assert.deepEqual([...deadlines.values()], [duration - delay]);
        tick(100 + duration / 2);
        assert.equal(frames.at(-1)[60][axis], initial / 4);
        tick(100 + duration);
      } else {
        assert.equal(frames.length, 0);
      }
      assert.deepEqual(disposed, [1]);
      assert.equal(queue.size + deadlines.size, 0);
    }
  }
});

test('reversing a re-grab never brings the original direction back', () => {
  for (const coalesced of [true, false]) {
    const {session, tick, frames, actions} = fixture();
    session.down(point(140), target);
    session.up(point(), target);
    tick(48);
    const x = () => frames.at(-1)[60].x;
    assert.ok(x() > 0);
    session.down(point(160), target);
    if (coalesced) session.move(point(160), [point()]);
    else session.move(point());
    tick(coalesced ? 64 : 96);
    assert.ok(x() < 0);
    if (!coalesced) session.move(point(160));
    let previous = x();
    for (const ms of [104, 112, 128]) {
      tick(ms);
      assert.ok(x() >= previous && x() <= 0);
      previous = x();
    }
    assert.equal(x(), 0);
    session.up(point(160), target);
    tick(144);
    assert.equal(x(), 0);
    assert.deepEqual(actions, ['M2', 'M2']);
  }
});

test('an unpainted re-grab peak survives until release but not cancellation', () => {
  for (const cancel of [false, true]) {
    const {session, tick, frames, actions, queue} = fixture();
    session.down(point(), target);
    session.up(point(171), target);
    tick(48);
    session.down(point(116), target);
    session.move(point(108));
    tick(49);
    if (cancel) session.cancel();
    else session.up(point(116), target);
    tick(65);
    if (cancel) assert.equal(frames.at(-1)[57].x, 0);
    else assert.ok(frames.at(-1)[57].x < -2);
    tick(279);
    assert.equal(queue.size, 0);
    assert.deepEqual(actions, cancel ? ['M2'] : ['M2', 'M2']);
  }
});

test('holding still after re-grab fades the old field over the original 80ms', () => {
  const {session, tick, frames} = fixture();
  session.down(point(140), target);
  session.up(point(), target);
  tick(48);
  const start = peak(frames.at(-1));
  session.down(point(160), target);
  tick(88);
  assert.equal(peak(frames.at(-1)), start / 2);
  tick(128);
  assert.equal(peak(frames.at(-1)), 0);
  session.cancel();
});

test('a near return keeps fading the opposite side on the original re-grab clock', () => {
  for (const dx of [0, .25, .5, 1]) {
    const {session, frames, tick, actions} = fixture();
    session.down(point(), target);
    session.up(point(171), target);
    tick(48);
    const right = () => frames.at(-1)[63].x;
    const start = right();
    assert.ok(start > 1);
    session.down(point(116), target);
    session.move(point(116 + dx), [point(108)]);
    for (const ms of [16, 32, 48, 64, 80]) {
      tick(48 + ms);
      assert.ok(Math.abs(right() - start * (1 - ms / 80)) < 1e-10, 'dx=' + dx + ', ms=' + ms);
    }
    session.up(point(116 + dx), target);
    tick(358);
    assert.deepEqual(actions, ['M2', 'M2']);
  }
});

test('re-grabbing before the next release frame inherits the last visible fade', () => {
  const {session, frames, tick, actions} = fixture();
  session.down(point(), target);
  session.up(point(171), target);
  tick(48);
  const start = frames.at(-1)[63].x;
  session.down(point(116), target);
  session.move(point(116.25), [point(108)]);
  tick(88);
  const shown = frames.at(-1);
  assert.equal(shown[63].x, start / 2);
  session.up(point(116), target);
  session.down(point(), target);
  assert.deepEqual(frames.at(-1), shown);
  session.cancel();
  assert.deepEqual(actions, ['M2', 'M2']);
});

test('a pending stroke survives an idle blend deadline until release, motion or cancellation', () => {
  for (const end of ['release', 'near release', 'move', 'cancel']) {
    const {session, frames, tick, actions, queue} = fixture();
    session.down(point(), target);
    session.up(point(171), target);
    tick(48);
    session.down(point(142), target);
    session.move(point(142.25), [point()]);
    tick(112);
    tick(128);
    assert.equal(peak(frames.at(-1)), 0);
    const count = frames.length;
    tick(144);
    tick(1128);
    assert.equal(frames.length, count);

    if (end === 'cancel') session.cancel();
    else if (end === 'move') session.move(point(134));
    else session.up(point(end === 'release' ? 142 : 142.25), target);
    tick(1128);
    if (end === 'move') {
      assert.ok(peak(frames.at(-1)) > 2);
      session.move(point(142));
      tick(1160);
      assert.equal(peak(frames.at(-1)), 0);
      session.up(point(142), target);
    } else if (end === 'cancel') assert.equal(frames.length, count);
    else assert.equal(frames.at(-1)[60].x, 2.8, end);
    tick(1400);
    assert.equal(queue.size, 0);
    assert.deepEqual(actions, end === 'cancel' ? ['M2'] : ['M2', 'M2']);
  }
});
