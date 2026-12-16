import {IMAGE_LIMITS,inspectImage,checkDimensions} from './image-safety.mjs';

export function isOfficialVNImage(url){
 return url.origin==='https://assets-labs.zeta-ai.io'&&url.pathname.startsWith('/assets/')&&!url.username&&!url.password;
}

function imageURL(source,base){
 const url=new URL(source,base),own=new URL(base);
 const bundled=url.protocol===own.protocol&&url.host===own.host&&['chrome-extension:','http:','https:'].includes(own.protocol);
 if(url.username||url.password||!bundled&&url.origin!=='https://image.zeta-ai.io'&&!isOfficialVNImage(url))throw new Error('지원하는 이미지 주소가 아니에요.');
 return url.href;
}
export async function downloadImage(source,{base=globalThis.location?.href,fetchImpl=globalThis.fetch,timeoutMs=IMAGE_LIMITS.downloadMs}={}){
 const url=imageURL(source,base),controller=new AbortController();let reader,timer;
 const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{
  controller.abort();void reader?.cancel().catch(()=>{});reject(new Error('이미지 다운로드 시간이 초과됐어요. 다시 시도해 주세요.'));
 },timeoutMs);});
 const task=async()=>{
  const response=await fetchImpl(url,{credentials:'omit',redirect:'error',signal:controller.signal});
  controller.signal.throwIfAborted();
  if(!response.ok)throw new Error('이미지 응답 오류');
  const declared=response.headers.get('content-length');
  if(declared&&/^\d+$/.test(declared)&&Number(declared)>IMAGE_LIMITS.bytes)throw new Error('이미지는 한 장당 10MiB 이하로 골라 주세요.');
  if(!response.body)throw new Error('이미지 응답을 읽지 못했어요.');
  reader=response.body.getReader();let bytes=new Uint8Array(64*1024),total=0;
  for(;;){
   const {done,value}=await reader.read();controller.signal.throwIfAborted();if(done)break;
   const next=total+value.byteLength;if(next>IMAGE_LIMITS.bytes)throw new Error('이미지는 한 장당 10MiB 이하로 골라 주세요.');
   if(next>bytes.length){const grown=new Uint8Array(Math.min(IMAGE_LIMITS.bytes,Math.max(next,bytes.length*2)));grown.set(bytes.subarray(0,total));bytes=grown;}
   bytes.set(value,total);total=next;
  }
  return bytes.subarray(0,total);
 };
 try{return await Promise.race([task(),deadline]);}
 finally{clearTimeout(timer);controller.abort();if(reader){void reader.cancel().catch(()=>{});}}
}
export async function loadSafeImage(source,{ImageClass=globalThis.Image,urlAPI=URL,...network}={}){
 let bytes;
 if(source instanceof Blob){
  if(!source.size||source.size>IMAGE_LIMITS.bytes)throw new Error('이미지는 한 장당 10MiB 이하로 골라 주세요.');
  bytes=new Uint8Array(await source.arrayBuffer());
 }else bytes=await downloadImage(source,network);
 const metadata=inspectImage(bytes); // Must finish before Image/src/decode can allocate a bitmap.
 const objectURL=urlAPI.createObjectURL(new Blob([bytes],{type:metadata.mime}));
 try{
  const image=new ImageClass();image.src=objectURL;await image.decode();
  const {width,height}=checkDimensions(image.naturalWidth,image.naturalHeight);
  // JPEG EXIF orientation can swap the decoded axes.
  if(!(width===metadata.width&&height===metadata.height||width===metadata.height&&height===metadata.width))
   throw new Error('이미지 헤더와 실제 크기가 일치하지 않아요.');
  return image;
 }finally{urlAPI.revokeObjectURL(objectURL);}
}
