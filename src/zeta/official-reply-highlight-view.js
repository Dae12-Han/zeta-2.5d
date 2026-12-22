(() => {
  'use strict';

  function openReplyHighlight({image, dialogue, visible, watchScene}){
    // The player can nest the image and its touch patches inside a separate
    // brightness container. Stop before any shared stage or dialogue.
    const dimmed=filter=>/^brightness\(0\.\d+\)$/.test(filter);
    let stack=image.parentElement;
    const dedicated=()=>stack.contains(image)&&!stack.contains(dialogue)&&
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
    const watch=watchScene(dispose,dedicated);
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

  globalThis.ZetaOfficialReplyHighlightView = Object.freeze({openReplyHighlight});
})();
