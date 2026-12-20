const midpoint=(a,b)=>[(a.x+b.x)/2,(a.y+b.y)/2];

export function describeFace(points){
  if(points.length<468||points.slice(0,468).some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)))throw new Error('얼굴 좌표를 읽지 못했어요.');
  const eyes=[midpoint(points[33],points[133]),midpoint(points[362],points[263])].sort((a,b)=>a[0]-b[0]);
  const mouth=midpoint(points[61],points[291]);
  const anchors=[...eyes,mouth];
  const dx=anchors[1][0]-anchors[0][0],dy=anchors[1][1]-anchors[0][1],gap=Math.hypot(dx,dy);
  const below=(dx*(mouth[1]-anchors[0][1])-dy*(mouth[0]-anchors[0][0]))/(gap*gap);
  if(gap<12||below<.18||below>1.8||Math.abs(dy)>gap*.65)throw new Error('정면에 가까운 얼굴 이미지가 필요해요.');
  const xs=points.slice(0,468).map(p=>p.x),ys=points.slice(0,468).map(p=>p.y);
  const bounds={x:Math.min(...xs),y:Math.min(...ys),width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys)};
  return {anchors,bounds};
}
