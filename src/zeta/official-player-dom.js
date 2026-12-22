(() => {
  'use strict';

  const assetOrigin='https://assets-labs.zeta-ai.io';
  const {selectSprite} = globalThis.ZetaOfficialScene;
  const nodeIds=new WeakMap();

  function nodeId(node){
    if(!nodeIds.has(node))nodeIds.set(node,Symbol());
    return nodeIds.get(node);
  }

  function spriteIdentity({imageId,url,name}){
    return {imageId,url,name};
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
  function readDialogue(dialogue,nodes,replyForm){
    // A reply form can include visible counters and validation messages.
    // Never exclude the dialogue itself if a form wraps the entire player.
    const walker=document.createTreeWalker(dialogue,NodeFilter.SHOW_TEXT,{
      acceptNode(node){
        const element=node.parentElement;
        if(replyForm?.contains(element))return NodeFilter.FILTER_REJECT;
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
        return url&&width>=48&&height>=64?[{image,imageId:nodeId(image),url,name:name.slice(0,80)}]:[];
      });
      if(sprites.length)return sprites;
    }
    return [];
  }

  function resolveActors(){
    const dialogue=playerDialogue();
    if(!dialogue)return [];
    return sceneSprites(dialogue).filter(({image})=>image.complete&&image.naturalWidth)
      .map(sprite=>({...sprite,dialogue,dialogueId:nodeId(dialogue)}));
  }

  async function measureBitmap(actor){
    if(!actor)return null;
    const {image,width,height}=actor;
    if(!image.srcset&&!image.closest('picture'))return {width,height};
    // Reuse the decoded resource without a fetch or reading its pixels.
    const bitmap=await createImageBitmap(image);
    try{return {width:bitmap.width,height:bitmap.height};}
    finally{bitmap.close();}
  }

  function capture(key,editor,selected,pointed){
    if(!key || document.hidden)return null;
    const dialogue=playerDialogue();
    if(!dialogue)return null;
    const nodes=[];
    const form=editor?.closest('form,[role="form"]');
    const replyForm=form && form!==dialogue && dialogue.contains(form)?form:null;
    const line=readDialogue(dialogue,nodes,replyForm);
    const sprites=sceneSprites(dialogue);
    const fallback=!line&&sprites.length>1&&pointed?pointed():null;
    const target=selected??fallback;
    const sprite=selectSprite(sprites.map(spriteIdentity),line,target&&spriteIdentity(target));
    if(!sprite)return null;
    const {image}=sprites.find(item=>item.imageId===sprite.imageId);
    const snapshot={dialogue,image,line,nodes,replyForm};
    return {
      identity:{key,dialogueId:nodeId(dialogue),line,sprite},
      pointed:!!fallback,
      watch:(onInvalid,stillCurrent)=>watchGesture(snapshot,onInvalid,stillCurrent),
      brighten:()=>brighten(snapshot,editor)
    };
  }

  // A → B → A must invalidate the press even if the final snapshot matches.
  function watchGesture({dialogue,image,line,nodes,replyForm},onInvalid,stillCurrent){
    let stale=false;
    const containsLine=element=>nodes.some(node=>element.contains(node));
    function inspect(records){
      if(stale || !records.length)return;
      // A synchronous round trip may already be invisible in the final DOM.
      for(const record of records){
        const {target,type,attributeName,removedNodes}=record;
        const changesImage=target===image && ['src','srcset','alt'].includes(attributeName);
        const hidesActor=attributeName==='hidden' && target.contains(image);
        if(changesImage || hidesActor ||
              (type==='characterData' && nodes.includes(target)) ||
              (type==='childList' && [...removedNodes].some(node=>node.contains(image)||containsLine(node))) ||
              (['hidden','aria-hidden'].includes(attributeName) && containsLine(target))){
          invalidate();
          return;
        }
      }
      if(!visible(image)||(stillCurrent&&!stillCurrent()))return invalidate();
      // Use the same visible text filter as capture() for additions and styling.
      // Editor decorations can change during the native input transaction.
      const current=[];
      if(readDialogue(dialogue,current,replyForm)!==line || current.length!==nodes.length ||
            current.some((node,i)=>node!==nodes[i]))invalidate();
    }
    function invalidate(){
      cancel();
      onInvalid?.();
    }
    function cancel(){
      stale=true;
      observer.disconnect();
    }
    const observer=new MutationObserver(inspect);
    observer.observe(dialogue,{
      subtree:true,childList:true,characterData:true,
      attributeFilter:['hidden','aria-hidden','class','style']
    });
    // Watch only the selected actor and its containers during this press.
    // An animation changing the transform alone must not cancel a gesture.
    observer.observe(image,{attributeFilter:['src','srcset','alt','hidden','class','style']});
    for(let parent=image.parentElement;parent;parent=parent.parentElement){
      if(dialogue.contains(parent))continue;
      observer.observe(parent,{childList:true,attributeFilter:['hidden','class','style']});
    }
    return {
      valid(){
        inspect(observer.takeRecords());
        return !stale;
      },
      cancel
    };
  }

  function brighten(start,editor){
    const {image}=start;
    // The player can nest the image and its touch patches inside a separate
    // brightness container. Stop before any shared stage or dialogue.
    let stack=image.parentElement;
    const dedicated=()=>stack.contains(image)&&!stack.contains(start.dialogue)&&
      !stack.querySelector('button,input,textarea,[role="button"]')&&
      [...stack.querySelectorAll('img')].every(other=>other===image||!visible(other));
    while(stack&&stack!==document.body){
      if(!dedicated())return;
      const filter=getComputedStyle(stack).filter;
      if(/^brightness\(0\.\d+\)$/.test(filter))break;
      if(filter!=='none')return;
      stack=stack.parentElement;
    }
    if(!stack||stack===document.body)return;
    // Cancel reveals the player's latest style, including changes during the reply.
    const effect=stack.animate([{filter:'brightness(1)'},{filter:'brightness(1)'}],{duration:1,fill:'forwards'});
    const watch=watchGesture(start,()=>effect.cancel(),()=>dedicated()&&visible(editor)&&start.dialogue.isConnected);
    return {
      hide(){effect.cancel();},
      resume(){if(watch.valid())effect.play();},
      dispose(){
        watch.cancel();
        effect.cancel();
      }
    };
  }

  globalThis.ZetaOfficialPlayerDOM = Object.freeze({visible, resolveActors, measureBitmap, capture});
})();
