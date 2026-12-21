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

// A tall transparent sprite can have a large empty margin above its head.
export function portraitFaceCrop({width,height,cols,rows,bits}){
  if(width>=height)return null;
  const threshold=Math.ceil(cols/12);
  // Normalize the top edge so different sprite resolutions give the same crop.
  const normalizedRows=Math.round(height/width*96);
  for(let y=0;y<rows*.45;y++){
    let opaque=0;
    for(let x=0;x<cols;x++){
      const pixel=y*cols+x;
      if(bits[pixel>>3]&(1<<(pixel&7)))opaque++;
    }
    if(opaque<threshold)continue;
    const top=Math.round(y/rows*normalizedRows)/normalizedRows;
    if(top<.15)return null;
    // Skip the empty margin and start below hair tips or ears.
    const side=Math.min(width,height*.3);
    return [(width-side)/2,height*(top+.08),side,side];
  }
  return null;
}
