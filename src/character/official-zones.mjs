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
 const eyes=detectEyes(points,width,height);
 return {width,height,faceWidth:b.width,faceTop:b.y,zones,...(eyes && {eyes})};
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

// The base 468 landmarks suffice for touch. Iris rings are optional and
// never inferred from the corners of an eye or a calibration rectangle.
const lids = [
  [33,7,163,144,145,153,154,155,133,173,157,158,159,160,161,246],
  [362,382,381,380,374,373,390,249,263,466,388,387,386,385,384,398]
];
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function detectEyes(points, width, height) {
  if (!points || points.length < 478) return null;
  const eyes = [];
  for (const [i, ids] of lids.entries()) {
    const outline = ids.map(id => points[id]);
    const start = 468 + 5 * i;
    const center = points[start], ring = points.slice(start + 1, start + 5);
    if (![...outline, center, ...ring].every(p => p && Number.isFinite(p.x) &&
        Number.isFinite(p.y) && p.x >= 0 && p.x < width && p.y >= 0 && p.y < height)) return null;
    const span = distance(outline[0], outline[8]);
    const radii = ring.map(p => distance(center, p));
    const radius = Math.max(...radii);
    if (span < 4 || radius < span * .08 || radius > span * .4 ||
        Math.min(...radii) < radius * .5) return null;
    // Require four distinct, ordered quadrants around the reported centre.
    for (const [j, p] of ring.entries()) {
      const q = ring[(j + 1) % 4];
      if ((p.y - center.y) * (q.x - center.x) -
          (p.x - center.x) * (q.y - center.y) < radius * radius * .2) return null;
    }
    // Project each lid onto the corner axis. Reject crossed, folded or closed lids.
    const dx = (outline[8].x - outline[0].x) / span;
    const dy = (outline[8].y - outline[0].y) / span;
    const local = outline.map(p => ({
      x: (p.x - center.x) * dx + (p.y - center.y) * dy,
      y: (p.y - center.y) * dx - (p.x - center.x) * dy
    }));
    const lower = local.slice(0, 9), upper = [local[0], ...local.slice(8).reverse()];
    if (local[0].x >= 0 || local[8].x <= 0 ||
        [lower, upper].some(line => line.some((p, j) => j && p.x <= line[j - 1].x))) return null;
    function at(line, x) {
      const j = line.findIndex(p => p.x >= x);
      const a = line[j - 1], b = line[j];
      return a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x);
    }
    if (at(lower, 0) <= 0 || at(upper, 0) >= 0 || at(lower, 0) - at(upper, 0) < span * .1 ||
        local.some(({x}, j) => j !== 0 && j !== 8 && at(lower, x) <= at(upper, x))) return null;
    eyes.push({center, radius, outline});
  }
  const [left, right] = eyes;
  if (Math.max(...left.outline.map(p => p.x)) >= Math.min(...right.outline.map(p => p.x))) return null;
  return eyes;
}
