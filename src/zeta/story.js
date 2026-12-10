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
  const messages=[...container.querySelectorAll('[id^="message-"]')].slice(-3).reverse(),groups=[];
  let budget=30000,remaining=120;
  for(const message of messages){
   const beats=[];
   const chats=[...message.querySelectorAll('.chat')];
   chats.forEach((chat,chatIndex)=>{
    let row=chat;while(row.parentElement&&row.parentElement!==message)row=row.parentElement;
    const img=row.querySelector('button img[alt]'),user=!!chat.closest('.bg-bubble-user');
    const name=img?.getAttribute('alt')||'',avatar=img?.getAttribute('src')||'';
    const paragraphs=[...(chat.childNodes||[])].filter(c=>c.nodeType===1||c.textContent?.trim());
    let index=0;
    for(const paragraph of paragraphs.length?paragraphs:[chat]){
     for(const run of runs(paragraph)){
      const text=run.text.trim();if(!text||budget<=0||remaining<=0)continue;
      const kind=user?'user':name?run.kind:'narration';
      beats.push({id:`${message.id}:${chatIndex}:${index++}`,messageId:message.id,kind,speaker:kind==='narration'?'':name,actor:user?'':name,text:text.slice(0,budget),avatar});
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
