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

 const {capture, resolveActors, visible, watchGesture} = globalThis.ZetaOfficialPlayerDOM;
 const {sameScene} = globalThis.ZetaOfficialScene;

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
  mount
 });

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
 function editScene(owner,actor){
  const scene=capture(roomKey(),owner.composer.editor(),actor);
  return scene && scene.key===owner.room && scene.sprite.name===actor.name ? scene : null;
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
  const watch=watchGesture(start,abort);
  const valid=()=>!signal.aborted&&session===owner&&owner.targets.actorFor(token)===actor&&
   image.complete&&image.naturalWidth===width&&image.naturalHeight===height&&
   watch.valid()&&sameScene(start,current());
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
     const rect=image.getBoundingClientRect();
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
  const composer=createOfficialComposer({signal:controller.signal,binding});
  const owner={controller,composer,room};
  session=owner;
  owner.toggleDebug=globalThis.ZetaOfficialHover.start({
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
    if(session!==owner)return;
    if(!actors.length)player.cancelEdit();
    toggle.setActors(actors);
   },
   zoneIssue,supportsSurface,
   registerPick(targets){owner.targets=targets;},
   resolve:()=>roomKey()===room ? resolveActors() : []
  });
  // Register after hover so its passive listener sees captured presses too.
  const cancelPointer=owner.targets && mountTouch(owner);
  return {
   stop(){
    session=null;
    toggle.setActors([]);
    owner.gesture?.cancel();
    controller.abort();
    inform('');
   },
   canEdit(token){
    const actor=owner.targets?.actorFor(token);
    if(!actor||!editScene(owner,actor))return false;
    if(actor.bitmapSize)return true;
    inform('이미지 원본 크기를 확인하지 못했어요. 다시 열어 주세요.');
    return false;
   },
   cancelTouch(){
    cancelPointer?.();
    owner.gesture?.cancel();
    // Pending draft confirmations must not overwrite calibration notices.
    owner.gesture=null;
    inform('');
   },
   pause:value=>owner.targets.pause(value),
   openEdit:(token,close)=>openEdit(owner,token,close),
   applyFace:(token,face)=>owner.targets.apply(owner.targets.actorFor(token),face),
   notify:code=>inform(code==='saved'?'보정한 위치를 저장했어요.':'이미지를 확인한 뒤 다시 보정해 주세요.')
  };
 }

 function sync(){
  if(!suspended)player.sync(roomKey(),settings.enabled);
 }

 // Gesture handlers call begin on pointerdown, then commit once on a valid release.
 // This object stays inside the isolated extension world, never on the page window.
 function begin(target,onInvalid){
  const owner=session;
  if(!owner||player.editing)return null;
  const selected=target && owner.targets?.actorFor(target.token);
  if(target && !selected)return null;
  const {node:editor,hasVisibleEditor}=owner.composer.editorState();
  const start=capture(roomKey(),editor,selected);
  if(!start || start.key!==owner.room)return null;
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
  const gesture=watchGesture(start,onInvalid);
  owner.gesture=gesture;
  let finished=false;
  const matches=()=>sameScene(start,capture(roomKey(),editor,selected));
  const currentScene=()=>session===owner && gesture.valid() && matches();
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
 window.addEventListener('pagehide',()=>{suspended=true;player.leave();});
 window.addEventListener('pageshow',event=>{
  if(!event.persisted)return;
  suspended=false;
  settings.load();
 });
 settings.load();
})();
