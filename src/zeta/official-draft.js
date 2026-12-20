(() => {
  'use strict';

  const ACTIONS = Object.freeze({
    M2: '*머리를 부드럽게 쓰다듬는다.*',
    M9: '*볼을 손가락으로 콕 찌른다.*',
    M10: '*볼을 살짝 잡아당긴다.*'
  });

  function actionText(id) {
    return typeof id === 'string' && Object.hasOwn(ACTIONS, id) ? ACTIONS[id] : null;
  }

  function composeDraft(draft, action, limit = 5000) {
    if (typeof action !== 'string' || !action.trim() || /[\r\n]/.test(action)) {
      return {error: 'invalid_action'};
    }
    const last = draft.split(/\r?\n/).findLast(line => line.trim());
    if (last === action) return {text: draft};

    const separator = draft && !draft.endsWith('\n') ? '\n' : '';
    const text = draft + separator + action;
    return text.length > limit ? {error: 'too_long'} : {text};
  }

  const api = {actionText, composeDraft};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialDraft = Object.freeze(api);
})();
