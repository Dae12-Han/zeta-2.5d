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

  // The same bitmap can appear at multiple densities in a single scene.
  // Keep eye landmarks separate from editable and persisted touch zones.
  function scaleEyes(eyes, bitmap, {width, height}) {
    if (!eyes || (bitmap.width === width && bitmap.height === height)) return eyes;
    const sx = width / bitmap.width, sy = height / bitmap.height;
    // Each natural dimension is truncated independently. A single scale
    // must fit both intervals before rounding, even on a tall portrait.
    const scale = Math.max(sx, sy);
    if (scale >= (width + 1) / bitmap.width || scale >= (height + 1) / bitmap.height) return null;
    const point = p => ({x: p.x * sx, y: p.y * sy});
    return eyes.map(({center, radius, outline}) => ({
      center: point(center), radius: radius * Math.min(sx, sy), outline: outline.map(point)
    }));
  }

  function placement(face, rect, position = '50% 50%') {
    const scale = Math.min(rect.width / face.width, rect.height / face.height);
    const width = face.width * scale;
    const height = face.height * scale;
    const [px, py] = position.split(' ');
    const x = rect.left + offset(px, rect.width - width);
    const y = rect.top + offset(py, rect.height - height);
    return {scale, source: {x, y, width, height}};
  }

  function project(face, rect, position) {
    const {scale, source} = placement(face, rect, position);
    const {x, y} = source;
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
  function pickUnique(candidates, point, near = false) {
    let match = null;
    for (const {actor, zones} of candidates) {
      for (const zone of zones) {
        if (!inside(zone, point, near)) continue;
        if (match || !actor) return null;
        match = {actor, zone};
      }
    }
    return match;
  }

  function covers(coverage, source, point) {
    const u = (point.x - source.x) / source.width, v = (point.y - source.y) / source.height;
    if (!(u >= 0 && u < 1 && v >= 0 && v < 1)) return false;
    if (!coverage) return null;
    const {bits, cols, rows} = coverage;
    const i = Math.floor(v * rows) * cols + Math.floor(u * cols);
    return Boolean(bits[i >> 3] & (1 << (i & 7)));
  }

  // An ambiguous zone hit is not empty space.
  function pickPortrait(candidates, point, pressed) {
    let match = null;
    for (const {actor, zones, source, coverage} of candidates) {
      if (zones.some(zone => inside(zone, point))) return null;
      const covered = covers(coverage, source, point);
      if (covered === false) continue;
      if (!covered || !actor || actor !== pressed.token) return null;
      const zone = zones.find(z => z.part === pressed.zone.part);
      if (zone) match = {actor, zone};
    }
    return match;
  }

  function pickTouch(candidates, point, pressed) {
    const direct = pickUnique(candidates, point);
    if (direct) return {match: direct};
    const nearby = pickUnique(candidates, point, true);
    if (!nearby && !pressed) return {};
    // An extended start needs the same pixel proof as a distant release.
    // A drag already in progress remains owned by its original part.
    const owner = pressed ?? {token: nearby.actor, zone: nearby.zone};
    const hit = pickPortrait(candidates, point, owner);
    if (!hit) {
      const waiting = candidates.find(({hasFace, coverage, source}) =>
        hasFace && coverage === undefined && covers(coverage, source, point) === null);
      // Only a release can use transparent space. Unknown coverage and
      // overlapping hit zones must never become a background shortcut.
      const background = !!pressed &&
        candidates.every(({coverage, zones, source}) =>
          covers(coverage, source, point) === false && !zones.some(zone => inside(zone, point)));
      return {waiting: waiting?.actor, background};
    }
    return {match: hit.zone === nearby?.zone ? {...hit, near: true} : {...hit, onPortrait: true}};
  }

  const api = {scaleFace, scaleEyes, placement, project, pickUnique, pickPortrait, pickTouch};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialHoverPolicy = Object.freeze(api);
})();
