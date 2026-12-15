import {SceneModeSession} from '../scene/scene-mode-session.mjs';
import {SceneModeView} from '../scene/scene-mode-view.mjs';
import {EyeContactSession} from '../scene/eye-contact-session.mjs';
import {EyeContactView} from '../scene/eye-contact-view.mjs';

// Shared composition boundary used by the panel and its transition integration tests.
export function mountSceneModes({root,novel,gestures,expression,portrait,prepare,onModeChange=()=>{}}){
 let session,modeView,eyeView;
 const eyeContact=new EyeContactSession({
  show:state=>{eyeView?.render(state);if(state.phase==='idle')session?.complete('eye-contact');},
  prepare:action=>prepare({action,mode:'eye-contact'})
 });
 session=new SceneModeSession({participants:{
  'eye-contact':{canCancel:()=>eyeContact.state.phase!=='preparing',cancel:()=>eyeContact.cancel(),reset:()=>eyeContact.reset()},
  touch:{cancel:()=>{gestures.cancel();expression.cancel();}}
 },show:mode=>{if(mode!=='compose')novel.closeChoices();modeView?.render(mode);onModeChange(mode);}});
 modeView=new SceneModeView({session,focusCompose:()=>novel.focusReply()});modeView.render('reading');
 eyeView=new EyeContactView({
  root,session:eyeContact,onOpen:()=>session.enter('eye-contact'),onPrepared:()=>session.enter('compose'),
  showLook:offset=>{portrait.setLook(offset??0);gestures.setSceneGaze(offset);}
 });
 return {session,eyeContact};
}
