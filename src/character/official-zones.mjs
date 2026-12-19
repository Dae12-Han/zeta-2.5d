// Original image pixels. The landmark outline stops at the forehead, below the hair.
export function zonesForFace({bounds:b,anchors:[left,right,mouth]},width,height){
 const headTop=Math.max(0,b.y-b.height*.45);
 const hairY=headTop+(b.y+b.height-headTop)*.13;
 const zones=[
  {part:'hair',x:(left[0]+right[0])/2,y:hairY,rx:b.width*.35,ry:(b.y+b.height-headTop)*.11},
  ...[left,right].map(([x,y],i)=>({
   part:i?'right':'left',x:x+(i?1:-1)*b.width*.055,
   y:y+(mouth[1]-y)*.62,rx:b.width*.13,ry:b.height*.1
  }))
 ];
 if(zones.some(({x,y,rx,ry})=>![x,y,rx,ry].every(Number.isFinite) ||
    x<0||y<0||x>=width||y>=height||rx<=0||ry<=0))return null;
 return {width,height,faceWidth:b.width,zones};
}
