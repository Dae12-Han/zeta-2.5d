(() => {
 'use strict';
 const {scaleFace,placement,project,pickUnique}=globalThis.ZetaOfficialHoverPolicy;

 function start({root,signal,resolve,notify,registerPick,zoneIssue,supportsSurface,readCalibration,onActors}){
  const cache=new Map();
  const frame=document.createElement('iframe');
  frame.hidden=true;
  frame.tabIndex=-1;
  frame.setAttribute('aria-hidden','true');
  const detectorURL=chrome.runtime.getURL('src/character/detect.html');
  frame.src=detectorURL;
  const channel=new MessageChannel();
  const port=channel.port1;
  let ready=false,id=0,actors=[],pending=null,point=null,marked=null,debug=false;
  let refreshFrame=0,paintFrame=0,timer,paused=false,detecting=false;
  const markers=[];
  const moving=new Set();
  const diagnostic=document.createElement('output');
  diagnostic.style.pointerEvents='none';
  const toggle=root.querySelector('button');
  const setStatus=text=>toggle.setAttribute('aria-description',text);
  setStatus('캐릭터를 기다리는 중');
  let previousCursor;
  // The player can draw its own pointer. Render the hand above the scene without
  // taking pointer events away from the underlying player controls.
  const hand=document.createElement('div');
  hand.setAttribute('aria-hidden','true');
  hand.style.cssText='position:fixed;left:0;top:0;width:30px;height:30px;pointer-events:none;visibility:visible;z-index:1;filter:drop-shadow(0 1px 2px #0007)';
  hand.innerHTML=`
   <svg viewBox="0 0 32 32" fill="white" stroke="#211d2b" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M10 28c-1-4-4-6-7-11-2-3 1-5 3-3l4 4L7 7c-.7-3 3-4 4-1l3 8V4c0-3 4-3 4 0v10l2-9c.7-3 4.7-2 4 1l-2 9 3-5c1.5-2.5 5-.7 3.5 2l-2.5 6c-1 4-3 6-4 10Z"/>
    <path d="M10 28c0-3-5-7-6-11-1-3 1-5 4-4v-2c0-4 4-5 6-3 1-3 5-3 6 0 2-2 5 0 5 3 3-1 4 2 3 6l-1 4-4 7ZM8 13l5 2c3 1 2 5-1 5l-3-1m5-11v4m6-4v5m5-2v4"/>
   </svg>`;
  const [openHand,closedHand]=hand.querySelectorAll('path');

  function ownsCursor(){
   return marked.style.cursor==='none'&&marked.style.getPropertyPriority('cursor')==='important';
  }
  function hideCursor(target){
   // A page may replace its inline cursor during hover. Preserve its latest declaration.
   if(marked===target&&ownsCursor())return;
   marked=target;
   previousCursor={value:target.style.cursor,priority:target.style.getPropertyPriority('cursor')};
   target.style.setProperty('cursor','none','important');
  }
  function clearCursor(){
   if(marked&&ownsCursor()){
    marked.style.setProperty('cursor',previousCursor.value,previousCursor.priority);
   }
   marked?.removeAttribute('data-zeta-face-hover');
   marked=null;
   hand.remove();
  }
  // Address exactly the skipped sprites without tagging page nodes or enabling
  // unrelated images. Recompute the path if the player reorders its children.
  function imageSelector(image){
   const path=[];
   for(let node=image;node.parentElement;node=node.parentElement){
    const index=Array.prototype.indexOf.call(node.parentElement.children,node);
    path.push(':nth-child('+(index+1)+')');
   }
   return ':root>'+path.reverse().join('>');
  }
  const hitTestSheet=new CSSStyleSheet();
  let lastSelector='';
  function frontImage(point,layers,target){
   const passive=layers.filter(image=>getComputedStyle(image).pointerEvents==='none');
   if(!passive.length)return target;
   // Even a lone image can be clipped inside its bounding rectangle.
   const selector=passive.map(imageSelector).join(',');
   if(selector!==lastSelector){
    hitTestSheet.replaceSync(selector+'{pointer-events:auto!important}');
    lastSelector=selector;
   }
   const sheets=document.adoptedStyleSheets;
   sheets.push(hitTestSheet);
   try{
    // An inline !important rule can prevent the browser from testing a layer.
    if(passive.some(image=>getComputedStyle(image).pointerEvents==='none'))return null;
    return document.elementFromPoint(point.x,point.y);
   }finally{
    sheets.pop();
   }
  }
  function locate(point){
   const target=point && document.elementFromPoint(point.x,point.y);
   const blocked=!target||target===root.host||actors[0]?.dialogue.contains(target)||
    target.closest('button,[role="button"],[role="dialog"],[role="menu"],[role="menuitem"],a,input,textarea,select,[contenteditable],video');
   const zones=[],candidates=[],layers=[];
   let uncertain=false;
   for(const actor of actors){
    const {image,face}=actor;
    if(!image.isConnected||document.hidden)continue;
    const rect=image.getBoundingClientRect();
    const under=!blocked&&point.x>=rect.left&&point.x<rect.right&&point.y>=rect.top&&point.y<rect.bottom;
    // A sprite can cover a cheek even if its own face has not been detected.
    if(under)layers.push(image);
    // Until a portrait resolves, only its contained image can hide a competing hit.
    if(under&&face===undefined){
     const {source:s}=placement(actor,rect,getComputedStyle(image).objectPosition);
     if(point.x>=s.x&&point.x<s.x+s.width&&point.y>=s.y&&point.y<s.y+s.height)uncertain=true;
    }
    if(!face)continue;
    const projected=project(face,rect,getComputedStyle(image).objectPosition);
    // A clipped patch still participates in ambiguity, even behind the front sprite.
    if(under)candidates.push({actor,zones:projected});
    zones.push(...projected.filter(zone=>!zoneIssue(zone,rect)));
   }
   const match=!uncertain&&pickUnique(candidates,point);
   const exposed=match&&zones.includes(match.zone)&&supportsSurface(match.actor.image)&&
    frontImage(point,layers,target)===match.actor.image;
   return {target,zones,hit:exposed?{token:match.actor.token,zone:match.zone}:null};
  }
  registerPick?.({
   pick(x,y){
    if(paused||signal.aborted||document.hidden||!sameScene(resolve()))return null;
    return locate({x,y}).hit;
   },
   actorFor(token){return actors.find(actor=>actor.token===token);},
   pause(value){
    paused=value;
    leave();
    schedulePaint();
   },
   apply(actor,face){
    if(!actors.includes(actor)||signal.aborted||!sameScene(resolve()))return;
    applyToCopies(actor,face);
    advance();
    schedulePaint();
   }
  });
  function paint(){
   paintFrame=0;
   if(signal.aborted)return;
   // A transform changes the painted position without resizing the image.
   for(const element of moving){
    if(!element.isConnected||!element.getAnimations().some(a=>a.playState==='running')){
     moving.delete(element);
    }
   }
   if(moving.size&&(point||debug))schedulePaint();
   const {target,zones,hit:selection}=paused?{zones:[]}:locate(point);
   const active=selection?.zone;
   const part=active?.part;
   while(markers.length>(debug?zones.length:0))markers.pop().remove();
   if(paused)diagnostic.remove();
   else if(debug){
    diagnostic.textContent=toggle.getAttribute('aria-description')+' · '+actors.length+'명 · '+zones.length+'개'+
     (active?' · 호버 '+active.part:'');
    diagnostic.textContent+=' '+actors.filter(a=>!a.face&&a.stage).map(a=>a.stage).join(', ');
    if(!diagnostic.isConnected)root.append(diagnostic);
    for(const [index,z] of zones.entries()){
     const marker=markers[index]??=document.createElement('div');
     marker.dataset.zone=z.part;
     marker.setAttribute('role','img');
     marker.setAttribute('aria-label',({hair:'머리',left:'왼쪽 볼',right:'오른쪽 볼'})[z.part]+' 인식 영역'+(active===z?' 호버':''));
     marker.style.cssText='position:fixed;pointer-events:none;border-radius:50%;background:#bb93ff40;outline:1px solid #c8bfff';
     if(active===z)marker.style.background='#80ff9970';
     Object.assign(marker.style,{left:z.x-z.rx+'px',top:z.y-z.ry+'px',width:z.rx*2+'px',height:z.ry*2+'px'});
     if(!marker.isConnected)root.append(marker);
    }
   }
   if(marked!==target||!part)clearCursor();
   if(part){
    hideCursor(target);
    marked.dataset.zetaFaceHover=point.down?'down':part;
    const state=point.down?'closed':'open';
    if(hand.dataset.hand!==state){
     hand.dataset.hand=state;
     openHand.style.display=point.down?'none':'';
     closedHand.style.display=point.down?'':'none';
    }
    hand.style.transform='translate3d('+(point.x-15)+'px,'+(point.y-15)+'px,0)';
    if(!hand.isConnected)root.append(hand);
   }
  }
  function schedulePaint(){
   if(!paintFrame)paintFrame=requestAnimationFrame(paint);
  }
  // One inference at a time. An undefined result is queued, null means detection failed.
  function submit(){
   if(ready && pending && detecting)port.postMessage({id,url:pending.url});
  }
  function sameScene(next){
   return actors.length===next.length&&actors.every(({image,url,name,width,height},i)=>
    image===next[i].image&&url===next[i].url&&name===next[i].name&&
    width===image.naturalWidth&&height===image.naturalHeight);
  }
  function applyToCopies(source,face){
   const {width,height}=source.bitmapSize;
   const original=scaleFace(face,source.bitmapSize);
   for(const actor of actors){
    if(actor.url===source.url&&actor.bitmapSize?.width===width&&actor.bitmapSize.height===height){
     actor.face=scaleFace(original,actor);
    }
   }
  }
  function finish(face){
   detecting=false;
   clearTimeout(timer);
   if(signal.aborted||!pending)return;
   if(document.hidden||!sameScene(resolve())){
    refresh();
    return;
   }
   // Each image must establish its own bitmap size before sharing coordinates.
   pending.face=face;
   pending=null;
   advance();
   schedulePaint();
  }
  async function bitmapSize({image,width,height}){
   if(!image.srcset&&!image.closest('picture'))return {width,height};
   // Reuse the decoded resource without a fetch or reading its pixels.
   const bitmap=await createImageBitmap(image);
   try{return {width:bitmap.width,height:bitmap.height};}
   finally{bitmap.close();}
  }
  async function advance(){
   pending=actors.find(actor=>actor.face===undefined);
   if(!pending){
    const missing=actors.filter(actor=>!actor.face).length;
    if(!actors.length)setStatus('캐릭터를 기다리는 중');
    else if(!missing)setStatus('머리와 양쪽 볼 인식 완료');
    else if(missing===actors.length){
     setStatus('얼굴을 찾지 못했어요.');
     notify('얼굴을 찾지 못했어요. 영역 지정을 눌러 주세요.');
    }else{
     setStatus(actors.length+'명 중 '+missing+'명은 영역 지정이 필요해요.');
     notify('인식하지 못한 '+missing+'명은 위치 보정에서 영역 지정을 선택해 주세요.');
    }
    onActors(actors);
    return;
   }
   const request=++id,actor=pending;
   setStatus('얼굴 인식 중');
   // Read applied coordinates first. Only automatic detections are cached.
   let saved,failed=false;
   try{
    actor.bitmapSize=await bitmapSize(actor);
    if(signal.aborted||id!==request)return;
    saved=await readCalibration(actor.url,actor.bitmapSize);
   }catch{failed=true;}
   if(signal.aborted||id!==request||pending?.token!==actor.token)return;
   if(document.hidden||!sameScene(resolve()))return refresh();
   if(failed)notify('보정값을 읽지 못해 자동 인식을 사용해요.');
   if(saved)return finish(scaleFace(saved,actor));
   const cached=cache.get(actor.url);
   if(cached&&cached.width===actor.bitmapSize?.width&&cached.height===actor.bitmapSize?.height){
    return finish(scaleFace(cached,actor));
   }
   detecting=true;
   if(!frame.isConnected)root.append(frame);
   submit();
   timer=setTimeout(()=>{
    id++;
    if(ready)port.postMessage(null);
    finish(null);
   },15000);
  }
  port.onmessage=({data})=>{
   if(data.ready){ready=true;submit();return;}
   if(data.id===id&&pending&&detecting){
    pending.stage=data.stage;
    if(data.face){
     pending.bitmapSize??={width:data.face.width,height:data.face.height};
     if(cache.size>=12)cache.delete(cache.keys().next().value);
     cache.set(pending.url,data.face);
    }
    finish(scaleFace(data.face,pending));
   }
  };
  frame.addEventListener('load',()=>{
   frame.contentWindow.postMessage('zeta-face-port',new URL(detectorURL).origin,[channel.port2]);
  },{once:true,signal});
  const resize=new ResizeObserver(scheduleRefresh);
  function refresh(){
   refreshFrame=0;
   if(signal.aborted)return;
   const next=document.hidden?[]:resolve();
   if(!sameScene(next)){
    id++;
    detecting=false;
    onActors([]);
    clearTimeout(timer);
    clearCursor();
    resize.disconnect();
    if(ready)port.postMessage(null);
    if(!pending&&actors.some(actor=>!actor.face))notify('');
    actors=next;
    for(const actor of actors){
     actor.token=Symbol();
     resize.observe(actor.image);
     actor.width=actor.image.naturalWidth;
     actor.height=actor.image.naturalHeight;
    }
    advance();
   }else actors.forEach((actor,i)=>{actor.dialogue=next[i].dialogue;});
   cancelAnimationFrame(paintFrame);
   paint();
  }
  function scheduleRefresh(){
   if(!signal.aborted&&!refreshFrame)refreshFrame=requestAnimationFrame(refresh);
  }
  const observer=new MutationObserver(scheduleRefresh);
  observer.observe(document.body,{subtree:true,childList:true,characterData:true,
   attributeFilter:['alt','src','srcset','hidden','style','class','aria-hidden']});
  const options={signal,capture:true,passive:true};
  function motion(event){
   if(actors.some(actor=>event.target.contains(actor.image))){
    moving.add(event.target);
    schedulePaint();
   }
  }
  for(const type of ['transitionrun','animationstart'])document.addEventListener(type,motion,options);
  // Also rediscover actors that became visible during the transition.
  for(const type of ['transitionend','transitioncancel','animationend','animationcancel']){
   document.addEventListener(type,scheduleRefresh,options);
  }
  // Scrolling can place the pointer over a different part without a pointermove.
  for(const type of ['pointerover','pointermove','pointerdown','pointerup','wheel']){
   document.addEventListener(type,event=>{
    if(paused||!event.isTrusted||(type!=='wheel'&&event.pointerType!=='mouse'))return;
    point={x:event.clientX,y:event.clientY,down:Boolean(event.buttons&1)};
    schedulePaint();
   },options);
  }
  function leave(){point=null;clearCursor();if(debug)schedulePaint();}
  // Focus moving between player controls must not clear an active pointer.
  window.addEventListener('blur',leave,{signal});
  document.addEventListener('pointerout',e=>{if(!e.relatedTarget)leave();},options);
  document.addEventListener('pointercancel',leave,options);
  document.addEventListener('visibilitychange',()=>{
   // Hidden tabs may not get another animation frame before being shown.
   if(document.hidden){
    cancelAnimationFrame(refreshFrame);
    refresh();
   }else scheduleRefresh();
  },options);
  document.addEventListener('load',e=>{if(e.target instanceof HTMLImageElement)scheduleRefresh();},options);
  window.addEventListener('scroll',schedulePaint,options);
  window.addEventListener('resize',scheduleRefresh,options);
  function toggleDebug(){
   debug=!debug;
   if(!debug)diagnostic.remove();
   schedulePaint();
  }
  document.addEventListener('keydown',e=>{
   if(e.isTrusted && e.altKey && e.shiftKey && e.code==='KeyH' && !e.repeat &&
      !e.target.closest('input,textarea,[contenteditable]')){
    e.preventDefault();
    e.stopImmediatePropagation();
    toggleDebug();
   }
  },{signal,capture:true});
  signal.addEventListener('abort',()=>{
   observer.disconnect();
   resize.disconnect();
   cancelAnimationFrame(refreshFrame);
   cancelAnimationFrame(paintFrame);
   clearTimeout(timer);
   clearCursor();
   port.close();
   diagnostic.remove();
   frame.remove();
   for(const marker of markers)marker.remove();
   toggle.removeAttribute('aria-description');
   moving.clear();
   cache.clear();
  },{once:true});
  scheduleRefresh();
  return toggleDebug;
 }
 globalThis.ZetaOfficialHover={start};
})();
