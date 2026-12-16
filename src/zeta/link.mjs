import {gestureCatalog} from '../touch/gesture-catalog.mjs';

function connectionUnavailable(){
 return Object.assign(new Error('이 방에 연결하려면 현재 대화방 연결하기를 눌러 주세요.'),{code:'no_connection'});
}
function roomChanged(){
 return Object.assign(new Error('제타 대화방이 바뀌었어요. 현재 방에 다시 연결해 주세요.'),{code:'room_changed'});
}

export function isZetaRoom(value){try{const url=new URL(value);return url.origin==='https://zeta-ai.io'&&/^\/[^/]+\/rooms\/[^/]+\/?$/.test(url.pathname);}catch{return false;}}
export function targetedAction(action,mode,name){
 const part=gestureCatalog[mode]?.targetPart;
 const target=String(name||'').replace(/[\r\n*]/g,'').slice(0,60);
 return part&&target?action.replace(part,target+'의 '+part):action;
}
export class ZetaLink{
 constructor(api){this.api=api;}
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
  if(!isZetaRoom(tab.url)){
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
  let timer;try{
   const result=await Promise.race([this.api.tabs.sendMessage(tabId,{channel:'zeta-touch-v1',...message},options),new Promise((_,reject)=>{timer=setTimeout(()=>reject(connectionUnavailable()),timeout);})]);
   if(!result)throw connectionUnavailable();
   if(!result.ok){const error=new Error(result.message||'제타 대화방에 연결하지 못했어요.');error.code=result.code;throw error;}return result.context;
  }catch(error){if(/receiving end|message port|message channel|establish connection/i.test(error.message))throw connectionUnavailable();throw error;}finally{clearTimeout(timer);}
 }
 async context({preserveFromTabId,reconnect=false}={}){
  const tab=await this.active({preserveFromTabId});
  if(!tab)return null;
  const readContext=()=>this.request(tab.tabId,{type:'context'});
  const context=await readContext().catch(async error=>{
   if(!reconnect||error.code!=='no_connection')throw error;
   await this.connectScripts(tab,{allFrames:true});
   return readContext();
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
