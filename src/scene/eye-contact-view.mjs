import {dragEyeContact} from './eye-contact-cues.mjs';
export class EyeContactView{
 constructor({root,session,showLook,onOpen=()=>{}}){
  Object.assign(this,{root,session,showLook,pointer:null});
  this.launch=document.querySelector('[data-eye-open]');this.surface=document.querySelector('[data-eye-surface]');this.sheet=root.querySelector('[data-eye-sheet]');
  this.note=root.querySelector('[data-eye-note]');this.confirm=root.querySelector('[data-eye-confirm]');this.cancel=root.querySelector('[data-eye-cancel]');
  this.launch.addEventListener('click',()=>{if(session.state.phase==='idle'&&session.state.available){onOpen();if(session.open())this.surface.focus();}});
  this.cancel.addEventListener('click',()=>{if(session.cancel())this.launch.focus();});
  this.confirm.addEventListener('click',async()=>{if(await session.confirm())document.querySelector('#compose-open').focus();});
  root.querySelector('[data-eye-away]').addEventListener('click',()=>session.move(1));
  root.querySelector('[data-eye-return]').addEventListener('click',()=>session.move(0));
  this.sheet.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();session.cancel();this.launch.focus();}});
  this.surface.addEventListener('keydown',event=>{
   const offsets={ArrowLeft:-1,ArrowRight:1,Home:0};
   if(event.key in offsets){event.preventDefault();session.move(offsets[event.key]);}
   if(event.key==='Escape'){event.preventDefault();session.cancel();this.launch.focus();}
  });
  this.surface.addEventListener('pointerdown',event=>{
   if(event.button!==0||session.state.phase!=='preview')return;
   this.pointer={id:event.pointerId,x:event.clientX,width:this.surface.getBoundingClientRect().width,origin:session.state.offset};
   this.surface.setPointerCapture(event.pointerId);event.preventDefault();
  });
  this.surface.addEventListener('pointermove',event=>{if(this.pointer?.id===event.pointerId)session.move(dragEyeContact(this.pointer.origin,this.pointer.x,event.clientX,this.pointer.width));});
  this.surface.addEventListener('pointerup',event=>{if(this.pointer?.id===event.pointerId)this.release();});
  for(const type of ['pointercancel','lostpointercapture'])this.surface.addEventListener(type,event=>{if(this.pointer?.id===event.pointerId){this.release();session.cancel();}});
  window.addEventListener('blur',()=>session.cancel());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)session.cancel();});
  for(const selector of ['#compose-open','#scene-touch','#scene-settings','[data-distance-open]'])document.querySelector(selector).addEventListener('click',()=>session.cancel());
 }
 release(){const pointer=this.pointer;this.pointer=null;if(pointer&&this.surface.hasPointerCapture(pointer.id))this.surface.releasePointerCapture(pointer.id);}
 render(state){
  const open=state.phase!=='idle';if(!open)this.release();
  this.surface.hidden=this.sheet.hidden=!open;this.launch.hidden=!state.available;this.launch.disabled=!state.available||state.phase==='preparing';this.launch.setAttribute('aria-expanded',String(open));
  this.confirm.disabled=state.phase!=='preview'||!state.action;this.cancel.disabled=state.phase==='preparing';
  for(const button of this.sheet.querySelectorAll('[data-eye-away],[data-eye-return]'))button.disabled=state.phase!=='preview';
  const away=Math.abs(state.offset)>=.55;
  this.surface.setAttribute('aria-valuenow',state.offset.toFixed(2));this.surface.setAttribute('aria-valuetext',away?'시선을 피한 상태':Math.abs(state.offset)<=.15?'다시 정면':'시선을 돌리는 중');
  this.note.textContent=state.phase==='preparing'?'행동을 작성창에 준비하고 있어요…':state.failed?'준비하지 못했어요. 대답하기에서 기존 입력을 확인한 뒤 다시 조작해 주세요.':state.action?state.action.slice(1,-1)+' · 아직 전송하지 않았어요.':state.avoided?'가운데로 돌아오면 다시 눈을 맞출 수 있어요.':'장면을 좌우로 밀어 보세요. 시선을 피한 뒤 다시 마주볼 수 있어요.';
  for(const [index,node]of [...this.sheet.querySelectorAll('[data-eye-step]')].entries())node.dataset.done=String(index===0||index===1&&state.avoided||index===2&&state.returned);
  this.root.dataset.eyePhase=state.phase;this.root.dataset.eyeOffset=state.offset.toFixed(2);this.root.dataset.eyeReturned=String(state.returned);
  document.body.dataset.eyeActive=String(open);this.showLook(state.offset);
 }
}
