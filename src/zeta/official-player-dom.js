(() => {
  'use strict';

  const assetOrigin='https://assets-labs.zeta-ai.io';
  const {selectSprite} = globalThis.ZetaOfficialScene;
  const {transientDialogue} = globalThis.ZetaOfficialDialogueHistory;

  const identities = new WeakMap();
  function identity(node){
    if(!identities.has(node))identities.set(node,Symbol());
    return identities.get(node);
  }
  function spriteValue({image,url,name}){
    return {image:identity(image),url,name};
  }
  function imageRect(image){
    const {left,top,right,bottom,width,height}=image.getBoundingClientRect();
    return {left,top,right,bottom,width,height};
  }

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
  const ignoredText='button,[role="button"],[contenteditable],textarea,[aria-hidden="true"],[role="tooltip"],script,style,svg';
  // A display:contents wrapper has no box, but its text and children can render.
  // Keep its inherited visibility and check subtree blockers on the nearest box.
  function dialogueVisibility(element,replyForm){
    if(!element || replyForm?.contains(element) || element.closest(ignoredText))return null;
    let box=element;
    let style=getComputedStyle(box);
    const visibility=style.visibility;
    while(style.display==='contents'){
      box=box.parentElement;
      if(!box)return null;
      style=getComputedStyle(box);
    }
    return box.getClientRects().length && box.checkVisibility({checkOpacity:true}) ? visibility : null;
  }
  function readDialogue(dialogue,nodes,replyForm){
    // A reply form can include visible counters and validation messages.
    // Never exclude the dialogue itself if a form wraps the entire player.
    const walker=document.createTreeWalker(dialogue,NodeFilter.SHOW_TEXT,{
      acceptNode(node){
        return node.textContent.trim() && dialogueVisibility(node.parentElement,replyForm)==='visible'
          ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    const lines=[];
    let lastBlock=null;
    while(walker.nextNode()){
      const node=walker.currentNode;
      nodes.push(node);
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
  function sceneSprites(dialogue){
    for(let area=dialogue.parentElement;area&&area!==document.documentElement;area=area.parentElement){
      const sprites=[...area.querySelectorAll('img[alt]')].flatMap(image=>{
        const name=image.alt.trim();
        if(!name||image.closest('button,[role="button"],[role="dialog"]')||
              !visible(image)||getComputedStyle(image).objectFit!=='contain')return [];
        const url=assetURL(image),{width,height}=image.getBoundingClientRect();
        return url&&width>=48&&height>=64?[{image,url,name:name.slice(0,80)}]:[];
      });
      if(sprites.length)return sprites;
    }
    return [];
  }

  async function measureBitmap({image, width, height}) {
    if (!image.srcset && !image.closest('picture')) return {width, height};
    // Reuse the decoded resource without fetching or reading its pixels.
    const bitmap = await createImageBitmap(image);
    try {
      return {width: bitmap.width, height: bitmap.height};
    } finally {
      bitmap.close();
    }
  }

  function resolveActors(){
    const dialogue=playerDialogue();
    if(!dialogue)return [];
    return sceneSprites(dialogue).filter(({image})=>image.complete&&image.naturalWidth)
      .map(sprite=>({...sprite,dialogue}));
  }

  function capture(key,editor,selected,openReplyHighlight){
    if(!key || document.hidden)return null;
    const dialogue=playerDialogue();
    if(!dialogue)return null;
    const nodes=[];
    const form=editor?.closest('form,[role="form"]');
    const replyForm=form && form!==dialogue && dialogue.contains(form)?form:null;
    const line=readDialogue(dialogue,nodes,replyForm);
    const sprites=sceneSprites(dialogue);
    const candidates=sprites.map(spriteValue);
    const chosen=selectSprite(candidates,line,selected && spriteValue(selected));
    if(!chosen)return null;
    const sprite=sprites[candidates.indexOf(chosen)];
    const scene={dialogue,sprite,line,nodes,replyForm};
    return {
      snapshot:{key,dialogue:identity(dialogue),line,sprite:chosen},
      actorName:sprite.image.alt,
      brighten:openReplyHighlight && (()=>openReplyHighlight({
        image:sprite.image,dialogue,visible,
        watchScene:(onInvalid,stillCurrent)=>watchGesture(scene,onInvalid,{
          editor,
          stillCurrent:()=>stillCurrent()&&visible(editor)&&dialogue.isConnected
        })
      })),
      watch:onInvalid=>watchGesture(scene,onInvalid)
    };
  }

  // A → B → A must invalidate the press even if the final snapshot matches.
  function watchGesture({dialogue,sprite,line,nodes,replyForm},onInvalid,{editor,stillCurrent}={}){
    let stale=false;
    const containsLine=element=>nodes.some(node=>element.contains(node));
    const removesTarget=node=>node.contains(dialogue)||node.contains(sprite.image)||(editor&&node.contains(editor))||containsLine(node);
    function inspect(records){
      if(stale || !records.length)return;
      for(const {type,target,attributeName,removedNodes} of records){
        const changesImage=target===sprite.image && ['src','srcset','alt'].includes(attributeName);
        const hidesActor=attributeName==='hidden' && target.contains(sprite.image);
        if(changesImage || hidesActor ||
              (type==='characterData' && nodes.includes(target)) ||
              (type==='childList' && [...removedNodes].some(removesTarget)) ||
              (['hidden','aria-hidden'].includes(attributeName) && containsLine(target))){
          return invalidate();
        }
      }
      if(!visible(sprite.image)||(stillCurrent&&!stillCurrent()))return invalidate();
      // Use the same visible text filter as capture() for additions and styling.
      // Editor decorations can change during the native input transaction.
      const current=[];
      if(readDialogue(dialogue,current,replyForm)!==line || current.length!==nodes.length ||
            current.some((node,i)=>node!==nodes[i]))return invalidate();
      // An intermediate state needs at least two changes in the same delivery.
      if(records.length>1 && transientDialogue(records,{
        dialogue,replyForm,original:new Set(nodes),image:sprite.image,dialogueVisibility,ignoredText
      }))invalidate();
    }
    function invalidate(){
      cancel();
      onInvalid?.();
    }
    function cancel(){
      if(stale)return;
      stale=true;
      observer.disconnect();
    }
    const observer=new MutationObserver(inspect);
    observer.observe(dialogue,{
      subtree:true,childList:true,characterData:true,characterDataOldValue:true,
      attributeOldValue:true,attributeFilter:['hidden','aria-hidden','class','style','id']
    });
    // The dialogue may have a separate wrapper outside the actor's ancestry.
    for(let parent=dialogue.parentElement;parent&&!parent.contains?.(sprite.image);parent=parent.parentElement){
      observer.observe(parent,{childList:true});
    }
    // Watch only the selected actor and its containers during this press.
    // An animation changing the transform alone must not cancel a gesture.
    observer.observe(sprite.image,{attributeFilter:['src','srcset','alt','hidden','class','style']});
    for(let parent=sprite.image.parentElement;parent;parent=parent.parentElement){
      if(dialogue.contains(parent))continue;
      observer.observe(parent,{childList:true,attributeFilter:['hidden','class','style']});
    }
    // The reply form may be a sibling of the dialogue. Stop at the first
    // shared ancestor to preserve the more specific observers above.
    for(let node=editor;node&&!dialogue.contains(node)&&!node.contains(sprite.image);node=node.parentElement){
      observer.observe(node,{childList:true,attributeFilter:['hidden','class','style']});
    }
    return {
      valid(){
        inspect(observer.takeRecords());
        return !stale;
      },
      cancel
    };
  }

  globalThis.ZetaOfficialPlayerDOM = Object.freeze({visible, resolveActors, measureBitmap, capture, imageRect});
})();
