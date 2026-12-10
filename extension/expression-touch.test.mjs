import test from 'node:test';
import assert from 'node:assert/strict';
import engine from '../engine.js';
import {ExpressionTouch} from './expression-touch.mjs';

// Boundary harness: real reaction engine, no browser or pixel renderer.
class Element extends EventTarget{
 constructor(){super();this.dataset={};this.style={};this.captured=new Set();}
 append(){} prepend(){} setAttribute(){} querySelectorAll(){return [];}
 setPointerCapture(id){this.captured.add(id);} hasPointerCapture(id){return this.captured.has(id);}
 releasePointerCapture(id){this.captured.delete(id);}
 getBoundingClientRect(){return {x:0,y:0,width:100,height:100};}
}
function harness(t,expressions=true){
 const old=new Map(['document','window','requestAnimationFrame','cancelAnimationFrame','matchMedia'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 const doc=new Element(),menu=new Element(),status=new Element(),root=new Element();
 doc.createElement=()=>new Element();root.querySelector=s=>s==='.gr-modes'?menu:status;
 Object.assign(globalThis,{document:doc,window:new Element(),requestAnimationFrame:()=>1,cancelAnimationFrame:()=>{},matchMedia:()=>({matches:false})});
 t.after(()=>{for(const [key,descriptor]of old)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];});
 let actions=0;const frames=[];
 class Renderer{rebuild(){} draw(p){frames.push({eyes:p.eyes.value,smile:p.smile.value,bow:p.press.value});}}
 const view=new ExpressionTouch({root,stage:new Element(),Reaction:engine.TouchReaction,Renderer,hitHair:engine.hitHair,onAction:()=>actions++});
 view.setSource({}, {}, {hairHit:{x:.5,y:.2,rx:.2,ry:.1},touchView:{x:0,y:0,width:1,height:1},view:{x:0,y:0,width:1,height:1}},{expressions});
 return {view,frames,actions:()=>actions};
}
const cue=kind=>({kind,sourceId:'source',evidence:'검증 지문'});
test('automatic poses combine, settle back and never prepare or send an action',t=>{
 const {view,frames,actions}=harness(t);
 assert.equal(view.playNarration(cue('smile')),true);assert.equal(view.playNarration(cue('eyes-closed')),true);
 let now=performance.now();for(let i=0;i<120;i++)view.frame(now+=16);
 assert.equal(frames.at(-1).eyes,1);assert.equal(frames.at(-1).smile,.9);
 for(let i=0;i<500;i++)view.frame(now+=16);
 assert.deepEqual(frames.at(-1),{eyes:0,smile:0,bow:0});assert.equal(actions(),0);
});
test('manual contact cancels an automatic pose and has priority over later cues',t=>{
 const {view,actions}=harness(t);view.playNarration(cue('eyes-closed'));
 const event=new Event('pointerdown',{cancelable:true});
 Object.assign(event,{isPrimary:true,button:0,pointerId:7,clientX:50,clientY:20});view.canvas.dispatchEvent(event);
 assert.equal(view.pointer,7);assert.equal(view.poseMeta,null);assert.equal(view.pose.eyes.target,0);
 assert.equal(view.playNarration(cue('smile')),false);
 let now=performance.now();view.frame(now+=16);view.finish(true);
 assert.equal(view.playNarration(cue('smile')),false,'manual return also has priority');
 for(let i=0;i<150;i++)view.frame(now+=16);
 assert.equal(view.playNarration(cue('smile')),true);view.cancel('test');assert.equal(actions(),0);
});
test('one-photo mode rejects invented expressions but can present and cancel a small head bow',t=>{
 const {view,actions}=harness(t,false);
 assert.equal(view.playNarration(cue('eyes-closed')),false);assert.equal(view.playNarration(cue('smile')),false);
 assert.equal(view.playNarration(cue('bow')),true);assert.equal(view.pose.press.target,.016);
 view.clearNarration();assert.equal(view.pose.press.target,0);assert.equal(actions(),0);
});
