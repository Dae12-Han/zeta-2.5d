(function (global) {
  'use strict';
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t);};
  // Map three corresponding face points, without changing the base image.
  function affine(source,target) {
    const [[x0,y0],[x1,y1],[x2,y2]]=source;
    const det=(x1-x0)*(y2-y0)-(x2-x0)*(y1-y0);
    if(Math.abs(det)<1) throw new Error('눈과 입의 세 점을 서로 떨어뜨려 주세요.');
    const solve=values=>{
      const u=values[1]-values[0],v=values[2]-values[0];
      const a=(u*(y2-y0)-v*(y1-y0))/det;
      const c=((x1-x0)*v-(x2-x0)*u)/det;
      return [a,c,values[0]-a*x0-c*y0];
    };
    const x=solve(target.map(p=>p[0])),y=solve(target.map(p=>p[1]));
    return [x[0],y[0],x[1],y[1],x[2],y[2]];
  }
  class Spring {
    constructor(k=160,d=26){Object.assign(this,{k,d,value:0,velocity:0,target:0});}
    step(dt){this.velocity+=(this.k*(this.target-this.value)-this.d*this.velocity)*dt;this.value+=this.velocity*dt;if(Math.abs(this.value-this.target)<.0001&&Math.abs(this.velocity)<.001){this.value=this.target;this.velocity=0;}}
    get active(){return Math.abs(this.value-this.target)>.0001||Math.abs(this.velocity)>.001;}
    clear(){this.value=this.velocity=this.target=0;}
  }
  class TouchReaction {
    constructor(){this.eyes=new Spring(280,34);this.smile=new Spring(110,22);this.press=new Spring(180,27);this.tilt=new Spring(220,30);this.hair=new Spring(250,30);this.grip=null;this.holdUntil=0;this.distance=0;this.state='neutral';}
    begin(point,now){this.holdUntil=0;this.distance=0;this.grip={point:{...point},started:now,lastMoved:now};this.press.target=.003;this.state='contact';}
    move(point,now){
      if(!this.grip)return;
      const g=this.grip,dx=point.x-g.point.x,dy=point.y-g.point.y;
      const distance=Math.hypot(dx,dy),dt=clamp((now-g.lastMoved)/1000,.008,.1);
      // Ignore stationary holds and tiny jitter; even a brief genuine stroke earns a response.
      if(distance>.003&&Math.abs(dx)>Math.abs(dy)*.35)this.distance+=Math.min(distance,.15);
      this.tilt.target=clamp(dx/dt*.003,-.006,.006);
      this.hair.target=clamp(dx/dt*.004,-.006,.006);
      if(this.distance>.14&&now-g.started>220){this.eyes.target=1;this.state='eyes-closed';}
      if(this.distance>.38&&now-g.started>650){this.smile.target=1;this.state='smiling';}
      g.point={...point};g.lastMoved=now;
    }
    end(now,cancelled=false){
      if(!this.grip)return false;
      const earned=this.distance>.14;this.grip=null;this.press.target=this.hair.target=this.tilt.target=0;
      if(!cancelled&&earned){this.eyes.target=1;this.holdUntil=now+650;this.state='holding';}
      else {this.eyes.target=this.smile.target=0;this.holdUntil=0;this.state='returning';}
      return earned&&!cancelled;
    }
    reset(){for(const s of this.springs)s.clear();this.grip=null;this.holdUntil=0;this.distance=0;this.state='neutral';}
    get springs(){return [this.eyes,this.smile,this.press,this.tilt,this.hair];}
    step(dt,now){
      if(this.grip&&now-this.grip.lastMoved>90)this.hair.target=this.tilt.target=0;
      if(this.holdUntil&&now>=this.holdUntil){this.holdUntil=0;this.eyes.target=this.smile.target=0;this.state='returning';}
      const steps=Math.max(1,Math.ceil(dt*120));for(let i=0;i<steps;i++)for(const s of this.springs)s.step(dt/steps);
      if(!this.grip&&!this.holdUntil&&!this.springs.some(s=>s.active))this.state='neutral';
    }
    get active(){return !!this.grip||!!this.holdUntil||this.springs.some(s=>s.active);}
  }
  function hitHair(point,zone){return ((point.x-zone.x)/zone.rx)**2+((point.y-zone.y)/zone.ry)**2<1;}
  const api={clamp,smooth,affine,Spring,TouchReaction,hitHair};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else global.ZetaReaction=api;
})(typeof window==='undefined'?{}:window);
