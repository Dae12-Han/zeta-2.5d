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
  function dialogueArea(element,replyForm){
    return element && !replyForm?.contains(element) && !element.closest(ignoredText) && visible(element);
  }
  function readDialogue(dialogue,nodes,replyForm){
    // A reply form can include visible counters and validation messages.
    // Never exclude the dialogue itself if a form wraps the entire player.
    const walker=document.createTreeWalker(dialogue,NodeFilter.SHOW_TEXT,{
      acceptNode(node){
        return node.textContent.trim() && dialogueArea(node.parentElement,replyForm)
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
    return {
      snapshot:{key,dialogue:identity(dialogue),line,sprite:chosen},
      pointed:!!fallback,editor,
      matchesActor:actor=>actor.image===sprite.image && actor.url===sprite.url &&
        actor.name===sprite.name && actor.dialogue===dialogue,
      watch:onInvalid=>watchGesture({dialogue,sprite,line,nodes,replyForm},onInvalid)
    };
  }

  // Detached nodes have no computed style. Collect readable static rules
  // including ID and attribute overrides of a class declaration.
  function visibilityRules(){
    const styles=[];
    function collect(rules){
      for(const rule of rules){
        if(rule instanceof CSSMediaRule && matchMedia(rule.conditionText).matches)collect(rule.cssRules);
        // State selectors such as :empty can match only after a clear.
        if(!(rule instanceof CSSStyleRule) || rule.selectorText.includes(':'))continue;
        const {display,visibility,opacity}=rule.style;
        if(display||visibility||opacity)styles.push(rule);
      }
    }
    for(const sheet of [...document.styleSheets,...document.adoptedStyleSheets]){
      if(sheet.disabled || (sheet.media.length && !matchMedia(sheet.media.mediaText).matches))continue;
      let rules;
      try{rules=sheet.cssRules;}catch{continue;} // Cross-origin sheet.
      collect(rules);
    }
    return styles;
  }

  // MutationRecord stores live nodes. A later clear can erase both the text
  // and its parent link before the observer runs. Keep history for this batch only.
  function detachedText(records){
    const removed=new Map(),added=new Set(),editedText=new Set(),path=new Set();
    let styles,inert;
    for(const {type,target,oldValue,addedNodes,removedNodes} of records){
      if(type==='characterData' && (oldValue?.trim() || target.data.trim()))editedText.add(target);
      if(type!=='childList')continue;
      for(const child of addedNodes)added.add(child);
      if(removedNodes.length){
        if(!removed.has(target))removed.set(target,[]);
        for(const child of removedNodes)removed.get(target).push(child);
      }
    }
    // Match descendant and child selectors on shallow, inert copies only.
    // Never reconnect page nodes or copy the dialogue text into the page.
    function ancestry(element){
      inert??=document.implementation.createHTMLDocument('');
      const copy=inert.importNode(element,false);
      if(element.parentElement)ancestry(element.parentElement).append(copy);
      return copy;
    }
    function hidden(element,copy){
      if(element.hidden || element.matches(ignoredText))return true;
      const inline=element.style;
      if(inline.display==='none'||inline.visibility==='hidden'||inline.opacity==='0')return true;
      styles??=visibilityRules();
      const matches=styles.filter(rule=>{
        try{return copy.matches(rule.selectorText);}catch{return false;}
      });
      // Conflicting declarations cannot establish that a line was hidden.
      return [['display','none'],['visibility','hidden'],['opacity','0']].some(([key,value])=>{
        if(inline[key])return false;
        const values=matches.map(rule=>rule.style[key]).filter(Boolean);
        return values.length && values.every(v=>v===value);
      });
    }
    function containsText(node,parent,inserted){
      inserted ||= added.has(node);
      if(node.nodeType===Node.TEXT_NODE){
        return editedText.has(node) || (inserted && !!node.data.trim());
      }
      if(node.nodeType!==Node.ELEMENT_NODE || path.has(node))return false;
      const copy=parent.ownerDocument.importNode(node,false);
      parent.append(copy);
      if(hidden(node,copy))return false;
      path.add(node);
      const check=child=>containsText(child,copy,inserted);
      const found=[...node.childNodes].some(check) || !!removed.get(node)?.some(check);
      path.delete(node);
      return found;
    }
    return (node,parent)=>{
      const container=node.nodeType===Node.ELEMENT_NODE?ancestry(parent):null;
      return containsText(node,container,false);
    };
  }

  // A → B → A must invalidate the press even if the final snapshot matches.
  function watchGesture({dialogue,sprite,line,nodes,replyForm},onInvalid){
    let stale=false;
    const containsLine=element=>nodes.some(node=>element.contains(node));
    function changedText(record,hasDialogueText){
      const {target,type,oldValue}=record;
      if(type==='characterData'){
        return nodes.includes(target) || (target.nodeType===Node.TEXT_NODE && oldValue?.trim() &&
          dialogue.contains(target) && dialogueArea(target.parentElement,replyForm));
      }
      if(type!=='childList')return false;
      if([...record.removedNodes].some(node=>node.contains(dialogue)||node.contains(sprite.image)||containsLine(node))){
        return true;
      }
      // Start from removals so an edited, initially empty node also counts.
      return dialogue.contains(target) && [...record.removedNodes].some(node=>!dialogue.contains(node) &&
        dialogueArea(target,replyForm) && hasDialogueText(node,target));
    }
    function inspect(records){
      if(stale || !records.length)return;
      // A synchronous round trip may already be invisible in the final DOM.
      let history;
      const hasDialogueText=(node,parent)=>(history??=detachedText(records))(node,parent);
      for(const record of records){
        const {target,attributeName}=record;
        const changesImage=target===sprite.image && ['src','srcset','alt'].includes(attributeName);
        const hidesActor=attributeName==='hidden' && target.contains(sprite.image);
        if(changesImage || hidesActor || changedText(record,hasDialogueText) ||
              (['hidden','aria-hidden'].includes(attributeName) && containsLine(target))){
          invalidate();
          return;
        }
      }
      if(!visible(sprite.image))return invalidate();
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
      if(stale)return;
      stale=true;
      observer.disconnect();
    }
    const observer=new MutationObserver(inspect);
    observer.observe(dialogue,{
      subtree:true,childList:true,characterData:true,characterDataOldValue:true,
      attributeFilter:['hidden','aria-hidden','class','style']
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
