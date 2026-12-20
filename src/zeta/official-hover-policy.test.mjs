import test from 'node:test';
import assert from 'node:assert/strict';
import hover from './official-hover-policy.js';
import {zonesForFace} from '../character/official-zones.mjs';

function partAt(zones, x, y) {
  return hover.pickUnique([{actor: 'one', zones}], {x, y})?.zone.part;
}

test('a single hit preserves actor and zone identity, including the ellipse boundary', () => {
  const zone = {x: 10, y: 20, rx: 6, ry: 9, part: 'left'};
  const actor = Symbol();
  const candidates = [
    {actor: Symbol(), zones: [{...zone, x: 30}]},
    {actor, zones: [zone]}
  ];
  const hit = hover.pickUnique(candidates, {x: 10, y: 29});
  assert.equal(hit.actor, actor);
  assert.equal(hit.zone, zone);
  assert.equal(hover.pickUnique(candidates, {x: 10, y: 29.01}), null);
  assert.equal(hover.pickUnique([], {x: 10, y: 20}), null);
});

test('ambiguity across actors or within one actor never selects a fallback', () => {
  const point = {x: 10, y: 20};
  const zone = {...point, rx: 6, ry: 9, part: 'left'};
  const a = {actor: 'a', zones: [zone]};
  const b = {actor: 'b', zones: [{...zone}]};
  assert.equal(hover.pickUnique([a, b], point), null);
  b.zones.push({...zone, part: 'right'});
  assert.equal(hover.pickUnique([b, a], point), null);
  assert.equal(hover.pickUnique([a, b], point), null);
});

const sample={bounds:{x:100,y:100,width:100,height:130},anchors:[[130,150],[170,150],[150,195]]};
const face=zonesForFace(sample,300,400);
test('two projected zones under the same pointer are ambiguous',()=>{
 const zone={x:10,y:10,rx:6,ry:7};
 assert.equal(partAt([{...zone,part:'left'},{...zone,x:15,part:'right'}],12,10),undefined);
});
test('only hair and cheeks match, even when the image is letterboxed',()=>{
 const zones=hover.project(face,{left:10,top:20,width:500,height:400});
 assert.equal(partAt(zones,260,66+20),'hair');
 assert.equal(partAt(zones,235,198),'left');
 assert.equal(partAt(zones,285,198),'right');
 for(const [x,y] of [[260,198],[240,170],[260,215],[260,142],[20,20]])assert.equal(partAt(zones,x,y),undefined);
});
test('resize and object-position recompute from source pixels without accumulated drift',()=>{
 const box={left:0,top:0,width:150,height:400};
 const zones=hover.project(face,box,'50% 100%');
 assert.equal(partAt(zones,75,233),'hair');
 assert.equal(partAt(zones,75,33),undefined);
 assert.equal(partAt(hover.project(face,box,'0px 0px'),75,33),'hair');
 assert.equal(zonesForFace({...sample,anchors:[[0,10],[0,20],[0,30]]},300,400),null);
});

test('cheek projection carries the face width and contained source bounds in CSS pixels',()=>{
 const [hair,left,right]=hover.project(face,{left:8,top:12,width:150,height:400},'50% 100%');
 assert.equal(left.faceWidth,50);
 assert.equal(right.faceWidth,50);
 assert.deepEqual(left.source,{x:8,y:212,width:150,height:200});
 assert.equal(hair.faceWidth,50);
 assert.equal(hair.faceTop,262);
 assert.deepEqual(hair.source,left.source);
});

test('T27: asymmetric jaws change the shape independently of the projected hit ellipses',()=>{
 const points=Array.from({length:468},()=>({x:150,y:150}));
 points[61]={x:140,y:195};
 points[291]={x:160,y:195};
 points[234]={x:100,y:150};
 points[454]={x:200,y:150};
 points[58]={x:110,y:190};
 points[288]={x:193,y:190};
 const result=zonesForFace({...sample,points},300,400);
 const box={left:0,top:0,width:150,height:400};
 const original=hover.project(face,box),projected=hover.project(result,box);
 const [,left,right]=projected;
 assert.ok(left.shape.x<0&&right.shape.x>0);
 assert.notEqual(-left.shape.x,right.shape.x);
 assert.equal(left.shape.fixed[3][0],(140-face.zones[1].x)/face.faceWidth);
 for(const i of [1,2]){
  const {shape,...zone}=projected[i];
  assert.deepEqual(zone,original[i]);
  assert.deepEqual(shape,result.zones[i].shape);
 }
 points[58].y=150;
 const fallback=zonesForFace({...sample,points},300,400);
 assert.deepEqual(fallback.zones[1],face.zones[1]);
 assert.ok(fallback.zones[2].shape);
});

test('srcset: convert bitmap coordinates once and preserve normalized jaw offsets', () => {
  const raw = structuredClone(face);
  raw.zones[1].shape = {x: .1, y: .05, fixed: [[.2, .3]]};
  const original = structuredClone(raw);
  const half = hover.scaleFace(raw, {width: 150, height: 200});
  const box = {left: 17, top: 21, width: 380, height: 280};
  assert.deepEqual(hover.project(half, box), hover.project(raw, box));
  assert.equal(half.faceTop, raw.faceTop / 2);
  assert.equal(half.faceWidth, raw.faceWidth / 2);
  assert.deepEqual(hover.scaleFace(half, raw), original);
  assert.deepEqual(raw, original);
  assert.equal(hover.scaleFace(raw, raw), raw);
  assert.equal(hover.scaleFace(null, raw), null);
});

test('FR-18: density-correct cached eyes once per copy, reject incompatible proportions', () => {
  const size = {width: 576, height: 1024};
  const bitmap = {width: 1152, height: 2048};
  const eyes = [{center: {x: 520, y: 250}, radius: 8, outline: [{x: 510, y: 246}]}];
  assert.deepEqual(hover.scaleEyes(eyes, bitmap, size),
    [{center: {x: 260, y: 125}, radius: 4, outline: [{x: 255, y: 123}]}]);
  const fractional = hover.scaleEyes(eyes, bitmap, {width: 460, height: 819});
  assert.deepEqual(fractional[0].center, {x: 520 * (460 / 1152), y: 250 * (819 / 2048)});
  assert.equal(hover.scaleEyes(eyes, bitmap, {width: 460, height: 820}), null);
  assert.equal(hover.scaleEyes(eyes, bitmap, bitmap), eyes);
  assert.equal(hover.scaleEyes(eyes, bitmap, {...size, width: 600}), null);
  assert.equal(hover.scaleEyes(null, bitmap, size), null);
  assert.equal(hover.scaleEyes(undefined, bitmap, size), undefined);
  assert.equal(eyes[0].radius, 8);
});

test('T50: release requires unambiguous coverage, including holes and letterboxing', () => {
  const source = {x: 100, y: 80, width: 100, height: 60};
  const coverage = {cols: 5, rows: 3, bits: Uint8Array.of(0, 0b01000101)};
  const actor = {token: Symbol(), coverage};
  const hair = {x: 120, y: 90, rx: 10, ry: 5, part: 'hair'};
  const left = {...hair, x: 110, y: 130, part: 'left'};
  const who = {actor, zones: [hair, left], source};
  const pick = (x, y, list = [who]) =>
    hover.pickPortrait(list, {x, y}, {token: actor.token, zone: hair});
  assert.equal(pick(170, 110).zone, hair);
  assert.equal(pick(199.99, 139.99).actor, actor);
  assert.equal(pick(200, 139), null);
  assert.equal(pick(110, 130), null);
  assert.equal(pick(150, 130), null);
  assert.equal(pick(90, 130), null);
  for (const other of [coverage, null]) {
    assert.equal(pick(170, 110, [who, {...who, actor: {token: Symbol(), coverage: other}}]), null);
  }
  assert.equal(pick(170, 110, [{...who, zones: [hair, {...left, x: 170, y: 110}]}]), null);
  actor.coverage = null;
  assert.equal(pick(170, 110), null);
});

test('T51: only a unique nearby zone over visible pixels extends the press', () => {
  const source = {x: 0, y: 0, width: 100, height: 100};
  const filled = {cols: 1, rows: 1, bits: Uint8Array.of(1)};
  const left = {part: 'left', x: 25, y: 30, rx: 8, ry: 6};
  const actor = {token: Symbol(), face: true, coverage: filled};
  const other = {token: Symbol(), face: true, coverage: filled};
  const pick = (x, y, zones = [left], extra = []) =>
    hover.pickTouch([{actor, zones, source}, ...extra], {x, y});
  assert.equal(pick(36, 30).match.zone, left);
  assert.equal(pick(36, 30).match.near, true);
  assert.equal(pick(36.01, 30).match, undefined);
  assert.equal(pick(35, 38).match, undefined);
  const right = {...left, part: 'right', x: 45};
  assert.equal(pick(35, 30, [left, right]).match, undefined);
  const close = {...right, x: 43};
  for (const zones of [[left, close], [close, left]]) {
    assert.equal(pick(33, 30, zones).match.zone, left);
    assert.equal(pick(35, 30, zones).match.zone, close);
  }
  const front = {actor: other, source, zones: []};
  assert.equal(pick(35, 30, [left], [front]).match, undefined);
  other.coverage = null;
  assert.equal(pick(35, 30, [left], [front]).match, undefined);
  other.coverage = {...filled, bits: Uint8Array.of(0)};
  assert.equal(pick(35, 30, [left], [front]).match.zone, left);
  actor.coverage = other.coverage;
  assert.equal(pick(35, 30).match, undefined);
  actor.coverage = undefined;
  assert.equal(pick(35, 30).waiting, actor);
  assert.equal(pick(35, 30).match, undefined);
  assert.equal(pick(25, 30).match.zone, left);
  actor.coverage = filled;
  const hair = {...left, part: 'hair', faceTop: 38};
  assert.equal(pick(25, 37, [hair]).match.zone, hair);
  assert.equal(pick(25, 38, [hair]).match, undefined);
});

test('T28: only verified empty pixels can end a drag on the background', () => {
  const source = {x: 0, y: 0, width: 100, height: 100};
  const zone = {x: 40, y: 40, rx: 7, ry: 5, part: 'right'};
  const actor = {token: Symbol(), coverage: {cols: 1, rows: 1, bits: Uint8Array.of(0)}};
  const point = {x: 80, y: 40};
  const pressed = {token: actor.token, zone};
  const pick = (extra, start = pressed) =>
    hover.pickTouch([{actor, zones: [zone], source}, ...extra], point, start);
  assert.ok(pick([]).background);
  assert.ok(!pick([], null).background);
  assert.ok(pick([], {...pressed, zone: {...zone, part: 'hair'}}).background);
  for (const coverage of [undefined, null, {...actor.coverage, bits: Uint8Array.of(1)}]) {
    assert.ok(!pick([{actor: {token: Symbol(), coverage}, zones: [], source}]).background);
  }
  const overlap = {actor, source, zones: [{...zone, ...point}, {...zone, ...point}]};
  assert.ok(!pick([overlap]).background);
});
