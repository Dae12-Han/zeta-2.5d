import {eyeContactCue,eyeContactAction,classifyEyeOffset} from './eye-contact-cues.mjs';
const initial=()=>({available:false,phase:'idle',offset:0,avoided:false,returned:false,failed:false});
export class EyeContactSession{
 constructor({show=()=>{},prepare=async()=>false}={}){this.show=show;this.prepare=prepare;this.key='';this.state=initial();}
 read({roomKey='',target='',beat,source,visibleText='',revision='',latestId='',ready=false,active=false,players=[],participants=[]}={}){
  const pageStart=beat?.sourceOffset||0;
  const available=!!(roomKey&&target&&ready&&active&&visibleText&&beat?.kind==='narration'&&beat.text.startsWith(visibleText)&&source?.messageId===latestId&&eyeContactCue({
   text:source.text,actor:source.actor,target,players,participants,pageStart,visibleEnd:pageStart+Array.from(visibleText).length
  }));
  const key=JSON.stringify([roomKey,target,beat?.id,revision]);
  if(key!==this.key||!available){this.key=key;this.state=initial();}
  this.state.available=available;this.publish();
 }
 open(){if(!this.state.available||this.state.phase!=='idle')return false;this.state={...this.state,phase:'preview',offset:0,avoided:false,returned:false,failed:false};this.publish();return true;}
 move(offset){
  if(this.state.phase!=='preview'||!Number.isFinite(offset))return;
  this.state.offset=Math.max(-1,Math.min(1,offset));this.state.failed=false;
  const position=classifyEyeOffset(this.state.offset);
  if(position==='away')this.state.avoided=true;
  if(this.state.avoided&&position==='center')this.state.returned=true;
  this.publish();
 }
 cancel(){if(this.state.phase==='preparing')return false;this.state={...initial(),available:this.state.available};this.publish();return true;}
 reset(){this.key='';this.state=initial();this.publish();}
 async confirm(){
  const action=eyeContactAction(this.state);if(this.state.phase!=='preview'||!action)return false;
  const key=this.key;this.state.phase='preparing';this.publish();let ok=false;
  try{ok=await this.prepare(action)===true;}catch{ok=false;}
  if(key!==this.key||this.state.phase!=='preparing')return false;
  this.state={...initial(),available:this.state.available,phase:ok?'idle':'preview',failed:!ok};this.publish();return ok;
 }
 publish(){this.show({...this.state,position:classifyEyeOffset(this.state.offset),action:eyeContactAction(this.state)});}
}
