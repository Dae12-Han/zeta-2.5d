function connectionUnavailable(){
 return Object.assign(new Error('이 방에 연결하려면 현재 대화방 연결하기를 눌러 주세요.'),{code:'no_connection'});
}
function roomChanged(){
 return Object.assign(new Error('제타 대화방이 바뀌었어요. 현재 방에 다시 연결해 주세요.'),{code:'room_changed'});
}

export function isZetaRoom(value){try{const url=new URL(value);return url.origin==='https://zeta-ai.io'&&/^\/[^/]+\/rooms\/[^/]+\/?$/.test(url.pathname);}catch{return false;}}
const OFFICIAL_PLAYER='https://labs.zeta-ai.io';
const OFFICIAL_ORIGINS=[OFFICIAL_PLAYER+'/*','https://assets-labs.zeta-ai.io/*'];
const OFFICIAL_SCRIPT={id:'zeta-official-vn',matches:[OFFICIAL_PLAYER+'/*/vn/rooms/*'],js:['src/zeta/official-vn.js'],allFrames:true};
function officialPage(value){
 try{
  const url=new URL(value);
  if(url.origin===OFFICIAL_PLAYER&&/^\/[^/]+\/vn\/rooms\/[^/]+\/?$/.test(url.pathname))return 'player';
  if(url.origin==='https://zeta-ai.io'&&/^\/[^/]+\/zeta-labs\/?$/.test(url.pathname)&&
   /^\/[^/]+\/vn\/(?:plots|rooms)\/[^/?#]+\/?$/.test(url.searchParams.get('to')||''))return 'wrapper';
 }catch{}
 return null;
}
function officialPermission(){
 return Object.assign(new Error('공식 비주얼노벨을 연결하려면 이 사이트에 대한 접근을 허용해 주세요.'),{code:'official_permission'});
}
export {targetedAction} from '../touch/gesture-catalog.mjs';
export class ZetaLink{
 constructor(api){this.api=api;}
 async allowOfficialVN(){
  const granted=await this.api.permissions.request({origins:OFFICIAL_ORIGINS});
  if(!granted)throw officialPermission();
 }
 async connectOfficialVN(tab){
  await this.checkActive(tab);
  const [registered]=await this.api.scripting.getRegisteredContentScripts({ids:[OFFICIAL_SCRIPT.id]});
  if(!registered){
   try{await this.api.scripting.registerContentScripts([OFFICIAL_SCRIPT]);}
   catch(error){
    const existing=await this.api.scripting.getRegisteredContentScripts({ids:[OFFICIAL_SCRIPT.id]});
    if(!existing.length)throw error;
   }
  }
  try{await this.api.scripting.executeScript({target:{tabId:tab.tabId,allFrames:true},files:OFFICIAL_SCRIPT.js});}
  catch{/* The registered script also runs if the already-open player reloads. */}
  await this.checkActive(tab);
 }
 async currentTab(){
  const [tab]=await this.api.tabs.query({active:true,currentWindow:true});
  if(!tab?.id)return null;
  // An in-page launch does not grant activeTab. Ask our own root content script;
  // this avoids requesting the broad tabs permission just to read its URL.
  let url=tab.url;
  if(!url){
   try{url=(await this.request(tab.id,{type:'room-location'})).url;}catch{}
  }
  return {tabId:tab.id,url};
 }
 async active({preserveFromTabId}={}){
  const tab=await this.currentTab();
  if(!tab)throw new Error('크롬에서 제타 대화방을 선택해 주세요.');
  if(!isZetaRoom(tab.url)&&!officialPage(tab.url)){
   // A context poll may pause while the user is away in the creator or another tab.
   if(preserveFromTabId!==undefined&&tab.tabId!==preserveFromTabId)return null;
   throw new Error('제타 대화방 탭을 선택해 주세요.');
  }
  return tab;
 }
 async request(tabId,message){
  const inTopFrame=message.type==='room-location'||message.type==='open-scene'||message.type.startsWith('scene-');
  const options=inTopFrame?{frameId:0}:undefined;
  // Description reads wait for the native editor to mount before responding.
  let timeout=2500;
  if(message.type==='scene-profile-description'&&message.phase==='read')timeout=4500;
  if(message.type==='sendChoice')timeout=7500;
  if(message.type==='official-vn-touch')timeout=17000;
  let timer;try{
   const result=await Promise.race([this.api.tabs.sendMessage(tabId,{channel:'zeta-touch-v1',...message},options),new Promise((_,reject)=>{timer=setTimeout(()=>reject(connectionUnavailable()),timeout);})]);
   if(!result)throw connectionUnavailable();
   if(!result.ok){const error=new Error(result.message||'제타 대화방에 연결하지 못했어요.');error.code=result.code;throw error;}return result.context;
  }catch(error){if(/receiving end|message port|message channel|establish connection/i.test(error.message))throw connectionUnavailable();throw error;}finally{clearTimeout(timer);}
 }
 async context({preserveFromTabId,reconnect=false}={}){
  const tab=await this.active({preserveFromTabId});
  if(!tab)return null;
  const official=officialPage(tab.url);
  if(official&&!(await this.api.permissions.contains({origins:OFFICIAL_ORIGINS})))throw officialPermission();
  const readContext=()=>this.request(tab.tabId,{type:official?'official-vn-context':'context'});
  const context=await readContext().catch(async error=>{
   if(error.code!=='no_connection')throw error;
   if(!reconnect&&!official)throw error;
   if(!reconnect)throw new Error('제타에서 플레이 화면을 연 뒤 현재 대화방 연결하기를 눌러 주세요.');
   if(official)await this.connectOfficialVN(tab);
   else await this.connectScripts(tab,{allFrames:true});
   try{return await readContext();}
   catch(error){
    if(official&&error.code==='no_connection')throw new Error('플레이 화면이 열려 있나요? 제타 탭을 새로고침한 뒤 다시 연결해 주세요.');
    throw error;
   }
  }).finally(()=>this.checkActive(tab));
  return {...tab,context};
 }
 async connectScripts(tab,frames){
  await this.checkActive(tab);
  const files=this.api.runtime.getManifest().content_scripts[0].js;
  try{await this.api.scripting.executeScript({target:{tabId:tab.tabId,...frames},files});}
  catch{throw new Error('이 탭에 연결하지 못했어요. Chrome에서 이 확장이 제타에 접근할 수 있는지 확인해 주세요.');}
  await this.checkActive(tab);
 }
 async openScene(binding,snapshot){
  if(binding.context.officialVN)throw new Error('공식 비주얼노벨은 사이드 패널에서 이어가세요.');
  await this.checkActive(binding);
  const locate=()=>this.request(binding.tabId,{type:'room-location'});
  const location=await locate().catch(async error=>{
   if(error.code!=='no_connection')throw error;
   // A client-side navigation can mount the chat frame before our top-level listener.
   await this.connectScripts(binding,{frameIds:[0]});
   return locate();
  });
  if(location?.url!==binding.url)throw roomChanged();
  const context=await this.request(binding.tabId,{type:'context'});
  if(context?.key!==binding.context.key)throw roomChanged();
  await this.checkActive(binding);
  return this.request(binding.tabId,{
   type:'open-scene',url:binding.url,key:context.key,state:snapshot()
  });
 }
 async checkActive(binding){
  const active=await this.currentTab();
  if(active?.tabId!==binding.tabId||active.url!==binding.url){
   throw roomChanged();
  }
 }
 async bound(binding,message){
  await this.checkActive(binding);
  return this.request(binding.tabId,{...message,key:binding.context.key});
 }
}
