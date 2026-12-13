import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {IMAGE_LIMITS,inspectImage} from './image-safety.mjs';
import {downloadImage,loadSafeImage} from './image-loader.mjs';

function png(width=10,height=20,extra=[]){
 const chunk=(name,data)=>{const out=Buffer.alloc(data.length+12);out.writeUInt32BE(data.length);out.write(name,4);data.copy(out,8);return out;};
 const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),...extra.map(name=>chunk(name,Buffer.alloc(8))),chunk('IDAT',Buffer.from([0])),chunk('IEND',Buffer.alloc(0))]);
}
function jpeg(width=10,height=20,progressive=false){
 const segment=(marker,data)=>{const header=Buffer.from([255,marker,0,0]);header.writeUInt16BE(data.length+2,2);return Buffer.concat([header,data]);};
 const frame=Buffer.from([8,0,0,0,0,1,1,17,0]);frame.writeUInt16BE(height,1);frame.writeUInt16BE(width,3);
 return Buffer.concat([Buffer.from([255,216]),segment(225,Buffer.from('metadata')),segment(progressive?194:192,frame),segment(218,Buffer.from([1,1,0,0,63,0])),Buffer.from([0,255,217])]);
}
function webp(width=10,height=20,{lossless=false,extended=false,animation=false,mismatch=false}={}){
 const chunk=(name,data)=>{const out=Buffer.alloc(8+data.length+(data.length%2));out.write(name);out.writeUInt32LE(data.length,4);data.copy(out,8);return out;};
 const data=Buffer.alloc(lossless?5:10);
 if(lossless){data[0]=47;data.writeUInt32LE(((width-1)|((height-1)<<14))>>>0,1);}
 else{data.set([157,1,42],3);data.writeUInt16LE(width,6);data.writeUInt16LE(height,8);}
 const chunks=[];
 if(extended){const canvas=Buffer.alloc(10);canvas[0]=animation?2:0;canvas.writeUIntLE(width-1+(mismatch?1:0),4,3);canvas.writeUIntLE(height-1,7,3);chunks.push(chunk('VP8X',canvas));}
 chunks.push(chunk(lossless?'VP8L':'VP8 ',data));const body=Buffer.concat([Buffer.from('WEBP'),...chunks]),riff=Buffer.alloc(8);riff.write('RIFF');riff.writeUInt32LE(body.length,4);return Buffer.concat([riff,body]);
}
test('bounded headers read PNG, baseline/progressive JPEG and all static WebP variants',()=>{
 for(const [bytes,mime] of [[png(),'image/png'],[jpeg(),'image/jpeg'],[jpeg(10,20,true),'image/jpeg'],[webp(),'image/webp'],[webp(10,20,{lossless:true}),'image/webp'],[webp(10,20,{extended:true}),'image/webp']])
  assert.deepEqual(inspectImage(bytes),{width:10,height:20,mime});
});
test('real bundled sprites and the guide JPEG remain supported',async()=>{
 for(const file of ['../../assets/characters/base.webp','../../assets/characters/joy.webp','../../assets/backgrounds/evening-room.png','../../docs/images/user-guide/scene.jpg']){
  const result=inspectImage(await readFile(new URL(file,import.meta.url)));assert.ok(result.width>0&&result.height>0);
 }
});
test('pixel and single-axis limits reject small compressed containers before decoding',()=>{
 assert.equal(inspectImage(png(4000,4000)).width,4000);
 for(const bytes of [png(8192,8192),jpeg(8192,8192),webp(8192,8192),png(16_385,1),png(0,20)])assert.throws(()=>inspectImage(bytes));
});
test('truncated, spoofed, conflicting and animated headers fail closed',()=>{
 const wrongLength=webp();wrongLength.writeUInt32LE(0,4);
 const duplicate=Buffer.concat([png().subarray(0,33),png().subarray(8)]);
 for(const bytes of [Buffer.from('<svg width="10" height="20"/>'),png().subarray(0,32),jpeg().subarray(0,20),wrongLength,duplicate,webp(10,20,{extended:true,mismatch:true}),png(10,20,['acTL']),webp(10,20,{extended:true,animation:true})])assert.throws(()=>inspectImage(bytes));
});
test('compressed byte limit is checked before parsing a container',()=>{
 assert.throws(()=>inspectImage(new Uint8Array(IMAGE_LIMITS.bytes+1)),/10MiB/);
});

const base='chrome-extension://test-extension/src/scene/panel.html';
function response(chunks,{length=null,onCancel=()=>{},keepOpen=false}={}){
 return {ok:true,headers:new Headers(length===null?{}:{'content-length':length}),body:new ReadableStream({start(controller){for(const chunk of chunks)controller.enqueue(chunk);},pull(controller){if(!keepOpen)controller.close();},cancel:onCancel})};
}
test('downloads omit credentials, reject redirects and allow only bundled or Zeta image URLs',async()=>{
 let calls=0;
 const fetchImpl=async(url,options)=>{calls++;assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');return response([png()]);};
 assert.deepEqual(await downloadImage('../../assets/image.png',{base,fetchImpl}),new Uint8Array(png()));
 await downloadImage('https://image.zeta-ai.io/profile-image/a.png',{base,fetchImpl});
 for(const url of ['https://evil.example/a.png','data:image/png;base64,AAA','chrome-extension://other-extension/a.png','https://user:pass@image.zeta-ai.io/a.png'])await assert.rejects(downloadImage(url,{base,fetchImpl}),/주소/);
 assert.equal(calls,2);
});
test('oversized Content-Length is rejected without reading a response chunk',async()=>{
 let reads=0,signal;
 const fetchImpl=async(_,options)=>{signal=options.signal;return {ok:true,headers:new Headers({'content-length':String(IMAGE_LIMITS.bytes+1)}),body:{getReader(){reads++;throw Error('Must not read');}}};};
 await assert.rejects(downloadImage('https://image.zeta-ai.io/a',{base,fetchImpl}),/10MiB/);assert.equal(reads,0);assert.equal(signal.aborted,true);
});
test('actual stream bytes are bounded even with missing or false Content-Length',async()=>{
 for(const length of [null,'1']){
  let cancelled=false;
  const fetchImpl=async()=>response([new Uint8Array(6*1024*1024),new Uint8Array(5*1024*1024)],{length,keepOpen:true,onCancel:()=>{cancelled=true;}});
  await assert.rejects(downloadImage('https://image.zeta-ai.io/a',{base,fetchImpl}),/10MiB/);assert.equal(cancelled,true);
 }
});
test('the byte limit permits an exact-size response',async()=>{
 const bytes=await downloadImage('https://image.zeta-ai.io/a',{base,fetchImpl:async()=>response([new Uint8Array(IMAGE_LIMITS.bytes)])});
 assert.equal(bytes.byteLength,IMAGE_LIMITS.bytes);
});
test('stream accumulation preserves content across small chunks and buffer growth',async()=>{
 const source=Uint8Array.from({length:150_000},(_,i)=>i%251),chunks=[];
 for(let p=0;p<source.length;p+=317)chunks.push(source.subarray(p,p+317));
 const bytes=await downloadImage('https://image.zeta-ai.io/a',{base,fetchImpl:async()=>response(chunks)});
 assert.deepEqual(bytes,source);
});
test('deadline covers a stalled fetch even if the transport ignores abort',async()=>{
 let signal;const fetchImpl=(_,options)=>{signal=options.signal;return new Promise(()=>{});};
 await assert.rejects(downloadImage('https://image.zeta-ai.io/a',{base,fetchImpl,timeoutMs:20}),/초과/);assert.equal(signal.aborted,true);
});
test('deadline also covers a stalled response body and cancels its reader',async()=>{
 let cancelled=false;
 const fetchImpl=async()=>({ok:true,headers:new Headers(),body:{getReader:()=>({read:()=>new Promise(()=>{}),cancel:async()=>{cancelled=true;}})}});
 await assert.rejects(downloadImage('https://image.zeta-ai.io/a',{base,fetchImpl,timeoutMs:20}),/초과/);assert.equal(cancelled,true);
});
test('failed HTTP and missing stream responses are rejected',async()=>{
 for(const res of [{ok:false},{ok:true,headers:new Headers(),body:null}])await assert.rejects(downloadImage('https://image.zeta-ai.io/a',{base,fetchImpl:async()=>res}));
});
function decoder({width=10,height=20,fail=false}={}){
 const events=[];
 class ImageClass{constructor(){events.push('construct');this.naturalWidth=width;this.naturalHeight=height;}set src(value){events.push('src');}async decode(){events.push('decode');if(fail)throw Error('decoder failed');}}
 const urlAPI={createObjectURL(){events.push('url');return 'blob:test';},revokeObjectURL(){events.push('revoke');}};
 return {events,ImageClass,urlAPI};
}
test('oversized or disguised file content never creates an Image or object URL',async()=>{
 for(const bytes of [png(8192,8192),Buffer.from('<svg/>'),png(10,20,['acTL'])]){
  const f=decoder();await assert.rejects(loadSafeImage(new Blob([bytes],{type:'image/png'}),f));assert.deepEqual(f.events,[]);
 }
 const f=decoder();await assert.rejects(loadSafeImage(new Blob([new Uint8Array(IMAGE_LIMITS.bytes+1)]),f),/10MiB/);assert.deepEqual(f.events,[]);
});
test('valid file and downloaded content use inspected bytes then release their object URL',async()=>{
 for(const source of [new Blob([png()]),'../../assets/image.png']){
  const f=decoder();await loadSafeImage(source,{...f,base,fetchImpl:async()=>response([png()])});assert.deepEqual(f.events,['url','construct','src','decode','revoke']);
 }
});
test('decoder failure or dimension mismatch still revokes the temporary URL',async()=>{
 for(const options of [{fail:true},{width:30}]){
  const f=decoder(options);await assert.rejects(loadSafeImage(new Blob([png()]),f));assert.equal(f.events.at(-1),'revoke');
 }
 const f=decoder({width:20,height:10});await loadSafeImage(new Blob([jpeg()]),f);assert.equal(f.events.at(-1),'revoke');
});
test('the actual panel portrait adapter rejects oversized uploads before entering the decoder',async()=>{
 const source=await readFile(new URL('../app/panel.mjs',import.meta.url),'utf8');
 const start=source.indexOf('async function loadPortrait('),end=source.indexOf('\nasync function choosePortrait(',start);
 assert.ok(start>=0&&end>start);
 const f=decoder({width:8192,height:8192}),nodes=new Map();
 const environment={sceneModes:{reset(options){assert.equal(options.keepSheets,true);}},portraitEpoch:0,expression:{clear(){}},
  document:{body:{dataset:{}}},root:{dataset:{}},gestures:{setLoading(){}},Image:f.ImageClass,
  $:name=>{if(!nodes.has(name))nodes.set(name,{textContent:''});return nodes.get(name);},
  loadSafeImage:source=>loadSafeImage(source,f)};
 vm.createContext(environment);vm.runInContext(source.slice(start,end)+'\nglobalThis.loadPortrait=loadPortrait;',environment);
 assert.equal(await environment.loadPortrait(new Blob([png(8192,8192)])),false);
 assert.deepEqual(f.events,[]);assert.match(nodes.get('#portrait-status').textContent,/1,600만/);
});
