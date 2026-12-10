const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const ease=n=>{const t=clamp(n,0,1);return t*t*(3-2*t);};

export const leanTiming={wait:650,approach:1100,linger:650,return:1000};

// A sustained touch, not a drag: wait -> approach -> rest -> linger -> return.
// Coordinates and movement limits scale with the detected distance between eyes.
export class PalmLean{
 constructor(point,side,gap,now){
  this.origin={...point};this.point={...point};this.stablePoint={...point};
  this.side=side;this.gap=gap;this.started=this.stableSince=now;
  this.releasedAt=null;this.releaseAmount=0;this.earned=false;this.peak=0;this.outside=false;
 }
 move(point,now){
  if(this.releasedAt!==null)return;
  this.point={...point};
  this.outside=Math.hypot(point.x-this.origin.x,point.y-this.origin.y)>this.gap*.65;
  if(this.outside){this.earned=false;this.stableSince=now;this.stablePoint={...point};return;}
  if(!this.earned&&Math.hypot(point.x-this.stablePoint.x,point.y-this.stablePoint.y)>this.gap*.13){
   this.stableSince=now;this.stablePoint={...point};
  }
 }
 sample(now){
  let amount=0,stage='idle';
  const waited=now-this.stableSince;
  if(this.releasedAt===null){
   if(this.outside)stage='outside';
   else{
    amount=ease((waited-leanTiming.wait)/leanTiming.approach);
    stage=waited<leanTiming.wait?'waiting':amount<1?'leaning':'nestled';
    if(amount>=.6)this.earned=true;
   }
  }else if(this.releaseAmount>0){
   const elapsed=now-this.releasedAt;
   amount=this.releaseAmount*(1-ease((elapsed-leanTiming.linger)/leanTiming.return));
   stage=elapsed<leanTiming.linger?'lingering':amount>0?'returning':'idle';
  }
  this.peak=Math.max(this.peak,amount);
  return {amount,stage,active:!['idle','outside'].includes(stage),side:this.side,
   progress:clamp(waited/leanTiming.wait,0,1),
   followX:clamp(this.point.x-this.origin.x,-this.gap*.10,this.gap*.10),
   followY:clamp(this.point.y-this.origin.y,-this.gap*.07,this.gap*.07)};
 }
 release(now,cancelled=false){
  const current=this.sample(now),committed=this.earned&&!this.outside&&!cancelled;
  this.releaseAmount=committed?current.amount:0;this.releasedAt=now;
  return committed;
 }
}
