(() => {
  'use strict';

  const finite = Number.isFinite;
  const position = ({x, y}) => ({x, y});

  function inside({x, y, rx, ry}, point) {
    return ((point.x - x) / rx) ** 2 + ((point.y - y) / ry) ** 2 <= 1;
  }

  // The adapter checks element bounds and compositing. Reject unsafe image patches here.
  function usable(zone) {
    if (zone?.part !== 'hair' || !zone.source) return false;
    const {x, y, rx, ry, faceWidth, faceTop, source} = zone;
    if (![x, y, rx, ry, faceWidth, faceTop, source.x, source.y, source.width, source.height].every(finite) ||
        rx <= 0 || ry <= 0 || faceWidth <= 0) return false;
    return Math.floor(x - rx) - 1 >= source.x && Math.floor(y - ry) - 1 >= source.y &&
      Math.ceil(x + rx) + 1 <= source.x + source.width &&
      Math.ceil(y + ry) + 1 <= Math.min(faceTop, source.y + source.height);
  }

  function sameScale(a, b) {
    return a.rx === b.rx && a.ry === b.ry && a.faceWidth === b.faceWidth &&
      a.source.width === b.source.width && a.source.height === b.source.height;
  }

  // Travel is retained for the entire press. Only the pending extreme expires on paint.
  function measureStroke(press, point, history = []) {
    const {start} = press;
    const delta = {x: point.x - start.x, y: point.y - start.y};
    let distance = Math.hypot(delta.x, delta.y);
    let peakPoint = position(point);
    if (press.pending && press.pending.distance > distance) {
      ({distance, peakPoint} = press.pending);
    }
    for (const sample of history) {
      if (sample.id !== start.id || !finite(sample.x) || !finite(sample.y)) continue;
      const travel = Math.hypot(sample.x - start.x, sample.y - start.y);
      if (travel > distance) {
        distance = travel;
        peakPoint = position(sample);
      }
    }
    const peak = Math.max(press.peak, distance);
    return {delta, peak, pending: {distance, peakPoint}, dragging: peak >= press.threshold};
  }

  function resolveStroke(press, point, target, sample) {
    if (!finite(point.x) || !finite(point.y) || target?.token !== press.token ||
        !usable(target.zone) || !sameScale(press.zone, target.zone) ||
        !inside(press.zone, point) || !inside(target.zone, point)) return 'cancelled';
    return sample.dragging ? 'M2' : null;
  }

  function createHairSession({begin, prepare, present, reset}) {
    let generation = 0;
    let view = null;
    let starting = null;

    function stop(press) {
      if (!press || view !== press) return;
      const held = press.state !== 'released';
      view = null;
      // One cleanup failure must not strand the adapter's pointer ownership.
      attempt(() => press.watch.dispose());
      if (held) attempt(() => press.handle.cancel());
      attempt(() => reset(press.generation));
      if (held) press.onCancel?.();
    }

    // A failed check is terminal, even if the same editor or scene returns.
    // Recovery no longer depends on the input handle after release.
    function valid(press) {
      if (view !== press) return false;
      if (!attempt(() => press.watch.valid())) stop(press);
      if (view === press && press.state !== 'released') {
        const current = attempt(() => press.handle.valid());
        // A nested up can close input while its release animation is still valid.
        if (!current && press.state !== 'released') stop(press);
      }
      return view === press;
    }

    // A failed adapter call must leave the next gesture usable, even if it throws.
    function attempt(callback) {
      try {
        return callback();
      } catch {
        return false;
      }
    }

    function cancel() {
      if (starting) starting.cancelled = true;
      stop(view);
    }

    function down(point, target, onCancel) {
      if (starting || (view && view.state !== 'released')) return false;
      // Reserve the pointer before any adapter can re-enter down or cancel.
      starting = {cancelled: false};
      try {
        return startPress(point, target, onCancel, starting);
      } finally {
        starting = null;
      }
    }

    function startPress(point, target, onCancel, setup) {
      const previous = view;
      const zone = target?.zone;
      const eligible = target?.token && finite(point.id) && finite(point.x) && finite(point.y) &&
        usable(zone) && inside(zone, point);
      let carry = null;
      if (previous) {
        if (eligible && previous.token === target.token && sameScale(previous.zone, zone) &&
            valid(previous) && previous.field) carry = previous.field;
        stop(previous);
      }
      if (!eligible || setup.cancelled) return false;

      const press = {
        state: 'preparing', start: {...point}, token: target.token, zone: {...zone, source: {...zone.source}},
        generation: ++generation, peak: 0, pending: null,
        threshold: Math.min(6, Math.min(zone.rx, zone.ry) / 2)
      };
      // A watcher may report invalidation synchronously while it is being installed.
      function invalidate() {
        setup.cancelled = true;
        stop(press);
      }
      const handle = attempt(() => begin(target, () => {
        if (press.state !== 'released') invalidate();
      }));
      if (!handle) return false;
      press.handle = handle;
      const watch = !setup.cancelled && attempt(() => handle.watchView(press.generation, invalidate));
      if (!watch || setup.cancelled) {
        if (watch) attempt(() => watch.dispose());
        attempt(() => handle.cancel());
        return false;
      }
      press.watch = watch;
      view = press;
      const ready = valid(press) && attempt(() => prepare({
        generation: press.generation, token: press.token, zone: press.zone, carry,
        valid: () => valid(press),
        painted(field) {
          if (view !== press) return;
          // Snapshot before the renderer reuses its working buffer.
          press.field = structuredClone(field);
          press.pending = null;
        },
        stop: invalidate
      }));
      if (!ready || setup.cancelled || view !== press) {
        stop(press);
        return false;
      }
      press.state = 'held';
      press.onCancel = onCancel;
      return true;
    }

    function show(press, phase, point, sample) {
      if (view !== press) return;
      const shown = attempt(() => present({
        generation: press.generation, phase, point: position(point),
        delta: sample.delta, peakPoint: sample.pending.peakPoint
      }));
      if (!shown) stop(press);
    }

    function move(point, history) {
      const press = view;
      if (press?.state !== 'held' || point.id !== press.start.id) return;
      if (!finite(point.x) || !finite(point.y)) return stop(press);
      // A synchronous up inside valid() must see this movement, including a return.
      const sample = measureStroke(press, point, history);
      press.peak = sample.peak;
      press.pending = sample.pending;
      if (!valid(press) || press.state !== 'held' || press.pending !== sample.pending) return;
      if (sample.dragging) show(press, 'drag', point, sample);
    }

    function up(point, target) {
      const press = view;
      if (press?.state !== 'held' || point.id !== press.start.id) return;
      // Validity checks can synchronously notify invalidation or re-enter up.
      press.state = 'ending';
      const sample = measureStroke(press, point);
      const action = resolveStroke(press, point, target, sample);
      if (action === 'cancelled' || !valid(press)) {
        stop(press);
        return 'cancelled';
      }

      // End ownership before either consumer can re-enter. Recovery has its own watcher.
      press.state = 'released';
      try {
        if (action) press.handle.commit(action);
        else press.handle.cancel();
      } catch {
        // The action may already have been applied. Never replay it or the click.
        if (action) attempt(() => press.handle.cancel());
        stop(press);
        return 'handled';
      }
      show(press, action ? 'release' : 'tap', point, sample);
      return 'handled';
    }

    return {down, move, up, cancel};
  }

  const api = {createHairSession};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialHair = Object.freeze(api);
})();
