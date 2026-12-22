(() => {
 'use strict';
 const {placement,project,pickTouch}=globalThis.ZetaOfficialHoverPolicy;
 const {createHoverActors}=globalThis.ZetaOfficialHoverActors;
 const {createHoverOcclusion}=globalThis.ZetaOfficialHoverOcclusion;
 const {createHandCursorView}=globalThis.ZetaOfficialHandCursorView;

 function start({root,signal,resolve,notify,registerPick,createResolution,zoneIssue,supportsSurface,onActors,onDialogueChange,onRefresh,imageRect}){
  const actors=createHoverActors();
  const {actorFor}=actors;
  let point=null,debug=false,press=null;
  let refreshFrame=0,paintFrame=0,paused=false;
  const markers=[];
  const moving=new Set();
  const diagnostic=document.createElement('output');
  diagnostic.style.pointerEvents='none';
  const toggle=root.querySelector('button');
  const setStatus=text=>toggle.setAttribute('aria-description',text);
  setStatus('캐릭터를 기다리는 중');
  const cursor=createHandCursorView({root,signal,onLoad:schedulePaint});
  function actorBox({width,height},rect,position){
   return placement({width,height},rect,position).source;
  }
  const {backgroundExposed,portraitExposed}=createHoverOcclusion({actors,actorBox,imageRect,supportsSurface});

  function locate(point,pressed){
   const target=point && document.elementFromPoint(point.x,point.y);
   const blocked=!target||target===root.host||actors.dialogue?.contains(target)||
    target.closest('button,[role="button"],[role="dialog"],[role="menu"],[role="menuitem"],a,input,textarea,select,[contenteditable],video');
   const zones=[],candidates=[],layers=[];
   let owner;
   let uncertain=false;
   for(const actor of actors.list){
    const {image,face}=actor;
    if(!image.isConnected||document.hidden)continue;
    const rect=imageRect(image);
    const under=!blocked&&point.x>=rect.left&&point.x<rect.right&&point.y>=rect.top&&point.y<rect.bottom;
    // A sprite can cover a cheek even if its own face has not been detected.
    if(under)layers.push(image);
    // Until a portrait resolves, only its contained image can hide a competing hit.
    if(!face){
     if(!under)continue;
     const source=actorBox(actor,rect,getComputedStyle(image).objectPosition);
     if(face===undefined&&point.x>=source.x&&point.x<source.x+source.width&&
        point.y>=source.y&&point.y<source.y+source.height)uncertain=true;
     candidates.push({actor:actor.token,zones:[],coverage:actor.coverage,source});
     continue;
    }
    const projected=project(face,rect,getComputedStyle(image).objectPosition);
    if(pressed&&actor.token===pressed.token){
     owner={actor,zone:projected.find(zone=>zone.part===pressed.zone.part)};
    }
    // A clipped patch still participates in ambiguity, even behind the front sprite.
    if(under)candidates.push({actor:actor.token,zones:projected,coverage:actor.coverage,
     source:projected[0]?.source??actorBox(actor,rect,getComputedStyle(image).objectPosition)});
    zones.push(...projected.filter(zone=>!zoneIssue(zone,rect)));
   }
   const {match,waiting,background}=uncertain?{}:pickTouch(candidates,point,pressed);
   if(background&&!blocked&&owner&&zones.includes(owner.zone)&&supportsSurface(owner.actor.image)&&
      backgroundExposed(target,owner.actor.image)){
    return {target,zones,blocked,hit:{token:owner.actor.token,zone:owner.zone,background:true}};
   }
   const actor=match&&actorFor(match.actor);
   const exposed=actor&&zones.includes(match.zone)&&supportsSurface(actor.image)&&
    portraitExposed(actor.image,point,target,layers,match.onPortrait||match.near);
   return {target,zones,blocked,waiting,hit:exposed?{
    token:match.actor,zone:match.zone,onPortrait:match.onPortrait,near:match.near
   }:null};
  }
  const resolution=createResolution({
   actorFor,
   needsOutline:token=>needsOutline(actorFor(token)),
   isCurrent(token){
    if(signal.aborted||!actorFor(token))return false;
    if(!document.hidden&&actors.matches(resolve()))return true;
    refresh();
    return false;
   },
   onResult(token,result){
    if(actors.applyResult(token,result))schedulePaint();
   },
   onStatus:showStatus,
   onReady(tokens){
    onActors(tokens.map(actorFor));
    schedulePaint();
   }
  });
  registerPick?.({
   pick(x,y,pressed){
    if(paused||signal.aborted||document.hidden||!actors.matches(resolve()))return null;
    return locate({x,y},pressed).hit;
   },
   actorFor,
   setPress(token,part){
    if(signal.aborted)return;
    press=token?{token,zone:{part},pull:null}:null;
    schedulePaint();
   },
   setCheekPull(token,part,shiftX,shiftY){
    if(signal.aborted||!press||press.token!==token||press.zone.part!==part)return;
    press.pull={shiftX,shiftY};
    schedulePaint();
   },
   pause(value){
    paused=value;
    leave();
    schedulePaint();
   },
   apply:resolution.apply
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
   const held=point?.down?press:null;
   const pull=held?.pull;
   const {target,zones,waiting,hit:selection}=paused?{zones:[]}:locate(point,pull?held:null);
   // Supplemental opacity checks never rewrite a saved calibration.
   if(!paused)resolution.requestOutline(dialogueCurrent,selection?.token??waiting);
   // A drag can leave its starting zone but cannot start another gesture.
   const matchesPress=!held||(selection?.token===held.token&&selection.zone.part===held.zone.part);
   const active=matchesPress?selection?.zone:null;
   const part=active?.part;
   while(markers.length>(debug?zones.length:0))markers.pop().remove();
   if(paused)diagnostic.remove();
   else if(debug){
    diagnostic.textContent=toggle.getAttribute('aria-description')+' · '+actors.list.length+'명 · '+zones.length+'개'+
     (active?' · 호버 '+active.part:'');
    diagnostic.textContent+=' '+actors.list.filter(a=>!a.face&&a.stage).map(a=>a.stage).join(', ');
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
   cursor.render(target,part,point,Boolean(held),pull);
  }
  function schedulePaint(){
   if(!paintFrame)paintFrame=requestAnimationFrame(paint);
  }
  function needsOutline(actor){
   return getComputedStyle(actor.image).mixBlendMode==='plus-lighter';
  }
  function dialogueCurrent(){
   return actors.dialogue===resolve()[0]?.dialogue;
  }
  function showStatus(code,missing){
   if(code==='clear')notify('');
   else if(code==='readFailed')notify('보정값을 읽지 못해 자동 인식을 사용해요.');
   else if(code==='resolving')setStatus('얼굴 인식 중');
   else if(code==='waiting')setStatus('캐릭터를 기다리는 중');
   else if(code==='ready')setStatus('머리와 양쪽 볼 인식 완료');
   else if(code==='missing'){
    setStatus('얼굴을 찾지 못했어요.');
    notify('얼굴을 찾지 못했어요. 영역 지정을 눌러 주세요.');
   }else if(code==='partial'){
    setStatus(actors.list.length+'명 중 '+missing+'명은 영역 지정이 필요해요.');
    notify('인식하지 못한 '+missing+'명은 위치 보정에서 영역 지정을 선택해 주세요.');
   }
  }
  const resize=new ResizeObserver(scheduleRefresh);
  function refresh(){
   refreshFrame=0;
   if(signal.aborted)return;
   const next=document.hidden?[]:resolve();
   if(!actors.matches(next)){
    onActors([]);
    cursor.clear();
    resize.disconnect();
    const targets=actors.replace(next);
    for(const {image} of actors.list)resize.observe(image);
    resolution.replace(targets);
   }else if(actors.dialogue!==next[0]?.dialogue){
    // A player can swap dialogue containers without replacing the cast or
    // shared editor. Retire the previous reply's selection, keeping touch zones.
    onDialogueChange();
    resolution.cancelOutline();
    actors.updateDialogue(next);
   }
   onRefresh?.();
   cancelAnimationFrame(paintFrame);
   paint();
  }
  function scheduleRefresh(){
   if(!signal.aborted&&!refreshFrame)refreshFrame=requestAnimationFrame(refresh);
  }
  const observer=new MutationObserver(scheduleRefresh);
  observer.observe(document.body,{subtree:true,childList:true,characterData:true,
   attributeFilter:['alt','src','srcset','hidden','style','class','aria-hidden',
    'placeholder','data-placeholder','aria-label','contenteditable','role','tabindex']});
  const options={signal,capture:true,passive:true};
  function motion(event){
   if(actors.list.some(actor=>event.target.contains(actor.image))){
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
  function leave(){point=null;cursor.clear();if(debug)schedulePaint();}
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
   resolution.dispose();
   observer.disconnect();
   resize.disconnect();
   cancelAnimationFrame(refreshFrame);
   cancelAnimationFrame(paintFrame);
   cursor.clear();
   diagnostic.remove();
   for(const marker of markers)marker.remove();
   toggle.removeAttribute('aria-description');
   moving.clear();
  },{once:true});
  scheduleRefresh();
  return toggleDebug;
 }
 globalThis.ZetaOfficialHover={start};
})();
