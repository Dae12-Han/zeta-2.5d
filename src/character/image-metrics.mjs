import {squareMapping} from './portrait-layout.mjs';
function opaqueBounds(data,size,width,height){
 let left=size,right=-1,top=size,bottom=-1;
 for(let index=0;index<size*size;index++){
  if(data[index*4+3]<16)continue;
  const x=index%size,y=Math.floor(index/size);
  left=Math.min(left,x);right=Math.max(right,x);
  top=Math.min(top,y);bottom=Math.max(bottom,y);
 }
 if(right<left)return null;
 // One sample of padding keeps the softened edge of the silhouette visible.
 const x=Math.max(0,left-1),y=Math.max(0,top-1);
 return {x:x*width/size,y:y*height/size,
  width:(Math.min(size,right+2)-x)*width/size,height:(Math.min(size,bottom+2)-y)*height/size};
}
export function imageMetrics(image,{measureBounds=false}={}){
 const size=measureBounds?128:32;
 const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,size,size);
 const data=ctx.getImageData(0,0,size,size).data;let transparent=0;
 for(let i=3;i<data.length;i+=4)if(data[i]<128)transparent++;
 const metrics={imageWidth:image.naturalWidth,imageHeight:image.naturalHeight,alphaCoverage:transparent/(size*size)};
 if(measureBounds)metrics.contentBounds=opaqueBounds(data,size,metrics.imageWidth,metrics.imageHeight);
 return metrics;
}
export function portraitTexture(image){
 const box=squareMapping(image.naturalWidth,image.naturalHeight),canvas=document.createElement('canvas');
 const size=Math.min(2048,Math.max(512,Math.ceil(box.width)));canvas.width=canvas.height=size;
 canvas.getContext('2d').drawImage(image,-box.x/box.width*size,-box.y/box.height*size,image.naturalWidth/box.width*size,image.naturalHeight/box.height*size);
 return {canvas,box};
}
export function backdropPreview(image){
 const canvas=document.createElement('canvas');canvas.width=32;canvas.height=32;
 canvas.getContext('2d').drawImage(image,0,0,32,32);return canvas.toDataURL();
}
