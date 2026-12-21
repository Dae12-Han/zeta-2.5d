import test from 'node:test';
import assert from 'node:assert/strict';
import {describeFace} from './face-geometry.mjs';
import {zonesForFace} from './official-zones.mjs';
import geometry from '../zeta/official-calibration-geometry.js';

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

test('Absent, partial, malformed, crossed or closed eyes leave the three touch zones intact', () => {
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
  assert.equal(geometry.snapshot(original).eyes, undefined);
  assert.equal(geometry.placeFace({width: 200, height: 200}, {x: 0, y: 0}, {x: 200, y: 200}).eyes, undefined);
});
