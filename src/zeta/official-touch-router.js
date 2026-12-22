(() => {
  'use strict';

  // The pointer ends at up. The selected session can still own a recovering patch.
  function createTouchRouter({hair, cheek, onPress}) {
    let active = null, visual = null;

    function endPress() {
      if (!active) return;
      active = null;
      onPress?.(null);
    }

    function cancel() {
      const previous = visual;
      visual = null;
      endPress();
      previous?.session.cancel();
    }

    function down(point, target, onCancel) {
      if (active) return false;
      const part = target?.zone?.part;
      const session = part === 'hair' ? hair : ['left', 'right'].includes(part) ? cheek : null;
      if (!session) return false;
      if (visual && (part !== visual.part || target.token !== visual.token)) cancel();
      const press = {session, part, id: point.id, token: target.token};
      active = visual = press;
      const accepted = session.down(point, target, dragging => {
        if (active !== press) return;
        visual = null;
        endPress();
        onCancel?.(dragging);
      });
      if (!accepted && active === press) cancel();
      if (active === press && accepted && accepted !== 'deferred') onPress?.(press.token, part);
      return active === press && accepted;
    }

    function move(point, history) {
      if (active && point.id === active.id) active.session.move(point, history);
    }

    function up(point, target) {
      if (!active || point.id !== active.id) return;
      const {session} = active;
      endPress();
      return session.up(point, target);
    }

    return {down, move, up, cancel};
  }

  const api = {createTouchRouter};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialTouchRouter = Object.freeze(api);
})();
