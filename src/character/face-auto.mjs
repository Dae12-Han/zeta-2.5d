import {FilesetResolver,FaceLandmarker} from '../../vendor/mediapipe/vision_bundle.mjs';
import {describeFace} from './face-geometry.mjs';

export class FaceAuto {
  constructor(){this.model=null;}
  async detector(){
    if(!this.model)this.model=(async()=>{
      const vision=await FilesetResolver.forVisionTasks(new URL('../../vendor/mediapipe/wasm',import.meta.url).href);
      return FaceLandmarker.createFromOptions(vision,{baseOptions:{modelAssetPath:new URL('../../vendor/mediapipe/face_landmarker.task',import.meta.url).href,delegate:'CPU'},runningMode:'IMAGE',numFaces:2,minFaceDetectionConfidence:.5,minFacePresenceConfidence:.5});
    })().catch(e=>{this.model=null;throw e;});
    return this.model;
  }
  async detect(image,onlyWindow){
    const detector=await this.detector();
    const {width:w,height:h}=image;
    const windows=onlyWindow?[onlyWindow]:[[0,0,w,h],[0,0,w,h*.5],[0,0,w,h*.3],[0,h*.25,w,h*.5],[0,h*.5,w,h*.5]];
    if(!onlyWindow&&h>w){
      const side=Math.min(w,h*.32);
      for(const cx of [.5,.32,.68]){
        const x=Math.max(0,Math.min(w-side,w*cx-side/2));
        windows.push([x,0,side,side],[x,h*.1,side,side]);
      }
    }
    for(const box of windows){
      const canvas=document.createElement('canvas'),scale=768/Math.max(box[2],box[3]);canvas.width=Math.round(box[2]*scale);canvas.height=Math.round(box[3]*scale);
      const context=canvas.getContext('2d');context.fillStyle='#ded9d4';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,...box,0,0,canvas.width,canvas.height);
      const results=detector.detect(canvas);
      if(results.faceLandmarks.length>1)throw new Error('인물이 한 명인 이미지를 사용해 주세요.');
      if(results.faceLandmarks.length===1){
        const points=results.faceLandmarks[0].map(p=>({x:box[0]+p.x*box[2],y:box[1]+p.y*box[3]}));
        try{return {...describeFace(points),points};}
        catch{ /* Retry a different crop if the landmark geometry is invalid. */ }
      }
    }
    return null;
  }
}
