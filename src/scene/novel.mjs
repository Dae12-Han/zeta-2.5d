import {Timeline,TextReveal,mergeReadingWindows,paginateBeats,sentReplyParts} from './reading.mjs';
import {loadSafeImage} from '../character/image-loader.mjs';

function resolvePlayer(player,previous){
 if(!player||(!player.url&&previous?.name===player.name))return previous;
 return player;
}

function newUserMessage(previous,story,order){
 const anchor=order.findLastIndex(id=>previous.has(id));
 if(anchor<0)return [];
 const newer=new Set(order.slice(anchor+1));
 const message=story.findLast(beat=>beat.kind==='user'&&!beat.intro&&newer.has(beat.messageId));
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
 constructor({onChange,onChoice=()=>{},onStart=()=>{},onProfile=()=>{},onProfileDetails=()=>{},onProfileEditor=()=>{},onRead=()=>{},onMode=()=>true,onPrepared=()=>{},loadProfileImage=loadSafeImage}) {
  this.timeline=new Timeline();this.reveal=new TextReveal();
  this.base='';this.dirty=false;this.awaitingDraftSync=false;this.onChange=onChange;this.onRead=onRead;this.story=[];
  this.observedMessages=new Set();
  this.onMode=onMode;this.onPrepared=onPrepared;this.onChoice=onChoice;
  this.choiceNotice='';
  this.root=document.querySelector('#novel');this.input=this.root.querySelector('textarea');
  this.line=this.root.querySelector('[data-line]');this.raf=0;this.pageSize=innerWidth<650?84:170;
  this.lineSlot=this.root.querySelector('.dialogue-copy');
  this.lineMeasure=this.root.querySelector('.dialogue-line-measure');
  if(typeof ResizeObserver==='function'){
   this.lineObserver=new ResizeObserver(()=>this.fitReadingPages());
   this.lineObserver.observe(this.lineSlot);
  }
  this.next=this.root.querySelector('[data-next]');
  this.composeButton=this.root.querySelector('#compose-open');
  this.openingActions=this.root.querySelector('[data-opening-actions]');
  this.sceneActions=this.root.querySelector('[data-scene-actions]');
  this.openingStart=this.root.querySelector('[data-opening-start]');
  this.openingWrite=this.root.querySelector('[data-opening-write]');
  this.openingNote=this.root.querySelector('[data-opening-note]');
  this.profilePicker=this.root.querySelector('[data-opening-profiles]');
  this.profileTitle=this.root.querySelector('#opening-profile-title');
  this.profileList=this.root.querySelector('[data-profile-list]');
  this.profileNote=this.root.querySelector('[data-profile-note]');
  this.profileCreate=this.root.querySelector('[data-profile-create]');
  this.profileOpen=this.root.querySelector('[data-profile-open]');
  this.profileBack=this.root.querySelector('[data-profile-back]');
  this.onProfile=onProfile;
  this.onProfileDetails=onProfileDetails;
  this.onProfileEditor=onProfileEditor;
  this.loadProfileImage=loadProfileImage;
  this.profileButtons=[];
  this.profileBack.addEventListener('click',()=>this.dismissProfiles());
  this.profilePicker.addEventListener('cancel',event=>{
   event.preventDefault();
   if(this.openingProfile)this.closeProfileDetail();
   else this.dismissProfiles();
  });
  this.profileOpen.addEventListener('click',()=>this.openProfiles());
  this.profileCreate.addEventListener('click',()=>{
   if(this.profilePicker.open&&!this.profileCreate.hidden&&!this.profileCreate.disabled)this.onProfileEditor(null);
  });
  this.openingStart.addEventListener('click',()=>onStart());
  this.openingWrite.addEventListener('click',()=>this.compose(true));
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
   if(!this.waitingOnScene)return;
   this.resetReply();this.render();
   (this.atStart?this.openingWrite:this.line).focus();
  });
  this.line.addEventListener('click',()=>this.advance());
  this.line.addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();this.advance();}});
  this.root.querySelector('[data-refresh-draft]').addEventListener('click',()=>{this.accept(this.latest);onChange();});
 }
 get active(){return document.body.classList.contains('novel-mode');}
 get text(){return this.input.value;}
 get sentReply(){return this.waiting?.sent||null;}
 get waitingOnScene(){return Boolean(this.sentReply||this.waiting?.opening);}
 get replyPlayer(){
  const sent=this.sentReply;
  return sent?{name:sent.speaker,url:sent.avatar}:this.player;
 }
 get hasNext(){return this.timeline.index<this.timeline.beats.length-1;}
 get canPickProfile(){return this.atStart&&this.profileRequired&&this.active&&!this.hasNext&&!this.waitingOnScene;}
 get nextIsReply(){
  const beat=this.timeline.current;
  return Boolean(beat&&beat.kind!=='user'&&!this.hasNext&&!this.waiting&&!this.atStart&&!this.input.disabled);
 }
 compose(open){return this.onMode?.(open?'compose':'reading')!==false;}
 focusReply(){(this.choicePage&&!this.choiceEditor?this.replyOptions.firstElementChild?.firstElementChild||this.directReply:this.input).focus();}
 setOpeningControls({canStart,editable,blocked}){
  this.openingBlocked=blocked;
  for(const {select,edit,profile} of this.profileButtons){
   select.disabled=blocked||!profile.available;
   edit.disabled=blocked;
  }
  this.profileCreate.disabled=blocked;
  this.openingStart.disabled=blocked||!canStart||Boolean(this.text);
  this.openingWrite.disabled=blocked||!editable;
 }
 setOpeningProfiles(required,profiles,{reset=false,canCreate=false}={}){
  const wasRequired=this.profileRequired;
  this.profileRequired=required;
  if(reset||!required||!wasRequired)this.profileRequested=false;
  if(!required&&!wasRequired)return;
  this.profileCreate.hidden=!required||!canCreate;
  const key=JSON.stringify([profiles,canCreate]);
  if(!reset&&key===this.profileKey)return;
  const restoreFocus=this.profilePicker.open&&this.profileList.contains(document.activeElement);
  this.openingProfile=null;
  this.profileKey=key;
  this.profileButtons=profiles.map((profile,index)=>this.renderProfileCard(profile,index));
  this.profileList.replaceChildren(...this.profileButtons.map(({card})=>card),this.profileCreate);
  this.setProfileNotice('');
  if(restoreFocus)this.profileTitle.focus();
 }
 renderProfileCard(profile,index){
  const card=document.createElement('article');
  card.className='opening-profile-card';

  const photo=document.createElement('button');
  photo.type='button';
  photo.className='opening-profile-photo';
  const portrait=document.createElement('span');
  portrait.className='opening-profile-portrait';
  const initial=document.createElement('span');
  initial.textContent=Array.from(profile.name)[0]||'나';
  initial.setAttribute('aria-hidden','true');
  portrait.append(initial);
  photo.append(portrait);

  const caption=document.createElement('div');
  caption.className='opening-profile-caption';
  const name=document.createElement('h3');
  name.textContent=profile.name;
  caption.append(name);
  if(profile.description){
   const summary=document.createElement('p');
   summary.textContent=profile.description;
   caption.append(summary);
  }
  const label=`${index+1}번 ${profile.name}${profile.description?' · '+profile.description:''}`;
  const detail=document.createElement('section');
  detail.id=`opening-profile-detail-${index}`;
  detail.className='opening-profile-details';
  detail.setAttribute('aria-label',`${label} 인물 설명`);
  detail.hidden=true;
  const description=document.createElement('p');
  description.className='opening-profile-description';
  description.setAttribute('aria-live','polite');
  detail.append(description);

  const actions=document.createElement('div');
  actions.className='opening-profile-actions';
  const toggle=document.createElement('button');
  toggle.type='button';
  toggle.className='profile-details-toggle';
  toggle.setAttribute('aria-label',`${label} 설명 펼치기`);
  for(const button of [photo,toggle]){
   button.setAttribute('aria-controls',detail.id);
   button.setAttribute('aria-expanded','false');
  }
  photo.setAttribute('aria-label',`${label} 사진과 설명`);

  const edit=document.createElement('button');
  edit.type='button';
  edit.textContent='편집';
  edit.setAttribute('aria-label',`${label} 편집`);
  edit.hidden=!profile.canEdit;
  edit.disabled=Boolean(this.openingBlocked);

  const select=document.createElement('button');
  select.type='button';
  select.className='profile-select';
  select.textContent='선택';
  select.setAttribute('aria-label',`${label} 선택`);
  select.disabled=Boolean(this.openingBlocked)||!profile.available;

  actions.append(edit,select);
  card.append(photo,caption,detail,toggle,actions);
  const entry={card,photo,portrait,detail,description,toggle,edit,select,profile,label,details:profile.details||''};
  const current=()=>this.profilePicker.open&&this.profileButtons.includes(entry);
  photo.addEventListener('click',()=>this.showProfileDetail(entry,photo));
  toggle.addEventListener('click',()=>{
   if(this.openingProfile===entry){
    this.closeProfileDetail({focus:false});
    toggle.focus();
   }else this.showProfileDetail(entry,toggle);
  });
  edit.addEventListener('click',()=>{
   if(current()&&!edit.hidden&&!edit.disabled)this.onProfileEditor(profile.token);
  });
  select.addEventListener('click',()=>{
   if(current()&&!select.disabled)this.onProfile(profile.token);
  });
  if(profile.url)void this.showProfileImage(entry);
  return entry;
 }
 async showProfileImage(entry){
  try{
   const image=await this.loadProfileImage(entry.profile.url);
   if(!this.profileButtons.includes(entry))return;
   image.alt='';
   entry.portrait.replaceChildren(image);
  }catch{} // The profile remains selectable by name if its photo is unavailable.
 }
 showProfileDetail(entry,trigger){
  if(!this.profilePicker.open||this.openingProfile===entry||!this.profileButtons.includes(entry))return;
  this.closeProfileDetail({focus:false});
  this.openingProfile=entry;
  entry.trigger=trigger;
  entry.card.dataset.details='true';
  entry.detail.hidden=false;
  entry.photo.tabIndex=-1;
  entry.photo.setAttribute('aria-expanded','true');
  entry.photo.setAttribute('aria-hidden','true');
  entry.toggle.setAttribute('aria-expanded','true');
  entry.toggle.setAttribute('aria-label',`${entry.label} 설명 접기`);
  const {canReadDetails,custom}=entry.profile;
  const refresh=canReadDetails&&(custom||!entry.details);
  entry.description.textContent=refresh?'설명을 불러오는 중…':entry.details||'등록된 설명이 없어요.';
  entry.detail.scrollTop=0;
  entry.detail.tabIndex=0;
  entry.detail.focus();
  if(refresh&&!entry.reading)void this.readProfileDetail(entry);
 }
 async readProfileDetail(entry){
  entry.reading=true;
  let request;
  try{
   if(this.profileDetailRequest)await this.profileDetailRequest.catch(()=>{});
   if(this.openingProfile!==entry)return;
   request=Promise.resolve(this.onProfileDetails(entry.profile));
   this.profileDetailRequest=request;
   const details=await request||'등록된 설명이 없어요.';
   if(!entry.profile.custom)entry.details=details;
   if(this.openingProfile===entry)entry.description.textContent=details;
  }catch(error){
   if(this.openingProfile===entry)entry.description.textContent=error.message;
  }finally{
   if(this.profileDetailRequest===request)this.profileDetailRequest=null;
   entry.reading=false;
  }
 }
 closeProfileDetail({focus=true}={}){
  const entry=this.openingProfile;
  if(!entry)return;
  this.openingProfile=null;
  entry.card.dataset.details='false';
  entry.detail.hidden=true;
  entry.photo.tabIndex=0;
  entry.photo.setAttribute('aria-expanded','false');
  entry.photo.setAttribute('aria-hidden','false');
  entry.toggle.setAttribute('aria-expanded','false');
  entry.toggle.setAttribute('aria-label',`${entry.label} 설명 펼치기`);
  if(focus)entry.trigger.focus();
 }
 setProfileNotice(message){
  const empty=this.profileRequired&&!this.profileButtons.length&&this.profileCreate.hidden;
  const status=message||(empty?'프로필을 불러오는 중이에요.':'');
  this.profileNote.textContent=status;
  this.profileNote.hidden=!status;
 }
 openProfiles(){
  if(!this.canPickProfile)return;
  this.profileRequested=true;
  this.renderProfilePicker();
 }
 dismissProfiles(){
  this.profileRequested=false;
  this.renderProfilePicker();
  if(!this.profileOpen.hidden)this.profileOpen.focus();
 }
 renderProfilePicker(){
  const available=this.canPickProfile;
  if(!available)this.profileRequested=false;
  const open=available&&this.profileRequested;
  if(open&&!this.profilePicker.open){
   this.profilePicker.showModal();
   this.profileTitle.focus();
  }else if(!open&&this.profilePicker.open){
   this.closeProfileDetail({focus:false});
   this.profilePicker.close();
  }
  this.profileOpen.hidden=!available||open;
 }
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
 fitReadingPages(){
  const {clientWidth:width,clientHeight:height}=this.lineSlot,viewHeight=innerHeight;
  if(!width||height<24)return;
  const old=this.pageFit;
  // The footer can change height at the final page. Keep the smaller budget
  // for the same viewport so pagination cannot toggle that footer repeatedly.
  if(old?.width===width&&old.viewHeight===viewHeight&&old.height<=height)return;
  this.pageFit={width,height,viewHeight};
  this.pageSize=innerWidth<650?84:170;
  const measured=new Map();
  this.fitsPage=(beat,text)=>{
   const action=String(beat.kind==='narration'||beat.isAction===true);
   const key=action+text;
   if(measured.has(key))return measured.get(key);
   this.lineMeasure.dataset.action=action;
   this.lineMeasure.textContent=text;
   const fits=this.lineMeasure.scrollHeight<=height;
   if(measured.size>=2048)measured.clear();
   measured.set(key,fits);
   return fits;
  };
  if(!this.story.length||!this.timeline.beats.length)return;
  const position=this.timeline.position;
  this.timeline.update(paginateBeats(this.story,this.pageSize,this.fitsPage),{fromBeginning:this.atStart});
  this.timeline.resume(position);
  this.render();
 }
 sync(context,reset=false,{mode,preserveDraft=false}={}){
  const wasAtStart=this.atStart;
  const atLatest=context.storyAtLatest!==false;
  this.atStart=!reset&&!atLatest&&wasAtStart!==undefined?wasAtStart:context.atStart===true;
  this.setOpeningProfiles(context.profileRequired===true,context.openingProfiles||[],{reset,canCreate:context.canCreateOpeningProfile});
  const story=context.story||[];
  const previous=this.observedMessages||new Set();
  const current=new Set(story.map(beat=>beat.messageId).filter(Boolean));
  const order=context.messageOrder?.length?context.messageOrder:[...current];
  const nativeMessageId=this.waiting?.nativeMessageId;
  const continuous=!nativeMessageId||order.includes(nativeMessageId);
  if(reset)this.observedMessages=atLatest?current:new Set();
  else if((mode||this.sentReply)&&current.size&&continuous&&atLatest)this.observedMessages=current;
  const canObserve=mode&&!reset&&atLatest&&!this.atStart&&continuous&&(!this.waiting||nativeMessageId);
  const outgoing=canObserve?newUserMessage(previous,story,order):[];
  if(reset)this.openingSeen=null;
  if(this.atStart&&order.length&&!this.waiting)this.openingSeen=new Set(order);
  const openingSeen=this.openingSeen;
  const anchor=openingSeen&&!this.atStart?order.findLastIndex(id=>openingSeen.has(id)):-1;
  const openedInZeta=canObserve&&!outgoing.length&&anchor>=0&&story.some(beat=>
   !beat.intro&&beat.kind!=='user'&&order.indexOf(beat.messageId)>anchor);
  if(outgoing.length||openedInZeta)this.openingSeen=null;
  if(wasAtStart!==this.atStart||reset){
   if(this.openingNote)this.openingNote.textContent='';
  }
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
  if(openedInZeta&&this.active&&(mode==='compose'||mode==='reading'&&!this.hasNext))this.waitForOpening(openingSeen);
  this.directEntry=context.directEntry===true;
  this.input.disabled=!(context.editable||this.directEntry);this.input.maxLength=context.maxLength;
  this.replySpeaker.textContent=this.player?.name||'나';
  if(story.length||reset||context.draftKnown!==false||this.directEntry){
   const position=this.timeline.position;
   const firstOpening=this.atStart&&!this.timeline.hasShownOpening;
   const keepReading=mode==='reading'&&!reset&&!this.waitingOnScene&&!firstOpening&&position;
   // A provisional local reply can get a new ID once the server stores it.
   const localReplyReplaced=atLatest&&this.story?.some(beat=>
    beat.messageId?.startsWith('local-reply-')&&!current.has(beat.messageId));
   this.story=keepReading&&!localReplyReplaced
    ?mergeReadingWindows(this.story||[],story,position)
    :story;
   this.timeline.update(paginateBeats(this.story,this.pageSize,this.fitsPage),{fromBeginning:this.atStart});
   if(keepReading)this.timeline.resume(position);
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
  if(this.waitingOnScene){
   if(sent&&!sent.avatar&&this.player?.name===sent.speaker&&this.player.url)sent.avatar=this.player.url;
   const {seen,nativeMessageId}=this.waiting,beats=this.timeline.beats;
   const previous=beats.findLastIndex(beat=>seen.has(beat.messageId)||beat.kind==='user');
   const sentIndex=order.indexOf(nativeMessageId);
   const later=nativeMessageId?new Set(sentIndex<0?[]:order.slice(sentIndex)):null;
   const next=beats.findIndex((beat,index)=>index>previous&&!beat.intro&&!seen.has(beat.messageId)&&beat.kind!=='user'&&(!later||later.has(beat.messageId)));
   if(next>=0){
    this.timeline.index=next;
    this.resetReply();
    this.root.dataset.replyArrived='true';
   }else if(this.waiting.opening&&context.canStart){
    this.resetReply();
    this.openingNote.textContent='제타에서 첫 장면을 시작하지 못했어요. 다시 눌러 주세요.';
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
 waitForOpening(seen){
  this.openingSeen=null;
  this.waitForReply(seen);
  this.waiting.opening=true;
  this.compose(false);
 }
 waitForReply(seen=new Set(this.timeline.beats.map(beat=>beat.messageId))){
  this.resetReply();
  this.waiting={seen,sent:null};
 }
 sent(text,id,player,parts=sentReplyParts(text||'')){
  this.openingSeen=null;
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
  this.closeChoices();this.directEntry=false;this.atStart=false;this.openingSeen=null;this.choices=[];this.story=[];this.player=null;
  this.setOpeningProfiles(false,[],{reset:true});
  if(this.openingNote)this.openingNote.textContent='';
  this.observedMessages=new Set();
  this.latest='';this.accept();this.timeline.reset();this.resetReply();
  this.input.disabled=true;this.render();
 }
 renderConflict(){this.root.querySelector('[data-conflict]').hidden=!(this.dirty&&this.latest!==this.base);}
 step(delta){
  if(this.waitingOnScene)return;
  this.root.dataset.replyArrived='false';
  this.timeline.step(delta);this.render();
 }
 advance(){
  if(this.waitingOnScene)return;
  if(!this.reveal.complete){this.line.textContent=this.reveal.finish();this.updateNavigation();this.notifyRead();return;}
  if(this.canPickProfile){this.openProfiles();return;}
  if(this.nextIsReply){
   if(this.directEntry){
    this.choicePage=this.timeline.current.id;
    this.showChoices(this.choices);
   }
   if(!this.compose(true))this.closeChoices();
  }
  else if(this.hasNext)this.step(1);
 }
 updateNavigation(){
  const {complete}=this.reveal,waiting=this.waitingOnScene;
  const pickProfile=this.canPickProfile,reply=this.nextIsReply;
  const hadFocus=document.activeElement===this.next;
  this.next.disabled=waiting||complete&&!(this.hasNext||pickProfile||reply);
  const label=!complete?'대사 바로 읽기':pickProfile?'캐릭터 선택 열기':reply?'내 차례로':
   this.timeline.current?.kind==='illustration'?'다음 장면':'다음 대사';
  if(this.next.getAttribute('aria-label')!==label)this.next.setAttribute('aria-label',label);
  if(this.next.disabled&&hadFocus&&!waiting&&!this.profilePicker.open){
   const openingControl=!this.openingActions.hidden&&
    [this.openingStart,this.openingWrite].find(button=>!button.disabled);
   const readingControl=!this.line.hidden?this.line:this.root.querySelector('[data-prev]:enabled');
   (openingControl||readingControl)?.focus();
  }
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
  this.renderLine(this.reveal.tick(performance.now()));this.updateNavigation();this.notifyRead();
  if(!this.reveal.complete)this.raf=requestAnimationFrame(()=>this.paint());else this.raf=0;
 }
 notifyRead(){
  const beat=this.sentReply||this.timeline.current,source=this.story.find(b=>b.id===(beat?.sourceId||beat?.id));
  this.onRead({active:this.active,beat,source,visibleText:this.line.textContent});
 }
 render(){
  const t=this.timeline,sent=this.sentReply,b=sent||t.current;
  const waiting=this.waitingOnScene;
  this.root.dataset.awaiting=String(waiting);
  const status=this.waiting?.opening?'제타에서 첫 장면을 기다리는 중…':sent?'제타에서 다음 답변을 기다리는 중…':'';
  if(this.replyStatus.textContent!==status)this.replyStatus.textContent=status;
  this.replyBack.hidden=!waiting;
  this.renderProfilePicker();
  this.openingActions.hidden=!this.atStart||this.profileRequired||waiting;
  this.sceneActions.hidden=this.atStart;
  this.root.querySelector('[data-speaker]').textContent=b?(b.kind==='user'?b.speaker||'나':b.kind==='speech'?b.speaker||'':''):this.atStart||waiting?'첫 장면':'연결을 기다리는 중';
  this.root.querySelector('[data-progress]').textContent=sent?'':t.beats.length?`${String(t.index+1).padStart(2,'0')} / ${String(t.beats.length).padStart(2,'0')}`:'—';
  this.root.querySelector('[data-prev]').disabled=waiting||t.index===0;
  this.line.tabIndex=waiting?-1:0;
  this.line.setAttribute('aria-disabled',String(waiting));
  const replyViaNext=this.nextIsReply;
  this.composeButton.setAttribute('aria-hidden',String(replyViaNext));
  this.composeButton.disabled=replyViaNext||this.input.disabled||Boolean(this.waiting);
  const text=sent?.displayText??b?.text??(this.atStart||waiting?'':'제타 대화방을 연결하면, 지금 이어가던 이야기가 이곳에 펼쳐져요.');
  this.line.hidden=!text;
  this.line.dataset.action=String(b?.kind==='narration'||b?.isAction===true);
  this.line.setAttribute('aria-label',text);
  const pageId=b?.id||'empty';
  if(this.reveal.id!==pageId)this.line.scrollTop=0;
  this.reveal.set(pageId,text,performance.now());
  if(sent||matchMedia('(prefers-reduced-motion: reduce)').matches)this.reveal.finish();
  if(!this.raf)this.paint();
  else{this.renderLine(this.reveal.tick(performance.now()));this.updateNavigation();this.notifyRead();}
 }
}
