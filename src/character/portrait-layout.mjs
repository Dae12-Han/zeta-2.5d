// Image-space policy shared by rendering and gesture geometry. No browser dependencies.
export function squareMapping(width,height){
 const extent=Math.max(width,height);
 return {x:(width-extent)/2,y:(height-extent)/2,width:extent,height:extent};
}
export function portraitLayout({imageWidth:w,imageHeight:h,faceBounds:face,contentBounds,alphaCoverage=0,viewportWidth:vw,viewportHeight:vh,dialogueTop=vh-240,faceHeightRatio=.26}){
 const box=squareMapping(w,h),mode=alphaCoverage>=.12?'cutout':'photo';
 const silhouette=mode==='cutout'&&!face?contentBounds:null;
 const visible=silhouette||{x:0,y:0,width:w,height:h};
 const top=vh<600||silhouette&&vw<=650?76:108;
 const gap=silhouette?9:24,bottom=Math.max(top+24,Math.min(vh-24,dialogueTop-gap));
 const available=bottom-top;
 // Keep the complete image, constrain the face, and cap enlargement of small originals.
 const faceLimit=face?.height>0?vh*Math.max(.12,Math.min(.26,faceHeightRatio))/face.height:Infinity;
 const scale=Math.max(.001,mode==='cutout'&&face?Math.min((vw-48)/(face.width*1.8),available/(face.height*1.7),faceLimit,2):Math.min((vw-40)/visible.width,available/visible.height,faceLimit,2));
 const side=box.width*scale,imageHeight=h*scale;
 const imageTop=top+Math.max(0,(available-visible.height*scale)*.42);
 const x=mode==='cutout'&&face?vw/2-(face.x+face.width/2-box.x)*scale:(vw-visible.width*scale)/2+(box.x-visible.x)*scale;
 const y=mode==='cutout'&&face?top+Math.min(available*.12,40)-(face.y-box.y)*scale:imageTop+(box.y-visible.y)*scale;
 const faceRect=face?{x:x+(face.x-box.x)*scale,y:y+(face.y-box.y)*scale,width:face.width*scale,height:face.height*scale}:null;
 return {mode,side,x,y,scale,face:faceRect,image:{x:x-box.x*scale,y:y-box.y*scale,width:w*scale,height:imageHeight},box};
}
