(() => {
  'use strict';

  function createPlayerSession({resetBinding, showToggle, detachToggle, mount, onMountFailed}) {
    let room = null;
    let active = null;

    function stop() {
      const owner = active;
      if (!owner) return;
      // Aborting a dialog may synchronously invoke its close callback.
      active = null;
      try {
        owner.edit?.cancel?.();
      } finally {
        owner.ports?.stop();
      }
    }

    function leave() {
      if (room === null) return;
      stop();
      room = null;
      resetBinding();
      detachToggle();
    }

    function sync(next, enabled) {
      if (!next) return leave();
      if (room !== next) {
        stop();
        resetBinding();
        room = next;
      }
      showToggle(enabled);
      if (!enabled) return stop();
      if (!active) {
        // Identity changes even when a former room is entered again.
        const generation = Object.freeze({room});
        const owner = {ports: null, edit: null, editRevision: 0};
        active = owner;
        try {
          owner.ports = mount(generation);
        } catch {
          if (active === owner) {
            active = null;
            onMountFailed();
          }
          return;
        }
        if (active !== owner) owner.ports.stop();
      }
    }

    function cancelEdit() {
      const owner = active;
      const ticket = owner?.edit;
      if (!ticket || ticket.cancelling) return;
      ticket.cancelling = true;
      try {
        ticket.cancel?.();
      } finally {
        ticket.close(null);
      }
    }

    function edit(token) {
      const owner = active;
      if (!owner?.ports || owner.edit || !owner.ports.canEdit(token)) return;
      const {ports} = owner;
      const revision = ++owner.editRevision;
      const latest = () => active === owner && owner.editRevision === revision;
      const current = () => latest() && owner.edit === ticket;
      function close(face) {
        if (!current()) return;
        owner.edit = null;
        ports.pause(false);
        if (face && !ticket.cancelling && latest()) {
          ports.applyFace(token, face);
          if (latest()) ports.notify('saved');
        }
      }

      const ticket = {close};
      owner.edit = ticket;
      try {
        ports.cancelTouch();
        if (!current()) return;
        ports.pause(true);
        if (!current()) return;
        const cancel = ports.openEdit(token, close);
        if (!cancel) close(null);
        else if (current()) ticket.cancel = cancel;
        else cancel();
      } catch {
        if (!current()) return;
        close(null);
        if (latest()) ports.notify('openFailed');
      }
    }

    return {sync, edit, leave, cancelEdit, get editing() { return !!active?.edit; }};
  }

  const api = {createPlayerSession};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialPlayerSession = Object.freeze(api);
})();
