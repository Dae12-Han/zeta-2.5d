import test from 'node:test';
import assert from 'node:assert/strict';
import {describeFace,portraitFaceCrop} from './face-geometry.mjs';

function fixture(scale=1,ox=0,oy=0){
  const points=Array.from({length:478},()=>({x:ox+300*scale,y:oy+250*scale}));
  for(const [i,x,y] of [[0,200,120],[1,400,380],[33,230,220],[133,270,220],[362,330,225],[263,370,225],[61,270,310],[291,330,310]]){
    points[i]={x:ox+x*scale,y:oy+y*scale};
  }
  return points;
}

test('face bounds use the outline and eye centers are ordered from screen left',()=>{
  const points=fixture();
  points[470]={x:0,y:0};
  [points[33],points[362]]=[points[362],points[33]];
  [points[133],points[263]]=[points[263],points[133]];
  assert.deepEqual(describeFace(points),{
    anchors:[[250,220],[350,225],[300,310]],
    bounds:{x:200,y:120,width:200,height:260}
  });
  const smaller=describeFace(fixture(.5,150,40));
  assert.deepEqual(smaller.bounds,{x:250,y:100,width:100,height:130});
  assert.deepEqual(smaller.anchors,[[275,150],[325,152.5],[300,195]]);
});
test('invalid and nearly collinear face landmarks are rejected',()=>{
  assert.throws(()=>describeFace([]));
  const nonfinite=fixture();nonfinite[3].x=NaN;assert.throws(()=>describeFace(nonfinite));
  const flat=fixture();flat[61].y=220;flat[291].y=220;assert.throws(()=>describeFace(flat));
});

test('the face retry crops a tall sprite below transparent padding and ignores isolated pixels',()=>{
  const coverage = {width: 480, height: 960, cols: 96, rows: 192, bits: new Uint8Array(2304)};
  const mark = (x,y) => {
    const i=y*coverage.cols+x;
    coverage.bits[i>>3]|=1<<(i&7);
  };
  for(let y=0;y<10;y++)mark(10,y);
  for(let x=40;x<60;x++)mark(x,48);
  assert.deepEqual(portraitFaceCrop(coverage),[96,316.8,288,288]);
  assert.equal(portraitFaceCrop({...coverage,width:900,height:500}),null);
  for(let x=0;x<coverage.cols;x++)mark(x,0);
  assert.equal(portraitFaceCrop(coverage),null);
});
