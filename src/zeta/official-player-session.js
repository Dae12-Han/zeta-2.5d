(() => {
  'use strict';

  function createPlayerSession({mount, resetBinding, showToggle, detachToggle, notify}) {
    let room = null;
    let active = null;
    let transition = 0;

    function finishEdit(owner, edit, face, notice) {
      if (owner.edit !== edit) return;
      owner.edit = null;
      const current = () => active === owner && owner.editRevision === edit.revision;
      edit.dispose();
      if (!current()) return;
      owner.mounted.pause(false);
      if (!current()) return;
      if (face && edit.apply(face) && current()) notify('editSaved');
      else if (notice && current()) notify(notice);
    }

    function stop() {
      const owner = active;
      if (!owner) return;
      active = null;
      try {
        if (owner.edit) finishEdit(owner, owner.edit);
      } finally {
        owner.mounted?.stop();
      }
    }

    function sync(nextRoom, enabled) {
      const changed = nextRoom !== room;
      if (!changed && (enabled ? active : !active)) {
        if (nextRoom) showToggle(enabled);
        return;
      }

      const revision = ++transition;
      if (changed) {
        room = nextRoom;
        resetBinding();
      }
      if (changed || !enabled) stop();
      if (revision !== transition) return;
      if (!room) {
        detachToggle();
        return;
      }

      showToggle(enabled);
      if (!enabled || active) return;
      const owner = {mounted: null, edit: null, editRevision: 0};
      active = owner;
      const isCurrent = () => active === owner;
      try {
        owner.mounted = mount(room, {
          isCurrent,
          isEditing: () => isCurrent() && !!owner.edit,
          cancelEdit() {
            if (isCurrent() && owner.edit) finishEdit(owner, owner.edit);
          }
        });
      } catch {
        if (isCurrent()) {
          active = null;
          notify('mountFailed');
        }
        return;
      }
      if (!isCurrent()) owner.mounted.stop();
    }

    function edit(token, display) {
      const owner = active;
      if (!owner?.mounted || owner.edit) return;
      const prepared = owner.mounted.prepareEdit(token, display);
      if (!prepared) return;
      if (active !== owner || owner.edit) {
        prepared.dispose();
        return;
      }
      const edit = {...prepared, revision: ++owner.editRevision};
      owner.edit = edit;
      try {
        owner.mounted.cancelTouch();
        if (owner.edit !== edit) return;
        owner.mounted.pause(true);
        if (owner.edit !== edit) return;
        notify('clear');
        edit.open(face => finishEdit(owner, edit, face));
      } catch {
        finishEdit(owner, edit, null, 'editFailed');
      }
    }

    return {sync, edit, leave: () => sync(null, false)};
  }

  const api = {createPlayerSession};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialPlayerSession = Object.freeze(api);
})();
