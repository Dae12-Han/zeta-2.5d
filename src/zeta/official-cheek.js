(() => {
  'use strict';

  function inside({x, y, rx, ry}, point) {
    return ((point.x - x) / rx) ** 2 + ((point.y - y) / ry) ** 2 <= 1;
  }

  // Positions stay in viewport CSS pixels. Never classify from rendered displacement.
  function measure(press, point, history = []) {
    const dx = point.x - press.x;
    const dy = point.y - press.y;
    let peak = Math.max(press.peak, Math.hypot(dx, dy));
    for (const item of history) {
      if (item.id === press.id) peak = Math.max(peak, Math.hypot(item.x - press.x, item.y - press.y));
    }
    return {dx, dy, peak, dragging: peak >= press.threshold};
  }

  function createCheekSession({begin, present, reset}) {
    let active = null;
    let generation = 0;
    let view = null;

    function finishView(id) {
      if (!view || view.id !== id) return;
      const previous = view;
      view = null;
      previous.watch.dispose();
      reset(id);
    }

    function cancel() {
      const press = active;
      if (!press) {
        if (view) finishView(view.id);
        return;
      }
      active = null;
      press.handle.cancel();
      finishView(press.generation);
      press.onCancel?.();
    }

    function down(point, target, onCancel) {
      if (active || !target?.token) return false;
      const zone = {...target.zone};
      if (!['left', 'right'].includes(zone.part) || !inside(zone, point)) return false;
      const press = {
        ...point, token: target.token, zone, onCancel, generation: ++generation,
        peak: 0, threshold: Math.min(6, Math.min(zone.rx, zone.ry) / 2)
      };
      const handle = begin(target, () => {
        if (active === press) cancel();
      });
      if (!handle) return false;
      if (view) finishView(view.id);
      const watch = handle.watchView(press.generation, id => {
        if (active === press) cancel();
        else finishView(id);
      });
      view = {id: press.generation, watch};
      press.handle = handle;
      active = press;
      return true;
    }

    function move(point, history) {
      const press = active;
      if (!press || point.id !== press.id) return;
      const sample = measure(press, point, history);
      press.peak = sample.peak;
      if (sample.dragging && !present({
        generation: press.generation, token: press.token, zone: press.zone, ...sample
      })) cancel();
    }

    function up(point, target) {
      const press = active;
      if (!press || point.id !== press.id) return;
      // A fast release can be the only sample beyond the threshold.
      const sample = measure(press, point);
      if (target?.token !== press.token || target.zone.part !== press.zone.part ||
          !inside(press.zone, point) || !press.handle.valid()) {
        cancel();
        return;
      }
      active = null;
      const action = sample.dragging ? 'M10' : 'M9';
      // End input ownership before calling either consumer, including on re-entry.
      const shown = present({generation: press.generation, token: press.token, zone: press.zone, ...sample, action});
      if (!shown) finishView(press.generation);
      return press.handle.commit(action);
    }

    function viewValid(id) {
      return !!view && view.id === id && view.watch.valid();
    }

    return {down, move, up, cancel, finishView, viewValid};
  }

  const api = {createCheekSession};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialCheek = Object.freeze(api);
})();
