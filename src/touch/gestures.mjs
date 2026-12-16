import {gestureGeometry,hitGesture,dragTarget,gazeTarget,faceGazeTarget,leanSpots,clamp} from './gesture-math.mjs';
import {GestureRenderer} from './gesture-renderer.mjs';
import {modes,TickleTracker,flickCharge} from './interaction-profiles.mjs';
import {PalmLean} from './palm-lean.mjs';
import {gestureCatalog,nativeGestureHint} from './gesture-catalog.mjs';
const PULL_REST={k:260,d:30};
const PULL_GRIP={k:1800,d:76};

export class GestureDemo{
 get modes(){return this.availableModes||modes;}
 constructor(root,log=()=>{},{onAction=null,onDirectCheek=null,signal,inputTargets=[],nativePet=false,nativeGaze=false}={}){
  this.onAction=onAction;this.onDirectCheek=onDirectCheek;
  this.nativeGaze=nativeGaze;
  this.availableModes=nativePet?{...modes,pet:{...gestureCatalog.pet,hint:nativeGestureHint('pet')}}:{...modes};
  if(nativeGaze)this.availableModes.gaze={...modes.gaze,hint:nativeGestureHint('gaze')};
  this.pet=nativePet?new window.ZetaReaction.TouchReaction():null;
  this.inputTargets=inputTargets;
  this.directCheeks=[...root.querySelectorAll('[data-direct-cheek]')];
  this.directCheekEnabled=false;
  Object.assign(this,{root,log,mode:'lean',ready:false,drag:null,preview:null,pointer:null,capture:null,raf:0,inFrame:false,effectEnd:0,lastImpulse:-1000,charge:0,energy:0,lean:null,leanStage:'idle'});
  this.canvas=root.querySelector('canvas');this.status=root.querySelector('[data-gesture-status]');this.draft=root.querySelector('textarea');this.contact=root.querySelector('[data-contact]');this.kissToken=root.querySelector('[data-kiss-token]');this.impact=root.querySelector('[data-impact]');this.hearts=root.querySelector('[data-hearts]');
  const Spring=window.ZetaReaction.Spring;
  this.palm=root.querySelector('[data-palm]');
  this.springs={pullX:new Spring(PULL_REST.k,PULL_REST.d),pullY:new Spring(PULL_REST.k,PULL_REST.d),lift:new Spring(170,22),turn:new Spring(170,22),gazeX:new Spring(180,24),gazeY:new Spring(180,24),roll:new Spring(210,23),shiftX:new Spring(190,23),recoil:new Spring(220,17),blush:new Spring(35,12)};
  this.springs.shiftY=new Spring(110,22);
  this.sceneGaze=null;
  this.reduceMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
  const buttons=root.querySelector('.gr-modes');buttons.replaceChildren();
  for(const [id,config] of Object.entries(this.modes)){const button=document.createElement('button');button.type='button';button.dataset.gestureMode=id;button.textContent=config.label;button.addEventListener('click',()=>this.setMode(id));buttons.append(button);}
  root.querySelector('[data-gesture-replay]').addEventListener('click',()=>this.replay());root.querySelector('[data-gesture-action]').addEventListener('click',()=>{if(this.ready)this.prepareAction();});
  const wire=(element,{transfer=false,cheekIndex,hitPoint}={})=>{
   element.addEventListener('pointerdown',event=>{
    if(!this.ready||!event.isPrimary||event.button!==0||this.pointer!==null)return;
    if(cheekIndex===undefined&&this.directCheekEnabled)return;
    const bounds=this.canvas.getBoundingClientRect(),point=this.position(event,bounds);
    const started=cheekIndex===undefined
     ?this.begin(point,transfer,hitPoint?this.hitAt(hitPoint()):this.hitAt(point))
     :this.beginDirectCheek(point,this.nearestCheek(point),bounds);
    if(!started)return;
    this.drag.inputCenter=hitPoint?.();
    event.preventDefault();
    this.pointer=event.pointerId;
    this.capture=element;
    element.setPointerCapture(event.pointerId);
   });
   element.addEventListener('pointermove',event=>{
    if(!this.ready)return;
    if(this.pointer===event.pointerId)this.move(this.position(event,this.drag?.bounds));
    else if((element===this.canvas||inputTargets.some(target=>target.element===element))&&this.mode==='gaze'&&this.pointer===null)this.follow(this.position(event));
   });
   element.addEventListener('pointerup',e=>this.endPointer(e,element));
   element.addEventListener('pointercancel',e=>{if(this.pointer===e.pointerId)this.finish(true);});
   element.addEventListener('lostpointercapture',e=>this.losePointer(e,element));
  };
  wire(this.canvas);wire(this.kissToken,{transfer:true});
  for(const target of inputTargets){
   wire(target.element,{hitPoint:target.point});
   target.element.addEventListener('click',event=>{
    if(event.detail===0&&this.pointer===null)this.replay();
   },{signal});
   target.element.addEventListener('pointerleave',()=>{
    if(!this.nativeGaze&&this.pointer===null&&this.mode==='gaze')this.leaveGaze();
   },{signal});
  }
  this.directCheeks.forEach((button,cheekIndex)=>{
   wire(button,{cheekIndex});
   button.addEventListener('click',event=>{
    if(event.detail===0&&this.pointer===null)this.previewDirectCheek(cheekIndex);
   });
  });
  this.canvas.addEventListener('pointerleave',()=>{if(!this.drag&&this.mode==='gaze')this.leaveGaze();});
  // A very fast native drag can release outside the control before pending
  // pointer capture takes effect. Finish the same pointer at its final position.
  document.addEventListener('pointerup',event=>{
   if(this.capture&&this.pointer===event.pointerId){
    event.preventDefault();
    event.stopPropagation();
    this.endPointer(event,this.capture);
   }
  },{capture:true,signal});
  document.addEventListener('pointercancel',event=>{
   if(this.pointer===event.pointerId)this.finish(true);
  },{capture:true,signal});
  window.addEventListener('blur',()=>this.cancel(),{signal});document.addEventListener('visibilitychange',()=>{if(document.hidden)this.cancel();},{signal});this.setMode(this.mode);
 }
 position(e,r=this.canvas.getBoundingClientRect()){return {x:clamp((e.clientX-r.x)/r.width,-1,2),y:clamp((e.clientY-r.y)/r.height,-1,2)};}
 endPointer(event,element){
  if(this.pointer!==event.pointerId)return;
  // A fast drag may reach pointerup before any intermediate pointermove is delivered.
  this.move(this.position(event,this.drag?.bounds));this.finish(false);
  if(element.hasPointerCapture(event.pointerId))element.releasePointerCapture(event.pointerId);
 }
 losePointer(event,element){
  if(this.pointer!==event.pointerId)return;
  // Chrome can release capture just before pointerup. A released pointer still
  // completes its gesture; capture stolen while held remains a cancellation.
  if(event.buttons===0)this.endPointer(event,element);
  else this.finish(true);
 }
 setDisabled(disabled){this.root.querySelectorAll('[data-gesture-replay],[data-gesture-action],[data-kiss-token]').forEach(b=>b.disabled=disabled);}
 setDirectCheek(enabled){
  if(this.directCheekEnabled===enabled)return;
  this.directCheekEnabled=enabled;
  if(!enabled&&this.root.dataset.directCheekActive==='true')this.cancel();
  this.markers();
 }
 setLoading(){this.setDirectCheek(false);this.cancel();this.ready=false;this.root.dataset.ready='loading';this.setDisabled(true);this.status.textContent='얼굴의 조작 위치를 찾고 있어요.';}
 setSource(source,face,box,id){
  this.cancel();try{this.geometry=gestureGeometry(face,box);if(!this.renderer)this.renderer=new GestureRenderer(this.canvas);this.renderer.setSource(source,this.geometry);this.source=id;this.ready=true;this.root.dataset.ready='true';this.setDisabled(false);this.setMode(this.mode);this.log({kind:'gesture-source',source:id,singleSource:true,geometry:this.geometry});}
  catch(error){this.ready=false;this.root.dataset.ready='error';this.setDisabled(true);this.status.textContent=error.message;this.log({kind:'gesture-error',error:String(error)});}
 }
 setMode(mode){this.cancel();this.mode=mode;this.root.dataset.mode=mode;this.root.querySelectorAll('[data-gesture-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.gestureMode===mode)));this.kissToken.hidden=mode!=='kiss';this.contact.textContent=mode==='kiss'?'💋':'';this.canvas.setAttribute('aria-label',this.modes[mode].hint);this.status.textContent=this.modes[mode].hint;this.markers();this.wake();}
 markers(){
  if(!this.geometry)return;const g=this.geometry,map={lean:leanSpots(g),tickle:[g.tickle],flick:[g.forehead],boop:[g.nose],cheek:g.cheeks,kiss:g.cheeks,chin:[g.chin],gaze:[],pet:this.pet?[this.petPoint()]:[]};const labels={tickle:'턱 아래 조작 위치',flick:'이마 조작 위치',boop:'코끝 조작 위치',chin:'턱 조작 위치'};
  this.directCheeks.forEach((button,index)=>{
   const point=g.cheeks[index];
   button.hidden=!this.directCheekEnabled||!this.ready;
   button.style.left=point.x*100+'%';
   button.style.top=point.y*100+'%';
  });
  this.root.querySelectorAll('[data-hotspot]').forEach((el,i)=>{const p=map[this.mode][i];el.hidden=!p;if(p){el.style.left=`${clamp(p.x,.04,.96)*100}%`;el.style.top=`${clamp(p.y,.04,.96)*100}%`;el.setAttribute('aria-label',labels[this.mode]||(i===0?'왼쪽 볼 조작 위치':'오른쪽 볼 조작 위치'));}});
 }
 nearestCheek(point){
  const [left,right]=this.geometry.cheeks;
  const distance=cheek=>Math.hypot(cheek.x-point.x,cheek.y-point.y);
  return distance(left)<=distance(right)?0:1;
 }
 beginDirectCheek(point,index,bounds){
  if(!this.directCheekEnabled||!this.ready)return false;
  if(this.mode!=='cheek')this.setMode('cheek');
  const center=this.geometry.cheeks[index];
  const regrip=!this.drag&&this.root.dataset.directCheekActive==='true'&&this.cheek===center;
  this.begin(point,false,{kind:'cheek',index,center},regrip);
  this.drag.directCheek=true;
  this.drag.bounds=bounds;
  this.root.dataset.directCheekActive='true';
  this.setPullPhysics(PULL_GRIP);
  // Catch the same cheek where it is instead of snapping back on a quick re-grab.
  const {pullX,pullY}=this.springs;
  this.drag.pullOrigin={x:pullX.value,y:pullY.value};
  pullX.target=pullX.value;pullY.target=pullY.value;
  return true;
 }
 previewDirectCheek(index){
  const point=this.geometry?.cheeks[index];
  if(!point||!this.beginDirectCheek({...point},index))return;
  this.preview={start:performance.now(),point:{...point},directCheek:true};
  this.wake();
 }
 setPullPhysics(physics){
  for(const spring of [this.springs.pullX,this.springs.pullY]){
   Object.assign(spring,physics);
   spring.velocity=0;
  }
 }
 petPoint(){return {x:this.geometry.forehead.x,y:Math.max(.02,this.geometry.face.y-this.geometry.gap*.3)};}
 hitAt(point){
  if(this.mode==='pet')return {kind:'pet',center:this.petPoint()};
  const hit=hitGesture(this.mode,point,this.geometry);
  if(hit||!this.drag?.inputCenter)return hit;
  // A full-body face can be only a few pixels wide. Keep the visible native
  // touch target usable while dragging, without enlarging the rendered face.
  const bounds=this.canvas.getBoundingClientRect(),center=this.drag.inputCenter;
  if(Math.hypot((point.x-center.x)*bounds.width,(point.y-center.y)*bounds.height)<=16){
   return hitGesture(this.mode,center,this.geometry);
  }
  return null;
 }
 begin(p,transfer=false,hit=this.hitAt(p),retainPose=false){
  if(!hit&&!(this.mode==='kiss'&&transfer)){this.status.textContent=this.modes[this.mode].hint;return false;}
  if(!retainPose)this.cancel();
  const now=performance.now();this.drag={start:p,point:p,hit,transfer,started:now,target:{x:0,y:0,lift:0,charge:0},peakEnergy:0};this.cheek=hit?.center||null;
  if(this.mode==='pet')this.pet.begin(p,now);
  if(this.mode==='tickle')this.drag.tracker=new TickleTracker(p,now);
  if(this.mode==='lean'){this.lean=new PalmLean(p,hit.index===0?-1:1,this.geometry.gap,now);this.palm.style.setProperty('--palm-side',hit.index===0?1:-1);}
  this.showContact(p);if(this.mode==='gaze')this.follow(p);this.wake();return true;
 }
 move(p){
  if(!this.drag)return;
  this.drag.point=p;
  if(!this.drag.directCheek)this.showContact(p);
  const now=performance.now();
  if(this.mode==='gaze'){this.drag.travel=Math.max(this.drag.travel||0,Math.hypot(p.x-this.drag.start.x,p.y-this.drag.start.y));this.follow(p);return;}
  if(this.mode==='pet'){this.pet.move(p,now);this.wake();return;}
  if(this.mode==='lean'){this.lean.move(p,now);this.wake();return;}
  if(this.mode==='tickle'){if(this.hitAt(p)){this.drag.tracker.move(p,now);this.status.textContent='짧게 좌우로 간질여 보세요. 가만히 누르면 반응하지 않아요.';}this.wake();return;}
  if(this.mode==='flick'){this.charge=this.drag.target.charge=flickCharge(this.drag.start,p);this.status.textContent=this.charge>.08?'살짝 당겼어요. 손을 놓으면 가볍게 톡!':modes.flick.hint;this.contact.style.setProperty('--charge',this.charge);this.wake();return;}
  if(this.mode==='kiss'){this.drag.hit=this.hitAt(p);this.status.textContent=this.drag.hit?'여기서 놓으면 볼에 뽀뽀해요.':'💋 표시를 볼까지 끌어 주세요.';this.wake();return;}
  if(this.mode==='boop'){this.drag.hit=this.hitAt(p);return;}
  const target=dragTarget(this.mode,this.drag.start,p);this.drag.target=target;
  if(this.mode==='cheek'){
   const origin=this.drag.pullOrigin;
   this.springs.pullX.target=clamp(target.x+(origin?.x||0),-.028,.028);
   this.springs.pullY.target=clamp(target.y+(origin?.y||0),-.016,.016);
   if(this.drag.directCheek&&!this.reduceMotion.matches){
    this.springs.gazeX.target=clamp(target.x*13,-.35,.35);
    this.springs.roll.target=target.x*.6;
   }
  }else{this.springs.lift.target=target.lift;this.springs.turn.target=target.x;}
  if(!this.drag.directCheek)this.status.textContent=this.mode==='cheek'?'볼의 작은 부분만 손길을 따라와요.':'턱을 받친 손을 따라 얼굴이 살짝 들려요.';
  this.wake();
 }
 follow(p){
  if(this.sceneGaze!==null)return;
  const target=this.nativeGaze?faceGazeTarget(p,this.geometry):gazeTarget(p);
  this.springs.gazeX.target=target.x;this.springs.gazeY.target=target.y;
  if(!this.nativeGaze)this.showContact(p);
  this.wake();
 }
 leaveGaze(){if(this.sceneGaze!==null)return;this.springs.gazeX.target=this.springs.gazeY.target=0;this.contact.hidden=true;this.wake();}
 setSceneGaze(offset){
  if(this.sceneGaze===offset)return;
  this.sceneGaze=offset;
  if(offset===null){
   this.springs.gazeX.clear();this.springs.gazeY.clear();
  }else{
   this.springs.gazeX.target=offset;this.springs.gazeY.target=Math.abs(offset)*.7;
   if(this.reduceMotion.matches)for(const spring of [this.springs.gazeX,this.springs.gazeY]){
    spring.value=spring.target;spring.velocity=0;
   }
  }
  this.wake();
 }
 pulse(element,point){element.style.left=`${point.x*100}%`;element.style.top=`${point.y*100}%`;element.classList.remove('is-active');void element.offsetWidth;element.classList.add('is-active');}
 react(mode,drag,now){
  if(mode==='kiss'){const side=drag.hit.index===0?-1:1;this.springs.blush.target=1;this.springs.roll.target=side*.025;this.springs.shiftX.target=side*.006;this.effectEnd=now+1250;this.pulse(this.hearts,drag.hit.center);this.status.textContent='고개가 살짝 기울고 볼에 홍조가 번져요.';return true;}
  if(now-this.lastImpulse<280)return false;this.lastImpulse=now;
  const power=mode==='boop'?.32:drag.target.charge;this.springs.recoil.velocity=power*18;this.springs.roll.velocity=(drag.start.x-this.geometry.nose.x)*power*2;this.pulse(this.impact,mode==='boop'?this.geometry.nose:this.geometry.forehead);this.status.textContent=mode==='boop'?'코끝에 톡! 작게 움찔했다 돌아와요.':'가볍게 톡! 고개가 작게 반응해요.';this.log({kind:'gesture-impulse',mode,source:this.source,power});return true;
 }
 finish(cancelled){
  const drag=this.drag;this.drag=null;this.pointer=null;this.capture=null;this.contact.hidden=true;this.palm.hidden=true;const now=performance.now();
  if(this.mode==='gaze'){if(cancelled)this.leaveGaze();else if(this.inputTargets?.length&&drag?.travel>.025)this.prepareAction();return;}
  for(const key of ['pullX','pullY','lift','turn','roll','shiftX'])this.springs[key].target=0;this.charge=0;
  let committed=false;
  if(this.mode==='pet')committed=this.pet.end(now,cancelled);
  if(this.mode==='lean'&&this.lean)committed=this.lean.release(now,cancelled);
  if(drag&&!cancelled){
   if(this.mode==='cheek')committed=Math.hypot(drag.target.x,drag.target.y)>.0045;
   else if(this.mode==='chin')committed=drag.target.lift>.10;
   else if(this.mode==='tickle')committed=drag.tracker.earned;
   else if(this.mode==='flick'&&drag.target.charge>.08)committed=this.react(this.mode,drag,now);
   else if(['kiss','boop'].includes(this.mode)&&drag.hit)committed=this.react(this.mode,drag,now);
  }
  if(drag?.directCheek){
   this.setPullPhysics(PULL_REST);
   this.springs.gazeX.target=0;
   if(this.reduceMotion.matches){
    this.springs.pullX.clear();this.springs.pullY.clear();
   }else if(committed){
    this.springs.blush.target=.24;this.effectEnd=now+240;
   }
   if(committed)this.onDirectCheek?.({action:modes.cheek.action,mode:'cheek'});
  }else if(committed)this.prepareAction();
  this.log({kind:'gesture-release',mode:this.mode,source:this.source,cancelled,committed,target:drag?.target,tickleTurns:drag?.tracker?.turns,peakEnergy:drag?.peakEnergy,holdMs:drag?Math.round(now-drag.started):0,peakLean:this.lean?.peak,leanSide:this.lean?.side});
  if(cancelled)this.status.textContent='조작을 취소했어요.';else if(!committed)this.status.textContent=this.modes[this.mode].hint;else if(['cheek','chin','tickle'].includes(this.mode))this.status.textContent='손을 놓았어요. 원래 위치로 돌아와요.';this.wake();
 }
 prepareAction(){const action=this.modes[this.mode].action;if(!this.draft.value.includes(action))this.draft.value=action+(this.draft.value.trim()?'\n'+this.draft.value:'');this.log({kind:'gesture-action',mode:this.mode,source:this.source,action});this.onAction?.({action,mode:this.mode});}
 showContact(p){this.contact.hidden=false;this.contact.style.left=`${p.x*100}%`;this.contact.style.top=`${p.y*100}%`;this.palm.hidden=this.mode!=='lean';if(this.mode==='lean'){this.palm.style.left=`${p.x*100}%`;this.palm.style.top=`${p.y*100}%`;}}
 cancel(){
  if(this.root.dataset.directCheekActive==='true'){
   delete this.root.dataset.directCheekActive;
   this.setPullPhysics(PULL_REST);
  }
  this.pet?.reset();
  this.preview=null;this.effectEnd=0;this.charge=this.energy=0;this.lean=null;this.leanStage='idle';const pointer=this.pointer,capture=this.capture;this.pointer=null;this.capture=null;this.drag=null;this.contact.hidden=true;this.palm.hidden=true;
  if(pointer!==null&&capture?.hasPointerCapture(pointer))capture.releasePointerCapture(pointer);
  for(const [key,spring]of Object.entries(this.springs)){
   if(this.sceneGaze===null||key!=='gazeX'&&key!=='gazeY')spring.clear();
  }
  if(this.raf)cancelAnimationFrame(this.raf);this.raf=0;if(this.impact)this.impact.classList.remove('is-active');if(this.hearts)this.hearts.classList.remove('is-active');if(this.ready)this.wake();
 }
 replay(){
  if(!this.ready)return;const g=this.geometry,map={lean:leanSpots(g)[0],tickle:g.tickle,flick:g.forehead,kiss:g.cheeks[0],boop:g.nose,cheek:g.cheeks[0],chin:g.chin,gaze:{x:.3,y:.35},pet:this.pet?this.petPoint():null},start=map[this.mode];this.begin({...start});this.preview={start:performance.now(),point:{...start}};this.wake();
 }
 advancePreview(now){
  const elapsed=now-this.preview.start,p=this.preview.point;
  if(this.mode==='gaze'){if(elapsed>=2400){this.preview=null;this.drag=null;this.leaveGaze();this.prepareAction();}else this.follow({x:.5+.30*Math.sin(elapsed/2400*Math.PI*3),y:.42+.15*Math.sin(elapsed/2400*Math.PI*2)});return;}
  const duration=this.preview.directCheek?300:this.mode==='lean'?3300:this.mode==='tickle'?2400:this.mode==='flick'?800:this.mode==='kiss'?600:this.mode==='boop'?160:1400;
  const directDirection=this.preview.directCheek&&this.drag.hit.index===1?1:-1;
  if(elapsed>=duration){
   if(this.preview.directCheek)this.move({x:p.x+directDirection*.075,y:p.y+.008});
   this.preview=null;this.finish(false);return;
  }
  const t=Math.min(1,elapsed/(this.preview.directCheek?180:650)),r=t*t*(3-2*t);
  if(this.mode==='lean'){const t=clamp((elapsed-1900)/1000,0,1);this.move({x:p.x-this.geometry.gap*.07*t,y:p.y+this.geometry.gap*.025*t});}
  else if(this.mode==='tickle')this.move({x:p.x+.045*Math.sin(elapsed/2400*Math.PI*12),y:p.y});
  else if(this.mode==='pet')this.move({x:p.x+this.geometry.gap*.9*Math.sin(elapsed/650*Math.PI),y:p.y});
  else if(this.mode==='flick')this.move({x:p.x,y:p.y+.075*r});
  else if(this.mode==='cheek')this.move({x:p.x+directDirection*.075*r,y:p.y+.008*r});
  else if(this.mode==='chin')this.move({x:p.x+.015*r,y:p.y-.15*r});
 }
 wake(){if(this.ready&&!this.raf&&!this.inFrame){this.last=performance.now();this.raf=requestAnimationFrame(t=>this.frame(t));}}
 frame(now){
  this.raf=0;if(!this.ready)return;this.inFrame=true;if(this.preview)this.advancePreview(now);
  if(this.drag?.directCheek)this.showContact(this.drag.point);
  const leanState=this.updateLean(now);
  if(this.mode==='pet'){
   this.pet.step(clamp((now-this.last)/1000,.001,.04),now);
   this.springs.roll.target=this.pet.tilt.value*2;
   this.springs.shiftY.target=this.pet.press.value;
   this.springs.blush.target=this.pet.eyes.value*.2;
  }
  if(this.effectEnd&&now>=this.effectEnd){this.effectEnd=0;for(const key of ['blush','roll','shiftX'])this.springs[key].target=0;}
  this.energy=this.mode==='tickle'&&this.drag?this.drag.tracker.level(now):0;
  if(this.mode==='tickle'){this.springs.roll.target=Math.sin(now*.013)*this.energy*.028;this.springs.shiftX.target=Math.sin(now*.009)*this.energy*.008;this.springs.recoil.target=-this.energy*.12;if(this.drag)this.drag.peakEnergy=Math.max(this.drag.peakEnergy,this.energy);if(this.energy>.1)this.status.textContent=this.energy>.65?'간지러워서 고개가 작게 피하며 움찔해요.':'손길을 따라 조금씩 움찔해요.';}
  const dt=clamp((now-this.last)/1000,.001,.04),steps=Math.ceil(dt*120);this.last=now;for(let i=0;i<steps;i++)for(const spring of Object.values(this.springs))spring.step(dt/steps);
  const state=Object.fromEntries(Object.entries(this.springs).map(([key,s])=>[key,s.value]));state.cheek=this.mode==='cheek'?this.cheek:null;this.renderer.draw(state);
  const active=Object.values(this.springs).some(s=>s.active),following=this.mode==='gaze'&&(Math.abs(state.gazeX)+Math.abs(state.gazeY)>.002),reacting=this.effectEnd>now||Math.abs(state.recoil)>.01;
  this.root.dataset.phase=leanState?.active?leanState.stage:this.drag?'dragging':following?'following':reacting?'reacting':active?'returning':'neutral';
  for(const key of ['pullX','pullY','lift','gazeX','gazeY','roll','shiftX','shiftY','recoil','blush'])this.root.dataset[key]=state[key].toFixed(4);this.root.dataset.charge=this.charge.toFixed(4);this.root.dataset.energy=this.energy.toFixed(4);
  if(!this.drag&&!following&&!active&&!this.effectEnd&&!leanState?.active)this.status.textContent=this.modes[this.mode].hint;
  if(this.root.dataset.directCheekActive==='true'&&!this.drag&&!active&&!this.effectEnd)delete this.root.dataset.directCheekActive;
  this.inFrame=false;if(active||this.pet?.active||this.preview||this.effectEnd||leanState?.active||this.energy>0||(this.mode==='tickle'&&this.drag&&now-this.drag.tracker.lastMoved<450))this.raf=requestAnimationFrame(t=>this.frame(t));
 }
 updateLean(now){
  if(this.mode!=='lean'||!this.lean){this.root.dataset.leanStage='idle';this.root.dataset.leanAmount='0.0000';return null;}
  const state=this.lean.sample(now),a=state.amount,gap=this.geometry.gap;
  const targets={roll:state.side*.062*a,shiftX:(state.side*gap*.02+state.followX*.4)*a,shiftY:(gap*.025+state.followY*.35)*a,gazeX:state.side*.12*a,gazeY:.08*a,blush:.12*a};
  for(const [key,value] of Object.entries(targets))this.springs[key].target=value;
  this.contact.style.setProperty('--hold',state.progress);this.root.dataset.leanStage=state.stage;this.root.dataset.leanAmount=a.toFixed(4);
  if(state.stage!==this.leanStage){this.log({kind:'gesture-lean-stage',source:this.source,stage:state.stage,amount:a,side:state.side});this.leanStage=state.stage;}
  const labels={waiting:'그대로 잠깐만… 손길에 익숙해지고 있어요.',leaning:'손바닥 쪽으로 조금씩 기대와요.',nestled:'손바닥에 볼을 맡기고 있어요. 손을 천천히 움직여 보세요.',lingering:'손을 떼어도 잠깐 그대로 머물러요.',returning:'천천히 원래 위치로 돌아와요.',outside:'손이 멀어져서 떨어졌어요. 다시 볼 아래에 대고 기다려 보세요.'};
  if(labels[state.stage])this.status.textContent=labels[state.stage];return state;
 }
}
