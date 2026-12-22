(() => {
  'use strict';

  const finite = Number.isFinite;
  const position = ({x, y}) => ({x, y});

  // Extra reach is input-only. Keep the original radii for painting and travel.
  function inside({x, y, rx, ry, part, faceTop}, point, near = false) {
    if (near && part === 'hair' && point.y >= faceTop) return false;
    const pad = near ? Math.min(5, Math.max(2, Math.min(rx, ry) / 2)) : 0;
    return ((point.x - x) / (rx + pad)) ** 2 + ((point.y - y) / (ry + pad)) ** 2 <= 1;
  }

  function threshold({rx, ry}) {
    return Math.min(6, Math.min(rx, ry) / 2);
  }

  function acceptsRelease(press, point, target, dragging) {
    if (!finite(point.x) || !finite(point.y) || target?.token !== press.token ||
        target.zone.part !== press.zone.part) return false;
    if ((target.onPortrait || target.background || target.near || press.near) &&
        (press.zone.rx !== target.zone.rx || press.zone.ry !== target.zone.ry)) return false;
    if (target.background) {
      if (press.zone.part === 'hair') return dragging;
      const dx = point.x - press.start.x;
      const outward = press.zone.part === 'left' ? -dx : press.zone.part === 'right' ? dx : 0;
      // tan(60°) bounds vertical travel relative to the outward horizontal distance.
      return dragging && outward >= threshold(press.zone) &&
        Math.abs(point.y - press.start.y) <= outward * Math.sqrt(3);
    }
    if (target.onPortrait) return dragging;
    if (!inside(target.zone, point, target.near)) return false;
    // Near hits also passed the portrait pixel check. A moving sprite can
    // carry that edge beyond the original tap area during a valid drag.
    if (dragging && target.near) return true;
    return inside(press.zone, point, press.near || target.near);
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

  // Both grids have two affine triangles per cell. Reject the entire grid
  // when any triangle folds, so the caller can retry at half strength.
  function triangulate(points, cells, width, height) {
    const stride = cells + 1;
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
            !add(points[k + stride + 1], below, right, -1)) return null;
      }
    }
    return triangles;
  }

  const api = {inside, threshold, acceptsRelease, measureStroke, triangulate};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialTouchMath = Object.freeze(api);
})();
