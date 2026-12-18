(() => {
 const playerOrigin='https://labs.zeta-ai.io';
 const wrapperOrigin='https://zeta-ai.io';
 const assetOrigin='https://assets-labs.zeta-ai.io';
 const roomPath=/^\/[^/]+\/vn\/rooms\/[^/]+\/?$/;
 const setting = 'officialTouchEnabled';

 const roomKey=()=>location.origin===playerOrigin&&roomPath.test(location.pathname)?
  playerOrigin+location.pathname.replace(/\/$/,''):null;
 if(location.origin!==playerOrigin || globalThis.ZetaOfficialPlayer)return;
 if(window!==window.top){
  if(window.parent!==window.top||!document.referrer)return;
  if(new URL(document.referrer).origin!==wrapperOrigin)return;
 }
 const {officialEditor,createOfficialComposer} = globalThis.ZetaOfficialInput;

 function visible(element){
  return Boolean(element.getClientRects().length&&element.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}));
 }
 function label(button){
  return (button.getAttribute('aria-label')||button.title||button.textContent).trim();
 }
 function playerDialogue(){
  const buttons=[...document.querySelectorAll('button,[role="button"]')].filter(visible);
  const next=buttons.find(button=>['다음으로','Next'].includes(label(button)));
  const previous=buttons.find(button=>['뒤로','Previous','Back'].includes(label(button)));
  const report=buttons.find(button=>['신고','Report'].includes(label(button)));
  const directing=buttons.find(button=>['플레이 디렉팅','Play directing'].includes(label(button)));
  const anchor=next||previous||directing;
  if(!anchor||!report||!directing)return null;
  for(let area=anchor.parentElement;area&&area!==document.body;area=area.parentElement){
   if(area.contains(report)&&area.contains(directing))return area;
  }
  return null;
 }
 function readDialogue(dialogue){
  const walker=document.createTreeWalker(dialogue,NodeFilter.SHOW_TEXT,{
   acceptNode(node){
    const element=node.parentElement;
    if(!node.textContent.trim()||element.closest('button,[role="button"],[contenteditable],textarea,[aria-hidden="true"],[role="tooltip"],script,style,svg')||!visible(element)){
     return NodeFilter.FILTER_REJECT;
    }
    return NodeFilter.FILTER_ACCEPT;
   }
  });
  const lines=[];
  let lastBlock=null;
  while(walker.nextNode()){
   const node=walker.currentNode;
   const block=node.parentElement.closest('p,div,li,blockquote,h1,h2,h3,h4')||dialogue;
   if(block===lastBlock)lines[lines.length-1]+=node.textContent;
   else lines.push(node.textContent);
   lastBlock=block;
  }
  return lines.map(line=>line.trim()).filter(Boolean).join('\n').slice(0,5000);
 }
 function assetURL(image){
  try{
   const url=new URL(image.currentSrc||image.src);
   return url.origin===assetOrigin&&url.pathname.startsWith('/assets/')&&!url.username&&!url.password?url.href:null;
  }catch{return null;}
 }
 function sceneSprite(dialogue,text){
  const speaker=text.split('\n',1)[0].trim();
  for(let area=dialogue.parentElement;area&&area!==document.documentElement;area=area.parentElement){
   const sprites=[...area.querySelectorAll('img[alt]')].flatMap(image=>{
    const name=image.alt.trim();
    if(!name||image.closest('button,[role="button"],[role="dialog"]')||
       !visible(image)||getComputedStyle(image).objectFit!=='contain')return [];
    const url=assetURL(image),{width,height}=image.getBoundingClientRect();
    return url&&width>=48&&height>=64?[{image,url,name:name.slice(0,80)}]:[];
   });
   if(sprites.length===1)return sprites[0];
   if(sprites.length>1){
    const matches=sprites.filter(sprite=>sprite.name===speaker);
    return matches.length===1?matches[0]:null;
   }
  }
  return null;
 }

 // Snapshot only at interaction boundaries. Never observe or persist the draft.
 function scene(){
  const key=roomKey();
  if(!key || document.hidden)return null;
  const dialogue=playerDialogue();
  if(!dialogue)return null;
  const line=readDialogue(dialogue);
  const sprite=sceneSprite(dialogue,line);
  const editor=officialEditor(document);
  return sprite && editor ? {key,dialogue,line,sprite,editor} : null;
 }
 function matches(start){
  const now=scene();
  return !!now && now.key===start.key && now.dialogue===start.dialogue &&
   now.line===start.line && now.sprite.image===start.sprite.image &&
   now.sprite.url===start.sprite.url && now.sprite.name===start.sprite.name &&
   now.editor===start.editor;
 }

 let session=null, enabled=false, room=null, revision=0;
 // A small control should not intercept the player's existing controls.
 let layoutFrame=0;
 function positionToggle(){
  if(layoutFrame || !room)return;
  layoutFrame=requestAnimationFrame(()=>{
   layoutFrame=0;
   if(!host.isConnected)return;
   const obstacles=[...document.querySelectorAll('button,a[href],[role="button"],input,textarea,[contenteditable="true"]')]
    .filter(visible).map(node=>node.getBoundingClientRect());
   const {width,height}=button.getBoundingClientRect();
   for(const top of [10,54,98]){
    for(const right of [10,innerWidth-width-10]){
     const left=innerWidth-right-width;
     if(obstacles.some(box=>box.right>left && box.left<left+width &&
       box.bottom>top && box.top<top+height))continue;
     host.style.right=right+'px';
     host.style.top=top+'px';
     return;
    }
   }
  });
 }
 const layoutObserver=new MutationObserver(records=>{
  if(records.some(({target,type})=>type==='childList'||target.matches('button,a,[role="button"],input,textarea,[contenteditable]'))){
   positionToggle();
  }
 });
 const host=document.createElement('div');
 host.dataset.zetaOfficialTouch='';
 const root=host.attachShadow({mode:'open'});
 root.innerHTML=`
  <style>
   :host{all:initial;position:fixed;top:max(10px,env(safe-area-inset-top));right:10px;
    z-index:2147483646;display:flex;align-items:flex-end;flex-direction:column;pointer-events:none}
   button,output{font:600 12px/1.4 system-ui,sans-serif;color:white;background:#201f2be8;
    padding:7px 11px;border:1px solid #ffffff40;border-radius:18px;box-shadow:0 2px 8px #0002}
   button{display:flex;align-items:center;gap:6px;cursor:pointer;pointer-events:auto}
   button:focus-visible{outline:2px solid #c8bfff;outline-offset:2px}
   button:before{content:"";width:7px;height:7px;border-radius:50%;background:#aaa}
   button[aria-pressed=true]:before{background:#90edcf}
   output{max-width:min(240px,80vw);margin-top:6px;border-radius:9px;font-weight:400}
   output:empty{display:none}
  </style>
  <button type="button" aria-label="캐릭터 터치"></button>
  <output role="status"></output>`;
 const button=root.querySelector('button'),status=root.querySelector('output');
 let timer;
 function inform(message){
  clearTimeout(timer);
  status.textContent=message;
  if(message)timer=setTimeout(()=>{status.textContent='';},3500);
 }
 function stop(){
  session?.controller.abort();
  session=null;
  inform('');
 }
 function detach(){
  layoutObserver.disconnect();
  window.removeEventListener('resize',positionToggle);
  cancelAnimationFrame(layoutFrame);
  layoutFrame=0;
  host.remove();
 }
 function sync(){
  const next=roomKey();
  if(next!==room){
   stop();
   room=next;
  }
  if(!room){detach();return;}
  if(!host.isConnected){
   document.documentElement.append(host);
   layoutObserver.observe(document.body,{childList:true,subtree:true,attributeFilter:['hidden','class','style']});
   window.addEventListener('resize',positionToggle);
  }
  positionToggle();
  if(!enabled)stop();
  else if(!session){
   const controller=new AbortController();
   const composer=createOfficialComposer({signal:controller.signal});
   session={controller,composer};
  }
  button.textContent=enabled?'터치 켜짐':'터치 꺼짐';
  button.setAttribute('aria-pressed',String(enabled));
 }

 // Gesture handlers call begin on pointerdown, then commit once on a valid release.
 // This object stays inside the isolated extension world, never on the page window.
 function begin(){
  const owner=session;
  if(!owner)return null;
  const start=scene();
  if(!start || start.key!==room)return null;
  let finished=false;
  const current=()=>session===owner && matches(start);
  return {
   image:start.sprite.image,
   signal:owner.controller.signal,
   async commit(action){
    if(finished)return false;
    finished=true;
    try{
     const result=await owner.composer.stage(action,current);
     return result.changed;
    }catch(error){
     if(session===owner)inform(error.code && typeof error.code==='string'?error.message:'입력창을 확인해 주세요.');
     return false;
    }
   }
  };
 }
 globalThis.ZetaOfficialPlayer=Object.freeze({begin});

 function apply(value){
  revision++;
  enabled=value!==false;
  sync();
 }
 for(const type of ['pointerdown','pointerup','keydown','keyup']){
  button.addEventListener(type,event=>event.stopPropagation());
 }
 button.addEventListener('click',async event=>{
  event.stopPropagation();
  if(!event.isTrusted || button.disabled)return;
  button.disabled=true;
  const previous=enabled;
  apply(!previous);
  const pending=revision;
  try{
   await chrome.storage.local.set({[setting]:enabled});
  }catch{
   if(pending===revision)apply(previous);
   inform('터치 설정을 저장하지 못했어요.');
  }finally{button.disabled=false;}
 });
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local' && Object.hasOwn(changes,setting))apply(changes[setting].newValue);
 });
 async function load(){
  const initial=revision;
  try{
   const values=await chrome.storage.local.get(setting);
   if(initial===revision)apply(values[setting]);
  }catch{
   if(initial===revision){
    apply(false);
    inform('터치 설정을 읽지 못했어요.');
   }
  }
 }
 window.navigation.addEventListener('currententrychange',sync);
 window.addEventListener('pagehide',()=>{stop();detach();});
 window.addEventListener('pageshow',event=>{if(event.persisted)load();});
 load();
})();
