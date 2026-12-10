import {Timeline,TextReveal,paginateBeats} from './reading.mjs';
export class NovelView {
 constructor({onChange,onSpeaker,onRead=()=>{}}) {
  this.timeline=new Timeline();this.reveal=new TextReveal();
  this.base='';this.dirty=false;this.onChange=onChange;this.onSpeaker=onSpeaker;this.onRead=onRead;this.story=[];
  this.root=document.querySelector('#novel');this.input=this.root.querySelector('textarea');
  this.line=this.root.querySelector('[data-line]');this.raf=0;this.pageSize=innerWidth<650?84:170;
  this.chip=this.root.querySelector('[data-action-chip]');this.chip.addEventListener('click',()=>this.compose(true));
  this.input.addEventListener('input',()=>{this.dirty=this.input.value!==this.base;onChange();});
  document.querySelector('#novel-mode').addEventListener('click',()=>{
   document.body.classList.toggle('novel-mode');
   document.querySelector('#novel-mode').setAttribute('aria-pressed',String(this.active));
   this.root.hidden=!this.active;this.render();onChange();
  });
  this.root.querySelector('[data-prev]').addEventListener('click',()=>this.step(-1));
  this.root.querySelector('[data-next]').addEventListener('click',()=>this.advance());
  this.line.addEventListener('click',()=>this.advance());
  this.line.addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();this.advance();}});
  this.root.querySelector('[data-refresh-draft]').addEventListener('click',()=>{this.accept(this.latest);onChange();});
  document.querySelector('#compose-open').addEventListener('click',()=>this.compose(true));
  document.querySelector('#compose-close').addEventListener('click',()=>this.compose(false));
  for(const [id,key] of [['scene-touch','touchOpen'],['scene-settings','settingsOpen']]) {
   document.querySelector('#'+id).addEventListener('click',event=>{
    const open=document.body.dataset[key]!=='true';document.body.dataset[key]=String(open);
    event.currentTarget.setAttribute('aria-expanded',String(open));
   });
  }
 }
 get active(){return document.body.classList.contains('novel-mode');}
 get text(){return this.input.value;}
 compose(open){
  document.body.dataset.composing=String(open);
  document.querySelector('#compose-open').setAttribute('aria-expanded',String(open));
  if(open){document.body.dataset.touchOpen='false';document.querySelector('#scene-touch').setAttribute('aria-expanded','false');this.input.focus();}
 }
 accept(text=''){this.base=text;this.input.value=text;this.dirty=false;if(!text)this.chip.hidden=true;this.renderConflict();}
 prepared(action){this.chip.textContent='✓ '+action+' · 대답에 준비됨';this.chip.hidden=false;document.body.dataset.touchOpen='false';document.querySelector('#scene-touch').setAttribute('aria-expanded','false');}
 sync(context,reset=false){
  this.story=context.story||[];
  if(reset){this.timeline.reset();this.chip.hidden=true;this.accept(context.draft);this.lastSpeaker='';this.waiting=null;this.compose(false);}
  this.latest=context.draft;
  if(!this.dirty)this.accept(context.draft);
  this.input.disabled=!context.editable;this.input.maxLength=context.maxLength;
  this.timeline.update(paginateBeats(context.story,this.pageSize));
  if(this.waiting){
   const index=this.timeline.beats.findIndex(b=>!this.waiting.has(b.messageId)&&b.kind!=='user');
   if(index>=0){this.timeline.index=index;this.waiting=null;document.body.dataset.awaiting='false';}
  }
  this.renderConflict();this.render();
 }
 waitForReply(){this.waiting=new Set(this.timeline.beats.map(b=>b.messageId));document.body.dataset.awaiting='true';}
 sent(){this.compose(false);}
 clear(){
  this.story=[];
  this.latest='';this.accept();this.timeline.reset();this.waiting=null;
  this.input.disabled=true;document.body.dataset.awaiting='false';this.render();
 }
 renderConflict(){this.root.querySelector('[data-conflict]').hidden=!(this.dirty&&this.latest!==this.base);}
 step(delta){this.timeline.step(delta);this.render();}
 advance(){
  if(!this.reveal.complete){this.line.textContent=this.reveal.finish();this.updateCue();this.notifyRead();return;}
  this.step(1);
 }
 updateCue(){
  const hasNext=this.timeline.index<this.timeline.beats.length-1;
  this.root.querySelector('[data-read-cue]').textContent=!this.reveal.complete?'클릭하면 바로 읽기':hasNext?'클릭하여 계속 ▷':'이제, 당신의 차례예요';
 }
 paint(){
  this.line.textContent=this.reveal.tick(performance.now());this.updateCue();this.notifyRead();
  if(!this.reveal.complete)this.raf=requestAnimationFrame(()=>this.paint());else this.raf=0;
 }
 notifyRead(){
  const beat=this.timeline.current,source=this.story.find(b=>b.id===(beat?.sourceId||beat?.id));
  this.onRead({active:this.active,beat,source,visibleText:this.line.textContent});
 }
 render(){
  const t=this.timeline,b=t.current;
  this.root.querySelector('[data-speaker]').textContent=b?(b.kind==='narration'?'':b.kind==='user'?`${b.speaker||'나'}`:b.speaker):'연결을 기다리는 중';
  this.root.querySelector('[data-progress]').textContent=t.beats.length?`${String(t.index+1).padStart(2,'0')} / ${String(t.beats.length).padStart(2,'0')}`:'—';
  this.root.querySelector('[data-prev]').disabled=t.index===0;
  this.root.querySelector('[data-next]').disabled=!b||t.index>=t.beats.length-1;
  const text=b?.text||'제타 대화방을 연결하면, 지금 이어가던 이야기가 이곳에 펼쳐져요.';
  this.line.dataset.kind=b?.kind||'narration';this.line.setAttribute('aria-label',text);
  this.reveal.set(b?.id||'empty',text,performance.now());
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)this.reveal.finish();
  if(!this.raf)this.paint();
  else{this.line.textContent=this.reveal.tick(performance.now());this.updateCue();this.notifyRead();}
  if(this.active&&b?.kind==='speech'&&b.speaker!==this.lastSpeaker){this.lastSpeaker=b.speaker;this.onSpeaker(b);}
 }
}
