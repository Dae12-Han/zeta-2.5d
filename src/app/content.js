(()=>{
 const top=window.top===window;
 const room=()=>location.origin==='https://zeta-ai.io'&&/^\/[^/]+\/rooms\/[^/]+\/?$/.test(location.pathname);
 const chatFrame=()=>!top&&location.origin==='https://frame.pingpong.ai'&&/^\/v[12]\//.test(location.pathname);
 if(globalThis.zetaTouchConnected||!(room()||chatFrame()))return;
 globalThis.zetaTouchConnected=true;
 if(top){
  let scene=null;
  // The old launcher can remain in the document after Chrome reloads the extension.
  const existing=[...document.documentElement.children].find(child=>
   child.tagName==='BUTTON'&&child.textContent==='✧ 터치 장면'&&child.style.zIndex==='2147483646');
  existing?.remove();
  const button=document.createElement('button');button.type='button';button.textContent='✧ 터치 장면';
  button.style.cssText='position:fixed;left:18px;bottom:25px;z-index:2147483646;padding:12px 19px;border-radius:30px;border:1px solid #e4c7a888;background:#29212fe8;color:#f5dfbb;font:13px system-ui;cursor:pointer;box-shadow:0 8px 30px #0004';
  function open(){
   if(!room())return false;
   if(!scene)scene=ZetaSceneOverlay.mountSceneOverlay(document,{url:chrome.runtime.getURL('src/scene/panel.html?novel=1&scene=1'),onClose:()=>{scene=null;}});
   return true;
  }
  button.addEventListener('click',open);document.documentElement.append(button);
  const refresh=()=>{button.hidden=!room();if(!room()&&scene)scene.close();};refresh();setInterval(refresh,1000);
  chrome.runtime.onMessage.addListener((request,sender,respond)=>{
   if(sender.id===chrome.runtime.id&&request?.channel==='zeta-touch-v1'&&request.type==='room-location'&&room()){respond({ok:true,context:{url:location.href}});return false;}
   if(sender.id===chrome.runtime.id&&request?.channel==='zeta-touch-v1'&&request.type==='open-scene'){respond({ok:open()});return false;}
  });
 }
 const adapter=new ZetaComposer.Composer(document,location);
 chrome.runtime.onMessage.addListener((request,sender,respond)=>{
  if(sender.id!==chrome.runtime.id||request?.channel!=='zeta-touch-v1')return false;
  try{adapter.context();}catch{return false;}
  if(!['context','prepare','stage','send','sendChoice','startOpening'].includes(request.type))return false;
  Promise.resolve().then(()=>request.type==='context'?adapter.context():adapter[request.type](request)).then(
   context=>respond({ok:true,context}),error=>respond({ok:false,code:error.code||'failed',message:error.message})
  );return true;
 });
})();
