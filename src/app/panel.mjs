import {FaceAuto} from '../character/face-auto.mjs';
import {GestureDemo} from '../touch/gestures.mjs';
import {ZetaLink,targetedAction} from '../zeta/link.mjs';
import {NovelView} from '../scene/novel.mjs';
import {imageMetrics,portraitTexture,backdropPreview} from '../character/image-metrics.mjs';
import {PortraitView,ReadingPortraitView} from '../character/portrait-view.mjs';
import {ReadingPortrait,readingCharacter} from '../scene/reading-portrait.mjs';
import {RoomBackdrop} from '../scene/room-backdrop.mjs';
import {expressionPack} from '../character/expression-pack.mjs';
import {ExpressionTouch} from '../touch/expression-touch.mjs';
import {NarrationSession} from '../scene/narration.mjs';
import {AppearanceSession,appearanceKey} from '../character/appearance-session.mjs';
import {createAppearanceStore} from '../character/appearance-store.mjs';
import {loadSafeImage,downloadImage,isOfficialVNImage} from '../character/image-loader.mjs';
import {mountSceneModes} from './scene-modes.mjs';
import {mergeAction} from '../zeta/draft-policy.mjs';
import {mountAppearanceBackup} from './appearance-backup.mjs';
const $=s=>document.querySelector(s),auto=new FaceAuto();
let api=globalThis.chrome;
const sceneParams=new URLSearchParams(location.search);
const isFixture=location.hostname==='127.0.0.1'&&sceneParams.has('fixture');
const isOverlay=sceneParams.has('scene');
const sceneHandoff=isOverlay?sceneParams.get('handoff'):null;
if(isFixture){
 api=(await import('../../demos/test-transport.mjs')).testAPI();
}
const link=new ZetaLink(api),template=await(await fetch('../touch/gesture-view.html')).text();
const root=new DOMParser().parseFromString(template,'text/html').querySelector('#gesture-demo');
$('#touch-mount').append(root);root.querySelector('h2').textContent='손길로 대화하기';
root.querySelector('.gr-note').textContent='대사는 제타 입력창에서 덧붙여 주세요. 터치만으로 자동 전송하지 않아요.';
const gestures=new GestureDemo(root,()=>{},{onAction:prepare,onDirectCheek:holdDirectCheek});gestures.setLoading();gestures.draft.readOnly=true;
const directCheekButton=$('[data-direct-cheek-action]');
let directCheekPreview=null,directCheekSceneKey='';
let binding=null,pendingId=null,epoch=0,portraitEpoch=0,characterRevision=0,syncing=null,preparing=false,submitting=false,uncertain=null;
let readingRevision='',latestReplyId='',sceneModes=null,eyeContact=null;
let uncertainChoiceTurn=null;
let connectionPaused=false,awaitingPreferredAvatar=false;
let transferredBinding=null,lastResumeRoom='',awaitingSceneReturn='',returning=false;
const portrait=new PortraitView(root.querySelector('.gr-stage'),{touchSheet:root.querySelector('.touch-sheet')});
const expression=new ExpressionTouch({stage:root.querySelector('.gr-stage'),root,...window.ZetaReaction,Reaction:window.ZetaReaction.TouchReaction,Renderer:window.ZetaFaceRenderer,onAction:prepare,onActivate:()=>gestures.cancel()});
const appearanceStore=createAppearanceStore();
const backdropCanvas=$('[data-room-backdrop]');
const roomBackdrop=new RoomBackdrop({
 load:loadSafeImage,
 storage:()=>window.localStorage,
 show(image){
  backdropCanvas.hidden=true;
  if(!image){
   backdropCanvas.width=backdropCanvas.height=1;
   return;
  }
  const scale=Math.min(1,1800/Math.max(image.naturalWidth,image.naturalHeight));
  backdropCanvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
  backdropCanvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
  backdropCanvas.getContext('2d').drawImage(image,0,0,backdropCanvas.width,backdropCanvas.height);
  backdropCanvas.hidden=false;
 }
});
const readingView=new ReadingPortraitView($('#reading-portrait'),$('[data-reading-target]'),$('#novel .dialogue'),$('[data-illustration-status]'));
const readingPortrait=new ReadingPortrait({
 load:loadReadingPortrait,loadIllustration:loadSafeImage,show:(...args)=>readingView.show(...args)
});
const appearance=new AppearanceSession({store:appearanceStore,present:presentAppearance,report:message=>{$('#appearance-status').textContent=message;}});
mountAppearanceBackup({store:appearanceStore,refresh:()=>restoreAppearance()});
const feedback=$('[data-story-reaction]');
const narration=new NarrationSession({present:cue=>{
 const applied=expression.playNarration(cue);
 const text=applied?({smile:'지문 속 미소','eyes-closed':'지문에 따라 눈을 감아요',bow:'지문에 따라 고개를 살짝 내려요'}[cue.kind]):!expression.ready?'사진을 불러온 뒤 지문 반응을 표현해요.':cue.kind!=='bow'&&!expression.expressions?'웃음·눈 감기는 장면 설정의 준비한 표정 이미지에서 표현해요.':'';
 if(text){if(feedback.textContent!==text)feedback.textContent=text;feedback.hidden=false;}
 return applied;
},clear:()=>{expression.clearNarration();feedback.hidden=true;}});
const novel=new NovelView({onChoice:submitReply,onStart:startOpening,onProfile:selectOpeningProfile,onProfileDetails:readOpeningProfileDetails,onProfileEditor:openOpeningProfileEditor,onMode:mode=>sceneModes.enter(mode),onPrepared:()=>sceneModes.complete('touch'),onChange:()=>{if(binding)update(binding.context);},onRead:frame=>{
 const targetVisible=updateReadingPortrait(frame.beat);
 updateDirectCheek();
 const target=$('#character').selectedOptions[0]?.textContent||'',story=binding?.context.story||[];
 const participants=[...(binding?.context.avatars||[]).map(a=>a.name),...story.flatMap(b=>[b.actor,b.speaker])].filter(Boolean);
 narration.read({...frame,active:frame.active&&targetVisible&&$('#narration-enabled').checked,roomKey:identity(binding),target,participants});
 eyeContact.read({...frame,active:frame.active&&!novel.waiting&&!submitting&&uncertain===null,ready:root.dataset.ready==='true',roomKey:identity(binding),target,participants,players:story.filter(b=>b.kind==='user').map(b=>b.speaker).filter(Boolean),revision:readingRevision,latestId:latestReplyId});
}});
({session:sceneModes,eyeContact}=mountSceneModes({root:$('#novel'),novel,gestures,expression,portrait,prepare,onModeChange:mode=>{updateReadingPortrait(novel.timeline.current,mode);updateDirectCheek();portrait.layout();}}));
const identity=b=>b?`${b.tabId}|${b.url}|${b.context.key}`:'';
async function loadReadingPortrait(character){
 let saved;
 try{saved=await appearanceStore.get(appearanceKey(character));}catch{}
 if(saved?.kind==='sample')return loadSafeImage('../../assets/characters/base.webp');
 if(saved?.kind==='files'){
  try{return await loadSafeImage(saved.base);}catch{}
 }
 return loadSafeImage(character.url);
}
function updateReadingPortrait(beat,mode=sceneModes?.mode){
 const sent=novel.sentReply;
 if(novel.active&&(mode==='compose'||mode==='reading'&&sent)){
  const player=novel.replyPlayer;
  const pageId=sent?.id||(novel.choicePage&&!novel.choiceEditor?'reply-choices':'reply');
  void readingPortrait.select({room:identity(binding),character:player?.url?player:null,pageId});
  return false;
 }
 if(!novel.active||mode!=='reading'){
  void readingPortrait.select({mode:'target'});
  return true;
 }
 if(beat?.kind==='illustration'){
  void readingPortrait.select({room:identity(binding),illustration:beat,pageId:beat.id});
  return false;
 }
 const character=readingCharacter(beat,binding?.context.avatars||[]);
 if(character&&appearanceKey(character)===appearance.key){
  void readingPortrait.select({mode:'target'});
  return true;
 }
 const background=beat?.kind==='narration'&&!beat.actor;
 void readingPortrait.select({room:identity(binding),character,mode:background?'narration':'background',pageId:beat?.id});
 return false;
}
function say(message,error=false){$('#delivery').textContent=message;document.body.dataset.error=String(error);}
function directCheekScene(){
 if(!binding||connectionPaused||!novel.active||sceneModes?.mode!=='reading'||novel.waiting||
    novel.atStart||!gestures.ready||document.body.dataset.readingPortrait!=='target')return '';
 const beat=novel.timeline.current;
 if(!beat||beat.kind==='user'||beat.kind==='illustration')return '';
 return JSON.stringify([identity(binding),appearance.key,beat.sourceId||beat.id]);
}
function updateDirectCheek(){
 const scene=directCheekScene();
 if(scene!==directCheekSceneKey){
  directCheekSceneKey=scene;
  directCheekPreview=null;
  if(root.dataset.directCheekActive==='true')gestures.cancel();
 }
 const canPrepare=Boolean(scene&&(binding.context.editable||binding.context.directEntry)&&
  !preparing&&!submitting&&uncertain===null&&uncertainChoiceTurn===null);
 gestures.setDirectCheek(Boolean(scene&&!submitting));
 const hidden=!directCheekPreview||binding?.context.officialVN;
 if(directCheekButton.hidden!==hidden)directCheekButton.hidden=hidden;
 if(directCheekButton.disabled===canPrepare)directCheekButton.disabled=!canPrepare;
}
function holdDirectCheek(action){
 if(binding?.context.officialVN)return;
 const scene=directCheekScene();
 if(!scene)return;
 directCheekPreview={scene,action};
 updateDirectCheek();
}
directCheekButton.addEventListener('click',async()=>{
 const preview=directCheekPreview;
 if(!preview||preview.scene!==directCheekScene()||directCheekButton.disabled)return;
 if(await prepare(preview.action)&&directCheekPreview===preview){
  directCheekPreview=null;
  if(preview.scene===directCheekScene())sceneModes.enter('compose');
  updateDirectCheek();
 }
});
document.addEventListener('keydown',event=>{
 if(event.key!=='Escape'||sceneModes.mode!=='reading'||(!directCheekPreview&&!gestures.drag?.directCheek))return;
 event.preventDefault();
 directCheekPreview=null;
 gestures.cancel();
 updateDirectCheek();
});
function update(context){
 const display=$('#scene-fullscreen');
 if(display)display.hidden=isOverlay||context.officialVN===true;
 if(context.draftKnown!==false){
  if(!preparing&&!submitting)gestures.draft.value=context.draft;
  if(uncertain!==null&&context.draft!==uncertain)uncertain=null;
 }
 const turnId=context.story?.at(-1)?.messageId;
 if(uncertainChoiceTurn&&turnId&&uncertainChoiceTurn!==turnId)uncertainChoiceTurn=null;
 const blocked=connectionPaused||uncertain!==null||uncertainChoiceTurn!==null||preparing||submitting;
 novel.setChoiceControlsDisabled(blocked||!context.directEntry);
 novel.setOpeningControls({canStart:context.canStart,editable:context.editable||context.directEntry,blocked});
 $('#send').disabled=blocked||(novel.active?(!(context.editable||context.directEntry)||!novel.text.trim()):(!pendingId||!context.canSend));
 updateDirectCheek();
}
async function loadPortrait(url,expressionURL=null,{prepared=false,current=()=>true}={}){
 sceneModes.reset({keepSheets:true});
 const own=++portraitEpoch;expression.clear();document.body.dataset.prepared='false';gestures.setLoading();$('#portrait-status').textContent='캐릭터 얼굴을 찾고 있어요…';
 try{
  const [img,joy]=await Promise.all([loadSafeImage(url),expressionURL?loadSafeImage(expressionURL):null]);
  if(own!==portraitEpoch||!current())return false;
  const metrics=imageMetrics(img),{canvas,box}=portraitTexture(img),name=$('#character').selectedOptions[0]?.textContent||'직접 고른 이미지';
  portrait.set(metrics,backdropPreview(img),name);portrait.fallback.src=canvas.toDataURL();
  let face;
  try{face=await auto.detect(img);}catch(error){
   if(own!==portraitEpoch||!current())return false;root.dataset.ready='error';
   $('#portrait-status').textContent='한 사람의 얼굴을 찾지 못해 사진만 표시해요. 얼굴이 보이는 다른 사진을 골라 주세요.';gestures.status.textContent='얼굴이 보이는 다른 사진을 장면 설정에서 골라 주세요. 이 사진은 터치할 수 없어요.';return false;
  }
  if(own!==portraitEpoch||!current())return false;
  portrait.set({...metrics,faceBounds:face.bounds},backdropPreview(img),name);
  gestures.canvas.width=gestures.canvas.height=canvas.width;
  gestures.setSource(canvas,face,box,name);
  if(!gestures.ready)return false;
  if(joy){
   const joyFace=await auto.detect(joy);if(own!==portraitEpoch||!current())return false;
   expression.setSource(img,joy,expressionPack(face,joyFace,[img.naturalWidth,img.naturalHeight],[joy.naturalWidth,joy.naturalHeight]));
   document.body.dataset.prepared='true';portrait.set({...metrics,faceBounds:face.bounds,faceHeightRatio:.18,prepared:true},backdropPreview(img),name);
   $('#portrait-status').textContent='기본·미소 이미지 자동 정렬 완료. 머리를 누른 채 천천히 쓸어 보세요.';narration.reset();novel.render();return true;
  }
  expression.setSource(img,img,expressionPack(face,face,[img.naturalWidth,img.naturalHeight],[img.naturalWidth,img.naturalHeight]),{expressions:false});
  narration.reset();novel.render();
  if(prepared){document.body.dataset.prepared='true';portrait.set({...metrics,faceBounds:face.bounds,faceHeightRatio:.18,prepared:true},backdropPreview(img),name);}
  $('#portrait-status').textContent=prepared?'기본 이미지 적용 완료. 터치할 수 있어요. 미소·눈 감기에는 표정 이미지도 추가해 주세요.':'‘너에게 닿기’를 열고 화면에 표시된 원을 눌러 보세요.';
  return true;
 }catch(error){if(own===portraitEpoch&&current()){root.dataset.ready='error';$('#portrait-status').textContent='사진을 불러오지 못했어요. 아래에서 직접 골라 주세요. '+error.message;}return false;}
}
async function choosePortrait(current=()=>true){
 const value=$('#character').value;if(!value)return;
 const own=++portraitEpoch;gestures.setLoading();$('#portrait-status').textContent='선택한 캐릭터 사진을 불러오는 중…';
 try{
  const url=new URL(value);if(url.origin!=='https://image.zeta-ai.io'&&!isOfficialVNImage(url))throw new Error('지원하는 제타 이미지가 아니에요.');
  const bytes=await downloadImage(url.href);if(own!==portraitEpoch||!current())return false;
  return loadPortrait(new Blob([bytes]),null,{current});
 }catch(error){if(own===portraitEpoch&&current())$('#portrait-status').textContent='사진을 직접 골라 주세요. '+error.message;return false;}
}
async function presentAppearance(value,current){
 if(!current())return false;
 $('#appearance-kind').textContent=value?.kind==='sample'?'공통 은발 데모 외형':value?.kind==='files'?'내가 등록한 장면 이미지':isFixture?'로컬 데모 기본 외형':'제타 프로필 사진';
 if(!value&&!isFixture)return choosePortrait(current);
 if(!value||value.kind==='sample')return loadPortrait('../../assets/characters/base.webp','../../assets/characters/joy.webp',{prepared:true,current});
 return loadPortrait(value.base,value.joy||null,{prepared:true,current});
}
function restoreAppearance(){
 characterRevision++;pendingId=null;
 $('#expression-base').value='';$('#expression-joy').value='';
 const option=$('#character').selectedOptions[0];
 $('#appearance-target').textContent=option?.textContent||'캐릭터를 먼저 연결해 주세요';
 return appearance.bind(appearanceKey(option?{url:option.value,name:option.textContent}:null));
}
function selectDefaultAvatar(select,context){
 select.value=context.preferredAvatar||'';
 awaitingPreferredAvatar=!select.value;
 if(awaitingPreferredAvatar)select.selectedIndex=select.options.length-1;
}
function pauseConnection(paused){
 if(connectionPaused===paused)return;
 connectionPaused=paused;
 for(const selector of ['#character','#apply-expressions','#use-silver','#use-profile']){
  $(selector).disabled=paused;
 }
}
const roomDrafts=new Map();
let draftWriteRevision=0;
function rememberDraft(){
 if(!binding)return;
 novel.closeChoices();
 if(novel.dirty)roomDrafts.set(identity(binding),{text:novel.text,base:novel.base});
}
function waitForRoom(message){
 pauseConnection(true);
 $('#connection').textContent=message;
 $('#connect').hidden=false;
 if(binding)update(binding.context);
}
function restoreScene(state,context){
 novel.timeline.resume(state.position);
 if(state.draft)novel.restoreDraft(state.draft,{draftKnown:context.draftKnown!==false});
 if(['reading','compose','touch'].includes(state.mode))sceneModes.enter(state.mode);
 novel.render();
}
async function sync(reconnect=false){
 if(reconnect&&syncing)await syncing;
 if(syncing||preparing||submitting)return;
 syncing=syncRoom(reconnect);
 try{await syncing;}finally{syncing=null;}
}
let officialTouch=null;
function showOfficialPlayer(next){
 const changed=identity(next)!==identity(binding);
 if(changed){
  rememberDraft();
  epoch++;portraitEpoch++;appearance.invalidate();pendingId=null;uncertain=null;uncertainChoiceTurn=null;
  sceneModes.reset();expression.clear();gestures.setLoading();novel.clear();
 }
 binding=next;pauseConnection(false);
 document.body.dataset.officialVn='true';
 $('#connect').hidden=true;$('#connect').officialPermission=false;
 $('#connection').textContent='공식 비주얼노벨에 연결됐어요';
 const status=$('#official-vn-touch-status'),avatar=next.context.avatars[0];
 if(!avatar){
  officialTouch=null;
  status.textContent='인물이 등장하면 제타 화면에서 볼을 잡아당길 수 있어요.';
  return;
 }
 const key=JSON.stringify([identity(next),avatar.url]);
 if(next.context.nativeTouch){
  status.textContent='제타 화면에서 '+avatar.name+'에게 터치해 보세요. 행동 초안을 확인한 뒤 답장에 담을 수 있어요.';
  return;
 }
 if(officialTouch?.key===key&&(officialTouch.pending||officialTouch.failed))return;
 const task={key,pending:true,failed:false,face:officialTouch?.key===key?officialTouch.face:null};
 officialTouch=task;
 status.textContent='제타 화면의 볼 위치를 찾고 있어요…';
 void (async()=>{
  try{
   task.face??=await auto.detect(await loadSafeImage(avatar.url),{sprite:true});
   if(officialTouch!==task||identity(binding)!==identity(next))return;
   const result=await link.bound(next,{type:'official-vn-touch',url:avatar.url,face:task.face});
   if(officialTouch!==task)return;
   task.failed=!result.ready;
   status.textContent=result.ready?'제타 화면에서 '+avatar.name+'에게 터치해 보세요. 행동 초안을 확인한 뒤 답장에 담을 수 있어요.':
    '이 장면에서 볼 조작점을 열 수 없어요. 다음 인물 장면에서 다시 확인해요.';
  }catch(error){
   if(officialTouch!==task)return;
   task.failed=true;
   status.textContent='이 장면에서 터치할 얼굴을 연결하지 못했어요.';
  }finally{task.pending=false;}
 })();
}
async function syncRoom(reconnect){
 const connect=$('#connect');
 const draftRevisionAtStart=draftWriteRevision;
 try{
  const next=await link.context({preserveFromTabId:binding?.tabId,reconnect});
  if(!next){
   waitForRoom('원래 제타 대화방 탭으로 돌아오면 장면을 이어갈 수 있어요.');
   return;
  }
  if(next.context.officialVN&&!isOverlay){
   showOfficialPlayer(next);
   return;
  }
  if(document.body.dataset.officialVn==='true'){
   document.body.dataset.officialVn='false';
   officialTouch=null;
  }
  let transferredState=null;
  if(sceneHandoff){
   if(!binding)transferredState=await link.bound(next,{type:'scene-handoff',handoff:sceneHandoff});
   if(transferredState)transferredBinding=next;
   if((!binding&&!transferredState)||identity(next)!==identity(transferredBinding)){
    waitForRoom('전체 화면을 열었던 제타 대화방에서 장면을 이어갈 수 있어요.');
    return;
   }
   if(transferredState?.position&&!next.context.story?.length&&next.context.draftKnown===false){
    waitForRoom('읽던 장면을 불러오고 있어요.');
    return;
   }
  }
  const room=identity(next),changed=room!==identity(binding);
  const staleDraftRead=!changed&&draftRevisionAtStart!==draftWriteRevision;
  if(!staleDraftRead)pauseConnection(false);
  if(isFixture&&!next.context.avatars.length)next.context.avatars=[{name:next.context.story.find(b=>b.kind==='speech')?.speaker||'유찬',url:'local-demo'}];
  const avatars=next.context.avatars,select=$('#character');
  if(changed){
   rememberDraft();
   epoch++;portraitEpoch++;appearance.invalidate();pendingId=null;uncertain=null;uncertainChoiceTurn=null;sceneModes.reset();expression.clear();gestures.setLoading();binding=next;
   $('#appearance-target').textContent='캐릭터를 먼저 연결해 주세요';
   select.replaceChildren(...avatars.map(a=>new Option(a.name,a.url)));
   selectDefaultAvatar(select,next.context);
   if(avatars.length||isFixture)void restoreAppearance();
   else $('#portrait-status').textContent='채팅에서 사진을 찾지 못했어요. 위에서 캐릭터 사진을 직접 골라 주세요.';
   say(next.context.officialVN?'답장은 제타 비주얼노벨에서 이어가세요.':'보내기 전에 답장을 확인해 주세요.');
  }else if(!staleDraftRead)binding=next;
  if(!staleDraftRead){
   void roomBackdrop.select(new URL(next.url).pathname+'|'+next.context.key,next.context.backdrop,{
    provisional:next.context.provisionalBackdrop,rejected:next.context.rejectedBackdrop
   });
  }
  if(!changed){
   const previous=select.selectedOptions[0];
   const optionsChanged=avatars.length!==select.options.length||avatars.some((avatar,index)=>{
    const option=select.options[index];
    return avatar.url!==option.value||avatar.name!==option.textContent;
   });
   if(optionsChanged){
    select.replaceChildren(...avatars.map(a=>new Option(a.name,a.url)));
    select.value=previous?.value||'';
   }
   if(!select.value||(awaitingPreferredAvatar&&next.context.preferredAvatar))selectDefaultAvatar(select,next.context);
   const selected=select.selectedOptions[0];
   if(selected?.value!==previous?.value||selected?.textContent!==previous?.textContent)void restoreAppearance();
  }
  // An avatar update can supersede the preparation without restoring the old draft.
  if(staleDraftRead)return;
  readingRevision=JSON.stringify((next.context.story||[]).map(b=>[b.id,b.kind,b.actor,b.speaker,b.text]));
  latestReplyId=[...(next.context.story||[])].reverse().find(b=>b.kind!=='user')?.messageId||'';
  if(novel.sync(next.context,changed,{mode:sceneModes.mode}))pendingId=null;
  const savedDraft=roomDrafts.get(room);
  if(savedDraft){
   novel.restoreDraft(savedDraft,{draftKnown:next.context.draftKnown!==false});
   roomDrafts.delete(room);
  }
  connect.hidden=true;connect.officialPermission=false;
  $('#connection').textContent=next.context.officialVN?'공식 비주얼노벨에 연결됐어요':isFixture?'로컬 예시 대화 · 실제 제타 전송 아님':'현재 제타 대화방에 연결됐어요';
  if(transferredState)restoreScene(transferredState,next.context);
  if(!isOverlay&&!isFixture&&!next.context.officialVN&&(lastResumeRoom!==room||awaitingSceneReturn===room)){
   try{
    const state=await link.bound(next,{type:'scene-resume'});
    lastResumeRoom=room;
    if(state){
     restoreScene(state,next.context);
     if(awaitingSceneReturn===room)awaitingSceneReturn='';
    }
   }catch{}
  }
  update(next.context);
 }catch(error){
  if(sceneHandoff||error.code==='room_changed'){
   waitForRoom(error.message);
   return;
  }
  rememberDraft();
  if(document.body.dataset.officialVn==='true'){
   document.body.dataset.officialVn='false';
   officialTouch=null;
  }
  pauseConnection(false);
  if(binding){epoch++;portraitEpoch++;appearance.invalidate();pendingId=null;binding=null;expression.clear();gestures.setLoading();gestures.draft.value='';}
  $('#appearance-target').textContent='캐릭터를 먼저 연결해 주세요';
  void roomBackdrop.select('');
  const display=$('#scene-fullscreen');
  if(display)display.hidden=isOverlay;
  sceneModes.reset();novel.clear();connect.hidden=false;$('#connection').textContent=error.message;$('#send').disabled=true;
  connect.officialPermission=error.code==='official_permission';
  connect.textContent=connect.officialPermission?'공식 비주얼노벨 연결하기':'현재 대화방 연결하기';
 }
}
async function prepare({action,mode}){
 if(binding?.context.officialVN){say('답장은 제타 비주얼노벨에서 이어가세요.',true);return false;}
 if(!binding||connectionPaused||preparing||submitting){say('먼저 현재 제타 대화방에 연결해 주세요.',true);return false;}
 if(mode!=='eye-contact')eyeContact.reset();
 const own=epoch,selection=characterRevision,selected=binding,id=crypto.randomUUID();preparing=true;update(selected.context);
 const draftAtRequest=novel.active?novel.text:null;
 const changedCharacterMessage='캐릭터가 바뀌어 이전 행동의 준비 결과를 적용하지 않았어요. 원래 제타 입력창을 확인해 주세요.';
 try{
  const name=$('#character').selectedOptions[0]?.textContent;
  const targeted=targetedAction(action,mode,name);
  let request={type:'prepare',action:targeted,id};
  if(draftAtRequest!==null){
   const draft=mergeAction(draftAtRequest,targeted,selected.context.maxLength);
   draftWriteRevision++;
   request={type:'stage',text:draft,expected:novel.base,id};
  }
  const context=await link.bound(selected,request);
  if(own!==epoch)return false;
  if(selection!==characterRevision){
   // The previous character's action can still have changed this room's native draft.
   if(draftAtRequest!==null)novel.keepDraftUntilSync(novel.text!==draftAtRequest);
   say(changedCharacterMessage,true);
   return false;
  }
  pendingId=id;binding={...selected,context};gestures.draft.value=context.draft;
  const draftEdited=draftAtRequest!==null&&novel.text!==draftAtRequest&&novel.text!==context.draft;
  if(draftAtRequest!==null&&!draftEdited){novel.accept(context.draft);novel.prepared(targeted);}
  novel.sync(context,false,{preserveDraft:draftEdited});
  if(draftEdited)say('준비 중에 수정한 답장을 유지했어요. 원래 제타 입력창과 내용이 달라요.',true);
  else say(draftAtRequest!==null?'행동을 준비했어요. 내 대사를 덧붙인 뒤 전송해 주세요.':'제타 입력창에 넣었어요. 대사를 덧붙인 뒤 전송해 주세요.');
  return true;
 }catch(error){
  if(own!==epoch)return false;
  // The native UI may have applied the draft before the transport failed.
  if(error.code==='no_connection'&&draftAtRequest!==null)
   novel.keepDraftUntilSync(novel.text!==draftAtRequest);
  pendingId=null;say(selection!==characterRevision?changedCharacterMessage:error.message,true);return false;
 }
 finally{preparing=false;if(binding)update(binding.context);}
}
async function submitReply(choice=null){
 if(!binding||connectionPaused||uncertain!==null||uncertainChoiceTurn!==null||(!novel.active&&!pendingId)||submitting||preparing)return;
 const reading=novel.active,own=epoch,selected=binding,id=reading?crypto.randomUUID():pendingId;
 const text=choice?.text??(reading?novel.text:gestures.draft.value),expected=novel.base;
 submitting=true;update(selected.context);
 if(reading)novel.input.readOnly=true;
 if(choice)novel.setChoiceNotice('제타에 선택지를 보내는 중…');
 let sendRequested=false;
 try{
  if(syncing)await syncing;
  if(own!==epoch)return;
  if(connectionPaused){
   if(choice)novel.setChoiceNotice('제타 대화방 탭으로 돌아온 뒤 다시 시도해 주세요.');
   return;
  }
  let request={type:'send',id,text};
  if(choice){
   novel.waitForReply();
   request={type:'sendChoice',...choice};
  }else if(reading){
   const staged=await link.bound(selected,{type:'stage',id,text,expected});if(own!==epoch)return;
   binding={...selected,context:staged};novel.sync(staged);novel.accept(staged.draft);novel.waitForReply();
  }
  sendRequested=true;
  const context=await link.bound(selected,request);if(own!==epoch)return;
  pendingId=null;binding={...selected,context};gestures.draft.value=context.draft;novel.accept(context.draft);
  novel.sent(text,id,context.player);novel.sync(context);say(isFixture?'예시 답변이 도착했어요.':'보냈어요. 답변은 제타에서 이어져요.');
 }catch(error){
  if(own!==epoch)return;
  novel.resetReply();novel.render();
  if(sendRequested&&!['busy','choices_changed','draft_changed','room_changed','inactive_tab','not_prepared'].includes(error.code)){
   if(choice)uncertainChoiceTurn=choice.turnId;
   else uncertain=text;
  }
  if(choice)novel.setChoiceNotice(error.message);
  say(error.message,true);
 }finally{
  if(reading)novel.input.readOnly=false;
  submitting=false;if(binding)update(binding.context);
 }
}
async function openingProfileRequest(run){
 if(!binding?.context.profileRequired||connectionPaused||preparing||submitting){
  throw new Error('제타 프로필 목록이 준비되면 다시 시도해 주세요.');
 }
 const own=epoch,room=identity(binding);
 const checkRoom=()=>{
  if(own!==epoch||identity(binding)!==room||connectionPaused)throw new Error('제타 대화방이 바뀌었어요.');
 };
 submitting=true;
 update(binding.context);
 try{
  if(syncing)await syncing;
  checkRoom();
  const selected=binding;
  if(!selected.context.profileRequired)throw new Error('현재 제타 프로필 목록을 다시 확인해 주세요.');
  const request=message=>{
   checkRoom();
   return link.bound(selected,message);
  };
  const result=await run(request,selected);
  await link.checkActive(selected);
  checkRoom();
  return result;
 }finally{
  submitting=false;
  if(binding)update(binding.context);
 }
}
async function readOpeningProfileDetails({token,custom,name}){
 return openingProfileRequest(async(request,selected)=>{
  const {details}=await request({type:'openingProfileDetails',token});
  if(!custom||details!==null)return details;
  const watch={type:'scene-profile-description',url:selected.url,id:crypto.randomUUID()};
  await request({...watch,phase:'watch',name});
  try{
   await request({type:'openOpeningProfileEditor',token,expectedName:name});
  }catch(error){
   if(['profiles_changed','busy','room_changed'].includes(error.code)){
    void link.request(selected.tabId,{...watch,phase:'cancel',key:selected.context.key}).catch(()=>{});
   }
   throw error;
  }
  return (await request({...watch,phase:'read'})).details;
 });
}
async function openOpeningProfileEditor(token){
 const own=epoch;
 try{
  await openingProfileRequest(async(request,selected)=>{
   await request({type:'openOpeningProfileEditor',token});
   if(isOverlay)await request({type:'scene-profile-editor',url:selected.url});
  });
  if(!isOverlay&&own===epoch)novel.setProfileNotice('제타 화면에서 작성하고 저장하면 여기에 표시돼요.');
 }catch(error){if(own===epoch)novel.setProfileNotice(error.message);}
}
async function selectOpeningProfile(token){
 if(!binding?.context.profileRequired||connectionPaused||preparing||submitting)return;
 const own=epoch;
 let confirmed=false;
 submitting=true;
 update(binding.context);
 novel.setProfileNotice('프로필을 적용하는 중이에요…');
 try{
  if(syncing)await syncing;
  if(own!==epoch||connectionPaused)return;
  if(!binding?.context.openingProfiles?.some(profile=>profile.token===token&&profile.available)){
   novel.setProfileNotice('제타 프로필이 바뀌었어요. 다시 골라 주세요.');
   return;
  }
  const selected=binding;
  const context=await link.bound(selected,{type:'selectOpeningProfile',token});
  await link.checkActive(selected);
  if(own!==epoch)return;
  binding={...selected,context};
  novel.sync(context);
  novel.openingNote.textContent='프로필을 골랐어요. 첫 대화를 시작해 볼까요?';
  confirmed=true;
 }catch(error){
  if(own===epoch)novel.setProfileNotice(error.message);
 }finally{
  submitting=false;
  if(binding)update(binding.context);
  if(confirmed)[novel.openingStart,novel.openingWrite].find(button=>!button.disabled)?.focus();
 }
}
async function startOpening(){
 if(!binding?.context.canStart||connectionPaused||uncertain!==null||uncertainChoiceTurn!==null||submitting||preparing||novel.text)return;
 const own=epoch;
 submitting=true;
 update(binding.context);
 novel.openingNote.textContent='';
 try{
  if(syncing)await syncing;
  if(own!==epoch||connectionPaused||!binding?.context.canStart||novel.text)return;
  const selected=binding;
  const seen=new Set(selected.context.messageOrder?.length?selected.context.messageOrder:selected.context.story.map(beat=>beat.messageId));
  const context=await link.bound(selected,{type:'startOpening'});
  if(own!==epoch)return;
  pendingId=null;
  binding={...selected,context};
  novel.waitForOpening(seen);
  novel.sync(context);
 }catch(error){
  if(own===epoch)novel.openingNote.textContent=error.message;
 }finally{
  submitting=false;
  if(binding)update(binding.context);
 }
}
$('#send').addEventListener('click',()=>submitReply());
$('#connect').addEventListener('click',async()=>{
 const button=$('#connect');
 const permission=button.officialPermission?link.allowOfficialVN():null;
 button.disabled=true;button.textContent='연결하는 중…';
 try{
  await permission;
  await sync(true);
 }catch(error){$('#connection').textContent=error.message;}
 finally{
  button.disabled=false;
  button.textContent=button.officialPermission?'공식 비주얼노벨 연결하기':'현재 대화방 연결하기';
 }
});
$('#character').addEventListener('change',()=>{
 awaitingPreferredAvatar=false;sceneModes.reset({keepSheets:true});expression.clear();void restoreAppearance();
});
$('#narration-enabled').addEventListener('change',()=>{narration.reset();novel.render();});
$('#use-profile').addEventListener('click',()=>void appearance.reset());
$('#use-silver').addEventListener('click',()=>void appearance.apply({kind:'sample'}));
$('#apply-expressions').addEventListener('click',()=>{
 void appearance.apply({kind:'files',base:$('#expression-base').files[0],joy:$('#expression-joy').files[0]||null});
});
const fullscreenButton=$('#scene-fullscreen'),displayNote=$('[data-scene-display-note]');
const sceneTransferBusy=()=>preparing||submitting||uncertain!==null||uncertainChoiceTurn!==null;
function sceneSnapshot(){
 return {
  position:novel.timeline.position,
  draft:novel.dirty?{text:novel.text,base:novel.base}:null,
  mode:sceneModes.mode
 };
}
function showDisplayNote(text=''){
 displayNote.textContent=text;
 displayNote.hidden=!text;
}
fullscreenButton.hidden=isOverlay||isFixture;
fullscreenButton.addEventListener('click',async()=>{
 if(!binding||connectionPaused){showDisplayNote('제타 대화방을 먼저 연결해 주세요.');return;}
 if(sceneTransferBusy()){
  showDisplayNote('답장 처리가 끝난 뒤 전체 화면을 열어 주세요.');return;
 }
 fullscreenButton.disabled=true;
 showDisplayNote();
 try{
  if(syncing)await syncing;
  const selected=binding;
  if(!selected||connectionPaused){showDisplayNote('현재 제타 대화방을 다시 확인해 주세요.');return;}
  await link.openScene(selected,()=>{
   if(identity(binding)!==identity(selected)||connectionPaused)throw new Error('현재 제타 대화방을 다시 확인해 주세요.');
   if(sceneTransferBusy())throw new Error('답장 처리가 끝난 뒤 전체 화면을 열어 주세요.');
   return sceneSnapshot();
  });
  awaitingSceneReturn=identity(selected);
  if(api.sidePanel?.close){
   try{
    const tab=await api.tabs.get(selected.tabId);
    await link.checkActive(selected);
    await api.sidePanel.close({windowId:tab.windowId});
    return;
   }catch{}
  }
  showDisplayNote('제타 탭에 장면을 열었어요. 사이드패널을 닫으면 화면이 더 넓어져요.');
 }catch(error){showDisplayNote(error.message);}
 finally{fullscreenButton.disabled=false;}
});
document.body.dataset.scene=String(isOverlay);
if(sceneParams.has('novel')||!isFixture)$('#novel-mode').click();
if(sceneHandoff){
 window.addEventListener('message',async event=>{
  if(event.source!==parent||!['https://zeta-ai.io',location.origin].includes(event.origin)||event.data?.channel!=='zeta-touch-v1'||
     event.data.type!=='scene-close'||returning)return;
  returning=true;
  try{
   if(syncing)await syncing;
   if(!transferredBinding){showDisplayNote('제타 대화방에 연결되면 다시 돌아가기를 눌러 주세요.');return;}
   if(sceneTransferBusy()){
    showDisplayNote('답장 처리가 끝난 뒤 제타로 돌아가 주세요.');return;
   }
   await link.request(transferredBinding.tabId,{
    type:'scene-return',key:transferredBinding.context.key,handoff:sceneHandoff,
    state:identity(binding)===identity(transferredBinding)?sceneSnapshot():null
   });
  }catch{showDisplayNote('장면을 저장하지 못했어요. 제타로 돌아가기를 다시 눌러 주세요.');}
  finally{returning=false;}
 });
}
await sync();
setInterval(()=>void sync(),1200);
