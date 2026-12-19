(() => {
  'use strict';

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

  const api = {composeDraft};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialDraft = Object.freeze(api);
})();
