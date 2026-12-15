import test from 'node:test';
import assert from 'node:assert/strict';
import {eyeContactCue,eyeContactAction,dragEyeContact,classifyEyeOffset} from './eye-contact-cues.mjs';
import {EyeContactSession} from './eye-contact-session.mjs';
import {EyeContactView} from './eye-contact-view.mjs';
const options={actor:'하루',target:'하루',players:['봄'],participants:['민지']};
test('eye contact requires the selected actor and explicit player eyes or mutual gaze',()=>{
 for(const text of ['그는 말없이 당신의 눈을 바라봤다.','하루는 봄의 눈을 지그시 응시했다.','그녀는 당신과 눈을 맞췄다.'])assert.ok(eyeContactCue({...options,text}),text);
 assert.ok(eyeContactCue({target:'김하루',text:'하루는 당신과 눈을 맞췄다.'}));
 assert.ok(eyeContactCue({target:'A+B',text:'A+B는 당신과 눈을 맞췄다.'}));
});
test('recognizes shared gaze and a completed eye contact sentence inside a longer narration',()=>{
 for(const text of [
  '두 사람의 눈이 마주쳤다.',
  '두 사람의 시선이 잠시 마주쳤다.',
  '두 사람은 눈을 맞췄다.',
  '하루와 봄의 눈이 마주쳤다.',
  '당신과 하루의 시선이 마주쳤다.',
  '연회장의 음악이 잦아들었다. 두 사람의 눈이 마주쳤다. 그리고 하루는 웃었다.',
  '그는 당신과 눈을 맞췄다. 그리고 떠났다.',
  '그는 당신과 눈을 맞췄다. “어떤 뜻이었나요?”',
  '민지는 연회장을 떠났다. 하루는 잠시 멈췄다. 그는 당신의 눈을 응시했다.',
  '하루는 내일 할 말을 떠올렸다. 그는 당신과 눈을 맞췄다.',
  '연회장의 음악이 잦아들었다.\n하루는 당신의 눈을 바라봤다.'
 ])assert.ok(eyeContactCue({...options,text}),text);
 assert.ok(eyeContactCue({...options,actor:'',text:'하루와 봄의 눈이 마주쳤다.'}));
});
test('objects, other actors, ambiguous pairs, quotes and incomplete or uncertain narration are excluded',()=>{
 for(const text of [
  '그는 입장권을 바라봤다.',
  '그는 민지의 눈을 바라봤다.',
  '민지는 당신과 눈을 맞췄다.',
  '민지와 하루의 눈이 마주쳤다.',
  '하루는 민지 앞에 섰다. 두 사람의 눈이 마주쳤다.',
  '민지는 당신 앞에 섰다. 그녀는 당신과 눈을 맞췄다.',
  '봄은 한 발 다가왔다. 그녀는 당신의 눈을 응시했다.',
  '하루는 어제 일을 떠올렸다. 두 사람의 눈이 마주쳤다.',
  '하루는 그날의 기억을 떠올렸다. 하루는 당신과 눈을 맞췄다.',
  '그는 당신을 바라봤다.',
  '그는 당신의 눈을 바라보려 했다.',
  '그는 당신과 눈을 맞추지 않았다.',
  '“그는 당신과 눈을 맞췄다.”라고 봄이 말했다. 연회장은 조용했다.',
  '하루는 당신에게 물었다. “두 사람의 눈이 마주쳤다.”',
  '두 사람의 눈이 마주친 척했다.',
  '두 사람의 눈이 마주쳤다?',
  '두 사람의 눈이 마주쳤다면 어땠을까.',
  '어제 그는 당신과 눈을 맞췄다.',
  '그는 당신과 눈을 맞췄다'
 ])assert.equal(eyeContactCue({...options,text}),null,text);
 assert.equal(eyeContactCue({target:'김하루',participants:['이하루'],text:'하루는 당신과 눈을 맞췄다.'}),null);
 assert.equal(eyeContactCue({target:'하루',text:'그는 당신과 눈을 맞췄다.'}),null);
 assert.equal(eyeContactCue({...options,actor:'민지',text:'두 사람의 눈이 마주쳤다.'}),null);
 assert.equal(eyeContactCue({...options,actor:'',text:'두 사람의 눈이 마주쳤다.'}),null);
});
test('drag regrabs preserve the current view, with reversible movement and bounded extremes',()=>{
 assert.equal(dragEyeContact(0,0,320,1000),1);assert.equal(dragEyeContact(1,320,0,1000),0);
 assert.equal(dragEyeContact(-1,0,0,0),-1);assert.equal(dragEyeContact(0,100,-200,0),-1);
 assert.equal(eyeContactAction({offset:0,avoided:false}),'');assert.equal(eyeContactAction({offset:.3,avoided:true}),'');
});
const source={id:'gaze',messageId:'reply',kind:'narration',actor:'하루',text:'그는 말없이 당신의 눈을 바라봤다.'};
const frame={...options,roomKey:'room',source,beat:source,visibleText:source.text,revision:'v1',latestId:'reply',ready:true,active:true};
test('only completed current supported narration enables eye response',()=>{
 for(const change of [{visibleText:'그는'},{latestId:'new'},{ready:false},{active:false},{beat:{...source,kind:'user'}},{source:{...source,text:'그는 입장권을 바라봤다.'}},{}]){
  const s=new EyeContactSession();s.read(Object.keys(change).length?{...frame,...change}:{});assert.equal(s.open(),false);
 }
 const s=new EyeContactSession();s.read(frame);assert.equal(s.open(),true);assert.equal(s.open(),false);
});
test('a cue becomes available at its full stop and expires after leaving the matching page',()=>{
 const s=new EyeContactSession();
 const cue='연회장에 불이 켜졌다. 두 사람의 눈이 마주쳤다.';
 const tail=' 하루는 잔을 들어 올렸다.';
 const source={...frame.source,text:cue+tail};
 s.read({...frame,source,beat:source,visibleText:cue.slice(0,-1)});
 assert.equal(s.state.available,false);
 s.read({...frame,source,beat:source,visibleText:cue});
 assert.equal(s.open(),true);
 s.read({...frame,source,beat:source,visibleText:source.text});
 assert.equal(s.state.phase,'preview');
 const after={...source,id:'after',sourceOffset:cue.length,text:tail};
 s.read({...frame,source,beat:after,visibleText:tail});
 assert.equal(s.state.phase,'idle');
 assert.equal(s.state.available,false);
});
test('a later cue can finish on the current page after an earlier cue and a Unicode prefix',()=>{
 const before='🎶 두 사람의 눈이 마주쳤다. 그는 말없이';
 const rest=' 당신의 눈을 바라봤다. 그리고 웃었다.';
 const source={...frame.source,text:before+rest};
 const beat={...source,id:'continuation',sourceOffset:Array.from(before).length,text:rest};
 const s=new EyeContactSession();
 s.read({...frame,source,beat,visibleText:' 당신의 눈을 바라봤다'});
 assert.equal(s.open(),false);
 s.read({...frame,source,beat,visibleText:' 당신의 눈을 바라봤다.'});
 assert.equal(s.open(),true);
});
test('looking away then returning remembers the performed sequence, not just final offset',async()=>{
 const calls=[],s=new EyeContactSession({prepare:async action=>{calls.push(action);return true;}});s.read(frame);s.open();
 assert.equal(await s.confirm(),false);s.move(.3);s.move(0);assert.equal(await s.confirm(),false);
 s.move(1);s.read(frame);assert.equal(s.state.avoided,true);assert.equal(s.state.offset,1);
 s.move(0);assert.equal(s.state.returned,true);assert.equal(await s.confirm(),true);
 assert.deepEqual(calls,['*잠시 시선을 피했다가 다시 눈을 맞춘다.*']);assert.equal(s.state.phase,'idle');assert.equal(s.state.offset,0);
});
test('remaining turned away prepares only looking away, while cancellation never prepares',async()=>{
 const calls=[],s=new EyeContactSession({prepare:async action=>{calls.push(action);return true;}});s.read(frame);s.open();s.move(-1);s.cancel();
 assert.deepEqual(calls,[]);assert.equal(s.state.avoided,false);assert.equal(s.state.offset,0);
 s.open();s.move(-1);s.move(0);s.move(1);assert.equal(await s.confirm(),true);assert.deepEqual(calls,['*슬쩍 시선을 피한다.*']);
});
test('page, target, room, reply revision and missing context discard old gaze history',()=>{
 for(const change of [{roomKey:'other'},{target:'민지'},{revision:'v2'},{beat:{...source,id:'other'}},{active:false}]){
  const s=new EyeContactSession();s.read(frame);s.open();s.move(1);s.read({...frame,...change});assert.equal(s.state.phase,'idle');assert.equal(s.state.offset,0);assert.equal(s.state.avoided,false);
 }
});
test('explicit preparation is single flight and late success cannot affect a new context',async()=>{
 let done;const calls=[],s=new EyeContactSession({prepare:action=>{calls.push(action);return new Promise(r=>done=r);}});s.read(frame);s.open();s.move(1);s.move(0);
 const pending=s.confirm();assert.equal(await s.confirm(),false);assert.equal(s.cancel(),false);assert.equal(calls.length,1);
 s.read({...frame,roomKey:'new'});done(true);assert.equal(await pending,false);assert.equal(s.state.phase,'idle');assert.equal(s.state.offset,0);
});
test('failed preparation is recoverable and does not reuse the previous movement',async()=>{
 const s=new EyeContactSession({prepare:async()=>{throw Error('draft_changed');}});s.read(frame);s.open();s.move(1);
 assert.equal(await s.confirm(),false);assert.equal(s.state.failed,true);assert.equal(s.state.phase,'preview');assert.equal(await s.confirm(),false);
 s.move(1);assert.equal(s.state.failed,false);
});
test('eye boundaries keep history, action and published position consistent on both sides',()=>{
 for(const sign of [-1,1])for(const [value,position]of [[.149999,'center'],[.15,'center'],[.150001,'turning'],[.549999,'turning'],[.55,'away'],[.550001,'away']]){
  let shown;const s=new EyeContactSession({show:state=>{shown=state;}});s.read(frame);s.open();s.move(sign*value);
  assert.equal(classifyEyeOffset(sign*value),position);assert.equal(shown.position,position);
  assert.equal(s.state.avoided,position==='away');assert.equal(shown.action,position==='away'?'*슬쩍 시선을 피한다.*':'');
  s.move(sign);s.move(sign*value);assert.equal(s.state.returned,position==='center');
  assert.equal(shown.action,position==='center'?'*잠시 시선을 피했다가 다시 눈을 맞춘다.*':position==='away'?'*슬쩍 시선을 피한다.*':'');
 }
});
test('eye view displays the published classification without recomputing policy',t=>{
 const previous=globalThis.document;globalThis.document={body:{dataset:{}}};t.after(()=>{globalThis.document=previous;});
 const element=()=>({dataset:{},setAttribute(name,value){this[name]=value;}});
 const view=Object.assign(Object.create(EyeContactView.prototype),{surface:element(),sheet:{...element(),querySelectorAll:()=>[]},launch:element(),confirm:element(),cancel:element(),note:element(),root:element(),showLook:()=>{}});
 for(const [position,label]of [['away','시선을 피한 상태'],['center','마주 본 상태'],['turning','시선을 돌리는 중']]){
  view.render({phase:'preview',available:true,offset:0,position,action:'',avoided:false,returned:false});
  assert.equal(view.surface['aria-valuetext'],label);
 }
});
