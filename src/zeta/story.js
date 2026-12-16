(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ZetaStory=api;})(typeof globalThis!=='undefined'?globalThis:this,()=>{
 'use strict';
 const MAX_STORY_TEXT=30000,MAX_STORY_BEATS=120;
 const IMAGE_BUTTON='button[aria-label="View image"]';
 const VIRTUAL_ROW='[data-index][data-key]';
 const REPLY_CONTROLS='button[aria-label="Report message"], button[aria-label="Edit message"], '+
  'button[aria-label="Regenerate answers"], button[aria-label="Regenerate with a request"]';
 function illustrationURL(img){
  const src=img?.getAttribute('src')||img?.currentSrc;
  if(!src||src.length>2048)return null;
  try{
   const url=new URL(src);
   return url.origin==='https://image.zeta-ai.io'&&!url.username&&!url.password?url:null;
  }catch{return null;}
 }
 // Ordered semantic runs: emphasis is narration; plain text belongs to the row's speaker.
 function runs(node,narration=false,result=[],readImage){
  if(node.nodeType===3){
   const text=node.textContent;if(!text)return result;
   const kind=narration?'narration':'speech',last=result.at(-1);
   if(last?.kind===kind)last.text+=text;else result.push({kind,text});
  }else if(node.tagName==='BUTTON'){
   const image=node.matches?.(IMAGE_BUTTON)&&readImage?.(node);
   if(image)result.push(image);
  }else if(!['SVG','IMG','SCRIPT','STYLE'].includes(node.tagName)){
   if(node.tagName==='BR')return runs({nodeType:3,textContent:'\n'},narration,result,readImage);
   for(const child of node.childNodes||[])runs(child,narration||node.tagName==='EM',result,readImage);
  }
  return result;
 }
 function messageRows(doc){
  const container=doc.querySelector('[aria-label="Chat messages"]');if(!container)return [];
  // Prefer the outer virtualized rows, including replies that do not yet have an inner id.
  const keyed=[...container.querySelectorAll('[data-key^="message-"], [data-key^="local-reply-"]')];
  return keyed.length?keyed:[...container.querySelectorAll('[id^="message-"]')];
 }
 function messageKey(message){return message.getAttribute('data-key')||message.id;}
 function readMessageOrder(doc){return messageRows(doc).map(messageKey);}
 const HEADINGS='h1,h2,h3,h4,h5,h6,[role="heading"]';
 const PROFILE_PROMPT='프로필을 선택하세요';
 const EDIT_PROFILE='button[aria-label="Edit chat profile"]';
 const PROFILE_DETAILS='button[aria-label="Show profile details"]';
 const MY_PROFILES='[aria-label="My chat profiles"]';
 const visible=node=>Boolean(node?.getClientRects().length);
 const buttonLabel=button=>button.getAttribute('aria-label')||button.textContent.trim();
 function profileText(card){
  return (card.innerText||card.textContent).trim().replace(/\s*\n선택$/, '');
 }
 function readProfileDetails({card,name,description}){
  if(!card?.isConnected)return '';
  let text=profileText(card);
  if(text.startsWith(name))text=text.slice(name.length).trimStart();
  if(description&&text.startsWith(description))text=text.slice(description.length).trimStart();
  return text==='선택'?'':text.trim().slice(0,4000);
 }
 function readOpeningProfiles(doc){
  const title=[...doc.querySelectorAll(HEADINGS)].find(heading=>
   heading.textContent?.trim()===PROFILE_PROMPT&&visible(heading));
  if(!title)return null;
  let cards=[];
  for(let zone=title.parentElement,level=0;zone&&zone!==doc.body&&level<7;zone=zone.parentElement,level++){
   const library=zone.querySelector(MY_PROFILES);
   if(!cards.length){
    const buttons=[...zone.querySelectorAll('button')].filter(button=>
     !library?.contains(button)&&button.textContent.trim()==='선택'&&visible(button));
    for(const button of buttons.slice(0,24)){
     let card=null;
     for(let node=button.parentElement;node&&node!==zone;node=node.parentElement){
      if(buttons.some(other=>other!==button&&node.contains(other)))break;
      if(node.querySelector(EDIT_PROFILE+','+PROFILE_DETAILS))card=node;
      if(card===node&&node.querySelector(IMAGE_BUTTON))break;
     }
     if(!card)continue;
     const nameNode=[...card.querySelectorAll(HEADINGS)].find(visible);
     const [firstLine,secondLine]=profileText(card).split('\n').map(line=>line.trim()).filter(Boolean);
     const name=(nameNode?.textContent.trim()||firstLine||'').slice(0,80);
     if(!name||name===PROFILE_PROMPT)continue;
     const sibling=nameNode?.nextElementSibling;
     const summary=nameNode?(sibling?.matches('p,span,div')&&!sibling.querySelector('button')&&visible(sibling)?sibling.textContent.trim():''):secondLine;
     const description=summary&&summary.length<=100&&summary!=='선택'&&!summary.includes('\n')?summary:'';
     const img=card.querySelector(IMAGE_BUTTON+' img')||card.querySelector('img');
     const entry={button,card,name,description,avatar:img?.currentSrc||img?.getAttribute('src')||'',
      edit:card.querySelector(EDIT_PROFILE),detailsButton:card.querySelector(PROFILE_DETAILS)};
     cards.push({...entry,details:readProfileDetails(entry)});
    }
   }
   if(!library)continue;
   const buttons=[...library.querySelectorAll('button')].filter(visible);
   const create=buttons.find(button=>['대화 프로필 추가','Add chat profile','Create chat profile'].includes(buttonLabel(button)));
   const personal=buttons.filter(button=>button!==create&&!button.matches(EDIT_PROFILE));
   for(const button of personal.slice(0,24)){
    const img=button.querySelector('img');
    const name=(buttonLabel(button)||img?.alt||'').slice(0,80);
    if(!name)continue;
    let edit=null;
    for(let node=button.parentElement;node&&node!==library;node=node.parentElement){
     if(personal.some(other=>other!==button&&node.contains(other)))break;
     edit=node.querySelector(EDIT_PROFILE);
     if(edit)break;
    }
    const details=(button.getAttribute('aria-describedby')||'').split(/\s+/)
     .map(id=>id&&doc.getElementById(id)?.textContent.trim()).filter(Boolean).join('\n').slice(0,4000);
    cards.push({button,name,edit,custom:true,description:'',details,avatar:img?.currentSrc||img?.getAttribute('src')||''});
   }
   return {cards,create};
  }
  return {cards};
 }
 function backdropURL(img){
  const url=illustrationURL(img);
  return url?.pathname.startsWith('/plot-intro-image/')?url.href:null;
 }
 function openingImageAfterGuide(guide,imageRow,narrationRow){
  // Until the opening divider is known, a standalone reply image can look like a cover.
  if(guide.getAttribute('data-index')!=='0'||narrationRow?.getAttribute('data-index')!=='2')return null;
  if(!messageKey(narrationRow)?.startsWith('message-'))return null;
  if(!narrationRow.querySelector('.chat'))return null;

  const images=imageRow.querySelectorAll(IMAGE_BUTTON+' img');
  if(images.length!==1)return null;
  const [image]=images;
  const rejected=Boolean(imageRow.querySelector('.chat, '+REPLY_CONTROLS)||narrationRow.querySelector(REPLY_CONTROLS));
  if(rejected)return {image,rejected};
  return narrationRow.querySelector('.bg-bubble-user')?null:{image,rejected};
 }
 function readRoomOpening(doc,{profileRequired=false,profileChosen=false}={}){
  const log=doc.querySelector('[aria-label="Chat messages"]');
  if(!log)return {atStart:profileRequired,backdrop:null,introKeys:[],backdropImage:null};
  const rows=[...log.querySelectorAll(VIRTUAL_ROW)];
  const divider=rows.findIndex(row=>messageKey(row)==='player-character-divider');
  // A long opening image can keep the divider unmounted. Zeta's intro action
  // still identifies a new chat while the first message area is visible.
  const introAction=[...log.querySelectorAll('[data-key="intro-info"] button:not([disabled])')].some(button=>
   button.textContent?.trim()==='첫 장면 없이 시작'&&button.getClientRects().length>0);
  const opening=profileRequired||(divider>=0?divider===rows.length-1&&(introAction||profileChosen||Math.abs(log.scrollTop)<2):introAction);
  // Scripted dialogue before the divider can include the player's own bubble.
  const atStart=opening&&!log.querySelector('[data-key^="local-reply-"]');
  const introRows=divider>=0?rows.slice(0,divider):atStart?rows:[];
  const introKeys=introRows.map(messageKey);
  const openingBoundaryMissing=divider<0&&!atStart;
  const first=openingBoundaryMissing?rows[0]:introRows[0];
  // The intro image can still be mounted after the start button and divider
  // disappear. In that case only inspect the start of the list for a backdrop.
  const firstKey=first&&messageKey(first);
  const startsWithGuide=firstKey==='intro-info'||firstKey==='first-guide';
  if(first?.getAttribute('data-index')!=='0'&&!startsWithGuide){
   return {atStart,backdrop:null,introKeys,backdropImage:null};
  }
  const backdropRows=openingBoundaryMissing?[first]:introRows;
  const next=rows[1];
  let openingImage=null;
  if(openingBoundaryMissing&&startsWithGuide&&next?.getAttribute('data-index')==='1'&&messageKey(next)?.startsWith('message-')){
   backdropRows.push(next);
   openingImage=openingImageAfterGuide(first,next,rows[2]);
  }
  const images=openingBoundaryMissing?backdropRows.flatMap(row=>[...row.querySelectorAll('img')]):
   log.querySelectorAll(IMAGE_BUTTON+' img');
  const rejectedBackdrop=openingImage?.rejected?backdropURL(openingImage.image):null;
  const result={atStart,backdrop:null,introKeys,backdropImage:null};
  if(rejectedBackdrop)result.rejectedBackdrop=rejectedBackdrop;

  for(const img of images){
   const provisional=img===openingImage?.image;
   if(provisional&&openingImage.rejected)continue;
   if(openingBoundaryMissing&&!provisional&&img.closest('.chat, '+IMAGE_BUTTON))continue;
   const row=img.closest?.(VIRTUAL_ROW);
   if(row&&!backdropRows.includes(row))continue;
   const url=backdropURL(img);
   if(!url||url===rejectedBackdrop)continue;
   if(provisional)return {...result,backdrop:url,provisionalBackdrop:true};
   return {...result,backdrop:url,backdropImage:img};
  }
  return result;
 }
 function chatAvatar(chat,message){
  // A virtual row can wrap several speakers. Look for the avatar beside this bubble.
  for(let row=chat.parentElement;row;row=row.parentElement){
   const img=row.querySelector(':scope > button img[alt]');
   if(img||row===message)return img;
  }
  return null;
 }
 function isUserChat(chat){return !!chat.closest('.bg-bubble-user');}
 function choiceMessageText(parts){
  return parts.map(part=>part.text).join('').replace(/\s+/gu,' ').trim();
 }
 function readChoiceMessages(doc){
  const messages=[];
  for(const row of messageRows(doc)){
   const id=messageKey(row);
   const rawIndex=row.getAttribute('data-index')??row.closest?.(VIRTUAL_ROW)?.getAttribute('data-index')??null;
   const index=rawIndex===null?null:Number(rawIndex);
   // A local reply anchors the selected turn, but only saved rows can confirm a send.
   const userChats=id.startsWith('message-')?[...row.querySelectorAll('.chat')].filter(isUserChat):[];
   const userTexts=userChats.map(chat=>choiceMessageText(replyParts(chat))).filter(Boolean);
   messages.push({id,index:Number.isSafeInteger(index)&&index>=0?index:null,userTexts});
  }
  return messages;
 }
 function readPlayer(doc){
  for(const message of messageRows(doc).reverse()){
   const chat=[...message.querySelectorAll('.chat')].findLast(isUserChat);
   if(!chat)continue;
   const img=chatAvatar(chat,message),name=img?.getAttribute('alt');
   return name?{name,avatar:img.getAttribute('src')||''}:null;
  }
  return null;
 }
 function readStory(doc,{atStart=false,introKeys=[],backdropImage=null}={}){
  const rows=messageRows(doc),intro=new Set(introKeys),groups=[];
  const messages=atStart?rows:rows.slice(-3).reverse();
  let budget=MAX_STORY_TEXT,remaining=MAX_STORY_BEATS;
  for(const message of messages){
   if(budget<=0||remaining<=0)break;
   const messageId=messageKey(message);
   const beats=[];
   let chatIndex=0,imageIndex=0;
   const readImage=button=>{
    const img=button.querySelector('img'),url=illustrationURL(img);
    if(!url||img===backdropImage)return null;
    return {kind:'illustration',imageUrl:url.href,imageAlt:img.getAttribute('alt')?.trim().slice(0,160)||'대화 속 삽화'};
   };
   const addImage=run=>{
    if(!run||remaining<=0)return;
    const beat={...run,id:`${messageId}:image:${imageIndex++}`,messageId,text:''};
    if(intro.has(messageId))beat.intro=true;
    beats.push(beat);
    remaining--;
   };
   for(const chat of message.querySelectorAll('.chat, '+IMAGE_BUTTON)){
    if(chat.tagName==='BUTTON'){
     if(!chat.closest('.chat'))addImage(readImage(chat));
     continue;
    }
    const img=chatAvatar(chat,message),user=isUserChat(chat);
    const name=img?.getAttribute('alt')||'',avatar=img?.getAttribute('src')||'';
    const paragraphs=[...(chat.childNodes||[])].filter(c=>c.nodeType===1||c.textContent?.trim());
    let index=0;
    for(const paragraph of paragraphs.length?paragraphs:[chat]){
     for(const run of runs(paragraph,false,[],readImage)){
      if(run.kind==='illustration'){addImage(run);continue;}
      const text=run.text.trim();if(!text||budget<=0||remaining<=0)continue;
      const kind=user?'user':name?run.kind:'narration';
      const beat={id:`${messageId}:${chatIndex}:${index++}`,messageId,kind,speaker:kind==='narration'?'':name,actor:user?'':name,text:text.slice(0,budget),avatar};
      if(intro.has(messageId))beat.intro=true;
      if(user&&run.kind==='narration')beat.isAction=true;
      if(user&&index===1){
       const parts=replyParts(chat);
       const fits=parts.length<=MAX_STORY_BEATS&&parts.reduce((size,part)=>size+part.text.length,0)<=MAX_STORY_TEXT;
       beat.replyParts=fits?parts:null;
      }
      beats.push(beat);
      budget-=text.length;remaining--;
     }
    }
    chatIndex++;
   }
   groups.push(beats);
  }
  if(!atStart)groups.reverse();
  return groups.flat();
 }
 function replyParts(chat){
  const paragraphs=[...chat.childNodes].filter(node=>node.nodeType===1||node.textContent?.trim());
  const parts=[];
  for(const paragraph of paragraphs.every(node=>node.tagName==='P')?paragraphs:[chat]){
   const content=runs(paragraph).filter(run=>run.text);
   if(!content.some(run=>run.text.trim()))continue;
   if(parts.length)parts.push({kind:'speech',text:'\n\n'});
   parts.push(...content);
  }
  return parts;
 }
 function choiceEntries(dock){
  const choices=[];
  for(const edit of dock.querySelectorAll('button[aria-label="Edit choice"]')){
   const choice=edit.parentElement?.querySelector(':scope > button[type="button"]:not([aria-label="Edit choice"])');
   const chat=choice?.querySelector('.chat');
   if(!chat||choice.disabled||!choice.getClientRects().length)continue;
   const parts=replyParts(chat);
   const text=parts.map(part=>{
    const action=part.text.trim();
    return part.kind==='narration'&&action?part.text.replace(action,()=>`*${action}*`):part.text;
   }).join('').trim();
   if(text)choices.push({button:choice,text,parts});
  }
  return choices;
 }
 function readChoices(dock){
  return choiceEntries(dock).map(({text,parts})=>({text,parts}));
 }
 return {runs,readStory,readMessageOrder,readRoomOpening,readOpeningProfiles,readProfileDetails,readPlayer,readChoices,choiceEntries,choiceMessageText,readChoiceMessages};
});
