(() => {
  'use strict';

  const {toggleSlot} = globalThis.ZetaOfficialToggleLayout;

  function createToggleView({visible, onToggle, getDebugToggle, onCalibrate}) {
    // A small control should not intercept the player's existing controls.
    let layoutFrame=0;
    const controls='button,a[href],[role="button"],input,textarea,[contenteditable="true"]';
    function positionToggle(){
      if(layoutFrame || !host.isConnected)return;
      layoutFrame=requestAnimationFrame(()=>{
        layoutFrame=0;
        if(!host.isConnected)return;
        const viewport={width:innerWidth,height:innerHeight};
        const obstacles=[...document.querySelectorAll(controls)]
          .filter(visible).map(node=>node.getBoundingClientRect())
          .filter(box=>box.bottom>0 && box.top<viewport.height && box.right>0 && box.left<viewport.width)
          .sort((a,b)=>a.left-b.left);
        for(const mode of ['full','compact','stacked','switch']){
          if(mode==='full' && !edit.hidden && viewport.width<400)continue;
          bar.classList.toggle('switch-only',mode==='switch');
          bar.classList.toggle('stacked',mode==='stacked');
          button.classList.toggle('compact',mode!=='full');
          const slot=toggleSlot(obstacles,bar.getBoundingClientRect(),viewport);
          if(!slot)continue;
          host.style.right=slot.right+'px';
          host.style.top=slot.top+'px';
          host.style.visibility='visible';
          return;
        }
        // A fully covered player must still allow native menus to be dismissed.
        host.style.visibility='hidden';
      });
    }
    const layoutObserver=new MutationObserver(records=>{
      if(records.some(({target,type})=>type==='childList'||target.matches(controls)||target.querySelector(controls))){
        positionToggle();
      }
    });
    const host=document.createElement('div');
    host.dataset.zetaOfficialTouch='';
    const root=host.attachShadow({mode:'open'});
    root.innerHTML=`
      <style>
        :host{all:initial;position:fixed;top:max(10px,env(safe-area-inset-top));right:10px;
          z-index:2147483646;display:flex;align-items:flex-end;flex-direction:column;pointer-events:none}
        button,output{font:600 12px/1.4 system-ui,sans-serif;color:white;background:#201f2be8;
          padding:7px 11px;border:1px solid #ffffff40;border-radius:18px;box-shadow:0 2px 8px #0002}
        button{display:flex;align-items:center;gap:6px;cursor:pointer;pointer-events:auto;white-space:nowrap}
        button:focus-visible{outline:2px solid #c8bfff;outline-offset:2px}
        button:before{content:"";width:7px;height:7px;border-radius:50%;background:#aaa}
        button[aria-pressed=true]:before{background:#90edcf}
        button.compact{box-sizing:border-box;width:44px;height:32px;padding:5px;font-size:0;gap:0}
        button.compact:before{width:18px;height:18px;flex:none}
        button.compact[aria-pressed=true]:before{margin-left:auto}
        nav{display:flex;flex-direction:row-reverse;gap:5px;width:max-content}
        nav.stacked{flex-direction:column}
        button[hidden],.switch-only .edit{display:none}
        button.edit:before,dialog button:before{display:none}
        button.edit{justify-content:center}
        .compact + .edit{width:44px;height:32px;padding:0;font-size:0;gap:0}
        .compact + .edit:after{content:'보정';font-size:12px}
        .compact + .edit[data-draw]:after{content:'지정'}
        dialog{width:min(290px,80vw);max-height:80vh;border:0;border-radius:18px;
          background:#201f2b;color:white;font:600 15px/1.5 system-ui;text-align:center;pointer-events:auto}
        dialog::backdrop{background:#11101b99}
        dialog button{margin-top:8px;width:100%;white-space:normal;overflow-wrap:anywhere;justify-content:center}
        output{max-width:min(240px,80vw);margin-top:6px;border-radius:9px;font-weight:400}
        output:empty{display:none}
      </style>
      <nav aria-label="터치 설정">
        <button type="button" aria-label="캐릭터 터치"></button>
        <button type="button" class="edit" aria-haspopup="dialog" hidden></button>
      </nav>
      <dialog aria-label="보정할 인물 선택"></dialog>
      <output role="status"></output>`;
    const button=root.querySelector('button'),status=root.querySelector('output');
    const bar=root.querySelector('nav'),edit=root.querySelector('.edit'),picker=root.querySelector('dialog');
    let actors=[];
    function setActors(next){
      if(picker.open)picker.close();
      picker.replaceChildren();
      actors=next;
      const draw=actors.length>0&&actors.every(actor=>!actor.face);
      edit.hidden=!actors.length;
      edit.toggleAttribute('data-draw',draw);
      edit.textContent=draw?'영역 지정':'위치 보정';
      edit.setAttribute('aria-label',edit.textContent);
      edit.title=edit.textContent;
      positionToggle();
    }
    edit.onclick=event=>{
      event.stopPropagation();
      if(!event.isTrusted||!actors.length)return;
      if(actors.length===1)return onCalibrate(actors[0],edit);
      picker.textContent='보정할 인물을 선택하세요';
      function option(text,actor){
        const item=document.createElement('button');
        item.textContent=text;
        item.onclick=e=>{
          if(!e.isTrusted)return;
          picker.close();
          if(actor)onCalibrate(actor,edit);
        };
        picker.append(item);
      }
      actors.forEach((actor,i)=>option((i+1)+'. '+actor.name+(actor.face?'':' · 영역 지정'),actor));
      option('취소');
      picker.showModal();
    };
    let timer;
    function inform(message){
      clearTimeout(timer);
      status.textContent=message;
      if(message)timer=setTimeout(()=>{status.textContent='';},3500);
    }

    function show(enabled){
      if(!host.isConnected){
        document.documentElement.append(host);
        layoutObserver.observe(document.body,{childList:true,subtree:true,attributeFilter:['hidden','class','style']});
        window.addEventListener('resize',positionToggle);
        window.addEventListener('scroll',positionToggle,{capture:true,passive:true});
      }
      positionToggle();
      button.textContent=enabled?'터치 켜짐':'터치 꺼짐';
      button.title='캐릭터 터치 '+(enabled?'끄기':'켜기');
      button.setAttribute('aria-pressed',String(enabled));
    }

    function detach(){
      layoutObserver.disconnect();
      window.removeEventListener('resize',positionToggle);
      window.removeEventListener('scroll',positionToggle,true);
      cancelAnimationFrame(layoutFrame);
      layoutFrame=0;
      inform('');
      host.remove();
    }

    for(const type of ['click','pointerdown','pointerup','keydown','keyup']){
      bar.addEventListener(type,event=>event.stopPropagation());
      picker.addEventListener(type,event=>event.stopPropagation());
    }
    button.addEventListener('click',async event=>{
      event.stopPropagation();
      if(!event.isTrusted || button.disabled)return;
      const debug=event.shiftKey && getDebugToggle();
      if(debug){
        debug();
        return;
      }
      button.disabled=true;
      try{
        await onToggle();
      }finally{
        button.disabled=false;
      }
    });

    return {root, show, inform, detach, setActors};
  }

  globalThis.ZetaOfficialToggleView = Object.freeze({createToggleView});
})();
