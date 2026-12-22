(() => {
 const playerOrigin='https://labs.zeta-ai.io';
 const wrapperOrigin='https://zeta-ai.io';
 const roomPath=/^\/[^/]+\/vn\/rooms\/[^/]+\/?$/;
 const setting = 'officialTouchEnabled';
 const notices = {
  clear:'',
  missing:'제타에서 답장 입력창을 하나만 열고 다시 담아 주세요.',
  replaced:'답장 입력창이 바뀌었어요. 내용을 확인한 뒤 다시 담아 주세요.',
  composing:'글자 입력을 마친 뒤 다시 담아 주세요.'
 };

 const roomKey=()=>location.origin===playerOrigin&&roomPath.test(location.pathname)?
  playerOrigin+location.pathname.replace(/\/$/,''):null;
 if(location.origin!==playerOrigin || globalThis.ZetaOfficialPlayer)return;
 if(window!==window.top){
  if(window.parent!==window.top||!document.referrer)return;
  if(new URL(document.referrer).origin!==wrapperOrigin)return;
 }
 const {createOfficialComposer} = globalThis.ZetaOfficialInput;

 const {capture, resolveActors, measureBitmap, visible, imageRect} = globalThis.ZetaOfficialPlayerDOM;
 const {sameScene} = globalThis.ZetaOfficialScene;
 const {openReplyHighlight} = globalThis.ZetaOfficialReplyHighlightView;

 // The verified editor belongs to the room. A toggle only ends the gesture session.
 let binding={};
 let session=null, suspended=false;
 const {supportsSurface,createZoneIssue}=globalThis.ZetaOfficialTouchSurface;
 const zoneIssue=createZoneIssue({
  hairPatch:globalThis.ZetaOfficialHair.hairPatch,
  reactionZone:globalThis.ZetaOfficialCheek.reactionZone
 });
 const calibrationStore=globalThis.ZetaOfficialCalibrationStore.createCalibrationStore(chrome.storage.local);
 const toggle = globalThis.ZetaOfficialToggleView.createToggleView({
  visible,
  onCalibrate(actor,opener){
   if(session?.targets?.actorFor(actor.token)!==actor)return;
   session.opener=opener;
   player.edit(actor.token);
  },
  onToggle:()=>settings.toggle(),
  getDebugToggle:()=>session?.toggleDebug
 });
 const {root, inform} = toggle;

 const player=globalThis.ZetaOfficialPlayerSession.createPlayerSession({
  resetBinding:()=>{binding={};},
  showToggle:toggle.show,
  detachToggle:toggle.detach,
  mount,
  onMountFailed:()=>inform('터치 기능을 시작하지 못했어요. 다시 켜 주세요.')
 });

 function mountTouch(owner){
  const {targets,controller,actions}=owner;
  const imageFor=token=>session===owner && token!=null ? targets.actorFor(token)?.image : null;
  function openSurface({token,zone,patch}){
   const image=imageFor(token);
   return image ? globalThis.ZetaOfficialTouchSurface.openSurface({image,zone,patch}) : null;
  }
  function beginAction({token},invalidate){
   const handle=actions.begin({token},invalidate);
   if(!handle)return null;
   if(handle.deferred)return {deferred:true};
   const {preview,valid,cancel,commit,select}=handle;
   return {
    preview,valid,cancel,commit,select,
    watchView(generation,notify){
     const watch=handle.watchView(generation,notify);
     return watch && {valid:watch.valid,dispose:watch.dispose};
    }
   };
  }
  const cheek=globalThis.ZetaOfficialCheek.createCheekSession({
   ...globalThis.ZetaOfficialCheekView.createCheekView({openSurface}),
   begin:beginAction
  });
  const hair=globalThis.ZetaOfficialHair.createHairSession({
   ...globalThis.ZetaOfficialHairView.createHairView({openSurface}),
   begin:beginAction
  });
  const router=globalThis.ZetaOfficialTouchRouter.createTouchRouter({hair,cheek});
  return globalThis.ZetaOfficialCheekPointer.mount({
   pick:targets.pick,session:router,imageFor,signal:controller.signal,
   isEditorScroll:target=>target===binding.node
  });
 }
 function editScene(owner,actor){
  const scene=capture(roomKey(),owner.composer.editor(),actor);
  return scene && scene.snapshot.key===owner.room && scene.snapshot.sprite.name===actor.name ? scene : null;
 }

 function openEdit(owner,token,onClose){
  const actor=owner.targets.actorFor(token);
  const current=()=>editScene(owner,actor);
  const start=actor && current();
  if(!start)return null;
  const {image,width,height,url}=actor;
  const controller=new AbortController();
  const {signal}=controller;
  const abort=()=>controller.abort();
  const watch=start.watch(abort);
  const valid=()=>!signal.aborted&&session===owner&&owner.targets.actorFor(token)===actor&&
   image.complete&&image.naturalWidth===width&&image.naturalHeight===height&&
   watch.valid()&&sameScene(start.snapshot,current()?.snapshot);
  let closed=false;
  function dispose(){
   closed=true;
   watch.cancel();
   abort();
  }
  function finish(result){
   if(closed)return;
   const apply=result&&valid();
   dispose();
   onClose(apply?result:null);
  }
  try{
   document.addEventListener('visibilitychange',abort,{signal});
   const editor=globalThis.ZetaOfficialCalibration.createCalibration({
    size:{width,height},face:actor.face,valid,
    save:face=>calibrationStore.write(url,globalThis.ZetaOfficialHoverPolicy.scaleFace(face,actor.bitmapSize)),
    placementIssue(face){
     if(!supportsSurface(image))return 'surface';
     const rect=imageRect(image);
     const zones=globalThis.ZetaOfficialHoverPolicy.project(face,rect,getComputedStyle(image).objectPosition);
     return zones.map(zone=>zoneIssue(zone,rect)).find(Boolean)??null;
    }
   });
   globalThis.ZetaOfficialCalibrationView.openCalibration({
    image,opener:owner.opener,session:editor,signal,onClose:finish
   });
   return abort;
  }catch(error){
   dispose();
   throw error;
  }
 }

 function mount({room}){
  const controller=new AbortController();
  const {signal}=controller;
  const owner={controller,room};
  let detector,cancelPointer;
  function stop(){
   const current=session===owner;
   if(current)session=null;
   try{
    if(current)toggle.setActors([]);
    owner.actions?.cancel();
   }finally{
    try{
     owner.actions?.clearSelection();
    }finally{
     controller.abort();
     detector?.dispose();
    }
   }
   if(current&&!session)inform('');
  }

  session=owner;
  try{
   detector=globalThis.ZetaOfficialDetectorClient.createDetectorClient({root});
   owner.composer=createOfficialComposer({signal,binding});
   owner.actions=globalThis.ZetaOfficialActionSession.createActionSession({
    captureAction:token=>captureAction(owner,token),
    notify(code,error){
     if(session!==owner)return;
     if(code==='failure'){
      inform(typeof error?.code==='string'&&error.code ? error.message : '입력창을 확인해 주세요.');
     }else inform(notices[code]);
    }
   });
   owner.toggleDebug=globalThis.ZetaOfficialHover.start({
    root,signal,notify:inform,
    createResolution({actorFor,...view}){
     return globalThis.ZetaOfficialFaceResolution.createFaceResolution({
      ...view,detect:detector.detect,readCalibration:calibrationStore.read,
      measureBitmap:token=>measureBitmap(actorFor(token))
     });
    },
    imageRect,
    onDialogueChange:owner.actions.clearSelection,
    onRefresh:owner.actions.refreshReply,
    onActors(actors){
     if(session!==owner)return;
     if(!actors.length){
      owner.actions.clearSelection();
      player.cancelEdit();
     }
     toggle.setActors(actors);
    },
    zoneIssue,supportsSurface,
    registerPick(targets){owner.targets=targets;},
    resolve:()=>roomKey()===room ? resolveActors() : []
   });
   // Register after hover so its passive listener sees captured presses too.
   cancelPointer=owner.targets && mountTouch(owner);
  }catch(error){
   stop();
   throw error;
  }
  return {
   stop,
   canEdit(token){
    const actor=owner.targets?.actorFor(token);
    if(!actor||!editScene(owner,actor))return false;
    if(actor.bitmapSize)return true;
    inform('이미지 원본 크기를 확인하지 못했어요. 다시 열어 주세요.');
    return false;
   },
   cancelTouch(){
    cancelPointer?.();
    owner.actions.cancel();
    inform('');
   },
   pause:value=>owner.targets.pause(value),
   openEdit:(token,close)=>openEdit(owner,token,close),
   applyFace:(token,face)=>owner.targets.apply(token,face),
   notify:code=>inform(code==='saved'?'보정한 위치를 저장했어요.':'이미지를 확인한 뒤 다시 보정해 주세요.')
  };
 }

 function sync(){
  if(!suspended)player.sync(roomKey(),settings.enabled);
 }

 // Keep the original editor and sprite in the adapter, including during confirmation.
 function captureAction(owner,token){
  if(session!==owner||player.editing)return null;
  const selected=token===undefined?null:owner.targets?.actorFor(token);
  if(token!==undefined&&!selected)return null;
  const {composer}=owner;
  const {node:editor,hasVisibleEditor}=composer.editorState();
  const start=capture(roomKey(),editor,selected,openReplyHighlight);
  if(!start||start.snapshot.key!==owner.room)return null;
  return {
   actorName:start.actorName,
   hasEditor:!!editor,hasVisibleEditor,
   composing:composer.isComposing(),
   focused:!!editor&&editor===document.activeElement,
   watch:start.watch,brighten:start.brighten,
   sameScene:()=>session===owner && (!selected || owner.targets.actorFor(token)===selected) &&
    sameScene(start.snapshot,capture(roomKey(),editor,selected)?.snapshot),
   editorState(){
    const now=composer.editor();
    return now===editor?'same':now?'replaced':'missing';
   },
   async stage(text,isCurrent){
    const {changed}=await composer.stage(text,isCurrent,editor);
    return {changed};
   }
  };
 }

 // Isolated composer callers supply text directly, gestures supply action IDs.
 globalThis.ZetaOfficialPlayer=Object.freeze({
  begin:()=>session?.actions.begin()??null
 });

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
 window.addEventListener('pagehide',()=>{suspended=true;player.leave();});
 window.addEventListener('pageshow',event=>{
  if(!event.persisted)return;
  suspended=false;
  settings.load();
 });
 settings.load();
})();
