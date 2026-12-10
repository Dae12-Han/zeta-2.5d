import test from 'node:test';
import assert from 'node:assert/strict';
import {expressionPack,touchPoint} from './expression-pack.mjs';
import {createRequire} from 'node:module';
const engine=createRequire(import.meta.url)('../touch/engine.js');
const face={anchors:[[480,240],[560,240],[520,320]],bounds:{x:420,y:170,width:200,height:240},eyeCenters:[[480,240],[560,240]],eyeRadii:[[32,23],[32,23]],mouthRadius:[32,20]};
test('prepared faces and hair share the uncropped square texture coordinates',()=>{
 const pack=expressionPack(face,face,[1152,2048],[1152,2048]);
 assert.equal(pack.view.x,-448);assert.equal(pack.view.width,2048);
 const p={x:pack.hairHit.x,y:pack.hairHit.y};assert.ok(engine.hitHair(p,pack.hairHit));
 const converted=touchPoint(p,pack);
 assert.ok(Math.abs(converted.x-(520-pack.touchView.x)/pack.touchView.width)<1e-9);
 assert.deepEqual(pack.anchors.base,face.anchors);
});
test('same visible hair strokes earn the original expression and action thresholds',()=>{
 const pack=expressionPack(face,face,[1152,2048],[1152,2048]),r=new engine.TouchReaction(),h=pack.hairHit;
 r.begin(touchPoint({x:h.x-h.rx*.65,y:h.y},pack),0);
 for(let now=50;now<=1400;now+=50){r.move(touchPoint({x:h.x-h.rx*.65*Math.cos(now/1400*Math.PI*4),y:h.y},pack),now);r.step(.016,now);}
 assert.equal(r.eyes.target,1);assert.equal(r.smile.target,1);assert.equal(r.end(1401),true);
 r.reset();r.begin(touchPoint({x:h.x,y:h.y},pack),0);assert.equal(r.end(2000),false);
 r.begin(touchPoint({x:h.x-h.rx,y:h.y},pack),0);r.move(touchPoint({x:h.x+h.rx,y:h.y},pack),800);assert.equal(r.end(900,true),false);
});
