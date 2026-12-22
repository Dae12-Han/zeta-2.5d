(() => {
  'use strict';

  const {placeFace, issue, snapshot, clamp, fits, clampCenter} =
    typeof module === 'object' && module.exports
      ? require('./official-calibration-geometry.js') : globalThis.ZetaOfficialCalibrationGeometry;

  function createCalibration({size, face, valid, save, placementIssue = () => null}) {
    const source = face && face.width === size.width && face.height === size.height ? face : null;
    let draft = source && issue(source) !== 'invalid' ? snapshot(source) : null;
    // A clipped outline can prevent a preview without invalidating the forehead.
    // Only a known manual estimate may be replaced on redraw.
    const protectedTop = !draft?.estimatedFaceTop && Number.isFinite(source?.faceTop)
      ? clamp(source.faceTop, 0, size.height) : undefined;
    let closed = false, saving = false;

    function canEdit() {
      return !closed && !saving && valid();
    }

    function move(part, point, origin) {
      if (!canEdit() || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
      const zone = draft?.zones.find(z => z.part === part);
      if (!zone) return;
      const start = origin ?? zone;
      zone.x = clampCenter(point.x, start.x, zone.rx, size.width);
      zone.y = clampCenter(point.y, start.y, zone.ry, size.height);
    }

    function resize(part, rx, ry) {
      if (!draft || !canEdit() || !fits(rx, size.width / 2) || !fits(ry, size.height / 2) ||
          rx === 0 || ry === 0) return;
      const zone = draft.zones.find(z => z.part === part);
      if (zone) Object.assign(zone, {rx, ry});
    }

    function moveBoundary(y) {
      if (!draft || !Number.isFinite(y) || !canEdit()) return;
      draft.faceTop = clamp(y, 0, size.height);
    }

    function currentIssue() {
      if (!draft && protectedTop === 0) return 'noHairSpace';
      return issue(draft) || placementIssue(draft);
    }

    async function apply() {
      if (!canEdit() || currentIssue()) return null;
      saving = true;
      const result = snapshot(draft);
      try {
        await save(snapshot(result));
      } finally {
        saving = false;
      }
      if (!canEdit()) return null;
      closed = true;
      return result;
    }

    return {
      get face() { return draft && snapshot(draft); },
      get issue() { return currentIssue(); },
      get saving() { return saving; },
      draw(a, b) {
        if (!canEdit()) return false;
        const next = placeFace(size, a, b, protectedTop);
        if (next) draft = next;
        return Boolean(next);
      },
      move, resize, moveBoundary, apply,
      cancel() { closed = true; draft = null; }
    };
  }

  const api = {createCalibration};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialCalibration = Object.freeze(api);
})();
