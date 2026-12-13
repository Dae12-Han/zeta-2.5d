// One pure policy, usable by classic content scripts and Node's CommonJS loader.
(function(root,factory) {
  const policy=factory();
  if(typeof module==='object'&&module.exports)module.exports=policy;
  else root.ZetaDraftPolicy=policy;
})(typeof globalThis!=='undefined'?globalThis:this,()=>{
  'use strict';
  function fail(code,message) {
    const error=new Error(message);
    error.code=code;
    throw error;
  }
  function mergeAction(draft,action,max=5000) {
    if(typeof draft!=='string'||typeof action!=='string'||!action.trim())
      fail('invalid_action','행동 문장이 비어 있어요.');
    const text=draft.split(/\r?\n/).includes(action)?draft:action+(draft?'\n'+draft:'');
    if(text.length>max)fail('too_long','제타 입력 길이를 넘어요. 기존 문장을 줄여 주세요.');
    return text;
  }
  return {mergeAction};
});
