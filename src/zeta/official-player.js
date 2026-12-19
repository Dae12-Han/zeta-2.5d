(() => {
 const playerOrigin='https://labs.zeta-ai.io';
 const wrapperOrigin='https://zeta-ai.io';
 const assetOrigin='https://assets-labs.zeta-ai.io';
 const roomPath=/^\/[^/]+\/vn\/rooms\/[^/]+\/?$/;
 const setting = 'officialTouchEnabled';
 const editorPrompt = '제타에서 답장 입력창을 하나만 열고 다시 담아 주세요.';
 const cheekActions = {
  M9: '*볼을 손가락으로 콕 찌른다.*',
  M10: '*볼을 살짝 잡아당긴다.*'
 };

 const roomKey=()=>location.origin===playerOrigin&&roomPath.test(location.pathname)?
  playerOrigin+location.pathname.replace(/\/$/,''):null;
 if(location.origin!==playerOrigin || globalThis.ZetaOfficialPlayer)return;
 if(window!==window.top){
  if(window.parent!==window.top||!document.referrer)return;
  if(new URL(document.referrer).origin!==wrapperOrigin)return;
 }
 const {createOfficialComposer} = globalThis.ZetaOfficialInput;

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
 function readDialogue(dialogue,nodes,replyForm){
  // A reply form can include visible counters and validation messages.
  // Never exclude the dialogue itself if a form wraps the entire player.
  const walker=document.createTreeWalker(dialogue,NodeFilter.SHOW_TEXT,{
   acceptNode(node){
    const element=node.parentElement;
    if(replyForm?.contains(element))return NodeFilter.FILTER_REJECT;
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
   nodes.push(node);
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
 function sceneSprites(dialogue){
  for(let area=dialogue.parentElement;area&&area!==document.documentElement;area=area.parentElement){
   const sprites=[...area.querySelectorAll('img[alt]')].flatMap(image=>{
    const name=image.alt.trim();
    if(!name||image.closest('button,[role="button"],[role="dialog"]')||
       !visible(image)||getComputedStyle(image).objectFit!=='contain')return [];
    const url=assetURL(image),{width,height}=image.getBoundingClientRect();
    return url&&width>=48&&height>=64?[{image,url,name:name.slice(0,80)}]:[];
   });
   if(sprites.length)return sprites;
  }
  return [];
 }
 function sceneSprite(dialogue,text,selected){
  const sprites=sceneSprites(dialogue);
  if(selected)return sprites.find(sprite=>sprite.image===selected.image && sprite.url===selected.url);
  if(sprites.length===1)return sprites[0];
  const speaker=text.split('\n',1)[0].trim();
  const matches=sprites.filter(sprite=>sprite.name===speaker);
  return matches.length===1?matches[0]:null;
 }

 function scene(editor,selected){
  const key=roomKey();
  if(!key || document.hidden)return null;
  const dialogue=playerDialogue();
  if(!dialogue)return null;
  const nodes=[];
  const form=editor?.closest('form,[role="form"]');
  const replyForm=form && form!==dialogue && dialogue.contains(form)?form:null;
  const line=readDialogue(dialogue,nodes,replyForm);
  const sprite=sceneSprite(dialogue,line,selected);
  return sprite ? {key,dialogue,line,sprite,nodes,replyForm} : null;
 }
 function matches(start,editor,selected){
  const now=scene(editor,selected);
  return !!now && now.key===start.key && now.dialogue===start.dialogue &&
   now.line===start.line && now.sprite.image===start.sprite.image &&
   now.sprite.url===start.sprite.url && now.sprite.name===start.sprite.name;
 }

 // A → B → A must invalidate the press even if the final snapshot matches.
 function watchGesture({dialogue,sprite,line,nodes,replyForm},onInvalid){
  let stale=false;
  const containsLine=element=>nodes.some(node=>element.contains(node));
  function inspect(records){
   if(stale || !records.length)return;
   // A synchronous round trip may already be invisible in the final DOM.
   for(const record of records){
    const {target,type,attributeName,removedNodes}=record;
    const changesImage=target===sprite.image && ['src','srcset','alt'].includes(attributeName);
    const hidesActor=attributeName==='hidden' && target.contains(sprite.image);
    if(changesImage || hidesActor ||
       (type==='characterData' && nodes.includes(target)) ||
       (type==='childList' && [...removedNodes].some(node=>node.contains(sprite.image)||containsLine(node))) ||
       (['hidden','aria-hidden'].includes(attributeName) && containsLine(target))){
     invalidate();
     return;
    }
   }
   if(!visible(sprite.image))return invalidate();
   // Use the same visible text filter as scene() for additions and styling.
   // Editor decorations can change during the native input transaction.
   const current=[];
   if(readDialogue(dialogue,current,replyForm)!==line || current.length!==nodes.length ||
      current.some((node,i)=>node!==nodes[i]))invalidate();
  }
  function invalidate(){
   cancel();
   onInvalid?.();
  }
  function cancel(){
   stale=true;
   observer.disconnect();
  }
  const observer=new MutationObserver(inspect);
  observer.observe(dialogue,{
   subtree:true,childList:true,characterData:true,
   attributeFilter:['hidden','aria-hidden','class','style']
  });
  // Watch only the selected actor and its containers during this press.
  // An animation changing the transform alone must not cancel a gesture.
  observer.observe(sprite.image,{attributeFilter:['src','srcset','alt','hidden','class','style']});
  for(let parent=sprite.image.parentElement;parent;parent=parent.parentElement){
   if(dialogue.contains(parent))continue;
   observer.observe(parent,{childList:true,attributeFilter:['hidden','class','style']});
  }
  return {
   valid(){inspect(observer.takeRecords());return !stale;},
   cancel
  };
 }

 // The verified editor belongs to the room. A toggle only ends the gesture session.
 let binding={};
 let session=null, enabled=false, room=null, revision=0;
 // A small control should not intercept the player's existing controls.
 let layoutFrame=0;
 const controls='button,a[href],[role="button"],input,textarea,[contenteditable="true"]';
 // A free row starts at the top margin or just below a native control.
 function toggleSlot(obstacles,{width,height}){
  const edge=10;
  const tops=new Set([edge]);
  for(const box of obstacles){
   if(box.bottom>=edge && box.bottom+height<=innerHeight)tops.add(Math.ceil(box.bottom));
  }
  for(const top of [...tops].sort((a,b)=>a-b)){
   if(top+height>innerHeight)break;
   const gaps=[];
   let left=edge;
   for(const box of obstacles){
    if(box.bottom<=top || box.top>=top+height || box.right<=left)continue;
    const right=Math.min(box.left,innerWidth-edge);
    if(right-left>=width)gaps.push({left,right});
    left=Math.max(left,box.right);
   }
   if(innerWidth-edge-left>=width)gaps.push({left,right:innerWidth-edge});
   if(!gaps.length)continue;
   // Prefer the original corners, then center the button in the widest gap.
   if(gaps.at(-1).right===innerWidth-edge)return {top,right:edge};
   if(gaps[0].left===edge)return {top,right:innerWidth-edge-width};
   const gap=gaps.reduce((a,b)=>a.right-a.left>=b.right-b.left?a:b);
   return {top,right:innerWidth-(gap.left+gap.right+width)/2};
  }
  return null;
 }
 function positionToggle(){
  if(layoutFrame || !room)return;
  layoutFrame=requestAnimationFrame(()=>{
   layoutFrame=0;
   if(!host.isConnected)return;
   const obstacles=[...document.querySelectorAll(controls)]
    .filter(visible).map(node=>node.getBoundingClientRect())
    .filter(box=>box.bottom>0 && box.top<innerHeight && box.right>0 && box.left<innerWidth)
    .sort((a,b)=>a.left-b.left);
   for(const compact of [false,true]){
    button.classList.toggle('compact',compact);
    const slot=toggleSlot(obstacles,button.getBoundingClientRect());
    if(!slot)continue;
    host.style.right=slot.right+'px';
    host.style.top=slot.top+'px';
    host.style.visibility='visible';
    return;
   }
   // A fully covered player must still allow native menus to be dismissed.
   host.style.visibility='hidden';
  });
 }
 const layoutObserver=new MutationObserver(records=>{
  if(records.some(({target,type})=>type==='childList'||target.matches(controls)||target.querySelector(controls))){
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
   button{display:flex;align-items:center;gap:6px;cursor:pointer;pointer-events:auto;white-space:nowrap}
   button:focus-visible{outline:2px solid #c8bfff;outline-offset:2px}
   button:before{content:"";width:7px;height:7px;border-radius:50%;background:#aaa}
   button[aria-pressed=true]:before{background:#90edcf}
   button.compact{box-sizing:border-box;width:44px;height:32px;padding:5px;font-size:0;gap:0}
   button.compact:before{width:18px;height:18px;flex:none}
   button.compact[aria-pressed=true]:before{margin-left:auto}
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
  session?.gesture?.cancel();
  session?.controller.abort();
  session=null;
  inform('');
 }
 function detach(){
  layoutObserver.disconnect();
  window.removeEventListener('resize',positionToggle);
  window.removeEventListener('scroll',positionToggle,true);
  cancelAnimationFrame(layoutFrame);
  layoutFrame=0;
  host.remove();
 }
 function mountCheeks({targets,controller,composer}){
  const cheeks=globalThis.ZetaOfficialCheek.createCheekSession({
   ...globalThis.ZetaOfficialCheekView.createCheekView(),
   begin(target,invalidate){
    const handle=begin(target,invalidate);
    if(!handle){
     // Leave unrelated editors and ambiguous reply boxes to the page.
     return composer.isComposing() && composer.editor()===document.activeElement?{deferred:true}:null;
    }
    return {...handle,commit:id=>handle.commit(cheekActions[id])};
   }
  });
  globalThis.ZetaOfficialCheekPointer.mount({
   pick:targets.pick,session:cheeks,signal:controller.signal,
   isEditorScroll:target=>target===binding.node
  });
 }
 function sync(){
  const next=roomKey();
  if(next!==room){
   stop();
   binding={};
   room=next;
  }
  if(!room){detach();return;}
  if(!host.isConnected){
   document.documentElement.append(host);
   layoutObserver.observe(document.body,{childList:true,subtree:true,attributeFilter:['hidden','class','style']});
   window.addEventListener('resize',positionToggle);
   window.addEventListener('scroll',positionToggle,{capture:true,passive:true});
  }
  positionToggle();
  if(!enabled)stop();
  else if(!session){
   const controller=new AbortController();
   const composer=createOfficialComposer({signal:controller.signal,binding});
   session={controller,composer};
   session.toggleDebug=globalThis.ZetaOfficialHover.start({
    root,signal:controller.signal,notify:inform,
    registerPick(targets){session.targets=targets;},
    resolve(){
     const dialogue=playerDialogue();
     if(!dialogue || roomKey()!==room)return [];
     return sceneSprites(dialogue).filter(({image})=>image.complete&&image.naturalWidth)
      .map(sprite=>({...sprite,dialogue}));
    }
   });
   // Register after hover so its passive listener sees captured presses too.
   if(session.targets)mountCheeks(session);
  }
  button.textContent=enabled?'터치 켜짐':'터치 꺼짐';
  button.title='캐릭터 터치 '+(enabled?'끄기':'켜기');
  button.setAttribute('aria-pressed',String(enabled));
 }

 // Gesture handlers call begin on pointerdown, then commit once on a valid release.
 // This object stays inside the isolated extension world, never on the page window.
 function begin(target,onInvalid){
  const owner=session;
  if(!owner)return null;
  const selected=target && owner.targets?.actorFor(target.token);
  if(target && !selected)return null;
  const editor=owner.composer.editor();
  const start=scene(editor,selected);
  if(!start || start.key!==room)return null;
  // Even a deferred press owns its notice while the previous write settles.
  owner.gesture?.cancel();
  owner.gesture=null;
  if(target && owner.composer.isComposing()){
   inform('글자 입력을 마친 뒤 다시 담아 주세요.');
   return null;
  }
  if(!editor){
   inform(editorPrompt);
   return null;
  }
  inform('');
  const gesture=watchGesture(start,onInvalid);
  owner.gesture=gesture;
  let finished=false;
  const currentScene=()=>session===owner && gesture.valid() && matches(start,editor,selected);
  return {
   image:start.sprite.image,
   signal:owner.controller.signal,
   valid(){
    if(!currentScene())return false;
    const now=owner.composer.editor();
    if(now===editor)return true;
    if(owner.gesture===gesture)inform(now?'답장 입력창이 바뀌었어요. 내용을 확인한 뒤 다시 담아 주세요.':editorPrompt);
    return false;
   },
   cancel:gesture.cancel,
   // The view can outlive a duplicate or an 80ms composer check.
   watchView(generation,notify){
    const view=watchGesture(start,()=>notify(generation));
    const dispose=()=>{
     view.cancel();
     owner.controller.signal.removeEventListener('abort',abort);
    };
    function abort(){dispose();notify(generation);}
    owner.controller.signal.addEventListener('abort',abort,{once:true});
    return {valid:()=>session===owner && view.valid() && matches(start,editor,selected),dispose};
   },
   async commit(action){
    if(finished)return false;
    finished=true;
    try{
     const result=await owner.composer.stage(action,currentScene,editor);
     return result.changed;
    }catch(error){
     if(session===owner && owner.gesture===gesture)inform(error.code && typeof error.code==='string'?error.message:'입력창을 확인해 주세요.');
     return false;
    }finally{
     gesture.cancel();
     if(owner.gesture===gesture)owner.gesture=null;
    }
   }
  };
 }
 globalThis.ZetaOfficialPlayer=Object.freeze({begin,pick:(x,y)=>session?.targets?.pick(x,y)??null});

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
  if(event.shiftKey&&session?.toggleDebug){session.toggleDebug();return;}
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
 window.addEventListener('pagehide',()=>{stop();binding={};detach();});
 window.addEventListener('pageshow',event=>{if(event.persisted)load();});
 load();
})();
