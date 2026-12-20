import test from 'node:test';
import assert from 'node:assert/strict';
import surface from './official-touch-surface.js';

test('touch surface includes a whole CSS pixel beyond each rounded cheek edge', () => {
  const rect = {left: 8.25, top: 4.5, width: 20, height: 20};
  const zone = {x: 18.25, y: 14.5, rx: 9, ry: 9};
  const bounds = changes => surface.surfaceBounds({...zone, ...changes}, rect, null, 1);
  assert.deepEqual(bounds({}), {x: 0, y: 0, width: 20, height: 20, extent: 20});
  for (const axis of ['x', 'y']) {
    for (const delta of [-.01, .01]) assert.equal(bounds({[axis]: zone[axis] + delta}).issue, 'bounds');
  }
});

test('touch surface enforces the same texture limit for explicit hair patches', () => {
  const rect = {left: 0, top: 0, width: 1024, height: 1024};
  const bounds = (width, ratio) => surface.surfaceBounds({}, rect, {...rect, width, height: 64}, ratio);
  assert.equal(bounds(512, 1).extent, 512);
  assert.equal(bounds(513, 1).issue, 'size');
  assert.equal(bounds(256, 4).extent, 256);
  assert.equal(bounds(257, 4).issue, 'size');
});

test('hover and calibration use the same part-specific patch and surface limits', () => {
  const rect = {left: 0, top: 0, width: 512, height: 512};
  const issue = surface.createZoneIssue({
    hairPatch: zone => zone.patch,
    reactionZone: zone => zone.reaction
  });
  assert.equal(issue({part: 'hair'}, rect, 1), 'hair');
  assert.equal(issue({part: 'hair', patch: rect}, rect, 2), undefined);
  assert.equal(issue({part: 'hair', patch: rect}, rect, 3), 'size');
  assert.equal(issue({part: 'hair', patch: {...rect, left: -1}}, rect, 1), 'hair');
  const cheek = {part: 'left', reaction: {x: 40, y: 40, rx: 10, ry: 10}};
  assert.equal(issue(cheek, rect, 1), undefined);
  cheek.reaction.x = 10;
  assert.equal(issue(cheek, rect, 1), 'cheek');
});
