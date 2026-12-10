import {portraitLayout} from './portrait-layout.mjs';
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
 layout(){
  if(!this.metrics)return;
  const dialogue=document.querySelector('#novel').getBoundingClientRect();
  const layout=portraitLayout({...this.metrics,viewportWidth:innerWidth,viewportHeight:innerHeight,dialogueTop:dialogue.top||innerHeight-240});
  document.body.dataset.portrait=layout.mode;
  for(const [key,value]of Object.entries({size:layout.side,x:layout.x,y:layout.y}))this.stage.style.setProperty('--portrait-'+key,value+'px');
  const r=layout.image;
  Object.assign(this.frame.style,{left:r.x-layout.x+'px',top:r.y-layout.y+'px',width:r.width+'px',height:r.height+'px'});
  // Plain diagnostics are observable DOM attributes, not a separate layout path.
  this.stage.dataset.layout=JSON.stringify({mode:layout.mode,face:layout.face,image:layout.image,dialogueTop:dialogue.top});
 }
}
