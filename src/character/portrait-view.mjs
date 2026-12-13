import {portraitLayout} from './portrait-layout.mjs';
import {distanceTransform} from '../scene/interaction-cues.mjs';
export class PortraitView{
 constructor(stage){
  this.stage=stage;this.fallback=document.createElement('img');this.fallback.className='portrait-fallback';this.fallback.alt='터치할 얼굴을 찾지 못한 원본 이미지';stage.append(this.fallback);this.frame=document.createElement('div');this.frame.className='portrait-frame';stage.append(this.frame);
  this.observer=new ResizeObserver(()=>this.layout());this.observer.observe(document.querySelector('#novel'));
  window.addEventListener('resize',()=>this.layout());
 }
 set(metrics,preview,name){
  this.metrics=metrics;document.body.style.setProperty('--portrait-backdrop',`url("${preview}")`);
  document.querySelector('[data-touch-target]').textContent=metrics.prepared?`대화 상대 · ${name} · 준비한 외형`:`손길을 받을 캐릭터 · ${name}`;this.layout();
 }
 setDistance(level){
  const transform=distanceTransform(level);this.distance=transform.level;this.stage.style.transform='scale('+transform.scale+')';
  this.stage.dataset.distance=String(this.distance);
  document.body.style.setProperty('--scene-depth',String(this.distance));
 }
 setLook(offset){
  this.look=Math.max(-1,Math.min(1,offset));this.stage.style.translate=(-this.look*innerWidth*.48)+'px 0';
  document.body.style.setProperty('--eye-turn',String(this.look));
  document.body.style.setProperty('--eye-pan-cover',String(Math.abs(this.look)*.1));
 }
 layout(){
  if(!this.metrics)return;
  const dialogue=document.querySelector('#novel').getBoundingClientRect();
  const layout=portraitLayout({...this.metrics,viewportWidth:innerWidth,viewportHeight:innerHeight,dialogueTop:dialogue.top||innerHeight-240});
  document.body.dataset.portrait=layout.mode;
  for(const [key,value]of Object.entries({size:layout.side,x:layout.x,y:layout.y}))this.stage.style.setProperty('--portrait-'+key,value+'px');
  const r=layout.image;
  const face=layout.face;
  this.stage.style.transformOrigin=face?(face.x-layout.x+face.width/2)+'px '+(face.y-layout.y+face.height*.6)+'px':'50% 35%';
  this.setDistance(this.distance||0);
  this.setLook(this.look||0);
  Object.assign(this.frame.style,{left:r.x-layout.x+'px',top:r.y-layout.y+'px',width:r.width+'px',height:r.height+'px'});
  // Plain diagnostics are observable DOM attributes, not a separate layout path.
  this.stage.dataset.layout=JSON.stringify({mode:layout.mode,face:layout.face,image:layout.image,dialogueTop:dialogue.top});
 }
}
