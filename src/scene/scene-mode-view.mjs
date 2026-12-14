// Presentation wiring for shared scene transitions, independent of gesture input.
export class SceneModeView{
 constructor({session,doc=document,win=window,focusCompose=()=>{}}){
  Object.assign(this,{session,doc,focusCompose});
  for(const [selector,mode]of [['#scene-touch','touch'],['#scene-settings','settings']])
   doc.querySelector(selector).addEventListener('click',()=>session.enter(mode,{toggle:true}));
  doc.querySelector('[data-touch-close]').addEventListener('click',()=>session.enter('reading'));
  doc.addEventListener('keydown',event=>{
   if(event.key==='Escape'&&session.mode==='touch'&&session.enter('reading'))event.preventDefault();
  });
  doc.querySelector('#compose-open').addEventListener('click',()=>session.enter('compose'));
  doc.querySelector('#compose-close').addEventListener('click',()=>{
   if(session.enter('reading'))doc.querySelector('[data-line]').focus();
  });
  doc.querySelector('#touch-mount').addEventListener('pointerdown',event=>{
   if(!session.interrupt('touch')){event.preventDefault();event.stopImmediatePropagation();}
  },{capture:true});
  win.addEventListener('blur',()=>session.interrupt());
  doc.addEventListener('visibilitychange',()=>{if(doc.hidden)session.interrupt();});
 }
 render(mode){
  const wasTouchOpen=this.doc.body.dataset.touchOpen==='true';
  for(const [id,key,owner]of [['scene-touch','touchOpen','touch'],['scene-settings','settingsOpen','settings'],['compose-open','composing','compose']]){
   const open=mode===owner;this.doc.body.dataset[key]=String(open);this.doc.querySelector('#'+id).setAttribute('aria-expanded',String(open));
  }
  if(mode==='touch'&&!wasTouchOpen)this.doc.querySelector('[data-touch-close]').focus();
  if(mode==='reading'&&wasTouchOpen)this.doc.querySelector('#scene-touch').focus();
  if(mode==='compose')this.focusCompose();
 }
}
