import {gestureCatalog} from '../touch/gesture-catalog.mjs';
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
   throw new Error(url?'크롬에서 제타 대화방을 선택해 주세요.':'제타 대화방을 선택해 주세요. 이미 열려 있다면 대화방을 새로고침해 주세요.');
  }
  return {tabId:tab.id,url};
 }
 async request(tabId,message){
  let timer;try{
   const result=await Promise.race([this.api.tabs.sendMessage(tabId,{channel:'zeta-touch-v1',...message}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('제타 연결이 응답하지 않아요. 대화방을 새로고침해 주세요.')),2500);})]);
   if(!result?.ok){const error=new Error(result?.message||'제타 대화방을 새로고침하고 다시 연결해 주세요.');error.code=result?.code;throw error;}return result.context;
  }catch(error){if(/receiving end|message port|establish connection/i.test(error.message))throw new Error('제타 대화방을 새로고침한 뒤 다시 연결해 주세요.');throw error;}finally{clearTimeout(timer);}
 }
 async context(options){
  const tab=await this.active(options);
  if(!tab)return null;
  const context=await this.request(tab.tabId,{type:'context'});
  return {...tab,context};
 }
 async bound(binding,message){
  const active=await this.active();if(active.tabId!==binding.tabId||active.url!==binding.url)throw new Error('대화방이 바뀌었어요. 현재 방에 다시 연결해 주세요.');
  return this.request(binding.tabId,{...message,key:binding.context.key});
 }
}
