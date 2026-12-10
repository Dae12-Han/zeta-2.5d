import test from 'node:test';
import assert from 'node:assert/strict';
import {describeFace,automaticPack,manualPack,faceFromAnchors} from './face-geometry.mjs';
import reaction from '../touch/engine.js';

function fixture(scale=1,ox=0,oy=0){
  const points=Array.from({length:478},(_,i)=>({x:ox+scale*(300+100*Math.cos(i/478*Math.PI*2)),y:oy+scale*(250+130*Math.sin(i/478*Math.PI*2))}));
  const contours=[[33,7,163,144,145,153,154,155,133,173,157,158,159,160,161,246],[362,382,381,380,374,373,390,249,263,466,388,387,386,385,384,398]];
  contours.forEach((ids,side)=>ids.forEach((id,i)=>{const angle=Math.PI+i/ids.length*Math.PI*2;points[id]={x:ox+scale*(250+side*100+20*Math.cos(angle)),y:oy+scale*(220+side*5+18*Math.sin(angle))};}));
  for(const [i,x,y] of [[33,230,220],[133,270,220],[362,330,225],[263,370,225],[61,270,310],[291,330,310]])points[i]={x:ox+x*scale,y:oy+y*scale};
  return points;
}
test('different face positions and resolutions produce independent anchors and exact registration',()=>{
  const base=describeFace(fixture()),joy=describeFace(fixture(.55,150,40));
  const layout=automaticPack(base,joy,[1200,2000],[600,700]),matrix=reaction.affine(layout.anchors.joy,layout.anchors.base);
  layout.anchors.joy.forEach(([x,y],i)=>{
    assert.ok(Math.abs(matrix[0]*x+matrix[2]*y+matrix[4]-layout.anchors.base[i][0])<1e-6);
    assert.ok(Math.abs(matrix[1]*x+matrix[3]*y+matrix[5]-layout.anchors.base[i][1])<1e-6);
  });
  assert.notDeepEqual(layout.anchors.base,layout.anchors.joy);
  assert.ok(Math.abs(joy.eyeRadii[0][0]/base.eyeRadii[0][0]-.55)<1e-6);
});
test('automatic crops stay inside either image and hair targets remain reachable after reframing',()=>{
  const base=describeFace(fixture()),joy=describeFace(fixture(.55,150,40));
  const layout=automaticPack(base,joy,[627,627],[600,700]);
  for(const [key,size] of [['base',[627,627]],['joy',[600,700]]]){
    const v=layout.calibrationViews[key];assert.ok(v.x>=0&&v.y>=0&&v.x+v.width<=size[0]+1e-6&&v.y+v.height<=size[1]+1e-6);
  }
  assert.ok(reaction.hitHair({x:layout.hairHit.x,y:layout.hairHit.y},layout.hairHit));
  assert.ok(layout.view.x+layout.view.width<=627&&layout.view.y+layout.view.height<=627);
});
test('invalid and nearly collinear face landmarks do not silently enable automatic alignment',()=>{
  assert.throws(()=>describeFace([]));
  const nonfinite=fixture();nonfinite[3].x=NaN;assert.throws(()=>describeFace(nonfinite));
  const flat=fixture();flat[61].y=220;flat[291].y=220;assert.throws(()=>describeFace(flat));
});
test('eye masks cover a tall anime eye instead of leaving its original lower iris visible',()=>{
  const points=fixture(),face=describeFace(points),ids=[33,7,163,144,145,153,154,155,133,173,157,158,159,160,161,246];
  const [x,y]=face.eyeCenters[0],[rx,ry]=face.eyeRadii[0];
  for(const i of ids)assert.ok(Math.hypot((points[i].x-x)/rx,(points[i].y-y)/ry)<.72);
});
test('manual fallback uses each selected image size instead of a previous character profile',()=>{
  const layout=manualPack([300,600],[900,450]);
  assert.deepEqual(layout.anchors.base[0],[120,240]);assert.deepEqual(layout.anchors.joy[0],[360,180]);
  assert.equal(layout.calibrationViews.joy.width,900);
});
test('manual points reframe the actual face and reject upside-down or missing mouth placement',()=>{
  const anchors=[[240,500],[360,500],[300,610]],face=faceFromAnchors(anchors);
  const layout=automaticPack(face,face,[600,1200],[600,1200]);
  assert.ok(layout.view.y>0);assert.ok(layout.hairHit.y>0&&layout.hairHit.y<1);
  anchors[0][0]=999;assert.equal(face.anchors[0][0],240);
  assert.throws(()=>faceFromAnchors([[240,500],[360,500],[300,490]]));
});
