(()=>{
 const top=window.top===window;
 const zetaOrigin='https://zeta-ai.io',chatOrigin='https://frame.pingpong.ai';
 const nativeProfileInteraction='zeta-touch-profile-interaction';
 const room=()=>location.origin===zetaOrigin&&/^\/[^/]+\/rooms\/[^/]+\/?$/.test(location.pathname);
 const chatFrame=()=>!top&&location.origin===chatOrigin&&/^\/v[12]\//.test(location.pathname);
 if(globalThis.zetaTouchConnected||!(room()||chatFrame()))return;
 globalThis.zetaTouchConnected=true;
 if(top){
  let scene=null,transfer=null,resume=null,profileEditing=null,profileRead=null;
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
      scene=null;transfer=null;profileEditing=null;
      button.textContent='✧ 터치 장면';
     }
    });
   }
   return true;
  }
  function resumeProfileScene(){
   if(!scene||!profileEditing)return;
   profileEditing=null;
   button.textContent='✧ 터치 장면';
   scene.host.hidden=false;
   scene.host.shadowRoot.querySelector('iframe').focus();
  }
  button.addEventListener('click',()=>{
   if(profileEditing)resumeProfileScene();
   else open();
  });
  document.documentElement.append(button);
  function profileEditorTitle(pattern){
   return [...document.querySelectorAll('h1,h2,h3,h4,[role="heading"],[role="dialog"]')].find(node=>{
    const title=node.getAttribute('aria-label')||node.textContent.trim();
    return pattern.test(title)&&node.getClientRects().length;
   });
  }
  function profileEditorFields(title,name){
   const visible=node=>node.getClientRects().length;
   for(let area=title;area&&area!==document.body;area=area.parentElement){
    const descriptions=[...area.querySelectorAll('textarea')].filter(visible);
    if(!descriptions.length)continue;
    if(descriptions.length!==1)return null;
    const names=[...area.querySelectorAll('input:not([type]),input[type="text"]')].filter(visible);
    if(names.length!==1||names[0].value!==name)return null;
    const dismiss=[...area.querySelectorAll('button,[role="button"]')].find(control=>
     /^(취소|닫기|뒤로(?: 가기|가기)?|cancel|close|back|go back)$/i.test(
      (control.getAttribute('aria-label')||control.getAttribute('title')||control.textContent).trim())&&
     !control.disabled&&control.getAttribute('aria-disabled')!=='true'&&visible(control));
    if(dismiss)return {description:descriptions[0],dismiss};
    if(area.matches('dialog,[role="dialog"]'))return null;
   }
   return null;
  }
  const profileReadFailure={ok:false,code:'profile_details_unavailable',message:'프로필 설명을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'};
  function watchProfileDescription({url,key,id,name}){
   const watch={id,url,key,pending:true};
   let report,details;
   watch.result=new Promise(resolve=>{report=resolve;});
   function finish(response){
    if(!watch.pending)return;
    watch.pending=false;
    observer.disconnect();
    clearTimeout(responseTimer);
    clearTimeout(cleanupTimer);
    if(profileRead===watch&&watch.readRequested)profileRead=null;
    report(response);
   }
   const observer=new MutationObserver(()=>{
    if(location.href!==url){finish(profileReadFailure);return;}
    const title=profileEditorTitle(/^대화 프로필 편집$/);
    if(details!==undefined){
     if(!title)finish({ok:true,context:{details}});
     return;
    }
    if(!title)return;
    const fields=profileEditorFields(title,name);
    if(!fields)return;
    details=fields.description.value.trim().slice(0,4000);
    fields.dismiss.click();
    if(!profileEditorTitle(/^대화 프로필 편집$/))finish({ok:true,context:{details}});
   });
   // Reporting a timeout does not cancel the editor click already delivered to Zeta.
   const responseTimer=setTimeout(()=>report(profileReadFailure),4000);
   const cleanupTimer=setTimeout(()=>finish(profileReadFailure),10000);
   watch.cancel=()=>finish(profileReadFailure);
   observer.observe(document.body,{attributes:true,childList:true,subtree:true});
   return watch;
  }
  function relinquishProfileEditor(){
   if(profileRead?.pending)profileRead.cancel();
  }
  for(const type of ['pointerdown','keydown','click','input']){
   document.addEventListener(type,event=>{
    if(event.isTrusted&&profileRead?.pending&&!event.composedPath().includes(scene?.host))relinquishProfileEditor();
   },true);
  }
  window.addEventListener('message',event=>{
   if(!profileRead?.pending||event.origin!==chatOrigin||event.data!==nativeProfileInteraction||!event.source)return;
   if([...document.querySelectorAll('iframe')].some(frame=>frame.contentWindow===event.source))relinquishProfileEditor();
  });
  function refresh(){
   if(profileRead&&profileRead.url!==location.href){relinquishProfileEditor();profileRead=null;}
   button.hidden=!room();
   if(scene&&(!room()||profileEditing&&profileEditing.url!==location.href)){scene.close();return;}
   if(!profileEditing)return;
   const editor=profileEditorTitle(/^대화 프로필 (편집|추가|만들기|생성)$/);
   if(editor)profileEditing.seen=true;
   else if(profileEditing.seen)resumeProfileScene();
  }
  refresh();setInterval(refresh,700);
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
   if(request.type==='scene-profile-description'){
    const {phase,id,url,key,name}=request;
    const matches=profileRead?.id===id&&profileRead.url===url&&profileRead.key===key;
    if(phase==='cancel'&&matches){
     profileRead.cancel();profileRead=null;
     respond({ok:true,context:{}});
    }else if(!room()||url!==location.href||!key||!id||(transfer&&transfer.key!==key)){
     respond(profileReadFailure);
    }else if(phase==='watch'){
     if(profileRead?.pending||profileEditing||typeof name!=='string'||!name||profileEditorTitle(/^대화 프로필 (편집|추가|만들기|생성)$/)){
      respond(profileReadFailure);
     }else{
      profileRead=watchProfileDescription({url,key,id,name});
      respond({ok:true,context:{}});
     }
    }else if(phase==='read'&&matches){
     const current=profileRead;
     current.readRequested=true;
     (async()=>{
      const result=await current.result;
      if(profileRead===current&&!current.pending)profileRead=null;
      respond(location.href===url?result:profileReadFailure);
     })();
     return true;
    }else respond(profileReadFailure);
   }
   if(request.type==='scene-profile-editor'){
    if(!scene||!room()||request.url!==location.href||(transfer&&transfer.key!==request.key)){
     respond({ok:false,code:'room_changed',message:'현재 제타 대화방을 확인해 주세요.'});
    }else{
     profileEditing={url:location.href,seen:false};
     scene.host.hidden=true;
     button.textContent='✧ 장면으로 돌아가기';
     refresh();
     respond({ok:true,context:{}});
    }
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
 if(chatFrame()){
  document.addEventListener('click',event=>{
   if(event.isTrusted&&event.target.closest?.('button[aria-label="Edit chat profile"],[aria-label="My chat profiles"] button')){
    window.top.postMessage(nativeProfileInteraction,zetaOrigin);
   }
  },true);
 }
 chrome.runtime.onMessage.addListener((request,sender,respond)=>{
  if(sender.id!==chrome.runtime.id||request?.channel!=='zeta-touch-v1')return false;
  try{adapter.context();}catch{return false;}
  if(!['context','prepare','stage','send','sendChoice','startOpening','selectOpeningProfile','openingProfileDetails','openOpeningProfileEditor'].includes(request.type))return false;
  (async()=>{
   try{
    // Let a user-initiated edit take ownership before dispatching its native click.
    if(chatFrame()&&request.type==='openOpeningProfileEditor'&&request.expectedName===undefined){
     window.top.postMessage(nativeProfileInteraction,zetaOrigin);
    }
    const context=request.type==='context'?adapter.context():await adapter[request.type](request);
    respond({ok:true,context});
   }catch(error){respond({ok:false,code:error.code||'failed',message:error.message});}
  })();
  return true;
 });
})();
