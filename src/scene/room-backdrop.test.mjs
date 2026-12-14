import test from 'node:test';
import assert from 'node:assert/strict';
import {RoomBackdrop} from './room-backdrop.mjs';

test('the intro backdrop survives scrolling, a different room and a reopened panel',async()=>{
 const painted=[],loaded=[],cache=new Map();
 const storage=()=>({getItem:key=>cache.get(key),setItem:(key,value)=>cache.set(key,value)});
 const make=()=>new RoomBackdrop({
  show:image=>painted.push(image),
  load:async url=>{loaded.push(url);return 'image '+url;},
  storage
 });
 const first=make();
 await first.select('ballroom','ballroom.webp');
 await first.select('ballroom');
 assert.deepEqual(loaded,['ballroom.webp']);
 assert.equal(painted.at(-1),'image ballroom.webp');
 await first.select('library');
 assert.equal(painted.at(-1),null);
 await make().select('ballroom');
 assert.equal(painted.at(-1),'image ballroom.webp');
 assert.deepEqual(loaded,['ballroom.webp','ballroom.webp']);
});

test('a late backdrop cannot replace the current room and a failed load leaves the fallback',async()=>{
 const painted=[],loaded=[];
 let resolve;
 const backdrop=new RoomBackdrop({
  show:image=>painted.push(image),storage:()=>{throw new Error('storage unavailable');},
  load:async url=>{
   loaded.push(url);
   if(url==='first')return new Promise(done=>{resolve=done;});
   throw new Error('image unavailable');
  }
 });
 const pending=backdrop.select('old','first');
 await backdrop.select('new','second');
 resolve('old room image');
 await pending;
 assert.ok(painted.every(image=>image===null));
 await backdrop.select('new','second');
 assert.deepEqual(loaded,['first','second']);
});

test('a transient backdrop failure retries the same URL after a cooldown',async()=>{
 let now=0,loads=0;
 const painted=[];
 const backdrop=new RoomBackdrop({
  now:()=>now,
  show:image=>painted.push(image),
  storage:()=>({getItem:()=>null,setItem(){}}),
  load:async()=>{
   if(++loads===1)throw new Error('temporary timeout');
   return 'loaded ballroom';
  }
 });

 await backdrop.select('ballroom','ballroom.webp');
 assert.equal(painted.at(-1),null);
 now=100;
 await backdrop.select('ballroom','ballroom.webp');
 assert.equal(loads,1);

 now=30_000;
 await backdrop.select('ballroom');
 assert.equal(painted.at(-1),'loaded ballroom');
 await backdrop.select('ballroom','ballroom.webp');
 assert.equal(loads,2);
});
