import test from 'node:test';
import assert from 'node:assert/strict';
import api from './composer.js';
import storyAPI from './story.js';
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
 const send={disabled:true,getClientRects:()=>[{}],click:()=>{clicked++;input.value='';send.disabled=true;}};
 input.closest=()=>({querySelector:()=>send});
 const doc={visibilityState:'visible',querySelector:()=>input,querySelectorAll:()=>[],defaultView:{HTMLTextAreaElement:Textarea,InputEvent:class{},requestAnimationFrame:cb=>cb()}};
 return {input,send,doc,adapter:new Composer(doc,{},()=>key),changeRoom:()=>{key='room-b';},clicks:()=>clicked,events:()=>inputEvents};
}
function choiceFixture(t){
 const f=fixture(),originalStory=globalThis.ZetaStory;
 globalThis.ZetaStory=storyAPI;
 t.after(()=>{if(originalStory===undefined)delete globalThis.ZetaStory;else globalThis.ZetaStory=originalStory;});
 let directClicks=0,backClicks=0,choiceMode=true,controlsLoading=false,atLatest=true;
 const buttons=[];
 let rows=[];
 const words=textContent=>({nodeType:3,textContent});
 const element=(tagName,...childNodes)=>({nodeType:1,tagName,childNodes});
 const direct={textContent:'직접 입력',getClientRects:()=>[{}],click(){directClicks++;choiceMode=false;}};
 const back={getClientRects:()=>[{}],click(){backClicks++;choiceMode=true;}};
 const card=(children,visible=true)=>{
  const choice={getClientRects:()=>visible?[{}]:[],querySelector:selector=>selector==='.chat'?element('DIV',...children):null,
   click(){assert.fail('a native choice can send immediately');}};
  buttons.push(choice);
  return {parentElement:{querySelector:selector=>selector.startsWith(':scope > button')?choice:null}};
 };
 const cards=[card([element('P',element('EM',words('고개를 끄덕인다.')),words(' 안녕.')),element('P',words('천천히 이야기해.'))]),
  card([element('P',words('반가워.'))]),card([element('P',words('숨겨진 선택지'))],false)];
 const dock={querySelectorAll:selector=>choiceMode&&!controlsLoading?(selector.includes('Edit choice')?cards:[direct]):[],
  querySelector:selector=>!choiceMode&&selector.includes('Back to choices')?back:null};
 const log={querySelector:()=>null,querySelectorAll:selector=>{
  if(selector==='[data-index][data-key]')return rows;
  if(selector.startsWith('[data-key^='))return rows.filter(row=>/^(message-|local-reply-)/.test(row.getAttribute('data-key')));
  return [];
 }};
 f.doc.querySelector=selector=>{
  if(selector.startsWith('textarea'))return choiceMode||controlsLoading?null:f.input;
  if(selector.includes('chat-bottom-dock'))return dock;
  if(selector==='[aria-label="Chat messages"]')return log;
  if(selector==='button[aria-label="Scroll to latest messages"]'&&!atLatest)return {getClientRects:()=>[{}]};
  return null;
 };
 return {...f,direct,back,buttons,setAtLatest:value=>{atLatest=value;},clearCards:()=>{cards.length=0;},showChoices:()=>{choiceMode=true;},
  setMessages:messages=>{
   rows=messages.map(([key,text,user,index],position)=>{
    const chat={...element('DIV',element('P',words(text))),textContent:text,closest:selector=>selector==='.bg-bubble-user'&&user};
    const row={getAttribute:name=>name==='data-key'?key:name==='data-index'?String(index??position):null,querySelector:()=>null,
     querySelectorAll:selector=>selector.startsWith('.chat')?[chat]:[]};
    chat.parentElement=row;
    return row;
   });
  },
  setControlsLoading:loading=>{controlsLoading=loading;},directClicks:()=>directClicks,backClicks:()=>backClicks};
}
function openingFixture(t){
 const f=fixture(),prior=globalThis.ZetaStory;
 const opening={atStart:true,story:[],order:['message-intro','divider']};
 globalThis.ZetaStory={readStory:()=>opening.story,readMessageOrder:()=>opening.order,
  readRoomOpening:()=>({atStart:opening.atStart,backdrop:null})};
 t.after(()=>{if(prior===undefined)delete globalThis.ZetaStory;else globalThis.ZetaStory=prior;});
 f.send.disabled=false;
 return {...f,opening,request:{key:'room-a'}};
}

test('a fresh room starts once with the native control without staging an empty draft',async t=>{
 const f=openingFixture(t),{opening,request}=f;
 assert.equal(f.adapter.context().canStart,true);
 assert.equal(f.adapter.context().canSend,false);
 f.input.value='아직 쓰고 있는 첫 대사';
 await assert.rejects(f.adapter.startOpening(request),{code:'draft_changed'});
 assert.equal(f.input.value,'아직 쓰고 있는 첫 대사');
 f.input.value='';
 f.doc.visibilityState='hidden';
 await assert.rejects(f.adapter.startOpening(request),{code:'inactive_tab'});
 f.doc.visibilityState='visible';
 opening.atStart=false;
 await assert.rejects(f.adapter.startOpening(request),{code:'opening_changed'});
 await assert.rejects(f.adapter.startOpening({key:'another-room'}),{code:'room_changed'});
 assert.equal(f.clicks(),0);
 opening.atStart=true;
 const opened=await f.adapter.startOpening(request);
 assert.equal(opened.canStart,false);
 await assert.rejects(f.adapter.startOpening(request),{code:'busy'});
 opening.atStart=false;
 opening.order=[...opening.order,'message-first-answer'];
 opening.story=[{messageId:'message-first-answer',kind:'speech',text:'첫 답변'}];
 assert.equal(f.adapter.context().canStart,false);
 opening.atStart=true;
 opening.order=['message-new-intro','divider'];opening.story=[];
 f.send.disabled=false;
 assert.equal(f.adapter.context().canStart,true);
 assert.equal(f.clicks(),1);
 assert.equal(f.events(),0);
});

test('an ignored native opening click lets the user retry without sending a duplicate',async t=>{
 t.mock.timers.enable({apis:['setTimeout','Date']});
 const f=openingFixture(t),nativeClick=f.send.click;
 let attempts=0;
 f.send.click=()=>{if(++attempts===2)nativeClick();};

 const rejected=assert.rejects(f.adapter.startOpening(f.request),{code:'opening_unconfirmed'});
 await assert.rejects(f.adapter.startOpening(f.request),{code:'busy'});
 assert.equal(attempts,1);
 t.mock.timers.tick(1000);
 await rejected;
 assert.equal(f.adapter.context().canStart,true);
 assert.equal(attempts,1);

 const accepted=await f.adapter.startOpening(f.request);
 assert.equal(accepted.canStart,false);
 await assert.rejects(f.adapter.startOpening(f.request),{code:'busy'});
 assert.equal(attempts,2);
 assert.equal(f.clicks(),1);
 assert.equal(f.events(),0);
});

test('the opening stays locked while Zeta is busy and unlocks if the original composer returns empty',async t=>{
 t.mock.timers.enable({apis:['Date']});
 const f=openingFixture(t);
 assert.equal((await f.adapter.startOpening(f.request)).canStart,false);
 t.mock.timers.tick(3000);
 assert.equal(f.adapter.context().canStart,false);

 f.send.disabled=false;
 assert.equal(f.adapter.context().canStart,false);
 t.mock.timers.tick(1000);
 assert.equal(f.adapter.context().canStart,true);
 assert.equal(f.clicks(),1);
});

test('a choice-only chat connects and preserves action emphasis, paragraphs and display order',t=>{
 const f=choiceFixture(t),context=f.adapter.context();
 assert.equal(context.editable,false);assert.equal(context.directEntry,true);assert.equal(context.canSend,false);
 assert.deepEqual(context.choices,[{text:'*고개를 끄덕인다.* 안녕.\n\n천천히 이야기해.',parts:[
  {kind:'narration',text:'고개를 끄덕인다.'},{kind:'speech',text:' 안녕.'},{kind:'speech',text:'\n\n'},{kind:'speech',text:'천천히 이야기해.'}
 ]},{text:'반가워.',parts:[{kind:'speech',text:'반가워.'}]}]);
 f.clearCards();
 assert.deepEqual(f.adapter.context().choices,[]);
 assert.equal(f.adapter.context().directEntry,true);
 assert.equal(f.directClicks(),0);assert.equal(f.clicks(),0);
});
test('an explicit send can stage a choice through direct input and return to native choices',async t=>{
 const f=choiceFixture(t),text=f.adapter.context().choices[0].text;
 const {draft,directEntry}=await f.adapter.stage({key:'room-a',text,expected:'',id:'choice'});
 assert.equal(draft,text);assert.equal(directEntry,false);assert.equal(f.directClicks(),1);assert.equal(f.clicks(),0);
 const reply=await f.adapter.send({key:'room-a',text,id:'choice'});
 assert.equal(f.clicks(),1);assert.equal(reply.directEntry,true);assert.equal(f.backClicks(),1);
});
test('one native choice click sends the current suggestion without opening or overwriting direct input',async t=>{
 const f=choiceFixture(t);
 const turn=['message-turn','어떤 대답을 할까?'];
 f.setMessages([['message-older','지난 대화'],turn]);
 const [first,second]=f.adapter.context().choices;
 const request={key:'room-a',text:second.text,index:1,turnId:'message-turn'};
 f.input.value='원래 제타 입력창에 남아 있던 글';
 let clicks=0;
 f.buttons[1].click=()=>{
  clicks++;
  queueMicrotask(()=>{
   f.setMessages([turn,['message-sent',second.text,true]]);
   f.setControlsLoading(true);
  });
 };
 await assert.rejects(f.adapter.sendChoice({...request,text:first.text}),{code:'choices_changed'});
 await assert.rejects(f.adapter.sendChoice({...request,turnId:'previous-turn'}),{code:'choices_changed'});
 await assert.rejects(f.adapter.sendChoice({...request,key:'room-b'}),{code:'room_changed'});
 f.doc.visibilityState='hidden';
 await assert.rejects(f.adapter.sendChoice(request),{code:'inactive_tab'});
 f.doc.visibilityState='visible';
 assert.equal(clicks,0);
 const pending=f.adapter.sendChoice(request);
 await assert.rejects(f.adapter.sendChoice(request),{code:'busy'});
 const next=await pending;
 assert.equal(next.story.at(-1).messageId,'message-sent');
 assert.equal(clicks,1);
 assert.equal(f.directClicks(),0);
 assert.equal(f.events(),0);
 assert.equal(f.input.value,'원래 제타 입력창에 남아 있던 글');
});
test('a native choice is confirmed when both the turn and sent bubble roll out of the reading preview',async t=>{
 const f=choiceFixture(t);
 const turn=['message-turn','어떻게 할까?'];
 f.setMessages([turn]);
 const request={key:'room-a',text:'반가워.',index:1,turnId:turn[0]};
 let clicks=0;
 f.buttons[1].click=()=>{
  clicks++;
  f.setMessages([turn,['message-sent',request.text,true],['message-reply-1','고개를 들었다.'],
   ['message-reply-2','나도 반가워.'],['message-reply-3','웃음을 지었다.']]);
 };

 const next=await f.adapter.sendChoice(request);
 assert.deepEqual(next.story.map(beat=>beat.messageId),['message-reply-1','message-reply-2','message-reply-3']);
 assert.equal(clicks,1);
});
test('a native choice waits for a sent bubble that appears after the initial confirmation checks',async t=>{
 const f=choiceFixture(t);
 const turn=['message-turn','어떻게 할까?'];
 f.setMessages([turn]);
 const request={key:'room-a',text:'반가워.',index:1,turnId:turn[0]};
 let clicks=0;
 f.buttons[1].click=()=>{
  clicks++;
  const delayed=setTimeout(()=>f.setMessages([turn,['message-sent',request.text,true]]),2100);
  t.after(()=>clearTimeout(delayed));
 };

 const next=await f.adapter.sendChoice(request);
 assert.equal(next.story.at(-1).messageId,'message-sent');
 assert.equal(clicks,1);
});
test('a native choice waits for its matching saved user bubble',async t=>{
 const f=choiceFixture(t);
 const turn=['message-turn','어떻게 할까?'];
 const request={key:'room-a',text:'반가워.',index:1,turnId:turn[0]};
 f.setMessages([turn,['optimistic-draft','',true]]);
 f.buttons[1].click=()=>f.setMessages([
  turn,['message-different','다른 선택지',true],['optimistic-draft',request.text,true]
 ]);

 const pending=f.adapter.sendChoice(request);
 const state=await Promise.race([
  pending.then(()=> 'confirmed'),
  new Promise(resolve=>setTimeout(()=>resolve('waiting'),40))
 ]);
 assert.equal(state,'waiting');
 f.setMessages([turn,['message-saved',request.text,true]]);
 const next=await pending;
 assert.equal(next.story.at(-1).messageId,'message-saved');
});
test('a native choice confirms newer saved text even after the selected turn unmounts',async t=>{
 const f=choiceFixture(t);
 const turn=['message-turn','어떻게 할까?',false,37];
 f.setMessages([turn]);
 const request={key:'room-a',text:f.adapter.context().choices[0].text,index:0,turnId:turn[0]};
 let clicks=0;
 f.buttons[0].click=()=>{
  clicks++;
  f.setMessages([
   ['message-sent','고개를 끄덕인다. 안녕.\n천천히 이야기해.',true,38],
   ['message-answer','대답이 도착했다.',false,39]
  ]);
 };

 const next=await f.adapter.sendChoice(request);
 assert.deepEqual(next.story.map(beat=>beat.messageId),['message-sent','message-answer']);
 assert.equal(clicks,1);
});
for(const [turnChange,turnKey] of [['keeps its temporary key','local-reply-turn'],['gets a saved key','message-turn']]){
 test(`a native choice is confirmed after a local reply that ${turnChange}`,async t=>{
  const f=choiceFixture(t);
  const turn=['local-reply-turn','어떻게 할까?',false,41];
  f.setMessages([turn]);
  const request={key:'room-a',text:'반가워.',index:1,turnId:turn[0]};
  let clicks=0;
  f.buttons[1].click=()=>{
   clicks++;
   f.setMessages([
    [turnKey,turn[1],false,41],['message-sent',request.text,true,42],['message-reply','다음 장면',false,43]
   ]);
  };

  const next=await f.adapter.sendChoice(request);
  assert.deepEqual(next.story.map(beat=>beat.messageId),[turnKey,'message-sent','message-reply']);
  assert.equal(clicks,1);
 });
}
for(const [windowChange,retainEarlierRow] of [['replaces all visible rows',false],['retains an earlier row',true]]){
 test(`earlier history cannot confirm a native choice when the new window ${windowChange}`,async t=>{
  const f=choiceFixture(t);
  const earlier=['message-earlier-turn','지난 대화'];
  f.setMessages([earlier,['message-turn','어떻게 할까?',false,20]]);
  const request={key:'room-a',text:'반가워.',index:1,turnId:'message-turn'};
  let clicks=0;
  f.buttons[1].click=()=>{
   clicks++;
   if(retainEarlierRow)f.setAtLatest(false);
   const index=retainEarlierRow?21:19;
   f.setMessages([...(retainEarlierRow?[earlier]:[]),['message-historical-user',request.text,true,index]]);
  };
  await assert.rejects(f.adapter.sendChoice(request),{code:'send_unconfirmed'});
  assert.equal(clicks,1);
 });
}
test('a rolled-back optimistic choice stays unconfirmed and cannot send twice',async t=>{
 const f=choiceFixture(t);
 const turn=['message-turn','어떻게 할까?'];
 f.setMessages([turn]);
 const request={key:'room-a',text:'반가워.',index:1,turnId:turn[0]};
 let clicks=0;
 f.buttons[1].click=()=>{
  clicks++;
  f.setMessages([turn,['local-reply-pending',request.text,true]]);
  const rollback=setTimeout(()=>f.setMessages([turn]),40);
  t.after(()=>clearTimeout(rollback));
 };
 await assert.rejects(f.adapter.sendChoice(request),{code:'send_unconfirmed'});
 await assert.rejects(f.adapter.sendChoice(request),{code:'busy'});
 assert.equal(clicks,1);
 assert.equal(f.directClicks(),0);
});
test('direct entry preserves a native draft and stops when the room changes while opening it',async t=>{
 const f=choiceFixture(t),request={key:'room-a',text:'선택한 답장',expected:'',id:'choice'};
 f.input.value='제타에 남긴 글';
 await assert.rejects(f.adapter.stage(request),{code:'draft_changed'});
 assert.equal(f.input.value,'제타에 남긴 글');assert.equal(f.events(),0);
 f.showChoices();
 const open=f.direct.click;
 f.direct.click=()=>{open();f.changeRoom();};
 await assert.rejects(f.adapter.stage(request),{code:'room_changed'});
 assert.equal(f.input.value,'제타에 남긴 글');assert.equal(f.clicks(),0);
});
test('an unconfirmed send keeps direct input open with the draft intact',async t=>{
 const f=choiceFixture(t),request={key:'room-a',text:'선택한 답장',expected:'',id:'choice'};
 f.send.click=()=>{};
 await f.adapter.stage(request);
 await assert.rejects(f.adapter.send(request),{code:'send_unconfirmed'});
 assert.equal(f.input.value,request.text);assert.equal(f.backClicks(),0);
});
test('a confirmed send and its following poll stay connected while Zeta mounts the next controls',async t=>{
 const f=choiceFixture(t),request={key:'room-a',text:'선택한 답장',expected:'',id:'choice'};
 await f.adapter.stage(request);
 const send=f.send.click;
 f.send.click=()=>{send();f.showChoices();f.setControlsLoading(true);};
 const waiting=await f.adapter.send(request);
 const poll=f.adapter.context();
 for(const context of [waiting,poll]){
  assert.equal(context.key,'room-a');assert.equal(context.editable,false);
  assert.equal(context.canSend,false);assert.equal(context.draftKnown,false);
 }
 f.setControlsLoading(false);
 assert.equal(f.adapter.context().choices.length,2);assert.equal(f.clicks(),1);assert.equal(f.backClicks(),0);
});
test('automatic return to choices can briefly hide both native reply controls',async t=>{
 const f=choiceFixture(t),request={key:'room-a',text:'선택한 답장',expected:'',id:'choice'};
 await f.adapter.stage(request);
 const back=f.back.click;
 f.back.click=()=>{back();f.setControlsLoading(true);};
 const waiting=await f.adapter.send(request);
 assert.equal(waiting.editable,false);assert.equal(f.adapter.context().canSend,false);
 f.setControlsLoading(false);
 assert.equal(f.adapter.context().choices.length,2);assert.equal(f.clicks(),1);assert.equal(f.backClicks(),1);
});
test('switching tabs while direct input opens cannot write over the original native draft',async t=>{
 const f=choiceFixture(t),request={key:'room-a',text:'선택한 답장',expected:'',id:'choice'};
 const open=f.direct.click;
 f.direct.click=()=>{open();f.doc.visibilityState='hidden';};
 await assert.rejects(f.adapter.stage(request),{code:'inactive_tab'});
 assert.equal(f.events(),0);assert.equal(f.clicks(),0);assert.equal(f.input.value,'');
});
test('stage rejects a remounted native input that did not receive the draft',async t=>{
 const f=choiceFixture(t),request={key:'room-a',text:'선택한 답장',expected:'',id:'choice'};
 const query=f.doc.querySelector;
 const replacement={...f.input,value:'교체된 입력창',closest:f.input.closest};
 const dispatch=f.input.dispatchEvent;
 f.input.dispatchEvent=()=>{dispatch();f.doc.querySelector=selector=>selector.startsWith('textarea')?replacement:query(selector);};
 await assert.rejects(f.adapter.stage(request),{code:'write_rejected'});
 assert.equal(replacement.value,'교체된 입력창');assert.equal(f.clicks(),0);
});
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
test('the player portrait from a chat profile reaches the reply and user lines without becoming a conversation target',t=>{
 const f=choiceFixture(t);
 const makeMessage=(id,name,src,user)=>{
  const avatar={getAttribute:attr=>attr==='alt'?name:src};
  const bubble={nodeType:1,tagName:'DIV',childNodes:[{nodeType:3,textContent:'안녕.'}],
   closest:selector=>user&&selector==='.bg-bubble-user',parentElement:{querySelector:()=>avatar}};
  const message={getAttribute:()=>id,querySelectorAll:()=>[bubble]};
  bubble.parentElement.parentElement=message;
  return {avatar,message};
 };
 const player=makeMessage('message-user','나','https://image.zeta-ai.io/user-plot-chat-profile-image/player.png?w=64',true);
 const character=makeMessage('message-character','하루','https://image.zeta-ai.io/profile-image/character.png?w=64',false);
 const query=f.doc.querySelector;
 f.doc.querySelector=selector=>selector==='[aria-label="Chat messages"]'
  ?{querySelectorAll:()=>[player.message,character.message]}:query(selector);
 f.doc.querySelectorAll=()=>[player.avatar,character.avatar];

 const context=f.adapter.context();
 const url='https://image.zeta-ai.io/user-plot-chat-profile-image/player.png?w=768';
 assert.equal(context.directEntry,true);
 assert.deepEqual(context.player,{name:'나',url});
 assert.equal(context.story.find(beat=>beat.kind==='user').avatar,url);
 assert.equal(context.preferredAvatar,'https://image.zeta-ai.io/profile-image/character.png?w=768');
 assert.deepEqual(context.avatars,[{name:'하루',url:context.preferredAvatar}]);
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

test('fullscreen repairs a missing top-frame listener and hands off edits made during reconnection',async()=>{
 const tab={id:15,url:'https://zeta-ai.io/ko/rooms/first'};
 const files=['src/scene/overlay.js','src/app/content.js'];
 const calls=[];
 let attached=false;
 let draft='연결 전 초안';
 const link=new ZetaLink({
  tabs:{query:async()=>[tab],async sendMessage(id,message,options){
   calls.push(message.type);
   assert.equal(id,tab.id);
   if(message.type==='context'){
    assert.equal(options,undefined);
    return {ok:true,context:{key:'frame:first'}};
   }
   assert.deepEqual(options,{frameId:0});
   if(!attached)throw new Error('Could not establish connection. Receiving end does not exist.');
   if(message.type==='room-location')return {ok:true,context:{url:tab.url}};
   assert.equal(message.key,'frame:first');
   return {ok:true,context:message.state||null};
  }},
  runtime:{getManifest:()=>({content_scripts:[{js:files}]})},
  scripting:{async executeScript(options){
   calls.push('inject');
   assert.deepEqual(options,{target:{tabId:tab.id,frameIds:[0]},files});
   draft='연결을 기다리며 고친 초안';
   attached=true;
  }}
 });
 const binding=await link.context();
 const state=()=>({position:{sourceId:'message:0:0',offset:0},draft:{text:draft,base:''}});
 assert.deepEqual(await link.openScene(binding,state),state());
 assert.equal(draft,'연결을 기다리며 고친 초안');
 await link.bound(binding,{type:'scene-handoff'});
 assert.deepEqual(calls,['context','room-location','inject','room-location','context','open-scene','scene-handoff']);
});

test('fullscreen recovery does not open a scene after the selected room changes',async()=>{
 const first={id:15,url:'https://zeta-ai.io/ko/rooms/first'};
 let active=first,opens=0;
 const link=new ZetaLink({
  tabs:{query:async()=>[active],async sendMessage(){opens++;return undefined;}},
  runtime:{getManifest:()=>({content_scripts:[{js:['src/app/content.js']}]})},
  scripting:{async executeScript(){active={...active,url:'https://zeta-ai.io/ko/rooms/second'};}}
 });
 await assert.rejects(link.openScene({tabId:first.id,url:first.url,context:{key:'frame:first'}},()=>({})),{code:'room_changed'});
 assert.equal(opens,1);
});

test('fullscreen rejects a replaced chat frame even when the tab and room URL did not change',async()=>{
 const tab={id:15,url:'https://zeta-ai.io/ko/rooms/first'};
 const requests=[];
 const link=new ZetaLink({tabs:{query:async()=>[tab],async sendMessage(_,message){
  requests.push(message.type);
  if(message.type==='room-location')return {ok:true,context:{url:tab.url}};
  return {ok:true,context:{key:'frame:replacement'}};
 }}});
 const binding={tabId:tab.id,url:tab.url,context:{key:'frame:original'}};
 await assert.rejects(link.openScene(binding,()=>assert.fail('a replaced room cannot transfer state')),{code:'room_changed'});
 assert.deepEqual(requests,['room-location','context']);
});

test('fullscreen does not repeat a mount request when its acknowledgement is lost',async()=>{
 const tab={id:15,url:'https://zeta-ai.io/ko/rooms/first'};
 let mounts=0,injections=0;
 const link=new ZetaLink({
  tabs:{query:async()=>[tab],async sendMessage(_,message){
   if(message.type==='room-location')return {ok:true,context:{url:tab.url}};
   if(message.type==='context')return {ok:true,context:{key:'frame:first'}};
   mounts++;
   throw new Error('The message port closed before a response was received.');
  }},
  runtime:{getManifest:()=>({content_scripts:[{js:['src/app/content.js']}]})},
  scripting:{async executeScript(){injections++;}}
 });
 const binding={tabId:tab.id,url:tab.url,context:{key:'frame:first'}};
 await assert.rejects(link.openScene(binding,()=>({})),{code:'no_connection'});
 assert.equal(mounts,1);
 assert.equal(injections,0);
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

test('opening profiles remain distinct, reject changed cards and select without sending', async t => {
 const f=openingFixture(t);
 const query=f.doc.querySelector;
 let ready=false,selected=-1;
 f.doc.querySelector=selector=>ready&&selector.startsWith('textarea')?query(selector):null;
 const cards=[0,1].map(index=>({
  name:'같은 이름',description:'같은 소개',
  avatar:`https://image.zeta-ai.io/user-plot-chat-profile-image/${index}.png`,
  button:{
   disabled:false,getAttribute:()=>null,
   click(){selected=index;ready=true;}
  }
 }));
 globalThis.ZetaStory.readOpeningProfiles=()=>ready?null:{cards};
 const initial=f.adapter.context();
 assert.equal(initial.profileRequired,true);
 assert.equal(initial.canStart,false);
 assert.equal(initial.editable,false);
 const [first,second]=initial.openingProfiles;
 assert.notEqual(first.token,second.token);
 assert.equal(f.adapter.context().openingProfiles[1].token,second.token);
 assert.equal(new URL(second.url).searchParams.get('w'),'480');
 await assert.rejects(f.adapter.selectOpeningProfile({key:'room-b',token:second.token}),{code:'room_changed'});
 cards[1]={...cards[1],avatar:'https://image.zeta-ai.io/user-plot-chat-profile-image/replaced.png'};
 await assert.rejects(f.adapter.selectOpeningProfile({...f.request,token:second.token}),{code:'profiles_changed'});
 assert.equal(selected,-1);
 const current=f.adapter.context().openingProfiles[1];
 const choosing=f.adapter.selectOpeningProfile({...f.request,token:current.token});
 await assert.rejects(f.adapter.selectOpeningProfile({...f.request,token:current.token}),{code:'busy'});
 const confirmed=await choosing;
 assert.equal(selected,1);
 assert.equal(confirmed.profileRequired,false);
 assert.equal(confirmed.canStart,true);
 assert.equal(f.clicks(),0);
 await assert.rejects(f.adapter.selectOpeningProfile({...f.request,token:current.token}),{code:'profiles_changed'});
 assert.equal(f.clicks(),0);
});

test('an in-flight profile selection cannot confirm in a different room', async t => {
 const f=openingFixture(t);
 f.adapter.settle=async()=>f.changeRoom();
 globalThis.ZetaStory.readOpeningProfiles=()=>({cards:[card]});
 const card={name:'프로필',description:'',avatar:'',button:{disabled:false,getAttribute:()=>null,click(){}}};
 const [{token}]=f.adapter.context().openingProfiles;
 await assert.rejects(f.adapter.selectOpeningProfile({...f.request,token}),{code:'room_changed'});
 assert.equal(f.clicks(),0);
});

test('opening profile details, create and edit use only the requested native controls',async t=>{
 const f=openingFixture(t);
 const clicks=[];
 const control=label=>({isConnected:true,disabled:false,getAttribute:()=>null,click(){clicks.push(label);}});
 const detailsButton=control('details'),create=control('create'),edit=control('edit'),button=control('select');
 const card={name:'새 캐릭터',description:'역할',button,edit,detailsButton,custom:true};
 globalThis.ZetaStory.readOpeningProfiles=()=>({cards:[card],create});
 globalThis.ZetaStory.readProfileDetails=entry=>entry.button===button?'설명\n최근 사건':'';
 const context=f.adapter.context();
 const [profile]=context.openingProfiles;
 assert.equal(context.canCreateOpeningProfile,true);
 assert.equal(profile.custom,true);
 assert.equal(profile.canEdit,true);
 assert.equal(profile.canReadDetails,true);
 await assert.rejects(f.adapter.openingProfileDetails({...f.request,token:'stale'}),{code:'profiles_changed'});
 await assert.rejects(f.adapter.openingProfileDetails({...f.request,key:'other',token:profile.token}),{code:'room_changed'});
 assert.deepEqual(await f.adapter.openingProfileDetails({...f.request,token:profile.token}),{details:'설명\n최근 사건'});
 assert.deepEqual(f.adapter.openOpeningProfileEditor({...f.request,token:null}),{});
 assert.deepEqual(f.adapter.openOpeningProfileEditor({...f.request,token:profile.token}),{});
 assert.deepEqual(clicks,['details','details','create','edit']);
 assert.equal(f.clicks(),0);
});
