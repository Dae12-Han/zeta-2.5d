(() => {
 'use strict';
 const {scaleFace,scaleEyes,placement,project,pickTouch}=globalThis.ZetaOfficialHoverPolicy;

 function start({root,signal,resolve,notify,registerPick,zoneIssue,supportsSurface,readCalibration,onActors,gaze,watchGesture}){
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
  let eyeJob=null;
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
  function withHitLayers(layers,read){
   const passive=layers.filter(image=>getComputedStyle(image).pointerEvents==='none');
   if(!passive.length)return read(false);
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
    return read(true);
   }finally{
    sheets.pop();
   }
  }
  // The VN's transparent stage captures native clicks over passive sprites.
  // Match only its empty, full-stage sibling, never a control or a modal.
  function stageLayer(target,image){
   if(!target?.matches('div:empty:not([role],[tabindex],[aria-label],[contenteditable])'))return false;
   const stage=target.parentElement;
   if(!stage?.contains(image)||!stage.contains(actors[0].dialogue)||target.contains(image))return false;
   const css=getComputedStyle(target);
   if(css.position!=='absolute'||css.zIndex!=='0'||css.backgroundColor!=='rgba(0, 0, 0, 0)'||
      css.backgroundImage!=='none'||getComputedStyle(image).mixBlendMode!=='plus-lighter')return false;
   const box=stage.getBoundingClientRect(),layer=target.getBoundingClientRect();
   return ['x','y','width','height'].every(key=>Math.abs(box[key]-layer[key])<1);
  }
  function clearMargin(actor,box,area){
   if(!actor?.bands||!supportsSurface(actor.image))return false;
   const {bands}=actor;
   const rows=bands.length/box.height;
   const first=Math.max(0,Math.floor((area.top-box.y-1)*rows));
   const last=Math.min(bands.length-1,Math.floor((area.top+area.height-box.y+1)*rows));
   for(let i=first;i<=last;i++){
    const [l,r]=bands[i];
    if(l<r && area.left+area.width+1>=box.x+l*box.width && area.left-1<=box.x+r*box.width)return false;
   }
   return true;
  }
  // Replies can replace the entire dialogue, including the speaker name.
  // Only an unambiguous portrait under the pointer may substitute for it.
  function pointedActor(point){
   let candidate=null,waiting=null;
   for(const actor of actors){
    const {image}=actor;
    const rect=image.getBoundingClientRect();
    const style=getComputedStyle(image);
    const box=placement(actor,rect,style.objectPosition).source;
    if(point.x<box.x||point.x>=box.x+box.width||point.y<box.y||point.y>=box.y+box.height)continue;
    if(clearMargin(actor,box,{left:point.x,top:point.y,width:0,height:0}))continue;
    if(style.mixBlendMode!=='plus-lighter'||!actor.face)return null;
    if(actor.bands===undefined){
     waiting=actor;
     continue;
    }
    if(candidate||!actor.bands)return null;
    candidate=actor;
   }
   // An unresolved image can anchor a scene watch, never a visible gaze.
   if(waiting)return {actor:waiting,waiting:true};
   return candidate&&{actor:candidate,waiting:false};
  }
  function touchExposed(image,point,target,testedLayers){
   if(target===image)return true;
   if(!stageLayer(target,image))return false;
   for(const el of document.elementsFromPoint(point.x,point.y)){
    if(el===image)return true;
    if(el===target)continue;
    const other=actors.find(a=>a.image===el);
    if(!other)return false;
    // pickPortrait already proved each other candidate transparent at
    // this pixel. A whole silhouette band can cover the gap again.
    if(testedLayers){
     if(!testedLayers.includes(el)||!supportsSurface(el))return false;
     continue;
    }
    const box=placement(other,el.getBoundingClientRect(),getComputedStyle(el).objectPosition).source;
    if(!clearMargin(other,box,{left:point.x,top:point.y,width:0,height:0}))return false;
   }
   return false;
  }
  // An absolute canvas can paint above an in-flow portrait that covers
  // the speaker. Ancestor clips and player controls can hide just one eye.
  function eyesExposed(image,patch,points){
   const layers=[image],boxes=new Map(),overlaps=[];
   for(const other of actors){
    if(other.image===image)continue;
    const rect=other.image.getBoundingClientRect();
    if(rect.left>=patch.left+patch.width||rect.right<=patch.left||
       rect.top>=patch.top+patch.height||rect.bottom<=patch.top)continue;
    const style=getComputedStyle(other.image);
    // A transparent letterbox does not obscure the neighbouring actor.
    const box=style.backgroundImage==='none'&&style.backgroundColor==='rgba(0, 0, 0, 0)'
     ? placement(other,rect,style.objectPosition).source
     : {x:rect.left,y:rect.top,width:rect.width,height:rect.height};
    // The pointer may be clear while an eye overlaps a still-loading margin.
    if(other.face&&other.bands===undefined&&needsOutline(other))return undefined;
    if(clearMargin(other,box,patch))continue;
    boxes.set(other.image,box);
    const left=Math.max(patch.left,box.x,rect.left,0);
    const top=Math.max(patch.top,box.y,rect.top,0);
    const right=Math.min(patch.left+patch.width,box.x+box.width,rect.right,innerWidth);
    const bottom=Math.min(patch.top+patch.height,box.y+box.height,rect.bottom,innerHeight);
    if(left>=right||top>=bottom)continue;
    layers.push(other.image);
    overlaps.push({x:(left+right)/2,y:(top+bottom)/2});
   }
   // Enable passive portraits once for all probes. Only skip known empty
   // object-fit margins, never an unknown foreground element.
   return withHitLayers(layers,()=>points.concat(overlaps).every(({x,y})=>{
    const top=document.elementFromPoint(x,y);
    if(top===image)return true;
    const stage=stageLayer(top,image);
    if(!boxes.size&&!stage)return false;
    for(const element of document.elementsFromPoint(x,y)){
     if(element===image)return true;
     if(stage&&element===top)continue;
     const box=boxes.get(element);
     if(!box||(x>=box.x&&x<box.x+box.width&&y>=box.y&&y<box.y+box.height))return false;
    }
    return false;
   }));
  }
  function locate(point,pressed){
   const target=point && document.elementFromPoint(point.x,point.y);
   const blocked=!target||target===root.host||actors[0]?.dialogue.contains(target)||
    target.closest('button,[role="button"],[role="dialog"],[role="menu"],[role="menuitem"],a,input,textarea,select,[contenteditable],video');
   const zones=[],candidates=[],layers=[];
   let owner;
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
    if(!face){
     if(under)candidates.push({actor,zones:[],source:placement(actor,rect,getComputedStyle(image).objectPosition).source});
     continue;
    }
    const projected=project(face,rect,getComputedStyle(image).objectPosition);
    if(pressed&&actor.token===pressed.token){
     owner={actor,zone:projected.find(zone=>zone.part===pressed.zone.part)};
    }
    // A clipped patch still participates in ambiguity, even behind the front sprite.
    if(under)candidates.push({actor,zones:projected,source:projected[0].source});
    zones.push(...projected.filter(zone=>!zoneIssue(zone,rect)));
   }
   const {match,waiting,background}=uncertain?{}:pickTouch(candidates,point,pressed);
   if(background&&!blocked&&owner&&zones.includes(owner.zone)&&supportsSurface(owner.actor.image)&&
      (target===owner.actor.image||stageLayer(target,owner.actor.image))){
    return {target,zones,blocked,hit:{token:owner.actor.token,zone:owner.zone,background:true}};
   }
   const exposed=match&&zones.includes(match.zone)&&supportsSurface(match.actor.image)&&
    withHitLayers(layers,changed=>touchExposed(match.actor.image,point,
     changed?document.elementFromPoint(point.x,point.y):target,match.onPortrait||match.near?layers:null));
   return {target,zones,blocked,waiting,hit:exposed?{
    token:match.actor.token,zone:match.zone,onPortrait:match.onPortrait,near:match.near
   }:null};
  }
  registerPick?.({
   pick(x,y,pressed){
    if(paused||signal.aborted||document.hidden||!sameScene(resolve()))return null;
    return locate({x,y},pressed).hit;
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
   const {target,zones,blocked,waiting,hit:selection}=paused?{zones:[],blocked:true}:locate(point);
   // Outline detection is optional. Publish all touch zones and the actor
   // picker first, then share the serial eye queue without rewriting a face.
   if(!pending&&!eyeJob&&!paused){
    const next=actors.find(a=>a.face&&a.bitmapSize&&(
     (a.bands===undefined&&needsOutline(a))||
     (a.coverage===undefined&&(selection?.token===a.token||a===waiting))));
    if(next)requestEyes(next);
   }
   if(blocked)gaze.reset();
   else if(gaze.paint(requestEyes,eyesExposed))schedulePaint();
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
  function needsOutline(actor){
   return getComputedStyle(actor.image).mixBlendMode==='plus-lighter';
  }
  function submit(){
   if(!ready)return;
   if(pending && detecting)port.postMessage({id,url:pending.url,outline:needsOutline(pending)});
   else if(eyeJob)port.postMessage({id:eyeJob.id,url:eyeJob.actor.url,eyesOnly:true,outline:eyeJob.outline});
  }
  function sameScene(next){
   return actors.length===next.length&&actors.every(({image,url,name,width,height},i)=>
    image===next[i].image&&url===next[i].url&&name===next[i].name&&
    width===image.naturalWidth&&height===image.naturalHeight);
  }
  function sameDialogue(next){
   return sameScene(next)&&actors[0]?.dialogue===next[0]?.dialogue;
  }
  function matches(actor,bitmap){
   return !!bitmap&&actor.bitmapSize?.width===bitmap.width&&actor.bitmapSize?.height===bitmap.height;
  }
  // Only raw automatic results are cached. A null eye result prevents repeat
  // inference on every move, while undefined means no attempt has been made.
  function remember(actor,face,eyes,bands,coverage){
   if(!actor.bitmapSize)return;
   cache.delete(actor.url);
   if(cache.size>=12)cache.delete(cache.keys().next().value);
   cache.set(actor.url,{...actor.bitmapSize,face,eyes,bands,coverage});
  }
  function applyToCopies(source,face){
   const original=scaleFace(face,source.bitmapSize);
   for(const actor of actors){
    if(actor.url===source.url&&matches(actor,source.bitmapSize)){
     actor.face=scaleFace(original,actor);
    }
   }
  }
  function finish(face,automatic=false,bands,coverage){
   detecting=false;
   clearTimeout(timer);
   if(signal.aborted||!pending)return;
   if(document.hidden||!sameScene(resolve()))return refresh();
   if(automatic){
    if(face)pending.bitmapSize??={width:face.width,height:face.height};
    const {eyes=null,...touch}=matches(pending,face)?face:{};
    face=touch.zones?touch:null;
    // Null records a failed attempt so re-entry cannot keep retrying it.
    const validBands=matches(pending,touch)?bands:null;
    const outline=needsOutline(pending)?validBands??null:undefined;
    remember(pending,face,eyes,outline,matches(pending,coverage)?coverage:null);
   }
   // Each image must establish its own bitmap size before sharing coordinates.
   pending.face=scaleFace(face,pending);
   const cached=cache.get(pending.url);
   if(matches(pending,cached)){
    pending.eyes=scaleEyes(cached.eyes,cached,pending);
    pending.bands=cached.bands;
    pending.coverage=cached.coverage;
   }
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
  // The optional outline belongs to the image. A hover-only request also
  // depends on the active dialogue and selected speaker.
  function requestEyes(actor,scene){
   if(eyeJob||pending||paused||signal.aborted||!actors.includes(actor))return;
   const job=eyeJob={id:++id,actor,outline:needsOutline(actor)};
   if(scene)job.watch=watchGesture(scene,()=>cancelEyes(job));
   job.timer=setTimeout(()=>{
    if(eyeJob!==job)return;
    if(ready)port.postMessage(null);
    finishEyes(job,null);
   },15000);
   if(!frame.isConnected)root.append(frame);
   submit();
  }
  function cancelEyes(job,abort=true){
   if(!job||job!==eyeJob)return;
   eyeJob=null;
   job.watch?.cancel();
   clearTimeout(job.timer);
   if(abort&&ready)port.postMessage(null);
  }
  function finishEyes(job,result,bands,coverage){
   const {actor}=job;
   const valid=!signal.aborted&&!document.hidden&&job===eyeJob&&job.id===id&&
    actors.includes(actor)&&(!job.watch||job.watch.valid())&&sameDialogue(resolve());
   cancelEyes(job,false);
   if(!valid)return;
   const cached=cache.get(actor.url);
   const prior=matches(actor,cached)?cached:null;
   const eyes=matches(actor,result)?result.eyes??null:null;
   const validBands=matches(actor,result)?bands:null;
   const outline=job.outline?validBands??null:undefined;
   const pixels=matches(actor,coverage)?coverage:prior?.coverage??null;
   remember(actor,prior?.face??null,eyes,outline,pixels);
   for(const other of actors){
    if(other.url===actor.url&&matches(other,actor.bitmapSize)){
     other.eyes=scaleEyes(eyes,actor.bitmapSize,other);
     other.bands=outline;
     other.coverage=pixels;
    }
   }
   // The view holds the current pointer and its own scene watch. Completion
   // after a press, edit or leave must never start a new gaze by itself.
   schedulePaint();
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
   const cached=cache.get(actor.url);
   if(saved)return finish(saved);
   if(cached?.face&&matches(actor,cached))return finish(cached.face);
   detecting=true;
   if(!frame.isConnected)root.append(frame);
   submit();
   timer=setTimeout(()=>{
    id++;
    if(ready)port.postMessage(null);
    finish(null,true);
   },15000);
  }
  port.onmessage=({data})=>{
   if(data.ready){ready=true;submit();return;}
   if(eyeJob&&data.id===eyeJob.id)return finishEyes(eyeJob,data.face,data.bands,data.coverage);
   if(data.id===id&&pending&&detecting){
    pending.stage=data.stage;
    finish(data.face,true,data.bands,data.coverage);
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
    cancelEyes(eyeJob,false);
    detecting=false;
    gaze.reset();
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
   }else if(actors[0]?.dialogue!==next[0]?.dialogue){
    // A player can swap dialogue containers without replacing the cast or
    // shared editor. Retire only speaker-specific work, keeping touch zones.
    cancelEyes(eyeJob);
    gaze.reset();
    actors.forEach((actor,i)=>{actor.dialogue=next[i].dialogue;});
   }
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
    // Release the shared surface synchronously before the direct touch listener.
    if(event.buttons||type==='pointerdown'||type==='pointerup')gaze.reset();
    else if(type==='pointermove')gaze.move(actors,point,pointedActor);
    schedulePaint();
   },options);
  }
  function leave(){gaze.reset();point=null;clearCursor();if(debug)schedulePaint();}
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
   gaze.reset();
   cancelEyes(eyeJob);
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
