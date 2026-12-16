export const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t);};
const contours=[[33,7,163,144,145,153,154,155,133,173,157,158,159,160,161,246],[362,382,381,380,374,373,390,249,263,466,388,387,386,385,384,398]];
export function gestureGeometry(face,box){
 const uv=p=>({x:(p.x-box.x)/box.width,y:(p.y-box.y)/box.height});
 const anchors=face.anchors.map(([x,y])=>uv({x,y})),gap=anchors[1].x-anchors[0].x;
 const eyeY=(anchors[0].y+anchors[1].y)/2,mouth=anchors[2];
 const eyes=contours.map((ids,i)=>{
  const center=uv(face.points[468+i*5]),points=ids.map(j=>uv(face.points[j]));
  const width=Math.hypot(points[0].x-points[8].x,points[0].y-points[8].y);
  const iris=Array.from({length:4},(_,j)=>uv(face.points[469+i*5+j]));
  const radius=Math.max(width*.14,...iris.map(p=>Math.hypot(p.x-center.x,p.y-center.y)));
  return {center,radius,points};
 });
 const chin=uv(face.points[152]),faceBox={x:(face.bounds.x-box.x)/box.width,y:(face.bounds.y-box.y)/box.height,width:face.bounds.width/box.width,height:face.bounds.height/box.height};
 return {eyes,cheeks:[{x:anchors[0].x-gap*.26,y:eyeY+(mouth.y-eyeY)*.63},{x:anchors[1].x+gap*.26,y:eyeY+(mouth.y-eyeY)*.63}],chin,nose:uv(face.points[1]),tickle:{x:chin.x,y:Math.min(.955,chin.y+.025)},forehead:{x:(anchors[0].x+anchors[1].x)/2,y:eyeY-gap*.48},face:faceBox,gap};
}
export const leanSpots=g=>g.cheeks.map(c=>({x:c.x,y:Math.min(.94,c.y+g.gap*.18)}));
export function hitGesture(mode,p,g){
 if(mode==='gaze')return {kind:'gaze'};
 if(mode==='lean'){const spots=leanSpots(g),distances=spots.map(c=>Math.hypot(p.x-c.x,(p.y-c.y)*1.25)),index=distances[0]<distances[1]?0:1;return distances[index]<g.gap*.36?{kind:'lean',index,center:spots[index]}:null;}
 if(['tickle','flick','boop'].includes(mode)){const center=mode==='tickle'?g.tickle:mode==='flick'?g.forehead:g.nose;return Math.hypot(p.x-center.x,(p.y-center.y)*(mode==='tickle'?1.25:1))<g.gap*(mode==='tickle'?.46:.30)?{kind:mode,center}:null;}
 if(mode==='chin')return Math.hypot(p.x-g.chin.x,(p.y-g.chin.y)*.85)<g.gap*.42?{kind:'chin'}:null;
 const distance=g.cheeks.map(c=>Math.hypot(p.x-c.x,p.y-c.y));const index=distance[0]<distance[1]?0:1;
 return distance[index]<g.gap*.35?{kind:mode==='kiss'?'kiss':'cheek',index,center:g.cheeks[index]}:null;
}
export function dragTarget(mode,start,p){
 if(mode==='chin')return {lift:clamp((start.y-p.y)/.17,0,1),x:clamp(p.x-start.x,-.12,.12)};
 return {x:clamp((p.x-start.x)*.35,-.028,.028),y:clamp((p.y-start.y)*.35,-.016,.016)};
}
export function gazeTarget(p){return {x:clamp((p.x-.5)/.38,-1,1),y:clamp((p.y-.45)/.35,-1,1)};}
// Direction follows the actual eyes even on a small, off-center full-body sprite.
export function faceGazeTarget(point, geometry) {
 const [left, right] = geometry.eyes.map(eye => eye.center);
 const center = {x: (left.x + right.x) / 2, y: (left.y + right.y) / 2};
 return {
  x: clamp((point.x - center.x) / Math.max(geometry.gap * 1.5, .02), -1, 1),
  y: clamp((point.y - center.y) / Math.max(geometry.face.height * .6, .02), -1, 1)
 };
}
export function gestureMesh(g){
 const axis=(count,key,radius)=>{
  const values=Array.from({length:count+1},(_,i)=>i/count);
  if(radius>0)for(const cheek of g.cheeks)for(let i=-6;i<=6;i++)values.push(clamp(cheek[key]+radius*i/6,0,1));
  const merged=[];
  for(const v of values.sort((a,b)=>a-b)){
   if(!merged.length||v-merged.at(-1)>1e-5)merged.push(v);
   else if(v===1)merged[merged.length-1]=1;
  }
  return merged;
 };
 // Full-body portraits otherwise have only a few vertices across a cheek.
 // Refine the affected axes, retaining the existing grid outside this area.
 const xs=axis(80,'x',g?.gap*.60),ys=axis(96,'y',g?.gap*.52),uv=[],indices=[],stride=xs.length;
 for(const y of ys)for(const x of xs)uv.push(x,y);
 for(let y=0;y<ys.length-1;y++)for(let x=0;x<xs.length-1;x++){const a=y*stride+x;indices.push(a,a+1,a+stride,a+1,a+stride+1,a+stride);}
 return {uv:new Float32Array(uv),indices:new Uint16Array(indices)};
}
export function deformPoint(x,y,s,g){
 let px=x,py=y;const bottom=1-smooth(g.chin.y+.015,g.chin.y+.14,y);
 if(s.cheek&&g.gap>0&&(s.pullX||s.pullY)){
  const dx=(x-s.cheek.x)/(g.gap*.60),dy=(y-s.cheek.y)/(g.gap*.52),radius=Math.hypot(dx,dy);
  if(radius<1){
   // Move a rounded patch together, then ease to the stationary skin. A fixed
   // texture-space pull can exceed the entire cheek on a full-body portrait.
   const limitX=Math.min(.028,g.gap*.07),limitY=Math.min(.016,g.gap*.04);
   const nx=(s.pullX||0)/limitX,ny=(s.pullY||0)/limitY,length=Math.hypot(nx,ny);
   const amount=Math.tanh(length)/(length||1),weight=(1-smooth(.35,1,radius))*bottom;
   px+=nx*limitX*amount*weight;py+=ny*limitY*amount*weight;
  }
 }
 if(s.lift){
  const center=g.face.x+g.face.width/2,pivot=g.chin.y+.06;
  const head=1-smooth(g.chin.y-.01,g.chin.y+.13,y),angle=s.lift*.14;
  const nx=(x-center)/(g.face.width*.58),ny=(y-(g.face.y+g.face.height*.52))/(g.face.height*.65);
  const depth=Math.sqrt(Math.max(0,1-nx*nx-ny*ny))*g.face.width*.28;
  const dy=y-pivot,projected=dy*Math.cos(angle)-depth*Math.sin(angle),zoom=1+s.lift*.045;
  px+=(x-center)*(zoom-1)*head+s.turn*.16*head;
  py+=((projected-dy)*head-s.lift*.022*head);
 }
 const head=1-smooth(g.chin.y-.02,g.chin.y+.12,y),cx=g.face.x+g.face.width/2,pivot=g.chin.y+.07;
 const roll=s.roll||0,co=Math.cos(roll),si=Math.sin(roll),dx=x-cx,dy=y-pivot;
 px+=((dx*co-dy*si)-dx+(s.shiftX||0))*head;
 py+=((dx*si+dy*co)-dy+(s.shiftY||0))*head;
 const recoil=clamp(s.recoil||0,-.25,1);px-=dx*recoil*.035*head;py+=(.018-dy*.025)*recoil*head;
 const edge=smooth(0,.07,x)*(1-smooth(.93,1,x))*smooth(0,.035,y)*(1-smooth(.96,1,y));
 return {x:x+(px-x)*edge,y:y+(py-y)*edge};
}
