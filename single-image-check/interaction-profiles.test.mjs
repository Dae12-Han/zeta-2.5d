import test from 'node:test';
import assert from 'node:assert/strict';
import {TickleTracker,flickCharge,modes} from './interaction-profiles.mjs';
import {hitGesture,deformPoint} from './gesture-math.mjs';
import engine from '../engine.js';
const g={gap:.28,cheeks:[{x:.3,y:.62},{x:.7,y:.62}],chin:{x:.5,y:.86},tickle:{x:.5,y:.89},forehead:{x:.5,y:.27},nose:{x:.5,y:.52},face:{x:.2,y:.2,width:.6,height:.66}};
test('stationary presses, jitter and a one-way stroke never qualify as tickling',()=>{
 const tracker=new TickleTracker({x:.5,y:.9},0);for(let i=1;i<20;i++)tracker.move({x:.5+(i%2)*.001,y:.9},i*30);assert.equal(tracker.level(600),0);assert.equal(tracker.earned,false);
 tracker.move({x:.56,y:.9},650);assert.equal(tracker.earned,false);assert.equal(tracker.level(660),0);
});
test('tickling needs real reversals and decays when the user stops moving',()=>{
 const t=new TickleTracker({x:.5,y:.9},0);for(const [x,time] of [[.55,90],[.45,210],[.55,330],[.45,450]])t.move({x,y:.9},time);
 assert.equal(t.earned,true);assert.ok(t.level(450)>.5);assert.equal(t.level(1000),0);
 t.move({x:.55,y:.9},1200);assert.equal(t.earned,false);
});
test('a burst of synthetic fast reversals below the time threshold does not earn a reaction',()=>{
 const t=new TickleTracker({x:.5,y:.9},0);t.move({x:.55,y:.9},10);t.move({x:.45,y:.9},20);t.move({x:.55,y:.9},30);assert.equal(t.earned,false);assert.equal(t.level(40),0);
});
test('forehead flick charge has a small upper bound and wrong-direction motion is ignored',()=>{
 assert.equal(flickCharge({x:.5,y:.2},{x:.5,y:2}),.65);assert.equal(flickCharge({x:.5,y:.2},{x:.5,y:0}),0);assert.ok(flickCharge({x:.5,y:.2},{x:.5,y:.25})>.4);
});
test('new gestures hit their own face areas and kiss requires a cheek destination',()=>{
 for(const [mode,point] of [['tickle',g.tickle],['flick',g.forehead],['boop',g.nose],['kiss',g.cheeks[0]]])assert.equal(hitGesture(mode,point,g).kind,mode);
 assert.equal(hitGesture('kiss',{x:.1,y:1.2},g),null);assert.equal(hitGesture('tickle',g.forehead,g),null);assert.equal(hitGesture('boop',g.chin,g),null);
});
test('impulse response is bounded, moves the head and settles back to zero',()=>{
 const s=new engine.Spring(220,17);s.velocity=.65*18;let peak=0;for(let i=0;i<480;i++){s.step(1/120);peak=Math.max(peak,s.value);}assert.ok(peak>.2&&peak<.5);assert.equal(s.value,0);
 const state={cheek:null,pullX:0,pullY:0,lift:0,turn:0,roll:.02,shiftX:.005,recoil:.3};
 assert.deepEqual(deformPoint(0,.5,state,g),{x:0,y:.5});assert.deepEqual(deformPoint(.5,1,state,g),{x:.5,y:1});assert.ok(deformPoint(.5,.5,state,g).y>.5);
});
test('each exposed mode has a distinct reviewable action and instruction',()=>{
 assert.ok(modes.lean);assert.equal(new Set(Object.values(modes).map(m=>m.action)).size,Object.keys(modes).length);for(const mode of Object.values(modes)){assert.ok(mode.hint.length>10);assert.ok(mode.action.startsWith('*')&&mode.action.endsWith('*'));}
});
