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

  const defaultProfile = Object.freeze({
    follow: 50, limit: 6, duration: 250, poke: .0175, bounce: 1.15, blend: .5
  });

  function pose({zone, dx, dy, action}, carry, profile = defaultProfile) {
    const poke = action === 'M9';
    const inward = zone.part === 'left' ? 1 : -1;
    const x = (carry?.x ?? 0) + (poke ? inward * zone.faceWidth * profile.poke : dx * profile.follow / 100);
    const y = (carry?.y ?? 0) + (poke ? 0 : dy * profile.follow / 100);
    const length = Math.hypot(x, y);
    const scale = length ? Math.min(1, zone.faceWidth * profile.limit / 100 / length) : 1;
    return {x: x * scale, y: y * scale, pinch: poke ? .48 - .32 * profile.blend : 0};
  }

  function recover({x, y, pinch}, action, elapsed, profile = defaultProfile) {
    // Leave a frame for clearing the layer within the 150/250 ms visual budget.
    const t = Math.max(0, elapsed) / (action === 'M9' ? 130 : profile.duration - 20);
    if (t >= 1) return null;
    const decay = (1 - t) ** 2;
    const spring = decay * Math.cos(t * Math.PI * profile.bounce * 1.6);
    return {x: x * spring, y: y * spring, pinch: pinch * decay};
  }

  // The hit ellipse stays immutable even while the painted area reaches the jaw.
  function reactionZone(zone, {blend} = defaultProfile) {
    const {shape, faceWidth: w} = zone;
    if (!shape || !blend) return zone;
    const dx = shape.x * blend, dy = shape.y * blend;
    return {...zone, x: zone.x + dx * w, y: zone.y + dy * w,
      rx: zone.rx + (.30 * w - zone.rx) * blend,
      // Spread traction vertically so the outline bends together with the lower cheek.
      ry: Math.max(zone.ry, .26 * w),
      jaw: (shape.x - dx) * w,
      fixed: shape.fixed.map(([x, y]) => [x - dx, y - dy])};
  }

  function smooth(t) {
    const x = Math.max(0, Math.min(1, t));
    return x * x * (3 - 2 * x);
  }

  function falloff(zone, u, v, {blend} = defaultProfile) {
    const r = Math.min(1, Math.hypot(u / zone.rx, v / zone.ry));
    const local = (1 - r * r) ** 2;
    const outline = (1 - r) ** 2 * (1 + 2 * r);
    let weight = local + (outline - local) * blend;
    if (zone.fixed) {
      // Let the silhouette trail the skin, especially on the foreshortened side.
      const inside = (zone.jaw - u) * (zone.part === 'left' ? -1 : 1);
      weight *= .75 + .25 * smooth(inside / (.10 * zone.faceWidth));
      const x = u / zone.faceWidth, y = v / zone.faceWidth;
      for (const [a, b] of zone.fixed) {
        const distance = Math.hypot(x - a, y - b);
        weight *= smooth((distance - .05) / .115);
      }
    }
    return weight;
  }

  function createCheekSession({begin, prepare, present, reset}) {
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
      // Own the press and its click without starting an action. Even if
      // composition ends before release, there is no active press to commit.
      if (handle.deferred) return true;
      let carry;
      if (view && view.token === target.token && view.part === zone.part && viewValid(view.id)) {
        carry = view.last;
      }
      if (view) finishView(view.id);
      const watch = handle.watchView(press.generation, id => {
        if (active === press) cancel();
        else finishView(id);
      });
      const id = press.generation;
      view = {id, watch, token: target.token, part: zone.part};
      press.handle = handle;
      active = press;
      if (prepare && !prepare({
        generation: id, zone, image: handle.image, carry,
        valid: () => viewValid(id),
        painted(last) { if (view?.id === id) view.last = last; },
        stop() {
          if (active === press) cancel();
          else finishView(id);
        }
      })) {
        cancel();
        return false;
      }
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

  const api = {createCheekSession, defaultProfile, pose, recover, reactionZone, falloff};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialCheek = Object.freeze(api);
})();
