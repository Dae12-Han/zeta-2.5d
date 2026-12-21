import {FaceAuto} from './face-auto.mjs';
import {portraitEyeCrop} from './face-geometry.mjs';
import {detectEyes,zonesForFace} from './official-zones.mjs';

const detector=new FaceAuto();
let request;
// Use the decoded bitmap once. Keep only binary coverage, not image colours.
// The coarser bands are still used for conservative gaze occlusion tests.
function silhouette(image,diagnosis,outline){
 const {width,height}=image;
 const scale=Math.min(1,Math.sqrt(4000000/(width*height)));
 const cols=Math.max(1,Math.floor(width*scale)),rows=Math.max(1,Math.floor(height*scale));
 try{
  const ctx=new OffscreenCanvas(cols,rows).getContext('2d');
  ctx.drawImage(image,0,0,cols,rows);
  const {data}=ctx.getImageData(0,0,cols,rows);
  const bits=new Uint8Array(Math.ceil(cols*rows/8));
  for(let i=0;i<cols*rows;i++){
   if(data[i*4+3])bits[i>>3]|=1<<(i&7);
  }
  diagnosis.coverage={width,height,cols,rows,bits};
  if(!outline||scale<1)return null;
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
  diagnosis.bands=silhouette(image,diagnosis,outline);
  diagnosis.stage="모델 로드";
  await detector.detector();
  diagnosis.stage="얼굴 분석 "+image.width+"×"+image.height;
  signal.throwIfAborted();
  const face=await detector.detect(image);
  const {width,height}=image;
  if(!eyesOnly)return face && zonesForFace(face,width,height);
  const eyes=face && detectEyes(face.points,width,height);
  if(eyes)return {width,height,eyes};
  const crop=diagnosis.coverage && portraitEyeCrop(diagnosis.coverage);
  if(!crop)return face && {width,height,eyes:null};
  signal.throwIfAborted();
  const focused=await detector.detect(image,crop);
  return (face || focused) && {width,height,eyes:focused && detectEyes(focused.points,width,height)};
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
  if(!controller.signal.aborted)port.postMessage({id:data.id,face,...diagnosis});
 };
 port.postMessage({ready:true});
}
window.addEventListener('message',connect);
