(() => {
  'use strict';

  function createActionSession({isCurrent, notify}) {
    let active = null;

    function cancel() {
      active?.cancel();
    }

    function begin(input, onInvalid, onFinish) {
      if (!input || !isCurrent()) return null;
      cancel();
      const {targeted, hasEditor, hasVisibleEditor, composing, focused} = input;
      if (targeted && composing) {
        notify('composing');
        return focused ? {deferred: true} : null;
      }
      if (!hasEditor && (hasVisibleEditor || !targeted)) {
        notify('editorRequired');
        return null;
      }
      notify('clear');

      let watch;
      let committed = false;
      let invalidated = false;
      const action = {cancel: finish};
      active = action;
      const ownsAction = () => active === action && isCurrent();
      const currentScene = () => ownsAction() && !invalidated && watch.valid() &&
        input.sameScene() && ownsAction() && !invalidated;

      function finish() {
        if (active !== action) return;
        active = null;
        try {
          watch?.cancel();
        } finally {
          onFinish?.();
        }
      }

      function invalidate() {
        if (!ownsAction() || invalidated) return;
        invalidated = true;
        // A write already in confirmation can still report why it failed.
        if (!committed) finish();
        onInvalid?.();
      }

      function valid() {
        if (!currentScene()) {
          finish();
          return false;
        }
        if (!hasEditor) return true;
        const editor = input.editorState();
        if (editor === 'same') return true;
        if (ownsAction()) notify(editor === 'changed' ? 'editorChanged' : 'editorRequired');
        finish();
        return false;
      }

      try {
        watch = input.watch(invalidate);
      } catch (error) {
        finish();
        throw error;
      }
      if (!ownsAction()) {
        watch.cancel();
        finish();
        return null;
      }

      return {
        preview: !hasEditor,
        valid,
        cancel: finish,
        async commit(text) {
          if (!ownsAction() || committed) return false;
          committed = true;
          try {
            // Preview remains preview even if a reply opens before release.
            if (!hasEditor || text === undefined || !valid()) return false;
            const {changed} = await input.stage(text, currentScene);
            return ownsAction() && !invalidated && changed;
          } catch (error) {
            if (ownsAction()) {
              notify('writeFailed', typeof error?.code === 'string' ? error.message : undefined);
            }
            return false;
          } finally {
            finish();
          }
        }
      };
    }

    return {begin, cancel};
  }

  const api = {createActionSession};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialActionSession = Object.freeze(api);
})();
