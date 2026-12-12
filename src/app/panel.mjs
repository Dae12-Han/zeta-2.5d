import {FaceAuto} from '../character/face-auto.mjs';
import {GestureDemo} from '../touch/gestures.mjs';
import {ZetaLink,targetedAction} from '../zeta/link.mjs';
import {NovelView} from '../scene/novel.mjs';
import {imageMetrics,portraitTexture,backdropPreview} from '../character/image-metrics.mjs';
import {PortraitView} from '../character/portrait-view.mjs';
import {expressionPack} from '../character/expression-pack.mjs';
import {ExpressionTouch} from '../touch/expression-touch.mjs';
import {NarrationSession} from '../scene/narration.mjs';
import {InteractionSession} from '../scene/interaction-session.mjs';
import {InteractionView} from '../scene/interaction-view.mjs';
import {EyeContactSession} from '../scene/eye-contact-session.mjs';
import {EyeContactView} from '../scene/eye-contact-view.mjs';
import {AppearanceSession,appearanceKey} from '../character/appearance-session.mjs';
import {createAppearanceStore} from '../character/appearance-store.mjs';
const $=s=>document.querySelector(s),auto=new FaceAuto();
let api=globalThis.chrome;
const isFixture=location.hostname==='127.0.0.1'&&new URLSearchParams(location.search).has('fixture');
if(isFixture){
 api=(await import('../../demos/test-transport.mjs')).testAPI();
}
const link=new ZetaLink(api),template=await(await fetch('../touch/gesture-view.html')).text();
const root=new DOMParser().parseFromString(template,'text/html').querySelector('#gesture-demo');
$('#touch-mount').append(root);root.querySelector('h2').textContent='손길로 대화하기';
root.querySelector('.gr-note').textContent='대사는 제타 입력창에서 덧붙여 주세요. 터치만으로 자동 전송하지 않아요.';
const gestures=new GestureDemo(root,()=>{},{onAction:prepare});gestures.setLoading();gestures.draft.readOnly=true;
let binding=null,pendingId=null,epoch=0,portraitEpoch=0,syncing=false,preparing=false,submitting=false,uncertain=null;
let readingRevision='',latestReplyId='',interactionView=null,eyeView=null;
const portrait=new PortraitView(root.querySelector('.gr-stage'));
const expression=new ExpressionTouch({stage:root.querySelector('.gr-stage'),root,...window.ZetaReaction,Reaction:window.ZetaReaction.TouchReaction,Renderer:window.ZetaFaceRenderer,onAction:prepare,onActivate:()=>gestures.cancel()});
const appearance=new AppearanceSession({store:createAppearanceStore(),present:presentAppearance,report:message=>{$('#appearance-status').textContent=message;}});
const feedback=$('[data-story-reaction]');
const narration=new NarrationSession({present:cue=>{
 const applied=expression.playNarration(cue);
 const text=applied?({smile:'지문 속 미소','eyes-closed':'지문에 따라 눈을 감아요',bow:'지문에 따라 고개를 살짝 내려요'}[cue.kind]):!expression.ready?'사진을 불러온 뒤 지문 반응을 표현해요.':cue.kind!=='bow'&&!expression.expressions?'웃음·눈 감기는 장면 설정의 준비한 표정 이미지에서 표현해요.':'';
 if(text){if(feedback.textContent!==text)feedback.textContent=text;feedback.hidden=false;}
 return applied;
},clear:()=>{expression.clearNarration();feedback.hidden=true;}});
const interaction=new InteractionSession({show:state=>interactionView?.render(state),prepare:action=>prepare({action,mode:'distance'})});
const eyeContact=new EyeContactSession({show:state=>eyeView?.render(state),prepare:action=>prepare({action,mode:'eye-contact'})});
const novel=new NovelView({onChange:()=>{if(binding)update(binding.context);},onSpeaker:()=>{},onRead:frame=>{
 const target=$('#character').selectedOptions[0]?.textContent||'',story=binding?.context.story||[];
 const participants=[...(binding?.context.avatars||[]).map(a=>a.name),...story.flatMap(b=>[b.actor,b.speaker])].filter(Boolean);
 narration.read({...frame,active:frame.active&&$('#narration-enabled').checked,roomKey:identity(binding),target,participants});
 interaction.read({...frame,active:frame.active&&!novel.waiting&&!submitting&&uncertain===null,enabled:$('#narration-enabled').checked,ready:root.dataset.ready==='true',roomKey:identity(binding),target,participants,players:story.filter(b=>b.kind==='user').map(b=>b.speaker).filter(Boolean),revision:readingRevision,latestId:latestReplyId});
 eyeContact.read({...frame,active:frame.active&&!novel.waiting&&!submitting&&uncertain===null,ready:root.dataset.ready==='true',roomKey:identity(binding),target,participants,players:story.filter(b=>b.kind==='user').map(b=>b.speaker).filter(Boolean),revision:readingRevision,latestId:latestReplyId});
}});
interactionView=new InteractionView({root:$('#novel'),session:interaction,showDistance:value=>portrait.setDistance(value),onOpen:()=>{
 eyeContact.cancel();gestures.cancel();expression.cancel();
 for(const [id,key]of [['scene-touch','touchOpen'],['scene-settings','settingsOpen']]){document.body.dataset[key]='false';$('#'+id).setAttribute('aria-expanded','false');}
}});
eyeView=new EyeContactView({root:$('#novel'),session:eyeContact,showLook:value=>portrait.setLook(value),onOpen:()=>{
 interaction.cancel();gestures.cancel();expression.cancel();
 for(const [id,key]of [['scene-touch','touchOpen'],['scene-settings','settingsOpen']]){document.body.dataset[key]='false';$('#'+id).setAttribute('aria-expanded','false');}
}});
const identity=b=>b?`${b.tabId}|${b.url}|${b.context.key}`:'';
function say(message,error=false){$('#delivery').textContent=message;document.body.dataset.error=String(error);}
function update(context){
 if(!preparing&&!submitting)gestures.draft.value=context.draft;
 if(uncertain!==null&&context.draft!==uncertain)uncertain=null;
 $('#send').disabled=uncertain!==null||preparing||submitting||(novel.active?(!context.editable||!novel.text.trim()):(!pendingId||!context.canSend));
}
async function loadPortrait(url,expressionURL=null,{prepared=false,current=()=>true}={}){
 interaction.reset();eyeContact.reset();
 const own=++portraitEpoch;expression.clear();document.body.dataset.prepared='false';gestures.setLoading();$('#portrait-status').textContent='캐릭터 얼굴을 찾고 있어요…';
 try{
  const img=new Image();img.src=url;const joy=expressionURL?new Image():null;if(joy)joy.src=expressionURL;
  await Promise.all([img.decode(),joy?.decode()]);if(own!==portraitEpoch||!current())return false;
  if([img,joy].filter(Boolean).some(image=>image.naturalWidth*image.naturalHeight>16_000_000))throw new Error('이미지는 1,600만 픽셀 이하로 골라 주세요.');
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
   $('.scene-help').textContent='준비한 외형의 표정 연출 · 행동과 대사는 현재 제타 대화에서 이어져요';
   $('#portrait-status').textContent='기본·미소 이미지 자동 정렬 완료. 머리를 누른 채 천천히 쓸어 보세요.';narration.reset();novel.render();return true;
  }
  expression.setSource(img,img,expressionPack(face,face,[img.naturalWidth,img.naturalHeight],[img.naturalWidth,img.naturalHeight]),{expressions:false});
  narration.reset();novel.render();
  if(prepared){document.body.dataset.prepared='true';portrait.set({...metrics,faceBounds:face.bounds,faceHeightRatio:.18,prepared:true},backdropPreview(img),name);}
  $('.scene-help').textContent=prepared?'등록한 외형으로 건네는 손길 · 답변은 제타에서 이어져요':'원본 이미지의 작은 손길 · 답변은 제타에서 이어져요';
  $('#portrait-status').textContent=prepared?'기본 이미지 적용 완료. 터치할 수 있어요. 미소·눈 감기에는 표정 이미지도 추가해 주세요.':'원본 구도를 유지했어요. 손길 건네기에서 볼 아래 원을 누르고 기다려 보세요.';
  return true;
 }catch(error){if(own===portraitEpoch&&current()){root.dataset.ready='error';$('#portrait-status').textContent='사진을 불러오지 못했어요. 아래에서 직접 골라 주세요. '+error.message;}return false;}
}
async function choosePortrait(current=()=>true){
 const value=$('#character').value;if(!value)return;
 const own=++portraitEpoch;gestures.setLoading();$('#portrait-status').textContent='선택한 캐릭터 사진을 불러오는 중…';
 try{
  const url=new URL(value);if(url.origin!=='https://image.zeta-ai.io')throw new Error('지원하는 제타 이미지가 아니에요.');
  const response=await fetch(url.href,{credentials:'omit'});if(!response.ok)throw new Error('이미지 응답 오류');
  const blobURL=URL.createObjectURL(await response.blob());if(own!==portraitEpoch||!current()){URL.revokeObjectURL(blobURL);return false;}
  try{return await loadPortrait(blobURL,null,{current});}finally{URL.revokeObjectURL(blobURL);}
 }catch(error){if(own===portraitEpoch&&current())$('#portrait-status').textContent='사진을 직접 골라 주세요. '+error.message;return false;}
}
async function presentAppearance(value,current){
 if(!current())return false;
 $('#appearance-kind').textContent=value?.kind==='sample'?'제타에서 제작한 은발 체험 외형':value?.kind==='files'?'내가 등록한 장면 이미지':isFixture?'로컬 데모 기본 외형':'제타 프로필 사진';
 if(!value&&!isFixture)return choosePortrait(current);
 if(!value||value.kind==='sample')return loadPortrait('../../assets/characters/base.webp','../../assets/characters/joy.webp',{prepared:true,current});
 const urls=[value.base,value.joy].map(file=>file?URL.createObjectURL(file):null);
 try{return await loadPortrait(...urls,{prepared:true,current});}finally{urls.filter(Boolean).forEach(url=>URL.revokeObjectURL(url));}
}
function restoreAppearance(){
 $('#expression-base').value='';$('#expression-joy').value='';
 const option=$('#character').selectedOptions[0];
 return appearance.bind(appearanceKey(option?{url:option.value,name:option.textContent}:null));
}
async function sync(){
 if(syncing||preparing||submitting)return;syncing=true;
 try{
  const next=await link.context();
  if(isFixture&&!next.context.avatars.length)next.context.avatars=[{name:next.context.story.find(b=>b.kind==='speech')?.speaker||'유찬',url:'local-demo'}];
  const changed=identity(next)!==identity(binding);
  if(changed){
   epoch++;portraitEpoch++;appearance.invalidate();pendingId=null;uncertain=null;expression.clear();gestures.setLoading();binding=next;
   const avatars=next.context.avatars;$('#character').replaceChildren(...avatars.map(a=>new Option(a.name,a.url)));
   $('#character').selectedIndex=avatars.length-1;
   if(avatars.length||isFixture)void restoreAppearance();
   else $('#portrait-status').textContent='채팅에서 사진을 찾지 못했어요. 위에서 캐릭터 사진을 직접 골라 주세요.';
   say('연결됐어요. 동작을 마치면 제타 입력창에 문장을 준비해요.');
  }else binding=next;
  const avatars=next.context.avatars;
  if(!changed&&avatars.map(a=>a.url).join('|')!==[...$('#character').options].map(o=>o.value).join('|')){
   const selected=$('#character').value;$('#character').replaceChildren(...avatars.map(a=>new Option(a.name,a.url)));$('#character').value=selected;
   if(!$('#character').value){$('#character').selectedIndex=avatars.length-1;void restoreAppearance();}
  }
  readingRevision=JSON.stringify((next.context.story||[]).map(b=>[b.id,b.kind,b.actor,b.speaker,b.text]));
  latestReplyId=[...(next.context.story||[])].reverse().find(b=>b.kind!=='user')?.messageId||'';
  novel.sync(next.context,changed);
  $('#connection').textContent=isFixture?'로컬 예시 대화 · 실제 제타 전송 아님':'현재 제타 대화방에 연결됐어요';update(next.context);
 }catch(error){
  if(binding){epoch++;portraitEpoch++;appearance.invalidate();pendingId=null;binding=null;expression.clear();gestures.setLoading();gestures.draft.value='';}
  interaction.reset();eyeContact.reset();novel.clear();$('#connection').textContent=error.message;$('#send').disabled=true;
 }finally{syncing=false;}
}
async function prepare({action,mode}){
 if(!binding||preparing||submitting){say('먼저 현재 제타 대화방에 연결해 주세요.',true);return false;}
 if(mode!=='distance')interaction.reset();
 if(mode!=='eye-contact')eyeContact.reset();
 const own=epoch,selected=binding,id=crypto.randomUUID();preparing=true;$('#send').disabled=true;
 try{
  const name=$('#character').selectedOptions[0]?.textContent;
  const targeted=targetedAction(action,mode,name);
  let request={type:'prepare',action:targeted,id};
  if(novel.active){
   const draft=novel.text.split(/\r?\n/).includes(targeted)?novel.text:targeted+(novel.text?'\n'+novel.text:'');
   if(draft.length>selected.context.maxLength)throw new Error('제타 입력 길이를 넘어요. 문장을 줄여 주세요.');
   request={type:'stage',text:draft,expected:novel.base,id};
  }
  const context=await link.bound(selected,request);
  if(own!==epoch)return false;pendingId=id;binding={...selected,context};gestures.draft.value=context.draft;
  if(novel.active){novel.accept(context.draft);novel.prepared(targeted);}
  novel.sync(context);say(novel.active?'행동을 준비했어요. 내 대사를 덧붙인 뒤 전송해 주세요.':'제타 입력창에 넣었어요. 대사를 덧붙인 뒤 전송해 주세요.');return true;
 }catch(error){pendingId=null;say(error.message,true);return false;}
 finally{preparing=false;if(binding)update(binding.context);}
}
$('#send').addEventListener('click',async()=>{
 if(!binding||uncertain!==null||(!novel.active&&!pendingId)||submitting||preparing)return;
 const own=epoch,selected=binding,id=novel.active?crypto.randomUUID():pendingId,text=novel.active?novel.text:gestures.draft.value;submitting=true;$('#send').disabled=true;
 let sendRequested=false;
 try{
  if(novel.active){const staged=await link.bound(selected,{type:'stage',id,text,expected:novel.base});if(own!==epoch)return;binding={...selected,context:staged};novel.accept(staged.draft);novel.sync(staged);}
  sendRequested=true;
  if(novel.active)novel.waitForReply();
  const context=await link.bound(selected,{type:'send',id,text});if(own!==epoch)return;
  pendingId=null;binding={...selected,context};gestures.draft.value=context.draft;novel.accept(context.draft);novel.sent();novel.sync(context);say(isFixture?'예시 답변이 도착했어요.':'보냈어요. 답변은 제타에서 이어져요.');
 }catch(error){novel.waiting=null;if(sendRequested&&!['busy','draft_changed','room_changed','inactive_tab','not_prepared'].includes(error.code))uncertain=text;say(error.message,true);}
 finally{submitting=false;if(binding)update(binding.context);}
});
$('#connect').addEventListener('click',()=>void sync());
$('#character').addEventListener('change',()=>{interaction.reset();eyeContact.reset();gestures.cancel();expression.clear();void restoreAppearance();});
$('#narration-enabled').addEventListener('change',()=>{narration.reset();novel.render();});
$('#use-profile').addEventListener('click',()=>void appearance.reset());
$('#use-silver').addEventListener('click',()=>void appearance.apply({kind:'sample'}));
$('#apply-expressions').addEventListener('click',()=>{
 void appearance.apply({kind:'files',base:$('#expression-base').files[0],joy:$('#expression-joy').files[0]||null});
});
document.body.dataset.scene=String(new URLSearchParams(location.search).has('scene'));
if(new URLSearchParams(location.search).has('novel')||!isFixture)$('#novel-mode').click();
await sync();setInterval(()=>void sync(),1200);
