import test from 'node:test';
import assert from 'node:assert/strict';
import {gestureGeometry,hitGesture,dragTarget,gazeTarget,faceGazeTarget,deformPoint,gestureMesh} from './gesture-math.mjs';
import engine from './engine.js';
const g={cheeks:[{x:.3,y:.62},{x:.7,y:.62}],chin:{x:.5,y:.88},nose:{x:.5,y:.56},gap:.28,face:{x:.23,y:.25,width:.54,height:.63}};
const idle={pullX:0,pullY:0,lift:0,turn:0,gazeX:0,gazeY:0,cheek:g.cheeks[0]};
test('cheek and chin modes select their own anatomy and reject forehead/eyes',()=>{
 assert.equal(hitGesture('cheek',g.cheeks[0],g).index,0);assert.equal(hitGesture('cheek',g.cheeks[1],g).index,1);
 assert.equal(hitGesture('chin',g.chin,g).kind,'chin');assert.equal(hitGesture('cheek',{x:.5,y:.12},g),null);assert.equal(hitGesture('chin',{x:.5,y:.4},g),null);
});
test('very large drags are bounded and downward chin input never lifts the face',()=>{
 assert.deepEqual(dragTarget('cheek',{x:.3,y:.6},{x:20,y:-20}),{x:.028,y:-.016});
 assert.equal(dragTarget('chin',{x:.5,y:.8},{x:.5,y:1}).lift,0);assert.equal(dragTarget('chin',{x:.5,y:.8},{x:.5,y:0}).lift,1);
});
test('rest preserves every mesh vertex and deformations pin the image border and lower neck',()=>{
 const active={...idle,pullX:-.12,pullY:.05,lift:1,turn:.1};
 for(let y=0;y<=1;y+=.1)for(let x=0;x<=1;x+=.1){const p=deformPoint(x,y,idle,g);assert.ok(Math.abs(p.x-x)<1e-12&&Math.abs(p.y-y)<1e-12);}
 for(const [x,y] of [[0,.5],[1,.5],[.5,0],[.5,1],[.3,1],[.7,1]])assert.deepEqual(deformPoint(x,y,active,g),{x,y});
});
test('a cheek pull follows its direction locally and preserves the other cheek',()=>{
 const state={...idle,pullX:-.1},left=deformPoint(.3,.62,state,g),right=deformPoint(.7,.62,state,g);
 assert.ok(left.x<.3&&left.x>=.3-g.gap*.07);assert.ok(Math.abs(right.x-.7)<1e-12);assert.equal(left.y,.62);
 for(const [x,y] of [[.5,.56],[.5,.75],[.36,.4],[.64,.4]])assert.deepEqual(deformPoint(x,y,state,g),{x,y});
});
test('small faces keep maximum cheek displacement proportional to their eye spacing',()=>{
 for(const gap of [.025,.0325,.06,.14,.28]){
  const geometry={...g,gap},cheek=geometry.cheeks[0],state={...idle,cheek,pullX:-10,pullY:10};
  const p=deformPoint(cheek.x,cheek.y,state,geometry);
  assert.ok(Math.abs(p.x-cheek.x)<=gap*.07+1e-12,'horizontal displacement must follow face size');
  assert.ok(Math.abs(p.y-cheek.y)<=gap*.04+1e-12,'vertical displacement must follow face size');
 }
});
test('the grabbed cheek patch moves together instead of extruding a single central point',()=>{
 for(const gap of [.025,.0325,.14,.28]){
  const geometry={...g,gap},cheek=g.cheeks[0],state={...idle,cheek,pullX:-.028,pullY:.016};
  const center=deformPoint(cheek.x,cheek.y,state,geometry);
  for(const [dx,dy]of [[gap*.12,0],[-gap*.12,0],[0,gap*.08],[0,-gap*.08]]){
   const p=deformPoint(cheek.x+dx,cheek.y+dy,state,geometry);
   assert.ok(Math.abs((p.x-cheek.x-dx)-(center.x-cheek.x))<1e-12);
   assert.ok(Math.abs((p.y-cheek.y-dy)-(center.y-cheek.y))<1e-12);
  }
 }
});
test('extreme cheek pulls preserve triangle orientation on the actual renderer mesh',()=>{
 const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
 for(const gap of [.025,.0325,.06,.14,.28])for(const [pullX,pullY]of [[-10,0],[10,0],[0,-10],[0,10],[-10,-10],[10,10]]){
  const geometry={...g,gap},{uv,indices}=gestureMesh(geometry);
  for(const cheek of geometry.cheeks){
  const state={...idle,cheek,pullX,pullY},vertices=Array.from({length:uv.length/2},(_,i)=>({x:uv[i*2],y:uv[i*2+1]})),deformed=vertices.map(p=>{const d=deformPoint(p.x,p.y,state,geometry);return {x:Math.fround(d.x),y:Math.fround(d.y)};});
  for(let i=0;i<indices.length;i+=3){
   const [a,b,c]=indices.slice(i,i+3),original=cross(vertices[a],vertices[b],vertices[c]);
   assert.ok(original>0&&cross(deformed[a],deformed[b],deformed[c])>original*.45,`folded or pinched mesh: gap=${gap}, pull=${pullX},${pullY}`);
  }
  }
 }
});
test('small cheeks receive enough local mesh samples without increasing the whole image grid',()=>{
 for(const gap of [.025,.0325,.06,.14,.28]){
  const geometry={...g,gap},{uv,indices}=gestureMesh(geometry),xs=[...new Set(Array.from(uv).filter((_,i)=>i%2===0))],ys=[...new Set(Array.from(uv).filter((_,i)=>i%2===1))];
  for(const cheek of geometry.cheeks){
   assert.ok(xs.filter(x=>Math.abs(x-cheek.x)<=gap*.61).length>=12);
   assert.ok(ys.filter(y=>Math.abs(y-cheek.y)<=gap*.53).length>=12);
  }
  assert.equal(xs[0],0);assert.equal(xs.at(-1),1);assert.equal(ys[0],0);assert.equal(ys.at(-1),1);
  assert.ok(uv.length/2<15000);assert.ok(indices.every(i=>i<uv.length/2));
 }
});
test('chin lifting projects front features upward and a little closer without modifying input geometry',()=>{
 const before=JSON.stringify(g),point=deformPoint(.5,.56,{...idle,lift:.8},g);
 assert.ok(point.y<.54);assert.equal(JSON.stringify(g),before);
});
test('gaze changes sign across the face and stays bounded far outside the canvas',()=>{
 assert.ok(gazeTarget({x:.1,y:.4}).x<0);assert.ok(gazeTarget({x:.9,y:.4}).x>0);assert.deepEqual(gazeTarget({x:100,y:-100}),{x:1,y:-1});
});
test('revised cheek release settles without the previous large rubber rebound',()=>{
 const spring=new engine.Spring(260,30);spring.target=-.028;for(let i=0;i<100;i++)spring.step(1/120);assert.ok(Math.abs(spring.value)>.027);
 spring.target=0;let largestRebound=0;for(let i=0;i<480;i++){spring.step(1/120);largestRebound=Math.max(largestRebound,spring.value);}
 assert.ok(largestRebound<.0002);assert.equal(spring.value,0);assert.equal(spring.active,false);
});
test('gesture targets and iris/eye contours follow a different source resolution and crop',()=>{
 const points=Array.from({length:478},()=>({x:300,y:300}));points[152]={x:300,y:450};points[1]={x:300,y:330};
 for(let side=0;side<2;side++){points[468+side*5]={x:250+side*100,y:250};for(let i=0;i<4;i++)points[469+side*5+i]={x:250+side*100+(i%2?8:-8),y:250};}
 const face={points,anchors:[[250,250],[350,250],[300,370]],bounds:{x:200,y:200,width:200,height:250}};
 const first=gestureGeometry(face,{x:100,y:100,width:500,height:500}),second=gestureGeometry(face,{x:100,y:100,width:1000,height:1000});
 assert.equal(first.chin.y,.7);assert.equal(first.eyes[0].points.length,16);assert.equal(second.chin.y,first.chin.y/2);assert.equal(second.gap,first.gap/2);
});

test('native gaze centers on small off-center eyes and follows all four directions',()=>{
 const geometry={eyes:[{center:{x:.22,y:.15}},{center:{x:.26,y:.15}}],gap:.04,face:{height:.08}};
 assert.deepEqual(faceGazeTarget({x:.24,y:.15},geometry),{x:0,y:0});
 assert.ok(faceGazeTarget({x:.20,y:.15},geometry).x<0);
 assert.ok(faceGazeTarget({x:.28,y:.15},geometry).x>0);
 assert.ok(faceGazeTarget({x:.24,y:.12},geometry).y<0);
 assert.ok(faceGazeTarget({x:.24,y:.18},geometry).y>0);
 assert.deepEqual(faceGazeTarget({x:100,y:-100},geometry),{x:1,y:-1});
});
