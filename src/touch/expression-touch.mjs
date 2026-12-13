import {touchPoint} from '../character/expression-pack.mjs';
import {gestureCatalog,gestureAvailable} from './gesture-catalog.mjs';
const pet=gestureCatalog.pet;

// Presentation adapter. The original domain engine and renderer are injected.
export class ExpressionTouch{
 constructor({stage,root,Reaction,Renderer,hitHair,onAction,onActivate}){
  Object.assign(this,{stage,root,Renderer,hitHair,onAction,onActivate,ready:false,active:false,pointer:null,raf:0,preview:null});
  this.reaction=new Reaction();this.pose=new Reaction();this.poseUntil=0;this.poseMeta=null;this.canvas=document.createElement('canvas');
  this.canvas.className='expression-canvas';this.canvas.dataset.expressionCanvas='';this.canvas.width=this.canvas.height=1536;
  this.canvas.hidden=true;this.canvas.setAttribute('role','img');this.canvas.setAttribute('aria-label','머리를 누른 채 좌우로 천천히 쓰다듬어 보세요.');
  this.hand=document.createElement('span');this.hand.className='expression-contact';this.hand.hidden=true;
  this.guide=document.createElement('span');this.guide.className='expression-guide';this.guide.textContent='머리를 천천히 쓰다듬어 보세요';
  stage.append(this.canvas,this.hand,this.guide);this.status=root.querySelector('[data-gesture-status]');
  const menu=root.querySelector('.gr-modes');this.button=document.createElement('button');this.button.type='button';
  this.button.textContent=pet.label;this.button.dataset.expressionMode='pet';this.button.hidden=true;menu.prepend(this.button);
  this.replayButton=document.createElement('button');this.replayButton.type='button';this.replayButton.textContent='쓰다듬기 재생';this.replayButton.className='expression-replay';this.replayButton.hidden=true;menu.append(this.replayButton);
  this.button.addEventListener('click',()=>this.activate());this.replayButton.addEventListener('click',()=>this.replay());
  menu.addEventListener('click',event=>{if(event.target.closest('[data-gesture-mode]'))this.deactivate();});
  this.canvas.addEventListener('pointerdown',event=>{
   if(!this.ready||!this.active||!this.expressions||!event.isPrimary||event.button!==0)return;
   const p=this.position(event);if(!hitHair(p,this.pack.hairHit))return;
   this.cancel();this.pointer=event.pointerId;this.canvas.setPointerCapture(event.pointerId);event.preventDefault();
   this.reaction.begin(touchPoint(p,this.pack),performance.now());this.contact(p);this.wake();
  });
  this.canvas.addEventListener('pointermove',event=>{
   if(this.pointer!==event.pointerId)return;const p=this.position(event),h=this.pack.hairHit;
   if(!hitHair(p,{...h,rx:h.rx*1.12,ry:h.ry*1.15})){this.finish(false);return;}
   this.reaction.move(touchPoint(p,this.pack),performance.now());this.contact(p);this.wake();
  });
  this.canvas.addEventListener('pointerup',event=>{if(this.pointer===event.pointerId)this.finish(false);});
  for(const type of ['pointercancel','lostpointercapture'])this.canvas.addEventListener(type,event=>{if(this.pointer===event.pointerId)this.finish(true);});
  window.addEventListener('blur',()=>this.cancel('blur'));document.addEventListener('visibilitychange',()=>{if(document.hidden)this.cancel('hidden');});
 }
 position(event){const r=this.canvas.getBoundingClientRect();return {x:(event.clientX-r.x)/r.width,y:(event.clientY-r.y)/r.height};}
 setSource(base,joy,pack,{expressions=true}={}){
  this.cancel();this.pack=pack;
  if(this.renderer){Object.assign(this.renderer,{base,joy,pack});this.renderer.rebuild();}
  else this.renderer=new this.Renderer(this.canvas,base,joy,pack);
  const canPet=gestureAvailable('pet',{expressions});
  this.ready=true;this.expressions=expressions;this.button.hidden=!canPet;this.replayButton.hidden=!canPet;
  this.guide.hidden=!canPet;this.canvas.setAttribute('aria-label',expressions?'준비된 캐릭터의 표정과 터치 반응':'캐릭터의 지문 동작');
  for(const key of ['lastNarration','narrationPeakEyes','narrationPeakSmile','narrationPeakBow'])delete this.canvas.dataset[key];
  this.canvas.dataset.hair=JSON.stringify(pack.hairHit);
  Object.assign(this.guide.style,{left:pack.hairHit.x*100+'%',top:pack.hairHit.y*100+'%',width:pack.hairHit.rx*200+'%',height:pack.hairHit.ry*200+'%'});
  if(canPet)this.activate();else this.deactivate();
 }
 clear(){this.deactivate();this.ready=false;this.button.hidden=true;this.replayButton.hidden=true;}
 activate(){
  if(!this.ready)return;this.onActivate?.();this.cancel();this.active=true;this.canvas.hidden=false;this.root.dataset.expression='true';
  this.button.setAttribute('aria-pressed','true');this.root.querySelectorAll('[data-gesture-mode]').forEach(b=>b.setAttribute('aria-pressed','false'));
  this.status.textContent=pet.hint;this.wake();
 }
 deactivate(){this.cancel();this.active=false;this.canvas.hidden=true;this.root.dataset.expression='false';this.button.setAttribute('aria-pressed','false');}
 contact(p){this.hand.hidden=false;this.hand.style.left=p.x*100+'%';this.hand.style.top=p.y*100+'%';}
 finish(cancelled){
  const pointer=this.pointer;this.pointer=null;this.hand.hidden=true;
  const earned=this.reaction.end(performance.now(),cancelled);
  if(pointer!==null&&this.canvas.hasPointerCapture(pointer))this.canvas.releasePointerCapture(pointer);
  if(earned)this.onAction({mode:'pet',action:pet.action});
  this.wake();
 }
 cancel(reason='reset'){
  this.canvas.dataset.cancelReason=reason;
  const pointer=this.pointer;this.pointer=null;this.preview=null;this.reaction.reset();this.clearNarration(false);this.hand.hidden=true;
  if(pointer!==null&&this.canvas.hasPointerCapture(pointer))this.canvas.releasePointerCapture(pointer);
  if(this.raf)cancelAnimationFrame(this.raf);this.raf=0;
  if(this.renderer&&this.pack)this.renderer.draw(this.reaction);
 }
 clearNarration(draw=true){
  this.pose.reset();this.poseUntil=0;this.poseMeta=null;this.canvas.dataset.narration='';
  if(draw&&this.renderer&&this.pack)this.renderer.draw(this.reaction);
 }
 playNarration(cue){
  if(!this.ready||this.pointer!==null||this.preview||this.reaction.active)return false;
  if(cue.kind!=='bow'&&!this.expressions)return false;
  if(!['smile','eyes-closed','bow'].includes(cue.kind))return false;
  if(!this.poseMeta||this.poseMeta.sourceId!==cue.sourceId)this.activate();
  this.poseMeta=cue;this.poseUntil=performance.now()+3200;
  if(cue.kind==='smile')this.pose.smile.target=.9;
  if(cue.kind==='eyes-closed')this.pose.eyes.target=1;
  if(cue.kind==='bow')this.pose.press.target=.016;
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){for(const spring of this.pose.springs)spring.value=spring.target;}
  Object.assign(this.canvas.dataset,{narration:cue.kind,lastNarration:cue.kind,narrationSource:cue.sourceId,narrationEvidence:cue.evidence});
  this.wake();return true;
 }
 replay(){
  if(!this.active||!this.ready)return;this.cancel();this.canvas.dataset.peakEyes=this.canvas.dataset.peakSmile='0';this.canvas.dataset.lastRun='preview';const h=this.pack.hairHit,p={x:h.x-h.rx*.65,y:h.y},now=performance.now();
  this.reaction.begin(touchPoint(p,this.pack),now);this.preview={start:now};this.contact(p);this.wake();
 }
 wake(){if(!this.raf&&!this.inFrame&&this.active&&this.ready){this.last=performance.now();this.raf=requestAnimationFrame(now=>this.frame(now));}}
 frame(now){
  this.raf=0;if(!this.ready||!this.active)return;this.inFrame=true;
  if(this.preview){
   const t=(now-this.preview.start)/6500,h=this.pack.hairHit;
   if(t>=1){this.preview=null;this.finish(false);}
   else{const p={x:h.x-h.rx*.65*Math.cos(t*Math.PI*6),y:h.y};this.reaction.move(touchPoint(p,this.pack),now);this.contact(p);}
  }
  const dt=Math.max(.001,Math.min(.04,(now-this.last)/1000));this.last=now;
  this.reaction.step(dt,now);
  if(this.poseUntil&&now>=this.poseUntil){this.poseUntil=0;for(const spring of this.pose.springs)spring.target=0;}
  this.pose.step(dt,now);
  const shown={eyes:{value:Math.max(this.reaction.eyes.value,this.pose.eyes.value)},smile:{value:Math.max(this.reaction.smile.value,this.pose.smile.value)},press:{value:this.reaction.press.value+this.pose.press.value},tilt:this.reaction.tilt,hair:this.reaction.hair};
  this.renderer.draw(shown);
  this.canvas.dataset.peakEyes=String(Math.max(Number(this.canvas.dataset.peakEyes||0),this.reaction.eyes.value));this.canvas.dataset.peakSmile=String(Math.max(Number(this.canvas.dataset.peakSmile||0),this.reaction.smile.value));
  Object.assign(this.canvas.dataset,{phase:this.reaction.state,eyes:shown.eyes.value.toFixed(3),smile:shown.smile.value.toFixed(3),bow:this.pose.press.value.toFixed(4)});
  if(this.poseMeta){
   for(const [key,value]of [['narrationPeakEyes',this.pose.eyes.value],['narrationPeakSmile',this.pose.smile.value],['narrationPeakBow',this.pose.press.value]])this.canvas.dataset[key]=String(Math.max(Number(this.canvas.dataset[key]||0),value));
   this.status.textContent={smile:'지문에 쓰인 미소를 표현해요.','eyes-closed':'지문에 따라 눈을 감아요.',bow:'지문에 따라 고개를 살짝 내려요.'}[this.poseMeta.kind];
  }
  if(this.poseMeta&&!this.poseUntil&&!this.pose.active){this.poseMeta=null;this.canvas.dataset.narration='';}
  if(!this.poseMeta)this.status.textContent=this.reaction.state==='smiling'?'쓰다듬는 손길에 눈을 감고 미소 지어요.':this.reaction.state==='eyes-closed'?'손길을 따라 눈을 감아요.':this.reaction.state==='holding'?'손을 떼어도 잠깐 표정이 남아요.':'머리를 누른 채 좌우로 천천히 쓸어 주세요.';
  this.inFrame=false;if(this.reaction.active||this.preview||this.poseUntil||this.pose.active)this.raf=requestAnimationFrame(time=>this.frame(time));
 }
}
