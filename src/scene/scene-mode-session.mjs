// Application coordination. Participants expose synchronous cancellation contracts;
// pointer mechanics and DOM updates remain in their own adapters.
const modes=new Set(['reading','distance','eye-contact','touch','settings','compose']);
export class SceneModeSession{
 constructor({participants,show=()=>{}}){this.participants=participants;this.show=show;this.mode='reading';}
 cancelOthers(next){
  const others=Object.entries(this.participants).filter(([name])=>name!==next);
  // Preflight before cancelling anything: preparing sessions must remain intact.
  if(others.some(([,participant])=>participant.canCancel?.()===false))return false;
  for(const [,participant]of others)if(participant.cancel()===false)return false;
  return true;
 }
 enter(next,{toggle=false}={}){
  if(!modes.has(next))return false;
  if(this.participants[next]?.canCancel?.()===false)return false;
  if(toggle&&this.mode===next)next='reading';
  if(!this.cancelOthers(next))return false;
  this.mode=next;this.show(next);return true;
 }
 interrupt(owner){
  if(!this.cancelOthers(owner))return false;
  if(this.mode==='distance'||this.mode==='eye-contact')this.complete(this.mode);
  return true;
 }
 complete(mode){if(this.mode!==mode)return;this.mode='reading';this.show(this.mode);}
 reset({keepSheets=false}={}){
  const previous=this.mode;
  for(const participant of Object.values(this.participants)){
   if(participant.reset)participant.reset();else participant.cancel();
  }
  this.mode=keepSheets&&['touch','settings','compose'].includes(previous)?previous:'reading';this.show(this.mode);
 }
}
