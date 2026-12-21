(() => {
  'use strict';

  const {actionText} = typeof module === 'object' && module.exports
    ? require('./official-draft.js') : globalThis.ZetaOfficialDraft;

  function createActionSession({captureAction, notify}) {
    let active = null;
    let selected = null;

    function clearSelection() {
      selected?.highlight.dispose();
      selected = null;
    }

    function refreshSelection() {
      if (selected && selected.editorState() !== 'same') clearSelection();
    }

    function refreshReply() {
      refreshSelection();
      active?.refreshEditor();
    }

    const views = new Set();

    // A released patch can keep recovering after a duplicate or a completed write.
    function watchView(scene, generation, onInvalid) {
      let watch;
      function dispose() {
        if (views.delete(invalidate)) watch?.cancel();
      }
      function invalidate() {
        if (!views.has(invalidate)) return;
        dispose();
        onInvalid(generation);
      }
      views.add(invalidate);
      try {
        watch = scene.watch(invalidate);
      } catch (error) {
        views.delete(invalidate);
        throw error;
      }
      if (!views.has(invalidate)) {
        watch.cancel();
        return null;
      }
      return {valid: () => views.has(invalidate) && watch.valid() && scene.sameScene(), dispose};
    }

    function cancel() {
      active?.cancel();
      for (const invalidate of [...views]) invalidate();
    }

    function begin(target, onInvalid) {
      if (target && target.token == null) return null;
      const scene = captureAction(target?.token);
      if (!scene) return null;
      // Even a rejected second press owns its notice during the previous confirmation.
      active?.cancel();
      if (target && scene.composing) {
        notify('composing');
        return scene.focused ? {deferred: true} : null;
      }
      if (!scene.hasEditor && (scene.hasVisibleEditor || !target)) {
        notify('missing');
        return null;
      }
      notify('clear');
      const preview = !scene.hasEditor;
      // Keep the last selection alive until a valid release, including taps without text.
      let pending = !!target && !preview;
      const previous = selected;
      let highlight;
      function select() {
        if (!pending || active !== press) return;
        pending = false;
        clearSelection();
        selected = highlight ? {highlight, editorState: scene.editorState} : null;
      }

      let finished = false;
      let invalid = false;
      let watch;

      function invalidate() {
        if (invalid || active !== press) return;
        invalid = true;
        // A pending write still owns the scene-change notice until superseded.
        if (!finished) {
          release();
          onInvalid?.();
        }
      }

      function release() {
        if (active !== press) return;
        active = null;
        watch?.cancel();
        if (pending) {
          pending = false;
          highlight?.dispose();
          refreshSelection();
          if (selected === previous) previous?.highlight.resume();
        }
      }

      function current() {
        return active === press && !invalid && watch.valid() && scene.sameScene();
      }

      function editorCurrent() {
        const editor = scene.editorState();
        if (editor === 'same') return true;
        release();
        notify(editor);
        return false;
      }

      function valid() {
        if (!current()) {
          release();
          return false;
        }
        return preview || editorCurrent();
      }

      async function commit(value) {
        if (finished || active !== press) return false;
        finished = true;
        try {
          const text = target ? actionText(value, scene.actorName) : value;
          if (preview || (target && !text) || !valid()) return false;
          const result = await scene.stage(text, current);
          return active === press && !invalid && result.changed;
        } catch (error) {
          if (active === press) notify('failure', error);
          return false;
        } finally {
          release();
        }
      }

      const press = {
        preview, valid, cancel: release, commit, select,
        refreshEditor() {
          if (pending && !editorCurrent()) onInvalid?.();
        },
        watchView: (generation, callback) => active === press ? watchView(scene, generation, callback) : null
      };
      // Reserve ownership before registering a potentially synchronous callback.
      active = press;
      try {
        watch = scene.watch(invalidate);
        if (pending && active === press) {
          previous?.highlight.hide();
          highlight = scene.brighten?.();
        }
      } catch (error) {
        release();
        throw error;
      }
      if (active !== press) {
        watch.cancel();
        return null;
      }
      return press;
    }

    return {begin, cancel, clearSelection, refreshReply};
  }

  const api = {createActionSession};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialActionSession = Object.freeze(api);
})();
