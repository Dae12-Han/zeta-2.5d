import '../touch/engine.js';
import {GestureDemo} from '../touch/gestures.mjs';
import {loadSafeImage} from '../character/image-loader.mjs';
import {createTouchReply} from '../touch/touch-reply.mjs';
import {createOfficialComposer} from './official-vn-composer.mjs';
import {mountOfficialControls} from './official-vn-controls.mjs';
import {leanSpots} from '../touch/gesture-math.mjs';

const template=(async()=>{
 const response=await fetch(new URL('../touch/gesture-view.html',import.meta.url));
 return response.text();
})();

export async function mountOfficialCheek(sprite,face,current,{isBlocked=()=>false}={}){
 const [source,markup]=await Promise.all([loadSafeImage(sprite.url),template]);
 const {image,name}=sprite;
 if(!current()||Math.abs(source.naturalWidth/source.naturalHeight-image.naturalWidth/image.naturalHeight)>.01)return null;
 const controller=new AbortController();
 const host=document.createElement('span');
 host.dataset.zetaVnTouch='';
 host.style.cssText='position:fixed;inset:0;pointer-events:none;display:block;z-index:2147483646;';
 const shadow=host.attachShadow({mode:'open'});
 const paintHost=document.createElement('span');
 paintHost.style.cssText='position:absolute;display:block;pointer-events:none;';
 const paintRoot=paintHost.attachShadow({mode:'open'});
 const root=new DOMParser().parseFromString(markup,'text/html').querySelector('#gesture-demo');
 root.setAttribute('aria-label',name+' 터치');
 const stage=root.querySelector('.gr-stage'),canvas=stage.querySelector('canvas');
 const controls=[...stage.querySelectorAll('[data-direct-cheek]')];
 // Only the sprite and its two touch targets occupy the player's layer.
 for(const child of root.children)if(child!==stage)child.style.display='none';
 for(const child of stage.children)if(child!==canvas&&!controls.includes(child))child.style.display='none';
 root.style.cssText='position:absolute;inset:0;pointer-events:none;';
 stage.style.cssText='position:absolute;pointer-events:none;';
 canvas.setAttribute('aria-hidden','true');
 canvas.style.cssText='width:100%;height:100%;display:block;visibility:hidden;pointer-events:none;';
 for(const button of controls){
  button.style.cssText='position:absolute;width:26px;height:26px;padding:0;border:0;border-radius:50%;'+
   'translate:-50% -50%;background:transparent;pointer-events:auto;touch-action:none;cursor:grab;';
  button.addEventListener('click',event=>event.stopPropagation(),{signal:controller.signal});
 }
 for(const type of ['pointerdown','pointerup','click','keydown'])root.addEventListener(type,event=>event.stopPropagation(),{signal:controller.signal});
 shadow.append(root);
 const targets=controls.map(()=>{
  const button=document.createElement('button');
  button.type='button';
  button.dataset.nativeTouchTarget='';
  button.style.cssText='position:absolute;width:32px;height:32px;padding:0;border:1px solid #fff9;'+
   'border-radius:50%;translate:-50% -50%;background:#a775cf25;pointer-events:auto;touch-action:none;cursor:grab;';
  stage.append(button);
  return button;
 });
 let points=[];
 const reply=createTouchReply({name,isCurrent:current,
  composer:createOfficialComposer({isCurrent:current,signal:controller.signal})});
 let ui;
 const preview=action=>{
  if(!current()||controller.signal.aborted)return;
  ui.showCandidate(reply.preview(action));
 };
 const gestures=new GestureDemo(root,()=>{},{
  signal:controller.signal,onAction:preview,onDirectCheek:preview,nativePet:true,nativeGaze:true,
  inputTargets:targets.map((element,index)=>({element,point:()=>points[index]}))
 });
 const box={x:0,y:0,width:source.naturalWidth,height:source.naturalHeight};
 const scale=Math.min(1,1024/Math.max(box.width,box.height));
 canvas.width=Math.max(1,Math.round(box.width*scale));
 canvas.height=Math.max(1,Math.round(box.height*scale));
 gestures.setSource(source,face,box,name);
 if(!gestures.ready){
  controller.abort();gestures.cancel();
  return null;
 }
 gestures.setMode('cheek');
 gestures.setDirectCheek(true);
 ui=mountOfficialControls({shadow,name,reply,signal:controller.signal,onMode:mode=>{
  gestures.setDirectCheek(false);
  gestures.setMode(mode);
  gestures.setDirectCheek(mode==='cheek');
  updateTargets();
 }});
 function updateTargets(){
  const g=gestures.geometry;
  const map={lean:leanSpots(g),tickle:[g.tickle],flick:[g.forehead],kiss:g.cheeks,
   boop:[g.nose],chin:[g.chin],gaze:[g.nose],pet:[gestures.petPoint()],cheek:[]};
  points=map[gestures.mode];
  targets.forEach((button,index)=>{
   button.hidden=!points[index];
   if(!points[index])return;
   button.style.left=points[index].x*100+'%';
   button.style.top=points[index].y*100+'%';
   button.setAttribute('aria-label',name+' '+gestures.modes[gestures.mode].label+' 조작 위치');
  });
  positionHandles();
 }
 paintRoot.append(canvas);
 image.parentElement.append(paintHost);
 (document.fullscreenElement||document.body).append(host);
 const originalVisibility=image.style.getPropertyValue('visibility');
 const originalPriority=image.style.getPropertyPriority('visibility');
 let altering=false;
 function drawNativePose(){
  const active=root.dataset.directCheekActive==='true'||Boolean(root.dataset.phase&&root.dataset.phase!=='neutral');
  if(active===altering)return;
  altering=active;
  canvas.style.visibility=active?'visible':'hidden';
  if(active)image.style.setProperty('visibility','hidden','important');
  else image.style.setProperty('visibility',originalVisibility,originalPriority);
 }
 function positionHandles(){
  const {x,y,width,height}=paintHost.getBoundingClientRect();
  Object.assign(stage.style,{left:x+'px',top:y+'px',width:width+'px',height:height+'px'});
  if(root.dataset.directCheekActive==='true')return;
  // Keep official controls usable when a prompt, menu or dialogue control covers the face.
  host.style.visibility='hidden';
  [...controls,...targets].forEach(button=>{
   if(button.hidden)return;
   const target=document.elementFromPoint(x+parseFloat(button.style.left)/100*width,y+parseFloat(button.style.top)/100*height);
   button.disabled=!target||isBlocked(target)||
    Boolean(target.closest('button,[role="button"],a[href],input,textarea,[role="dialog"]'));
  });
  host.style.visibility='';
 }
 function layout(){
  const {clientWidth,clientHeight}=image;
  const size=Math.min(clientWidth/box.width,clientHeight/box.height);
  const width=box.width*size,height=box.height*size;
  Object.assign(paintHost.style,{
   left:(image.offsetLeft+(clientWidth-width)/2)+'px',top:(image.offsetTop+clientHeight-height)+'px',
   width:width+'px',height:height+'px'
  });
  const native=getComputedStyle(image);
  canvas.style.filter=native.filter;
  canvas.style.mixBlendMode=native.mixBlendMode;
  canvas.style.opacity=native.opacity;
  positionHandles();
 }
 const state=new MutationObserver(drawNativePose);
 state.observe(root,{attributes:true,attributeFilter:['data-direct-cheek-active','data-phase']});
 const resize=new ResizeObserver(layout);
 resize.observe(image);
 // Hover observes the scene without capturing native dialogue or preparing replies.
 window.addEventListener('pointermove',event=>{
  if(!current()||!gestures.ready||gestures.mode!=='gaze'||gestures.pointer!==null||event.buttons)return;
  if(event.pointerType!=='mouse'&&event.pointerType!=='pen')return;
  if(isBlocked(event.target))return;
  gestures.follow(gestures.position(event));
 },{capture:true,passive:true,signal:controller.signal});
 document.addEventListener('pointerout',event=>{
  if(event.relatedTarget===null&&gestures.mode==='gaze'&&gestures.pointer===null)gestures.leaveGaze();
 },{passive:true,signal:controller.signal});
 window.addEventListener('scroll',positionHandles,{capture:true,passive:true,signal:controller.signal});
 window.addEventListener('resize',layout,{passive:true,signal:controller.signal});
 updateTargets();
 layout();
 const documentState=new MutationObserver(()=>{
  if(!current())dispose();
 });
 documentState.observe(document.body,{childList:true,attributes:true,subtree:true,attributeFilter:['src','srcset']});
 function dispose(){
  if(controller.signal.aborted)return;
  controller.abort();
  resize.disconnect();state.disconnect();documentState.disconnect();
  reply.dispose();
  gestures.cancel();
  gestures.ready=false;
  if(gestures.raf)cancelAnimationFrame(gestures.raf);
  root.dataset.phase='neutral';
  drawNativePose();
  host.remove();paintHost.remove();
 }
 return {dispose,layout:positionHandles};
}
