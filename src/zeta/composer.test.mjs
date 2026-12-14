import test from 'node:test';
import assert from 'node:assert/strict';
import api from './composer.js';
import {ZetaLink,isZetaRoom,targetedAction} from './link.mjs';
const {mergeAction,contextKey,imageURL,Composer}=api;
const action='*볼을 손바닥으로 살며시 받쳐 준다.*';
test('preparing preserves whitespace and multiline dialogue, deduplicates whole actions, and never truncates',()=>{
 const draft='  많이 힘들었어?\n천천히 이야기해.  ';
 assert.equal(mergeAction(draft,action),action+'\n'+draft);
 assert.equal(mergeAction(action+'\r\n'+draft,action),action+'\r\n'+draft);
 assert.throws(()=>mergeAction(draft,action,30),{code:'too_long'});
});
test('only Zeta room origins and actual Zeta-hosted scene contexts are accepted',()=>{
 assert.ok(isZetaRoom('https://zeta-ai.io/ko/rooms/example'));assert.equal(isZetaRoom('https://zeta-ai.io.evil.test/ko/rooms/example'),false);
 assert.equal(contextKey({origin:'https://frame.pingpong.ai',hash:'#run=abc&host=https%3A%2F%2Fzeta-ai.io'}),'frame:abc');
 assert.equal(contextKey({origin:'https://frame.pingpong.ai',hash:'#run=abc&host=https://other.test'}),null);
 assert.equal(contextKey({origin:'https://zeta-ai.io',pathname:'/ko/plots/example/profile'}),null);
 assert.equal(imageURL('https://other.test/profile-image/a.png'),null);
 assert.equal(new URL(imageURL('https://image.zeta-ai.io/profile-image/a.png?w=64')).searchParams.get('w'),'768');
});
test('multi-character action names target the selected character without asserting their response',()=>{
 assert.equal(targetedAction(action,'lean','하루'),'*하루의 볼을 손바닥으로 살며시 받쳐 준다.*');
 assert.equal(targetedAction(action,'lean',''),action);
});
function fixture(){
 let value='',tracked='',key='room-a',clicked=0,inputEvents=0;
 class Textarea{get value(){return value;}set value(v){value=v;}}
 const input=new Textarea();Object.defineProperty(input,'value',{get:()=>value,set:v=>{value=v;tracked=v;}});
 Object.assign(input,{maxLength:5000,isConnected:true,disabled:false,readOnly:false,getClientRects:()=>[{}],dispatchEvent:()=>{inputEvents++;if(value!==tracked){tracked=value;send.disabled=!value.trim();}}});
 const send={disabled:true,click:()=>{clicked++;input.value='';send.disabled=true;}};
 input.closest=()=>({querySelector:()=>send});
 const doc={visibilityState:'visible',querySelector:()=>input,querySelectorAll:()=>[],defaultView:{HTMLTextAreaElement:Textarea,InputEvent:class{},requestAnimationFrame:cb=>cb()}};
 return {input,send,doc,adapter:new Composer(doc,{},()=>key),changeRoom:()=>{key='room-b';},clicks:()=>clicked,events:()=>inputEvents};
}
test('the preferred avatar belongs to a character reply even when the player first appeared later',()=>{
 const f=fixture();
 const character='https://image.zeta-ai.io/profile-image/character';
 const player='https://image.zeta-ai.io/profile-image/player';
 const img=(alt,src)=>({getAttribute:key=>key==='alt'?alt:src});
 f.doc.querySelectorAll=()=>[img('하루',character),img('나',player),img('하루',character)];
 const originalStory=globalThis.ZetaStory;
 globalThis.ZetaStory={readPlayer:()=>({name:'나',avatar:player}),readStory:()=>[
  {kind:'speech',actor:'하루',avatar:character},
  {kind:'user',speaker:'나',avatar:player},
  {kind:'narration',actor:'하루',avatar:character},
  {kind:'user',speaker:'나',avatar:player}
 ]};
 try{
  const context=f.adapter.context();
  assert.deepEqual(context.avatars.map(avatar=>avatar.name),['하루','나']);
  assert.equal(context.preferredAvatar,imageURL(character));
  assert.deepEqual(context.player,{name:'나',url:imageURL(player)});
  globalThis.ZetaStory.readPlayer=()=>({name:'나',avatar:'https://other.test/profile-image/player'});
  assert.deepEqual(f.adapter.context().player,{name:'나',url:''});
 }finally{
  if(originalStory===undefined)delete globalThis.ZetaStory;
  else globalThis.ZetaStory=originalStory;
 }
});
test('native setter plus input event updates a controlled composer and preserves its draft',async()=>{
 const f=fixture();f.input.value='今の話の続き';
 const context=await f.adapter.prepare({key:'room-a',action,id:'one'});
 assert.equal(context.draft,action+'\n今の話の続き');assert.equal(f.events(),1);assert.equal(context.canSend,true);assert.equal(f.clicks(),0);
});
test('double send clicks on one prepared request submit at most once',async()=>{
 const f=fixture();const context=await f.adapter.prepare({key:'room-a',action,id:'one'});
 const results=await Promise.allSettled([f.adapter.send({key:'room-a',text:context.draft,id:'one'}),f.adapter.send({key:'room-a',text:context.draft,id:'one'})]);
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.equal(f.clicks(),1);
});
test('a changed native draft or room is never overwritten or sent',async()=>{
 const f=fixture();await f.adapter.prepare({key:'room-a',action,id:'one'});f.input.value='사용자가 고친 문장';
 await assert.rejects(f.adapter.send({key:'room-a',text:action,id:'one'}),{code:'draft_changed'});
 f.changeRoom();await assert.rejects(f.adapter.send({key:'room-a',text:f.input.value,id:'one'}),{code:'room_changed'});
 assert.equal(f.clicks(),0);assert.equal(f.input.value,'사용자가 고친 문장');
});
test('disabled or hidden composers cannot send and missing request IDs cannot alter a draft',async()=>{
 const f=fixture();f.input.value='보존';await assert.rejects(f.adapter.prepare({key:'room-a',action}),{code:'invalid_id'});assert.equal(f.input.value,'보존');
 await f.adapter.prepare({key:'room-a',action,id:'one'});f.send.disabled=true;
 await assert.rejects(f.adapter.send({key:'room-a',text:f.input.value,id:'one'}),{code:'busy'});
 f.send.disabled=false;f.doc.visibilityState='hidden';await assert.rejects(f.adapter.send({key:'room-a',text:f.input.value,id:'one'}),{code:'inactive_tab'});assert.equal(f.clicks(),0);
});
test('an unconfirmed native click is not automatically repeated',async()=>{
 const f=fixture();let clicks=0;f.send.click=()=>{clicks++;};await f.adapter.prepare({key:'room-a',action,id:'one'});
 await assert.rejects(f.adapter.send({key:'room-a',text:action,id:'one'}),{code:'send_unconfirmed'});
 await assert.rejects(f.adapter.send({key:'room-a',text:action,id:'one'}),{code:'already_sent'});assert.equal(clicks,1);
});
test('a repeated action can be deliberately prepared for a later turn with a fresh ID',async()=>{
 const f=fixture();await f.adapter.prepare({key:'room-a',action,id:'one'});await f.adapter.send({key:'room-a',text:action,id:'one'});
 await f.adapter.prepare({key:'room-a',action,id:'two'});await f.adapter.send({key:'room-a',text:action,id:'two'});assert.equal(f.clicks(),2);
});
test('switching the active tab or room blocks the extension transport before sending',async()=>{
 let calls=0;const link=new ZetaLink({tabs:{query:async()=>[{id:5,url:'https://zeta-ai.io/ko/rooms/new'}],sendMessage:async()=>{calls++;return {ok:true};}}});
 await assert.rejects(link.bound({tabId:5,url:'https://zeta-ai.io/ko/rooms/old',context:{key:'old'}},{type:'send'}),/대화방이 바뀌/);assert.equal(calls,0);
});
test('VN stages a reviewed complete draft without sending and refuses a native edit conflict',async()=>{
 const f=fixture();f.input.value='원래 대사';
 const context=await f.adapter.stage({key:'room-a',text:action+'\n수고했어.',expected:'원래 대사',id:'vn-one'});
 assert.equal(context.draft,action+'\n수고했어.');assert.equal(f.clicks(),0);
 f.input.value='원래 창에서 수정';
 await assert.rejects(f.adapter.stage({key:'room-a',text:'패널 편집',expected:context.draft,id:'vn-two'}),{code:'draft_changed'});
 assert.equal(f.input.value,'원래 창에서 수정');assert.equal(f.clicks(),0);
});
test('VN rejects wrong-room, busy, empty and oversized stages before changing native text',async()=>{
 const f=fixture();f.input.value='보존';
 await assert.rejects(f.adapter.stage({key:'wrong',text:'새 대사',expected:'보존',id:'vn'}),{code:'room_changed'});
 f.input.disabled=true;await assert.rejects(f.adapter.stage({key:'room-a',text:'새 대사',expected:'보존',id:'vn'}),{code:'busy'});f.input.disabled=false;
 for(const [text,code]of[['','invalid_action'],['x'.repeat(5001),'too_long']])await assert.rejects(f.adapter.stage({key:'room-a',text,expected:'보존',id:'vn'}),{code});
 assert.equal(f.input.value,'보존');assert.equal(f.events(),0);
});
test('VN reviewed text sends once using the existing native sender',async()=>{
 const f=fixture();await f.adapter.stage({key:'room-a',text:'조금만 쉬어.',expected:'',id:'vn'});
 await f.adapter.send({key:'room-a',text:'조금만 쉬어.',id:'vn'});
 await assert.rejects(f.adapter.send({key:'room-a',text:'조금만 쉬어.',id:'vn'}),{code:'not_prepared'});assert.equal(f.clicks(),1);
});
test('a scene covering the chat cannot stall stage/send when animation frames stop',async()=>{
 const f=fixture();let cancelled=0;
 f.doc.defaultView.requestAnimationFrame=()=>42;
 f.doc.defaultView.cancelAnimationFrame=()=>cancelled++;
 const staged=await f.adapter.stage({key:'room-a',text:'잠깐 눈을 감아 줄래요?',expected:'',id:'covered'});
 assert.equal(staged.draft,'잠깐 눈을 감아 줄래요?');assert.equal(f.clicks(),0);
 await f.adapter.send({key:'room-a',text:staged.draft,id:'covered'});
 assert.equal(f.clicks(),1);assert.equal(f.input.value,'');assert.equal(cancelled,2);
});
test('bounded settle still preserves a native edit arriving before stage completes',async()=>{
 const f=fixture();f.doc.defaultView.requestAnimationFrame=()=>42;
 const pending=f.adapter.stage({key:'room-a',text:'패널 대사',expected:'',id:'covered-edit'});
 f.input.value='원래 창에서 수정';
 await assert.rejects(pending,{code:'write_rejected'});
 assert.equal(f.input.value,'원래 창에서 수정');assert.equal(f.clicks(),0);
});
test('in-page launch resolves the room from its content script when tabs omits URL without activeTab',async()=>{
 const requests=[];
 const link=new ZetaLink({tabs:{query:async()=>[{id:12}],sendMessage:async(_,request)=>{requests.push(request.type);return {ok:true,context:request.type==='room-location'?{url:'https://zeta-ai.io/ko/rooms/real-room'}:{key:'frame:one',draft:''}};}}});
 const binding=await link.context();assert.equal(binding.tabId,12);assert.equal(binding.url,'https://zeta-ai.io/ko/rooms/real-room');assert.deepEqual(requests,['room-location','context','room-location']);
 const wrong=new ZetaLink({tabs:{query:async()=>[{id:12}],sendMessage:async()=>({ok:true,context:{url:'https://example.com'}})}});
 await assert.rejects(wrong.active(),/제타 대화방/);
 const missing=new ZetaLink({tabs:{query:async()=>[{id:12}],sendMessage:async()=>{throw new Error('Could not establish connection.');}}});
 await assert.rejects(missing.active(),/제타 대화방 탭을 선택/);
});

test('manual reconnection discards work when the room changes in the same tab',async()=>{
 const first={id:12,url:'https://zeta-ai.io/ko/rooms/first'};
 const second={id:12,url:'https://zeta-ai.io/ko/rooms/second'};
 for(const changeAfter of ['request','injection','retry']){
  let active=first;
  const calls=[];
  const link=new ZetaLink({tabs:{
   query:async()=>[active],
   async sendMessage(_,message){
    calls.push(message.type);
    if(calls.includes('inject')){
     active=second;
     return {ok:true,context:{key:'first'}};
    }
    if(changeAfter==='request')active=second;
    throw new Error('Could not establish connection. Receiving end does not exist.');
   }
  },runtime:{getManifest:()=>({content_scripts:[{js:['src/app/content.js']}]})},scripting:{
   async executeScript(){calls.push('inject');if(changeAfter==='injection')active=second;}
  }});
  await assert.rejects(link.context({reconnect:true}),{code:'room_changed'});
  const expected=['context'];
  if(changeAfter!=='request')expected.push('inject');
  if(changeAfter==='retry')expected.push('context');
  assert.deepEqual(calls,expected);
 }
});
