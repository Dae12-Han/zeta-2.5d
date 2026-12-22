(() => {
  'use strict';

  // Use identical rounding and texture limits for hover, preview and press.
  function surfaceBounds(zone, rect, patch, pixelRatio) {
    const x = patch ? patch.left - rect.left : Math.floor(zone.x - rect.left - zone.rx) - 1;
    const y = patch ? patch.top - rect.top : Math.floor(zone.y - rect.top - zone.ry) - 1;
    const width = patch?.width ?? Math.ceil(zone.x - rect.left + zone.rx) + 1 - x;
    const height = patch?.height ?? Math.ceil(zone.y - rect.top + zone.ry) + 1 - y;
    const extent = Math.max(width, height);
    if (extent * Math.max(2, pixelRatio) > 1024) return {issue: 'size'};
    if (!(extent > 0) || x < 0 || y < 0 || x + width > rect.width || y + height > rect.height) {
      return {issue: 'bounds'};
    }
    return {x, y, width, height, extent};
  }

  const snap = (value, pixelRatio) => Math.round(value * pixelRatio) / pixelRatio;

  // Browser zoom can round the measured CSS size to a nearby layout unit.
  const sameLayout = (actual, expected) => Math.abs(actual - expected) <= 1 / 16;

  function surfacePlacement({left, top, currentLeft, currentTop, shift, x, y, width, height, dx, dy,
    bounds, pixelRatio}) {
    // Chromium rounds layout before applying translations. Align the mask
    // and its replacement to the same device pixels, including during motion.
    const {tx, ty, parentX, parentY} = shift;
    const originX = Math.round(left - tx) + tx, originY = Math.round(top - ty) + ty;
    const patchLeft = snap(originX + x, pixelRatio), patchTop = snap(originY + y, pixelRatio);
    const maskWidth = snap(width, pixelRatio), maskHeight = snap(height, pixelRatio);
    const insets = [bounds.top - patchTop, patchLeft + maskWidth - bounds.right,
      patchTop + maskHeight - bounds.bottom, bounds.left - patchLeft].map(value => Math.max(0, value));
    return {
      dx: patchLeft - Math.round(currentLeft - dx - parentX) - parentX,
      dy: patchTop - Math.round(currentTop - dy - parentY) - parentY,
      insets, maskX: patchLeft - originX, maskY: patchTop - originY, maskWidth, maskHeight
    };
  }

  const api = {surfaceBounds, snap, sameLayout, surfacePlacement};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialTouchSurfaceLayout = Object.freeze(api);
})();
