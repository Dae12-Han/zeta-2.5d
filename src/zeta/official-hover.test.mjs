import test from 'node:test';
import assert from 'node:assert/strict';
import hover from './official-hover.js';
import {zonesForFace} from '../character/official-zones.mjs';

const sample={bounds:{x:100,y:100,width:100,height:130},anchors:[[130,150],[170,150],[150,195]]};
const face=zonesForFace(sample,300,400);
test('two projected zones under the same pointer are ambiguous',()=>{
 const zone={x:10,y:10,rx:6,ry:7};
 assert.equal(hover.hit([{...zone,part:'left'},{...zone,x:15,part:'right'}],12,10),undefined);
});
test('only hair and cheeks match, even when the image is letterboxed',()=>{
 const zones=hover.project(face,{left:10,top:20,width:500,height:400});
 assert.equal(hover.hit(zones,260,66+20),'hair');
 assert.equal(hover.hit(zones,235,198),'left');
 assert.equal(hover.hit(zones,285,198),'right');
 for(const [x,y] of [[260,198],[240,170],[260,215],[260,142],[20,20]])assert.equal(hover.hit(zones,x,y),undefined);
});
test('resize and object-position recompute from source pixels without accumulated drift',()=>{
 const box={left:0,top:0,width:150,height:400};
 const zones=hover.project(face,box,'50% 100%');
 assert.equal(hover.hit(zones,75,233),'hair');
 assert.equal(hover.hit(zones,75,33),undefined);
 assert.equal(hover.hit(hover.project(face,box,'0px 0px'),75,33),'hair');
 assert.equal(zonesForFace({...sample,anchors:[[0,10],[0,20],[0,30]]},300,400),null);
});

test('cheek projection carries the face width and contained source bounds in CSS pixels',()=>{
 const [hair,left,right]=hover.project(face,{left:8,top:12,width:150,height:400},'50% 100%');
 assert.equal(left.faceWidth,50);
 assert.equal(right.faceWidth,50);
 assert.deepEqual(left.source,{x:8,y:212,width:150,height:200});
 assert.equal(hair.faceWidth,undefined);
});
