export function warpLayout(face,box,size){
 const convert=p=>[(p[0]-box.x)/box.width*size,(p[1]-box.y)/box.height*size];
 const eyes=face.anchors.slice(0,2).map((p,i)=>({center:convert(p),width:face.eyeRadii[i][0]/.95/box.width*size}));
 return {eyes,mouth:convert(face.anchors[2]),mouthWidth:face.mouthRadius[0]/.8/box.width*size};
}
export function makeWarpFrame(source,width,height,layout,closed,smile){
 const target=new Uint8ClampedArray(source.length);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  let sy=y;
  for(const eye of layout.eyes){
   const dx=(x-eye.center[0])/(eye.width*.8),dy=y-eye.center[1],radius=eye.width*.85,half=eye.width*.25;
   if(Math.abs(dx)<1&&Math.abs(dy)<radius){
    const falloff=(1-dx*dx)**2,k=1-closed*.96*falloff,d=Math.abs(dy),compressed=half*k;
    const mapped=d<=compressed?d/k:half+(d-compressed)*(radius-half)/(radius-compressed);
    sy=eye.center[1]+Math.sign(dy)*mapped;
   }
  }
  const [mx,my]=layout.mouth,mw=layout.mouthWidth,mdx=(x-mx)/mw,mdy=(y-my)/(mw*.55);
  if(Math.abs(mdx)<.95&&Math.abs(mdy)<1.5){
   const corners=Math.exp(-(((Math.abs(mdx)-.45)/.25)**2)),vertical=Math.exp(-mdy*mdy*2);
   sy+=smile*mw*.10*corners*vertical;
  }
  sy=Math.max(0,Math.min(height-1,sy));const ya=Math.floor(sy),yb=Math.min(height-1,ya+1),fraction=sy-ya,o=(y*width+x)*4,a=(ya*width+x)*4,b=(yb*width+x)*4;
  for(let c=0;c<4;c++)target[o+c]=source[a+c]*(1-fraction)+source[b+c]*fraction;
 }
 return target;
}
