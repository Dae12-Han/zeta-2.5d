(() => {
  'use strict';

  // The view measures controls in left-to-right order once for both button sizes.
  function toggleSlot(obstacles, {width, height}, viewport) {
    const edge = 10;
    const limit = viewport.width - edge;
    const tops = new Set([edge]);
    for (const box of obstacles) {
      if (box.bottom >= edge && box.bottom + height <= viewport.height) {
        tops.add(Math.ceil(box.bottom));
      }
    }

    for (const top of [...tops].sort((a, b) => a - b)) {
      if (top + height > viewport.height) break;
      const gaps = [];
      let left = edge;
      for (const box of obstacles) {
        if (box.bottom <= top || box.top >= top + height || box.right <= left) continue;
        const right = Math.min(box.left, limit);
        if (right - left >= width) gaps.push({left, right});
        left = Math.max(left, box.right);
      }
      if (limit - left >= width) gaps.push({left, right: limit});
      if (!gaps.length) continue;

      // Prefer the original corners, then center the button in the widest gap.
      if (gaps.at(-1).right === limit) return {top, right: edge};
      if (gaps[0].left === edge) return {top, right: limit - width};
      const gap = gaps.reduce((a, b) => a.right - a.left >= b.right - b.left ? a : b);
      return {top, right: viewport.width - (gap.left + gap.right + width) / 2};
    }
    return null;
  }

  const api = {toggleSlot};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialToggleLayout = Object.freeze(api);
})();
