(function(root,factory){const policy=typeof module==='object'&&module.exports?require('./draft-policy.js'):root.ZetaDraftPolicy;const api=factory(policy);if(typeof module==='object'&&module.exports)module.exports=api;else root.ZetaComposer=api;})(typeof globalThis!=='undefined'?globalThis:this,policy=>{
 'use strict';
 const {mergeAction}=policy;
 const CHAT_DOCK='[data-testid="chat-bottom-dock"]';
 const CHAT_MESSAGES='[aria-label="Chat messages"]';
 const OPENING_RETRY_MS=800;
 // Keep checking as Zeta replaces optimistic rows with saved messages.
 const CHOICE_CONFIRMATION_DELAYS_MS=[0,100,250,450,750,1000,1000,1000,1000];
 function fail(code,message){const error=new Error(message);error.code=code;throw error;}
 const available=button=>Boolean(button&&!button.disabled&&button.getAttribute('aria-disabled')!=='true');
 const atLatestMessage=doc=>!doc.querySelector('button[aria-label="Scroll to latest messages"]')?.getClientRects?.().length;
 function contextKey(location){
  if(location.origin==='https://frame.pingpong.ai'){
   const hash=new URLSearchParams(location.hash.slice(1));
   if(hash.get('host')!=='https://zeta-ai.io'||!hash.get('run'))return null;
   return 'frame:'+hash.get('run');
  }
  if(location.origin==='https://zeta-ai.io'&&/^\/[^/]+\/rooms\/[^/]+\/?$/.test(location.pathname))return location.origin+location.pathname;
  return null;
 }
 function imageURL(value,{player=false,width=768}={}){
  try{
   const url=new URL(value);
   const allowedPath=url.pathname.startsWith('/profile-image/')||player&&url.pathname.startsWith('/user-plot-chat-profile-image/');
   if(url.origin!=='https://image.zeta-ai.io'||url.username||url.password||!allowedPath)return null;
   url.searchParams.set('w',String(width));
   return url.href;
  }catch{return null;}
 }
 class Composer{
  constructor(doc,location,getContext=()=>contextKey(location)){this.doc=doc;this.getContext=getContext;this.pending=null;this.used=new Set();this.openingAttempts=new Map();this.profileTokens=new WeakMap();this.profileRoom=null;this.sending=false;this.directRoom=null;}
  composer(){
   const input=this.doc.querySelector('textarea[name="message"][aria-label="내용 입력하기"]');
   const box=input?.closest('[data-testid="composer-input-box"]');
   const send=box?.querySelector('button[data-testid="chat-send-button"][aria-label="Send"]');
   return send&&input.isConnected&&input.getClientRects().length?{input,send}:null;
  }
  directInput(dock){
   return dock&&[...dock.querySelectorAll('button:not([disabled])')].find(button=>
    button.getClientRects().length&&(button.textContent.trim()==='직접 입력'||button.getAttribute('aria-label')==='직접 입력'));
  }
  openingProfiles(){
   const picker=globalThis.ZetaStory?.readOpeningProfiles?.(this.doc);
   if(!picker)return null;
   const entries=picker.cards.map(entry=>{
    const {button,name,description,avatar,custom,details,detailsButton,edit}=entry;
    const url=imageURL(avatar,{player:true,width:480})||'';
    const fingerprint=JSON.stringify([name,description,avatar,custom]);
    let identity=this.profileTokens.get(button);
    if(identity?.fingerprint!==fingerprint){
     identity={token:crypto.randomUUID(),fingerprint};
     this.profileTokens.set(button,identity);
    }
    return {...entry,profile:{token:identity.token,name,description,url,custom:Boolean(custom),
     details:details||'',canReadDetails:Boolean(details||available(detailsButton)||custom&&available(edit)),canEdit:available(edit),available:available(button)}};
   });
   return {entries,create:picker.create};
  }
  context({confirmedRoom}={}){
   const key=this.getContext();if(!key)fail('wrong_page','제타 대화방에서만 연결할 수 있어요.');
   if(this.profileRoom!==key)this.profileRoom=null;
   const profiles=this.openingProfiles(),profileRequired=profiles!==null;
   const form=this.composer(),dock=this.doc.querySelector(CHAT_DOCK),direct=form||profileRequired?null:this.directInput(dock);
   // The chat can render its history while both reply controls are being replaced.
   if(!profileRequired&&!form&&!direct&&!(dock&&this.doc.querySelector(CHAT_MESSAGES))&&confirmedRoom!==key)this.noComposer();
   const {input,send}=form||{},avatars=new Map();
   for(const img of this.doc.querySelectorAll(`${CHAT_MESSAGES} button img[alt]`)){
    const url=imageURL(img.getAttribute('src'));if(url)avatars.set(url,{name:img.getAttribute('alt'),url});
   }
   const opening=globalThis.ZetaStory?.readRoomOpening?.(this.doc,{profileRequired,profileChosen:this.profileRoom===key});
   const story=(globalThis.ZetaStory?.readStory(this.doc,opening)||[]).map(beat=>({...beat,avatar:imageURL(beat.avatar,{player:beat.kind==='user'})||''}));
   const messageOrder=globalThis.ZetaStory?.readMessageOrder?.(this.doc)||[];
   const storyAtLatest=atLatestMessage(this.doc);
   const reply=story.findLast(beat=>beat.kind!=='user'&&beat.actor&&beat.avatar);
   const replyAvatar=reply?.avatar;
   const preferredAvatar=avatars.has(replyAvatar)?replyAvatar:null;
   const author=globalThis.ZetaStory?.readPlayer?.(this.doc);
   const player=author?{name:author.name,url:imageURL(author.avatar,{player:true})||''}:null;
   const choices=direct?globalThis.ZetaStory?.readChoices?.(dock)||[]:[];
   if(!opening?.atStart&&story.some(beat=>!beat.intro))this.profileRoom=null;
   const draft=input?.value||'',editable=Boolean(!profileRequired&&input&&!input.disabled&&!input.readOnly);
   const atStart=opening?.atStart===true;
   const openingReady=atStart&&editable&&!draft&&!send.disabled&&send.getClientRects().length>0;
   const attempt=this.openingAttempts.get(key);
   if(attempt){
    const sameOpening=openingReady&&messageOrder.length===attempt.order.length&&
     messageOrder.every((id,index)=>id===attempt.order[index]);
    if(sameOpening){
     const now=Date.now();
     attempt.readySince??=now;
     if(now-attempt.readySince>=OPENING_RETRY_MS)this.openingAttempts.delete(key);
    }else{
     attempt.readySince=null;
     if(!atStart){
      const anchor=messageOrder.findLastIndex(id=>attempt.order.includes(id));
      const following=new Set(messageOrder.slice(anchor+1));
      if(anchor>=0&&story.some(beat=>!beat.intro&&beat.kind!=='user'&&following.has(beat.messageId)))this.openingAttempts.delete(key);
     }
    }
   }
   const canStart=openingReady&&!this.openingAttempts.has(key);
   return {key,draft,draftKnown:Boolean(input),maxLength:input?.maxLength>0?input.maxLength:5000,editable,canSend:editable&&!send.disabled&&draft.trim().length>0,directEntry:Boolean(direct),choices,avatars:[...avatars.values()],preferredAvatar,player,story,messageOrder,storyAtLatest,atStart,canStart,profileRequired,openingProfiles:profiles?.entries.map(({profile})=>profile)||[],canCreateOpeningProfile:available(profiles?.create),
    backdrop:opening?.backdrop||null,provisionalBackdrop:opening?.provisionalBackdrop===true,rejectedBackdrop:opening?.rejectedBackdrop||null};
  }
  noComposer(){fail('no_composer','제타 대화방의 입력창을 열어 주세요.');}
  checkRoom(key){if(!key||this.getContext()!==key)fail('room_changed','대화방이 바뀌었어요. 새 방에 다시 연결해 주세요.');}
  check(key){this.checkRoom(key);return this.composer()||this.noComposer();}
  checkVisible(){if(this.doc.visibilityState==='hidden')fail('inactive_tab','제타 대화방 탭을 선택한 뒤 다시 시도해 주세요.');}
  async openDirect(key){
   this.checkRoom(key);
   const direct=this.directInput(this.doc.querySelector(CHAT_DOCK));
   if(!direct)this.noComposer();
   this.checkVisible();
   direct.click();
   await this.settle();
   this.checkRoom(key);
   this.directRoom=key;
  }
  async restoreChoices(key,context){
   if(this.directRoom!==key)return context;
   this.directRoom=null;
   if(context.draft||this.doc.visibilityState==='hidden')return context;
   const dock=this.doc.querySelector(CHAT_DOCK);
   const back=dock?.querySelector('button[aria-label="Back to choices"]:not([disabled])');
   if(!back?.getClientRects().length)return context;
   back.click();await this.settle();this.checkRoom(key);
   return this.context({confirmedRoom:key});
  }
  write(input,text){
   const view=this.doc.defaultView;
   Object.getOwnPropertyDescriptor(view.HTMLTextAreaElement.prototype,'value').set.call(input,text);
   input.dispatchEvent(new view.InputEvent('input',{bubbles:true,composed:true,inputType:'insertText',data:null}));
  }
  async settle(){
   const view=this.doc.defaultView;
   // Chrome can suspend rAF in the chat frame covered by our scene overlay.
   // Give controlled inputs a turn to commit, with a bounded fallback. Callers
   // still check the room, draft and button state before any native send.
   await new Promise(resolve=>{
    let frame,timer,done=false;
    const finish=()=>{if(done)return;done=true;clearTimeout(timer);if(frame!==undefined)view.cancelAnimationFrame?.(frame);resolve();};
    timer=setTimeout(finish,120);
    frame=view.requestAnimationFrame(()=>{if(!done)frame=view.requestAnimationFrame(finish);});
   });
  }
  async stage({key,text,expected,id}){
   if(typeof id!=='string'||!id||id.length>128)fail('invalid_id','문장을 다시 준비해 주세요.');
   this.checkRoom(key);
   if(this.sending)fail('busy','제타 답변이 끝난 뒤 다시 시도해 주세요.');
   if(typeof text!=='string'||!text.trim())fail('invalid_action','보낼 문장을 입력해 주세요.');
   const form=this.composer();
   if(!form)await this.openDirect(key);
   this.checkVisible();
   const {input}=form||this.check(key);
   if(input.disabled||input.readOnly||this.sending)fail('busy','제타 답변이 끝난 뒤 다시 시도해 주세요.');
   if(typeof expected!=='string'||input.value!==expected)fail('draft_changed','원래 제타 입력창도 수정됐어요. 내 문장을 복사한 뒤 최신 입력을 불러와 주세요.');
   if(text.length>(input.maxLength>0?input.maxLength:5000))fail('too_long','제타 입력 길이를 넘어요. 문장을 줄여 주세요.');
   this.write(input,text);await this.settle();
   if(this.check(key).input.value!==text)fail('write_rejected','입력창이 변경을 반영하지 못했어요.');
   this.pending={key,id};return this.context();
  }
  async prepare({key,action,id}){
   if(typeof id!=='string'||!id||id.length>128)fail('invalid_id','문장을 다시 준비해 주세요.');
   this.checkRoom(key);
   if(this.sending)fail('busy','전송 처리 중이에요.');
   const form=this.composer();
   if(!form)await this.openDirect(key);
   this.checkVisible();
   const {input}=form||this.check(key);
   if(input.disabled||input.readOnly||this.sending)fail('busy','제타 답변이 끝난 뒤 다시 시도해 주세요.');
   const text=mergeAction(input.value,action,input.maxLength>0?input.maxLength:5000);
   this.write(input,text);await this.settle();
   if(this.check(key).input.value!==text)fail('write_rejected','입력창이 변경을 반영하지 못했어요. 다시 확인해 주세요.');
   this.pending={key,id};return this.context();
  }
  async openingProfileDetails({key,token}){
   this.checkRoom(key);
   this.checkVisible();
   if(this.sending)fail('busy','제타에서 처리 중이에요.');
   const entry=this.openingProfiles()?.entries.find(({profile})=>profile.token===token);
   if(!entry)fail('profiles_changed','프로필이 바뀌었어요. 다시 골라 주세요.');
   if(entry.details)return {details:entry.details};
   if(!available(entry.detailsButton)){
    if(entry.custom)return {details:available(entry.edit)?null:''};
    fail('profiles_changed','프로필이 바뀌었어요. 다시 골라 주세요.');
   }
   const {detailsButton,button,card}=entry;
   this.sending=true;
   try{
    detailsButton.click();
    await this.settle();
    this.checkRoom(key);
    const details=globalThis.ZetaStory.readProfileDetails(entry);
    if(!details&&(!card.isConnected||!button.isConnected)){
     fail('profiles_changed','프로필이 바뀌었어요. 다시 골라 주세요.');
    }
    return {details};
   }finally{
    this.sending=false;
    if(this.getContext()===key&&button.isConnected&&detailsButton.isConnected)detailsButton.click();
   }
  }
  openOpeningProfileEditor({key,token,expectedName}){
   this.checkRoom(key);
   this.checkVisible();
   if(this.sending)fail('busy','제타에서 처리 중이에요.');
   const picker=this.openingProfiles(),entry=picker?.entries.find(({profile})=>profile.token===token);
   const button=token===null?picker?.create:entry?.edit;
   if(!available(button)||expectedName!==undefined&&(!entry?.custom||entry.name!==expectedName)){
    fail('profiles_changed','제타 프로필 목록이 바뀌었어요. 다시 시도해 주세요.');
   }
   button.click();
   return {};
  }
  async selectOpeningProfile({key,token}){
   this.checkRoom(key);
   this.checkVisible();
   if(this.sending)fail('busy','제타에서 처리 중이에요.');
   const entry=this.openingProfiles()?.entries.find(({profile})=>profile.token===token&&profile.available);
   if(!entry)fail('profiles_changed','제타 프로필이 바뀌었어요. 다시 골라 주세요.');
   this.sending=true;
   try{
    entry.button.click();
    this.profileRoom=key;
    await this.settle();
    for(const delay of [0,100,200,350,500,600]){
     if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
     this.checkRoom(key);
     const context=this.context({confirmedRoom:key});
     if(!context.profileRequired&&(context.editable||context.directEntry))return context;
    }
    fail('profile_unconfirmed','프로필 선택을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.');
   }finally{this.sending=false;}
  }
  async startOpening({key}){
   const {input,send}=this.check(key);
   this.checkVisible();
   if(this.sending||this.openingAttempts.has(key))fail('busy','첫 장면을 이미 요청했어요.');
   if(input.value)fail('draft_changed','제타 입력창에 작성한 첫 대사가 있어요.');
   const context=this.context();
   if(!context.canStart)fail('opening_changed','제타에서 바로 시작할 수 있는 상태가 아니에요.');
   this.sending=true;
   const attempt={order:context.messageOrder,readySince:null};
   this.openingAttempts.set(key,attempt);
   this.pending=null;
   try{
    send.click();
    await this.settle();
    this.checkRoom(key);
    const afterClick=this.context({confirmedRoom:key});
    if(attempt.readySince===null)return afterClick;
    // Allow Zeta to enter its loading state before treating an unchanged opening as retryable.
    await new Promise(resolve=>setTimeout(resolve,OPENING_RETRY_MS));
    this.checkRoom(key);
    const confirmed=this.context({confirmedRoom:key});
    if(confirmed.canStart)fail('opening_unconfirmed','제타에서 첫 장면을 시작하지 못했어요. 다시 눌러 주세요.');
    return confirmed;
   }finally{this.sending=false;}
  }
  async sendChoice({key,text,index,turnId}){
   this.checkRoom(key);
   this.checkVisible();
   if(this.sending||this.choiceAttempt?.key===key&&this.choiceAttempt.turnId===turnId){
    fail('busy','이미 선택지를 전송했어요. 제타 대화창을 확인해 주세요.');
   }
   const dock=this.doc.querySelector(CHAT_DOCK),storyReader=globalThis.ZetaStory;
   const opening=storyReader?.readRoomOpening(this.doc);
   const story=storyReader?.readStory(this.doc,opening)||[];
   const choices=dock&&this.directInput(dock)&&!this.composer()?storyReader?.choiceEntries(dock):[];
   const choice=Number.isInteger(index)&&index>=0?choices?.[index]:null;
   const last=story.at(-1);
   if(!choice||choice.text!==text||!turnId||last?.messageId!==turnId||last.kind==='user'){
    fail('choices_changed','제타 선택지가 바뀌었어요. 현재 선택지를 다시 확인해 주세요.');
   }
   const messages=storyReader.readChoiceMessages(this.doc);
   const seen=new Set(messages.map(row=>row.id));
   const expected=storyReader.choiceMessageText(choice.parts);
   let turnPosition=messages.find(row=>row.id===turnId)?.index;
   this.sending=true;
   this.choiceAttempt={key,turnId};
   this.pending=null;
   try{
    choice.button.click();
    await this.settle();
    for(const delay of CHOICE_CONFIRMATION_DELAYS_MS){
     if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
     this.checkRoom(key);
     const rows=storyReader.readChoiceMessages(this.doc);
     const turnIndex=rows.findIndex(row=>row.id===turnId);
     if(turnIndex>=0)turnPosition=rows[turnIndex].index;
     // Use virtual positions only at the newest end of the list.
     if(turnIndex<0&&(turnPosition==null||!atLatestMessage(this.doc)))continue;
     const later=turnIndex>=0?rows.slice(turnIndex+1):rows.filter(row=>row.index!=null&&row.index>turnPosition);
     if(later.some(row=>!seen.has(row.id)&&row.userTexts.includes(expected))){
      return this.context({confirmedRoom:key});
     }
    }
    fail('send_unconfirmed','선택지 전송을 확인하지 못했어요. 제타 대화창에서 확인해 주세요.');
   }finally{this.sending=false;}
  }
  async send({key,text,id}){
   const {input,send}=this.check(key);
   this.checkVisible();
   if(!id||!this.pending||this.pending.key!==key||this.pending.id!==id)fail('not_prepared','터치 동작으로 문장을 먼저 준비해 주세요.');
   if(this.sending||this.used.has(id))fail('already_sent','이미 전송을 요청한 문장이에요. 대화창을 확인해 주세요.');
   if(!text?.trim()||input.value!==text)fail('draft_changed','제타 입력창이 달라졌어요. 최신 문장을 확인한 뒤 다시 눌러 주세요.');
   if(input.disabled||input.readOnly||send.disabled)fail('busy','지금은 전송할 수 없어요. 제타 답변이 끝날 때까지 기다려 주세요.');
   this.sending=true;this.used.add(id);if(this.used.size>100)this.used.delete(this.used.values().next().value);
   try{
    send.click();await this.settle();this.checkRoom(key);
    if(input.value===text||this.composer()?.input.value===text)fail('send_unconfirmed','제타 입력창이 그대로예요. 대화창에서 전송 결과를 확인해 주세요. 자동 재전송하지 않아요.');
    this.pending=null;return await this.restoreChoices(key,this.context({confirmedRoom:key}));
   }finally{this.sending=false;}
  }
 }
 return {Composer,mergeAction,contextKey,imageURL};
});
