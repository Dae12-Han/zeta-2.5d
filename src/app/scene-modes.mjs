import {SceneModeSession} from '../scene/scene-mode-session.mjs';
import {SceneModeView} from '../scene/scene-mode-view.mjs';
import {InteractionSession} from '../scene/interaction-session.mjs';
import {InteractionView} from '../scene/interaction-view.mjs';
import {EyeContactSession} from '../scene/eye-contact-session.mjs';
import {EyeContactView} from '../scene/eye-contact-view.mjs';

// Shared composition boundary used by the panel and its transition integration tests.
export function mountSceneModes({root,novel,gestures,expression,portrait,prepare,onModeChange=()=>{}}){
 let session,modeView,distanceView,eyeView;
 const present=(mode,state,view)=>{view?.render(state);if(state.phase==='idle')session?.complete(mode);};
 const interaction=new InteractionSession({show:state=>present('distance',state,distanceView),prepare:action=>prepare({action,mode:'distance'})});
 const eyeContact=new EyeContactSession({show:state=>present('eye-contact',state,eyeView),prepare:action=>prepare({action,mode:'eye-contact'})});
 session=new SceneModeSession({participants:{
  distance:{canCancel:()=>interaction.state.phase!=='preparing',cancel:()=>interaction.cancel(),reset:()=>interaction.reset()},
  'eye-contact':{canCancel:()=>eyeContact.state.phase!=='preparing',cancel:()=>eyeContact.cancel(),reset:()=>eyeContact.reset()},
  touch:{cancel:()=>{gestures.cancel();expression.cancel();}}
 },show:mode=>{if(mode!=='compose')novel.closeChoices();modeView?.render(mode);onModeChange(mode);}});
 modeView=new SceneModeView({session,focusCompose:()=>novel.focusReply()});modeView.render('reading');
 distanceView=new InteractionView({root,session:interaction,showDistance:value=>portrait.setDistance(value),onOpen:()=>session.enter('distance')});
 eyeView=new EyeContactView({root,session:eyeContact,showLook:value=>portrait.setLook(value),onOpen:()=>session.enter('eye-contact')});
 return {session,interaction,eyeContact};
}
