import test from 'node:test';
import assert from 'node:assert/strict';
import api from './story.js';
import {Timeline} from '../scene/reading.mjs';
import {NovelView} from '../scene/novel.mjs';
const {runs,readStory,readMessageOrder,readRoomOpening,readPlayer}=api;
const text=value=>({nodeType:3,textContent:value});
const node=(tagName,...childNodes)=>({nodeType:1,tagName,childNodes});
test('mixed narration, speech, breaks and literal markup retain their original order',()=>{
 assert.deepEqual(runs(node('P',node('EM',text('손을 잡는다.')),text('괜찮아?'),node('BR'),text('<script>그대로</script>'),node('EM',text('웃는다.')))),[
  {kind:'narration',text:'손을 잡는다.'},{kind:'speech',text:'괜찮아?\n<script>그대로</script>'},{kind:'narration',text:'웃는다.'}
 ]);
 assert.deepEqual(runs(node('BUTTON',text('메뉴'))),[]);
});

function fixtureMessage(key,lines,user=false,idless=false){
 const img={getAttribute:name=>name==='alt'?(user?'나':'하루'):''};
 const row={querySelector:()=>img};
 const chat={...node('DIV',...lines.map(line=>node('P',text(line)))),closest:()=>user?{}:null,parentElement:row};
 const message={id:idless?'':key,getAttribute:name=>name==='data-key'?key:null,querySelector:()=>null,querySelectorAll:()=>[chat]};
 row.parentElement=message;return message;
}

test('virtualized message keys include the latest ID-less reply once, in chronological order',()=>{
 const old=fixtureMessage('message-old',['오래된 답변']);
 const sent=fixtureMessage('message-sent',['보낸 말'],true);
 const latest=fixtureMessage('message-latest',['새 답변 지문','새 답변 대사'],false,true);
 const keyed=[fixtureMessage('message-outside',['앞에 표시된 대사']),old,sent,latest];
 const doc={querySelector:()=>({querySelectorAll:selector=>selector.startsWith('[data-key')?keyed:[old,sent]})};
 const story=readStory(doc);
 assert.deepEqual(readMessageOrder(doc),['message-outside','message-old','message-sent','message-latest']);
 assert.deepEqual(story.map(b=>b.text),['앞에 표시된 대사','오래된 답변','보낸 말','새 답변 지문','새 답변 대사']);
 assert.equal(story.at(-1).messageId,'message-latest');
 assert.equal(new Set(story.map(b=>b.id)).size,story.length);
});

test('the divider and only a real Zeta intro image identify a room opening and backdrop',()=>{
 const row=key=>({getAttribute:attr=>attr==='data-key'?key:null,querySelectorAll:()=>[]});
 const pic=src=>({getAttribute:()=>src});
 const image='https://image.zeta-ai.io/plot-intro-image/ballroom.webp?w=1440';
 const rows=[row('intro-info'),row('message-intro'),row('player-character-divider')];
 const images=[pic('https://image.zeta-ai.io/profile-image/portrait.webp'),
  pic('https://image.zeta-ai.io.example.org/plot-intro-image/other.webp'),
  pic('https://user:password@image.zeta-ai.io/plot-intro-image/other.webp'),pic(image)];
 const introActions=[];
 const log={scrollTop:0,querySelector:()=>null,
  querySelectorAll:selector=>selector.includes('intro-info')?introActions:selector.startsWith('button')?images:rows};
 const doc={querySelector:()=>log};
 assert.deepEqual(readRoomOpening(doc),{atStart:true,backdrop:image,introKeys:['intro-info','message-intro'],backdropImage:images.at(-1)});
 log.scrollTop=-30;
 assert.deepEqual(readRoomOpening(doc),{atStart:false,backdrop:image,introKeys:['intro-info','message-intro'],backdropImage:images.at(-1)});
 log.scrollTop=0;
 rows.push(row('message-reply'));
 assert.deepEqual(readRoomOpening(doc),{atStart:false,backdrop:image,introKeys:['intro-info','message-intro'],backdropImage:images.at(-1)});
 images.pop();
 assert.deepEqual(readRoomOpening(doc),{atStart:false,backdrop:null,introKeys:['intro-info','message-intro'],backdropImage:null});
 introActions.push({textContent:'첫 장면 없이 시작',getClientRects:()=>[{}]});
 assert.equal(readRoomOpening(doc).atStart,false);
 rows.splice(-2);
 assert.equal(readRoomOpening(doc).atStart,true);
 log.querySelector=()=>({}); // A streaming response is present.
 assert.equal(readRoomOpening(doc).atStart,false);
});

test('a reopened active room can recover its visible opening backdrop without the divider',()=>{
 const base='https://image.zeta-ai.io/plot-intro-image/';
 const makeRow=(key,index,src)=>{
  const row={getAttribute:name=>name==='data-key'?key:index,querySelectorAll:()=>images};
  const images=src?[{
   getAttribute:name=>name==='src'?src:null,
   closest:selector=>selector==='[data-index][data-key]'?row:null
  }]:[];
  return row;
 };
 const header=makeRow('intro-info','0');
 const cover=makeRow('message-opening','1',base+'ballroom.webp');
 const later=makeRow('message-later','7',base+'later.webp');
 const rows=[header,cover,later];
 const log={scrollTop:0,querySelector:()=>null,
  querySelectorAll:selector=>selector==='[data-index][data-key]'?rows:[]};
 const doc={querySelector:()=>log};
 const opening=readRoomOpening(doc);
 assert.equal(opening.atStart,false);
 assert.deepEqual(opening.introKeys,[]);
 assert.equal(opening.backdrop,base+'ballroom.webp');
 assert.equal(opening.backdropImage,cover.querySelectorAll()[0]);
 rows[0]=makeRow('first-guide','0');
 assert.equal(readRoomOpening(doc).backdrop,base+'ballroom.webp','the active chat guide precedes the first message');
 rows.splice(1,1);
 assert.equal(readRoomOpening(doc).backdrop,null,'a gap must not promote a later illustration');
 rows.splice(0,1,makeRow('message-opening','0',base+'ballroom.webp'));
 assert.equal(readRoomOpening(doc).backdrop,base+'ballroom.webp');
 rows.shift();
 assert.equal(readRoomOpening(doc).backdrop,null,'a virtualized reply on its own is not an opener');
});

test('a first reply keeps its illustration when an active room has no opening backdrop',()=>{
 const imageUrl='https://image.zeta-ai.io/plot-intro-image/reply.webp';
 const guide={getAttribute:name=>name==='data-index'?'0':'first-guide',querySelectorAll:()=>[]};
 const reply=fixtureMessage('message-first-reply',['첫 답변']);
 const getReplyAttribute=reply.getAttribute;
 reply.getAttribute=name=>name==='data-index'?'1':getReplyAttribute(name);

 const [chat]=reply.querySelectorAll();
 chat.parentElement.querySelector=()=>null;
 const image={
  getAttribute:name=>name==='src'?imageUrl:null,
  closest:selector=>selector==='[data-index][data-key]'?reply:button
 };
 const button={
  ...node('BUTTON'),
  closest:()=>null,
  querySelector:()=>image,
  matches:selector=>selector==='button[aria-label="View image"]'
 };
 const after=fixtureMessage('message-second-reply',['다음 답변']);
 after.querySelectorAll()[0].parentElement.querySelector=()=>null;
 const messages=[reply,after];
 const log={
  scrollTop:0,
  querySelector:()=>null,
  querySelectorAll:selector=>{
   if(selector==='[data-index][data-key]')return [guide,...messages];
   if(selector.includes('intro-info'))return [];
   return messages;
  }
 };
 const doc={querySelector:()=>log};

 const assertReadingOrder=()=>{
  const opening=readRoomOpening(doc);
  assert.equal(opening.backdrop,null);
  assert.deepEqual(readStory(doc,opening).map(beat=>beat.imageUrl||beat.text),[
   '첫 답변',imageUrl,'다음 답변'
  ]);
 };

 reply.querySelectorAll=selector=>selector==='img'?[image]:[chat,button];
 assertReadingOrder();

 chat.childNodes=[node('P',text('첫 답변'),button)];
 button.closest=()=>chat;
 assertReadingOrder();
});

test('a standalone opening image can become the backdrop without swallowing a reply image',()=>{
 const coverUrl='https://image.zeta-ai.io/plot-intro-image/ballroom.webp';
 const replyImageUrl='https://image.zeta-ai.io/plot-intro-image/reply.webp';
 const imageSelector='button[aria-label="View image"] img';
 const imageRow=(key,index,url)=>{
  const row={
   getAttribute:name=>name==='data-key'?key:String(index),
   querySelector:()=>null,
   querySelectorAll:selector=>selector==='img'||selector===imageSelector?[img]:[button]
  };
  const img={
   getAttribute:name=>name==='src'?url:null,
   closest:selector=>selector==='[data-index][data-key]'?row:button
  };
  const button={...node('BUTTON'),querySelector:()=>img,closest:()=>null};
  return row;
 };

 const guide={getAttribute:name=>name==='data-index'?'0':'first-guide',querySelectorAll:()=>[]};
 const cover=imageRow('message-cover',1,coverUrl);
 const narration=fixtureMessage('message-intro-text',['도입 지문']);
 const [chat]=narration.querySelectorAll();
 chat.parentElement.querySelector=()=>null;
 const getNarrationAttribute=narration.getAttribute;
 narration.getAttribute=name=>name==='data-index'?'2':getNarrationAttribute(name);
 narration.querySelector=selector=>selector==='.chat'?chat:null;
 const replyImage=imageRow('message-reply-image',3,replyImageUrl);
 const reply=fixtureMessage('message-reply',['첫 답변']);
 reply.querySelectorAll()[0].parentElement.querySelector=()=>null;

 const messages=[cover,narration,replyImage,reply];
 const log={
  scrollTop:0,
  querySelector:()=>null,
  querySelectorAll:selector=>{
   if(selector==='[data-index][data-key]')return [guide,...messages];
   if(selector.includes('intro-info'))return [];
   return messages;
  }
 };
 const doc={querySelector:()=>log};

 let opening=readRoomOpening(doc);
 assert.equal(opening.backdrop,coverUrl);
 assert.equal(opening.provisionalBackdrop,true);
 assert.deepEqual(readStory(doc,opening).map(beat=>beat.imageUrl||beat.text),[
  coverUrl,'도입 지문',replyImageUrl,'첫 답변'
 ]);

 // In a short room, the displayed image can belong to the first reply.
 messages.splice(2);
 opening=readRoomOpening(doc);
 assert.equal(opening.provisionalBackdrop,true);
 assert.equal(opening.backdropImage,null);
 assert.deepEqual(readStory(doc,opening).map(beat=>beat.imageUrl||beat.text),[coverUrl,'도입 지문']);

 narration.querySelector=selector=>selector==='.chat'||selector.includes('Regenerate answers')?chat:null;
 opening=readRoomOpening(doc);
 assert.equal(opening.backdrop,null);
 assert.equal(opening.rejectedBackdrop,coverUrl);
 assert.deepEqual(readStory(doc,opening).map(beat=>beat.imageUrl||beat.text),[coverUrl,'도입 지문']);
});

test('the opening backdrop stays behind the scene and subsequent illustrations follow the original reading order',()=>{
 const base='https://image.zeta-ai.io/plot-intro-image/';
 const makeImage=(owner,src,insideChat=false)=>{
  const img={getAttribute:name=>name==='src'?src:'',closest:()=>owner};
  const button={...node('BUTTON'),querySelector:()=>img,closest:()=>insideChat?{}:null,
   matches:selector=>selector==='button[aria-label="View image"]'};
  return {img,button};
 };
 const background=fixtureMessage('message-backdrop',[]);
 const backgroundKey=background.getAttribute;
 background.getAttribute=name=>name==='data-index'?'0':backgroundKey(name);
 const cover=makeImage(background,base+'ballroom.webp');
 background.querySelectorAll=()=>[cover.button];
 const dialogue=fixtureMessage('message-dialogue',['전하, 오늘은 일찍 왔습니다.']);
 const standalone=fixtureMessage('message-image',[]);
 const dance=makeImage(standalone,base+'dance.webp');
 const untrusted=makeImage(standalone,'https://example.com/plot-intro-image/untrusted.webp');
 standalone.querySelectorAll=()=>[dance.button,untrusted.button];
 const narration=fixtureMessage('message-narration',['앞','뒤']);
 const [chat]=narration.querySelectorAll();
 chat.parentElement.querySelector=()=>null;
 const inline=makeImage(narration,base+'detail.webp',true);
 chat.childNodes=[node('P',text('귀족들의 탄성이 흘렀다.'),inline.button,text('시선이 두 사람에게 쏠렸다.'))];
 narration.querySelectorAll=()=>[chat,inline.button];
 const messages=[background,dialogue,standalone,narration];
 const rows=[...messages,{getAttribute:()=> 'player-character-divider'}];
 const log={scrollTop:0,querySelector:()=>null,querySelectorAll:selector=>{
  if(selector==='[data-index][data-key]')return rows;
  if(selector.includes('intro-info'))return [];
  if(selector.startsWith('button'))return [cover.img,dance.img,untrusted.img,inline.img];
  return messages;
 }};
 const doc={querySelector:()=>log},opening=readRoomOpening(doc);
 assert.equal(opening.backdrop,base+'ballroom.webp');
 const story=readStory(doc,opening);
 assert.deepEqual(story.map(beat=>beat.imageUrl||beat.text),[
  '전하, 오늘은 일찍 왔습니다.',base+'dance.webp','귀족들의 탄성이 흘렀다.',base+'detail.webp','시선이 두 사람에게 쏠렸다.'
 ]);
 assert.equal(story[1].id,'message-image:image:0');
 assert.equal(story[1].intro,true);
 assert.equal(story[1].imageAlt,'대화 속 삽화');
 rows.splice(0,rows.length,standalone,rows.at(-1));
 messages.splice(0,messages.length,standalone);
 const scrolled=readRoomOpening(doc);
 assert.equal(scrolled.backdrop,null,'a partial opening must not replace the backdrop');
 assert.equal(readStory(doc,scrolled)[0].imageUrl,base+'dance.webp');
 rows.reverse();
 assert.equal(readRoomOpening(doc).backdrop,null,'a later image must never replace the backdrop');
});
test('a scripted player line before the divider does not skip the first scene or count as a sent reply',()=>{
 const intro=fixtureMessage('message-intro-0',['오늘도 평화로운 아침..이었다']);
 intro.querySelectorAll()[0].parentElement.querySelector=()=>null;
 const messages=[intro,
  fixtureMessage('message-intro-1',['오늘도 나오겠지?']),
  fixtureMessage('message-intro-2',['저.. 현월도련, 다 들리옵니다'],true),
  fixtureMessage('message-intro-3',['!!!!!!!']),
  fixtureMessage('message-intro-4',['받아 그냥!!'])];
 const divider={getAttribute:()=> 'player-character-divider'};
 const rows=[...messages,divider];
 const log={scrollTop:0,querySelector:selector=>selector.includes('.bg-bubble-user')?{}:null,
  querySelectorAll:selector=>{
   if(selector==='[data-index][data-key]')return rows;
   return selector.startsWith('[data-key^="message-"]')?messages:[];
  }};
 const doc={querySelector:()=>log};
 const opening=readRoomOpening(doc);
 assert.equal(opening.atStart,true);

 const view=Object.assign(Object.create(NovelView.prototype),{
  timeline:new Timeline(),input:{},replySpeaker:{},root:{dataset:{}},chip:{},
  accept(){},compose(){},renderConflict(){},render(){}
 });
 Object.defineProperty(view,'active',{value:true});
 const sync=reset=>view.sync({...readRoomOpening(doc),story:readStory(doc,readRoomOpening(doc)),
  messageOrder:readMessageOrder(doc),draft:'',editable:true},reset,{mode:'reading'});
 sync(true);
 assert.equal(view.timeline.current.text,'오늘도 평화로운 아침..이었다');
 assert.equal(view.timeline.current.kind,'narration');
 assert.deepEqual(view.timeline.beats.map(beat=>beat.text),[
  '오늘도 평화로운 아침..이었다','오늘도 나오겠지?','저.. 현월도련, 다 들리옵니다','!!!!!!!','받아 그냥!!'
 ]);
 assert.equal(view.timeline.beats[2].kind,'user');
 assert.equal(view.timeline.beats[2].intro,true);
 view.timeline.step(2);
 sync(false);
 assert.equal(view.timeline.current.text,'저.. 현월도련, 다 들리옵니다');
 assert.equal(view.sentReply,null);

 view.timeline.step(2);
 const firstNew=fixtureMessage('message-first-live',['첫 답변이 도착했다.']);
 rows.push(firstNew);
 messages.push(firstNew);
 assert.equal(readRoomOpening(doc).atStart,false);
 sync(false);
 assert.equal(view.timeline.current.text,'첫 답변이 도착했다.');
 assert.equal(view.sentReply,null);
});

test('a shared virtual row preserves each speaker and leaves an unowned narration unattributed',()=>{
 const makeRow=name=>{
  const img=name?{getAttribute:key=>key==='alt'?name:''}:null;
  const row={querySelector:selector=>selector===':scope > button img[alt]'?img:null};
  const chat={...node('DIV',text(name?`${name}의 대사`:'방 안이 조용해졌다.')),closest:()=>null,parentElement:row};
  return {row,chat};
 };
 const rows=[makeRow('하루'),makeRow('봄'),makeRow('')];
 const wrapper={querySelector:selector=>selector.startsWith(':scope')?null:{getAttribute:()=> '하루'}};
 const message={id:'',getAttribute:()=> 'message-shared',querySelector:()=>null,querySelectorAll:()=>rows.map(r=>r.chat)};
 rows.forEach(({row})=>row.parentElement=wrapper);wrapper.parentElement=message;
 const story=readStory({querySelector:()=>({querySelectorAll:()=>[message]})});
 assert.deepEqual(story.map(b=>[b.kind,b.actor]),[['speech','하루'],['speech','봄'],['narration','']]);
});

test('a waiting scene follows a keyed reply with no ID, ignores the user row and retains its page during streaming',()=>{
 const messages=[fixtureMessage('message-old',['이전 답변'])];
 const doc={querySelector:()=>({querySelectorAll:selector=>{
  if(selector.startsWith('[id'))return messages.filter(m=>m.id);
  return messages.filter(m=>!m.getAttribute('data-key')?.startsWith('local-reply-')||selector.includes('local-reply-'));
 }})};
 const view=Object.assign(Object.create(NovelView.prototype),{
  timeline:new Timeline(),input:{},replySpeaker:{},root:{dataset:{}},dirty:false,
  accept(){},compose(){},renderConflict(){},render(){}
 });
 const sync=()=>view.sync({story:readStory(doc),draft:'',editable:true,maxLength:5000});
 sync();view.waitForReply();view.sent('새 질문','send-id',{name:'나'});
 messages.push(fixtureMessage('message-user',['새 질문'],true));sync();
 assert.equal(view.sentReply.text,'새 질문');
 messages.push(fixtureMessage('local-reply-1',['새 답변','다음 대사'],false,true));sync();
 assert.equal(view.timeline.current.text,'새 답변');assert.equal(view.waiting,null);
 assert.equal(view.root.dataset.replyArrived,'true');
 view.timeline.step(1);messages[2]=fixtureMessage('local-reply-1',['새 답변','다음 대사 스트리밍'],false,true);sync();
 assert.equal(view.timeline.current.text,'다음 대사 스트리밍');
 messages[2]=fixtureMessage('message-persisted',['새 답변','다음 대사 완성'],false,true);sync();
 assert.equal(view.timeline.current.messageId,'message-persisted');
});
const beat=(id,messageId,text=id)=>({id,messageId,text});
test('opening starts at the latest response, updates preserve the reading position',()=>{
 const t=new Timeline();t.update([beat('a','old'),beat('b','new'),beat('c','new')]);assert.equal(t.current.id,'b');
 t.step(1);t.update([beat('a','old'),beat('b','new'),beat('c','new','스트리밍 갱신'),beat('d','later')]);
 assert.equal(t.current.text,'스트리밍 갱신');t.step(1);assert.equal(t.current.id,'d');t.step(99);assert.equal(t.current.id,'d');
});
test('deleted responses, room reset and empty state do not leave a stale cursor',()=>{
 const t=new Timeline();t.update([beat('a','one')]);t.update([beat('b','two'),beat('c','two')]);assert.equal(t.current.id,'b');
 t.reset();assert.equal(t.current,null);t.step(-1);t.update([]);assert.equal(t.current,null);
});
test('DOM rows preserve separate speakers, narration and user messages, excluding controls',()=>{
 const makeChat=(name,children,user=false)=>{
  const img={getAttribute:key=>key==='alt'?name:'https://image.zeta-ai.io/profile-image/example.png'};
  const row={parentElement:null,querySelector:()=>img};
  const chat={...node('DIV',...children),children,closest:()=>user?{}:null,parentElement:row};
  return {chat,row};
 };
 const a=makeChat('하루',[node('P',node('EM',text('창가에 앉았다.')),text('안녕.'))]);
 const b=makeChat('봄',[node('P',text('나도 왔어.'))]);
 const c=makeChat('나',[node('P',node('EM',text('손을 흔든다.')),text('  반가워.')),node('P',text('다시 왔어.'))],true);
 const message={id:'message-one',getAttribute:()=>null,querySelectorAll:()=>[a.chat,b.chat,c.chat]};
 for(const r of[a,b,c])r.row.parentElement=message;
 const doc={querySelector:()=>({querySelectorAll:selector=>selector.startsWith('[data-key')?[]:[message]})};
 const result=readStory(doc);assert.deepEqual(result.map(b=>[b.kind,b.speaker,b.text]),[['narration','','창가에 앉았다.'],['speech','하루','안녕.'],['speech','봄','나도 왔어.'],['user','나','손을 흔든다.'],['user','나','반가워.'],['user','나','다시 왔어.']]);
 assert.equal(new Set(result.map(b=>b.id)).size,6);
 assert.deepEqual(result.map(b=>b.actor),['하루','하루','봄','','','']);
 assert.equal(result[3].isAction,true);
 assert.deepEqual(result[3].replyParts,[
  {kind:'narration',text:'손을 흔든다.'},{kind:'speech',text:'  반가워.'},
  {kind:'speech',text:'\n\n'},{kind:'speech',text:'다시 왔어.'}
 ]);
 assert.equal(result[4].isAction,undefined);
 assert.deepEqual(readStory({querySelector:()=>null}),[]);
});
test('DOM extraction bounds the amount of conversation returned',()=>{
 const paragraph=node('P',text('긴'.repeat(31000))),chat={...node('DIV',paragraph),children:[paragraph],closest:()=>null};
 const row={querySelector:()=>null},message={id:'message-long',getAttribute:()=>null,querySelector:()=>null,querySelectorAll:()=>[chat]};chat.parentElement=row;row.parentElement=message;
 const legacy=messages=>({querySelector:()=>({querySelectorAll:selector=>selector.startsWith('[data-key')?[]:messages})});
 const result=readStory(legacy([message]));assert.equal(result.length,1);assert.equal(result[0].text.length,30000);
 const recentChat={...node('DIV',node('P',text('최신 답변'))),closest:()=>null};
 const recentRow={querySelector:()=>null},recent={id:'message-recent',getAttribute:()=>null,querySelector:()=>null,querySelectorAll:()=>[recentChat]};recentChat.parentElement=recentRow;recentRow.parentElement=recent;
 const bounded=readStory(legacy([message,recent]));
 assert.equal(bounded.at(-1).text,'최신 답변');assert.equal(bounded.reduce((sum,b)=>sum+b.text.length,0),30000);

});

test('player profile comes from the latest visible user row, even outside the reading window',()=>{
 const player=fixtureMessage('message-user',['내 대사'],true);
 const messages=[player,fixtureMessage('message-long-reply',['상'.repeat(30000)])];
 const doc={querySelector:()=>({querySelectorAll:()=>messages})};
 assert.equal(readStory(doc).some(beat=>beat.kind==='user'),false);
 assert.deepEqual(readPlayer(doc),{name:'나',avatar:''});
 assert.equal(readPlayer({querySelector:()=>({querySelectorAll:()=>messages.slice(1)})}),null);
});
