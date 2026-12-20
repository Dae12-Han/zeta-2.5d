import {FaceAuto} from './face-auto.mjs';
import {detectEyes,zonesForFace} from './official-zones.mjs';

const detector=new FaceAuto();
let request;
// Conservative silhouette bounds, not pixels. Empty margins on a passive
// foreground portrait must not swallow a neighbouring face. Never read the
// page's cross-origin canvas or fetch another copy of the image.
function silhouette(image){
 const {width,height}=image;
 if(width*height>4000000)return null;
 try{
  const ctx=new OffscreenCanvas(width,height).getContext('2d');
  ctx.drawImage(image,0,0);
  const {data}=ctx.getImageData(0,0,width,height);
  const bands=Array.from({length:32},()=>[1,0]);
  for(let y=0;y<height;y++){
   const row=bands[Math.floor(y*bands.length/height)];
   let l=0,r=width-1;
   const start=y*width*4+3;
   while(l<=r&&!data[start+l*4])l++;
   if(l>r)continue;
   while(r>l&&!data[start+r*4])r--;
   row[0]=Math.min(row[0],l/width);
   row[1]=Math.max(row[1],(r+1)/width);
  }
  return bands;
 }catch{return null;}
}
async function detect(url,signal,diagnosis,eyesOnly,outline){
 const source=new URL(url);
 if(source.origin!=='https://assets-labs.zeta-ai.io'||!source.pathname.startsWith('/assets/')||
    source.username||source.password)throw new Error('Unsupported sprite');
 diagnosis.stage="이미지 요청";
 const response=await fetch(source,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal});
 diagnosis.stage="응답 "+response.status;
 if(!response.ok || !/^image\/(webp|png|jpe?g|avif)(;|$)/i.test(response.headers.get('content-type')))throw new Error('Image unavailable');
 const blob=await response.blob();
 if(blob.size>16*1024*1024)throw new Error('Image too large');
 diagnosis.stage="이미지 해독";
 const image=await createImageBitmap(blob);
 try{
  signal.throwIfAborted();
  if(image.width*image.height>24000000)throw new Error('Image too large');
  diagnosis.stage="모델 로드";
  await detector.detector();
  diagnosis.stage="얼굴 분석 "+image.width+"×"+image.height;
  signal.throwIfAborted();
  const face=await detector.detect(image);
  if(outline&&face)diagnosis.bands=silhouette(image);
  if(eyesOnly && face){
   const {width,height}=image;
   return {width,height,eyes:detectEyes(face.points,width,height)};
  }
  return face && zonesForFace(face,image.width,image.height);
 }finally{
  image.close();
 }
}

// Only a private port from the direct player parent receives geometry. No image bytes leave this frame.
function connect(event){
 if(event.source!==parent||event.origin!=='https://labs.zeta-ai.io'||
    event.data!=='zeta-face-port'||event.ports.length!==1)return;
 window.removeEventListener('message',connect);
 const [port]=event.ports;
 port.onmessage=async({data})=>{
  request?.abort();
  if(!data)return;
  const controller=request=new AbortController();
  const diagnosis={stage:"이미지 주소"};
  let face=null;
  try{face=await detect(data.url,controller.signal,diagnosis,data.eyesOnly,data.outline);}catch{/* A failed detection has no hit areas. */}
  if(!controller.signal.aborted)port.postMessage({id:data.id,face,bands:diagnosis.bands,stage:diagnosis.stage});
 };
 port.postMessage({ready:true});
}
window.addEventListener('message',connect);
