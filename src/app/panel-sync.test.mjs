import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {AppearanceSession, appearanceKey} from '../character/appearance-session.mjs';
import {NovelView} from '../scene/novel.mjs';
import {Timeline} from '../scene/reading.mjs';
import {SceneModeSession} from '../scene/scene-mode-session.mjs';
import {ZetaLink, targetedAction} from '../zeta/link.mjs';
import {mergeAction} from '../zeta/draft-policy.mjs';

const panel = readFileSync(new URL('./panel.mjs', import.meta.url), 'utf8');
const updateCode = panel.slice(panel.indexOf('function update(context)'), panel.indexOf('async function loadPortrait('));
const syncCode = panel.slice(panel.indexOf('function restoreAppearance()'), panel.indexOf('async function prepare('));
const prepareCode = panel.slice(panel.indexOf('async function prepare('), panel.indexOf('async function submitReply('));
const connectCode = panel.slice(panel.indexOf("$('#connect').addEventListener"), panel.indexOf("$('#character').addEventListener('change',"));
const characterChangeStart = panel.indexOf("$('#character').addEventListener('change',");
const characterChangeCode = panel.slice(characterChangeStart, panel.indexOf("$('#narration-enabled').addEventListener", characterChangeStart));
const snapshotCode = panel.slice(panel.indexOf('const sceneTransferBusy='), panel.indexOf('fullscreenButton.hidden'));
const returnCode = panel.slice(panel.lastIndexOf('if(sceneHandoff){'), panel.lastIndexOf('await sync();'));
const origin = 'https://zeta-ai.io';
const original = {id: 1, url: origin + '/ko/rooms/first'};
const creator = {id: 2}; // Chrome can omit the URL when the extension has no access to it.
const second = {id: 2, url: origin + '/ko/rooms/second'};
const firstAvatar = {url: 'https://image.zeta-ai.io/first', name: '하루'};
const lastAvatar = {url: 'https://image.zeta-ai.io/last', name: '봄'};

class Option {
 constructor(textContent, value) {
  Object.assign(this, {textContent, value});
 }
}

function makePanel({initiallyConnected=true,handoff=null}={}) {
 let active = original;
 let connected=initiallyConnected;
 const context = {key: 'first', draft: '제타 입력', avatars: [firstAvatar, lastAvatar], story: [], editable: true};
 const anotherContext = {...context, key: 'second', draft: '다른 방 입력', avatars: [lastAvatar]};
 const requests = [];
 const registeredScripts=['src/app/content.js'];
 const link = new ZetaLink({runtime:{getManifest:()=>({content_scripts:[{js:registeredScripts}]})},scripting:{
  async executeScript({target,files}){
   assert.deepEqual(target,{tabId:original.id,allFrames:true});
   assert.deepEqual(files,registeredScripts);
   requests.push([target.tabId,'inject']);
   connected=true;
  }
 },tabs: {
  query: async () => [active],
  async sendMessage(id, {type}) {
   requests.push([id, type]);
   if (type === 'room-location') throw new Error('Could not establish connection.');
   if (type === 'scene-resume') return {ok:true,context:null};
   assert.equal(type, 'context');
   if(!connected)throw new Error('Could not establish connection. Receiving end does not exist.');
   return {ok: true, context: id === original.id ? context : anotherContext};
  }
 }});

 const select = {
  options: [],
  selectedIndex: -1,
  addEventListener(type, handler) { assert.equal(type, 'change'); this.onChange = handler; },
  get selectedOptions() { return [this.options[this.selectedIndex]].filter(Boolean); },
  replaceChildren(...options) { this.options = options; this.selectedIndex = options.length ? 0 : -1; },
  get value() { return this.selectedOptions[0]?.value ?? ''; },
  set value(value) { this.selectedIndex = this.options.findIndex(option => option.value === value); }
 };
 const controls = new Map(['#connection', '#connect', '#send', '#appearance-target', '#expression-base',
  '#expression-joy', '#apply-expressions', '#use-silver', '#use-profile'].map(id => [id, {}]));
 controls.set('#character', select);
 const connect=controls.get('#connect');
 connect.textContent='현재 대화방 연결하기';
 connect.addEventListener=(type,handler)=>{assert.equal(type,'click');connect.click=handler;};

 const saved = new Map();
 const appearance = new AppearanceSession({
  store: {
   get: async key => saved.get(key),
   put: async (key, value) => saved.set(key, value)
  },
  present: async () => true,
  report() {}
 });
 const novel = Object.assign(Object.create(NovelView.prototype), {
  input: {value: ''}, replySpeaker: {}, root: {dataset: {}}, chip: {hidden: true}, timeline: new Timeline(),
  compose() {}, render() {}, renderConflict() {}, setChoiceControlsDisabled() {}, setOpeningControls() {}
 });
 Object.defineProperty(novel,'active',{value:true});
 const sceneModes = new SceneModeSession({participants: {}});
 const parent={},displayNote={};
 let onClose;
 const env = vm.createContext({
  Option, URL, link, appearance, appearanceKey, novel, sceneModes, isFixture: false,
  isOverlay: Boolean(handoff),sceneHandoff:handoff,transferredBinding:null,lastResumeRoom:'',awaitingSceneReturn:'',returning:false,
  window:{addEventListener(type,listener){assert.equal(type,'message');onClose=listener;}},
  location:{origin:'chrome-extension://extension'},parent,displayNote,
  roomBackdrop:{select:async()=>{}},
  crypto:{randomUUID:()=> 'request-id'}, eyeContact:{reset(){}}, targetedAction, mergeAction,
  identity: binding => binding ? [binding.tabId, binding.url, binding.context.key].join('|') : '',
  $: id => controls.get(id), document: {body: {dataset: {}}},
  updateDirectCheek() {},
  binding: null, pendingId: null, uncertain: null, uncertainChoiceTurn: null, epoch: 0, characterRevision: 0, portraitEpoch: 0,
  readingRevision: '', latestReplyId: '', syncing: false, preparing: false, submitting: false,
  connectionPaused: false, awaitingPreferredAvatar: false, say() {}, expression: {clear() {}},
  gestures: {setLoading() {}, draft: {}}
 });
 vm.runInContext(updateCode, env);
 vm.runInContext(syncCode, env);
 vm.runInContext(prepareCode, env);
 vm.runInContext(connectCode, env);
 vm.runInContext(characterChangeCode, env);
 vm.runInContext(snapshotCode, env);
 vm.runInContext(returnCode, env);
 return {env, context, select, controls, requests, saved,displayNote,
  activate(tab) { active = tab; },
  closeScene() { return onClose({source:parent,origin,data:{channel:'zeta-touch-v1',type:'scene-close'}}); },
  selectAvatar(avatar) { select.value = avatar.url; select.onChange(); }
 };
}

test('the panel connects an already open room on demand while a context poll is running',async()=>{
 const f=makePanel({initiallyConnected:false}),button=f.controls.get('#connect');
 await f.env.sync();
 assert.equal(button.hidden,false);
 assert.match(f.controls.get('#connection').textContent,/현재 대화방 연결하기/);
 const poll=f.env.sync();
 await Promise.all([poll,button.click()]);
 assert.equal(button.hidden,true);
 assert.equal(button.disabled,false);
 assert.equal(f.env.novel.text,'제타 입력');
 assert.deepEqual(f.requests,[
  [original.id,'context'],[original.id,'context'],[original.id,'context'],[original.id,'inject'],[original.id,'context'],
  [original.id,'scene-resume']
 ]);
});

test('a full scene retries its launch state and renders only the original room',async()=>{
 const f=makePanel({handoff:'scene-one'});
 const {tabs}=f.env.link.api,sendMessage=tabs.sendMessage;
 const state={position:{sourceId:'first-line',offset:0},draft:{text:'옮겨 온 초안',base:f.context.draft},mode:'compose'};
 tabs.sendMessage=async(id,message)=>{
  if(message.type!=='scene-handoff')return sendMessage(id,message);
  assert.equal(message.handoff,'scene-one');
  return {ok:true,context:id===original.id&&message.key==='first'?state:null};
 };
 f.activate(second);
 await f.env.sync();
 assert.equal(f.env.binding,null);
 assert.equal(f.env.novel.text,'');

 f.activate(original);
 f.context.draftKnown=false;
 await f.env.sync();
 assert.equal(f.env.binding,null);
 f.context.draftKnown=true;
 f.context.story=[
  {id:'first-line',messageId:'opening',kind:'speech',text:'처음 읽던 대사'},
  {id:'last-line',messageId:'latest',kind:'speech',text:'가장 최근 대사'}
 ];
 await f.env.sync();
 assert.equal(f.env.novel.timeline.current.id,'first-line');
 assert.equal(f.env.novel.text,state.draft.text);
 assert.equal(f.env.sceneModes.mode,'compose');

 f.env.novel.input.value='전체 화면에서 고친 초안';
 f.env.novel.markDraftEdited();
 f.activate(second);
 await f.env.sync();
 assert.equal(f.env.binding.context.key,'first');
 assert.equal(f.env.novel.text,'전체 화면에서 고친 초안');
 assert.equal(f.controls.get('#send').disabled,true);
});

test('failed full-scene return leaves the draft available for a retry to the original tab',async()=>{
 const f=makePanel({handoff:'scene-one'});
 const {tabs}=f.env.link.api,sendMessage=tabs.sendMessage;
 const returned=[];
 tabs.sendMessage=async(id,message)=>{
  if(message.type==='scene-handoff')return {ok:true,context:{mode:'compose'}};
  if(message.type!=='scene-return')return sendMessage(id,message);
  assert.equal(id,original.id);
  assert.equal(message.key,'first');
  assert.equal(message.handoff,'scene-one');
  returned.push(message.state.draft.text);
  return returned.length===1?{ok:false}:{ok:true,context:{}};
 };
 await f.env.sync();
 f.env.novel.input.value='첫 번째 초안';
 f.env.novel.markDraftEdited();
 await f.closeScene();
 assert.match(f.displayNote.textContent,/다시 눌러/);
 assert.equal(f.env.novel.text,'첫 번째 초안');

 f.env.novel.input.value='  다시 고친 초안\n둘째 줄';
 f.env.novel.markDraftEdited();
 f.activate(second);
 await f.closeScene();
 assert.deepEqual(returned,['첫 번째 초안','  다시 고친 초안\n둘째 줄']);
});

test('a missing native input is not mistaken for a cleared draft or send result',async()=>{
 const f=makePanel();
 await f.env.sync();
 const draft=f.context.draft;
 f.env.uncertain=draft;
 Object.assign(f.context,{draft:'',draftKnown:false,editable:false});
 await f.env.sync();
 assert.equal(f.env.novel.text,draft);
 assert.equal(f.env.gestures.draft.value,draft);
 assert.equal(f.env.uncertain,draft);
 assert.equal(f.controls.get('#send').disabled,true);

 Object.assign(f.context,{draft:'제타에서 확인한 새 초안',draftKnown:true,editable:true});
 await f.env.sync();
 assert.equal(f.env.uncertain,null);
 assert.equal(f.env.novel.text,f.context.draft);
});

test('a cleared scene draft survives reconnecting before the native input is visible',async()=>{
 const f=makePanel(),novel=f.env.novel;
 f.context.draft='';
 f.context.preferredAvatar=firstAvatar.url;
 await f.env.sync();
 novel.input.value='지우려던 초안';
 novel.markDraftEdited();

 const {tabs}=f.env.link.api,sendMessage=tabs.sendMessage;
 let stageWritten,rejectStage,loseNextPoll=false;
 const staged=new Promise(resolve=>{stageWritten=resolve;});
 tabs.sendMessage=async(id,message)=>{
  if(message.type==='stage'){
   f.context.draft=message.text;
   return new Promise((_,reject)=>{rejectStage=reject;stageWritten();});
  }
  if(loseNextPoll){
   loseNextPoll=false;
   throw new Error('Receiving end does not exist.');
  }
  return sendMessage(id,message);
 };
 const pending=f.env.prepare({mode:'cheek',action:'*볼을 살짝 당긴다.*'});
 await staged;
 novel.input.value='';
 novel.markDraftEdited();
 rejectStage(new Error('Message port closed before a response was received.'));
 assert.equal(await pending,false);

 const nativeDraft=f.context.draft;
 loseNextPoll=true;
 await f.env.sync();
 assert.equal(f.env.binding,null);
 Object.assign(f.context,{draft:'',draftKnown:false,editable:false});
 await f.controls.get('#connect').click();
 assert.equal(novel.text,'');
 Object.assign(f.context,{draft:nativeDraft,draftKnown:true,editable:true});
 await f.env.sync();

 assert.equal(novel.text,'');
 assert.equal(novel.latest,'*하루의 볼을 살짝 당긴다.*\n지우려던 초안');
 assert.equal(novel.base,'');
 assert.equal(novel.dirty,true);
});

test('a poll started before a preparation timeout cannot release the cleared draft',async()=>{
 const f=makePanel(),novel=f.env.novel;
 f.context.draft='';
 f.context.preferredAvatar=firstAvatar.url;
 await f.env.sync();
 novel.input.value='지우려던 초안';
 novel.markDraftEdited();

 const {tabs}=f.env.link.api,{query,sendMessage}=tabs;
 let validationStarted,releaseValidation,stageWritten,rejectStage;
 const held=new Promise(resolve=>{validationStarted=resolve;});
 const waitForValidation=new Promise(resolve=>{releaseValidation=resolve;});
 const staged=new Promise(resolve=>{stageWritten=resolve;});
 let captureOldDraft=true,holdNextQuery=false;
 tabs.query=async()=>{
  if(holdNextQuery){
   holdNextQuery=false;
   validationStarted();
   await waitForValidation;
  }
  return query();
 };
 tabs.sendMessage=async(id,message)=>{
  if(message.type==='stage'){
   f.context.draft=message.text;
   return new Promise((_,reject)=>{rejectStage=reject;stageWritten();});
  }
  const result=await sendMessage(id,message);
  if(message.type==='context'&&captureOldDraft){
   captureOldDraft=false;
   holdNextQuery=true;
   return structuredClone(result);
  }
  return result;
 };

 const olderPoll=f.env.sync();
 await held;
 const pending=f.env.prepare({mode:'cheek',action:'*볼을 살짝 당긴다.*'});
 await staged;
 novel.input.value='';
 novel.markDraftEdited();
 rejectStage(new Error('Message port closed before a response was received.'));
 assert.equal(await pending,false);
 releaseValidation();
 await olderPoll;
 await f.env.sync();

 assert.equal(novel.text,'');
 assert.equal(novel.latest,'*하루의 볼을 살짝 당긴다.*\n지우려던 초안');
 assert.equal(novel.base,'');
 assert.equal(novel.dirty,true);
 assert.equal(novel.awaitingDraftSync,false);
});

test('an earlier poll cannot restore a cleared draft while preparation is still pending',async()=>{
 const f=makePanel(),novel=f.env.novel;
 f.context.draft='';
 f.context.preferredAvatar=firstAvatar.url;
 await f.env.sync();
 novel.input.value='지우려던 초안';
 novel.markDraftEdited();

 const {tabs}=f.env.link.api,{query,sendMessage}=tabs;
 let signalRead,releaseRead,signalStage,rejectStage;
 const readStarted=new Promise(resolve=>{signalRead=resolve;});
 const readHeld=new Promise(resolve=>{releaseRead=resolve;});
 const stageWritten=new Promise(resolve=>{signalStage=resolve;});
 tabs.query=async()=>{tabs.query=query;signalRead();await readHeld;return query();};
 tabs.sendMessage=(id,message)=>{
  if(message.type!=='stage')return sendMessage(id,message);
  f.context.draft=message.text;
  return new Promise((_,reject)=>{rejectStage=reject;signalStage();});
 };

 const poll=f.env.sync();
 await readStarted;
 const pending=f.env.prepare({mode:'cheek',action:'*볼을 살짝 당긴다.*'});
 await stageWritten;
 novel.input.value='';
 novel.markDraftEdited();
 releaseRead();
 await poll;
 const textWhilePreparing=novel.text;
 rejectStage(new Error('Message port closed before a response was received.'));
 assert.equal(await pending,false);
 await f.env.sync();

 assert.equal(textWhilePreparing,'');
 assert.equal(novel.text,'');
 assert.equal(novel.latest,'*하루의 볼을 살짝 당긴다.*\n지우려던 초안');
 assert.equal(novel.dirty,true);
});

for(const {name,clear,timeout} of [
 {name:'a typed draft survives a late success'},
 {name:'a draft cleared before a late success stays empty',clear:'before'},
 {name:'a draft cleared before a timeout stays empty',clear:'before',timeout:true},
 {name:'a draft cleared after a timeout stays empty',clear:'after',timeout:true}
])test(`when the same-room character changes, ${name}`,async()=>{
 const f=makePanel(),novel=f.env.novel;
 f.context.draft='';
 f.context.preferredAvatar=firstAvatar.url;
 await f.env.sync();
 novel.input.value='장면에서 쓴 답장';
 novel.markDraftEdited();

 const {tabs}=f.env.link.api,{query,sendMessage}=tabs;
 let signalRead,releaseRead,signalStage,finishStage;
 const readStarted=new Promise(resolve=>{signalRead=resolve;});
 const readHeld=new Promise(resolve=>{releaseRead=resolve;});
 const stageWritten=new Promise(resolve=>{signalStage=resolve;});
 tabs.query=async()=>{tabs.query=query;signalRead();await readHeld;return query();};
 tabs.sendMessage=(id,message)=>{
  if(message.type!=='stage')return sendMessage(id,message);
  f.context.draft=message.text;
  return new Promise((resolve,reject)=>{
   finishStage=()=>timeout
    ?reject(new Error('Message port closed before a response was received.'))
    :resolve({ok:true,context:{...f.context}});
   signalStage();
  });
 };

 const poll=f.env.sync();
 await readStarted;
 const pending=f.env.prepare({mode:'cheek',action:'*볼을 살짝 당긴다.*'});
 await stageWritten;
 if(clear==='before'){novel.input.value='';novel.markDraftEdited();}
 f.context.avatars=[lastAvatar];
 f.context.preferredAvatar=lastAvatar.url;
 releaseRead();
 await poll;
 const selectedAfterPoll=f.select.value;
 finishStage();

 assert.equal(await pending,false);
 if(clear==='after'){novel.input.value='';novel.markDraftEdited();}
 await f.env.sync();
 assert.equal(selectedAfterPoll,lastAvatar.url);
 assert.equal(f.select.value,lastAvatar.url);
 assert.equal(f.env.pendingId,null);
 assert.equal(novel.chip.hidden,true);
 assert.equal(novel.text,clear?'':'장면에서 쓴 답장');
 assert.equal(novel.latest,'*하루의 볼을 살짝 당긴다.*\n장면에서 쓴 답장');
 assert.equal(novel.base,'');
 assert.equal(novel.dirty,true);
});

for (const outcome of ['switch during injection', 'late failure', 'late success']) {
 test(`manual connection preserves the original room draft on ${outcome}`, async () => {
  const f = makePanel();
  await f.env.sync();
  const draft = '  장면에만 쓴 초안\n두 번째 줄';
  f.env.novel.input.value = draft;
  f.env.novel.dirty = true;
  f.env.sceneModes.enter('compose');
  f.activate(creator);
  await f.env.sync();

  let signal, resume, injected = false;
  const started = new Promise(resolve => { signal = resolve; });
  const waiting = new Promise(resolve => { resume = resolve; });
  const {api} = f.env.link;
  const sendMessage = api.tabs.sendMessage;
  api.scripting.executeScript = async () => {
   injected = true;
   if (outcome === 'switch during injection') {
    signal();
    await waiting;
   }
  };
  api.tabs.sendMessage = async (id, message) => {
   if (id === second.id) {
    if (!injected) throw new Error('Could not establish connection. Receiving end does not exist.');
    signal();
    await waiting;
    if (outcome === 'late failure') return {ok: false, code: 'failed', message: '이전 방 연결 실패'};
   }
   return sendMessage(id, message);
  };

  f.activate(second);
  const connection = f.controls.get('#connect').click();
  await started;
  f.activate(original);
  resume();
  await connection;

  assert.equal(f.env.binding?.context.key, 'first');
  assert.equal(f.env.novel.text, draft);
  assert.equal(f.env.novel.dirty, true);
  assert.equal(f.env.sceneModes.mode, 'compose');
  assert.equal(f.controls.get('#send').disabled, true);
  assert.doesNotMatch(f.controls.get('#connection').textContent, /이전 방 연결 실패/);
  await f.env.sync();
  assert.equal(f.env.novel.text, draft);
  assert.equal(f.env.connectionPaused, false);
  assert.equal(f.context.draft, '제타 입력');
 });
}

test('connecting a different active room keeps the original draft and its native-input conflict on return', async () => {
 const f = makePanel();
 await f.env.sync();
 f.env.novel.input.value = '이전 방에만 쓴 대사';
 f.env.novel.dirty = true;

 f.activate(second);
 await f.env.sync();
 assert.equal(f.env.binding.context.key, 'second');
 assert.equal(f.env.novel.text, '다른 방 입력');

 f.context.draft = '원래 제타 입력창에서 수정';
 f.activate(original);
 await f.env.sync();
 assert.equal(f.env.binding.context.key, 'first');
 assert.equal(f.env.novel.text, '이전 방에만 쓴 대사');
 assert.equal(f.env.novel.base, '제타 입력');
 assert.equal(f.env.novel.latest, '원래 제타 입력창에서 수정');
 assert.equal(f.env.novel.dirty, true);
});

test('changing rooms while editing a choice remembers the original direct draft',async()=>{
 const f=makePanel(),novel=f.env.novel;
 await f.env.sync();
 Object.assign(novel,{
  choicePage:'last',
  choiceEditor:{previous:{text:'내가 쓴 초안',base:novel.base}},
  line:{focus(){}},
  replyOptions:{replaceChildren(){}},
  replyChoices:{},replyEditor:{},choicesBack:{},delivery:{},choicesStatus:{}
 });
 novel.input.value='고친 선택지';
 novel.dirty=true;

 f.activate(second);
 await f.env.sync();
 assert.equal(novel.text,'다른 방 입력');
 f.activate(original);
 await f.env.sync();
 assert.equal(novel.text,'내가 쓴 초안');
 assert.equal(novel.dirty,true);
});

test('initial connection uses the latest reply avatar instead of the last participant first seen', async () => {
 const f = makePanel();
 f.context.preferredAvatar = firstAvatar.url;
 await f.env.sync();
 assert.equal(f.controls.get('#appearance-target').textContent, firstAvatar.name);
 assert.equal(f.env.appearance.key, appearanceKey(firstAvatar));

 f.selectAvatar(lastAvatar);
 await f.env.sync();
 assert.equal(f.controls.get('#appearance-target').textContent, lastAvatar.name);
});

for (const avatarAlreadyListed of [false, true]) {
 test(`a delayed reply replaces the provisional avatar with ${avatarAlreadyListed ? 'unchanged' : 'new'} options`, async () => {
  const f = makePanel();
  if (!avatarAlreadyListed) f.context.avatars = [lastAvatar];
  await f.env.sync();
  assert.equal(f.controls.get('#appearance-target').textContent, lastAvatar.name);
  assert.equal(f.env.appearance.key, appearanceKey(lastAvatar));

  if (!avatarAlreadyListed) f.context.avatars = [firstAvatar, lastAvatar];
  f.context.preferredAvatar = firstAvatar.url;
  await f.env.sync();
  assert.equal(f.controls.get('#appearance-target').textContent, firstAvatar.name);
  assert.equal(f.env.appearance.key, appearanceKey(firstAvatar));

  f.context.preferredAvatar = lastAvatar.url;
  await f.env.sync();
  assert.equal(f.env.appearance.key, appearanceKey(firstAvatar));
 });
}

test('a delayed reply preserves a manual choice made while the avatar was provisional', async () => {
 const f = makePanel();
 const manualAvatar = {url: 'https://image.zeta-ai.io/manual', name: '별'};
 f.context.avatars = [firstAvatar, manualAvatar, lastAvatar];
 await f.env.sync();
 f.selectAvatar(manualAvatar);

 f.context.preferredAvatar = firstAvatar.url;
 f.context.avatars = [manualAvatar, firstAvatar, lastAvatar];
 await f.env.sync();
 assert.equal(f.controls.get('#appearance-target').textContent, manualAvatar.name);
 assert.equal(f.env.appearance.key, appearanceKey(manualAvatar));
});

test('a creator tab round trip preserves the scene draft, settings, character and selected file', async () => {
 const f = makePanel();
 await f.env.sync();
 f.selectAvatar(firstAvatar);
 f.env.sceneModes.enter('settings');
 f.env.novel.input.value = '장면에만 쓴 초안';
 f.env.novel.dirty = true;
 f.controls.get('#expression-base').value = '선택한 파일';
 const assertPreserved = () => {
  assert.equal(f.env.novel.input.value, '장면에만 쓴 초안');
  assert.equal(f.env.sceneModes.mode, 'settings');
  assert.equal(f.select.value, firstAvatar.url);
  assert.equal(f.controls.get('#appearance-target').textContent, firstAvatar.name);
  assert.equal(f.controls.get('#expression-base').value, '선택한 파일');
  assert.equal(f.env.appearance.key, appearanceKey(firstAvatar));
 };

 f.activate(creator);
 await f.env.sync();
 assertPreserved();
 assert.equal(f.controls.get('#send').disabled, true);
 assert.equal(f.controls.get('#apply-expressions').disabled, true);
 await assert.rejects(f.env.link.bound(f.env.binding, {type: 'send'}), /제타 대화방/);
 assert.deepEqual(f.requests.filter(([id]) => id === creator.id), [
  [creator.id, 'room-location'], [creator.id, 'room-location']
 ]);

 f.activate(original);
 await f.env.sync();
 assertPreserved();
 assert.equal(f.controls.get('#apply-expressions').disabled, false);
 assert.equal(f.context.draft, '제타 입력');
});

test('the paused scene connects to a different room, and leaving that room in its own tab clears the binding', async () => {
 const f = makePanel();
 await f.env.sync();
 f.selectAvatar(firstAvatar);
 f.env.novel.input.value = '이전 방 초안';
 f.env.novel.dirty = true;

 f.activate(creator);
 await f.env.sync();
 f.activate(second);
 await f.env.sync();
 assert.equal(f.env.binding.context.key, 'second');
 assert.equal(f.env.novel.input.value, '다른 방 입력');
 assert.equal(f.env.appearance.key, appearanceKey(lastAvatar));

 f.activate({id: second.id, url: origin + '/ko/creator-center'});
 await f.env.sync();
 assert.equal(f.env.binding, null);
 assert.equal(f.env.appearance.key, null);
 assert.equal(f.env.novel.input.value, '');
});

test('a name-only avatar change updates the selected name, clears old picks and saves under the new key', async () => {
 const f = makePanel();
 await f.env.sync();
 f.selectAvatar(firstAvatar);
 const jpeg = new Blob(['test'], {type: 'image/jpeg'});
 f.saved.set(appearanceKey(firstAvatar), {kind:'sample'});
 f.controls.get('#expression-base').value = '이전 대상 파일';
 const renamed = {...firstAvatar, name: '새 이름'};
 f.context.avatars = [renamed, lastAvatar]; // URL list and order stay the same.

 await f.env.sync();
 assert.equal(f.select.selectedOptions[0].textContent, renamed.name);
 assert.equal(f.controls.get('#appearance-target').textContent, renamed.name);
 assert.equal(f.controls.get('#expression-base').value, '');
 await f.env.appearance.apply({kind:'files', base:jpeg});
 assert.equal(f.saved.get(appearanceKey(renamed)).base, jpeg);
 assert.deepEqual(f.saved.get(appearanceKey(firstAvatar)), {kind:'sample'});
});
