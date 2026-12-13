import {distanceCue,distancePreview,distanceAction,classifyDistanceOffset} from './interaction-cues.mjs';

export class InteractionSession{
 constructor({show=()=>{},prepare=async()=>false}={}){this.show=show;this.prepare=prepare;this.key='';this.state={available:false,phase:'idle',baseline:0,offset:0};}
 read({roomKey='',target='',beat,source,visibleText='',revision='',latestId='',ready=false,active=false,enabled=true,players=[],participants=[]}={}){
  const available=!!(roomKey&&target&&beat&&source&&ready&&active&&beat.kind!=='user'&&source.messageId===latestId);
  const key=JSON.stringify([roomKey,target,beat?.id,revision]);
  if(key!==this.key||!available){this.key=key;this.state={available,phase:'idle',baseline:0,offset:0};}
  if(this.state.phase==='idle'){
   const completed=!!beat&&visibleText===beat.text&&(beat.sourceOffset||0)+Array.from(visibleText).length===Array.from(source?.text||'').length;
   this.state.baseline=enabled&&available&&completed&&beat.kind==='narration'?(distanceCue({text:source.text,actor:source.actor,target,players,participants})?.baseline||0):0;
  }
  this.state.available=available;this.publish();
 }
 open(){if(!this.state.available||this.state.phase==='preparing')return false;this.state.phase='preview';this.state.offset=0;this.publish();return true;}
 move(offset){if(this.state.phase!=='preview')return;this.state.failed=false;this.state.offset=Math.max(-1,Math.min(1,offset));this.publish();}
 cancel(){if(this.state.phase==='preparing')return false;this.state.phase='idle';this.state.offset=0;this.publish();return true;}
 reset(){this.key='';this.state={available:false,phase:'idle',baseline:0,offset:0};this.publish();}
 async confirm(){
  const action=distanceAction(this.state.offset);
  if(this.state.phase!=='preview'||!action)return false;
  const key=this.key;
  this.state.phase='preparing';this.publish();let ok=false;
  try{ok=await this.prepare(action)===true;}catch{ok=false;}
  if(key!==this.key||this.state.phase!=='preparing')return false;
  this.state.phase=ok?'idle':'preview';this.state.offset=0;this.state.failed=!ok;this.publish();return ok;
 }
 publish(){this.show({...this.state,...distancePreview(this.state.baseline,this.state.offset),choice:classifyDistanceOffset(this.state.offset),action:distanceAction(this.state.offset)});}
}
