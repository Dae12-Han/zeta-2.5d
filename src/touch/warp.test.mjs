import test from 'node:test';
import assert from 'node:assert/strict';
import {makeWarpFrame,warpLayout} from './warp.mjs';
const width=64,height=64;
function pixels(){return Uint8ClampedArray.from({length:width*height*4},(_,i)=>i%4===3?255:(Math.floor(i/4)*13+i%4*31)%256);}
const layout={eyes:[{center:[20,22],width:12},{center:[44,22],width:12}],mouth:[32,49],mouthWidth:20};
test('zero reaction preserves every source pixel exactly',()=>{
 const source=pixels(),result=makeWarpFrame(source,width,height,layout,0,0);assert.deepEqual(result,source);assert.notEqual(result,source);
});
test('closed eyes change only the eye neighbourhood and preserve original hair/background',()=>{
 const source=pixels(),copy=source.slice(),result=makeWarpFrame(source,width,height,layout,1,0);assert.deepEqual(source,copy);assert.notDeepEqual(result,source);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(y<10||y>34||x<5||x>59){const offset=(y*width+x)*4;assert.deepEqual(result.slice(offset,offset+4),source.slice(offset,offset+4));}
});
test('smile is an additional local mouth deformation rather than a second image',()=>{
 const source=pixels(),eyes=makeWarpFrame(source,width,height,layout,1,0),smile=makeWarpFrame(source,width,height,layout,1,1);assert.notDeepEqual(eyes,smile);
 assert.deepEqual(eyes.slice(0,width*30*4),smile.slice(0,width*30*4));assert.equal(smile.length,source.length);
});
test('eye and mouth geometry follows the detected face and crop scale',()=>{
 const face={anchors:[[140,150],[180,150],[160,180]],eyeRadii:[[19,15],[19,15]],mouthRadius:[24,12]};
 const first=warpLayout(face,{x:100,y:100,width:100,height:100},100),second=warpLayout(face,{x:100,y:100,width:100,height:100},200);
 assert.deepEqual(first.eyes[0].center,[40,50]);assert.deepEqual(second.eyes[0].center,[80,100]);assert.equal(second.mouthWidth,first.mouthWidth*2);
});
