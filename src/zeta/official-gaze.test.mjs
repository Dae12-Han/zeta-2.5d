import test from 'node:test';
import assert from 'node:assert/strict';
import {describeFace} from '../character/face-geometry.mjs';
import {zonesForFace, detectEyes} from '../character/official-zones.mjs';
import gaze from './official-gaze.js';
import hover from './official-hover-policy.js';
import calibration from './official-calibration.js';

function sample() {
  const points = Array.from({length: 478}, () => ({x: 100, y: 100}));
  points[0] = {x: 35, y: 40};
  points[1] = {x: 165, y: 180};
  points[61] = points[291] = {x: 100, y: 140};
  for (const [side, ids] of [
    [33,7,163,144,145,153,154,155,133,173,157,158,159,160,161,246],
    [362,382,381,380,374,373,390,249,263,466,388,387,386,385,384,398]
  ].entries()) {
    const x = 70 + side * 60;
    ids.forEach((id, i) => {
      points[id] = {x: x - 16 * Math.cos(i * Math.PI / 8), y: 90 + 6 * Math.sin(i * Math.PI / 8)};
    });
    for (const [j, [dx, dy]] of [[0,0],[6,0],[0,-6],[-6,0],[0,6]].entries()) {
      points[468 + side * 5 + j] = {x: x + dx, y: 90 + dy};
    }
  }
  return points;
}

test('FR-18: absent, partial, malformed, crossed or closed eyes leave the three touch zones intact', () => {
  const face = points => zonesForFace({...describeFace(points), points}, 200, 200);
  const original = face(sample());
  assert.equal(original.eyes.length, 2);
  for (const mutate of [
    p => p.length = 468, p => p.length = 477, p => p[476].x = NaN,
    p => p[468].x = -1, p => p[473].y = 101, p => p[469] = p[470],
    p => p[470].x += 35, p => p[145].y = 83, p => p[155] = p[144],
    p => { for (const v of p.slice(0, 468)) if (Math.abs(v.y - 90) <= 6) v.y = 90; }
  ]) {
    const points = sample();
    mutate(points);
    const result = face(points);
    assert.equal(result.eyes, undefined, String(mutate));
    assert.deepEqual(result.zones.map(z => z.part), ['hair', 'left', 'right']);
  }
  assert.equal(calibration.snapshot(original).eyes, undefined);
  assert.equal(calibration.placeFace({width: 200, height: 200}, {x: 0, y: 0}, {x: 200, y: 200}).eyes, undefined);
});

test('T44: off-centre eyes follow the pointer after translation, letterboxing and resize', () => {
  const eyes = detectEyes(sample(), 200, 200);
  for (const rect of [{left: 12, top: 7, width: 600, height: 400}, {left: -6, top: 12, width: 100, height: 250}]) {
    const {source, scale} = hover.placement({width: 200, height: 200}, rect, '25% 100%');
    const cx = rect.left + (rect.width - 200 * scale) / 4 + 100 * scale;
    const cy = rect.top + rect.height - 110 * scale;
    const aim = (x, y) => gaze.direction(eyes, {x: (x - source.x) / scale, y: (y - source.y) / scale});
    assert.deepEqual(aim(cx, cy), {x: 0, y: 0});
    for (const sign of [1, -1]) {
      assert.deepEqual(aim(cx + sign * 5000, cy), {x: sign, y: 0});
      assert.deepEqual(aim(cx, cy + sign * 5000), {x: 0, y: sign});
    }
  }
});

test('T44: diagonal motion stops inside the first lid even for a near-edge iris', () => {
  const [eye] = detectEyes(sample(), 200, 200);
  eye.center.y = 95.8;
  const delta = gaze.shift(eye, {x: 1, y: 1});
  assert.ok(delta.y > 0 && delta.y < .2 && delta.x > 0);
  assert.ok(gaze.shift(eye, {x: -1, y: -1}).y < -1);
});
