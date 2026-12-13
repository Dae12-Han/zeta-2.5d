import {validateAppearance} from './appearance-session.mjs';
import {inspectImage} from './image-safety.mjs';

export const BACKUP_LIMIT=64*1024*1024;
const FORMAT='zeta-miyeonsi-appearances';
function checkEntries(entries){
 if(!Array.isArray(entries)||entries.length>1000)throw new Error('외형 백업의 항목 수가 올바르지 않아요.');
 const keys=new Set();
 for(const {key,value} of entries){
  if(typeof key!=='string'||!key||key.length>8192||keys.has(key))throw new Error('외형 백업의 캐릭터 정보가 올바르지 않아요.');
  keys.add(key);validateAppearance(value);
 }
}
async function encodeImage(blob){
 if(!blob)return null;
 const bytes=new Uint8Array(await blob.arrayBuffer());let binary='';
 for(let start=0;start<bytes.length;start+=32768)binary+=String.fromCharCode(...bytes.subarray(start,start+32768));
 return {type:blob.type,data:btoa(binary)};
}
function decodeImage(image){
 if(image===null)return null;
 if(!image||!['image/png','image/jpeg','image/webp'].includes(image.type)||typeof image.data!=='string'||image.data.length>14*1024*1024||image.data.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(image.data))throw new Error('백업 이미지 형식이 올바르지 않아요.');
 const binary=atob(image.data),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
 if(inspectImage(bytes).mime!==image.type)throw new Error('백업 이미지의 실제 형식이 다르게 표시돼 있어요.');
 return new Blob([bytes],{type:image.type});
}
export async function encodeAppearanceBackup(entries){
 checkEntries(entries);
 let encodedBytes=0;const packed=[];
 for(const {key,value} of entries){
  encodedBytes+=Math.ceil((value.base?.size||0)/3)*4+Math.ceil((value.joy?.size||0)/3)*4;
  if(encodedBytes>BACKUP_LIMIT)throw new Error('외형 백업은 전체 64MB 이하여야 해요.');
  packed.push({key,value:value.kind==='sample'?{kind:'sample'}:{kind:'files',base:await encodeImage(value.base),joy:await encodeImage(value.joy)}});
 }
 const text=JSON.stringify({format:FORMAT,version:1,entries:packed});
 if(new Blob([text]).size>BACKUP_LIMIT)throw new Error('외형 백업은 전체 64MB 이하여야 해요.');
 return text;
}
export function decodeAppearanceBackup(text){
 if(typeof text!=='string'||text.length>BACKUP_LIMIT||new Blob([text]).size>BACKUP_LIMIT)throw new Error('외형 백업은 전체 64MB 이하여야 해요.');
 let backup;
 try{backup=JSON.parse(text);}catch{throw new Error('외형 백업 JSON 파일을 골라 주세요.');}
 if(backup?.format!==FORMAT||backup.version!==1||!Array.isArray(backup.entries)||backup.entries.length>1000)throw new Error('지원하는 외형 백업 파일이 아니에요.');
 const entries=backup.entries.map(entry=>{
  if(!entry||!entry.value)throw new Error('외형 백업 항목이 올바르지 않아요.');
  const {key,value}=entry;
  if(!['sample','files'].includes(value.kind))throw new Error('외형 종류가 올바르지 않아요.');
  return {key,value:value.kind==='sample'?{kind:'sample'}:{kind:'files',base:decodeImage(value.base),joy:decodeImage(value.joy)}};
 });
 checkEntries(entries);return entries;
}
