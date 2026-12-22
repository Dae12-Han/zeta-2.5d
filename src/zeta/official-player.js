(() => {
 const playerOrigin='https://labs.zeta-ai.io';
 const wrapperOrigin='https://zeta-ai.io';
 const roomPath=/^\/[^/]+\/vn\/rooms\/[^/]+\/?$/;
 const setting = 'officialTouchEnabled';
 const roomKey=()=>location.origin===playerOrigin&&roomPath.test(location.pathname)?
  playerOrigin+location.pathname.replace(/\/$/,''):null;
 if(location.origin!==playerOrigin || globalThis.ZetaOfficialPlayer)return;
 if(window!==window.top){
  if(window.parent!==window.top||!document.referrer)return;
  if(new URL(document.referrer).origin!==wrapperOrigin)return;
 }
 const {createOfficialComposer} = globalThis.ZetaOfficialInput;
 const {createActionSession} = globalThis.ZetaOfficialActionSession;
 const {actionText} = globalThis.ZetaOfficialDraft;

 const {capture, measureBitmap, resolveActors, visible} = globalThis.ZetaOfficialPlayerDOM;
 const {sameScene} = globalThis.ZetaOfficialScene;

 // The verified editor belongs to the room. A toggle only ends the gesture session.
 let binding={};
 let session=null;
 let pageHidden=false;
 const {supportsSurface}=globalThis.ZetaOfficialTouchSurface;
 const calibrationStore=globalThis.ZetaOfficialCalibrationStore.createCalibrationStore(chrome.storage.local);
 const toggle = globalThis.ZetaOfficialToggleView.createToggleView({
  visible,
  onCalibrate:calibrate,
  onToggle:()=>settings.toggle(),
  getDebugToggle:()=>session?.isCurrent()?session.toggleDebug:null
 });
 const {root, inform} = toggle;

 const notices={
  clear:'',
  composing:'글자 입력을 마친 뒤 다시 담아 주세요.',
  editorRequired:'제타에서 답장 입력창을 하나만 열고 다시 담아 주세요.',
  editorChanged:'답장 입력창이 바뀌었어요. 내용을 확인한 뒤 다시 담아 주세요.',
  writeFailed:'입력창을 확인해 주세요.',
  editSaved:'보정한 위치를 저장했어요.',
  editFailed:'이미지를 확인한 뒤 다시 보정해 주세요.',
  mountFailed:'터치 기능을 시작하지 못했어요. 다시 켜 주세요.'
 };
 const playerSession=globalThis.ZetaOfficialPlayerSession.createPlayerSession({
  mount,resetBinding:()=>{binding={};},
  showToggle:toggle.show,detachToggle:toggle.detach,
  notify:code=>inform(notices[code])
 });

 function mountTouch(owner){
  const {targets,controller,composer}=owner;
  function imageFor(token){
   if(!token||!owner.isCurrent()||roomKey()!==owner.room)return null;
   const actor=targets.actorFor(token);
   const image=actor?.image;
   return image?.isConnected&&(image.currentSrc||image.src)===actor.url?image:null;
  }
  function openSurface({token,zone,patch}){
   const image=imageFor(token);
   return image?globalThis.ZetaOfficialTouchSurface.openSurface({image,zone,patch}):null;
  }
  function beginAction(target,invalidate){
   if(!imageFor(target?.token))return null;
   const handle=begin(owner,target,invalidate,actionText);
   if(!handle){
    // Own only a focused IME press. Leave unrelated editors to the page.
    return composer.isComposing() && composer.editor()===document.activeElement?{deferred:true}:null;
   }
   return handle;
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
  playerSession.edit(actor.token,options=>{
   globalThis.ZetaOfficialCalibrationView.openCalibration({...options,opener});
  });
 }

 function prepareEdit(owner,token,display){
  const actor=owner.targets?.actorFor(token);
  if(!actor)return null;
  const current=()=>capture(roomKey(),owner.composer.editor(),actor);
  const start=current();
  if(!start||start.identity.key!==owner.room||start.identity.sprite.name!==actor.name)return null;
  const {image,width,height,url}=actor;
  if(!actor.bitmapSize){
   inform('이미지 원본 크기를 확인하지 못했어요. 다시 열어 주세요.');
   return null;
  }
  const controller=new AbortController();
  const {signal}=controller;
  let watch;
  const matches=()=>owner.isCurrent()&&owner.targets.actorFor(token)===actor&&
   image.complete&&image.naturalWidth===width&&image.naturalHeight===height&&sameScene(start.identity,current()?.identity);
  const valid=()=>!signal.aborted&&watch.valid()&&matches();
  return {
   open(close){
    watch=start.watch(()=>{
     watch=null;
     close(null);
    });
    document.addEventListener('visibilitychange',()=>close(null),{signal});
    const editor=globalThis.ZetaOfficialCalibration.createCalibration({
     size:{width,height},face:actor.face,valid,
     save:face=>calibrationStore.write(url,globalThis.ZetaOfficialHoverPolicy.scaleFace(face,actor.bitmapSize)),
     placementIssue(face){
      if(!supportsSurface(image))return 'surface';
      const {left,top,right,bottom,width,height}=image.getBoundingClientRect();
      const rect={left,top,right,bottom,width,height};
      const zones=globalThis.ZetaOfficialHoverPolicy.project(face,rect,getComputedStyle(image).objectPosition);
      return zones.map(zone=>zoneIssue(zone,rect)).find(Boolean)??null;
     }
    });
    display({image,session:editor,signal,onClose:face=>close(face&&valid()?face:null)});
   },
   dispose(){
    watch?.cancel();
    controller.abort();
   },
   apply(face){
    if(!matches())return false;
    owner.targets.apply(actor,face);
    return true;
   }
  };
 }

 function mount(room,{isCurrent,isEditing,cancelEdit}){
  const controller=new AbortController();
  const {signal}=controller;
  const owner={room,controller,isCurrent,isEditing};
  function stop(){
   if(session===owner){
    session=null;
    toggle.setActors([]);
    inform('');
   }
   try{
    owner.actions?.cancel();
    owner.brightness?.dispose();
   }finally{
    controller.abort();
   }
  }

  session=owner;
  try{
   const composer=owner.composer=createOfficialComposer({signal,binding});
   owner.actions=createActionSession({isCurrent,notify:(code,message)=>inform(message??notices[code])});
   const detector=globalThis.ZetaOfficialDetectorClient.createDetectorClient({root});
   signal.addEventListener('abort',detector.dispose,{once:true});
   owner.toggleDebug=globalThis.ZetaOfficialHover.start({
    root,signal,notify:message=>{if(isCurrent())inform(message);},
    createResolution:ports=>globalThis.ZetaOfficialFaceResolution.createFaceResolution({
     ...ports,detect:detector.detect,readCalibration:calibrationStore.read,
     measureBitmap:token=>measureBitmap(owner.targets?.actorFor(token))
    }),
    gaze:globalThis.ZetaOfficialGazeView.createGaze({
     captureScene:pointed=>{
      const editor=composer.editor();
      const scene=editor && isCurrent() && roomKey()===room && capture(room,editor,null,pointed);
      return scene && {...scene,editorCurrent:()=>composer.editor()===editor};
     }
    }),
    onActors(actors){
     if(!isCurrent())return;
     if(!actors.length){
      cancelEdit();
      owner.brightness?.dispose();
      owner.brightness=null;
     }
     if(isCurrent())toggle.setActors(actors);
    },
    zoneIssue,supportsSurface,
    registerPick(targets){if(isCurrent())owner.targets=targets;},
    resolve:()=>isCurrent()&&roomKey()===room ? resolveActors() : []
   });
   // Register after hover so its passive listener sees captured presses too.
   if(owner.targets&&isCurrent())owner.cancelTouch=mountTouch(owner);
  }catch(error){
   stop();
   throw error;
  }
  return {
   stop,
   cancelTouch(){
    owner.cancelTouch?.();
    owner.actions?.cancel();
   },
   pause:value=>owner.targets?.pause(value),
   prepareEdit:(token,display)=>prepareEdit(owner,token,display)
  };
 }

 function sync(){
  if(!pageHidden)playerSession.sync(roomKey(),settings.enabled);
 }

 function captureAction(owner,target){
  const token=target?.token;
  const selected=token&&owner.targets?.actorFor(token);
  if(target && !selected)return null;
  const {node:editor,hasVisibleEditor}=owner.composer.editorState();
  const start=capture(roomKey(),editor,selected);
  if(!start || start.identity.key!==owner.room)return null;
  const matches=()=> (!selected||owner.targets.actorFor(token)===selected) &&
   sameScene(start.identity,capture(roomKey(),editor,selected)?.identity);
  return {
   start,matches,
   input:{
    targeted:!!selected,
    hasEditor:!!editor,
    hasVisibleEditor,
    composing:owner.composer.isComposing(),
    focused:!!editor&&editor===document.activeElement,
    watch:start.watch,
    sameScene:matches,
    editorState(){
     const current=owner.composer.editor();
     if(current===editor)return 'same';
     return current?'changed':'missing';
    },
    stage:(text,isCurrent)=>owner.composer.stage(text,isCurrent,editor)
   }
  };
 }

 function previewBrightness(owner,start){
  // A cancelled drag restores the previous selection only in the same reply.
  const previous=owner.brightness;
  previous?.hide();
  const highlight=start.brighten();
  let pending=true;
  return {
   cancel(){
    if(!pending)return;
    pending=false;
    highlight?.dispose();
    if(owner.brightness===previous)previous?.resume();
   },
   select(){
    if(!pending)return;
    pending=false;
    previous?.dispose();
    owner.brightness=highlight;
   }
  };
 }

 function begin(owner,target,onInvalid,toText){
  if(!owner?.isCurrent()||owner.isEditing())return null;
  const captured=captureAction(owner,target);
  if(!captured)return null;
  const {start,matches,input}=captured;
  let brightness;
  const handle=owner.actions.begin(input,onInvalid,()=>brightness?.cancel());
  if(!handle||handle.deferred)return handle;
  if(input.targeted&&input.hasEditor)brightness=previewBrightness(owner,start);
  return {
   valid:handle.valid,
   cancel:handle.cancel,
   commit:toText?id=>handle.commit(toText(id)):handle.commit,
   preview:handle.preview,
   select:brightness?.select,
   // The view can outlive a duplicate or an 80ms composer check.
   watchView(generation,notify){
    const view=start.watch(()=>notify(generation));
    const dispose=()=>{
     view.cancel();
     owner.controller.signal.removeEventListener('abort',abort);
    };
    function abort(){dispose();notify(generation);}
    owner.controller.signal.addEventListener('abort',abort,{once:true});
    return {valid:()=>owner.isCurrent() && view.valid() && matches(),dispose};
   }
  };
 }

 // This object stays inside the isolated extension world, never on the page window.
 globalThis.ZetaOfficialPlayer=Object.freeze({
  begin:(target,onInvalid)=>begin(session,target,onInvalid),
  pick:(x,y)=>session?.isCurrent()?session.targets?.pick(x,y)??null:null
 });

 const settings=globalThis.ZetaOfficialTouchSettings.createTouchSettings({
  read:async()=>(await chrome.storage.local.get(setting))[setting],
  write:value=>chrome.storage.local.set({[setting]:value}),
  onChange:sync,
  onError:operation=>{if(!pageHidden)inform(operation==='read'?'터치 설정을 읽지 못했어요.':'터치 설정을 저장하지 못했어요.');}
 });
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local' && Object.hasOwn(changes,setting))settings.apply(changes[setting].newValue);
 });
 window.navigation.addEventListener('currententrychange',sync);
 window.addEventListener('pagehide',()=>{
  pageHidden=true;
  playerSession.leave();
 });
 window.addEventListener('pageshow',event=>{
  if(!event.persisted)return;
  pageHidden=false;
  settings.load();
 });
 settings.load();
})();
