import test from 'node:test';
import assert from 'node:assert/strict';
import {distanceCue,dragDistance,distancePreview,distanceActions} from './interaction-cues.mjs';
import {InteractionSession} from './interaction-session.mjs';
const options={target:'하루',actor:'하루',players:['봄'],participants:['민지']};
test('approach requires an attributed actor and an explicit player recipient',()=>{
 for(const text of ['그는 당신 쪽으로 한 발 다가왔다.','하루는 봄에게 천천히 다가왔다.','당신을 향해 조금 더 다가온다.'])assert.equal(distanceCue({...options,text})?.kind,'approach',text);
 assert.ok(distanceCue({...options,actor:'',text:'하루는 당신 쪽으로 한 발 다가왔다.'}));
 assert.equal(distanceCue({...options,actor:'',text:'그는 당신 쪽으로 한 발 다가왔다.'}),null);
});
test('objects, another recipient, unknown subjects and narrated player actions do not move the character',()=>{
 for(const text of ['그는 진주를 내밀었다.','그는 민지에게 다가왔다.','민지는 당신에게 다가왔다.','봄은 하루에게 다가왔다.','낯선이는 당신에게 다가왔다.','그는 인터폰 쪽으로 다가왔다.','그는 한 발 가까이 다가왔다.'])assert.equal(distanceCue({...options,text}),null,text);
});
test('quotes, past recollection, intent, negation, incomplete and resolved paragraphs are not approach cues',()=>{
 for(const text of ['“그는 당신에게 다가왔다.”','그는 당신에게 다가왔다','어제 그는 당신에게 다가왔다.','그는 당신에게 다가오려 했다.','그는 당신에게 다가오지 않았다.','그는 당신에게 다가왔다면 좋았을 텐데.','그는 당신에게 다가왔다. 그리고 다시 물러섰다.','그는 당신에게 다가왔다?','그는 당신에게 다가왔다.\n이미 손을 잡았다.'])assert.equal(distanceCue({...options,text}),null,text);
});
test('short names are accepted only when unique and names are escaped',()=>{
 assert.ok(distanceCue({target:'김하루',text:'하루는 당신에게 다가왔다.'}));
 assert.equal(distanceCue({target:'김하루',participants:['이하루'],text:'하루는 당신에게 다가왔다.'}),null);
 assert.ok(distanceCue({target:'A+B',text:'A+B는 당신에게 다가왔다.'}));
});
test('distance and drag are bounded, keeping scale uniform and reversible',()=>{
 assert.deepEqual(distancePreview(.45,1),{level:1,scale:1.12});
 assert.equal(distancePreview(0,-100).level,-.8);
 assert.equal(distancePreview(.45,0).scale,1.054);
 assert.equal(dragDistance(100,0,100),1);assert.equal(dragDistance(0,200,100),-1);assert.equal(dragDistance(50,50,0),0);
});
const source={id:'b',messageId:'m',kind:'narration',actor:'하루',text:'그는 당신 쪽으로 한 발 다가왔다.'};
const frame={roomKey:'room',target:'하루',source,beat:source,visibleText:source.text,latestId:'m',revision:'v1',active:true,ready:true};
test('baseline is applied only on the complete visible narration and clears on the next page',()=>{
 const s=new InteractionSession();s.read({...frame,visibleText:'그는'});assert.equal(s.state.baseline,0);
 s.read(frame);assert.equal(s.state.baseline,.45);
 const next={...source,id:'next',kind:'speech',text:'무슨 일이야.'};
 s.read({...frame,beat:next,source:next,visibleText:next.text});assert.equal(s.state.baseline,0);
 s.read(frame);assert.equal(s.state.baseline,.45);
 s.read({...frame,enabled:false});assert.equal(s.state.baseline,0);assert.equal(s.state.available,true);
});
test('preview, polling, neutral release and cancellation never prepare or send input',async()=>{
 const calls=[],shown=[],s=new InteractionSession({show:state=>shown.push(state),prepare:async text=>{calls.push(text);return true;}});
 s.read(frame);assert.equal(s.open(),true);s.move(-1);s.read(frame);assert.equal(s.state.offset,-1);
 assert.ok(shown.at(-1).scale<1);s.move(0);assert.equal(await s.confirm(),false);
 s.move(1);s.cancel();assert.equal(s.state.phase,'idle');assert.equal(s.state.offset,0);assert.equal(s.state.baseline,.45);assert.deepEqual(calls,[]);
});
test('explicit confirm prepares once, disables overlapping confirmation, and restores the baseline',async()=>{
 let done;const calls=[],s=new InteractionSession({prepare:action=>{calls.push(action);return new Promise(resolve=>done=resolve);}});
 s.read(frame);s.open();s.move(-1);const pending=s.confirm();
 assert.equal(s.state.phase,'preparing');assert.equal(await s.confirm(),false);assert.equal(s.cancel(),false);
 done(true);assert.equal(await pending,true);assert.deepEqual(calls,[distanceActions.far]);assert.equal(s.state.phase,'idle');assert.equal(s.state.offset,0);assert.equal(s.state.baseline,.45);
});
test('room, target, page or response revision changes cancel the old preview',()=>{
 for(const change of [{roomKey:'other'},{target:'봄'},{beat:{...source,id:'next'}},{revision:'v2'}]){
  const s=new InteractionSession();s.read(frame);s.open();s.move(1);s.read({...frame,...change});assert.equal(s.state.phase,'idle');assert.equal(s.state.offset,0);
 }
});
test('old responses, user lines, missing images or hidden scenes cannot be entered',()=>{
 for(const change of [{latestId:'new'},{beat:{...source,kind:'user'}},{ready:false},{active:false},{}]){
  const s=new InteractionSession();s.read(Object.keys(change).length?{...frame,...change}:{});assert.equal(s.open(),false);
 }
});
test('a failed prepare stays recoverable without inventing a successful action',async()=>{
 const s=new InteractionSession({prepare:async()=>{throw Error('conflict');}});s.read(frame);s.open();s.move(1);
 assert.equal(await s.confirm(),false);assert.equal(s.state.phase,'preview');assert.equal(s.state.failed,true);assert.equal(s.state.offset,0);
});
test('a late preparation result cannot reopen or move a new room',async()=>{
 let done;const s=new InteractionSession({prepare:()=>new Promise(resolve=>done=resolve)});s.read(frame);s.open();s.move(1);
 const pending=s.confirm();s.read({...frame,roomKey:'other'});done(true);
 assert.equal(await pending,false);assert.equal(s.state.phase,'idle');assert.equal(s.state.offset,0);
});
