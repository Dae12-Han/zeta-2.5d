import test from 'node:test';
import assert from 'node:assert/strict';
import {GestureDemo} from './gestures.mjs';

function contact(mode='cheek'){
 const actions=[],logs=[],released=[];
 const gesture=Object.assign(Object.create(GestureDemo.prototype),{
  mode,ready:true,pointer:7,source:'test-character',
  canvas:{getBoundingClientRect:()=>({x:100,y:50,width:1000,height:1000})},
  drag:{start:{x:.5,y:.5},point:{x:.5,y:.5},started:performance.now(),target:{x:0,y:0,lift:0,charge:0}},
  springs:Object.fromEntries(['pullX','pullY','lift','turn','roll','shiftX'].map(key=>[key,{target:0}])),
  contact:{style:{},hidden:false},palm:{style:{},hidden:true},status:{textContent:''},draft:{value:''},
  onAction:action=>actions.push(action),log:entry=>logs.push(entry),wake:()=>{}
 });
 const element={hasPointerCapture:id=>!released.includes(id),releasePointerCapture:id=>released.push(id)};
 return {gesture,element,actions,logs,released};
}
test('release coordinates commit a fast cheek drag even when no move event arrives',()=>{
 const f=contact();
 f.gesture.endPointer({pointerId:7,clientX:780,clientY:550},f.element);
 assert.equal(f.actions.length,1);assert.equal(f.actions[0].mode,'cheek');
 assert.equal(f.logs.at(-1).committed,true);assert.equal(f.logs.at(-1).target.x,.028);
 assert.equal(f.gesture.springs.pullX.target,0);assert.equal(f.gesture.springs.pullY.target,0);
 assert.equal(f.gesture.pointer,null);assert.equal(f.gesture.drag,null);assert.equal(f.gesture.contact.hidden,true);
 assert.deepEqual(f.released,[7]);
 f.gesture.endPointer({pointerId:7,clientX:780,clientY:550},f.element);
 assert.equal(f.actions.length,1);
});
test('a stationary release and tiny jitter still do not prepare a cheek action',()=>{
 for(const clientX of [600,602]){
  const f=contact();f.gesture.endPointer({pointerId:7,clientX,clientY:550},f.element);
  assert.equal(f.actions.length,0);assert.equal(f.logs.at(-1).committed,false);
 }
});
test('a different pointer cannot end or prepare the active interaction',()=>{
 const f=contact();f.gesture.endPointer({pointerId:8,clientX:800,clientY:550},f.element);
 assert.equal(f.actions.length,0);assert.equal(f.gesture.pointer,7);assert.deepEqual(f.released,[]);
});
test('the last chin position respects lift direction when intermediate moves are absent',()=>{
 for(const [clientY,expected]of [[400,1],[700,0]]){
  const f=contact('chin');f.gesture.endPointer({pointerId:7,clientX:600,clientY},f.element);
  assert.equal(f.actions.length,expected);assert.equal(f.gesture.springs.lift.target,0);
 }
});

function wiredContact(t){
 const oldWindow=globalThis.window,oldDocument=globalThis.document;
 class Element extends EventTarget{
  constructor(){super();this.dataset={};this.style={setProperty(){}};this.classList={remove(){}};this.children=[];this.hidden=false;this.value='';this.captured=null;}
  replaceChildren(...children){this.children=children;}
  append(...children){this.children.push(...children);}
  setAttribute(){}
  setPointerCapture(id){this.captured=id;}
  hasPointerCapture(id){return this.captured===id;}
  releasePointerCapture(){this.captured=null;}
  getBoundingClientRect(){return {x:100,y:50,width:1000,height:1000};}
 }
 class Spring{constructor(){this.clear();}clear(){this.target=this.value=this.velocity=0;}}
 const document=Object.assign(new EventTarget(),{createElement:()=>new Element()});
 globalThis.document=document;globalThis.window=Object.assign(new EventTarget(),{ZetaReaction:{Spring},matchMedia:()=>({matches:false})});
 t.after(()=>{globalThis.window=oldWindow;globalThis.document=oldDocument;});
 const elements=new Map(),hotspots=[new Element(),new Element()],directCheeks=[new Element(),new Element()];
 const root={dataset:{},querySelector(selector){if(!elements.has(selector))elements.set(selector,new Element());return elements.get(selector);},querySelectorAll(selector){return selector==='[data-hotspot]'?hotspots:selector==='[data-direct-cheek]'?directCheeks:elements.get('.gr-modes')?.children||[];}};
 class InputHarness extends GestureDemo{wake(){}}
 const actions=[],previews=[],logs=[];
 const gesture=new InputHarness(root,entry=>logs.push(entry),{onAction:action=>actions.push(action),onDirectCheek:action=>previews.push(action)});
 gesture.geometry={cheeks:[{x:.4,y:.5},{x:.6,y:.5}],gap:.2};gesture.ready=true;gesture.setMode('cheek');
 const emit=(type,{x=500,y=550,buttons=type==='pointerdown'?1:0,id=7,element=gesture.canvas}={})=>{
  if(type==='lostpointercapture')element.captured=null;
  const event=new Event(type);Object.assign(event,{pointerId:id,isPrimary:true,button:type==='lostpointercapture'?-1:0,buttons,clientX:x,clientY:y});
  element.dispatchEvent(event);
 };
 return {gesture,actions,previews,logs,emit,directCheeks};
}

test('scene gaze keeps its iris target through touch cancellation and clears on exit',t=>{
 const {gesture,actions}=wiredContact(t);
 gesture.setSceneGaze(1);
 gesture.leaveGaze();
 gesture.cancel();
 assert.equal(gesture.springs.gazeX.target,1);
 assert.equal(gesture.springs.gazeY.target,.7);
 gesture.setSceneGaze(0);
 assert.equal(gesture.springs.gazeX.target,0);
 assert.equal(gesture.springs.gazeY.target,0);
 gesture.setSceneGaze(-1);
 assert.equal(gesture.springs.gazeX.target,-1);
 gesture.setSceneGaze(null);
 assert.equal(gesture.springs.gazeX.target,0);
 assert.equal(gesture.springs.gazeY.target,0);
 assert.deepEqual(actions,[]);
});
test('wired capture loss before pointerup completes the released drag exactly once',t=>{
 const f=wiredContact(t);f.emit('pointerdown');f.emit('lostpointercapture',{x:950});f.emit('pointerup',{x:950});
 assert.equal(f.actions.length,1);assert.equal(f.logs.at(-1).cancelled,false);assert.equal(f.logs.at(-1).committed,true);
 assert.equal(f.gesture.pointer,null);assert.equal(f.gesture.drag,null);assert.equal(f.gesture.springs.pullX.target,0);assert.equal(f.gesture.springs.pullY.target,0);
});
test('normal pointerup followed by capture loss still commits only once',t=>{
 const f=wiredContact(t);f.emit('pointerdown');f.emit('pointerup',{x:950});f.emit('lostpointercapture',{x:950});
 assert.equal(f.actions.length,1);assert.equal(f.logs.filter(e=>e.kind==='gesture-release').length,1);
});
test('release outside the control before capture activates still completes exactly once',t=>{
 const f=wiredContact(t);
 f.gesture.setDirectCheek(true);
 f.emit('pointerdown',{element:f.directCheeks[0]});
 f.emit('pointerup',{x:950,element:globalThis.document});
 assert.equal(f.previews.length,1);
 assert.equal(f.gesture.pointer,null);
 assert.equal(f.gesture.drag,null);
 f.emit('pointerup',{x:950,element:f.directCheeks[0]});
 assert.equal(f.previews.length,1);
});
test('a different pointer releasing outside cannot end the active gesture',t=>{
 const f=wiredContact(t);
 f.emit('pointerdown');
 f.emit('pointerup',{x:950,id:8,element:globalThis.document});
 assert.equal(f.gesture.pointer,7);
 assert.equal(f.actions.length,0);
 f.emit('pointercancel',{element:globalThis.document});
 assert.equal(f.gesture.pointer,null);
 assert.equal(f.actions.length,0);
});
test('released capture without movement does not invent a drag action',t=>{
 const f=wiredContact(t);f.emit('pointerdown');f.emit('lostpointercapture');f.emit('pointerup');
 assert.equal(f.actions.length,0);assert.equal(f.gesture.pointer,null);assert.equal(f.gesture.drag,null);
});
test('another pointer losing capture cannot cancel the active drag',t=>{
 const f=wiredContact(t);f.emit('pointerdown');f.emit('lostpointercapture',{x:950,id:8});
 assert.equal(f.gesture.pointer,7);assert.ok(f.gesture.drag);assert.equal(f.actions.length,0);
 f.emit('pointerup',{x:950});assert.equal(f.actions.length,1);
});
test('capture stolen while still held and pointercancel do not prepare an action',t=>{
 const f=wiredContact(t);
 for(const cancelled of ['held','pointercancel']){
  f.emit('pointerdown');
  if(cancelled==='pointercancel')f.emit('pointercancel',{x:950});
  f.emit('lostpointercapture',{x:950,buttons:cancelled==='held'?1:0});f.emit('pointerup',{x:950});
 }
 assert.equal(f.actions.length,0);assert.ok(f.logs.filter(e=>e.kind==='gesture-release').every(e=>e.cancelled));
 assert.equal(f.gesture.pointer,null);assert.equal(f.gesture.drag,null);
});
test('ten alternating capture-release orders allow consecutive drags without stuck state',t=>{
 const f=wiredContact(t);
 for(let i=0;i<10;i++){
  const x=i%2?500:700,end=i%2?150:1050;
  f.emit('pointerdown',{x});
  for(const type of i%2?['pointerup','lostpointercapture']:['lostpointercapture','pointerup'])f.emit(type,{x:end});
  assert.equal(f.actions.length,i+1);assert.equal(f.gesture.pointer,null);assert.equal(f.gesture.drag,null);
  assert.equal(f.gesture.springs.pullX.target,0);assert.equal(f.gesture.springs.pullY.target,0);
 }
});


test('re-grabbing the same cheek preserves its returning pose and keeps the gesture local',t=>{
 const f=wiredContact(t),element=f.directCheeks[0];
 f.gesture.setDirectCheek(true);
 f.emit('pointerdown',{element});
 f.emit('pointermove',{element,x:445,buttons:1});
 const pull=f.gesture.springs.pullX;
 pull.value=-.012;
 f.emit('pointerup',{element,x:445});
 assert.equal(f.previews.length,1);
 assert.deepEqual(f.actions,[]);
 assert.equal(f.gesture.draft.value,'');
 pull.value=-.008;
 f.emit('pointerdown',{element});
 assert.equal(pull.value,-.008);
 assert.equal(pull.target,-.008);
 f.emit('pointercancel',{element});
 assert.equal(pull.target,0);
 assert.equal(f.previews.length,1);
});
