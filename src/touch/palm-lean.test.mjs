import test from 'node:test';
import assert from 'node:assert/strict';
import {PalmLean,leanTiming} from './palm-lean.mjs';
import {leanSpots,hitGesture,deformPoint} from './gesture-math.mjs';

const point={x:.28,y:.68},gap=.28;
test('a short tap cannot produce a lean or commit an action',()=>{
 const lean=new PalmLean(point,-1,gap,0);
 assert.equal(lean.sample(600).amount,0);
 assert.equal(lean.release(600),false);
 assert.equal(lean.sample(700).stage,'idle');
});
test('a stationary palm earns a gradual response, then lingers before returning',()=>{
 const lean=new PalmLean(point,-1,gap,0);
 assert.equal(lean.sample(650).amount,0);
 assert.equal(lean.sample(1200).amount,.5);
 assert.equal(lean.sample(1750).stage,'nestled');
 assert.equal(lean.release(2100),true);
 assert.equal(lean.sample(2500).amount,1);
 assert.equal(lean.sample(3250).amount,.5);
 assert.equal(lean.sample(3750).stage,'idle');
 assert.equal(lean.sample(5000).amount,0);
});
test('moving the hand before settling restarts the wait instead of rewarding a swipe',()=>{
 const lean=new PalmLean(point,-1,gap,0);
 lean.move({x:point.x+.05,y:point.y},600);
 assert.equal(lean.sample(1200).amount,0);
 assert.equal(lean.release(1200),false);
});
test('after leaning, slow movement follows a bounded range; a distant hand breaks contact',()=>{
 const lean=new PalmLean(point,1,gap,0);lean.sample(1800);
 lean.move({x:point.x+.07,y:point.y+.04},2000);
 const followed=lean.sample(2000);
 assert.equal(followed.amount,1);assert.equal(followed.followX,gap*.10);assert.equal(followed.followY,gap*.07);
 lean.move({x:1,y:1},2100);assert.equal(lean.sample(2200).stage,'outside');assert.equal(lean.release(2300),false);
});
test('cancelling a completed hold skips lingering and cannot commit',()=>{
 const lean=new PalmLean(point,-1,gap,0);lean.sample(2000);
 assert.equal(lean.release(2100,true),false);assert.equal(lean.sample(2110).amount,0);
});
test('both lower cheeks are derived from face geometry and unrelated anatomy is rejected',()=>{
 const g={gap,cheeks:[{x:.3,y:.62},{x:.7,y:.62}]};const spots=leanSpots(g);
 assert.ok(spots[0].y>g.cheeks[0].y);
 assert.equal(hitGesture('lean',spots[0],g).index,0);assert.equal(hitGesture('lean',spots[1],g).index,1);
 assert.equal(hitGesture('lean',{x:.5,y:.25},g),null);
 const scaled={gap:gap/2,cheeks:g.cheeks.map(c=>({x:c.x/2,y:c.y/2}))};
 assert.equal(leanSpots(scaled)[0].y,spots[0].y/2);
});
test('lean moves the face toward either hand while pinning the image boundary',()=>{
 const g={gap,chin:{x:.5,y:.86},face:{x:.2,y:.2,width:.6,height:.66}};
 for(const side of [-1,1]){
  const state={roll:side*.062,shiftX:side*gap*.02,shiftY:gap*.025};
  const moved=deformPoint(.5,.5,state,g);assert.ok((moved.x-.5)*side>0);
  for(const [x,y] of [[0,.5],[1,.5],[.5,0],[.5,1]])assert.deepEqual(deformPoint(x,y,state,g),{x,y});
 }
 assert.ok(leanTiming.wait>0&&leanTiming.linger>0);
});
