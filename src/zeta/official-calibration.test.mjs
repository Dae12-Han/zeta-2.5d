import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import geometry from './official-calibration-geometry.js';
import calibration from './official-calibration.js';
import store from './official-calibration-store.js';
import math from './official-touch-math.js';
import hover from './official-hover-policy.js';
import hair from './official-hair.js';
import {describeFace} from '../character/face-geometry.mjs';
import {zonesForFace} from '../character/official-zones.mjs';

const size = {width: 300, height: 400};
const a = {x: 0, y: 0}, b = {x: 200, y: 200};
const manual = () => geometry.placeFace(size, a, b);
const edit = options => calibration.createCalibration({size, valid: () => true, ...options});

test('T35/41: reverse drawing and offset preserve the source ellipses', () => {
  assert.deepEqual(geometry.placeFace(size, b, a), manual());
  const face = manual();
  assert.deepEqual(face.zones, [
    {part: 'hair', x: 100, y: 26, rx: 70, ry: 22},
    {part: 'left', x: 46, y: 130, rx: 26, ry: 20},
    {part: 'right', x: 154, y: 130, rx: 26, ry: 20}
  ]);
  const small = geometry.placeFace(size, a, {x: 100, y: 100});
  assert.deepEqual(small.zones[1], {part: 'left', x: 23, y: 65, rx: 13, ry: 10});
  const offset = geometry.placeFace(size, {x: 100, y: 200}, {x: 300, y: 400});
  assert.equal(offset.zones[1].x, 146);
  assert.equal(offset.zones[1].y, 330);
  assert.equal(geometry.issue(offset), null);
});

test('reject empty and out-of-bounds selections, keep prior preview on failed redraw', () => {
  const session = edit({});
  assert.equal(session.issue, 'empty');
  assert.equal(session.draw(a, b), true);
  for (const end of [{x: 0, y: 10}, {x: 1, y: 0}, {x: NaN, y: 20}, {x: -1, y: 2}, {x: 4, y: 401}]) {
    assert.equal(session.draw(a, end), false);
    assert.deepEqual(session.face, manual());
  }
});

test('T18/35: only the chosen cheek moves, tangency and overlap block saving', async () => {
  const input = manual(), saved = [];
  const session = edit({face: input, save: value => saved.push(value)});
  session.move('left', {x: 102, y: 130});
  assert.equal(session.issue, 'overlap');
  session.move('left', {x: 154, y: 130});
  assert.equal(await session.apply(), null);
  assert.equal(saved.length, 0);
  // Overlapping bounding boxes can still describe disjoint ellipses.
  session.move('left', {x: 105, y: 165});
  assert.equal(session.issue, null);
  session.move('left', {x: -1, y: 500});
  assert.deepEqual(session.face.zones[1], {part: 'left', x: 26, y: 380, rx: 26, ry: 20});
  assert.equal(await session.apply(), null);
  session.move('left', {x: 30, y: 370});
  const result = await session.apply();
  assert.equal(result.zones.some(z => math.inside(z, {x: 46, y: 130})), false);
  assert.equal(math.inside(result.zones[1], {x: 26, y: 380}), true);
  assert.deepEqual(result.zones[0], input.zones[0]);
  assert.deepEqual(result.zones[2], input.zones[2]);
  assert.deepEqual(input, manual());
  assert.deepEqual(saved, [result]);
});

test('FR-09: dissimilar ellipses can overlap away from their centres', () => {
  const face = manual();
  face.zones[2].y = 230;
  face.faceTop = 70;
  Object.assign(face.zones[0], {x: 100, y: 60, rx: 80, ry: 5});
  Object.assign(face.zones[1], {x: 170, y: 100, rx: 4, ry: 45});
  assert.equal(geometry.issue(face), 'overlap');
  face.zones[1].x = 183;
  assert.equal(geometry.issue(face), null);
});

test('T18/43: edits from detection never change original shape or commit after cancel', async () => {
  const face = zonesForFace({bounds: {x: 100, y: 100, width: 100, height: 130},
    anchors: [[130, 150], [170, 150], [150, 195]]}, 300, 400);
  face.zones[1].shape = {fixed: [[1, 2]]};
  const session = edit({face, save: assert.fail});
  assert.equal(session.face.zones[1].shape, undefined);
  session.move('left', {x: 40, y: 230});
  session.cancel();
  assert.equal(await session.apply(), null);
  assert.deepEqual(face.zones[1].shape.fixed, [[1, 2]]);
  assert.notEqual(face.zones[1].x, 40);
});

test('T49: independent diameters keep centres, boundary and untouched axes across storage', async () => {
  const data = {};
  const local = store.createCalibrationStore({
    get: async () => data, set: async entry => Object.assign(data, entry)
  });
  const url = 'https://assets-labs.zeta-ai.io/assets/size.webp';
  const bitmap = {width: 600, height: 800};
  const face = manual();
  const session = edit({face, save: next => local.write(url, hover.scaleFace(next, bitmap))});
  session.resize('hair', 60, 16);
  session.resize('left', 30, 20);
  session.resize('right', 26, 12.5);
  const expected = manual();
  Object.assign(expected.zones[0], {rx: 60, ry: 16});
  expected.zones[1].rx = 30;
  expected.zones[2].ry = 12.5;
  assert.deepEqual(face, manual());
  assert.deepEqual(await session.apply(), expected);
  const restored = await local.read(url, bitmap);
  assert.equal(restored.zones[2].ry, 25);
  assert.deepEqual(hover.scaleFace(restored, size), expected);
  const again = edit({face: expected, save: assert.fail});
  again.resize('left', 10, 10);
  again.cancel();
  again.resize('right', 15, 15);
  assert.deepEqual(await local.read(url, bitmap), restored);
});

test('T49: resizing rejects invalid input and cannot bypass bounds, overlap or hair clearance', async () => {
  const session = edit({save: assert.fail});
  session.resize('hair', 1, 1);
  session.draw(a, b);
  for (const args of [['left', NaN, 10], ['left', 10, 0], ['right', -1, 10],
    ['hair', 151, 20], ['right', 10, 201], ['other', 1, 1]]) session.resize(...args);
  assert.deepEqual(session.face, manual());
  session.resize('left', 46, 20);
  assert.equal(session.issue, 'bounds');
  session.resize('left', 26, 20);
  session.move('left', {x: 94, y: 130});
  session.resize('left', 34, 20);
  assert.equal(session.issue, 'overlap');
  assert.equal(await session.apply(), null);
  session.resize('left', 26, 20);
  session.move('hair', {x: 100, y: 35});
  session.resize('hair', 70, 25);
  assert.equal(session.issue, 'hair');
  assert.equal(await session.apply(), null);
  session.resize('hair', 70, 24);
  assert.equal(session.issue, null);
});

test('T49: a resized edge preview can move inward or return without jumping on the other axis', async () => {
  const session = edit({face: manual(), save: assert.fail});
  session.move('right', {x: 270, y: 375});
  session.resize('right', 45, 35);
  const start = session.face.zones[2];
  session.move('right', {x: 269, y: 375});
  assert.deepEqual(session.face.zones[2], {...start, x: 269});
  session.move('right', {x: 220, y: 330}, start);
  assert.equal(session.issue, null);
  session.move('right', {x: 310, y: 405}, start);
  assert.deepEqual(session.face.zones[2], start);
  assert.equal(session.issue, 'bounds');
  assert.equal(await session.apply(), null);
});

test('T37: invalidate before save and ignore late success even on A → B → A', async () => {
  let valid = false, finish;
  const session = edit({face: manual(), valid: () => valid,
    save: () => new Promise(resolve => { finish = resolve; })});
  assert.equal(await session.apply(), null);
  assert.equal(finish, undefined);
  valid = true;
  const pending = session.apply();
  assert.equal(session.saving, true);
  assert.equal(await session.apply(), null);
  session.moveBoundary(100);
  session.resize('left', 10, 10);
  session.move('left', a);
  assert.deepEqual(session.face, manual());
  session.cancel();
  finish();
  assert.equal(await pending, null);
});

test('T33/34/36: per-image storage, stale dimensions, malformed records and failed writes', async () => {
  const data = {};
  let fail = true;
  const local = store.createCalibrationStore({
    get: async key => ({[key]: data[key]}),
    async set(record) {
      if (fail) throw Error('quota');
      Object.assign(data, record);
    }
  });
  const url = 'https://assets-labs.zeta-ai.io/assets/a.webp';
  const session = edit({face: manual(), save: value => local.write(url, value)});
  await assert.rejects(session.apply(), /quota/);
  assert.equal(session.saving, false);
  fail = false;
  assert.deepEqual(await session.apply(), manual());
  const face = manual();
  face.text = 'excluded';
  face.zones[1].x = 50;
  face.zones[1].shape = {fixed: []};
  const write = local.write(url, face);
  const read = local.read(url, size);
  face.zones[1].x = 60;
  await write;
  const saved = await read;
  assert.equal(saved.zones[1].x, 50);
  assert.equal(await local.read(url + '?variant=2', size), null);
  assert.equal(await local.read(url, {...size, height: 401}), null);
  const [key] = Object.keys(data);
  const digest = await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(url));
  assert.equal(key, 'officialCalibration:v1:' + Buffer.from(digest).toString('hex'));
  assert.deepEqual(Object.values(data), [saved]);
  assert.equal(saved.text, undefined);
  assert.equal(saved.zones[1].shape, undefined);
  for (const change of [f => f.zones.pop(), f => f.zones.reverse(),
    f => f.zones[0].rx = Infinity, f => f.zones[0].x = 0, f => f.faceTop = -1,
    f => f.estimatedFaceTop = 'true', f => f.zones[0].y = 38, f => f.zones[1].y = 380,
    f => f.zones[1].x = 154, f => f.faceWidth = 0]) {
    const broken = manual();
    change(broken);
    data[key] = broken;
    assert.equal(await local.read(url, size), null);
    assert.throws(() => local.write(url, broken), /Invalid/);
  }
});

test('T18/35: face boundary and each image edge block writes until corrected', async () => {
  for (const [part, x, y, problem] of [
    ['hair', 100, 38, 'hair'], ['hair', 100, 40, 'hair'],
    ['left', 26, 130, 'bounds'], ['left', 274, 130, 'bounds'],
    ['left', 230, 20, 'bounds'], ['right', 154, 380, 'bounds']
  ]) {
    const saved = [];
    const session = edit({face: manual(), save: value => saved.push(value)});
    session.move(part, {x, y});
    assert.equal(session.issue, problem);
    assert.equal(await session.apply(), null);
    assert.deepEqual(saved, []);
    session.move(part, manual().zones.find(z => z.part === part));
    assert.deepEqual(await session.apply(), manual());
    assert.deepEqual(saved, [manual()]);
  }
});

test('T35: recheck projected patch clearance at apply time without losing the preview', async () => {
  let problem = null;
  const saved = [];
  const session = edit({face: manual(), placementIssue: () => problem, save: v => saved.push(v)});
  assert.equal(session.issue, null);
  problem = 'cheek';
  assert.equal(await session.apply(), null);
  assert.deepEqual(saved, []);
  assert.deepEqual(session.face, manual());
  problem = null;
  assert.deepEqual(await session.apply(), manual());
  assert.deepEqual(saved, [manual()]);
});

test('T33/35: a restored manual selection can be redrawn lower and saved again', async () => {
  const records = {};
  const local = store.createCalibrationStore({
    get: async () => records, set: async entry => Object.assign(records, entry)
  });
  const url = 'https://assets-labs.zeta-ai.io/assets/manual.webp';
  const save = value => local.write(url, value);
  const first = edit({save});
  first.draw(a, b);
  await first.apply();
  const restored = await local.read(url, size);
  assert.equal(restored.faceTop, 60);
  const session = edit({face: restored, save});
  const from = {x: 100, y: 200}, to = {x: 300, y: 400};
  session.draw(from, to);
  assert.equal(session.issue, null);
  assert.equal(session.face.faceTop, 260);
  assert.deepEqual(await session.apply(), geometry.placeFace(size, from, to));
  assert.deepEqual(await local.read(url, size), session.face);

  // Without a provenance marker, the saved boundary could have been detected.
  delete records[Object.keys(records)[0]].estimatedFaceTop;
  const legacy = edit({face: await local.read(url, size), save: assert.fail});
  legacy.draw({x: 100, y: 300}, to);
  assert.equal(legacy.face.faceTop, 260);
  assert.equal(await legacy.apply(), null);
});

test('T18/33: redraw, persistence and rounded M2 patches respect the original forehead', async () => {
  const face = zonesForFace({bounds: {x: 380, y: 20, width: 380, height: 420},
    anchors: [[490, 160], [650, 160], [580, 320]]}, 1152, 2048);
  const records = {};
  const local = store.createCalibrationStore({
    get: async key => ({[key]: records[key]}), set: async entry => Object.assign(records, entry)
  });
  const url = 'https://assets-labs.zeta-ai.io/assets/cropped.webp';
  const session = edit({size: face, face, save: value => local.write(url, value)});
  assert.equal(session.issue, 'redraw');
  session.draw({x: 380, y: 0}, {x: 760, y: 440});
  const adjusted = session.face;
  assert.equal(adjusted.faceTop, 20);
  assert.equal(adjusted.zones[0].y + adjusted.zones[0].ry, 15);
  session.move('hair', {x: 570, y: 15});
  assert.equal(await session.apply(), null);
  assert.deepEqual(records, {});
  session.draw({x: 760, y: 440}, {x: 380, y: 0});
  assert.deepEqual(await session.apply(), adjusted);
  const restored = await local.read(url, face);
  assert.deepEqual(restored, adjusted);
  const reopened = edit({size: face, face: restored, save: assert.fail});
  reopened.draw({x: 370, y: 0}, {x: 780, y: 500});
  assert.equal(reopened.face.faceTop, 20);
  for (const height of [2048, 680, 100]) {
    const rect = {left: 0, top: 0, width: 1152, height, right: 1152, bottom: height};
    const [zone] = hover.project(restored, rect);
    const patch = hair.hairPatch(zone, rect);
    if (height === 100) assert.equal(patch, null);
    else assert.ok(patch && patch.top + patch.height <= 20 * height / 2048);
  }
});

test('T48: only an explicit boundary edit can free space below the hair at the image edge', async () => {
  const face = zonesForFace({bounds: {x: 380, y: 0, width: 380, height: 420},
    anchors: [[490, 160], [650, 160], [580, 320]]}, 1152, 2048);
  const saved = [];
  const noHair = edit({size: face, face, save: value => saved.push(value)});
  assert.equal(noHair.issue, 'noHairSpace');
  noHair.draw({x: 380, y: 0}, {x: 760, y: 440});
  assert.equal(noHair.issue, 'noHairSpace');
  assert.equal(await noHair.apply(), null);
  const {zones} = noHair.face;
  noHair.moveBoundary(zones[0].y + zones[0].ry);
  assert.equal(noHair.issue, 'hair');
  assert.equal(await noHair.apply(), null);
  noHair.moveBoundary(132);
  assert.deepEqual(noHair.face.zones, zones);
  assert.equal(face.faceTop, 0);
  assert.equal((await noHair.apply()).faceTop, 132);
  assert.equal(saved.length, 1);
  noHair.moveBoundary(150);
  assert.equal(noHair.face.faceTop, 132);
});

test('T48: boundary edits keep manual zones and round-trip at 2x without a new storage key', async () => {
  const records = {};
  const local = store.createCalibrationStore({
    get: async () => records, set: async entry => Object.assign(records, entry)
  });
  const bitmap = {width: 600, height: 800};
  const url = 'https://assets-labs.zeta-ai.io/assets/portrait.webp';
  const session = edit({save: value => local.write(url, hover.scaleFace(value, bitmap))});
  session.moveBoundary(100);
  assert.equal(session.face, null);
  session.draw(a, b);
  session.moveBoundary(-1);
  assert.equal(session.face.faceTop, 0);
  session.moveBoundary(401);
  assert.equal(session.face.faceTop, 400);
  session.moveBoundary(75.25);
  session.moveBoundary(NaN);
  const applied = await session.apply();
  assert.deepEqual(applied, {...manual(), faceTop: 75.25});
  const restored = await local.read(url, bitmap);
  assert.equal(restored.faceTop, 150.5);
  const again = edit({face: hover.scaleFace(restored, size), save: assert.fail});
  assert.deepEqual(again.face, applied);
  again.moveBoundary(22);
  again.cancel();
  assert.deepEqual(await local.read(url, bitmap), restored);
});

function clippedFace(top, left, right) {
  const points = Array.from({length: 478}, () => ({x: 250, y: 200}));
  for (const [i, x, y] of [[0, left, top], [1, right, 440], [33, 155, 160],
    [133, 205, 160], [362, 295, 160], [263, 345, 160], [61, 210, 300], [291, 290, 300]]) {
    points[i] = {x, y};
  }
  return zonesForFace({...describeFace(points), points}, 500, 800);
}

test('T18/33: a clipped outline keeps its forehead through a 2x redraw and restore', async () => {
  const original = clippedFace(20, -5, 505);
  assert.equal(original.faceWidth, 510);
  const size = {width: 250, height: 400};
  const records = {};
  const local = store.createCalibrationStore({
    get: async () => records, set: async entry => Object.assign(records, entry)
  });
  const url = 'https://assets-labs.zeta-ai.io/assets/wide.webp';
  const session = edit({size, face: hover.scaleFace(original, size),
    save: value => local.write(url, hover.scaleFace(value, original))});
  session.draw({x: 30, y: 0}, {x: 220, y: 220});
  assert.equal(session.face.faceTop, 10);
  assert.ok(await session.apply());
  const restored = await local.read(url, original);
  assert.equal(restored.faceTop, 20);
  assert.equal(restored.estimatedFaceTop, undefined);
  const rect = {left: 0, top: 0, width: 500, height: 800, right: 500, bottom: 800};
  const patch = hair.hairPatch(hover.project(restored, rect)[0], rect);
  assert.ok(patch && patch.top + patch.height <= 20);
});

test('T18: an off-image forehead leaves no safe hair space even after redraw', async () => {
  for (const face of [clippedFace(-5, 100, 400), clippedFace(-5, -5, 505)]) {
    const session = edit({size: face, face, save: assert.fail});
    assert.equal(session.issue, 'noHairSpace');
    session.draw({x: 60, y: 0}, {x: 440, y: 440});
    assert.equal(session.issue, 'noHairSpace');
    assert.equal(await session.apply(), null);
  }
});

test('storage validates and copies calibration with only the geometry script loaded', async () => {
  // The extension's storage adapter must work without loading the edit session.
  const context = {crypto: webcrypto, TextEncoder};
  for (const file of ['official-calibration-geometry.js', 'official-calibration-store.js']) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.doesNotThrow(() => runInNewContext(source, context, {filename: file}));
  }
  const url = 'https://assets-labs.zeta-ai.io/assets/independent.webp';
  const data = {};
  const local = context.ZetaOfficialCalibrationStore.createCalibrationStore({
    get: async () => data, set: async record => Object.assign(data, record)
  });
  const face = manual();
  await local.write(url, {...face, eyes: []});
  const saved = Object.values(data)[0];
  assert.deepEqual(structuredClone(saved), face);
  const restored = await local.read(url, size);
  restored.zones[0].rx = 0;
  assert.deepEqual(structuredClone(saved), face);
  assert.throws(() => local.write(url, restored), /Invalid calibration/);
  saved.zones[0].rx = 0;
  assert.equal(await local.read(url, size), null);
});

test('FR-18: v1 calibration remains bidirectionally compatible without persisting eye geometry', async () => {
  const url = 'https://assets-labs.zeta-ai.io/assets/old.webp';
  const digest = await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(url));
  const key = 'officialCalibration:v1:' + Buffer.from(digest).toString('hex');
  const legacy = {
    width: 300, height: 400, faceWidth: 200, faceTop: 60,
    zones: [
      {part: 'hair', x: 100, y: 26, rx: 70, ry: 22},
      {part: 'left', x: 46, y: 141, rx: 26, ry: 20},
      {part: 'right', x: 154, y: 130, rx: 26, ry: 20}
    ]
  };
  const data = {[key]: structuredClone(legacy)};
  const local = store.createCalibrationStore({
    get: async () => data, set: async record => Object.assign(data, record)
  });
  const face = await local.read(url, size);
  assert.deepEqual(face, legacy);
  face.eyes = [{center: {x: 20, y: 90}}];
  await local.write(url, face);
  assert.deepEqual(data, {[key]: legacy});
  data[key].eyes = [{invalid: true}];
  assert.deepEqual(await local.read(url, size), legacy);
});
