// Hit-area -> motion mapping follows the interaction design documented by
// pixi-live2d-display / Open-LLM-VTuber; no Live2D model or SDK is imported.
export const modes={
 lean:{label:'손바닥에 볼 기대기',hint:'볼 아래 원을 누른 채 잠깐 기다려 보세요. 기대오면 손을 천천히 움직여도 좋아요.',action:'*볼을 손바닥으로 살며시 받쳐 준다.*'},
 tickle:{label:'턱 아래 간지럽히기',hint:'턱 아래 원을 누른 채 짧게 좌우로 여러 번 간질여 보세요.',action:'*턱 아래를 손끝으로 살살 간질인다.*'},
 flick:{label:'이마에 가벼운 딱밤',hint:'이마의 원을 누르고 조금 아래로 당겼다가 놓아 보세요.',action:'*장난스럽게 이마에 아주 가벼운 딱밤을 놓는다.*'},
 kiss:{label:'볼에 뽀뽀',hint:'💋 표시를 볼까지 끌어 놓거나, 볼의 원을 톡 눌러 보세요.',action:'*볼에 가볍게 입을 맞춘다.*'},
 boop:{label:'코끝 톡',hint:'코끝의 원을 가볍게 톡 눌러 보세요.',action:'*손끝으로 코끝을 가볍게 톡 건드린다.*'},
 cheek:{label:'볼 살짝 당기기',hint:'볼의 원을 누르고 살짝 당겨 보세요. 이제 작은 범위만 움직여요.',action:'*장난스럽게 볼을 아주 살짝 잡아당겼다가 놓는다.*'},
 chin:{label:'턱 들어 올리기',hint:'턱 아래 원을 누른 채 위로 천천히 올려 보세요.',action:'*턱을 살짝 받쳐 들어 올리며 눈을 맞춘다.*'},
 gaze:{label:'시선 따라오기',hint:'사진 위에서 마우스나 손가락을 움직여 보세요.',action:'*눈앞에서 손가락을 천천히 움직여 시선을 끈다.*'}
};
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
