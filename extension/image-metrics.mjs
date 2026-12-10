import {squareMapping} from './portrait-layout.mjs';
export function imageMetrics(image){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=32;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,32,32);
 const data=ctx.getImageData(0,0,32,32).data;let transparent=0;
 for(let i=3;i<data.length;i+=4)if(data[i]<128)transparent++;
 return {imageWidth:image.naturalWidth,imageHeight:image.naturalHeight,alphaCoverage:transparent/1024};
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
