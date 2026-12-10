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
 function readStory(doc){
  const container=doc.querySelector('[aria-label="Chat messages"]');if(!container)return [];
  // Virtualized rows keep data-key even when the latest reply has no inner id.
  // A live answer uses local-reply until Zeta replaces it with a persisted row.
  // Prefer those outer rows so nested legacy ids cannot duplicate a message.
  const keyed=[...container.querySelectorAll('[data-key^="message-"], [data-key^="local-reply-"]')];
  const messages=(keyed.length?keyed:[...container.querySelectorAll('[id^="message-"]')]).slice(-3).reverse(),groups=[];
  let budget=30000,remaining=120;
  for(const message of messages){
   const messageId=message.getAttribute('data-key')||message.id;
   const beats=[];
   const chats=[...message.querySelectorAll('.chat')];
   chats.forEach((chat,chatIndex)=>{
    // Outer virtual rows can wrap multiple speakers. Find this bubble's own
    // avatar row rather than taking the first portrait from the shared wrapper.
    let row=chat.parentElement,img=null;
    while(row){img=row.querySelector(':scope > button img[alt]');if(img||row===message)break;row=row.parentElement;}
    const user=!!chat.closest('.bg-bubble-user');
    const name=img?.getAttribute('alt')||'',avatar=img?.getAttribute('src')||'';
    const paragraphs=[...(chat.childNodes||[])].filter(c=>c.nodeType===1||c.textContent?.trim());
    let index=0;
    for(const paragraph of paragraphs.length?paragraphs:[chat]){
     for(const run of runs(paragraph)){
      const text=run.text.trim();if(!text||budget<=0||remaining<=0)continue;
      const kind=user?'user':name?run.kind:'narration';
      beats.push({id:`${messageId}:${chatIndex}:${index++}`,messageId,kind,speaker:kind==='narration'?'':name,actor:user?'':name,text:text.slice(0,budget),avatar});
      budget-=text.length;remaining--;
     }
    }
   });
   groups.push(beats);
  }
  return groups.reverse().flat();
 }
 return {runs,readStory};
});
