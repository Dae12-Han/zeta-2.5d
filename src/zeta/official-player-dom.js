(() => {
  'use strict';

  const assetOrigin='https://assets-labs.zeta-ai.io';
  const {selectSprite} = globalThis.ZetaOfficialScene;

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
        return url&&width>=48&&height>=64?[{image,url,name:name.slice(0,80)}]:[];
      });
      if(sprites.length)return sprites;
    }
    return [];
  }

  function resolveActors(){
    const dialogue=playerDialogue();
    if(!dialogue)return [];
    return sceneSprites(dialogue).filter(({image})=>image.complete&&image.naturalWidth)
      .map(sprite=>({...sprite,dialogue}));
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
    const sprite=selectSprite(sprites,line,selected??fallback);
    return sprite ? {key,dialogue,line,sprite,nodes,replyForm,pointed:!!fallback} : null;
  }

  // A → B → A must invalidate the press even if the final snapshot matches.
  function watchGesture({dialogue,sprite,line,nodes,replyForm},onInvalid,{editor,stillCurrent}={}){
    let stale=false;
    const containsLine=element=>nodes.some(node=>element.contains(node));
    const removesTarget=node=>node.contains(sprite.image)||(editor&&node.contains(editor))||containsLine(node);
    function inspect(records){
      if(stale || !records.length)return;
      // A synchronous round trip may already be invisible in the final DOM.
      for(const record of records){
        const {target,type,attributeName,removedNodes}=record;
        const changesImage=target===sprite.image && ['src','srcset','alt'].includes(attributeName);
        const hidesActor=attributeName==='hidden' && target.contains(sprite.image);
        if(changesImage || hidesActor ||
              (type==='characterData' && nodes.includes(target)) ||
              (type==='childList' && [...removedNodes].some(removesTarget)) ||
              (['hidden','aria-hidden'].includes(attributeName) && containsLine(target))){
          invalidate();
          return;
        }
      }
      if(!visible(sprite.image)||(stillCurrent&&!stillCurrent(records)))return invalidate();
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

  function brighten(start,editor){
    const {image}=start.sprite;
    // The player can nest the image and its touch patches inside a separate
    // brightness container. Stop before any shared stage or dialogue.
    const dimmed=filter=>/^brightness\(0\.\d+\)$/.test(filter);
    let stack=image.parentElement;
    const dedicated=()=>stack.contains(image)&&!stack.contains(start.dialogue)&&
      !stack.querySelector('button,input,textarea,[role="button"]')&&
      [...stack.querySelectorAll('img')].every(other=>other===image||!visible(other));
    while(stack&&stack!==document.body){
      if(!dedicated())return;
      const filter=getComputedStyle(stack).filter;
      if(dimmed(filter))break;
      if(filter!=='none')return;
      stack=stack.parentElement;
    }
    if(!stack||stack===document.body)return;
    // Cancel reveals the player's latest style, including changes during the reply.
    const animation=stack.animate([{filter:'brightness(1)'},{filter:'brightness(1)'}],{duration:1,fill:'forwards'});
    const watch=watchGesture(start,()=>animation.cancel(),{
      editor,
      stillCurrent(records){
        if(!dedicated()||!visible(editor)||!start.dialogue.isConnected)return false;
        if(animation.playState==='idle'||!records.some(({target,attributeName})=>
          (attributeName==='style'||attributeName==='class')&&target.contains(stack)))return true;
        // Read the page's filter without our override. Do not mask a new
        // compound effect or clear the selection on a transform alone.
        animation.effect.target=null;
        if(!dimmed(getComputedStyle(stack).filter))return false;
        animation.effect.target=stack;
        return true;
      }
    });
    return {
      hide(){animation.cancel();},
      resume(){if(watch.valid()&&dimmed(getComputedStyle(stack).filter))animation.play();},
      dispose(){
        watch.cancel();
        animation.cancel();
      }
    };
  }

  globalThis.ZetaOfficialPlayerDOM = Object.freeze({brighten,visible, resolveActors, capture, watchGesture});
})();
