(() => {
 const playerOrigin='https://labs.zeta-ai.io';
 const wrapperOrigin='https://zeta-ai.io';
 const roomPath=/^\/[^/]+\/vn\/rooms\/[^/]+\/?$/;
 const setting = 'officialTouchEnabled';
 const editorPrompt = '제타에서 답장 입력창을 하나만 열고 다시 담아 주세요.';
 const touchActions = {
  M2: '*머리를 부드럽게 쓰다듬는다.*',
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

 const {brighten, capture, resolveActors, visible, watchGesture} = globalThis.ZetaOfficialPlayerDOM;
 const {sameScene} = globalThis.ZetaOfficialScene;

 // The verified editor belongs to the room. A toggle only ends the gesture session.
 let binding={};
 let session=null, room=null;
 const {supportsSurface}=globalThis.ZetaOfficialTouchSurface;
 const calibrationStore=globalThis.ZetaOfficialCalibrationStore.createCalibrationStore(chrome.storage.local);
 const toggle = globalThis.ZetaOfficialToggleView.createToggleView({
  visible,
  onCalibrate:calibrate,
  onToggle:()=>settings.toggle(),
  getDebugToggle:()=>session?.toggleDebug
 });
 const {root, inform} = toggle;

 function stop(){
  session?.editing?.abort();
  toggle.setActors([]);
  session?.gesture?.cancel();
  session?.brightness?.dispose();
  session?.controller.abort();
  session=null;
  inform('');
 }
 function mountTouch({targets,controller,composer}){
  const imageFor = token => targets.actorFor(token)?.image;
  function beginAction(target,invalidate){
   const handle=begin(target,invalidate);
   if(!handle){
    // Own only a focused IME press. Leave unrelated editors to the page.
    return composer.isComposing() && composer.editor()===document.activeElement?{deferred:true}:null;
   }
   return {...handle,commit:id=>handle.commit(touchActions[id])};
  }
  const cheek=globalThis.ZetaOfficialCheek.createCheekSession({
   ...globalThis.ZetaOfficialCheekView.createCheekView(),
   begin:beginAction
  });
  const hair=globalThis.ZetaOfficialHair.createHairSession({
   ...globalThis.ZetaOfficialHairView.createHairView({
    openSurface:view=>globalThis.ZetaOfficialTouchSurface.openSurface({...view,image:imageFor(view.token)})
   }),
   begin:beginAction
  });
  const router=globalThis.ZetaOfficialTouchRouter.createTouchRouter({hair,cheek});
  return globalThis.ZetaOfficialCheekPointer.mount({
   pick:targets.pick,session:router,imageFor,signal:controller.signal,
   isEditorScroll:target=>target===binding.node
  });
 }
 function zoneIssue(zone,rect){
  const {surfaceBounds}=globalThis.ZetaOfficialTouchSurface;
  const hair=zone.part==='hair';
  const patch=hair?globalThis.ZetaOfficialHair.hairPatch(zone,rect):undefined;
  if(hair&&!patch)return 'hair';
  const target=hair?zone:globalThis.ZetaOfficialCheek.reactionZone(zone);
  const {issue}=surfaceBounds(target,rect,patch);
  return issue==='bounds'?(hair?'hair':'cheek'):issue;
 }
 function calibrate(actor,opener){
  const owner=session;
  if(!owner||owner.editing||owner.targets.actorFor(actor.token)!==actor)return;
  const current=()=>capture(roomKey(),owner.composer.editor(),actor);
  const start=current();
  if(!start||start.key!==room||start.sprite.name!==actor.name)return;
  const {image,width,height,url}=actor;
  if(!actor.bitmapSize){
   inform('이미지 원본 크기를 확인하지 못했어요. 다시 열어 주세요.');
   return;
  }
  const controller=new AbortController();
  const {signal}=controller;
  const abort=()=>controller.abort();
  owner.editing=controller;
  owner.cancelTouch();
  owner.gesture?.cancel();
  // A pending draft confirmation no longer owns the notice while editing.
  owner.gesture=null;
  owner.targets.pause(true);
  inform('');
  const watch=watchGesture(start,abort);
  document.addEventListener('visibilitychange',abort,{signal});
  const valid=()=>!signal.aborted&&session===owner&&owner.targets.actorFor(actor.token)===actor&&
   image.complete&&image.naturalWidth===width&&image.naturalHeight===height&&
   watch.valid()&&sameScene(start,current());
  const editor=globalThis.ZetaOfficialCalibration.createCalibration({
   size:{width,height},face:actor.face,valid,
   save:face=>calibrationStore.write(url,globalThis.ZetaOfficialHoverPolicy.scaleFace(face,actor.bitmapSize)),
   placementIssue(face){
    if(!supportsSurface(image))return 'surface';
    const rect=image.getBoundingClientRect();
    const zones=globalThis.ZetaOfficialHoverPolicy.project(face,rect,getComputedStyle(image).objectPosition);
    return zones.map(zone=>zoneIssue(zone,rect)).find(Boolean)??null;
   }
  });
  function onClose(result){
   const apply=result&&valid();
   watch.cancel();
   owner.editing=null;
   abort();
   owner.targets.pause(false);
   if(apply){
    owner.targets.apply(actor,result);
    inform('보정한 위치를 저장했어요.');
   }
  }
  try{
   globalThis.ZetaOfficialCalibrationView.openCalibration({image,opener,session:editor,signal,onClose});
  }catch{
   if(owner.editing===controller)onClose(null);
   inform('이미지를 확인한 뒤 다시 보정해 주세요.');
  }
 }
 function sync(){
  const next=roomKey();
  if(next!==room){
   stop();
   binding={};
   room=next;
  }
  if(!room){toggle.detach();return;}
  const enabled=settings.enabled;
  toggle.show(enabled);
  if(!enabled)stop();
  else if(!session){
   const controller=new AbortController();
   const composer=createOfficialComposer({signal:controller.signal,binding});
   session={controller,composer};
   session.toggleDebug=globalThis.ZetaOfficialHover.start({
    root,signal:controller.signal,notify:inform,
    gaze:globalThis.ZetaOfficialGazeView.createGaze({
     captureScene:pointed=>{
      const editor=composer.editor();
      const scene=editor && roomKey()===room && capture(room,editor,null,pointed);
      return scene && {...scene,editor};
     },
     currentEditor:composer.editor,watchGesture
    }),
    watchGesture,readCalibration:calibrationStore.read,
    onActors(actors){
     if(!actors.length){
      session.editing?.abort();
      session.brightness?.dispose();
      session.brightness=null;
     }
     toggle.setActors(actors);
    },
    zoneIssue,supportsSurface,
    registerPick(targets){session.targets=targets;},
    resolve:()=>roomKey()===room ? resolveActors() : []
   });
   // Register after hover so its passive listener sees captured presses too.
   if(session.targets)session.cancelTouch=mountTouch(session);
  }
 }

 // Gesture handlers call begin on pointerdown, then commit once on a valid release.
 // This object stays inside the isolated extension world, never on the page window.
 function begin(target,onInvalid){
  const owner=session;
  if(!owner||owner.editing)return null;
  const selected=target && owner.targets?.actorFor(target.token);
  if(target && !selected)return null;
  const {node:editor,hasVisibleEditor}=owner.composer.editorState();
  const start=capture(roomKey(),editor,selected);
  if(!start || start.key!==room)return null;
  // Even a deferred press owns its notice while the previous write settles.
  owner.gesture?.cancel();
  owner.gesture=null;
  if(target && owner.composer.isComposing()){
   inform('글자 입력을 마친 뒤 다시 담아 주세요.');
   return null;
  }
  if(!editor && (hasVisibleEditor || !selected)){
   inform(editorPrompt);
   return null;
  }
  inform('');
  const watch=watchGesture(start,onInvalid);
  // Keep the previous scene watcher alive until release, so a cancelled
  // drag can restore its selection only if it still belongs to this reply.
  let pending=!!(selected&&editor);
  const previous=owner.brightness;
  if(pending)previous?.hide();
  const highlight=pending?brighten(start,editor):null;
  function cancel(){
   watch.cancel();
   if(!pending)return;
   pending=false;
   highlight?.dispose();
   if(owner.brightness===previous)previous?.resume();
  }
  const gesture={cancel};
  owner.gesture=gesture;
  let finished=false;
  const matches=()=>sameScene(start,capture(roomKey(),editor,selected));
  const currentScene=()=>session===owner && watch.valid() && matches();
  return {
   preview:!editor,
   image:start.sprite.image,
   signal:owner.controller.signal,
   valid(){
    if(!currentScene())return false;
    if(!editor)return true;
    const now=owner.composer.editor();
    if(now===editor)return true;
    if(owner.gesture===gesture)inform(now?'답장 입력창이 바뀌었어요. 내용을 확인한 뒤 다시 담아 주세요.':editorPrompt);
    return false;
   },
   select(){
    if(!pending)return;
    pending=false;
    previous?.dispose();
    owner.brightness=highlight;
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
    return {valid:()=>session===owner && view.valid() && matches(),dispose};
   },
   async commit(action){
    if(finished)return false;
    finished=true;
    try{
     // Only a reply present at pointerdown can receive this action.
     if(!editor)return false;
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

 const settings=globalThis.ZetaOfficialTouchSettings.createTouchSettings({
  read:async()=>(await chrome.storage.local.get(setting))[setting],
  write:value=>chrome.storage.local.set({[setting]:value}),
  onChange:sync,
  onError:operation=>inform(operation==='read'?'터치 설정을 읽지 못했어요.':'터치 설정을 저장하지 못했어요.')
 });
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local' && Object.hasOwn(changes,setting))settings.apply(changes[setting].newValue);
 });
 window.navigation.addEventListener('currententrychange',sync);
 window.addEventListener('pagehide',()=>{stop();binding={};toggle.detach();});
 window.addEventListener('pageshow',event=>{if(event.persisted)settings.load();});
 settings.load();
})();
