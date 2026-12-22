(() => {
 'use strict';

 function createHoverOcclusion({actors,actorBox,imageRect,supportsSurface}){
  // Address exactly the skipped sprites without tagging page nodes or enabling
  // unrelated images. Recompute the path if the player reorders its children.
  function imageSelector(image){
   const path=[];
   for(let node=image;node.parentElement;node=node.parentElement){
    const index=Array.prototype.indexOf.call(node.parentElement.children,node);
    path.push(':nth-child('+(index+1)+')');
   }
   return ':root>'+path.reverse().join('>');
  }
  const hitTestSheet=new CSSStyleSheet();
  let lastSelector='';
  function withHitLayers(layers,read){
   const passive=layers.filter(image=>getComputedStyle(image).pointerEvents==='none');
   if(!passive.length)return read(false);
   // Even a lone image can be clipped inside its bounding rectangle.
   const selector=passive.map(imageSelector).join(',');
   if(selector!==lastSelector){
    hitTestSheet.replaceSync(selector+'{pointer-events:auto!important}');
    lastSelector=selector;
   }
   const sheets=document.adoptedStyleSheets;
   sheets.push(hitTestSheet);
   try{
    // An inline !important rule can prevent the browser from testing a layer.
    if(passive.some(image=>getComputedStyle(image).pointerEvents==='none'))return null;
    return read(true);
   }finally{
    sheets.pop();
   }
  }
  // The VN's transparent stage captures native clicks over passive sprites.
  // Match only its empty, full-stage sibling, never a control or a modal.
  function stageLayer(target,image){
   if(!target?.matches('div:empty:not([role],[tabindex],[aria-label],[contenteditable])'))return false;
   const stage=target.parentElement;
   if(!stage?.contains(image)||!stage.contains(actors.dialogue)||target.contains(image))return false;
   const css=getComputedStyle(target);
   if(css.position!=='absolute'||css.zIndex!=='0'||css.backgroundColor!=='rgba(0, 0, 0, 0)'||
      css.backgroundImage!=='none'||getComputedStyle(image).mixBlendMode!=='plus-lighter')return false;
   const box=stage.getBoundingClientRect(),layer=target.getBoundingClientRect();
   return ['x','y','width','height'].every(key=>Math.abs(box[key]-layer[key])<1);
  }
  function clearMargin(actor,box,area){
   if(!actor?.bands||!supportsSurface(actor.image))return false;
   const {bands}=actor;
   const rows=bands.length/box.height;
   const first=Math.max(0,Math.floor((area.top-box.y-1)*rows));
   const last=Math.min(bands.length-1,Math.floor((area.top+area.height-box.y+1)*rows));
   for(let i=first;i<=last;i++){
    const [l,r]=bands[i];
    if(l<r && area.left+area.width+1>=box.x+l*box.width && area.left-1<=box.x+r*box.width)return false;
   }
   return true;
  }
  function touchExposed(image,point,target,testedLayers){
   if(target===image)return true;
   if(!stageLayer(target,image))return false;
   for(const el of document.elementsFromPoint(point.x,point.y)){
    if(el===image)return true;
    if(el===target)continue;
    const other=actors.list.find(a=>a.image===el);
    if(!other)return false;
    // pickPortrait has tested these pixels, including gaps inside a band.
    if(testedLayers){
     if(!testedLayers.includes(el)||!supportsSurface(el))return false;
     continue;
    }
    const box=actorBox(other,imageRect(el),getComputedStyle(el).objectPosition);
    if(!clearMargin(other,box,{left:point.x,top:point.y,width:0,height:0}))return false;
   }
   return false;
  }

  function backgroundExposed(target,image){
   return target===image||stageLayer(target,image);
  }

  function portraitExposed(image,point,target,layers,checkPortrait){
   return withHitLayers(layers,changed=>touchExposed(image,point,
    changed?document.elementFromPoint(point.x,point.y):target,checkPortrait?layers:null));
  }

  return {backgroundExposed,portraitExposed};
 }

 globalThis.ZetaOfficialHoverOcclusion=Object.freeze({createHoverOcclusion});
})();
