// Original image pixels. The landmark outline stops at the forehead, below the hair.
export function zonesForFace({bounds:b,points,anchors:[left,right,mouth]},width,height){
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
 if(points){
  const sides=[
   {jaw:[234,93,132,58,172,136,150,149,176],guards:[33,145,98,61,93]},
   {jaw:[454,323,361,288,397,365,379,378,400],guards:[263,374,327,291,323]}
  ].sort((a,b)=>points[a.jaw[0]].x-points[b.jaw[0]].x);
  for(const [i,side] of sides.entries()){
   const zone=zones[i+1];
   const shape=cheekShape(zone,b.width,side,points);
   if(shape)zone.shape=shape;
  }
 }
 return {width,height,faceWidth:b.width,faceTop:b.y,zones};
}

// Only pass offsets relative to the hit center, in face widths, to the player.
// Intersect each jaw separately below the hit center and above the mouth corner.
function cheekShape(zone,width,{jaw,guards},points){
 const relative=i=>[(points[i].x-zone.x)/width,(points[i].y-zone.y)/width];
 const fixed=guards.map(relative); // outer eye, lower lid, nostril, lip and ear attachment
 // Approximate the lower ear edge just outside the upper jaw.
 const [earX,earY]=relative(jaw[2]);
 if(Math.abs(earY)<.06)fixed.push([earX+(zone.part==='left'?-.03:.03),earY]);
 const y=Math.min(.08,fixed[3][1]*.6);
 if(y<=0)return;
 for(let i=1;i<jaw.length;i++){
  const [ax,ay]=relative(jaw[i-1]),[bx,by]=relative(jaw[i]);
  if(ay>y||by<=y)continue;
  const x=ax+(bx-ax)*(y-ay)/(by-ay);
  const outward=zone.part==='left'?-x:x;
  if(outward<-.1||outward>.3)return;
  return {x:outward>0?x:0,y,fixed};
 }
}
