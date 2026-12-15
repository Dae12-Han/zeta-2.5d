import {dragEyeContact} from './eye-contact-cues.mjs';
export class EyeContactView{
 constructor({root,session,showLook,onOpen=()=>{},onPrepared=()=>{}}){
  Object.assign(this,{root,session,showLook,pointer:null});
  this.launch=document.querySelector('[data-eye-open]');this.surface=document.querySelector('[data-eye-surface]');this.sheet=root.querySelector('[data-eye-sheet]');
  this.note=root.querySelector('[data-eye-note]');this.confirm=root.querySelector('[data-eye-confirm]');this.cancel=root.querySelector('[data-eye-cancel]');
  this.launch.addEventListener('click',()=>{if(session.state.phase==='idle'&&session.state.available&&onOpen()!==false&&session.open())this.surface.focus();});
  this.cancel.addEventListener('click',()=>{if(session.cancel())this.launch.focus();});
  this.confirm.addEventListener('click',async()=>{if(await session.confirm())onPrepared();});
  const away=root.querySelector('[data-eye-away]'),back=root.querySelector('[data-eye-return]');
  away.addEventListener('click',()=>{
   const focused=document.activeElement===away;
   session.move(1);
   if(focused&&away.disabled&&!back.disabled)back.focus();
  });
  back.addEventListener('click',()=>{
   const focused=document.activeElement===back;
   session.move(0);
   if(focused&&back.disabled)(this.confirm.disabled?away:this.confirm).focus();
  });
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
 }
 release(){const pointer=this.pointer;this.pointer=null;if(pointer&&this.surface.hasPointerCapture(pointer.id))this.surface.releasePointerCapture(pointer.id);}
 render(state){
  const open=state.phase!=='idle';if(!open)this.release();
  this.surface.hidden=this.sheet.hidden=!open;this.launch.hidden=!state.available;this.launch.disabled=!state.available||state.phase==='preparing';this.launch.setAttribute('aria-expanded',String(open));
  this.confirm.disabled=state.phase!=='preview'||!state.action;this.cancel.disabled=state.phase==='preparing';
  for(const button of this.sheet.querySelectorAll('[data-eye-away],[data-eye-return]')){
   const atDestination=button.hasAttribute('data-eye-away')?state.position==='away':state.position==='center';
   button.disabled=state.phase!=='preview'||atDestination;
  }
  const returned=state.position==='center'&&state.returned;
  const step=returned?2:state.avoided?1:0;
  this.surface.setAttribute('aria-valuenow',state.offset.toFixed(2));this.surface.setAttribute('aria-valuetext',state.position==='away'?'시선을 피한 상태':returned?'다시 마주 본 상태':state.position==='center'?'마주 본 상태':'시선을 돌리는 중');
  this.note.textContent=state.phase==='preparing'?'행동을 답장에 담고 있어요…':state.failed?'행동을 담지 못했어요. 대답하기에서 기존 입력을 확인한 뒤 다시 조작해 주세요.':returned?'다시 눈이 마주쳤어요. 이 행동을 답장에 담을 수 있어요.':state.avoided?'다시 마주 보거나 시선을 피한 행동을 답장에 담을 수 있어요.':'시선이 마주쳤어요. 버튼을 누르거나 장면을 옆으로 밀어 시선을 피해 보세요.';
  for(const [index,node]of [...this.sheet.querySelectorAll('[data-eye-step]')].entries()){
   node.dataset.done=String(index<=step);
   node.setAttribute('aria-current',index===step?'step':'false');
  }
  this.root.dataset.eyePhase=state.phase;this.root.dataset.eyeOffset=state.offset.toFixed(2);this.root.dataset.eyeReturned=String(state.returned);
  document.body.dataset.eyeActive=String(open);
  document.body.dataset.eyePose=returned?'returned':state.position;
  this.showLook(open?state.offset:null);
 }
}
