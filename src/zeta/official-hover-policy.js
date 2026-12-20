(() => {
  'use strict';

  const {inside} = typeof module === 'object' && module.exports
    ? require('./official-touch-math.js') : globalThis.ZetaOfficialTouchMath;

  function offset(value, space) {
    return value.endsWith('%') ? space * parseFloat(value) / 100 : parseFloat(value);
  }

  // The detector and storage use bitmap pixels. With srcset, drawImage and the editor
  // use density-corrected natural dimensions. Jaw offsets are already relative.
  function scaleFace(face, {width, height}) {
    if (!face || (width === face.width && height === face.height)) return face;
    const sx = width / face.width, sy = height / face.height;
    return {...face, width, height, faceWidth: face.faceWidth * sx, faceTop: face.faceTop * sy,
      zones: face.zones.map(z => ({...z, x: z.x * sx, y: z.y * sy, rx: z.rx * sx, ry: z.ry * sy}))};
  }

  function project(face, rect, position = '50% 50%') {
    const scale = Math.min(rect.width / face.width, rect.height / face.height);
    const width = face.width * scale;
    const height = face.height * scale;
    const [px, py] = position.split(' ');
    const x = rect.left + offset(px, rect.width - width);
    const y = rect.top + offset(py, rect.height - height);
    const source = {x, y, width, height};
    return face.zones.map(zone => ({
      ...zone,
      x: x + zone.x * scale,
      y: y + zone.y * scale,
      rx: zone.rx * scale,
      ry: zone.ry * scale,
      source,
      faceWidth: face.faceWidth * scale,
      ...(zone.part === 'hair' ? {faceTop: y + face.faceTop * scale} : {})
    }));
  }

  // Count overlaps across all actors, including multiple zones on the same actor.
  function pickUnique(candidates, point) {
    let match = null;
    for (const {actor, zones} of candidates) {
      for (const zone of zones) {
        if (!inside(zone, point)) continue;
        if (match) return null;
        match = {actor, zone};
      }
    }
    return match;
  }

  const api = {scaleFace, project, pickUnique};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialHoverPolicy = Object.freeze(api);
})();
