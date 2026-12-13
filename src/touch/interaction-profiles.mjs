// Hit-area -> motion mapping follows the interaction design documented by
// pixi-live2d-display / Open-LLM-VTuber; no Live2D model or SDK is imported.
export {modes} from './gesture-catalog.mjs';
export const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export const flickCharge=(start,p)=>clamp((p.y-start.y)/.12,0,.65);
export class TickleTracker{
 constructor(point,now){this.point={...point};this.started=now;this.lastMoved=now;this.direction=0;this.turns=0;this.distance=0;}
 move(point,now){
  const dx=point.x-this.point.x;if(Math.abs(dx)<.004)return this.level(now);
  const direction=Math.sign(dx);if(now-this.lastMoved>650){this.turns=0;this.distance=0;this.direction=0;}
  if(this.direction&&direction!==this.direction)this.turns++;
  this.direction=direction;this.distance+=Math.min(Math.abs(dx),.08);this.point={...point};this.lastMoved=now;return this.level(now);
 }
 get earned(){return this.turns>=2&&this.distance>=.08&&this.lastMoved-this.started>=180;}
 level(now){if(!this.earned||now-this.started<180)return 0;return Math.min(1,this.turns/5)*clamp(1-(now-this.lastMoved)/420,0,1);}
}
