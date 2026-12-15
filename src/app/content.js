(()=>{
 const top=window.top===window;
 const room=()=>location.origin==='https://zeta-ai.io'&&/^\/[^/]+\/rooms\/[^/]+\/?$/.test(location.pathname);
 const chatFrame=()=>!top&&location.origin==='https://frame.pingpong.ai'&&/^\/v[12]\//.test(location.pathname);
 if(globalThis.zetaTouchConnected||!(room()||chatFrame()))return;
 globalThis.zetaTouchConnected=true;
 if(top){
  let scene=null,transfer=null,resume=null;
  // The old launcher can remain in the document after Chrome reloads the extension.
  const existing=[...document.documentElement.children].find(child=>
   child.tagName==='BUTTON'&&child.textContent==='✧ 터치 장면'&&child.style.zIndex==='2147483646');
  existing?.remove();
  const button=document.createElement('button');button.type='button';button.textContent='✧ 터치 장면';
  button.style.cssText='position:fixed;left:18px;bottom:25px;z-index:2147483646;padding:12px 19px;border-radius:30px;border:1px solid #e4c7a888;background:#29212fe8;color:#f5dfbb;font:13px system-ui;cursor:pointer;box-shadow:0 8px 30px #0004';
  function open(snapshot){
   if(!room())return false;
   if(snapshot&&scene)return false;
   if(!scene){
    transfer=snapshot?{...snapshot,id:crypto.randomUUID(),attached:false}:null;
    const page='src/scene/panel.html?novel=1&scene=1'+(transfer?'&handoff='+transfer.id:'');
    const url=chrome.runtime.getURL(page);
    scene=ZetaSceneOverlay.mountSceneOverlay(document,{
     url,
     requestClose:transfer?(frame,dispose)=>{
      // Before the iframe attaches, the original sidebar state is still authoritative.
      if(!transfer.attached){dispose();return;}
      frame.contentWindow?.postMessage({channel:'zeta-touch-v1',type:'scene-close'},chrome.runtime.getURL('').slice(0,-1));
     }:null,
     onClose:()=>{
      if(transfer?.url===location.href)resume=transfer;
      scene=null;transfer=null;
     }
    });
   }
   return true;
  }
  button.addEventListener('click',()=>open());document.documentElement.append(button);
  const refresh=()=>{button.hidden=!room();if(!room()&&scene)scene.close();};refresh();setInterval(refresh,1000);
  const matchesTransfer=request=>scene&&room()&&transfer?.url===location.href&&transfer.key===request.key&&transfer.id===request.handoff;
  chrome.runtime.onMessage.addListener((request,sender,respond)=>{
   if(sender.id!==chrome.runtime.id||request?.channel!=='zeta-touch-v1')return false;
   if(request.type==='room-location'&&room())respond({ok:true,context:{url:location.href}});
   if(request.type==='open-scene'){
    if(!room()||request.url!==location.href||!request.key){
     respond({ok:false,code:'room_changed',message:'대화방이 바뀌었어요. 현재 방에 다시 연결해 주세요.'});
    }else if(open({url:request.url,key:request.key,state:request.state})){
     respond({ok:true,context:{}});
    }else respond({ok:false,message:'이 대화방의 전체 화면이 이미 열려 있어요.'});
   }
   if(request.type==='scene-handoff'){
    const matches=matchesTransfer(request);
    if(matches)transfer.attached=true;
    respond({ok:true,context:matches?transfer.state:null});
   }
   if(request.type==='scene-return'){
    if(!matchesTransfer(request)){
     respond({ok:false,code:'room_changed',message:'현재 연결된 제타 대화방을 확인해 주세요.'});
    }else{
     if(request.state)transfer.state=request.state;
     const current=scene;
     respond({ok:true,context:{}});
     setTimeout(()=>current.close(),0);
    }
   }
   if(request.type==='scene-resume'){
    const matches=!scene&&room()&&resume?.url===location.href&&resume.key===request.key;
    const state=matches?resume.state:null;
    if(matches)resume=null;
    respond({ok:true,context:state});
   }
   return false;
  });
 }
 const adapter=new ZetaComposer.Composer(document,location);
 chrome.runtime.onMessage.addListener((request,sender,respond)=>{
  if(sender.id!==chrome.runtime.id||request?.channel!=='zeta-touch-v1')return false;
  try{adapter.context();}catch{return false;}
  if(!['context','prepare','stage','send','sendChoice','startOpening','selectOpeningProfile'].includes(request.type))return false;
  Promise.resolve().then(()=>request.type==='context'?adapter.context():adapter[request.type](request)).then(
   context=>respond({ok:true,context}),error=>respond({ok:false,code:error.code||'failed',message:error.message})
  );return true;
 });
})();
