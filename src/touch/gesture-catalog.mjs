// Shared interaction metadata; physics, input handling and rendering stay separate.
const definitions={
 lean:{label:'손바닥에 볼 기대기',hint:'볼 아래 원을 누른 채 잠깐 기다려 보세요. 기대오면 손을 천천히 움직여도 좋아요.',action:'*볼을 손바닥으로 살며시 받쳐 준다.*',targetPart:'볼'},
 tickle:{label:'턱 아래 간지럽히기',hint:'턱 아래 원을 누른 채 짧게 좌우로 여러 번 간질여 보세요.',action:'*턱 아래를 손끝으로 살살 간질인다.*',targetPart:'턱'},
 flick:{label:'이마에 가벼운 딱밤',hint:'이마의 원을 누르고 조금 아래로 당겼다가 놓아 보세요.',action:'*장난스럽게 이마에 아주 가벼운 딱밤을 놓는다.*',targetPart:'이마'},
 kiss:{label:'볼에 뽀뽀',hint:'💋 표시를 볼까지 끌어 놓거나, 볼의 원을 톡 눌러 보세요.',action:'*볼에 가볍게 입을 맞춘다.*',targetPart:'볼'},
 boop:{label:'코끝 톡',hint:'코끝의 원을 가볍게 톡 눌러 보세요.',action:'*손끝으로 코끝을 가볍게 톡 건드린다.*',targetPart:'코끝'},
 cheek:{label:'볼 살짝 당기기',hint:'볼의 원을 누르고 살짝 당겨 보세요. 이제 작은 범위만 움직여요.',action:'*장난스럽게 볼을 아주 살짝 잡아당겼다가 놓는다.*',targetPart:'볼'},
 chin:{label:'턱 들어 올리기',hint:'턱 아래 원을 누른 채 위로 천천히 올려 보세요.',action:'*턱을 살짝 받쳐 들어 올리며 눈을 맞춘다.*',targetPart:'턱'},
 gaze:{label:'시선 따라오기',hint:'사진 위에서 마우스나 손가락을 움직여 보세요.',action:'*눈앞에서 손가락을 천천히 움직여 시선을 끈다.*',targetPart:'눈앞'},
 pet:{label:'머리 쓰다듬기',hint:'머리를 누른 채 천천히 쓸어 주세요. 눈을 감고, 더 쓰다듬으면 미소 지어요.',action:'*말없이 머리를 살살 쓰다듬는다.*',targetPart:'머리',renderer:'expression',requiresExpressions:true}
};
export const gestureCatalog=Object.freeze(Object.fromEntries(Object.entries(definitions).map(([id,config])=>[id,Object.freeze({renderer:'gesture',requiresExpressions:false,...config})])));
export const modes=Object.freeze(Object.fromEntries(Object.entries(gestureCatalog).filter(([,config])=>config.renderer==='gesture')));
export function gestureAvailable(id,{expressions=false}={}){
 const config=Object.hasOwn(gestureCatalog,id)?gestureCatalog[id]:null;return !!config&&(!config.requiresExpressions||expressions);
}

export function targetedAction(action,mode,name){
 const part=gestureCatalog[mode]?.targetPart;
 const target=String(name||'').replace(/[\r\n*]/g,'').slice(0,60);
 return part&&target?action.replace(part,target+'의 '+part):action;
}

export function nativeGestureHint(mode) {
 if (mode === 'pet') return '머리의 원을 누르고 좌우로 천천히 쓰다듬어 주세요.';
 if (mode === 'gaze') return '장면 위에서 마우스를 움직여 보세요. 눈앞의 원을 누른 채 움직이면 행동을 답장 초안에 담을 수 있어요.';
 return gestureCatalog[mode]?.hint || '';
}
