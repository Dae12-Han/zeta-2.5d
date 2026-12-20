(() => {
  'use strict';
  const clamp = n => Math.max(-1, Math.min(1, n));

  function direction(eyes, point) {
    const [a, b] = eyes.map(eye => eye.center);
    const gap = Math.hypot(a.x - b.x, a.y - b.y);
    return {
      x: clamp((point.x - (a.x + b.x) / 2) / (gap * 1.5)),
      y: clamp((point.y - (a.y + b.y) / 2) / (gap * 1.5))
    };
  }

  // Stop before the first intersection between the iris centre's path and a lid.
  function shift({center, radius, outline}, aim) {
    const x = aim.x * radius * .48, y = aim.y * radius * .28;
    let limit = 1;
    for (const [i, p] of outline.entries()) {
      const q = outline[(i + 1) % outline.length];
      const dx = q.x - p.x, dy = q.y - p.y;
      const cross = x * dy - y * dx;
      if (!cross) continue;
      const u = p.x - center.x, v = p.y - center.y;
      const t = (u * dy - v * dx) / cross;
      const s = (u * y - v * x) / cross;
      if (t >= 0 && s >= 0 && s <= 1) limit = Math.min(limit, t * .9);
    }
    return {x: x * limit, y: y * limit};
  }

  const api = {direction, shift};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialGaze = Object.freeze(api);
})();
