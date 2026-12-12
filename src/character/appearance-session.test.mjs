import test from 'node:test';
import assert from 'node:assert/strict';
import {AppearanceSession,appearanceKey,validateAppearance} from './appearance-session.mjs';
const png=()=>new Blob(['local-image'],{type:'image/png'});
const files=()=>({kind:'files',base:png(),joy:null});
function deferred(){let resolve;return {promise:new Promise(r=>resolve=r),resolve:v=>resolve(v)};}
function fixture(overrides={}){
 const saved=new Map(),shown=[],messages=[];
 const store={get:async key=>saved.get(key),put:async(key,value)=>saved.set(key,value),delete:async key=>saved.delete(key),...overrides.store};
 const present=overrides.present||(async(value,current)=>{if(current())shown.push(value);return true;});
 const session=new AppearanceSession({store,present,report:message=>messages.push(message)});
 return {saved,shown,messages,store,session};
}
test('appearance key identifies a character across rooms without including chat data',()=>{
 assert.equal(appearanceKey({url:'image-a',name:'하루',room:'one'}),appearanceKey({url:'image-a',name:'하루',room:'two'}));
 assert.notEqual(appearanceKey({url:'image-a',name:'하루'}),appearanceKey({url:'image-b',name:'하루'}));
 assert.equal(appearanceKey(null),null);
});
test('one image works; optional second expression and sample pass validation',()=>{
 assert.doesNotThrow(()=>validateAppearance(files()));
 assert.doesNotThrow(()=>validateAppearance({...files(),joy:png()}));
 assert.doesNotThrow(()=>validateAppearance({kind:'sample'}));
 for(const value of [{kind:'files'}, {...files(),base:{type:'image/png',size:0}}, {...files(),joy:{type:'image/png',size:10*1024*1024+1}}, {...files(),base:{type:'image/svg+xml',size:40}}])assert.throws(()=>validateAppearance(value));
});
test('a saved upload survives a new session and is isolated by character',async()=>{
 const f=fixture(),value=files();await f.session.bind('character-a');await f.session.apply(value);
 assert.equal(f.saved.get('character-a'),value);
 const reopened=new AppearanceSession({store:f.store,present:async v=>{f.shown.push(v);return true;},report:()=>{}});
 await reopened.bind('character-a');assert.equal(f.shown.at(-1),value);
 await reopened.bind('character-b');assert.equal(f.shown.at(-1),null);
});
test('sample choice persists and reset removes only this character',async()=>{
 const f=fixture();f.saved.set('other',files());await f.session.bind('a');await f.session.apply({kind:'sample'});
 assert.deepEqual(f.saved.get('a'),{kind:'sample'});
 await f.session.reset();assert.equal(f.saved.has('a'),false);assert.equal(f.saved.has('other'),true);assert.equal(f.shown.at(-1),null);
});
test('late restore cannot replace a newer character or a manual choice',async()=>{
 for(const switchCharacter of [false,true]){
  const delayed=deferred(),f=fixture({store:{get:key=>key==='a'?delayed.promise:Promise.resolve(null)}});
  const old=f.session.bind('a');
  if(switchCharacter)await f.session.bind('b');else await f.session.apply({kind:'sample'});
  const count=f.shown.length;delayed.resolve(files());await old;assert.equal(f.shown.length,count);
 }
});
test('an in-flight presentation loses validity after switching character and is never saved',async()=>{
 const delayed=deferred();let valid;
 const f=fixture({present:async(value,current)=>{if(value){valid=current;await delayed.promise;}return current();}});
 await f.session.bind('a');const applying=f.session.apply(files());
 await f.session.bind('b');assert.equal(valid(),false);delayed.resolve();assert.equal(await applying,false);assert.equal(f.saved.size,0);
});
test('failed image detection is not persisted; invalid input does not render',async()=>{
 const f=fixture({present:async()=>false});await f.session.bind('a');assert.equal(await f.session.apply(files()),false);assert.equal(f.saved.size,0);
 const g=fixture();await g.session.bind('a');const count=g.shown.length;assert.equal(await g.session.apply({kind:'files'}),false);assert.equal(g.shown.length,count);
});
test('storage failure keeps the live appearance and explains it will not persist',async()=>{
 const f=fixture({store:{get:async()=>{throw Error();},put:async()=>{throw Error();}}});
 await f.session.bind('a');assert.equal(f.shown.at(-1),null);assert.match(f.messages.at(-1),/읽지 못해/);
 assert.equal(await f.session.apply(files()),true);assert.match(f.messages.at(-1),/저장하지 못했어요/);
});
test('delete failure preserves the current appearance and stored choice',async()=>{
 const f=fixture({store:{delete:async()=>{throw Error();}}});await f.session.bind('a');await f.session.apply({kind:'sample'});
 const count=f.shown.length;assert.equal(await f.session.reset(),false);assert.equal(f.shown.length,count);assert.equal(f.saved.has('a'),true);
});
test('disconnection cancels pending restoration and unbound uploads do not persist',async()=>{
 const delayed=deferred(),f=fixture({store:{get:()=>delayed.promise}});
 const old=f.session.bind('a');f.session.invalidate();delayed.resolve(files());await old;assert.equal(f.shown.length,0);
 await f.session.apply(files());assert.equal(f.saved.size,0);assert.match(f.messages.at(-1),/캐릭터가 연결/);
});
