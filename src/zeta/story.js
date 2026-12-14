(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ZetaStory=api;})(typeof globalThis!=='undefined'?globalThis:this,()=>{
 'use strict';
 const MAX_STORY_TEXT=30000,MAX_STORY_BEATS=120;
 // Ordered semantic runs: emphasis is narration; plain text belongs to the row's speaker.
 function runs(node,narration=false,result=[]){
  if(node.nodeType===3){
   const text=node.textContent;if(!text)return result;
   const kind=narration?'narration':'speech',last=result.at(-1);
   if(last?.kind===kind)last.text+=text;else result.push({kind,text});
  }else if(!['BUTTON','SVG','IMG','SCRIPT','STYLE'].includes(node.tagName)){
   if(node.tagName==='BR')return runs({nodeType:3,textContent:'\n'},narration,result);
   for(const child of node.childNodes||[])runs(child,narration||node.tagName==='EM',result);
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
 function readRoomOpening(doc){
  const log=doc.querySelector('[aria-label="Chat messages"]');
  if(!log)return {atStart:false,backdrop:null,introKeys:[]};
  const rows=[...log.querySelectorAll('[data-index][data-key]')];
  const divider=rows.findIndex(row=>messageKey(row)==='player-character-divider');
  // A long opening image can keep the divider unmounted. Zeta's intro action
  // still identifies a new chat while the first message area is visible.
  const introAction=[...log.querySelectorAll('[data-key="intro-info"] button:not([disabled])')].some(button=>
   button.textContent?.trim()==='첫 장면 없이 시작'&&button.getClientRects().length>0);
  const opening=divider>=0?divider===rows.length-1&&(introAction||Math.abs(log.scrollTop)<2):introAction;
  // Scripted dialogue before the divider can include the player's own bubble.
  const atStart=opening&&!log.querySelector('[data-key^="local-reply-"]');
  const introRows=divider>=0?rows.slice(0,divider):atStart?rows:[];
  const introKeys=introRows.map(messageKey);
  for(const img of log.querySelectorAll('button[aria-label="View image"] img')){
   try{
    const url=new URL(img.getAttribute('src'));
    if(url.origin==='https://image.zeta-ai.io'&&!url.username&&!url.password&&url.pathname.startsWith('/plot-intro-image/')){
     return {atStart,backdrop:url.href,introKeys};
    }
   }catch{}
  }
  return {atStart,backdrop:null,introKeys};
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
 function readPlayer(doc){
  for(const message of messageRows(doc).reverse()){
   const chat=[...message.querySelectorAll('.chat')].findLast(isUserChat);
   if(!chat)continue;
   const img=chatAvatar(chat,message),name=img?.getAttribute('alt');
   return name?{name,avatar:img.getAttribute('src')||''}:null;
  }
  return null;
 }
 function readStory(doc,{atStart=false,introKeys=[]}={}){
  const rows=messageRows(doc),intro=new Set(introKeys),groups=[];
  const messages=atStart?rows:rows.slice(-3).reverse();
  let budget=MAX_STORY_TEXT,remaining=MAX_STORY_BEATS;
  for(const message of messages){
   if(budget<=0||remaining<=0)break;
   const messageId=messageKey(message);
   const beats=[];
   const chats=[...message.querySelectorAll('.chat')];
   chats.forEach((chat,chatIndex)=>{
    const img=chatAvatar(chat,message),user=isUserChat(chat);
    const name=img?.getAttribute('alt')||'',avatar=img?.getAttribute('src')||'';
    const paragraphs=[...(chat.childNodes||[])].filter(c=>c.nodeType===1||c.textContent?.trim());
    let index=0;
    for(const paragraph of paragraphs.length?paragraphs:[chat]){
     for(const run of runs(paragraph)){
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
   });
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
 return {runs,readStory,readMessageOrder,readRoomOpening,readPlayer,readChoices,choiceEntries};
});
