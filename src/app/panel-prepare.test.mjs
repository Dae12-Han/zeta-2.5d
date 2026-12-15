import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {targetedAction} from '../zeta/link.mjs';
import {appearanceKey} from '../character/appearance-session.mjs';
import {mergeAction} from '../zeta/draft-policy.mjs';
import {NovelView} from '../scene/novel.mjs';

// Execute the actual panel adapter and selection handler with a deferred transport.
// The native draft deliberately changes before the reply arrives, like stage().
const source=readFileSync(new URL('./panel.mjs',import.meta.url),'utf8');
function section(start,end) {
  const begin=source.indexOf(start),finish=source.indexOf(end,begin);
  assert.ok(begin>=0&&finish>begin);
  return source.slice(begin,finish);
}
function harness(active=true,initialDraft='내 대사') {
  let resolve,reject,nativeDraft=initialDraft;
  const calls=[],accepted=[],prepared=[],messages=[],policyCalls=[];
  const nodes={
    '#character':{selectedOptions:[{value:'image-a',textContent:'하루'}]},
    '#send':{},'#appearance-target':{},'#expression-base':{value:'file'},'#expression-joy':{value:'file'}
  };
  const conflict={hidden:true};
  const novel=Object.assign(Object.create(NovelView.prototype),{
    profileButtons:[],profileCreate:{},input:{value:nativeDraft},base:nativeDraft,latest:nativeDraft,dirty:false,
    root:{querySelector:()=>conflict},chip:{hidden:true},replySpeaker:{},timeline:{update(){}},render(){},
    accept(text){accepted.push(text);NovelView.prototype.accept.call(this,text);},
    prepared(text){prepared.push(text);NovelView.prototype.prepared.call(this,text);}
  });
  Object.defineProperty(novel,'active',{value:active});
  const context=()=>({key:'room',draft:nativeDraft,maxLength:5000,editable:true});
  const env={
    epoch:0,characterRevision:0,connectionPaused:false,awaitingPreferredAvatar:false,preparing:false,submitting:false,pendingId:null,
    binding:{tabId:1,url:'room',context:context()},
    eyeContact:{reset(){}},sceneModes:{reset(){}},expression:{clear(){}},
    appearance:{bind:async()=>true},appearanceKey,targetedAction,
    mergeAction(...args) {policyCalls.push(args);return mergeAction(...args);},
    gestures:{draft:{value:initialDraft}},
    novel,
    crypto:{randomUUID:()=> 'request-id'},say:message=>messages.push(message),update(){},
    $:selector=>nodes[selector],
    link:{bound(binding,request) {
      calls.push(request);
      nativeDraft=request.text??request.action+'\n'+nativeDraft;
      return new Promise((yes,no)=>{resolve=yes;reject=no;});
    }}
  };
  nodes['#character'].addEventListener=(type,handler)=>{env.characterChange=handler;};
  vm.createContext(env);
  vm.runInContext(section('function restoreAppearance(','\nasync function sync('),env);
  vm.runInContext(section('async function prepare(','\n$(\'#send\').addEventListener'),env);
  vm.runInContext(section("$('#character').addEventListener('change',", "$('#narration-enabled').addEventListener"),env);
  return {
    env,novel,conflict,calls,accepted,prepared,messages,policyCalls,nativeDraft:()=>nativeDraft,target:()=>nodes['#appearance-target'].textContent,
    start:()=>env.prepare({mode:'cheek',action:'*볼을 살짝 당긴다.*'}),
    edit(text){novel.input.value=text;novel.markDraftEdited();},
    select(name) {nodes['#character'].selectedOptions=[{value:'image-'+name,textContent:name}];env.characterChange();},
    finish:()=>resolve(context()),poll:overrides=>novel.sync({...context(),...overrides}),
    fail:(error=new Error('이전 캐릭터 요청 오류'))=>reject(error)
  };
}
test('unchanged selection still prepares in both panel modes without automatically sending',async()=>{
  for(const active of [true,false]) {
    const f=harness(active),pending=f.start();f.finish();assert.equal(await pending,true);
    assert.equal(f.calls.length,1);assert.equal(f.calls[0].type,active?'stage':'prepare');
    assert.equal(f.policyCalls.length,active?1:0);
    assert.equal(f.nativeDraft(),'*하루의 볼을 살짝 당긴다.*\n내 대사');
    assert.equal(f.env.pendingId,'request-id');assert.equal(f.prepared.length,active?1:0);
  }
});
test('late preparation leaves new edits in the scene and exposes the native draft conflict',async()=>{
  const f=harness(),pending=f.start(),edited='내 대사\n응답을 기다리면서 추가한 문장';
  f.edit(edited);
  f.finish();assert.equal(await pending,true);
  f.poll();
  assert.equal(f.novel.text,edited);
  assert.equal(f.novel.latest,'*하루의 볼을 살짝 당긴다.*\n내 대사');
  assert.equal(f.conflict.hidden,false);
  assert.deepEqual(f.prepared,[]);
  assert.deepEqual(f.calls.map(request=>request.type),['stage']);
  assert.match(f.messages.at(-1),/수정한 답장/);
});
test('reverting an unsaved draft while preparing survives polling and restoration',async()=>{
  const f=harness(),original=f.novel.base;
  f.edit('미리 수정한 초안');
  const pending=f.start();
  f.edit(original);
  f.finish();assert.equal(await pending,true);
  assert.equal(f.novel.dirty,true);
  const saved={text:f.novel.text,base:f.novel.base};
  f.novel.accept(f.nativeDraft());
  f.novel.restoreDraft(saved);
  f.poll();
  assert.equal(f.novel.text,original);
  assert.equal(f.conflict.hidden,false);
  assert.deepEqual(f.calls.map(request=>request.type),['stage']);
});
test('clearing the draft during a preparation timeout stays empty when the native write is discovered',async()=>{
  const f=harness(true,'');
  f.edit('지우려던 초안');
  const pending=f.start();
  f.edit('');
  f.fail(Object.assign(new Error('준비 응답 시간 초과'),{code:'no_connection'}));
  assert.equal(await pending,false);

  f.poll({draft:'',draftKnown:false,editable:false});
  assert.equal(f.novel.text,'');
  f.edit('잠시 입력한 문장');f.edit('');
  f.poll();f.poll();

  assert.equal(f.novel.text,'');
  assert.equal(f.novel.latest,'*하루의 볼을 살짝 당긴다.*\n지우려던 초안');
  assert.equal(f.conflict.hidden,false);
  assert.equal(f.env.pendingId,null);
  assert.deepEqual(f.prepared,[]);
  assert.deepEqual(f.calls.map(request=>request.type),['stage']);
});
test('a timeout leaves no draft conflict if the next known native draft matches the scene',async()=>{
  const f=harness(true,'');
  f.edit('지우려던 초안');
  const pending=f.start();
  f.edit('');
  f.fail(Object.assign(new Error('준비 응답 시간 초과'),{code:'no_connection'}));
  assert.equal(await pending,false);

  f.poll({draft:''});
  assert.equal(f.conflict.hidden,true);
  f.poll({draft:'제타에서 새로 쓴 대사'});
  assert.equal(f.novel.text,'제타에서 새로 쓴 대사');
});
test('the first edit after a timeout stays authoritative until the native draft is known',async()=>{
  const f=harness(true,''),pending=f.start();
  f.fail(Object.assign(new Error('준비 응답 시간 초과'),{code:'no_connection'}));
  assert.equal(await pending,false);

  f.edit('잠시 입력한 문장');
  f.edit('');
  f.poll();

  assert.equal(f.novel.text,'');
  assert.equal(f.conflict.hidden,false);
  assert.deepEqual(f.calls.map(request=>request.type),['stage']);
});
test('the next native draft is adopted if the scene stays unedited through a timeout',async()=>{
  const f=harness(),pending=f.start();
  f.fail(Object.assign(new Error('준비 응답 시간 초과'),{code:'no_connection'}));
  assert.equal(await pending,false);

  f.poll();

  assert.equal(f.novel.text,f.nativeDraft());
  assert.equal(f.conflict.hidden,true);
});
test('character changes reject late preparation, including an A to B to A selection round trip',async()=>{
  for(const changes of [['봄'],['봄','하루']]) {
    const f=harness(),pending=f.start();for(const name of changes)f.select(name);
    assert.equal(f.target(),changes.at(-1));
    f.finish();assert.equal(await pending,false);
    assert.deepEqual(f.accepted,[]);assert.deepEqual(f.prepared,[]);assert.equal(f.env.pendingId,null);
    assert.equal(f.calls.length,1);assert.equal(f.nativeDraft(),'*하루의 볼을 살짝 당긴다.*\n내 대사');
    assert.match(f.messages.at(-1),/캐릭터.*바뀌/);
  }
});
test('automatic appearance rebinding also invalidates the old selection request',async()=>{
  const f=harness(),pending=f.start();f.env.restoreAppearance();f.finish();
  assert.equal(await pending,false);assert.deepEqual(f.prepared,[]);assert.equal(f.env.pendingId,null);
});
test('late failure after selection change asks to inspect the native draft instead of reporting an old-character error',async()=>{
  const f=harness(),pending=f.start();f.select('봄');f.fail();assert.equal(await pending,false);
  assert.match(f.messages.at(-1),/캐릭터.*바뀌/);assert.doesNotMatch(f.messages.at(-1),/이전 캐릭터 요청 오류/);
  assert.equal(f.nativeDraft(),'*하루의 볼을 살짝 당긴다.*\n내 대사');
});
test('late success or failure in a different room cannot clear that room pending request',async()=>{
  for(const fail of [false,true]) {
    const f=harness(),pending=f.start();f.env.epoch++;f.env.pendingId='new-room-request';
    if(fail)f.fail();else f.finish();
    assert.equal(await pending,false);assert.equal(f.env.pendingId,'new-room-request');assert.deepEqual(f.messages,[]);
  }
});

test('a pending room sync cannot retarget a profile creation request',async()=>{
 const notices=[],requests=[];
 const binding={tabId:1,url:'room-a',context:{key:'a',profileRequired:true}};
 let finishSync;
 const syncing=new Promise(resolve=>{finishSync=resolve;});
 const env=vm.createContext({
  binding,epoch:0,syncing,connectionPaused:false,preparing:false,submitting:false,isOverlay:false,
  identity:room=>room?.url,update(){},novel:{setProfileNotice:message=>notices.push(message)},
  link:{async bound(room,request){requests.push({room,request});},async checkActive(){}}
 });
 vm.runInContext(section('async function openingProfileRequest','async function selectOpeningProfile'),env);
 const create=env.openOpeningProfileEditor(null);
 env.binding={tabId:2,url:'room-b',context:{key:'b',profileRequired:true}};
 env.epoch++;
 finishSync();
 await create;
 assert.deepEqual(requests,[]);
 assert.deepEqual(notices,[]);
 assert.equal(env.submitting,false);
 env.syncing=null;
 await env.openOpeningProfileEditor(null);
 assert.equal(requests.length,1);
 assert.equal(requests[0].room,env.binding);
 assert.equal(requests[0].request.token,null);
});
