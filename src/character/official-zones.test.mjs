import test from 'node:test';
import assert from 'node:assert/strict';
import {describeFace} from './face-geometry.mjs';
import {zonesForFace} from './official-zones.mjs';
import geometry from '../zeta/official-calibration-geometry.js';

function sample() {
  const points = Array.from({length: 478}, () => ({x: 100, y: 100}));
  points[0] = {x: 35, y: 40};
  points[1] = {x: 165, y: 180};
  points[33] = {x: 54, y: 90};
  points[133] = {x: 86, y: 90};
  points[362] = {x: 114, y: 90};
  points[263] = {x: 146, y: 90};
  points[61] = points[291] = {x: 100, y: 140};
  return points;
}

test('touch zones do not require iris landmarks or add eye data to calibration', () => {
  const zones = length =>{
    const points = sample().slice(0,length);
    return zonesForFace({...describeFace(points),points}, 200, 200);
  };
  const result = zones(468);
  assert.deepEqual(result.zones.map(zone => zone.part), ['hair','left','right']);
  assert.deepEqual(result, zones(478));
  assert.equal(Object.hasOwn(result, 'eyes'), false);
  assert.equal(geometry.snapshot(result).eyes, undefined);
  assert.equal(geometry.placeFace({width: 200, height: 200}, {x: 0, y: 0}, {x: 200, y: 200}).eyes, undefined);
});
