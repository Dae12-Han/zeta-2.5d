import {gestureCatalog} from '../touch/gesture-catalog.mjs';

function connectionUnavailable(){
 return Object.assign(new Error('이 방에 연결하려면 현재 대화방 연결하기를 눌러 주세요.'),{code:'no_connection'});
}

export function isZetaRoom(value){try{const url=new URL(value);return url.origin==='https://zeta-ai.io'&&/^\/[^/]+\/rooms\/[^/]+\/?$/.test(url.pathname);}catch{return false;}}
export function targetedAction(action,mode,name){
 const part=gestureCatalog[mode]?.targetPart;
 const target=String(name||'').replace(/[\r\n*]/g,'').slice(0,60);
 return part&&target?action.replace(part,target+'의 '+part):action;
}
export class ZetaLink{
 constructor(api){this.api=api;}
 async active({preserveFromTabId}={}){
  const [tab]=await this.api.tabs.query({active:true,currentWindow:true});
  if(!tab?.id)throw new Error('크롬에서 제타 대화방을 선택해 주세요.');
  // An in-page launch does not grant activeTab. Ask our own root content script;
  // this avoids requesting the broad tabs permission just to read its URL.
  let url=tab.url;
  if(!url){
   try{url=(await this.request(tab.id,{type:'room-location'})).url;}catch{}
  }
  if(!isZetaRoom(url)){
   // A context poll may pause while the user is away in the creator or another tab.
   if(preserveFromTabId!==undefined&&tab.id!==preserveFromTabId)return null;
   throw new Error('제타 대화방 탭을 선택해 주세요.');
  }
  return {tabId:tab.id,url};
 }
 async request(tabId,message){
  let timer;try{
   const result=await Promise.race([this.api.tabs.sendMessage(tabId,{channel:'zeta-touch-v1',...message}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(connectionUnavailable()),2500);})]);
   if(!result)throw connectionUnavailable();
   if(!result.ok){const error=new Error(result.message||'제타 대화방에 연결하지 못했어요.');error.code=result.code;throw error;}return result.context;
  }catch(error){if(/receiving end|message port|message channel|establish connection/i.test(error.message))throw connectionUnavailable();throw error;}finally{clearTimeout(timer);}
 }
 async context({preserveFromTabId,reconnect=false}={}){
  const tab=await this.active({preserveFromTabId});
  if(!tab)return null;
  let context;
  try{context=await this.request(tab.tabId,{type:'context'});}
  catch(error){
   if(!reconnect||error.code!=='no_connection')throw error;
   await this.checkActive(tab);
   const files=this.api.runtime.getManifest().content_scripts[0].js;
   try{await this.api.scripting.executeScript({target:{tabId:tab.tabId,allFrames:true},files});}
   catch{throw new Error('이 탭에 연결하지 못했어요. Chrome에서 이 확장이 제타에 접근할 수 있는지 확인해 주세요.');}
   await this.checkActive(tab);
   context=await this.request(tab.tabId,{type:'context'});
  }
  return {...tab,context};
 }
 async checkActive(binding){
  const active=await this.active();
  if(active.tabId!==binding.tabId||active.url!==binding.url)throw new Error('대화방이 바뀌었어요. 현재 방에 다시 연결해 주세요.');
 }
 async bound(binding,message){
  await this.checkActive(binding);
  return this.request(binding.tabId,{...message,key:binding.context.key});
 }
}
