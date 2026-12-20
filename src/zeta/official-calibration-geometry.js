(() => {
  'use strict';

  const parts = ['hair', 'left', 'right'];
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  const fits = (n, limit) => Number.isFinite(n) && n >= 0 && n <= limit;

  function validRadii({width, height}, rx, ry) {
    return fits(rx, width / 2) && fits(ry, height / 2) && rx > 0 && ry > 0;
  }

  // A resize may leave a preview across an edge. Allow returning to the
  // press point without letting the drag increase the original overhang.
  function clampCenter(value, initial, radius, limit) {
    if (!fits(initial, limit)) return clamp(value, radius, limit - radius);
    return clamp(value, Math.min(initial, radius), Math.max(initial, limit - radius));
  }

  function placeFace({width, height}, a, b, protectedTop) {
    if (![a, b].every(p => fits(p?.x, width) && fits(p?.y, height))) return null;
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    const w = Math.abs(a.x - b.x), h = Math.abs(a.y - b.y);
    if (!w || !h) return null;
    const zone = (part, cx, cy, rx, ry) => ({
      part, x: x + cx * w, y: y + cy * h, rx: rx * w, ry: ry * h
    });
    const faceTop = Math.min(protectedTop ?? height, y + h * .30);
    const hair = zone('hair', .50, .13, .35, .11);
    // Redrawing alone cannot lower a detected boundary. Only an explicit edit can.
    // Fit only the hair into the visible strip, leaving clearance on both sides.
    if (hair.y + hair.ry >= faceTop && y < faceTop) {
      hair.y = (y + faceTop) / 2;
      hair.ry = Math.min(hair.ry, (faceTop - y) / 4);
    }
    return {
      width, height, faceWidth: w, faceTop,
      ...(protectedTop === undefined ? {estimatedFaceTop: true} : {}),
      zones: [hair, zone('left', .23, .65, .13, .10),
        zone('right', .77, .65, .13, .10)]
    };
  }

  // Find the point on the first filled ellipse nearest the second centre
  // in the second ellipse's unit-circle coordinates. Tangency is ambiguous too.
  function overlaps(a, b) {
    const x = Math.abs(a.x - b.x) / b.rx, y = Math.abs(a.y - b.y) / b.ry;
    const rx = a.rx / b.rx, ry = a.ry / b.ry;
    if (x > rx + 1 || y > ry + 1) return false;
    if (Math.hypot(x / rx, y / ry) <= 1) return true;
    let low = 0, high = x * rx + y * ry;
    for (let i = 0; i < 60; i++) {
      const t = (low + high) / 2;
      if (Math.hypot(x * rx / (rx * rx + t), y * ry / (ry * ry + t)) > 1) low = t;
      else high = t;
    }
    return Math.hypot(x * low / (rx * rx + low), y * low / (ry * ry + low)) <= 1 + 1e-10;
  }

  function issue(face) {
    if (!face) return 'empty';
    const {width, height, zones, faceWidth, faceTop} = face;
    if (![width, height].every(n => Number.isSafeInteger(n) && n > 0) ||
        (face.estimatedFaceTop !== undefined && typeof face.estimatedFaceTop !== 'boolean') ||
        !fits(faceWidth, width) || !faceWidth || !fits(faceTop, height) ||
        !Array.isArray(zones) || zones.length !== parts.length ||
        !parts.every((part, i) => zones[i]?.part === part)) return 'invalid';
    for (const {x, y, rx, ry} of zones) {
      if (!Number.isFinite(x) || !Number.isFinite(y) || !validRadii(face, rx, ry)) return 'invalid';
    }
    if (faceTop === 0) return 'noHairSpace';
    if (zones[0].ry * 2 >= faceTop) return 'redraw';
    if (zones.some(({x, y, rx, ry}) =>
      x <= rx || x >= width - rx || y <= ry || y >= height - ry)) return 'bounds';
    if (zones.some((z, i) => zones.slice(i + 1).some(other => overlaps(z, other)))) return 'overlap';
    // Touch patches need clearance on every side, including above the face.
    if (zones[0].y + zones[0].ry >= faceTop) return 'hair';
    return null;
  }

  // Whitelist geometry. Jaw offsets from the previous hit centre are no longer valid.
  function snapshot({width, height, faceWidth, faceTop, estimatedFaceTop, zones}) {
    return {width, height, faceWidth, faceTop,
      ...(estimatedFaceTop ? {estimatedFaceTop: true} : {}),
      zones: zones.map(({part, x, y, rx, ry}) => ({part, x, y, rx, ry}))};
  }

  const api = {clamp, clampCenter, validRadii, placeFace, issue, snapshot};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialCalibrationGeometry = Object.freeze(api);
})();
