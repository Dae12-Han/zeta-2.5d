(() => {
  'use strict';

  const assetOrigin='https://assets-labs.zeta-ai.io';
  const {selectSprite} = globalThis.ZetaOfficialScene;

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
    const candidates=sprites.map(spriteValue);
    const chosen=selectSprite(candidates,line,target && spriteValue(target));
    if(!chosen)return null;
    const sprite=sprites[candidates.indexOf(chosen)];
    const scene={dialogue,sprite,line,nodes,replyForm};
    return {
      snapshot:{key,dialogue:identity(dialogue),line,sprite:chosen},
      actorName:sprite.image.alt,
      pointed:!!fallback,editor,
      matchesActor:actor=>actor.image===sprite.image && actor.url===sprite.url &&
        actor.name===sprite.name && actor.dialogue===dialogue,
      brighten:()=>brighten(scene,editor),
      watch:onInvalid=>watchGesture(scene,onInvalid)
    };
  }

  // A removed element has no computed style. Use only readable static selectors
  // whose ancestry we can reconstruct. In particular :empty can change on removal.
  function visibilityRules(){
    const rules=[];
    function collect(list){
      for(const rule of list){
        if(rule instanceof CSSMediaRule && matchMedia(rule.conditionText).matches)collect(rule.cssRules);
        if(!(rule instanceof CSSStyleRule))continue;
        const {display,visibility,opacity}=rule.style;
        if(!display&&!visibility&&!opacity)continue;
        // Keep attribute values intact when counting selectors or splitting lists.
        for(const selector of rule.selectorText.match(/(?:\[[^\]]*\]|[^,\[])+/g)??[]){
          const simple=selector.replace(/\[[^\]]*\]/g,'.attr');
          if(/[:+~\\|&]/.test(simple))continue;
          const ids=simple.match(/#/g)?.length??0;
          const classes=simple.match(/\./g)?.length??0;
          const tags=simple.match(/(?:^|[\s>])[a-zA-Z]/g)?.length??0;
          rules.push({selector,style:rule.style,ids,classes,tags});
        }
      }
    }
    for(const sheet of [...document.styleSheets,...document.adoptedStyleSheets]){
      if(sheet.disabled || (sheet.media.length && !matchMedia(sheet.media.mediaText).matches))continue;
      let list;
      try{list=sheet.cssRules;}catch{continue;} // Cross-origin sheet.
      collect(list);
    }
    // Stable sorting keeps source order for equal specificity.
    return rules.sort((a,b)=>a.ids-b.ids || a.classes-b.classes || a.tags-b.tags);
  }

  function textVisibility(element,rules,inherited){
    const styles=[];
    for(const {selector,style} of rules){
      try{if(element.matches(selector))styles.push(style);}catch{continue;}
    }
    styles.push(element.style);
    function value(key){
      let normal;
      for(let i=styles.length-1;i>=0;i--){
        const style=styles[i];
        if(!style[key])continue;
        if(style.getPropertyPriority(key)==='important')return style[key];
        normal??=style[key];
      }
      return normal;
    }
    // Display and opacity can conceal the whole subtree. Visibility is inherited.
    if(value('display')==='none'||value('opacity')==='0')return null;
    const own=value('visibility');
    if(own==='visible'||own==='initial')return 'visible';
    if(own==='hidden'||own==='collapse')return own;
    return inherited;
  }

  // MutationRecord contains live nodes. Undo one batch in reverse, testing
  // insertions and text writes in the parent they had at that instant.
  function transientDialogue(records,dialogue,replyForm,original,image){
    const parents=new Map(),children=new Map(),text=new Map(),attributes=new Map();
    let rules,inert;
    const parentOf=node=>parents.has(node)?parents.get(node):node.parentElement;

    function visibleAt(node){
      // Leave the unchanged prefix to the browser, including forms and controls.
      const path=[];
      let changed=-1;
      for(let element=parentOf(node);;element=parentOf(element)){
        if(!element || element===replyForm || path.includes(element))return false;
        if(parents.has(element)||attributes.has(element))changed=path.length;
        path.push(element);
        if(element===dialogue)break;
      }
      if(changed<0)return dialogueVisibility(path[0],replyForm)==='visible';
      // The dialogue root can itself have historical attributes.
      const anchor=path[changed+1]??dialogue.parentElement;
      let visibility=dialogueVisibility(anchor,replyForm);
      if(visibility===null)return false;

      // No live page insertion, text copy or execution of page components.
      inert??=document.implementation.createHTMLDocument('');
      let parent;
      const ancestors=[];
      for(let el=anchor;el;el=el.parentElement)ancestors.push(el);
      for(const el of ancestors.reverse()){
        const copy=inert.importNode(el,false);
        parent?.append(copy);
        parent=copy;
      }
      for(let i=changed;i>=0;i--){
        const el=path[i],copy=inert.importNode(el,false);
        for(const [key,value] of attributes.get(el)??[]){
          if(value===null)copy.removeAttribute(key);
          else copy.setAttribute(key,value);
        }
        parent.append(copy);
        if(copy.hidden||copy.matches(ignoredText))return false;
        visibility=textVisibility(copy,rules??=visibilityRules(),visibility);
        if(visibility===null)return false;
        parent=copy;
      }
      return visibility==='visible';
    }

    function differs(node){
      if(node.nodeType===Node.TEXT_NODE){
        const nonempty=text.get(node)??!!node.data.trim();
        return nonempty && visibleAt(node)!==original.has(node);
      }
      if(node.nodeType!==Node.ELEMENT_NODE || node===replyForm)return false;
      for(const child of children.get(node)??node.childNodes){
        if(differs(child))return true;
      }
      return false;
    }

    for(let i=records.length-1;i>=0;i--){
      const {type,target,oldValue,attributeName,addedNodes,removedNodes}=records[i];
      if(type==='characterData'){
        if(differs(target))return true;
        text.set(target,!!oldValue?.trim());
      }else if(type==='attributes'){
        // Ancestors of the portrait are watched separately, without old values.
        if(target!==dialogue && (target.contains(dialogue) || target.contains(image)))continue;
        if(!attributes.has(target))attributes.set(target,new Map());
        attributes.get(target).set(attributeName,oldValue);
        if(differs(target))return true;
      }else if(type==='childList' && (target===dialogue || !target.contains(dialogue))){
        if(!children.has(target))children.set(target,new Set(target.childNodes));
        const list=children.get(target);
        for(const node of addedNodes){
          if(differs(node))return true;
          list.delete(node);
          parents.set(node,null);
        }
        for(const node of removedNodes){
          list.add(node);
          parents.set(node,target);
        }
      }
    }
    return false;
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
      if(records.length>1 && transientDialogue(records,dialogue,replyForm,new Set(nodes),sprite.image))invalidate();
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
    const filterObserver=new MutationObserver(()=>{
      if(animation.playState==='idle')return;
      // Read the page's filter without the override. A selector can use any
      // attribute on the stack or its ancestors, and transforms can coexist.
      animation.effect.target=null;
      if(dimmed(getComputedStyle(stack).filter)){
        animation.effect.target=stack;
      }else{
        dispose();
      }
    });
    const watch=watchGesture(start,dispose,{
      editor,
      stillCurrent(){
        return dedicated()&&visible(editor)&&start.dialogue.isConnected;
      }
    });
    for(let node=stack;node;node=node.parentElement){
      filterObserver.observe(node,{attributes:true});
    }
    function dispose(){
      filterObserver.disconnect();
      watch.cancel();
      animation.cancel();
    }
    return {
      hide(){animation.cancel();},
      resume(){if(watch.valid()&&dimmed(getComputedStyle(stack).filter))animation.play();},
      dispose
    };
  }

  globalThis.ZetaOfficialPlayerDOM = Object.freeze({visible, resolveActors, measureBitmap, capture, imageRect});
})();
