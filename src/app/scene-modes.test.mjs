import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {mountSceneModes} from './scene-modes.mjs';
import {NovelView} from '../scene/novel.mjs';
import {ReadingPortrait} from '../scene/reading-portrait.mjs';

class Element extends EventTarget{
 constructor(){super();this.dataset={};this.style={setProperty(){}};this.attrs={};this.hidden=false;this.value='';this.capture=null;}
 get textContent(){return (this.children||[]).map(child=>typeof child==='string'?child:child.textContent).join('');}
 set textContent(text){this.children=[text];}
 replaceChildren(...children){this.children=children;}
 append(...children){this.children=[...(this.children||[]),...children];}
 prepend(...children){this.children=[...children,...(this.children||[])];}
 contains(child){return (this.children||[]).some(node=>node===child||node?.contains?.(child));}
 get firstElementChild(){return this.children?.[0]||null;}
 setAttribute(key,value){this.attrs[key]=value;}
 getAttribute(key){return this.attrs[key]??null;}
 hasAttribute(key){return Object.hasOwn(this.attrs,key);}
 focus(){document.focused=this;}
 showModal(){this.open=true;}
 close(){this.open=false;}
 getBoundingClientRect(){return {width:300,height:300};}
 setPointerCapture(id){this.capture=id;}hasPointerCapture(id){return this.capture===id;}
 releasePointerCapture(){this.capture=null;}
 querySelectorAll(tag){return (this.children||[]).flatMap(node=>node?.tagName===tag?[node]:node?.querySelectorAll?.(tag)||[]);}
}
function harness(t,prepare=async()=>true,onChoice=()=>{},onStart=()=>{}){
 const previous=new Map(['document','window','innerWidth','matchMedia'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 const elements=new Map(),get=selector=>{if(!elements.has(selector))elements.set(selector,new Element());return elements.get(selector);};
 const root=get('#novel');root.querySelector=get;root.querySelectorAll=selector=>selector==='[data-eye-step]'?[get('step1'),get('step2'),get('step3')]:[get('[data-eye-away]'),get('[data-eye-return]')];
 get('[data-eye-sheet]').querySelectorAll=root.querySelectorAll;
 get('[data-eye-away]').setAttribute('data-eye-away','');
 const doc=Object.assign(new EventTarget(),{querySelector:get,createElement:tagName=>Object.assign(new Element(),{tagName}),body:{dataset:{},classList:{contains:()=>true}}});
 Object.defineProperty(doc,'activeElement',{get:()=>doc.focused});
 Object.assign(globalThis,{document:doc,window:new EventTarget(),innerWidth:1280,matchMedia:()=>({matches:true})});
 t.after(()=>{for(const [key,value]of previous)if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];});
 let mounted,touchCancelled=0,expressionCancelled=0;
 const novel=new NovelView({onChange:()=>{},onChoice,onStart,onMode:mode=>mounted.session.enter(mode),onPrepared:()=>mounted.session.complete('touch')});
 const portrait={look:0,setLook(value){this.look=value;}},gaze=[];
 mounted=mountSceneModes({root,novel,portrait,prepare,gestures:{cancel(){touchCancelled++;},setSceneGaze(offset){gaze.push(offset);}},expression:{cancel(){expressionCancelled++;}}});
 const source={id:'beat',messageId:'reply',kind:'narration',actor:'하루',text:'그는 당신과 눈을 맞췄다.'};
 const read=(change={})=>{const frame={roomKey:'room',target:'하루',beat:source,source,visibleText:source.text,revision:'v1',latestId:'reply',ready:true,active:true,...change};mounted.eyeContact.read(frame);};
 read();
 const emit=(selector,type='click',props={})=>{const event=new Event(type,{cancelable:true});Object.assign(event,props);get(selector).dispatchEvent(event);return event;};
 return {...mounted,novel,doc,get,emit,read,portrait,gaze,cancelled:()=>[touchCancelled,expressionCancelled]};
}
test('opening a new room offers direct entry and only moves on when the first response arrives',t=>{
 let starts=0;
 const f=harness(t,undefined,undefined,()=>{starts++;});
 const intro={id:'intro',messageId:'intro',kind:'narration',text:'연회장 문이 열렸다.'};
 const context={story:[intro],messageOrder:['intro','divider'],draft:'',editable:true,atStart:true,canStart:true,maxLength:5000};
 f.novel.sync(context,true,{mode:'reading'});
 f.novel.setOpeningControls({canStart:true,editable:true,blocked:false});
 assert.equal(f.get('[data-opening-actions]').hidden,false);
 assert.equal(f.get('[data-scene-actions]').hidden,true);
 assert.equal(f.get('[data-next]').disabled,true);
 assert.equal(f.get('[data-opening-start]').disabled,false);
 f.emit('[data-opening-write]');
 assert.equal(f.session.mode,'compose');
 assert.equal(f.doc.focused,f.novel.input);
 assert.equal(starts,0);
 f.novel.input.value='첫 초안';f.emit('textarea','input');
 f.emit('#compose-close');
 f.novel.setOpeningControls({canStart:true,editable:true,blocked:false});
 assert.equal(f.get('[data-opening-start]').disabled,true);
 f.novel.accept();
 f.novel.setOpeningControls({canStart:true,editable:true,blocked:false});
 f.emit('[data-opening-start]');
 assert.equal(starts,1);
 f.novel.waitForOpening(new Set(['intro','divider']));
 f.novel.sync({...context,canStart:false});
 assert.equal(f.get('[data-reply-status]').textContent,'제타에서 첫 장면을 기다리는 중…');
 assert.equal(f.get('[data-opening-actions]').hidden,true);
 const response={id:'first',messageId:'first',kind:'speech',text:'어서 오세요.'};
 f.novel.sync({...context,story:[intro,response],messageOrder:['intro','divider','first'],atStart:false,canStart:false});
 assert.equal(f.novel.timeline.current.id,'first');
 assert.equal(f.get('[data-reply-status]').textContent,'');
 assert.equal(f.get('[data-scene-actions]').hidden,false);
});

test('the next arrow moves focus to the opening action when it reaches the last scene',t=>{
 const f=harness(t);
 const story=[
  {id:'illustration',messageId:'intro',kind:'illustration',text:''},
  {id:'last',messageId:'intro',kind:'speech',text:'마지막 도입 대사'}
 ];
 f.novel.sync({story,atStart:true,draft:'',editable:true},true);
 f.novel.setOpeningControls({canStart:true,editable:true,blocked:false});
 f.get('[data-next]').focus();
 f.emit('[data-next]');
 assert.equal(f.novel.timeline.current.id,'last');
 assert.equal(f.get('[data-next]').disabled,true);
 assert.equal(f.doc.activeElement,f.get('[data-opening-start]'));
});

test('a late opening starts at page one once per room and then preserves the reading position',t=>{
 const f=harness(t);
 const intro=[
  {id:'first',messageId:'first',kind:'narration',text:'첫 지문',intro:true},
  {id:'middle',messageId:'middle',kind:'narration',text:'가운데 지문',intro:true},
  {id:'last',messageId:'last',kind:'narration',text:'마지막 지문',intro:true}
 ];
 const context={draft:'',editable:true,maxLength:5000};
 const sync=(story,overrides={},reset=false)=>f.novel.sync({
  ...context,story,messageOrder:story.map(beat=>beat.messageId),...overrides
 },reset,{mode:'reading'});
 const partial=()=>intro.slice(1).map(({intro,...beat})=>beat);

 sync(partial(),{},true);
 assert.equal(f.novel.timeline.current.text,'마지막 지문');
 sync([],{atStart:true,draftKnown:false,editable:false});
 sync(intro,{atStart:true});
 assert.equal(f.get('[data-progress]').textContent,'01 / 03');
 assert.equal(f.novel.timeline.current.text,'첫 지문');

 f.emit('[data-next]');
 assert.equal(f.novel.timeline.current.id,'middle');
 const updated=intro.map(beat=>beat.id==='middle'?{...beat,text:'갱신된 가운데 지문'}:beat);
 sync(updated,{atStart:true});
 assert.equal(f.novel.timeline.current.text,'갱신된 가운데 지문');

 sync(updated,{atStart:false,draftKnown:false,editable:false});
 sync(updated,{atStart:true});
 assert.equal(f.get('[data-progress]').textContent,'02 / 03');
 assert.equal(f.novel.timeline.current.id,'middle');

 sync(partial(),{},true);
 assert.equal(f.novel.timeline.current.text,'마지막 지문');
 sync(intro,{atStart:true});
 assert.equal(f.get('[data-progress]').textContent,'01 / 03');
 assert.equal(f.novel.timeline.current.text,'첫 지문');
});

test('an opening that returns to the ready state leaves the waiting view and can be started again',t=>{
 let starts=0;
 const f=harness(t,undefined,undefined,()=>{starts++;});
 const intro={id:'intro',messageId:'intro',kind:'narration',text:'연회장 문이 열렸다.'};
 const context={story:[intro],messageOrder:['intro'],draft:'',atStart:true,editable:true,canStart:true};
 f.novel.sync(context,true,{mode:'reading'});
 f.emit('[data-opening-start]');
 f.novel.waitForOpening(new Set(['intro']));
 f.novel.sync({...context,canStart:false});
 assert.equal(f.get('[data-opening-actions]').hidden,true);

 f.novel.sync(context,false,{mode:'reading'});
 f.novel.setOpeningControls({canStart:true,editable:true,blocked:false});
 assert.equal(f.get('[data-reply-status]').textContent,'');
 assert.equal(f.get('[data-opening-actions]').hidden,false);
 assert.match(f.get('[data-opening-note]').textContent,/다시/);
 assert.equal(starts,1);
 f.emit('[data-opening-start]');
 assert.equal(starts,2);
});

test('a first response started in Zeta also advances the opening past a poll without controls',t=>{
 const f=harness(t);
 const intro={id:'intro',messageId:'intro',kind:'narration',text:'연회장 문이 열렸다.'};
 const context={story:[intro],messageOrder:['intro','divider'],draft:'',atStart:true,editable:true,maxLength:5000};
 f.novel.sync(context,true,{mode:'reading'});
 f.emit('[data-opening-write]');
 f.novel.input.value='작성 중인 첫 대사';f.emit('textarea','input');
 f.novel.sync({...context,atStart:false,draftKnown:false,editable:false},false,{mode:'compose'});
 const response={id:'first',messageId:'first',kind:'speech',text:'어서 오세요.'};
 f.novel.sync({...context,story:[intro,response],messageOrder:['intro','divider','first'],atStart:false},false,{mode:'compose'});
 assert.equal(f.session.mode,'reading');
 assert.equal(f.novel.timeline.current.id,'first');
 assert.equal(f.novel.text,'작성 중인 첫 대사');
});

test('the scene no longer exposes or opens the retired distance reply mode',t=>{
 const panel=readFileSync(new URL('../scene/panel.html',import.meta.url),'utf8');
 assert.doesNotMatch(panel,/data-distance-|거리로 답하기/);
 const f=harness(t);
 assert.equal(f.session.enter('distance'),false);
 assert.equal(f.session.mode,'reading');
});
test('real scene assembly switches eye, touch, settings and compose with matching ARIA and focus',t=>{
 const f=harness(t);
 f.emit('[data-eye-open]');f.eyeContact.move(1);assert.equal(f.portrait.look,1);
 f.emit('#scene-touch');assert.equal(f.eyeContact.state.phase,'idle');assert.equal(f.portrait.look,0);
 assert.equal(f.doc.body.dataset.touchOpen,'true');assert.equal(f.get('#scene-touch').attrs['aria-expanded'],'true');
 f.emit('#scene-settings');assert.equal(f.doc.body.dataset.touchOpen,'false');assert.equal(f.doc.body.dataset.settingsOpen,'true');
 f.emit('#compose-open');assert.equal(f.doc.body.dataset.settingsOpen,'false');assert.equal(f.doc.body.dataset.composing,'true');assert.equal(f.doc.focused,f.novel.input);
 f.emit('#compose-close');assert.equal(f.session.mode,'reading');assert.equal(f.doc.body.dataset.composing,'false');
 f.emit('#scene-touch');f.emit('#scene-touch');assert.equal(f.doc.body.dataset.touchOpen,'false');
});
test('exiting the touch sheet restores focus and keeps the draft and page',t=>{
 const f=harness(t);
 const story=[
  {id:'scene-one',messageId:'scene',kind:'narration',text:'첫 장면'},
  {id:'scene-two',messageId:'scene',kind:'narration',text:'다음 장면'}
 ];
 f.novel.sync({story,draft:'작성 중인 대사',editable:true,maxLength:5000},true,{mode:'reading'});
 f.emit('[data-next]');
 assert.equal(f.novel.timeline.current.id,'scene-two');

 f.emit('#scene-touch');
 assert.equal(f.doc.focused,f.get('[data-touch-close]'));
 f.emit('[data-touch-close]');
 assert.equal(f.session.mode,'reading');
 assert.equal(f.doc.focused,f.get('#scene-touch'));

 f.emit('#scene-touch');
 const escape=new Event('keydown',{cancelable:true});
 Object.assign(escape,{key:'Escape'});
 f.doc.dispatchEvent(escape);
 assert.equal(escape.defaultPrevented,true);
 assert.equal(f.doc.body.dataset.touchOpen,'false');
 assert.equal(f.doc.focused,f.get('#scene-touch'));
 assert.equal(f.novel.timeline.current.id,'scene-two');
 assert.equal(f.novel.text,'작성 중인 대사');
});

test('novel action chip and successful send use the same transition owner without discarding text',t=>{
 const f=harness(t);f.novel.input.value='내가 쓴 대사';f.emit('#scene-touch');
 f.novel.prepared('*볼을 받쳐 준다.*');assert.equal(f.doc.body.dataset.touchOpen,'false');assert.equal(f.novel.chip.hidden,false);
 f.emit('[data-action-chip]');assert.equal(f.session.mode,'compose');assert.equal(f.doc.focused,f.novel.input);
 f.novel.sent();assert.equal(f.doc.body.dataset.composing,'false');assert.equal(f.novel.input.value,'내가 쓴 대사');
});
test('clearing the scene draft after a late preparation survives another context poll',t=>{
 const f=harness(t),context={draft:'',editable:true,maxLength:5000};
 const prepared={...context,draft:'*볼을 살짝 당긴다.*\n지우려던 초안'};
 const conflict=f.get('[data-conflict]');
 f.novel.sync(context,true);
 f.novel.input.value='응답 대기 중 새로 쓴 초안';f.emit('textarea','input');
 f.novel.sync(prepared,false,{preserveDraft:true});
 assert.equal(f.novel.text,'응답 대기 중 새로 쓴 초안');assert.equal(conflict.hidden,false);

 f.novel.input.value='';f.emit('textarea','input');
 f.novel.sync(prepared);
 assert.equal(f.novel.text,'');assert.equal(conflict.hidden,false);

 f.emit('[data-refresh-draft]');
 assert.equal(f.novel.text,prepared.draft);assert.equal(conflict.hidden,true);
});
test('a draft conflict clears when editing or polling makes both drafts agree',t=>{
 const f=harness(t),context={draft:'이전 초안',editable:true,maxLength:5000};
 const prepared={...context,draft:'준비한 초안'},local='내가 고친 초안';
 const conflict=f.get('[data-conflict]');
 for(const source of ['scene','native']){
  f.novel.sync(context,true);
  f.novel.input.value=local;f.emit('textarea','input');
  f.novel.sync(prepared,false,{preserveDraft:true});
  assert.equal(conflict.hidden,false);

  if(source==='scene'){
   f.novel.input.value=prepared.draft;f.emit('textarea','input');
  }else f.novel.sync({...prepared,draft:local});
  assert.equal(f.novel.base,source==='scene'?prepared.draft:local);
  assert.equal(f.novel.dirty,false);assert.equal(conflict.hidden,true);
 }
});
test('choice text sends directly while its pencil and direct input can return to the same list',t=>{
 const requests=[],f=harness(t,undefined,request=>requests.push(request)),reply='*손을 흔든다.* 안녕.',draft='내가 적은 첫 줄';
 const choices=[{text:reply,parts:[{kind:'narration',text:'손을 흔든다.'},{kind:'speech',text:' 안녕.'}]},
  {text:'반가워.',parts:[{kind:'speech',text:'반가워.'}]}];
 const previous={id:'first',messageId:'response',kind:'speech',speaker:'하루',text:'첫 대사'};
 const last={...previous,id:'last',text:'마지막 대사'};
 const context={story:[previous,last],player:{name:'또또'},choices,draft:'',editable:false,directEntry:true,maxLength:5000};
 const options=f.get('[data-reply-options]'),sheet=f.get('[data-reply-choices]'),delivery=f.get('.scene-delivery');
 f.novel.sync(context,true);
 f.emit('[data-next]');
 assert.equal(f.session.mode,'reading');
 assert.equal(f.novel.line.textContent,last.text);
 f.emit('[data-next]');
 assert.equal(f.session.mode,'compose');
 assert.equal(f.novel.replyPlayer.name,'또또');
 assert.equal(sheet.hidden,false);
 assert.equal(delivery.hidden,true);
 const [first,second]=options.children;
 const [send,edit]=first.children;
 assert.equal(f.doc.focused,send);
 assert.equal(send.children[0].tagName,'em');
 assert.equal(edit.attrs['aria-label'],'1번 선택지 수정');
 assert.equal(second.firstElementChild.textContent,'반가워.');
 f.novel.sync({...context,choices:structuredClone(choices)});
 assert.equal(options.firstElementChild,first);

 f.emit('[data-direct-reply]');
 assert.equal(f.doc.focused,f.novel.input);
 assert.equal(sheet.hidden,true);
 assert.equal(delivery.hidden,false);
 f.novel.input.value=draft;f.novel.input.dispatchEvent(new Event('input'));
 f.emit('[data-choices-back]');
 assert.equal(f.doc.focused,f.get('[data-direct-reply]'));
 assert.equal(sheet.hidden,false);
 edit.dispatchEvent(new Event('click'));
 assert.equal(f.novel.text,reply);
 assert.equal(f.doc.focused,f.novel.input);
 assert.equal(sheet.hidden,true);
 assert.equal(f.get('[data-choices-back]').hidden,false);
 f.novel.input.value='고친 선택지';f.novel.input.dispatchEvent(new Event('input'));
 f.novel.sync(context);
 assert.equal(f.novel.text,'고친 선택지');
 f.emit('[data-choices-back]');
 assert.equal(f.novel.text,draft);
 assert.equal(f.doc.focused,edit);
 assert.equal(options.firstElementChild,first);
 assert.deepEqual(requests,[]);
 f.novel.setChoiceControlsDisabled(true);
 assert.equal(send.disabled,true);assert.equal(edit.disabled,true);
 send.dispatchEvent(new Event('click'));
 assert.deepEqual(requests,[]);
 f.novel.setChoiceControlsDisabled(false);
 send.dispatchEvent(new Event('click'));
 assert.deepEqual(requests,[{text:reply,index:0,turnId:'response'}]);
 assert.equal(f.novel.text,draft);
 assert.equal(sheet.hidden,false);
});

test('leaving pencil editing for reading restores the original direct draft',t=>{
 const requests=[],f=harness(t,undefined,request=>requests.push(request));
 const story=[{id:'last',messageId:'turn',kind:'speech',speaker:'하루',text:'마지막 대사'}];
 const choice={text:'반가워.',parts:[{kind:'speech',text:'반가워.'}]};
 const draft='  전에 쓴 대사\n두 번째 줄  ';
 f.novel.sync({story,draft:'',draftKnown:false,editable:false,directEntry:true,choices:[choice],maxLength:5000});
 f.emit('[data-next]');
 f.emit('[data-direct-reply]');
 f.novel.input.value=draft;f.novel.input.dispatchEvent(new Event('input'));
 f.emit('[data-choices-back]');
 f.get('[data-reply-options]').firstElementChild.children[1].dispatchEvent(new Event('click'));
 f.novel.input.value='고친 선택지';f.novel.input.dispatchEvent(new Event('input'));
 f.emit('#compose-close');
 assert.equal(f.session.mode,'reading');
 f.emit('[data-next]');
 f.emit('[data-direct-reply]');
 assert.equal(f.novel.text,draft);
 assert.equal(f.novel.base,'');
 assert.equal(f.novel.dirty,true);
 assert.deepEqual(requests,[]);
});

test('closing pencil editing preserves an intentionally cleared draft with a native conflict',t=>{
 const f=harness(t),conflict=f.get('[data-conflict]');
 const story=[{id:'last',messageId:'turn',kind:'speech',speaker:'하루',text:'마지막 대사'}];
 const choice={text:'반가워.',parts:[{kind:'speech',text:'반가워.'}]};
 const context={story,draft:'',editable:true,maxLength:5000};
 f.novel.sync(context);
 f.novel.input.value='응답 대기 중 새로 쓴 초안';f.emit('textarea','input');
 f.novel.sync({...context,draft:'준비한 초안'},false,{preserveDraft:true});
 f.novel.input.value='';f.emit('textarea','input');
 const choices={...context,draftKnown:false,editable:false,directEntry:true,choices:[choice]};
 f.novel.sync(choices);
 f.emit('[data-next]');
 f.get('[data-reply-options]').firstElementChild.children[1].dispatchEvent(new Event('click'));
 f.emit('#compose-close');
 f.novel.sync(choices);
 f.emit('[data-next]');
 f.emit('[data-direct-reply]');
 assert.equal(f.novel.text,'');
 assert.equal(f.novel.dirty,true);
 assert.equal(conflict.hidden,false);
});

test('old suggestions are removed when the room or current turn changes',t=>{
 const requests=[],f=harness(t,undefined,request=>requests.push(request)),old={id:'old',messageId:'old',kind:'speech',speaker:'하루',text:'마지막 대사'};
 const suggestions=text=>[{text,parts:[{kind:'speech',text}]}];
 const context={story:[old],draft:'',maxLength:5000,editable:false,directEntry:true,choices:suggestions('이전 답장')};
 const options=f.get('[data-reply-options]');
 f.novel.sync(context);f.emit('[data-next]');
 const [obsolete,obsoleteEdit]=options.firstElementChild.children;
 const last={...old,id:'new',messageId:'new',text:'새 대사'};
 f.novel.sync({...context,story:[old,last],choices:suggestions('새 답장')});
 assert.equal(f.session.mode,'reading');
 assert.equal(f.get('[data-reply-choices]').hidden,true);
 f.novel.sync({...context,story:[last],choices:suggestions('다른 방 답장')},true);
 f.emit('[data-next]');
 obsolete.dispatchEvent(new Event('click'));
 obsoleteEdit.dispatchEvent(new Event('click'));
 assert.deepEqual(requests,[]);
 assert.equal(f.novel.text,'');
 assert.equal(options.firstElementChild.firstElementChild.textContent,'다른 방 답장');
 f.novel.sync({...context,story:[last],editable:true,directEntry:false,choices:[]});
 assert.equal(f.get('[data-reply-choices]').hidden,true);
 assert.equal(f.doc.focused,f.novel.input);
});
test('entering the reply while native suggestions are loading still offers them on arrival',t=>{
 const f=harness(t),choice={text:'반가워.',parts:[{kind:'speech',text:'반가워.'}]};
 const story=[{id:'last',messageId:'response',kind:'speech',speaker:'하루',text:'마지막 대사'}];
 const context={story,draft:'',editable:false,directEntry:true,maxLength:5000,choices:[]};
 const sheet=f.get('[data-reply-choices]'),status=f.get('[data-choices-status]');
 f.novel.sync(context);f.emit('[data-next]');
 assert.equal(sheet.hidden,false);assert.equal(status.hidden,false);
 assert.equal(f.doc.focused,f.get('[data-direct-reply]'));
 f.novel.sync({...context,choices:[choice]});
 assert.equal(sheet.hidden,false);assert.equal(status.hidden,true);
 assert.equal(f.get('[data-reply-options]').firstElementChild.firstElementChild.textContent,choice.text);
 assert.equal(f.doc.focused,f.get('[data-direct-reply]'));
 f.emit('[data-direct-reply]');f.novel.sync(context);
 const current={text:'새로 준비된 선택지',parts:[{kind:'speech',text:'새로 준비된 선택지'}]};
 f.novel.sync({...context,choices:[current]});
 assert.equal(sheet.hidden,true);assert.equal(f.doc.focused,f.novel.input);
 f.emit('[data-choices-back]');
 assert.equal(sheet.hidden,false);
 assert.equal(f.get('[data-reply-options]').firstElementChild.firstElementChild.textContent,current.text);
});
test('eye contact routes each visible step to the portrait and iris renderer before preparing a reply',async t=>{
 const actions=[],f=harness(t,async value=>{actions.push(value);return true;});
 f.emit('[data-eye-open]');
 assert.equal(f.doc.body.dataset.eyePose,'center');
 assert.equal(f.get('[data-eye-return]').disabled,true);
 assert.equal(f.get('[data-eye-confirm]').disabled,true);
 f.get('[data-eye-away]').focus();
 f.emit('[data-eye-away]');
 assert.equal(f.doc.body.dataset.eyePose,'away');
 assert.equal(f.portrait.look,1);
 assert.equal(f.get('[data-eye-away]').disabled,true);
 assert.equal(f.get('[data-eye-return]').disabled,false);
 assert.equal(f.doc.focused,f.get('[data-eye-return]'));
 assert.equal(f.get('step2').attrs['aria-current'],'step');
 f.emit('[data-eye-return]');
 assert.equal(f.doc.body.dataset.eyePose,'returned');
 assert.equal(f.portrait.look,0);
 assert.equal(f.doc.focused,f.get('[data-eye-confirm]'));
 assert.equal(f.get('step3').attrs['aria-current'],'step');
 assert.deepEqual(f.gaze.slice(-3),[0,1,0]);
 assert.deepEqual(actions,[]);
 f.emit('[data-eye-confirm]');
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(f.gaze.at(-1),null);
 assert.equal(f.doc.body.dataset.eyeActive,'false');
 assert.equal(f.session.mode,'compose');
 assert.equal(f.doc.focused,f.novel.input);
 assert.deepEqual(actions,[{mode:'eye-contact',action:'*잠시 시선을 피했다가 다시 눈을 맞춘다.*'}]);
});
test('preparing eye contact rejects UI switches and touch input before cancelling or changing focus',async t=>{
 let resolve;const f=harness(t,()=>new Promise(done=>{resolve=done;}));
 f.emit('[data-eye-open]');f.eyeContact.move(1);
 const pending=f.eyeContact.confirm(),before=f.cancelled(),focused=f.doc.focused,mode=f.session.mode;
 for(const selector of ['#scene-touch','#scene-settings','#compose-open','[data-eye-open]'])f.emit(selector);
 const input=f.emit('#touch-mount','pointerdown');assert.equal(input.defaultPrevented,true);
 assert.equal(f.eyeContact.state.phase,'preparing');assert.equal(f.session.mode,mode);assert.equal(f.doc.focused,focused);assert.deepEqual(f.cancelled(),before);
 resolve(true);assert.equal(await pending,true);assert.equal(f.eyeContact.state.phase,'idle');assert.equal(f.session.mode,'reading');
});
test('preview cancellation on blur, hidden document and touch never prepares an action or closes a draft',t=>{
 const actions=[],f=harness(t,value=>{actions.push(value);return true;});
 for(const reason of ['blur','hidden','touch']){
  f.emit('[data-eye-open]');f.eyeContact.move(1);
  if(reason==='blur')window.dispatchEvent(new Event('blur'));
  if(reason==='hidden'){f.doc.hidden=true;f.doc.dispatchEvent(new Event('visibilitychange'));f.doc.hidden=false;}
  if(reason==='touch')f.emit('#touch-mount','pointerdown');
  assert.equal(f.eyeContact.state.phase,'idle');assert.equal(f.portrait.look,0);assert.equal(f.session.mode,'reading');
 }
 f.emit('#compose-open');f.novel.input.value='보존할 대사';window.dispatchEvent(new Event('blur'));
 assert.equal(f.doc.body.dataset.composing,'true');assert.equal(f.novel.input.value,'보존할 대사');assert.deepEqual(actions,[]);
});
test('pointer cancellation closes eye contact and releases the pointer',t=>{
 const f=harness(t),surface='[data-eye-surface]';
 f.emit('[data-eye-open]');f.emit(surface,'pointerdown',{button:0,pointerId:7,clientX:0});
 f.eyeContact.move(1);f.emit(surface,'pointercancel',{pointerId:7});
 assert.equal(f.eyeContact.state.offset,0);assert.equal(f.get(surface).capture,null);
 assert.equal(f.eyeContact.state.phase,'idle');
});
test('forced context reset invalidates pending preparation while appearance reset keeps its settings sheet',async t=>{
 let resolve;const f=harness(t,()=>new Promise(done=>{resolve=done;}));
 f.emit('[data-eye-open]');f.eyeContact.move(1);const pending=f.eyeContact.confirm();
 f.session.reset();resolve(true);assert.equal(await pending,false);assert.equal(f.session.mode,'reading');assert.equal(f.eyeContact.state.available,false);
 f.read({roomKey:'another'});f.emit('[data-eye-open]');assert.equal(f.eyeContact.state.phase,'preview');
 f.emit('#scene-settings');f.session.reset({keepSheets:true});assert.equal(f.doc.body.dataset.settingsOpen,'true');
 f.session.reset();assert.equal(f.doc.body.dataset.settingsOpen,'false');assert.equal(f.portrait.look,0);
});
test('failed preparation remains recoverable, cancellation is explicit and unavailable launch has no side effects',async t=>{
 const f=harness(t,async()=>false);f.emit('[data-eye-open]');f.eyeContact.move(1);
 assert.equal(await f.eyeContact.confirm(),false);assert.equal(f.session.mode,'eye-contact');assert.equal(f.eyeContact.state.failed,true);
 f.emit('[data-eye-cancel]');assert.equal(f.session.mode,'reading');
 f.read({active:false});f.emit('#scene-settings');const before=f.cancelled();f.emit('[data-eye-open]');
 assert.equal(f.doc.body.dataset.settingsOpen,'true');assert.deepEqual(f.cancelled(),before);
});

test('scrolling the native conversation adds earlier illustrations without moving the reading position',t=>{
 const f=harness(t);
 const shared={id:'shared:0',messageId:'shared',kind:'narration',text:'겹치는 지문'};
 const current={id:'current:0',messageId:'current',kind:'speech',text:'읽고 있던 대사'};
 const illustration={id:'picture:image:0',messageId:'picture',kind:'illustration',text:'',imageUrl:'picture.webp'};
 const history={id:'history:0',messageId:'history',kind:'narration',text:'이전 지문'};
 const context={story:[shared,current],draft:'',editable:true,storyAtLatest:true};

 f.novel.sync(context,true,{mode:'reading'});
 assert.equal(f.novel.timeline.current.id,current.id);

 f.novel.sync({...context,story:[history,illustration,shared],storyAtLatest:false},false,{mode:'reading'});
 assert.equal(f.novel.timeline.current.id,current.id);
 assert.deepEqual(f.novel.timeline.beats.map(beat=>beat.id),[history.id,illustration.id,shared.id,current.id]);

 f.novel.sync({...context,story:[{...history,id:'unmounted',messageId:'unmounted'}],storyAtLatest:false},false,{mode:'reading'});
 assert.equal(f.novel.timeline.current.id,current.id);
 f.emit('[data-prev]');
 f.emit('[data-prev]');
 assert.equal(f.novel.timeline.current.imageUrl,'picture.webp');
});

for(const [replacedReply,replyId,readingEarlier] of [
 ['saved','old-reply',false],['provisional','local-reply-old',true]
]){
 test(`replacing a ${replacedReply} reply removes its old pages from the latest reading window`,t=>{
  const f=harness(t);
  const earlier={id:'earlier',messageId:'earlier',kind:'illustration',text:'',imageUrl:'earlier.webp'};
  const shared={id:'shared',messageId:'shared',kind:'narration',text:'겹치는 지문'};
  const oldPicture={id:replyId+':image',messageId:replyId,kind:'illustration',text:'',imageUrl:'old.webp'};
  const oldLine={id:replyId+':0',messageId:replyId,kind:'speech',text:'교체될 대사'};
  const replacement={id:'replacement',messageId:'new-reply',kind:'speech',text:'새 답변'};
  const context={draft:'',editable:true,storyAtLatest:true};

  f.novel.sync({...context,story:[shared,oldPicture,oldLine]},true,{mode:'reading'});
  if(readingEarlier){
   f.novel.sync({...context,storyAtLatest:false,story:[earlier,shared]},false,{mode:'reading'});
   f.emit('[data-prev]');
   f.emit('[data-prev]');
   assert.equal(f.novel.timeline.current.id,earlier.id);
  }else{
   assert.equal(f.novel.timeline.current.id,oldPicture.id);
  }

  f.novel.sync({...context,story:[shared,replacement]},false,{mode:'reading'});
  const expected=readingEarlier?[earlier.id,shared.id,replacement.id]:[shared.id,replacement.id];
  assert.deepEqual(f.novel.timeline.beats.map(beat=>beat.id),expected);
  assert.equal(f.novel.timeline.current.id,readingEarlier?earlier.id:replacement.id);
 });
}

test('mounting an older user message does not make the scene follow a new reply',t=>{
 const f=harness(t);
 const current={id:'current:0',messageId:'current',kind:'narration',text:'읽고 있던 대사'};
 const historyUser={id:'older-user:0',messageId:'older-user',kind:'user',text:'이미 읽은 내 대사'};
 const historicalReply={id:'older-reply:0',messageId:'older-reply',kind:'narration',text:'예전 답변'};
 const context={story:[current],draft:'',editable:true,storyAtLatest:true};

 f.novel.sync(context,true,{mode:'reading'});
 const followed=f.novel.sync({...context,story:[current,historyUser,historicalReply],storyAtLatest:false},false,{mode:'reading'});

 assert.equal(followed,false);
 assert.equal(f.novel.timeline.current.id,current.id);
 assert.equal(f.novel.waitingOnScene,false);
});

test('the next page after the last reply opens the player turn and going back preserves the draft',t=>{
 const f=harness(t);
 const context={story:[{id:'first',messageId:'reply',kind:'speech',speaker:'하루',text:'첫 번째 대사'},
  {id:'last',messageId:'reply',kind:'narration',text:'마지막 지문'}],player:{name:'내 페르소나'},draft:'기존 초안',editable:true,maxLength:5000};
 f.novel.sync(context);
 f.emit('[data-next]');
 assert.equal(f.novel.timeline.current.id,'last');
 assert.equal(f.session.mode,'reading');
 assert.equal(f.get('#compose-open').getAttribute('aria-hidden'),'true');
 assert.equal(f.get('#compose-open').disabled,true);
 assert.equal(f.get('[data-next]').disabled,false);

 f.novel.reveal.visible=0;
 f.emit('[data-next]');
 assert.equal(f.session.mode,'reading');
 f.emit('[data-next]');
 assert.equal(f.session.mode,'compose');
 assert.equal(f.get('[data-reply-speaker]').textContent,'내 페르소나');
 assert.equal(f.doc.focused,f.novel.input);
 assert.equal(f.novel.text,'기존 초안');

 f.novel.input.value='직접 추가한 대사';f.emit('textarea','input');
 f.emit('#compose-close');f.novel.sync(context);
 assert.equal(f.session.mode,'reading');
 assert.equal(f.novel.timeline.current.id,'last');
 assert.equal(f.doc.focused,f.novel.line);
 f.emit('[data-line]','keydown',{key:'Enter'});
 assert.equal(f.session.mode,'compose');
 assert.equal(f.novel.text,'직접 추가한 대사');
});

test('the final next control stays closed while waiting or when Zeta only has a user turn',t=>{
 const f=harness(t);
 const context={story:[{id:'last',messageId:'reply',kind:'speech',speaker:'하루',text:'마지막'}],
  draft:'',editable:true,maxLength:5000};
 f.novel.sync(context);
 f.novel.waitForReply();f.novel.sync(context);
 assert.equal(f.get('[data-next]').disabled,true);
 f.novel.resetReply();
 f.novel.sync({...context,story:[{...context.story[0],kind:'user'}]});
 assert.equal(f.get('[data-next]').disabled,true);
});

test('a confirmed reply holds the player line until the first new response, with no rewind',t=>{
 const f=harness(t);
 const previous={id:'old',messageId:'old-reply',kind:'speech',speaker:'하루',text:'이전 장면'};
 const player={name:'내 페르소나',url:'https://image.zeta-ai.io/profile-image/player'};
 const submitted='  방금 보낸 대사\n두 번째 줄';
 const outgoing={id:'echo',messageId:'user-message',kind:'user',speaker:player.name,text:submitted};
 const context={story:[previous],player,draft:submitted,editable:true,maxLength:5000};
 f.novel.sync(context);f.emit('[data-next]');
 f.novel.waitForReply();
 assert.equal(f.session.mode,'compose');
 assert.equal(f.novel.text,submitted);
 assert.equal(f.get('[data-reply-status]').textContent,'');

 f.novel.sent(submitted,'confirmed',player);
 f.novel.sync({...context,draft:''});
 assert.equal(f.session.mode,'reading');
 assert.equal(f.get('[data-speaker]').textContent,player.name);
 assert.equal(f.get('[data-line]').textContent,submitted);
 assert.equal(f.get('[data-reply-status]').textContent,'제타에서 다음 답변을 기다리는 중…');
 assert.equal(f.get('#novel').dataset.awaiting,'true');
 f.emit('[data-next]');f.emit('[data-prev]');
 assert.equal(f.get('[data-line]').textContent,submitted);

 const relabeled={...previous,id:'persisted',messageId:'persisted-old-reply'};
 f.novel.sync({...context,draft:'',story:[relabeled,outgoing]});
 assert.equal(f.get('[data-line]').textContent,submitted);
 const response={id:'new',messageId:'new-reply',kind:'speech',speaker:'하루',text:'새 답변'};
 f.novel.sync({...context,draft:'',story:[relabeled,outgoing,response]});
 assert.equal(f.get('[data-line]').textContent,'새 답변');
 assert.equal(f.get('[data-speaker]').textContent,'하루');
 assert.equal(f.get('[data-reply-status]').textContent,'');
 assert.equal(f.get('#novel').dataset.replyArrived,'true');
});

test('a choice sent in Zeta closes the panel editor, clears its echo and waits for the first response',t=>{
 const requests=[],f=harness(t,undefined,request=>requests.push(request));
 const player={name:'또또',url:'https://image.zeta-ai.io/user-plot-chat-profile-image/player'};
 const previous={id:'old',messageId:'old-reply',kind:'speech',speaker:'레이븐',text:'무슨 일이야?'};
 const choice={text:'*손을 흔든다.* 안녕.',parts:[{kind:'narration',text:'손을 흔든다.'},{kind:'speech',text:' 안녕.'}]};
 const context={story:[previous],player,choices:[choice],draft:'',draftKnown:false,editable:false,directEntry:true,maxLength:5000};
 const poll=change=>f.novel.sync({...context,...change},false,{mode:f.session.mode});
 assert.equal(poll(),false);
 f.emit('[data-next]');
 f.get('[data-reply-options]').firstElementChild.children[1].dispatchEvent(new Event('click'));
 assert.equal(f.novel.text,choice.text);

 const speech={id:'echo:1',messageId:'sent',kind:'user',speaker:player.name,text:'안녕.'};
 const action={...speech,id:'echo:0',isAction:true,text:'손을 흔든다.',replyParts:choice.parts};
 assert.equal(poll({story:[previous,action,speech],choices:[],directEntry:false}),true);
 const line=f.get('[data-line]');
 assert.equal(f.session.mode,'reading');
 assert.equal(f.get('[data-reply-choices]').hidden,true);
 assert.equal(f.novel.replyPlayer.url,player.url);
 assert.equal(f.novel.text,'');
 assert.equal(f.get('#novel').dataset.awaiting,'true');
 assert.equal(f.get('[data-reply-status]').textContent,'제타에서 다음 답변을 기다리는 중…');
 assert.deepEqual(line.children.map(part=>typeof part==='string'?part:[part.tagName,part.textContent]),[
  ['em','손을 흔든다.'],' 안녕.'
 ]);
 const sent=f.novel.sentReply;
 assert.equal(poll({story:[previous,action,speech],choices:[],directEntry:false}),false);
 assert.equal(f.novel.sentReply,sent);
 assert.deepEqual(requests,[]);

 const response={...previous,id:'response',messageId:'response',text:'레이븐이 고개를 들었다.',kind:'narration',speaker:''};
 poll({story:[action,speech,response]});
 assert.equal(line.textContent,response.text);
 assert.equal(f.get('#novel').dataset.replyArrived,'true');
 assert.equal(f.get('[data-reply-status]').textContent,'');
 f.emit('[data-next]');f.emit('[data-direct-reply]');
 assert.equal(f.novel.text,'');
});

test('native send follows a response in the same poll and retains an unrelated direct draft underneath the pencil',t=>{
 const f=harness(t);
 const old={id:'past',messageId:'past',kind:'speech',speaker:'레이븐',text:'오래된 대사'};
 const suggested={text:'다른 선택지',parts:[{kind:'speech',text:'다른 선택지'}]};
 const context={story:[old],choices:[suggested],draft:'',draftKnown:false,directEntry:true,maxLength:5000};
 const poll=change=>f.novel.sync({...context,...change},false,{mode:f.session.mode});
 poll();
 f.emit('[data-next]');f.emit('[data-direct-reply]');
 const unrelated='  다음에 하고 싶은 말\n두 번째 줄  ';
 f.novel.input.value=unrelated;f.emit('textarea','input');f.emit('[data-choices-back]');
 f.get('[data-reply-options]').firstElementChild.children[1].dispatchEvent(new Event('click'));
 assert.equal(f.novel.text,suggested.text);
 assert.equal(poll({story:[],choices:[],directEntry:false}),false);
 assert.equal(f.session.mode,'compose');
 assert.equal(f.get('[data-choices-back]').hidden,true);
 assert.equal(f.novel.text,suggested.text);
 const echo={id:'send',messageId:'send',kind:'user',speaker:'또또',text:'왼쪽에서 보낸 문장'};
 const first={...old,id:'answer:1',messageId:'answer',text:'첫 번째 새 대사'};
 const last={...first,id:'answer:2',text:'두 번째 새 대사'};
 assert.equal(poll({story:[echo,first,last],messageOrder:['past','send','answer']}),true);
 assert.equal(f.novel.timeline.current.id,first.id);
 assert.equal(f.get('#novel').dataset.replyArrived,'true');
 assert.equal(f.novel.text,unrelated);
 f.emit('[data-next]');f.emit('[data-next]');f.emit('[data-direct-reply]');
 assert.equal(f.novel.text,unrelated);
});

test('native send preserves an independently edited draft when only its words match the sent action',t=>{
 const f=harness(t);
 const old={id:'past',messageId:'past',kind:'speech',text:'이전 장면'};
 const echo={id:'send',messageId:'send',kind:'user',text:'손을 흔든다.',isAction:true,replyParts:[
  {kind:'narration',text:'손을 흔든다.'}
 ]};
 const context={story:[old],draft:'',editable:true,maxLength:5000};
 f.novel.sync(context,false,{mode:'reading'});
 f.emit('[data-next]');
 f.novel.input.value=echo.text;f.emit('textarea','input');
 f.novel.sync({...context,story:[old,echo]},false,{mode:f.session.mode});
 assert.equal(f.novel.text,echo.text);
 assert.equal(f.get('#novel').dataset.awaiting,'true');
});

test('observing a native send with the composer hidden keeps a cleared scene draft pending',t=>{
 const f=harness(t);
 const old={id:'past',messageId:'past',kind:'speech',text:'이전 장면'};
 const sent={id:'send',messageId:'send',kind:'user',text:'제타에서 보낸 대사'};
 const context={story:[old],draft:'',editable:true,maxLength:5000};
 f.novel.sync(context,false,{mode:'reading'});
 f.emit('[data-next]');
 f.novel.keepDraftUntilSync(false);
 f.novel.input.value='잠시 입력한 문장';f.emit('textarea','input');
 f.novel.input.value='';f.emit('textarea','input');

 const story=[old,sent];
 assert.equal(f.novel.sync({...context,story,draftKnown:false,editable:false},false,{mode:f.session.mode}),true);
 assert.equal(f.get('#novel').dataset.awaiting,'true');
 f.novel.sync({...context,story,draft:'나중에 확인된 준비 문장'},false,{mode:f.session.mode});

 assert.equal(f.novel.text,'');
 assert.equal(f.get('[data-conflict]').hidden,false);
});

test('native send keeps the edited choice when its stored direct draft was sent',t=>{
 const f=harness(t);
 const old={id:'past',messageId:'past',kind:'speech',text:'이전 장면'};
 const choice={text:'선택지 원문',parts:[{kind:'speech',text:'선택지 원문'}]};
 const context={story:[old],draft:'',draftKnown:false,directEntry:true,choices:[choice],maxLength:5000};
 const poll=change=>f.novel.sync({...context,...change},false,{mode:f.session.mode});
 poll();
 f.emit('[data-next]');f.emit('[data-direct-reply]');
 const submitted='제타에서도 입력한 초안';
 f.novel.input.value=submitted;f.emit('textarea','input');
 f.emit('[data-choices-back]');
 f.get('[data-reply-options]').firstElementChild.children[1].dispatchEvent(new Event('click'));
 const edited='선택지를 고쳐 쓴 별도 초안';
 f.novel.input.value=edited;f.emit('textarea','input');
 const echo={id:'sent',messageId:'sent',kind:'user',text:submitted,replyParts:[{kind:'speech',text:submitted}]};
 poll({story:[old,echo],directEntry:false});
 assert.equal(f.session.mode,'reading');
 assert.equal(f.novel.text,edited);
 assert.equal(f.novel.dirty,true);
});

test('native send preserves a panel draft whose spaces and line breaks differ from the sent line',t=>{
 const f=harness(t);
 const old={id:'past',messageId:'past',kind:'speech',text:'이전 장면'};
 const echo={id:'sent',messageId:'sent',kind:'user',text:'첫째 둘째',replyParts:[
  {kind:'speech',text:'첫째 둘째'}
 ]};
 const context={story:[old],draft:'',editable:true,maxLength:5000};
 f.novel.sync(context,false,{mode:'reading'});
 f.emit('[data-next]');
 const draft='첫째  \n둘째';
 f.novel.input.value=draft;f.emit('textarea','input');
 f.novel.sync({...context,story:[old,echo]},false,{mode:f.session.mode});
 assert.equal(f.novel.text,draft);
 assert.equal(f.get('#novel').dataset.awaiting,'true');
});

test('native waiting ignores an older virtualized window until the outgoing row reconnects',t=>{
 const f=harness(t);
 const old={id:'past',messageId:'past',kind:'speech',text:'이전 장면'};
 const echo={id:'sent',messageId:'sent',kind:'user',text:'새로 보낸 말'};
 const history={...old,id:'history',messageId:'history',text:'훨씬 오래된 대사'};
 const reply={...old,id:'reply',messageId:'reply',text:'새 답변'};
 const context={draft:'',editable:true,maxLength:5000};
 const poll=(story,messageOrder)=>f.novel.sync({...context,story,messageOrder},false,{mode:f.session.mode});
 poll([old],['past']);
 poll([old,echo],['past','sent']);
 assert.equal(f.get('#novel').dataset.awaiting,'true');

 poll([history],['history']);
 assert.equal(f.get('#novel').dataset.awaiting,'true');
 assert.equal(f.get('#novel').dataset.replyArrived,'false');
 assert.equal(f.novel.line.textContent,echo.text);

 // The sent row can still be in the DOM order after dropping out of the parsed story.
 poll([reply],['sent','reply']);
 assert.equal(f.novel.line.textContent,reply.text);
 assert.equal(f.get('#novel').dataset.replyArrived,'true');
});

test('an older reading position, initial chat history and a different room do not jump into a waiting page',t=>{
 const f=harness(t);
 const first={id:'first',messageId:'first',kind:'speech',text:'지난 장면'};
 const last={...first,id:'last',messageId:'last',text:'마지막 대사'};
 const outgoing={id:'sent',messageId:'sent',kind:'user',text:'새로 보낸 내 대사'};
 const context={story:[first,last],draft:'',editable:true,maxLength:5000};
 f.novel.sync(context,false,{mode:'reading'});
 f.emit('[data-prev]');
 assert.equal(f.novel.timeline.current.id,first.id);
 f.novel.sync({...context,story:[first,last,outgoing]},false,{mode:'reading'});
 assert.equal(f.novel.timeline.current.id,first.id);
 assert.equal(f.get('#novel').dataset.awaiting,'false');

 const other={...outgoing,id:'another-room-user',messageId:'another-room-user'};
 assert.equal(f.novel.sync({...context,story:[last,other],draft:other.text},true,{mode:'reading'}),false);
 assert.equal(f.novel.text,other.text);
 assert.equal(f.novel.sentReply,null);
});

test('a sent action uses the action style before and after its Zeta echo while waiting',t=>{
 const f=harness(t),action='손을 흔든다.',submitted='*'+action+'*';
 const previous={id:'old',messageId:'old-reply',kind:'speech',speaker:'하루',text:'이전 장면'};
 const player={name:'또또'};
 const context={story:[previous],player,draft:'',editable:true,maxLength:5000};
 f.novel.sync(context);
 f.novel.waitForReply();
 f.novel.sent(submitted,'sent',player);
 const assertAction=()=>{
  assert.equal(f.novel.sentReply.text,submitted);
  assert.equal(f.get('#novel').dataset.awaiting,'true');
  assert.equal(f.get('[data-line]').dataset.action,'true');
  assert.equal(f.get('[data-line]').textContent,action);
  assert.equal(f.get('[data-line]').attrs['aria-label'],action);
  assert.equal(f.get('[data-speaker]').textContent,player.name);
 };
 f.novel.sync(context);
 assertAction();
 const echo={id:'echo',messageId:'user-message',kind:'user',speaker:player.name,text:action,isAction:true};
 f.novel.sync({...context,story:[previous,echo]});
 assertAction();
});

test('a mixed sent reply emphasizes only actions and resumes regular speech on the new answer',t=>{
 const f=harness(t),submitted='*손을 흔든다.*\n  안녕. *웃는다.*';
 const previous={id:'old',messageId:'old-reply',kind:'speech',speaker:'하루',text:'이전 장면'};
 const player={name:'또또'};
 const context={story:[previous],player,draft:'',editable:true,maxLength:5000};
 f.novel.sync(context);
 f.novel.waitForReply();
 f.novel.sent(submitted,'sent',player);
 f.novel.sync(context);
 const line=f.get('[data-line]');
 assert.equal(f.novel.sentReply.text,submitted);
 assert.equal(line.dataset.action,'false');
 assert.equal(line.textContent,'손을 흔든다.\n  안녕. 웃는다.');
 assert.deepEqual(line.children.map(child=>typeof child==='string'?child:[child.tagName,child.textContent]),[
  ['em','손을 흔든다.'],'\n  안녕. ',['em','웃는다.']
 ]);
 const answer={...previous,id:'new',messageId:'new-reply',text:'반가워.'};
 f.novel.sync({...context,story:[previous,answer]});
 assert.equal(f.get('#novel').dataset.awaiting,'false');
 assert.deepEqual(line.children,['반가워.']);
 assert.equal(f.get('[data-speaker]').textContent,'하루');
});

test('leave the waiting screen when Zeta has no answer and keep reading after a late answer',t=>{
 const f=harness(t),back=f.get('[data-reply-back]');
 const first={id:'first',messageId:'reply',kind:'speech',speaker:'하루',text:'첫 번째 대사'};
 const last={...first,id:'last',text:'마지막 대사'};
 const outgoing={id:'echo',messageId:'sent',kind:'user',speaker:'또또',text:'보낸 대사'};
 const context={story:[first,last],player:{name:'또또'},draft:outgoing.text,editable:true,maxLength:5000};
 f.novel.sync(context);
 assert.equal(back.hidden,true);
 f.emit('[data-next]');
 f.emit('[data-next]');
 f.novel.waitForReply();
 f.novel.sent(outgoing.text,'sent',context.player);
 const unanswered={...context,story:[first,last,outgoing],draft:'제타에 남긴 새 초안'};
 f.novel.sync({...unanswered,editable:false});
 f.novel.sync(unanswered);
 assert.equal(back.hidden,false);
 assert.equal(f.get('[data-next]').disabled,true);

 f.emit('[data-reply-back]');
 assert.equal(back.hidden,true);
 assert.equal(f.get('#novel').dataset.awaiting,'false');
 assert.equal(f.get('[data-reply-status]').textContent,'');
 assert.equal(f.get('[data-line]').textContent,last.text);
 assert.equal(f.doc.focused,f.novel.line);
 assert.equal(f.novel.text,unanswered.draft);
 f.emit('[data-prev]');
 assert.equal(f.get('[data-line]').textContent,first.text);

 const response={...first,id:'new',messageId:'new-reply',text:'늦게 도착한 답변'};
 f.novel.sync({...unanswered,story:[first,last,outgoing,response]});
 assert.equal(f.get('[data-line]').textContent,first.text);
 for(let i=0;i<3;i++)f.emit('[data-next]');
 assert.equal(f.get('[data-line]').textContent,response.text);
});

test('panel keeps the player portrait through stage and send with incomplete profile data',async t=>{
 const f=harness(t);
 const player={name:'또또',url:'https://image.zeta-ai.io/profile-image/player'};
 const story=[{id:'last',messageId:'reply',kind:'speech',speaker:'하루',text:'마지막 대사'}];
 const context={story,player,draft:'보낼 대사',editable:true,maxLength:5000};
 f.novel.sync(context);
 f.emit('[data-next]');
 let onSend,shown,stagedPortrait;
 const env=vm.createContext({
  binding:{context},connectionPaused:false,uncertain:null,uncertainChoiceTurn:null,submitting:false,syncing:null,preparing:false,epoch:0,pendingId:null,
  novel:f.novel,sceneModes:f.session,crypto:{randomUUID:()=> 'send-id'},gestures:{draft:{}},
  isFixture:false,say(){},update(){},identity:()=> 'room',
  $:()=>({addEventListener(type,handler){assert.equal(type,'click');onSend=handler;}}),
  readingPortrait:{select({character}){shown=character;}},
  link:{async bound(_binding,{type}){
   if(type==='stage')return {...context,player:{name:player.name,url:''}};
   stagedPortrait=portrait();
   return {...context,player:{name:player.name,url:''},draft:''};
  }}
 });
 const panel=readFileSync(new URL('./panel.mjs',import.meta.url),'utf8');
 for(const [start,end]of [['function updateReadingPortrait(','function say('],
  ['async function submitReply(',"$('#connect').addEventListener"]]){
  const from=panel.indexOf(start),to=panel.indexOf(end,from);
  vm.runInContext(panel.slice(from,to),env);
 }
 function portrait(){
  env.updateReadingPortrait(f.novel.timeline.current);
  return shown?.url;
 }
 assert.equal(portrait(),player.url);
 await onSend();
 assert.equal(f.get('#novel').dataset.awaiting,'true');
 assert.equal(stagedPortrait,player.url);
 assert.equal(portrait(),player.url);
});

test('opening the reply editor retries a failed player portrait from the choice sheet',async t=>{
 const f=harness(t),frames=[];
 const player={name:'나',url:'https://image.zeta-ai.io/user-plot-chat-profile-image/player.png?w=768'};
 const story=[{id:'last',messageId:'reply',kind:'speech',speaker:'하루',text:'마지막 대사'}];
 const choices=[{text:'반가워.',parts:[{kind:'speech',text:'반가워.'}]}];
 const context={story,player,choices,draft:'',editable:false,directEntry:true,maxLength:5000};
 let attempts=0;
 const readingPortrait=new ReadingPortrait({
  load:async()=>{if(++attempts===1)throw new Error('temporary image error');return 'decoded portrait';},
  show:(...frame)=>frames.push(frame)
 });
 const env=vm.createContext({novel:f.novel,sceneModes:f.session,binding:{context},readingPortrait,identity:()=> 'room'});
 const panel=readFileSync(new URL('./panel.mjs',import.meta.url),'utf8');
 vm.runInContext(panel.slice(panel.indexOf('function updateReadingPortrait('),panel.indexOf('function say(')),env);
 f.novel.onMode=mode=>{
  const entered=f.session.enter(mode);
  if(entered&&mode==='compose')env.updateReadingPortrait(f.novel.timeline.current);
  return entered;
 };
 f.novel.onRead=({beat})=>{if(f.session.mode==='compose')env.updateReadingPortrait(beat);};
 f.novel.sync(context);
 f.emit('[data-next]');
 await new Promise(setImmediate);
 f.novel.sync(context);
 assert.equal(attempts,1);
 assert.deepEqual(frames.at(-1),['background',player]);

 f.emit('[data-direct-reply]');
 await new Promise(setImmediate);
 assert.equal(f.doc.focused,f.novel.input);
 assert.equal(attempts,2);
 assert.deepEqual(frames.at(-1),['background',player,'decoded portrait']);
 f.novel.sync(context);
 assert.equal(attempts,2);
});

test('a missing sent portrait can resolve later without borrowing a different player or room portrait',t=>{
 const f=harness(t);
 const previous={name:'또또',url:'https://image.zeta-ai.io/profile-image/player'};
 const current={name:'별',url:'https://image.zeta-ai.io/profile-image/star'};
 const story=[{id:'last',messageId:'reply',kind:'speech',speaker:'하루',text:'마지막 대사'}];
 const context={story,player:previous,draft:'보낼 대사',editable:true,maxLength:5000};
 f.novel.sync(context);
 f.novel.waitForReply();
 f.novel.sent(context.draft,'sent',{name:current.name,url:''});
 f.novel.sync({...context,draft:''});
 assert.equal(f.novel.replyPlayer.name,current.name);
 assert.equal(f.novel.replyPlayer.url,'');
 f.novel.sync({...context,player:current,draft:''});
 assert.equal(f.novel.replyPlayer.url,current.url);

 f.novel.sync({...context,player:{name:current.name,url:''},draft:''},true);
 assert.equal(f.novel.replyPlayer.name,current.name);
 assert.equal(f.novel.replyPlayer.url,'');
});

test('cancelled send keeps the editor and a room reset clears the waiting turn',t=>{
 const f=harness(t);
 const beat={id:'line',messageId:'reply',kind:'speech',speaker:'하루',text:'이전 대사'};
 const context={story:[beat],player:{name:'나'},draft:'남길 초안',editable:true,maxLength:5000};
 f.novel.sync(context);f.emit('[data-next]');
 f.novel.waitForReply();f.novel.resetReply();f.novel.render();
 assert.equal(f.session.mode,'compose');
 assert.equal(f.novel.text,'남길 초안');
 assert.equal(f.get('[data-reply-status]').textContent,'');

 f.novel.waitForReply();f.novel.sent('남길 초안','sent',context.player);f.novel.render();
 assert.equal(f.get('#novel').dataset.awaiting,'true');
 f.novel.sync({...context,story:[{...beat,id:'next-room',text:'새 방 대사'}],draft:''},true);
 assert.equal(f.get('#novel').dataset.awaiting,'false');
 assert.equal(f.get('[data-line]').textContent,'새 방 대사');
});

test('photo details and explicit selection stay inside the same portrait picker',async t=>{
 const picked=[],descriptions=[];
 const f=harness(t);
 f.novel.onProfile=token=>picked.push(token);
 let description='두 번째 인물의 배경';
 f.novel.onProfileDetails=async ({token})=>{descriptions.push(token);return description;};
 const story=[
  {id:'intro',messageId:'intro',kind:'narration',text:'첫 장면'},
  {id:'picture',messageId:'intro',kind:'illustration',text:''}
 ];
 const openingProfiles=[
  {token:'a',name:'프로필',description:'같은 이름',available:true},
  {token:'b',name:'프로필',description:'같은 이름',available:true,canReadDetails:true,custom:true}
 ];
 const context={story,openingProfiles,profileRequired:true,canCreateOpeningProfile:true,atStart:true,draft:'',draftKnown:false,editable:false};
 f.novel.sync(context,true,{mode:'reading'});
 const picker=f.get('[data-opening-profiles]'),list=f.get('[data-profile-list]');
 assert.equal(Boolean(picker.open),false);
 f.emit('[data-next]');
 assert.equal(Boolean(picker.open),false);
 assert.equal(f.get('[data-profile-open]').hidden,false);
 f.novel.sync(context);
 assert.equal(Boolean(picker.open),false);
 f.emit('[data-next]');
 assert.equal(picker.open,true);
 const second=f.novel.profileButtons[1];
 assert.equal(second.toggle.textContent,'');
 assert.equal(second.toggle.attrs['aria-expanded'],'false');
 second.photo.dispatchEvent(new Event('click'));
 await Promise.resolve();
 assert.equal(second.detail.hidden,false);
 assert.equal(second.description.textContent,'두 번째 인물의 배경');
 assert.equal(f.doc.activeElement,second.detail);
 assert.equal(list.querySelectorAll('article').length,2);
 assert.equal(list.children.at(-1),f.get('[data-profile-create]'));
 assert.equal(f.get('[data-profile-create]').hidden,false);
 assert.deepEqual(descriptions,['b']);
 assert.deepEqual(picked,[]);

 f.emit('[data-opening-profiles]','cancel');
 assert.equal(picker.open,true);
 assert.equal(second.detail.hidden,true);
 assert.equal(f.doc.activeElement,second.photo);
 description='편집 후 저장한 설명';
 second.toggle.dispatchEvent(new Event('click'));
 await Promise.resolve();
 assert.equal(second.detail.hidden,false);
 assert.equal(second.description.textContent,description);
 assert.deepEqual(descriptions,['b','b']);
 assert.equal(second.toggle.attrs['aria-expanded'],'true');
 second.toggle.dispatchEvent(new Event('click'));
 assert.equal(second.detail.hidden,true);
 assert.equal(f.doc.activeElement,second.toggle);
 second.toggle.dispatchEvent(new Event('click'));
 f.novel.setOpeningControls({blocked:true});
 second.select.dispatchEvent(new Event('click'));
 assert.deepEqual(picked,[]);
 f.novel.setOpeningControls({blocked:false});
 second.select.dispatchEvent(new Event('click'));
 assert.deepEqual(picked,['b']);

 f.novel.sync({...context,openingProfiles:[],profileRequired:false,editable:true,canStart:true});
 f.novel.setOpeningControls({editable:true,canStart:true,blocked:false});
 assert.equal(Boolean(picker.open),false);
 assert.equal(f.get('[data-opening-actions]').hidden,false);
 second.select.dispatchEvent(new Event('click'));
 assert.deepEqual(picked,['b']);
});

test('profile photos use validated images and never update a replaced card',async t=>{
 const f=harness(t),list=f.get('[data-profile-list]');
 const loaders=new Map();
 f.novel.loadProfileImage=url=>new Promise((resolve,reject)=>loaders.set(url,{resolve,reject}));
 const profile={token:'a',name:'프로필',available:true,url:'old'};
 f.novel.setOpeningProfiles(true,[profile]);
 const older=list.firstElementChild;
 f.novel.setOpeningProfiles(true,[{...profile,token:'b',url:'current'},
  {...profile,token:'c',url:'unavailable'}]);

 const photo=f.doc.createElement('img');photo.src='blob:profile';
 loaders.get('old').resolve(f.doc.createElement('img'));
 loaders.get('current').resolve(photo);
 loaders.get('unavailable').reject(new Error('Cannot load photo'));
 await Promise.resolve();

 assert.deepEqual(older.querySelectorAll('img'),[]);
 assert.equal(list.firstElementChild.querySelectorAll('img')[0],photo);
 assert.equal(list.children[1].querySelectorAll('h3')[0].textContent,'프로필');
 assert.equal(Boolean(list.children[1].firstElementChild.disabled),false);
});
