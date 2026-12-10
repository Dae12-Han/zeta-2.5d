import test from 'node:test';
import assert from 'node:assert/strict';
import {portraitLayout,squareMapping} from './portrait-layout.mjs';
test('whole-image square mapping preserves portrait and landscape coordinates',()=>{
 assert.deepEqual(squareMapping(400,800),{x:-200,y:0,width:800,height:800});
 assert.deepEqual(squareMapping(800,400),{x:0,y:-200,width:800,height:800});
});
test('face and complete artwork stay above dialogue across compositions and viewports',()=>{
 for(const [w,h,face]of [[512,512,{x:100,y:110,width:300,height:340}],[1086,1448,{x:350,y:260,width:300,height:370}],[960,1280,{x:300,y:200,width:350,height:420}]]){
  for(const [vw,vh,dt]of [[1720,992,700],[420,820,540],[1246,1515,1180],[420,560,260]]){
   const l=portraitLayout({imageWidth:w,imageHeight:h,faceBounds:face,viewportWidth:vw,viewportHeight:vh,dialogueTop:dt});
   assert.ok(l.face.height<=vh*.26+.001);assert.ok(l.image.y+l.image.height<=dt-24+.001);
   assert.ok(l.image.x>=19.99);assert.ok(l.image.x+l.image.width<=vw-19.99);
   assert.ok(l.face.y+l.face.height<dt);assert.ok(l.scale<=2);
  }
 }
});
test('a tiny transparent corner stays a photograph; broad alpha selects cutout',()=>{
 const base={imageWidth:100,imageHeight:100,viewportWidth:1000,viewportHeight:800};
 assert.equal(portraitLayout({...base,alphaCoverage:1/64}).mode,'photo');
 assert.equal(portraitLayout({...base,alphaCoverage:.5}).mode,'cutout');
 assert.equal(portraitLayout(base).face,null);
});

test('transparent full-body artwork frames the face while the body can continue behind dialogue',()=>{
 const l=portraitLayout({imageWidth:900,imageHeight:1600,faceBounds:{x:380,y:160,width:120,height:150},alphaCoverage:.6,viewportWidth:420,viewportHeight:820,dialogueTop:570});
 assert.equal(l.mode,'cutout');assert.ok(l.face.height>150);assert.ok(l.face.y>108);assert.ok(l.face.y+l.face.height<570);assert.ok(l.face.x>24);assert.ok(l.face.x+l.face.width<396);
});
