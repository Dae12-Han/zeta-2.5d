import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source=readFileSync(new URL('./content.js',import.meta.url),'utf8');

function documentFrame(url,{top=true}={}){
 const listeners=[],children=[],overlays=[];
 const window={};
 window.top=top?window:{};
 const env=vm.createContext({
  window,location:new URL(url),setInterval(){},setTimeout:callback=>callback(),
  document:{
   documentElement:{children,append:node=>children.push(node)},
   createElement:()=>({style:{},addEventListener(){}})
  },
  ZetaComposer:{Composer:class{context(){return {key:'room'};}}},
  ZetaSceneOverlay:{mountSceneOverlay:(_doc,options)=>{
   overlays.push(options);
   return {close:()=>options.onClose()};
  }},
  chrome:{runtime:{id:'extension',getURL:path=>'chrome-extension://extension/'+path,
   onMessage:{addListener:listener=>listeners.push(listener)}}}
 });
 return {listeners,children,overlays,load:()=>vm.runInContext(source,env)};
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

test('full-scene handoffs are one-time and only reach the same room and run',()=>{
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
 assert.match(room.overlays[0].url,/handoff=1/);
 assert.equal(request('open-scene',{url,state}).ok,false);
 assert.equal(request('scene-handoff',{key:'frame:other'}).context,null);
 assert.deepEqual(request('scene-handoff').context,state);
 assert.equal(request('scene-handoff').context,null);

 const returned={...state,position:{sourceId:'later',offset:0},draft:{text:'수정한 대사',base:''}};
 assert.equal(request('scene-return',{key:'frame:other',state:returned}).code,'room_changed');
 assert.equal(request('scene-return',{state:returned}).ok,true);
 assert.equal(request('scene-resume',{key:'frame:other'}).context,null);
 assert.deepEqual(request('scene-resume').context,returned);
 assert.equal(request('scene-resume').context,null);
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
  document:{querySelector:selector=>nodes.get(selector),querySelectorAll:()=>[]},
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
