import {Timeline,TextReveal,paginateBeats,sentReplyParts} from './reading.mjs';

function resolvePlayer(player,previous){
 if(!player||(!player.url&&previous?.name===player.name))return previous;
 return player;
}

function newUserMessage(previous,story,order){
 const anchor=order.findLastIndex(id=>previous.has(id));
 if(anchor<0)return [];
 const newer=new Set(order.slice(anchor+1));
 const message=story.findLast(beat=>beat.kind==='user'&&newer.has(beat.messageId));
 return message?story.filter(beat=>beat.kind==='user'&&beat.messageId===message.messageId):[];
}

function replyKey(parts){
 const runs=[];
 for(const part of parts){
  const text=part.text;
  if(!text)continue;
  const isAction=Boolean(part.isAction),last=runs.at(-1);
  if(last?.isAction===isAction)last.text+=text;
  else runs.push({text,isAction});
 }
 return JSON.stringify(runs);
}

export class NovelView {
 constructor({onChange,onChoice=()=>{},onRead=()=>{},onMode=()=>true,onPrepared=()=>{}}) {
  this.timeline=new Timeline();this.reveal=new TextReveal();
  this.base='';this.dirty=false;this.awaitingDraftSync=false;this.onChange=onChange;this.onRead=onRead;this.story=[];
  this.observedMessages=new Set();
  this.onMode=onMode;this.onPrepared=onPrepared;this.onChoice=onChoice;
  this.choiceNotice='';
  this.root=document.querySelector('#novel');this.input=this.root.querySelector('textarea');
  this.line=this.root.querySelector('[data-line]');this.raf=0;this.pageSize=innerWidth<650?84:170;
  this.next=this.root.querySelector('[data-next]');this.cue=this.root.querySelector('[data-read-cue]');
  this.composeButton=this.root.querySelector('#compose-open');
  this.replySpeaker=this.root.querySelector('[data-reply-speaker]');
  this.replyStatus=this.root.querySelector('[data-reply-status]');
  this.replyBack=this.root.querySelector('[data-reply-back]');
  this.chip=this.root.querySelector('[data-action-chip]');this.chip.addEventListener('click',()=>this.compose(true));
  this.input.addEventListener('input',()=>{this.markDraftEdited();onChange();});
  const delivery=document.querySelector('.scene-delivery'),send=document.querySelector('#send');
  this.replyChoices=this.root.querySelector('[data-reply-choices]');
  this.replyOptions=this.root.querySelector('[data-reply-options]');
  this.choicesStatus=this.root.querySelector('[data-choices-status]');
  this.replyEditor=this.root.querySelector('[data-reply-editor]');
  this.directReply=this.root.querySelector('[data-direct-reply]');
  this.directReply.addEventListener('click',()=>this.editReply());
  this.choicesBack=this.root.querySelector('[data-choices-back]');
  this.choicesBack.addEventListener('click',()=>this.returnToChoices());
  this.delivery=delivery;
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
  this.replyBack.addEventListener('click',()=>{
   if(!this.sentReply)return;
   this.resetReply();this.render();this.line.focus();
  });
  this.line.addEventListener('click',()=>this.advance());
  this.line.addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();this.advance();}});
  this.root.querySelector('[data-refresh-draft]').addEventListener('click',()=>{this.accept(this.latest);onChange();});
 }
 get active(){return document.body.classList.contains('novel-mode');}
 get text(){return this.input.value;}
 get sentReply(){return this.waiting?.sent||null;}
 get replyPlayer(){
  const sent=this.sentReply;
  return sent?{name:sent.speaker,url:sent.avatar}:this.player;
 }
 get hasNext(){return this.timeline.index<this.timeline.beats.length-1;}
 get nextIsReply(){
  const beat=this.timeline.current;
  return Boolean(beat&&beat.kind!=='user'&&!this.hasNext&&!this.waiting&&!this.input.disabled);
 }
 compose(open){return this.onMode?.(open?'compose':'reading')!==false;}
 focusReply(){(this.choicePage&&!this.choiceEditor?this.replyOptions.firstElementChild?.firstElementChild||this.directReply:this.input).focus();}
 setChoiceControlsDisabled(disabled){
  if(this.choicesLocked===disabled)return;
  this.choicesLocked=disabled;
  for(const button of this.replyOptions.querySelectorAll('button'))button.disabled=disabled;
  this.directReply.disabled=disabled;
 }
 setChoiceNotice(message){
  this.choiceNotice=message;
  this.renderChoiceStatus();
 }
 renderChoiceStatus(){
  const status=this.choiceNotice||(this.choices?.length?'':'제타 선택지를 기다리는 중…');
  if(this.choicesStatus.textContent!==status)this.choicesStatus.textContent=status;
  this.choicesStatus.hidden=!status;
 }
 showChoices(choices){
  const rows=choices.map((choice,index)=>{
   const row=document.createElement('div');row.className='reply-option';
   const send=document.createElement('button');send.type='button';
   send.append(...choice.parts.map(part=>{
    if(part.kind!=='narration')return part.text;
    const action=document.createElement('em');action.textContent=part.text;return action;
   }));
   const edit=document.createElement('button');edit.type='button';edit.className='reply-option-edit';
   edit.textContent='✎';
   edit.setAttribute('aria-label',(index+1)+'번 선택지 수정');
   edit.title='선택지 수정';
   send.disabled=edit.disabled=Boolean(this.choicesLocked);
   send.addEventListener('click',()=>{
    if(!this.replyChoices.hidden&&!this.choicesLocked&&this.replyOptions.contains(row)){
     this.onChoice({text:choice.text,index,turnId:this.timeline.current.messageId});
    }
   });
   edit.addEventListener('click',()=>{
    if(!this.replyChoices.hidden&&!this.choicesLocked&&this.replyOptions.contains(row))this.editReply(choice.text,edit);
   });
   row.append(send,edit);
   return row;
  });
  this.replyOptions.replaceChildren(...rows);
  this.renderChoiceStatus();
  this.renderChoiceView();
 }
 renderChoiceView(){
  const list=Boolean(this.choicePage&&!this.choiceEditor);
  this.replyChoices.hidden=!list;
  this.replyEditor.hidden=list;
  this.choicesBack.hidden=!this.choiceEditor||!this.directEntry;
  this.delivery.hidden=list;
 }
 closeChoices(){
  if(!this.choicePage)return;
  this.choicePage=null;
  this.restoreChoiceDraft();
  this.replyOptions.replaceChildren();
  this.renderChoiceView();
  this.setChoiceNotice('');
 }
 restoreChoiceDraft(){
  const previous=this.choiceEditor?.previous;
  this.choiceEditor=null;
  if(previous)this.restoreDraft(previous);
 }
 editReply(choice,trigger=this.directReply){
  if(!this.choicePage||this.replyChoices.hidden||this.choicesLocked)return;
  const previous=choice===undefined?null:{text:this.text,base:this.base,dirty:this.dirty};
  this.choiceEditor={trigger,key:this.choiceKey,seed:choice,previous};
  if(choice!==undefined){
   this.input.value=choice;
   this.markDraftEdited();
  }
  this.renderChoiceView();
  this.render();this.focusReply();this.onChange();
 }
 returnToChoices(){
  if(!this.choiceEditor||!this.directEntry||this.input.readOnly)return;
  const {trigger,key}=this.choiceEditor;
  this.restoreChoiceDraft();
  if(key!==this.choiceKey)this.showChoices(this.choices);
  else this.renderChoiceView();
  this.render();
  if(trigger===this.directReply||this.replyOptions.contains(trigger))trigger.focus();
  else this.focusReply();
  this.onChange();
 }
 keepDraftUntilSync(edited=true){
  this.awaitingDraftSync=true;
  this.dirty ||= edited;
 }
 markDraftEdited(){
  if(!this.awaitingDraftSync&&this.text===this.latest){this.accept(this.latest);return;}
  const hasConflict=this.dirty&&this.latest!==this.base;
  this.dirty=this.awaitingDraftSync||hasConflict||this.text!==this.base;
  this.renderConflict();
 }
 accept(text=''){
  this.base=text;this.input.value=text;this.dirty=false;this.awaitingDraftSync=false;
  if(!text)this.chip.hidden=true;this.renderConflict();
 }
 restoreDraft({text,base},{draftKnown=true}={}){
  if(!draftKnown){
   this.latest=base;
   this.keepDraftUntilSync();
  }
  if(!this.awaitingDraftSync&&text===this.latest){this.accept(text);return;}
  this.input.value=text;
  this.base=base;
  this.dirty=true;
  this.renderConflict();
 }
 prepared(action){this.chip.textContent='✓ '+action+' · 대답에 준비됨';this.chip.hidden=false;this.onPrepared?.();}
 sync(context,reset=false,{mode,preserveDraft=false}={}){
  this.story=context.story||[];
  const previous=this.observedMessages||new Set();
  const current=new Set(this.story.map(beat=>beat.messageId).filter(Boolean));
  const order=context.messageOrder?.length?context.messageOrder:[...current];
  const nativeMessageId=this.waiting?.nativeMessageId;
  const continuous=!nativeMessageId||order.includes(nativeMessageId);
  if(reset||(mode||this.sentReply)&&current.size&&continuous)this.observedMessages=current;
  const canObserve=mode&&!reset&&continuous&&(!this.waiting||nativeMessageId);
  const outgoing=canObserve?newUserMessage(previous,this.story,order):[];
  const sources=outgoing.filter(beat=>beat.replyParts!==undefined);
  const exactParts=sources.length===1?sources[0].replyParts?.map(({kind,text})=>({text,isAction:kind==='narration'})):null;
  const follow=outgoing.length&&this.active&&(mode==='compose'||mode==='reading'&&!this.hasNext);
  this.player=resolvePlayer(context.player,reset?null:this.player);
  if(reset){this.timeline.reset();this.chip.hidden=true;this.resetReply();this.compose(false);}
  if(outgoing.length)this.reconcileSentDraft(context,exactParts);
  else if(reset||context.draftKnown!==false){
   this.latest=context.draft;
   this.awaitingDraftSync=false;
   if(preserveDraft)this.dirty=this.text!==this.latest;
   if(reset||!this.dirty||this.text===this.latest)this.accept(context.draft);
  }
  if(follow){
   const first=outgoing[0];
   const parts=exactParts||outgoing.flatMap((beat,index)=>[
    ...(index?[{text:' '}]:[]),{text:beat.text,isAction:beat.isAction}
   ]);
   this.waitForReply(previous);
   this.waiting.nativeMessageId=first.messageId;
   const author=first.speaker?{name:first.speaker,url:first.avatar}:context.player;
   this.sent(parts.map(part=>part.text).join(''),first.messageId,author,parts);
  }
  this.directEntry=context.directEntry===true;
  this.input.disabled=!(context.editable||this.directEntry);this.input.maxLength=context.maxLength;
  this.replySpeaker.textContent=this.player?.name||'나';
  if(this.story.length||reset||context.draftKnown!==false||this.directEntry){
   this.timeline.update(paginateBeats(this.story,this.pageSize));
  }
  const choices=context.choices||[],choiceKey=JSON.stringify(choices);
  this.choices=choices;
  if(this.choicePage){
   if(this.timeline.current?.id!==this.choicePage||this.hasNext||this.waiting){
    this.closeChoices();this.compose(false);this.line.focus();
   }else if(context.editable&&!this.directEntry&&!this.choiceEditor){
    this.closeChoices();this.focusReply();
   }else if(this.directEntry&&!this.choiceEditor&&this.choiceKey!==choiceKey){
    const focusWasOnChoice=this.replyOptions.contains(document.activeElement);
    this.showChoices(choices);
    if(focusWasOnChoice)this.focusReply();
   }else this.renderChoiceView();
  }
  if(this.directEntry)this.choiceKey=choiceKey;
  const sent=this.sentReply;
  if(sent){
   if(!sent.avatar&&this.player?.name===sent.speaker&&this.player.url)sent.avatar=this.player.url;
   const {seen,nativeMessageId}=this.waiting,beats=this.timeline.beats;
   const previous=beats.findLastIndex(beat=>seen.has(beat.messageId)||beat.kind==='user');
   const sentIndex=order.indexOf(nativeMessageId);
   const later=nativeMessageId?new Set(sentIndex<0?[]:order.slice(sentIndex)):null;
   const next=beats.findIndex((beat,index)=>index>previous&&!seen.has(beat.messageId)&&beat.kind!=='user'&&(!later||later.has(beat.messageId)));
   if(next>=0){
    this.timeline.index=next;
    this.resetReply();
    this.root.dataset.replyArrived='true';
   }
  }
  this.renderConflict();this.render();
  return outgoing.length>0;
 }
 reconcileSentDraft(context,parts){
  const sentKey=parts?replyKey(parts):null;
  const matches=text=>sentKey!==null&&replyKey(sentReplyParts(text)||[{text}])===sentKey;
  const current={text:this.text,base:this.base,dirty:this.dirty},editor=this.choiceEditor;
  const previous=editor?.previous;
  const preferPrevious=previous&&(editor.seed===current.text||!current.text.trim());
  const drafts=preferPrevious?[previous,current]:[current,previous];
  const retained=drafts.find(draft=>draft&&(draft.dirty||draft.text.trim())&&!matches(draft.text));
  // Closing the choice editor must keep the draft selected for this send.
  if(editor)editor.previous=null;
  if(retained&&this.awaitingDraftSync&&context.draftKnown===false){
   this.restoreDraft(retained);
   return;
  }
  const native=context.draftKnown===false?'':context.draft||'';
  this.latest=native;
  this.accept(native);
  if(retained)this.restoreDraft({text:retained.text,base:native?retained.base:''});
  else if(matches(native))this.restoreDraft({text:'',base:native});
 }
 waitForReply(seen=new Set(this.timeline.beats.map(beat=>beat.messageId))){
  this.resetReply();
  this.waiting={seen,sent:null};
 }
 sent(text,id,player,parts=sentReplyParts(text||'')){
  if(this.waiting){
   const author=resolvePlayer(player,this.player);
   const isAction=parts?.every(part=>part.isAction||!part.text.trim())??false;
   const displayText=parts?parts.map(part=>part.text).join(''):text;
   this.waiting.sent={id:`sent:${id}`,kind:'user',speaker:author?.name||'나',avatar:author?.url||'',text,displayText,parts,isAction};
  }
  this.compose(false);
 }
 resetReply(){
  this.waiting=null;
  this.root.dataset.replyArrived='false';
 }
 clear(){
  this.closeChoices();this.directEntry=false;this.choices=[];this.story=[];this.player=null;
  this.observedMessages=new Set();
  this.latest='';this.accept();this.timeline.reset();this.resetReply();
  this.input.disabled=true;this.render();
 }
 renderConflict(){this.root.querySelector('[data-conflict]').hidden=!(this.dirty&&this.latest!==this.base);}
 step(delta){
  if(this.sentReply)return;
  this.root.dataset.replyArrived='false';
  this.timeline.step(delta);this.render();
 }
 advance(){
  if(this.sentReply)return;
  if(!this.reveal.complete){this.line.textContent=this.reveal.finish();this.updateCue();this.notifyRead();return;}
  if(this.nextIsReply){
   if(this.directEntry){
    this.choicePage=this.timeline.current.id;
    this.showChoices(this.choices);
   }
   if(!this.compose(true))this.closeChoices();
  }
  else if(this.hasNext)this.step(1);
 }
 updateCue(){
  this.cue.textContent=!this.reveal.complete?'클릭하면 바로 읽기':this.hasNext?'클릭하여 계속 ▷':this.nextIsReply?'이제, 내 차례':'';
  this.next.setAttribute('aria-label',this.nextIsReply&&this.reveal.complete?'내 차례로':'다음 대사');
 }
 renderLine(text){
  const sent=this.sentReply;
  if(!sent?.parts||sent.isAction){
   this.line.textContent=text;
   return;
  }
  this.line.replaceChildren(...sent.parts.map(part=>{
   if(!part.isAction)return part.text;
   const action=document.createElement('em');
   action.textContent=part.text;
   return action;
  }));
 }
 paint(){
  this.renderLine(this.reveal.tick(performance.now()));this.updateCue();this.notifyRead();
  if(!this.reveal.complete)this.raf=requestAnimationFrame(()=>this.paint());else this.raf=0;
 }
 notifyRead(){
  const beat=this.sentReply||this.timeline.current,source=this.story.find(b=>b.id===(beat?.sourceId||beat?.id));
  this.onRead({active:this.active,beat,source,visibleText:this.line.textContent});
 }
 render(){
  const t=this.timeline,sent=this.sentReply,b=sent||t.current;
  this.root.dataset.awaiting=String(Boolean(sent));
  const status=sent?'제타에서 다음 답변을 기다리는 중…':'';
  if(this.replyStatus.textContent!==status)this.replyStatus.textContent=status;
  this.replyBack.hidden=!sent;
  this.root.querySelector('[data-speaker]').textContent=b?(b.kind==='narration'?'':b.kind==='user'?`${b.speaker||'나'}`:b.speaker):'연결을 기다리는 중';
  this.root.querySelector('[data-progress]').textContent=sent?'':t.beats.length?`${String(t.index+1).padStart(2,'0')} / ${String(t.beats.length).padStart(2,'0')}`:'—';
  this.root.querySelector('[data-prev]').disabled=Boolean(sent)||t.index===0;
  this.next.disabled=Boolean(sent)||!this.hasNext&&!this.nextIsReply;
  this.line.tabIndex=sent?-1:0;
  this.line.setAttribute('aria-disabled',String(Boolean(sent)));
  this.composeButton.hidden=this.nextIsReply;
  this.composeButton.disabled=this.input.disabled||Boolean(this.waiting);
  const text=(sent?.displayText??b?.text)||'제타 대화방을 연결하면, 지금 이어가던 이야기가 이곳에 펼쳐져요.';
  this.line.dataset.action=String(b?.kind==='narration'||b?.isAction===true);
  this.line.setAttribute('aria-label',text);
  this.reveal.set(b?.id||'empty',text,performance.now());
  if(sent||matchMedia('(prefers-reduced-motion: reduce)').matches)this.reveal.finish();
  if(!this.raf)this.paint();
  else{this.renderLine(this.reveal.tick(performance.now()));this.updateCue();this.notifyRead();}
 }
}
