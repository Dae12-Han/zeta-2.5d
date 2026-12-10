import {dragDistance} from './interaction-cues.mjs';
export class InteractionView{
 constructor({root,session,showDistance,onOpen=()=>{}}){
  Object.assign(this,{root,session,showDistance,onOpen,pointer:null});
  this.launch=document.querySelector('[data-distance-open]');this.sheet=root.querySelector('[data-distance-sheet]');this.pad=root.querySelector('[data-distance-pad]');
  this.note=root.querySelector('[data-distance-note]');this.confirm=root.querySelector('[data-distance-confirm]');this.cancel=root.querySelector('[data-distance-cancel]');
  this.launch.addEventListener('click',()=>{onOpen();if(session.open())this.pad.focus();});
  this.cancel.addEventListener('click',()=>{if(session.cancel())this.launch.focus();});
  this.confirm.addEventListener('click',async()=>{if(await session.confirm())document.querySelector('#compose-open').focus();});
  for(const [selector,offset]of [['[data-distance-near]',1],['[data-distance-far]',-1]])root.querySelector(selector).addEventListener('click',()=>session.move(offset));
  this.pad.addEventListener('keydown',event=>{
   const values={ArrowUp:1,ArrowDown:-1,Home:0};
   if(event.key in values){event.preventDefault();session.move(values[event.key]);}
   if(event.key==='Escape'){event.preventDefault();session.cancel();this.launch.focus();}
  });
  this.pad.addEventListener('pointerdown',event=>{
   if(event.button!==0||session.state.phase!=='preview')return;
   this.pointer={id:event.pointerId,y:event.clientY,height:this.pad.getBoundingClientRect().height};
   this.pad.setPointerCapture(event.pointerId);event.preventDefault();
  });
  this.pad.addEventListener('pointermove',event=>{if(this.pointer?.id===event.pointerId)session.move(dragDistance(this.pointer.y,event.clientY,this.pointer.height));});
  this.pad.addEventListener('pointerup',event=>{if(this.pointer?.id===event.pointerId)this.release();});
  for(const type of ['pointercancel','lostpointercapture'])this.pad.addEventListener(type,event=>{if(this.pointer?.id===event.pointerId){this.release();session.move(0);}});
  window.addEventListener('blur',()=>session.cancel());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)session.cancel();});
  for(const id of ['compose-open','scene-touch','scene-settings'])document.querySelector('#'+id).addEventListener('click',()=>session.cancel());
  document.querySelector('#touch-mount').addEventListener('pointerdown',()=>session.cancel(),{capture:true});
 }
 release(){const pointer=this.pointer;this.pointer=null;if(pointer&&this.pad.hasPointerCapture(pointer.id))this.pad.releasePointerCapture(pointer.id);}
 render(state){
  const open=state.phase!=='idle';if(!open)this.release();
  this.sheet.hidden=!open;this.launch.disabled=!state.available;this.launch.setAttribute('aria-expanded',String(open));
  this.confirm.disabled=state.phase!=='preview'||Math.abs(state.offset)<.5;this.cancel.disabled=state.phase==='preparing';
  this.pad.setAttribute('aria-valuenow',state.offset.toFixed(2));
  const choice=state.offset>=.5?'한 발 다가가기':state.offset<=-.5?'한 발 물러서기':'현재 거리';
  this.pad.setAttribute('aria-valuetext',choice);this.pad.style.setProperty('--distance-offset',state.offset);
  this.note.textContent=state.phase==='preparing'?'행동을 작성창에 준비하고 있어요…':state.failed?'행동을 준비하지 못했어요. 대답하기에서 기존 입력을 확인해 주세요.':choice==='현재 거리'?'위로 끌면 다가가고, 아래로 끌면 물러나요.':choice+' · 아직 작성창에 반영하지 않았어요.';
  this.root.dataset.distancePhase=state.phase;this.root.dataset.distanceLevel=state.level.toFixed(2);
  this.showDistance(state.level);
 }
}
