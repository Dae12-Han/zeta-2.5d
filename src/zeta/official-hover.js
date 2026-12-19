(() => {
 'use strict';
 function project(face,rect,position='50% 50%'){
  const scale=Math.min(rect.width/face.width,rect.height/face.height);
  const offset=(value,space)=>value.endsWith('%')?space*parseFloat(value)/100:parseFloat(value);
  const [px,py]=position.split(' ');
  const x=rect.left+offset(px,rect.width-face.width*scale);
  const y=rect.top+offset(py,rect.height-face.height*scale);
  return face.zones.map(z=>({part:z.part,x:x+z.x*scale,y:y+z.y*scale,rx:z.rx*scale,ry:z.ry*scale}));
 }
 function hit(zones,x,y){
  return zones.find(z=>((x-z.x)/z.rx)**2+((y-z.y)/z.ry)**2<=1)?.part;
 }
 if(typeof module==='object' && module.exports){module.exports={project,hit};return;}

 function start({root,signal,resolve,notify}){
  const cache=new Map();
  const frame=document.createElement('iframe');
  frame.hidden=true;
  frame.tabIndex=-1;
  frame.setAttribute('aria-hidden','true');
  const detectorURL=chrome.runtime.getURL('src/character/detect.html');
  frame.src=detectorURL;
  const channel=new MessageChannel();
  const port=channel.port1;
  let ready=false,id=0,actors=[],pending=null,point=null,marked=null,debug=false;
  let refreshFrame=0,paintFrame=0,timer;
  const markers=[];
  const diagnostic=document.createElement('output');
  diagnostic.style.pointerEvents='none';
  const toggle=root.querySelector('button');
  const setStatus=text=>toggle.setAttribute('aria-description',text);
  setStatus('캐릭터를 기다리는 중');
  const style=document.createElement('style');
  style.textContent='[data-zeta-face-hover]{cursor:grab!important}[data-zeta-face-hover="down"]{cursor:grabbing!important}';
  document.documentElement.append(style);

  function clearCursor(){
   marked?.removeAttribute('data-zeta-face-hover');
   marked=null;
  }
  function paint(){
   paintFrame=0;
   const target=point && document.elementFromPoint(point.x,point.y);
   const blocked=!target||target===root.host||actors[0]?.dialogue.contains(target)||
    target.closest('button,[role="button"],[role="dialog"],a,input,textarea,select,[contenteditable],video');
   const zones=[],hits=[];
   for(const {image,face} of actors){
    if(!face||!image.isConnected||document.hidden)continue;
    const rect=image.getBoundingClientRect();
    const projected=project(face,rect,getComputedStyle(image).objectPosition);
    zones.push(...projected);
    if(blocked||point.x<rect.left||point.x>=rect.right||point.y<rect.top||point.y>=rect.bottom)continue;
    const part=hit(projected,point.x,point.y);
    if(part)hits.push(projected.find(zone=>zone.part===part));
   }
   const active=hits.length===1?hits[0]:null;
   const part=active?.part;
   while(markers.length>(debug?zones.length:0))markers.pop().remove();
   if(debug){
    diagnostic.textContent=toggle.getAttribute('aria-description')+' · '+actors.length+'명 · '+zones.length+'개'+
     (active?' · 호버 '+active.part:'');
    diagnostic.textContent+=' '+actors.filter(a=>!a.face&&a.stage).map(a=>a.stage).join(', ');
    if(!diagnostic.isConnected)root.append(diagnostic);
    for(const [index,z] of zones.entries()){
     const marker=markers[index]??=document.createElement('div');
     marker.dataset.zone=z.part;
     marker.setAttribute('role','img');
     marker.setAttribute('aria-label',({hair:'머리',left:'왼쪽 볼',right:'오른쪽 볼'})[z.part]+' 인식 영역'+(active===z?' 호버':''));
     marker.style.cssText='position:fixed;pointer-events:none;border-radius:50%;background:#bb93ff40;outline:1px solid #c8bfff';
     if(active===z)marker.style.background='#80ff9970';
     Object.assign(marker.style,{left:z.x-z.rx+'px',top:z.y-z.ry+'px',width:z.rx*2+'px',height:z.ry*2+'px'});
     if(!marker.isConnected)root.append(marker);
    }
   }
   if(marked!==target||!part)clearCursor();
   if(part){
    marked=target;
    marked.dataset.zetaFaceHover=point.down?'down':part;
   }
  }
  function schedulePaint(){
   if(!paintFrame)paintFrame=requestAnimationFrame(paint);
  }
  // One inference at a time. An undefined result is queued, null means detection failed.
  function submit(){
   if(ready && pending)port.postMessage({id,url:pending.url});
  }
  function sameScene(next){
   return actors.length===next.length&&actors.every(({image,url},i)=>image===next[i].image&&url===next[i].url);
  }
  function finish(face){
   clearTimeout(timer);
   if(signal.aborted||!pending)return;
   if(document.hidden||!sameScene(resolve())){
    refresh();
    return;
   }
   if(face){
    if(cache.size>=12)cache.delete(cache.keys().next().value);
    cache.set(pending.url,face);
   }
   for(const actor of actors)if(actor.url===pending.url)actor.face=face;
   pending=null;
   advance();
   schedulePaint();
  }
  function advance(){
   pending=actors.find(actor=>actor.face===undefined);
   if(!pending){
    const failed=actors.length&&!actors.some(actor=>actor.face);
    setStatus(!actors.length?'캐릭터를 기다리는 중':failed?'얼굴을 찾지 못했어요.':'머리와 양쪽 볼 인식 완료');
    if(failed)notify('얼굴을 찾지 못했어요.');
    return;
   }
   id++;
   setStatus('얼굴 인식 중');
   if(!frame.isConnected)root.append(frame);
   submit();
   timer=setTimeout(()=>{
    id++;
    if(ready)port.postMessage(null);
    finish(null);
   },15000);
  }
  port.onmessage=({data})=>{
   if(data.ready){ready=true;submit();return;}
   if(data.id===id&&pending){pending.stage=data.stage;finish(data.face);}
  };
  frame.addEventListener('load',()=>{
   frame.contentWindow.postMessage('zeta-face-port',new URL(detectorURL).origin,[channel.port2]);
  },{once:true,signal});
  const resize=new ResizeObserver(scheduleRefresh);
  function refresh(){
   refreshFrame=0;
   if(signal.aborted)return;
   const next=document.hidden?[]:resolve();
   if(!sameScene(next)){
    id++;
    clearTimeout(timer);
    clearCursor();
    resize.disconnect();
    if(ready)port.postMessage(null);
    if(actors.length&&!actors.some(actor=>actor.face)&&!pending)notify('');
    actors=next;
    for(const actor of actors){
     resize.observe(actor.image);
     actor.face=cache.get(actor.url);
    }
    advance();
   }else actors.forEach((actor,i)=>{actor.dialogue=next[i].dialogue;});
   paint();
  }
  function scheduleRefresh(){
   if(!signal.aborted&&!refreshFrame)refreshFrame=requestAnimationFrame(refresh);
  }
  const observer=new MutationObserver(scheduleRefresh);
  observer.observe(document.body,{subtree:true,childList:true,characterData:true,
   attributeFilter:['alt','src','srcset','hidden','style','class','aria-hidden']});
  const options={signal,capture:true,passive:true};
  for(const type of ['pointermove','pointerdown','pointerup']){
   document.addEventListener(type,event=>{
    if(!event.isTrusted||event.pointerType!=='mouse')return;
    point={x:event.clientX,y:event.clientY,down:Boolean(event.buttons&1)};
    schedulePaint();
   },options);
  }
  function leave(){point=null;clearCursor();if(debug)schedulePaint();}
  window.addEventListener('blur',leave,options);
  document.addEventListener('pointerout',e=>{if(!e.relatedTarget)leave();},options);
  document.addEventListener('pointercancel',leave,options);
  document.addEventListener('visibilitychange',scheduleRefresh,options);
  document.addEventListener('load',e=>{if(e.target instanceof HTMLImageElement)scheduleRefresh();},options);
  window.addEventListener('scroll',schedulePaint,options);
  window.addEventListener('resize',scheduleRefresh,options);
  function toggleDebug(){
   debug=!debug;
   if(!debug)diagnostic.remove();
   schedulePaint();
  }
  document.addEventListener('keydown',e=>{
   if(e.isTrusted && e.altKey && e.shiftKey && e.code==='KeyH' && !e.repeat &&
      !e.target.closest('input,textarea,[contenteditable]')){
    e.preventDefault();
    e.stopImmediatePropagation();
    toggleDebug();
   }
  },{signal,capture:true});
  signal.addEventListener('abort',()=>{
   observer.disconnect();
   resize.disconnect();
   cancelAnimationFrame(refreshFrame);
   cancelAnimationFrame(paintFrame);
   clearTimeout(timer);
   clearCursor();
   port.close();
   diagnostic.remove();
   frame.remove();
   style.remove();
   for(const marker of markers)marker.remove();
   toggle.removeAttribute('aria-description');
   cache.clear();
  },{once:true});
  scheduleRefresh();
  return toggleDebug;
 }
 globalThis.ZetaOfficialHover={start};
})();
