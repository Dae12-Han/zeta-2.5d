import test from 'node:test';
import assert from 'node:assert/strict';
import {ReadingPortrait,readingCharacter} from './reading-portrait.mjs';

const raven={name:'레이븐',url:'https://image.zeta-ai.io/profile-image/raven?w=768'};
const kailus={name:'카일루스',url:'https://image.zeta-ai.io/profile-image/kailus?w=768'};
const speaker=character=>({kind:'speech',actor:character.name,speaker:character.name,avatar:character.url});

test('standalone narration has no portrait, but attributed narration and dialogue use their own character',()=>{
 const avatars=[raven,kailus];
 assert.equal(readingCharacter({kind:'narration',actor:'',speaker:'',avatar:''},avatars),null);
 assert.deepEqual(readingCharacter({...speaker(kailus),kind:'narration',speaker:''},avatars),kailus);
 assert.deepEqual(readingCharacter(speaker(raven),avatars),raven);
 assert.deepEqual(readingCharacter({kind:'user',speaker:'나',avatar:'https://image.zeta-ai.io/profile-image/player?w=768'},avatars),{
  name:'나',url:'https://image.zeta-ai.io/profile-image/player?w=768'
 });
 assert.equal(readingCharacter({speaker:kailus.name},[kailus,{...raven,name:kailus.name}]),null);
});

test('a late portrait from another character or room must not replace the current reading portrait',async()=>{
 const frames=[],pending=[];
 const portrait=new ReadingPortrait({
  load:character=>new Promise(resolve=>pending.push(()=>resolve(character.name))),
  show:(...frame)=>frames.push(frame)
 });
 const first=portrait.select({room:'one',character:raven});
 const second=portrait.select({room:'one',character:kailus});
 assert.deepEqual(frames.at(-1),['background',kailus]);
 pending[1]();await second;
 pending[0]();await first;
 assert.deepEqual(frames.at(-1),['background',kailus,kailus.name]);

 const oldRoom=portrait.select({room:'one',character:raven});
 await portrait.select({room:'two',mode:'narration'});
 pending[2]();await oldRoom;
 assert.deepEqual(frames.at(-1),['narration',null]);
});

test('successive pages for the same character share a load, and action mode clears the reading portrait',async()=>{
 const frames=[];let loads=0,finish;
 const portrait=new ReadingPortrait({
  load:()=>{loads++;return new Promise(resolve=>{finish=resolve;});},
  show:(...frame)=>frames.push(frame)
 });
 const loading=portrait.select({room:'one',character:kailus,pageId:'one'});
 await portrait.select({room:'one',character:{...kailus},pageId:'two'});
 assert.equal(loads,1);
 await portrait.select({mode:'target'});
 finish('portrait');await loading;
 assert.deepEqual(frames.at(-1),['target',null]);
});

test('a failed portrait retries on the next page for the same character, once per page',async()=>{
 const frames=[];let attempts=0;
 const portrait=new ReadingPortrait({
  load:async()=>{
   attempts++;
   if(attempts===1)throw new Error('temporary image error');
   return 'decoded portrait';
  },
  show:(...frame)=>frames.push(frame)
 });
 const scene={room:'one',character:kailus};
 const firstPage={...scene,pageId:'first'};
 await portrait.select(firstPage);
 await portrait.select(firstPage);
 assert.equal(attempts,1);
 assert.deepEqual(frames.at(-1),['background',kailus]);

 await portrait.select({...scene,pageId:'second'});
 assert.equal(attempts,2);
 assert.deepEqual(frames.at(-1),['background',kailus,'decoded portrait']);
 await portrait.select({...scene,pageId:'third'});
 assert.equal(attempts,2);
});

test('a pending load is shared until it fails, then the newly visible page can retry',async()=>{
 let rejectFirst,attempts=0;
 const frames=[];
 const portrait=new ReadingPortrait({
  load:()=>{
   attempts++;
   if(attempts===1)return new Promise((_,reject)=>{rejectFirst=reject;});
   return Promise.resolve('decoded portrait');
  },
  show:(...frame)=>frames.push(frame)
 });
 const scene={room:'one',character:kailus};
 const first=portrait.select({...scene,pageId:'first'});
 const second={...scene,pageId:'second'};
 await portrait.select(second);
 assert.equal(attempts,1);

 rejectFirst(new Error('delayed image error'));await first;
 await portrait.select(second);
 assert.equal(attempts,2);
 assert.deepEqual(frames.at(-1),['background',kailus,'decoded portrait']);
});
