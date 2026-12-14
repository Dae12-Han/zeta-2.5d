import {Timeline,TextReveal,paginateBeats} from './reading.mjs';
export class NovelView {
 constructor({onChange,onRead=()=>{},onMode=()=>true,onPrepared=()=>{}}) {
  this.timeline=new Timeline();this.reveal=new TextReveal();
  this.base='';this.dirty=false;this.onChange=onChange;this.onRead=onRead;this.story=[];
  this.onMode=onMode;this.onPrepared=onPrepared;
  this.root=document.querySelector('#novel');this.input=this.root.querySelector('textarea');
  this.line=this.root.querySelector('[data-line]');this.raf=0;this.pageSize=innerWidth<650?84:170;
  this.next=this.root.querySelector('[data-next]');this.cue=this.root.querySelector('[data-read-cue]');
  this.composeButton=this.root.querySelector('#compose-open');
  this.replySpeaker=this.root.querySelector('[data-reply-speaker]');
  this.chip=this.root.querySelector('[data-action-chip]');this.chip.addEventListener('click',()=>this.compose(true));
  this.input.addEventListener('input',()=>{this.dirty=this.input.value!==this.base;onChange();});
  const delivery=document.querySelector('.scene-delivery'),send=document.querySelector('#send');
  const originalSendLabel=send.textContent;
  const deliveryParent=delivery.parentNode,deliveryNext=delivery.nextSibling;
  const composeSheet=this.root.querySelector('.compose-sheet');
  document.querySelector('#novel-mode').addEventListener('click',()=>{
   document.body.classList.toggle('novel-mode');
   if(this.active)composeSheet.append(delivery);
   else deliveryParent.insertBefore(delivery,deliveryNext);
   send.textContent=this.active?'대답하기 ↗':originalSendLabel;
   document.querySelector('#novel-mode').setAttribute('aria-pressed',String(this.active));
   this.root.hidden=!this.active;this.render();onChange();
  });
  this.root.querySelector('[data-prev]').addEventListener('click',()=>this.step(-1));
  this.next.addEventListener('click',()=>this.advance());
  this.line.addEventListener('click',()=>this.advance());
  this.line.addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();this.advance();}});
  this.root.querySelector('[data-refresh-draft]').addEventListener('click',()=>{this.accept(this.latest);onChange();});
 }
 get active(){return document.body.classList.contains('novel-mode');}
 get text(){return this.input.value;}
 get hasNext(){return this.timeline.index<this.timeline.beats.length-1;}
 get nextIsReply(){
  const beat=this.timeline.current;
  return Boolean(beat&&beat.kind!=='user'&&!this.hasNext&&!this.waiting&&!this.input.disabled);
 }
 compose(open){return this.onMode?.(open?'compose':'reading')!==false;}
 accept(text=''){this.base=text;this.input.value=text;this.dirty=false;if(!text)this.chip.hidden=true;this.renderConflict();}
 prepared(action){this.chip.textContent='✓ '+action+' · 대답에 준비됨';this.chip.hidden=false;this.onPrepared?.();}
 sync(context,reset=false){
  this.story=context.story||[];
  if(reset){this.timeline.reset();this.chip.hidden=true;this.accept(context.draft);this.waiting=null;this.compose(false);}
  this.latest=context.draft;
  if(!this.dirty)this.accept(context.draft);
  this.input.disabled=!context.editable;this.input.maxLength=context.maxLength;
  this.replySpeaker.textContent=context.player?.name||'나';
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
  if(this.nextIsReply)this.compose(true);
  else if(this.hasNext)this.step(1);
 }
 updateCue(){
  this.cue.textContent=!this.reveal.complete?'클릭하면 바로 읽기':this.hasNext?'클릭하여 계속 ▷':this.nextIsReply?'이제, 내 차례':'';
  this.next.setAttribute('aria-label',this.nextIsReply&&this.reveal.complete?'내 차례로':'다음 대사');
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
  this.next.disabled=!this.hasNext&&!this.nextIsReply;
  this.composeButton.hidden=this.nextIsReply;
  this.composeButton.disabled=this.input.disabled||Boolean(this.waiting);
  const text=b?.text||'제타 대화방을 연결하면, 지금 이어가던 이야기가 이곳에 펼쳐져요.';
  this.line.dataset.kind=b?.kind||'narration';this.line.setAttribute('aria-label',text);
  this.reveal.set(b?.id||'empty',text,performance.now());
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)this.reveal.finish();
  if(!this.raf)this.paint();
  else{this.line.textContent=this.reveal.tick(performance.now());this.updateCue();this.notifyRead();}
 }
}
