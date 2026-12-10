const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const midpoint=(a,b)=>[(a.x+b.x)/2,(a.y+b.y)/2];

export function describeFace(points){
  if(points.length<468||points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)))throw new Error('얼굴 좌표를 읽지 못했어요.');
  const contours=[[33,7,163,144,145,153,154,155,133,173,157,158,159,160,161,246],[362,382,381,380,374,373,390,249,263,466,388,387,386,385,384,398]];
  const eyes=[[33,133],[362,263]].map((pair,index)=>{
    const ps=pair.map(i=>points[i]),xs=contours[index].map(i=>points[i].x),ys=contours[index].map(i=>points[i].y);
    const width=Math.max(...xs)-Math.min(...xs),height=Math.max(...ys)-Math.min(...ys);
    // Human landmarks can underestimate tall illustrated eyes. Include a width-based
    // vertical margin so the original lower iris cannot remain outside the blend.
    return {center:midpoint(...ps),maskCenter:[(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...ys)+Math.max(...ys))/2+width*.06],radii:[width*.95,Math.max(height*1.1,width*.75)]};
  }).sort((a,b)=>a.center[0]-b.center[0]);
  const mouth=midpoint(points[61],points[291]);
  const anchors=[eyes[0].center,eyes[1].center,mouth];
  const dx=anchors[1][0]-anchors[0][0],dy=anchors[1][1]-anchors[0][1],gap=Math.hypot(dx,dy);
  const below=(dx*(mouth[1]-anchors[0][1])-dy*(mouth[0]-anchors[0][0]))/(gap*gap);
  if(gap<12||below<.18||below>1.8||Math.abs(dy)>gap*.65)throw new Error('정면에 가까운 얼굴 이미지가 필요해요.');
  const xs=points.slice(0,468).map(p=>p.x),ys=points.slice(0,468).map(p=>p.y);
  const bounds={x:Math.min(...xs),y:Math.min(...ys),width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys)};
  return {anchors,bounds,eyeCenters:eyes.map(e=>e.maskCenter),eyeRadii:eyes.map(e=>e.radii),mouthRadius:[Math.hypot(points[291].x-points[61].x,points[291].y-points[61].y)*.8,gap*.25]};
}

export function faceView(face,size,calibration=false){
  const b=face.bounds,ratio=calibration?340/290:5/6;
  const height=Math.min(size[1],size[0]/ratio,Math.max(b.height*(calibration?1.7:3.5),b.width*(calibration?1.8:3.6)));
  const width=height*ratio;
  return {x:clamp(b.x+b.width/2-width/2,0,size[0]-width),y:clamp(b.y-b.height*(calibration?.35:.85),0,size[1]-height),width,height};
}

export function automaticPack(base,joy,baseSize,joySize){
  const view=faceView(base,baseSize),b=base.bounds;
  const hairX=(base.anchors[0][0]+base.anchors[1][0])/2;
  return {
    imageSize:baseSize,view,
    calibrationViews:{base:faceView(base,baseSize,true),joy:faceView(joy,joySize,true)},
    anchors:{base:base.anchors,joy:joy.anchors},eyeCenters:base.eyeCenters,eyeRadii:base.eyeRadii,mouthRadius:base.mouthRadius,
    hairHit:{x:clamp((hairX-view.x)/view.width,.1,.9),y:clamp((b.y-b.height*.25-view.y)/view.height,.08,.65),rx:clamp(b.width*.9/view.width,.14,.4),ry:clamp(b.height*.40/view.height,.08,.22)}
  };
}

export function manualPack(baseSize,joySize){
  const rectangle=size=>({x:0,y:0,width:size[0],height:size[1]});
  const face=size=>[[size[0]*.4,size[1]*.4],[size[0]*.6,size[1]*.4],[size[0]*.5,size[1]*.55]];
  return {imageSize:baseSize,view:rectangle(baseSize),calibrationViews:{base:rectangle(baseSize),joy:rectangle(joySize)},anchors:{base:face(baseSize),joy:face(joySize)},eyeRadii:[[baseSize[0]*.065,baseSize[0]*.04],[baseSize[0]*.065,baseSize[0]*.04]],mouthRadius:[baseSize[0]*.08,baseSize[0]*.04],hairHit:{x:.5,y:.15,rx:.32,ry:.18}};
}

export function faceFromAnchors(anchors){
  const [[lx,ly],[rx,ry],[mx,my]]=anchors,gap=Math.hypot(rx-lx,ry-ly);
  if(!anchors.flat().every(Number.isFinite)||gap<12||rx<=lx||my<(ly+ry)/2+gap*.15)throw new Error('왼눈·오른눈·입 위치를 다시 확인해 주세요.');
  return {anchors:structuredClone(anchors),eyeCenters:[[lx,ly],[rx,ry]],eyeRadii:[[gap*.45,gap*.35],[gap*.45,gap*.35]],mouthRadius:[gap*.45,gap*.25],bounds:{x:(lx+rx)/2-gap*1.1,y:(ly+ry)/2-gap*.8,width:gap*2.2,height:gap*2.5}};
}
