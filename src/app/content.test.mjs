import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source=readFileSync(new URL('./content.js',import.meta.url),'utf8');

function documentFrame(url,{top=true}={}){
 const listeners=[],children=[],overlays=[],timers=[],intervals=[],headings=[],frames=[];
 const documentEvents=new Map(),windowEvents=new Map();
 let observer;
 const window={addEventListener:(type,callback)=>windowEvents.set(type,callback)};
 window.top=top?window:{postMessage(){}};
 const env=vm.createContext({
  window,location:new URL(url),crypto:globalThis.crypto,setInterval:callback=>intervals.push(callback),
  setTimeout(callback,delay){const timer={callback,delay};timers.push(timer);return timer;},
  clearTimeout(timer){const index=timers.indexOf(timer);if(index>=0)timers.splice(index,1);},
  MutationObserver:class{
   constructor(callback){this.callback=callback;}
   observe(){observer=this.callback;}
   disconnect(){if(observer===this.callback)observer=null;}
  },
  document:{
   documentElement:{children,append:node=>children.push(node)},
   querySelectorAll:selector=>selector==='iframe'?frames:headings,
   addEventListener:(type,callback)=>documentEvents.set(type,callback),
   createElement:()=>Object.assign(new EventTarget(),{style:{}})
  },
  ZetaComposer:{Composer:class{context(){return {key:'room'};}}},
  ZetaSceneOverlay:{mountSceneOverlay:(_doc,options)=>{
   const messages=[],frame={contentWindow:{postMessage:(message,origin)=>messages.push({message,origin})}};
   const overlay={...options,messages,host:{hidden:false,shadowRoot:{querySelector:()=>({focus(){}})}},closed:false,close(){
    if(this.closed)return;
    this.closed=true;
    options.onClose();
   }};
   overlay.leave=()=>options.requestClose?options.requestClose(frame,()=>overlay.close()):overlay.close();
   overlays.push(overlay);
   return overlay;
  }},
  chrome:{runtime:{id:'extension',getURL:path=>'chrome-extension://extension/'+path,
   onMessage:{addListener:listener=>listeners.push(listener)}}}
 });
 return {listeners,children,overlays,headings,frames,documentEvents,windowEvents,
  mutate:()=>observer?.(),refresh:()=>intervals[0](),load:()=>vm.runInContext(source,env),
  fireTimeout(delay){
   const index=timers.findIndex(timer=>timer.delay===delay);
   assert.notEqual(index,-1);
   timers.splice(index,1)[0].callback();
  },
  runTimers:()=>{while(timers.length)timers.shift().callback();}};
}

test('connecting an already open room replaces its old launcher and avoids duplicate listeners',()=>{
 const room=documentFrame('https://zeta-ai.io/ko/rooms/example');
 room.children.push({
  tagName:'BUTTON',textContent:'✧ 터치 장면',style:{zIndex:'2147483646'},
  remove:()=>room.children.shift()
 });
 room.load();
 room.load();
 assert.equal(room.children.length,1);
 assert.equal(room.children[0].textContent,'✧ 터치 장면');
 assert.equal(room.listeners.length,2);
});

test('clicking the in-page launcher opens an ordinary scene that closes immediately',()=>{
 const room=documentFrame('https://zeta-ai.io/ko/rooms/example');
 room.load();
 room.children[0].dispatchEvent(new Event('click'));
 const [scene]=room.overlays;
 assert.equal(new URL(scene.url).searchParams.has('handoff'),false);
 scene.leave();
 assert.equal(scene.closed,true);
});

test('full-scene state is retryable within the same room and return waits for the latest draft',()=>{
 const url='https://zeta-ai.io/ko/rooms/example',key='frame:one';
 const room=documentFrame(url);
 room.load();
 const [listen]=room.listeners;
 const request=(type,options={})=>{
  let response;
  listen({channel:'zeta-touch-v1',type,key,...options},{id:'extension'},result=>{response=result;});
  return structuredClone(response);
 };
 const state={position:{sourceId:'intro',offset:90},draft:{text:'미전송 대사',base:''},mode:'compose'};
 assert.equal(request('open-scene',{url:url+'-other',state}).code,'room_changed');
 assert.equal(room.overlays.length,0);
 assert.equal(request('open-scene',{url,state}).ok,true);
 const [scene]=room.overlays;
 const handoff=new URL(scene.url).searchParams.get('handoff');
 assert.ok(handoff);
 assert.equal(request('open-scene',{url,state}).ok,false);
 assert.equal(request('scene-handoff',{key:'frame:other',handoff}).context,null);
 assert.equal(request('scene-handoff',{handoff:'old-scene'}).context,null);
 assert.deepEqual(request('scene-handoff',{handoff}).context,state);
 assert.deepEqual(request('scene-handoff',{handoff}).context,state);

 const returned={...state,position:{sourceId:'later',offset:0},draft:{text:'수정한 대사',base:''}};
 scene.leave();
 room.runTimers();
 assert.equal(scene.closed,false);
 assert.equal(scene.messages.length,1);
 assert.equal(request('scene-return',{handoff,key:'frame:other',state:returned}).code,'room_changed');
 assert.equal(request('scene-return',{handoff:'old-scene',state:returned}).code,'room_changed');
 assert.equal(scene.closed,false);
 scene.leave();
 assert.equal(scene.messages.length,2);
 assert.equal(request('scene-return',{handoff,state:returned}).ok,true);
 room.runTimers();
 assert.equal(scene.closed,true);
 assert.equal(request('scene-resume',{key:'frame:other'}).context,null);
 assert.deepEqual(request('scene-resume').context,returned);
 assert.equal(request('scene-resume').context,null);
});

test('closing before the full scene attaches restores the original sidebar snapshot',()=>{
 const url='https://zeta-ai.io/ko/rooms/example';
 const room=documentFrame(url);
 room.load();
 const [listen]=room.listeners;
 const request=(type,options)=>{
  let response;
  listen({channel:'zeta-touch-v1',type,key:'frame:one',...options},{id:'extension'},result=>{response=result;});
  return structuredClone(response);
 };
 const state={position:null,draft:{text:'사이드패널 초안',base:''},mode:'compose'};
 assert.equal(request('open-scene',{url,state}).ok,true);
 const [scene]=room.overlays;
 scene.leave();
 assert.equal(scene.closed,true);
 assert.equal(scene.messages.length,0);
 assert.deepEqual(request('scene-resume').context,state);
});

test('reconnected scripts add a listener in the chat frame and ignore unrelated documents',()=>{
 const frame=documentFrame('https://frame.pingpong.ai/v2/chat',{top:false});
 frame.load();
 frame.load();
 assert.equal(frame.listeners.length,1);
 assert.equal(frame.children.length,0);
 for(const url of ['https://zeta-ai.io/ko/creator-center','https://frame.pingpong.ai/other','https://image.zeta-ai.io/other']){
  const other=documentFrame(url,{top:false});
  other.load();
  assert.equal(other.listeners.length,0);
 }
});

test('the content listener connects a mounted chat during a reply-control transition',async()=>{
 const listeners=[],frameURL='https://frame.pingpong.ai/v2/index.html#run=one&host=https%3A%2F%2Fzeta-ai.io';
 const nodes=new Map([['[data-testid="chat-bottom-dock"]',{querySelectorAll:()=>[]}],
  ['[aria-label="Chat messages"]',{querySelectorAll:()=>[]}]]);
 const env=vm.createContext({URL,URLSearchParams,location:new URL(frameURL),window:{top:{}},
  document:{addEventListener(){},querySelector:selector=>nodes.get(selector),querySelectorAll:()=>[]},
  chrome:{runtime:{id:'extension',onMessage:{addListener:listener=>listeners.push(listener)}}}
 });
 for(const path of ['../zeta/story.js','../zeta/draft-policy.js','../zeta/composer.js']){
  vm.runInContext(readFileSync(new URL(path,import.meta.url),'utf8'),env);
 }
 vm.runInContext(source,env);
 const [listen]=listeners,request={channel:'zeta-touch-v1',type:'context'},sender={id:'extension'};
 const result=await new Promise(resolve=>assert.equal(listen(request,sender,resolve),true));
 assert.equal(result.ok,true);assert.equal(result.context.key,'frame:one');
 assert.equal(result.context.draftKnown,false);assert.equal(result.context.canSend,false);

 nodes.delete('[aria-label="Chat messages"]');
 assert.equal(listen(request,sender,()=>assert.fail('a dock alone cannot claim the chat')),false);
});

test('native profile editor temporarily reveals the room and restores the same scene',()=>{
 const url='https://zeta-ai.io/ko/rooms/example',room=documentFrame(url);
 room.load();
 room.children[0].dispatchEvent(new Event('click'));
 const [scene]=room.overlays,[listen]=room.listeners;
 const request=editorURL=>{
  let response;
  listen({channel:'zeta-touch-v1',type:'scene-profile-editor',url:editorURL,key:'frame:one'},
   {id:'extension'},result=>{response=result;});
  return response;
 };
 assert.equal(request(url+'-other').code,'room_changed');
 room.headings.push({getAttribute:()=>null,textContent:'대화 프로필 추가',getClientRects:()=>[{}]});
 assert.equal(request(url).ok,true);
 assert.equal(scene.host.hidden,true);
 assert.equal(scene.closed,false);
 room.headings.pop();room.refresh();
 assert.equal(scene.host.hidden,false);
 assert.equal(room.children[0].textContent,'✧ 터치 장면');
 assert.equal(room.overlays.length,1);
});

function profileEditorFixture(){
 const url='https://zeta-ai.io/ko/rooms/example',room=documentFrame(url);
 room.load();
 const [listen]=room.listeners;
 const request=(phase,options={})=>new Promise(resolve=>listen({
  channel:'zeta-touch-v1',type:'scene-profile-description',key:'frame:one',id:'profile-read',url,phase,...options
 },{id:'extension'},response=>resolve(structuredClone(response))));
 const name={value:'세레나',getClientRects:()=>[{}]};
 const description={value:'달빛 도서관의 기록관',getClientRects:()=>[{}]};
 const clicks=[];
 const control=(label,click)=>({
  getAttribute:()=>null,textContent:label,getClientRects:()=>[{}],click
 });
 const save=control('저장하기',()=>clicks.push('save'));
 const dismiss=control('취소',()=>{clicks.push('dismiss');room.headings.pop();});
 const heading={
  getAttribute:()=>null,textContent:'대화 프로필 편집',getClientRects:()=>[{}],
  querySelectorAll:selector=>selector==='textarea'?[description]:selector.startsWith('input')?[name]:[save,dismiss]
 };
 return {room,request,name,description,clicks,open(){room.headings.push(heading);room.mutate();}};
}

test('profile details read only the requested editor and dismiss without saving',async()=>{
 const {room,request,name,description,clicks,open}=profileEditorFixture();
 assert.equal((await request('watch',{name:'세레나'})).ok,true);
 assert.equal((await request('watch',{name:'다른 인물',id:'other'})).ok,false);
 const read=request('read');
 name.value='다른 인물';
 open();
 assert.deepEqual(clicks,[]);
 name.value='세레나';
 room.mutate();
 assert.deepEqual(await read,{ok:true,context:{details:description.value}});
 assert.deepEqual(clicks,['dismiss']);
});

test('a timed-out description lookup still dismisses its late native editor',async()=>{
 const {room,request,clicks,open}=profileEditorFixture();
 assert.equal((await request('watch',{name:'세레나'})).ok,true);
 const read=request('read');
 room.fireTimeout(4000);
 assert.equal((await read).code,'profile_details_unavailable');
 assert.equal((await request('watch',{name:'세레나',id:'second'})).ok,false);
 open();
 assert.deepEqual(clicks,['dismiss']);
 assert.equal((await request('watch',{name:'다른 인물',id:'second'})).ok,true);
});

test('a native user edit takes precedence over cleanup even for the same profile name',async()=>{
 for(const origin of ['top','chat']){
  const {room,request,description,clicks,open}=profileEditorFixture();
  assert.equal((await request('watch',{name:'세레나'})).ok,true);
  const read=request('read');
  room.fireTimeout(4000);
  assert.equal((await read).ok,false);
  if(origin==='top'){
   room.documentEvents.get('pointerdown')({isTrusted:true,composedPath:()=>[]});
  }else{
   const source={};
   room.frames.push({contentWindow:source});
   room.windowEvents.get('message')({origin:'https://frame.pingpong.ai',source,data:'zeta-touch-profile-interaction'});
  }
  description.value='직접 입력한 초안';
  open();
  assert.deepEqual(clicks,[]);
  assert.equal(description.value,'직접 입력한 초안');
 }
});
