import {FilesetResolver,FaceLandmarker} from '../../vendor/mediapipe/vision_bundle.mjs';
import {describeFace,automaticPack,manualPack,faceFromAnchors} from './face-geometry.mjs';
export {automaticPack,manualPack,faceFromAnchors};

export class FaceAuto {
  constructor(){this.cache=new Map();this.model=null;}
  async detector(){
    if(!this.model)this.model=(async()=>{
      const vision=await FilesetResolver.forVisionTasks(new URL('../../vendor/mediapipe/wasm',import.meta.url).href);
      return FaceLandmarker.createFromOptions(vision,{baseOptions:{modelAssetPath:new URL('../../vendor/mediapipe/face_landmarker.task',import.meta.url).href,delegate:'CPU'},runningMode:'IMAGE',numFaces:2,minFaceDetectionConfidence:.5,minFacePresenceConfidence:.5});
    })().catch(e=>{this.model=null;throw e;});
    return this.model;
  }
  async detect(image,key=image.src){
    if(this.cache.has(key))return {...structuredClone(this.cache.get(key)),cached:true};
    const detector=await this.detector(),w=image.naturalWidth??image.width,h=image.naturalHeight??image.height,start=performance.now();
    const windows=[[0,0,w,h],[0,0,w,h*.5],[0,0,w,h*.3],[0,h*.25,w,h*.5],[0,h*.5,w,h*.5]];
    if(h>w){
      const side=Math.min(w,h*.32);
      for(const cx of [.5,.32,.68]){
        const x=Math.max(0,Math.min(w-side,w*cx-side/2));
        windows.push([x,0,side,side],[x,h*.1,side,side]);
      }
    }
    const attempts=[];
    for(const box of windows){
      const canvas=document.createElement('canvas'),scale=768/Math.max(box[2],box[3]);canvas.width=Math.round(box[2]*scale);canvas.height=Math.round(box[3]*scale);
      const context=canvas.getContext('2d');context.fillStyle='#ded9d4';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,...box,0,0,canvas.width,canvas.height);
      const results=detector.detect(canvas);attempts.push({box,faces:results.faceLandmarks.length});
      if(results.faceLandmarks.length>1)throw new Error('인물이 한 명인 이미지를 사용해 주세요.');
      if(results.faceLandmarks.length===1){
        const points=results.faceLandmarks[0].map(p=>({x:box[0]+p.x*box[2],y:box[1]+p.y*box[3]}));
        try{
          const result={...describeFace(points),points,attempts,elapsedMs:Math.round(performance.now()-start),cached:false};this.cache.set(key,structuredClone(result));return result;
        }catch(error){attempts[attempts.length-1].rejected=error.message;}
      }
    }
    throw new Error('얼굴을 찾지 못했어요. 눈·입 위치를 직접 맞춰 주세요.');
  }
}
