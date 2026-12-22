(() => {
  'use strict';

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
  function transientDialogue(records,{dialogue,replyForm,original,image,dialogueVisibility,ignoredText}){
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

  globalThis.ZetaOfficialDialogueHistory = Object.freeze({transientDialogue});
})();
