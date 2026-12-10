const assert=require('node:assert/strict');
const {test}=require('node:test');
const {affine,TouchReaction,hitHair}=require('./engine.js');
const pack=require('../../assets/characters/pack.json');

test('face registration maps the three real Zeta landmarks without changing base coordinates',()=>{
  const original=JSON.stringify(pack.anchors.base),m=affine(pack.anchors.joy,pack.anchors.base);
  for(let i=0;i<3;i++){
    const [x,y]=pack.anchors.joy[i],[tx,ty]=pack.anchors.base[i];
    assert.ok(Math.abs(m[0]*x+m[2]*y+m[4]-tx)<1e-8);
    assert.ok(Math.abs(m[1]*x+m[3]*y+m[5]-ty)<1e-8);
  }
  assert.equal(JSON.stringify(pack.anchors.base),original);
  assert.throws(()=>affine([[0,0],[1,1],[2,2]],[[0,0],[1,0],[0,1]]));
});
test('a stationary press and tiny pointer jitter never become a smile or an action',()=>{
  const r=new TouchReaction();r.begin({x:.4,y:.15},0);
  for(let t=16;t<2000;t+=16){r.move({x:.4+(t%32?.001:0),y:.15},t);r.step(.016,t);}
  assert.equal(r.eyes.target,0);assert.equal(r.smile.target,0);assert.equal(r.end(2000),false);
});
test('slow horizontal strokes close the eyes before the smile and then return fully to rest',()=>{
  const r=new TouchReaction();r.begin({x:.3,y:.14},0);let firstEyes=0,firstSmile=0;
  for(let t=16;t<2400;t+=16){r.move({x:.45-.15*Math.cos(t/2400*Math.PI*6),y:.14},t);r.step(.016,t);if(r.eyes.target&&!firstEyes)firstEyes=t;if(r.smile.target&&!firstSmile)firstSmile=t;}
  assert.ok(firstEyes>0&&firstEyes<firstSmile);assert.ok(r.eyes.value>.99&&r.smile.value>.99);
  assert.equal(r.end(2400),true);r.step(.016,2600);assert.equal(r.eyes.target,1);
  for(let t=2616;t<5500;t+=16)r.step(.016,t);
  assert.equal(r.state,'neutral');assert.equal(r.eyes.value,0);assert.equal(r.smile.value,0);
});
test('pointer cancellation never commits an action and face/torso are outside the hair hit region',()=>{
  const r=new TouchReaction();r.begin({x:.4,y:.1},0);r.move({x:.6,y:.1},500);
  assert.equal(r.end(600,true),false);assert.equal(r.eyes.target,0);
  assert.equal(hitHair({x:.45,y:.1},pack.hairHit),true);
  assert.equal(hitHair({x:.45,y:.5},pack.hairHit),false);
});
test('a brief real stroke earns eye closure on release, while a smile still needs sustained petting',()=>{
  const r=new TouchReaction();r.begin({x:.24,y:.13},0);r.move({x:.66,y:.13},25);
  assert.equal(r.smile.target,0);assert.equal(r.end(40),true);assert.equal(r.eyes.target,1);
});
