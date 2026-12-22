import assert from 'node:assert/strict';
import test from 'node:test';
import {zonesForFace} from '../character/official-zones.mjs';
import hover from './official-hover-policy.js';
import hair from './official-hair.js';
import cheek from './official-cheek.js';
import router from './official-touch-router.js';

const token = Symbol();
const start = {id: 1, x: 150, y: 66};
const end = {...start, x: 158};
const zone = {x: 150, y: 66, rx: 35, ry: 20, faceWidth: 100, faceTop: 100,
  source: {x: 0, y: 0, width: 300, height: 400}};
const top = {token, zone: {...zone, part: 'hair'}};
const side = {token, zone: {...zone, part: 'left'}};

test('hair projection rejects forehead overlap, cropped source and a clipped element', () => {
  const project = y => hover.project(zonesForFace({
    bounds: {x: 100, y, width: 100, height: 130},
    anchors: [[130, y + 50], [170, y + 50], [150, y + 95]]
  }, 300, 400), {left: 0, top: 0, width: 300, height: 400})[0];
  const safe = project(100);
  const bounds = {left: 0, top: 0, right: 300, bottom: 400};
  assert.ok(hair.hairPatch(safe, bounds));
  assert.equal(hair.hairPatch(project(20), bounds), null);
  assert.equal(hair.hairPatch({...safe, y: 12}, bounds), null);
  assert.equal(hair.hairPatch(safe, {...bounds, top: 50}), null);
});

function fixture(onPress) {
  const actions = [], views = [], resets = [];
  function adapter(kind) {
    return {
      begin: () => ({
        valid: () => true, cancel() {}, commit(id) { actions.push(id); },
        watchView: () => ({valid: () => true, dispose() {}})
      }),
      prepare(view) { views.push(view); return true; },
      present: () => true, reset(id) { resets.push([kind, id]); }
    };
  }
  const session = router.createTouchRouter({
    onPress,
    hair: hair.createHairSession(adapter('hair')),
    cheek: cheek.createCheekSession(adapter('cheek'))
  });
  return {session, actions, views, resets};
}

test('T07/T26: only the accepted press controls the cursor until release or cancellation', () => {
  const presses = [];
  const {session, views} = fixture((token, part) => presses.push(token ? [token, part] : null));
  assert.ok(session.down(start, top));
  session.move(end);
  assert.equal(session.down(start, side), false);
  session.up({...end, id: 2}, side);
  assert.deepEqual(presses, [[token, 'hair']]);
  session.up(end, top);
  assert.ok(session.down(start, side));
  views[0].stop();
  assert.deepEqual(presses, [[token, 'hair'], null, [token, 'left']]);
  views[1].stop();
  session.cancel();
  assert.deepEqual(presses, [[token, 'hair'], null, [token, 'left'], null]);
});

test('one owner per pointer, even with equal generation numbers and a late stop', () => {
  const {session, actions, views, resets} = fixture();
  assert.ok(session.down(start, top));
  assert.equal(session.down(start, side), false);
  session.move(start, [end]);
  session.up({...start, id: 2}, side);
  assert.equal(session.up(start, top), 'handled');
  assert.ok(session.down(start, side));
  assert.deepEqual(resets, [['hair', 1]]);
  views[0].stop();
  session.up(start, side);
  assert.ok(session.down(start, top));
  views[1].stop();
  session.up(end, top);
  session.cancel();
  assert.deepEqual(actions, ['M2', 'M9', 'M2']);
  assert.deepEqual(resets, [['hair', 1], ['cheek', 1], ['hair', 2]]);
});

test('cross-part release and rejected starts never fall through or retain a patch', () => {
  const {session, actions, resets} = fixture();
  assert.ok(session.down(start, top));
  assert.equal(session.up(end, side), 'cancelled');
  assert.ok(session.down(start, side));
  session.up(end, top);
  assert.ok(session.down(start, side));
  session.up(end, side);
  assert.equal(session.down(start, {...top, zone: {...top.zone, faceTop: 50}}), false);
  assert.equal(session.down(start, {token, zone: {part: 'eye'}}), false);
  session.up(end, top);
  assert.deepEqual(actions, ['M10']);
  assert.deepEqual(resets, [['hair', 1], ['cheek', 1], ['cheek', 2]]);
});

test('T06: a cancelled cheek reports whether a drag started, including coalesced moves', () => {
  const {session, views, actions} = fixture();
  const cancelled = [];
  for (const history of [[], [end]]) {
    assert.ok(session.down(start, side, dragging => cancelled.push(dragging)));
    session.move(start, history);
    views.at(-1).stop();
    session.up(end, side);
  }
  assert.deepEqual(cancelled, [false, true]);
  assert.deepEqual(actions, []);
});

test('T50: only a drag can end on the original portrait outside the pressed ellipse', () => {
  for (const target of [top, side, {token, zone: {...side.zone, part: 'right'}}]) {
    const far = {...start, y: 220};
    const body = {...target, onPortrait: true};
    const {session, actions} = fixture();
    assert.equal(session.down(far, target), false);
    for (const other of [null, target, {...body, token: Symbol()},
      {...body, zone: {...target.zone, rx: 34}}, {...body, zone: {...target.zone, part: 'nose'}}]) {
      session.down(start, target);
      session.up(far, other);
    }
    session.down({...start, x: 184}, target);
    session.up({...start, x: 186}, body);
    assert.deepEqual(actions, []);
    session.down(start, target);
    session.up(far, body);
    session.up(far, body);
    assert.deepEqual(actions, [target === top ? 'M2' : 'M10']);
  }
});

test('T51: reach never changes the patch, drag threshold or ownership', () => {
  for (const target of [top, side, {token, zone: {...side.zone, part: 'right'}}]) {
    const {session, actions, views} = fixture();
    const nearby = {...target, near: true};
    const point = {...start, x: 190};
    assert.equal(session.down(point, target), false);
    assert.equal(session.down({...point, x: 191}, nearby), false);
    assert.ok(session.down(point, nearby));
    assert.deepEqual(views[0].zone, target.zone);
    session.up({...point, x: 185}, target);
    const tap = target === top ? [] : ['M9'];
    assert.deepEqual(actions, tap);
    session.down(point, nearby);
    session.up(point, {...nearby, token: Symbol()});
    session.down(point, nearby);
    session.up({...point, x: 191}, {...target, onPortrait: true});
    assert.deepEqual(actions, tap);
    session.down(point, nearby);
    session.move({...point, x: 184});
    session.up(point, nearby);
    assert.deepEqual(actions, [...tap, target === top ? 'M2' : 'M10']);
  }
});

test('T50/T51: translated reach uses visible portrait pixels for drags, not taps', () => {
  for (const target of [top, side, {token, zone: {...side.zone, part: 'right'}}]) {
    const {session, actions} = fixture();
    const zone = {...target.zone, x: 155, source: {...target.zone.source, x: 5}};
    const coverage = {cols: 1, rows: 1, bits: Uint8Array.of(1)};
    const end = {...start, x: 192};
    const {match} = hover.pickTouch([{actor: token, coverage, zones: [zone], source: zone.source}], end, target);
    assert.equal(match.near, true);
    const moved = {token, zone: match.zone, near: match.near};
    // A short movement cannot move the original tap boundary with the sprite.
    assert.ok(session.down({...start, x: 190}, {...target, near: true}));
    session.up(end, moved);
    assert.deepEqual(actions, []);
    assert.ok(session.down(start, target));
    session.up(end, moved);
    assert.deepEqual(actions, [target === top ? 'M2' : 'M10']);
  }
});

test('T28: hair drags in any direction and outward cheek pulls finish on empty stage pixels', () => {
  for (const part of ['left', 'right', 'hair']) {
    const {session, actions} = fixture();
    const target = {token, zone: {...zone, part}};
    const direction = part === 'left' ? -1 : 1;
    for (const [dx, dy] of [[-48, 5], [5, 0], [7, 9], [0, 60], [48, 5], [98, 14]]) {
      session.down(start, target);
      session.up({...start, x: start.x + direction * dx, y: start.y + dy}, {...target, background: true});
    }
    assert.deepEqual(actions, part === 'hair' ? Array(5).fill('M2') : ['M10', 'M10', 'M10']);
  }
});

test('T28: empty stage accepts outward cheek pulls up to 60 degrees on both sides', () => {
  for (const part of ['left', 'right']) {
    const target = {token, zone: {...zone, part}};
    const direction = part === 'left' ? -1 : 1;
    for (const sign of [-1, 1]) {
      for (const [dx, dy, accepted] of [
        [169, 176, true], [64, 64 * Math.sqrt(3), true], [64, 111, false],
        [-64, 30, false], [5, 8, false]
      ]) {
        const {session, actions} = fixture();
        session.down(start, target);
        session.up({...start, x: start.x + direction * dx, y: start.y + sign * dy},
          {...target, background: true});
        assert.deepEqual(actions, accepted ? ['M10'] : [], [part, dx, sign * dy].join(' '));
      }
    }
  }
});
