import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {encodeAppearanceBackup,decodeAppearanceBackup,BACKUP_LIMIT} from './appearance-backup.mjs';
const base=await readFile(new URL('../../assets/characters/base.webp',import.meta.url)),joy=await readFile(new URL('../../assets/characters/joy.webp',import.meta.url));
const image=(bytes=base,type='image/webp')=>new Blob([bytes],{type});
const entries=()=>[{key:'character-a',value:{kind:'sample'}},{key:'character-b',value:{kind:'files',base:image(),joy:image(joy)}}];
test('backup round trip keeps each character choice, binary image bytes, MIME and optional expression',async()=>{
 const original=entries();original.push({key:'character-c',value:{kind:'files',base:image(),joy:null}});
 const restored=decodeAppearanceBackup(await encodeAppearanceBackup(original));
 assert.deepEqual(restored.map(e=>[e.key,e.value.kind]),original.map(e=>[e.key,e.value.kind]));
 for(let i=1;i<restored.length;i++)for(const name of ['base','joy']){
  const before=original[i].value[name],after=restored[i].value[name];
  if(!before){assert.equal(after,null);continue;}
  assert.equal(after.type,before.type);assert.deepEqual(await after.arrayBuffer(),await before.arrayBuffer());
 }
});
test('unknown versions, duplicate keys and a malformed later image reject the entire backup',async()=>{
 const text=await encodeAppearanceBackup(entries());
 for(const mutate of [v=>v.version=2,v=>v.entries.push(v.entries[0]),v=>v.entries[1].value.base.data='!!!=',v=>v.entries[1].value.kind='remote',v=>v.entries[1].value.base.type='image/svg+xml',v=>v.entries[1].value.base=null]){
  const value=JSON.parse(text);mutate(value);assert.throws(()=>decodeAppearanceBackup(JSON.stringify(value)));
 }
 assert.throws(()=>decodeAppearanceBackup('{'));
 assert.throws(()=>decodeAppearanceBackup(' '.repeat(BACKUP_LIMIT+1)));
});
test('oversized or empty images cannot be exported or accepted on import',async()=>{
 await assert.rejects(encodeAppearanceBackup([{key:'a',value:{kind:'files',base:new Blob([],{type:'image/png'})}}]));
 const large=new Blob([new Uint8Array(10*1024*1024+1)],{type:'image/png'});
 await assert.rejects(encodeAppearanceBackup([{key:'a',value:{kind:'files',base:large}}]));
 const text=await encodeAppearanceBackup(entries()),value=JSON.parse(text);value.entries[1].value.base.data='';
 assert.throws(()=>decodeAppearanceBackup(JSON.stringify(value)));
});
test('image-sized base64 and Unicode character keys round trip without regex stack overflow',async()=>{
 const key=JSON.stringify(['https://image.zeta-ai.io/a','캐릭터 이름']),file=image();
 const [entry]=decodeAppearanceBackup(await encodeAppearanceBackup([{key,value:{kind:'files',base:file,joy:null}}]));
 assert.equal(entry.key,key);assert.equal(entry.value.base.size,file.size);assert.deepEqual(await entry.value.base.arrayBuffer(),await file.arrayBuffer());
});
test('spoofed MIME and corrupt containers fail before saving',async()=>{
 for(const bytes of [new Uint8Array([0,1,255]),new Uint8Array(base).fill(0,0,12)]){
  const text=await encodeAppearanceBackup([{key:'a',value:{kind:'files',base:image(bytes),joy:null}}]);assert.throws(()=>decodeAppearanceBackup(text));
 }
 const text=await encodeAppearanceBackup([{key:'a',value:{kind:'files',base:image(base,'image/png'),joy:null}}]);assert.throws(()=>decodeAppearanceBackup(text),/실제 형식/);
});
