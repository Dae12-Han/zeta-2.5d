import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {ZetaLink} from './link.mjs';

const wrapper='https://zeta-ai.io/ko/zeta-labs?to=%2Fko%2Fvn%2Fplots%2Fwork';
const player='https://labs.zeta-ai.io/ko/vn/rooms/room';
const origins=['https://labs.zeta-ai.io/*','https://assets-labs.zeta-ai.io/*'];
const information={key:player,officialVN:true,editable:false,directEntry:false};

test('official players require permission before injecting into an existing tab',async()=>{
 let granted=false,installed=false;
 const messages=[];
 const link=new ZetaLink({
  tabs:{
   query:async()=>[{id:3,url:wrapper}],
   sendMessage:async(id,request)=>{
    assert.equal(id,3);
    messages.push(request.type);
    if(!installed)throw new Error('Could not establish connection. Receiving end does not exist.');
    return {ok:true,context:information};
   }
  },
  permissions:{
   contains:async request=>{assert.deepEqual(request,{origins});return granted;},
   request:async request=>{assert.deepEqual(request,{origins});granted=true;return true;}
  },
  scripting:{
   getRegisteredContentScripts:async({ids})=>{assert.deepEqual(ids,['zeta-official-vn']);return [];},
   registerContentScripts:async([script])=>{
    assert.equal(granted,true);
    assert.deepEqual(script.matches,['https://labs.zeta-ai.io/*/vn/rooms/*']);
    assert.equal(script.allFrames,true);
   },
   executeScript:async({target,files})=>{
    assert.equal(granted,true);
    assert.deepEqual(target,{tabId:3,allFrames:true});
    assert.deepEqual(files,['src/zeta/official-vn.js']);
    installed=true;
   }
  }
 });
 await assert.rejects(link.context({reconnect:true}),{code:'official_permission'});
 assert.deepEqual(messages,[]);
 await link.allowOfficialVN();
 const context=await link.context({reconnect:true});
 assert.deepEqual(context,{tabId:3,url:wrapper,context:information});
 assert.deepEqual(messages,['official-vn-context','official-vn-context']);
});

test('Labs catalogue and off-site lookalike addresses cannot trigger a player connection',async()=>{
 for(const url of ['https://zeta-ai.io/ko/zeta-labs','https://other.example/ko/vn/rooms/room',
  'https://zeta-ai.io/ko/zeta-labs?to=https://other.example/ko/vn/rooms/room']){
  const link=new ZetaLink({tabs:{query:async()=>[{id:3,url}]}});
  await assert.rejects(link.context({reconnect:true}),/제타 대화방 탭을 선택해 주세요/);
 }
});


test('official scene stays readable after the last line loses its forward button',()=>{
 const asset='https://assets-labs.zeta-ai.io/assets/official-stage.webp';
 function element(parent=null,name=''){
  return {
   parentElement:parent,textContent:name,title:'',alt:'',
   getAttribute:()=>null,getClientRects:()=>[{}],checkVisibility:()=>true,
   getBoundingClientRect:()=>({width:200,height:250}),
   closest(selector){return selector.startsWith('p,')?this:null;},
   contains(child){
    for(let node=child;node;node=node.parentElement)if(node===this)return true;
    return false;
   }
  };
 }
 const body=element(),stage=element(body),dialogue=element(stage),copy=element(dialogue);
 const report=element(dialogue,'신고'),directing=element(dialogue,'플레이 디렉팅'),back=element(dialogue,'뒤로');
 const scenery=Object.assign(element(stage),{
  currentSrc:'https://assets-labs.zeta-ai.io/assets/background.webp',alt:'배경',fit:'cover',
  getBoundingClientRect:()=>({width:400,height:500})
 });
 const picture=Object.assign(element(stage),{currentSrc:asset,alt:'등장인물',fit:'contain'});
 const listenerSprite=Object.assign(element(stage),{
  currentSrc:'https://assets-labs.zeta-ai.io/assets/listener.webp',alt:'상대',fit:'contain'
 });
 stage.querySelectorAll=()=>[scenery,listenerSprite,picture];
 const nameNode={textContent:'등장인물',parentElement:element(dialogue)};
 const lineNode={textContent:'마지막 대사',parentElement:copy};
 const document={
  body,referrer:'https://zeta-ai.io/',querySelectorAll:()=>[report,directing,back],
  createTreeWalker(_root,_filter,{acceptNode}){
   let index=0;
   const nodes=[nameNode,lineNode];
   return {currentNode:null,nextNode(){
    const node=nodes[index++];
    if(!node||acceptNode(node)!==1)return false;
    this.currentNode=node;
    return true;
   }};
  }
 };
 const location=new URL(player);
 const window={};window.parent=window.top=window;
 let listener,scene;
 const chrome={runtime:{id:'test',onMessage:{addListener(handler){listener=handler;}}}};
 vm.runInNewContext(readFileSync(new URL('./official-vn.js',import.meta.url),'utf8'),
  {document,location,window,chrome,URL,getComputedStyle:image=>({objectFit:image.fit}),NodeFilter:{SHOW_TEXT:4,FILTER_ACCEPT:1,FILTER_REJECT:2}});
 listener({channel:'zeta-touch-v1',type:'official-vn-context'},{id:'test'},response=>{scene=response;});
 assert.equal(scene.ok,true);
 assert.equal(scene.context.story[0].text,'마지막 대사');
 assert.equal(scene.context.preferredAvatar,asset);
 assert.equal(scene.context.editable,false);
});
