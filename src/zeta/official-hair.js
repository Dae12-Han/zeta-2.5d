(() => {
  'use strict';

  const finite = Number.isFinite;
  const position = ({x, y}) => ({x, y});

  function inside({x, y, rx, ry}, point) {
    return ((point.x - x) / rx) ** 2 + ((point.y - y) / ry) ** 2 <= 1;
  }

  // The adapter checks element bounds and compositing. Reject unsafe image patches here.
  function hairPatch(zone) {
    if (zone?.part !== 'hair' || !zone.source) return null;
    const {x, y, rx, ry, faceWidth, faceTop, source} = zone;
    if (![x, y, rx, ry, faceWidth, faceTop, source.x, source.y, source.width, source.height].every(finite) ||
        rx <= 0 || ry <= 0 || faceWidth <= 0) return null;
    const left = Math.floor(x - rx) - 1, top = Math.floor(y - ry) - 1;
    const right = Math.ceil(x + rx) + 1, bottom = Math.ceil(y + ry) + 1;
    if (left < source.x || top < source.y || right > source.x + source.width ||
        bottom > Math.min(faceTop, source.y + source.height)) return null;
    return {left, top, width: right - left, height: bottom - top, cx: x - left, cy: y - top};
  }

  function sameScale(a, b) {
    return a.rx === b.rx && a.ry === b.ry && a.faceWidth === b.faceWidth &&
      a.source.width === b.source.width && a.source.height === b.source.height;
  }

  // Travel is retained for the entire press. The pending extreme expires when its stroke is shown.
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
        !hairPatch(target.zone) || !sameScale(press.zone, target.zone) ||
        !inside(press.zone, point) || !inside(target.zone, point)) return 'cancelled';
    return sample.dragging ? 'M2' : null;
  }

  function createHairSession({begin, prepare, present, reset, now}) {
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
        hairPatch(zone) && inside(zone, point);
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
        painted(field, {deferStroke = false} = {}) {
          if (view !== press) return;
          // Snapshot before the renderer reuses its working buffer.
          press.field = structuredClone(field);
          if (!deferStroke) press.pending = null;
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

    function show(press, phase, point, sample, releasedAt) {
      if (view !== press) return;
      const shown = attempt(() => present({
        generation: press.generation, phase, point: position(point),
        delta: sample.delta, peakPoint: sample.pending.peakPoint,
        ...(finite(releasedAt) ? {releasedAt} : {})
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
      // The view owns the clock. Include validation and synchronous editor work.
      const releasedAt = now && attempt(now);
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
      show(press, action ? 'release' : 'tap', point, sample, releasedAt);
      return 'handled';
    }

    return {down, move, up, cancel};
  }

  const hairTiming = Object.freeze({blend: 80, tap: 130, release: 230});
  const cells = 10;
  const stride = cells + 1;
  const clamp = value => Math.max(0, Math.min(1, value));
  const grid = Array.from({length: stride ** 2}, (_, i) => {
    const x = i % stride - cells / 2, y = Math.floor(i / stride) - cells / 2;
    // The farthest corner bounds all four adjacent cells, including their diagonals.
    const fixed = (Math.abs(x) + 1) ** 2 + (Math.abs(y) + 1) ** 2 > (cells / 2) ** 2;
    return {u: x * 2 / cells, v: y * 2 / cells, fixed};
  });

  // Project the brush center only. The motion vector stays in raw CSS pixels.
  function hairField(zone, point, delta, tap = false, residual) {
    const x = (point.x - zone.x) / zone.rx, y = (point.y - zone.y) / zone.ry;
    const radius = Math.max(1, Math.hypot(x, y) / .7);
    const a = x / radius, b = y / radius;
    const scale = Math.min(.35, .03 * zone.faceWidth / (Math.hypot(delta.x, delta.y) || 1));
    const dx = tap ? 0 : delta.x * scale;
    const dy = tap ? .005 * zone.faceWidth : delta.y * scale;
    return grid.map(({u, v, fixed}, i) => {
      const q = ((u - a) / .45) ** 2 + ((v - b) / .80) ** 2;
      if (fixed) return {x: 0, y: 0};
      const previous = residual?.[i];
      if (q >= 1) return previous ?? {x: 0, y: 0};
      const weight = (1 - q) ** 2 * clamp((1 - Math.hypot(u, v)) / .30);
      // A one-frame gesture takes over locally without adding two full offsets.
      if (!previous) return {x: dx * weight, y: dy * weight};
      return {x: previous.x * (1 - weight) + dx * weight, y: previous.y * (1 - weight) + dy * weight};
    });
  }

  function blendHair(from, to, elapsed, duration = hairTiming.blend) {
    if (!from || elapsed >= duration) return to;
    const t = clamp(elapsed / duration);
    return from.map(({x, y}, i) => ({
      x: x * (1 - t) + to[i].x * t,
      y: y * (1 - t) + to[i].y * t
    }));
  }

  function recoverHair(field, elapsed, tap = false) {
    const remaining = 1 - clamp(elapsed / (tap ? hairTiming.tap : hairTiming.release));
    if (!remaining) return null;
    return field.map(({x, y}) => ({x: x * remaining ** 2, y: y * remaining ** 2}));
  }

  // Coordinates are relative to the original ellipse center. Check the actual
  // interpolated field as well as the two endpoints before handing it to Canvas.
  function hairMesh({rx, ry}, field) {
    const width = 2 * rx / cells, height = 2 * ry / cells;
    for (let strength = 1; strength >= 1 / 16; strength /= 2) {
      const offsets = field.map(({x, y}) => ({x: x * strength, y: y * strength}));
      const points = grid.map(({u, v}, i) => {
        const x = u * rx, y = v * ry;
        return {x, y, X: x + offsets[i].x, Y: y + offsets[i].y};
      });
      if (points.some(({X, Y}, i) => !grid[i].fixed && (X / rx) ** 2 + (Y / ry) ** 2 > 1)) continue;
      const triangles = [];
      function add(p, q, r, sign) {
        const a = (q.X - p.X) / (sign * width), b = (q.Y - p.Y) / (sign * width);
        const c = (r.X - p.X) / (sign * height), d = (r.Y - p.Y) / (sign * height);
        if (!(a * d - b * c > .02)) return false;
        triangles.push({p, q, r, a, b, c, d});
        return true;
      }
      for (let j = 0; j < cells; j++) {
        for (let i = 0; i < cells; i++) {
          const k = j * stride + i;
          const right = points[k + 1], below = points[k + stride];
          if (!add(points[k], right, below, 1) ||
              !add(points[k + stride + 1], below, right, -1)) break;
        }
      }
      if (triangles.length === cells * cells * 2) return {field: offsets, triangles};
    }
    return null;
  }

  const api = {createHairSession, hairPatch, hairField, blendHair, recoverHair, hairMesh, hairTiming};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialHair = Object.freeze(api);
})();
