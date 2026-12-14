(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ZetaStory=api;})(typeof globalThis!=='undefined'?globalThis:this,()=>{
 'use strict';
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
 function readStory(doc){
  const messages=messageRows(doc).slice(-3).reverse(),groups=[];
  let budget=30000,remaining=120;
  for(const message of messages){
   const messageId=message.getAttribute('data-key')||message.id;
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
      if(user&&run.kind==='narration')beat.isAction=true;
      beats.push(beat);
      budget-=text.length;remaining--;
     }
    }
   });
   groups.push(beats);
  }
  return groups.reverse().flat();
 }
 return {runs,readStory,readPlayer};
});
