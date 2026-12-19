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
