(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ZetaSceneOverlay=api;})(typeof globalThis!=='undefined'?globalThis:this,()=>{
 'use strict';
 function mountSceneOverlay(doc,{url,onClose=()=>{},requestClose}){
  const host=doc.createElement('div');host.setAttribute('data-zeta-scene','');
  host.style.cssText='position:fixed;inset:0;z-index:2147483647;background:#17151b;';
  const shadow=host.attachShadow({mode:'open'}),frame=doc.createElement('iframe'),close=doc.createElement('button');
  frame.src=url;frame.title='너와, 다음 장면 · 장면 모드';frame.style.cssText='display:block;width:100%;height:100%;border:0;';
  close.type='button';close.textContent='제타로 돌아가기 ↗';close.setAttribute('aria-label','장면 닫고 제타로 돌아가기');
  close.style.cssText='position:absolute;right:20px;top:19px;z-index:2;border:1px solid #ffffff50;border-radius:30px;padding:10px 16px;background:#22212b99;color:#fff;font:12px system-ui;cursor:pointer;backdrop-filter:blur(12px)';
  const previous=doc.activeElement;
  function dispose(){
   if(!host.isConnected)return;
   host.remove();doc.removeEventListener('keydown',escape);previous?.focus?.();onClose();
  }
  function leave(){if(requestClose)requestClose(frame,dispose);else dispose();}
  function escape(event){if(event.key==='Escape'&&event.target===close)leave();}
  close.addEventListener('click',leave);doc.addEventListener('keydown',escape);
  shadow.append(frame,close);doc.documentElement.append(host);close.focus();
  return {close:dispose,host};
 }
 return {mountSceneOverlay};
});
