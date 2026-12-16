(() => {
 const playerOrigin='https://labs.zeta-ai.io';
 const wrapperOrigin='https://zeta-ai.io';
 const assetOrigin='https://assets-labs.zeta-ai.io';
 const roomPath=/^\/[^/]+\/vn\/rooms\/[^/]+\/?$/;
 const channel='zeta-touch-v1';

 const roomKey=()=>location.origin===playerOrigin&&roomPath.test(location.pathname)?
  playerOrigin+location.pathname.replace(/\/$/,''):null;
 if(!roomKey()||globalThis.zetaOfficialVNConnected)return;
 if(window!==window.top){
  if(window.parent!==window.top||!document.referrer)return;
  if(new URL(document.referrer).origin!==wrapperOrigin)return;
 }
 globalThis.zetaOfficialVNConnected=true;

 function visible(element){
  return Boolean(element.getClientRects().length&&element.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}));
 }
 function label(button){
  return (button.getAttribute('aria-label')||button.title||button.textContent).trim();
 }
 function playerDialogue(){
  const buttons=[...document.querySelectorAll('button,[role="button"]')].filter(visible);
  const next=buttons.find(button=>['다음으로','Next'].includes(label(button)));
  const previous=buttons.find(button=>['뒤로','Previous','Back'].includes(label(button)));
  const report=buttons.find(button=>['신고','Report'].includes(label(button)));
  const directing=buttons.find(button=>['플레이 디렉팅','Play directing'].includes(label(button)));
  const anchor=next||previous||directing;
  if(!anchor||!report||!directing)return null;
  for(let area=anchor.parentElement;area&&area!==document.body;area=area.parentElement){
   if(area.contains(report)&&area.contains(directing))return area;
  }
  return null;
 }
 function readDialogue(dialogue){
  const walker=document.createTreeWalker(dialogue,NodeFilter.SHOW_TEXT,{
   acceptNode(node){
    const element=node.parentElement;
    if(!node.textContent.trim()||element.closest('button,[role="button"],[contenteditable],textarea,[aria-hidden="true"],[role="tooltip"],script,style,svg')||!visible(element)){
     return NodeFilter.FILTER_REJECT;
    }
    return NodeFilter.FILTER_ACCEPT;
   }
  });
  const lines=[];
  let lastBlock=null;
  while(walker.nextNode()){
   const node=walker.currentNode;
   const block=node.parentElement.closest('p,div,li,blockquote,h1,h2,h3,h4')||dialogue;
   if(block===lastBlock)lines[lines.length-1]+=node.textContent;
   else lines.push(node.textContent);
   lastBlock=block;
  }
  return lines.map(line=>line.trim()).filter(Boolean).join('\n').slice(0,5000);
 }
 function assetURL(image){
  try{
   const url=new URL(image.currentSrc||image.src);
   return url.origin===assetOrigin&&url.pathname.startsWith('/assets/')&&!url.username&&!url.password?url.href:null;
  }catch{return null;}
 }
 function sceneSprite(dialogue,text){
  const speaker=text.split('\n',1)[0].trim();
  for(let area=dialogue.parentElement;area&&area!==document.documentElement;area=area.parentElement){
   const sprites=[...area.querySelectorAll('img[alt]')].flatMap(image=>{
    const name=image.alt.trim();
    if(!name||image.closest('button,[role="button"],[role="dialog"]')||
       (image!==touch?.image&&!visible(image))||getComputedStyle(image).objectFit!=='contain')return [];
    const url=assetURL(image),{width,height}=image.getBoundingClientRect();
    return url&&width>=48&&height>=64?[{image,url,name:name.slice(0,80)}]:[];
   });
   if(sprites.length)return sprites.find(sprite=>sprite.name===speaker)||
    (sprites.length===1?sprites[0]:!text?
     sprites.find(sprite=>sprite.image===touch?.image)||
     (sprites.filter(sprite=>sprite.name!=='나').length===1?sprites.find(sprite=>sprite.name!=='나'):null):null);
  }
  return null;
 }
 let touch=null,touchRequest=0;
 function clearTouch(){
  touchRequest++;
  touch?.dispose();
  touch=null;
 }
 function currentScene(){
  const key=roomKey(),dialogue=key&&playerDialogue();
  if(!dialogue)return null;
  const visibleText=readDialogue(dialogue);
  const sprite=sceneSprite(dialogue,visibleText);
  const firstBreak=visibleText.indexOf('\n');
  const title=firstBreak>0&&visibleText.slice(0,firstBreak)===sprite?.name?sprite.name:'';
  const text=title?visibleText.slice(firstBreak+1):visibleText;
  const editor=[...dialogue.querySelectorAll?.('[contenteditable="true"],textarea')||[]].some(visible);
  return text||editor?{key,sprite,title,text:text||'답장을 입력해 주세요.'}:null;
 }
 let last=null,sequence=0;
 function context(){
  const scene=currentScene();
  if(!scene)return null;
  const {key,sprite,title,text}=scene;
  if(touch&&(!touch.image.isConnected||!touch.image.getClientRects().length||assetURL(touch.image)!==touch.url))clearTouch();
  touch?.layout();
  const avatar=touch?{name:touch.name,url:touch.url}:sprite?{name:sprite.name,url:sprite.url}:null;
  const extendsLine=last?.key===key&&last.avatar?.url===avatar?.url&&text.startsWith(last.text);
  if(!extendsLine)sequence++;
  const id='official-vn-'+sequence;
  last={key,text,avatar};
  return {
   key,officialVN:true,nativeTouch:Boolean(touch),draft:'',draftKnown:false,editable:false,directEntry:false,maxLength:5000,
   story:[{id,messageId:id,kind:'narration',speaker:title,actor:avatar?.name||'',avatar:avatar?.url||'',text}],
   messageOrder:[id],avatars:avatar?[avatar]:[],preferredAvatar:avatar?.url||null
  };
 }
 async function attachTouch(request){
  const scene=currentScene(),sprite=scene?.sprite;
  if(!sprite||scene.key!==request.key||sprite.url!==request.url)return false;
  if(touch?.image===sprite.image&&touch.url===sprite.url)return true;
  clearTouch();
  const id=touchRequest;
  const {mountOfficialCheek}=await import(chrome.runtime.getURL('src/zeta/official-vn-touch.mjs'));
  const current=()=>id===touchRequest&&roomKey()===scene.key&&sprite.image.isConnected&&sprite.image.getClientRects().length>0&&assetURL(sprite.image)===sprite.url;
  const mounted=await mountOfficialCheek(sprite,request.face,current,{
   isBlocked:element=>Boolean(playerDialogue()?.contains(element))
  });
  if(!current()||!mounted){mounted?.dispose();return false;}
  touch={...mounted,image:sprite.image,url:sprite.url,name:sprite.name};
  return true;
 }

 chrome.runtime.onMessage.addListener((request,sender,respond)=>{
  if(sender.id!==chrome.runtime.id||request?.channel!==channel||!roomKey())return false;
  if(request.type==='official-vn-touch'){
   (async()=>{
    try{
     const ready=await attachTouch(request);
     respond({ok:true,context:{ready}});
    }catch(error){respond({ok:false,message:error.message});}
   })();
   return true;
  }
  if(request.type!=='official-vn-context')return false;
  const scene=context();
  if(scene)respond({ok:true,context:scene});
  else respond({ok:false,code:'official_player_loading',message:'공식 비주얼노벨에서 대사가 표시된 플레이 화면을 열어 주세요.'});
  return false;
 });
})();
