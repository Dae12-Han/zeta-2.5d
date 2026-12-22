(() => {
  'use strict';

  const {triangulate} = globalThis.ZetaOfficialTouchMath;
  const defaults = globalThis.ZetaOfficialCheek;
  const {drawTriangles, surfaceReady} = globalThis.ZetaOfficialTouchSurface;

  // A regular source grid maps to two affine triangles per cell. Keep the
  // perimeter fixed and reduce the displacement if a triangle would fold.
  function mesh({zone, surface, profile}, offset) {
    const {left, top, width, height} = surface;
    const n = zone.fixed ? 14 : 10;
    const dx = width / n, dy = height / n;
    // Bound coverage rounding at shared triangle edges in Chromium's software
    // rasterizer. Keep stationary points and the perimeter exactly in place.
    const vertex = (start, delta) => delta ? Math.round((start + delta) * 8) / 8 : start;
    for (let strength = 1; strength >= .0625; strength /= 2) {
      const points = [];
      for (let j = 0; j <= n; j++) {
        for (let i = 0; i <= n; i++) {
          const x = i * dx, y = j * dy;
          const u = left + x - zone.x, v = top + y - zone.y;
          const weight = strength * defaults.falloff(zone, u, v, profile);
          points.push({x, y, X: vertex(x, weight * (offset.x - offset.pinch * u)),
            Y: vertex(y, weight * (offset.y - offset.pinch * v))});
        }
      }
      const triangles = triangulate(points, n, dx, dy);
      if (triangles) return triangles;
    }
    throw new Error('Invalid cheek mesh');
  }

  function createCheekView({openSurface, onPull, profile = defaults.defaultProfile, timeScale = () => 1}) {
    let current;

    function reset(id) {
      const effect = current;
      if (!effect || effect.generation !== id) return;
      current = null;
      onPull?.(null);
      try {
        cancelAnimationFrame(effect.request);
      } finally {
        effect.surface.dispose();
      }
    }

    function tick(effect) {
      if (current !== effect) return;
      try {
        if (!effect.valid()) return effect.stop();
        const offset = effect.action ?
          defaults.recover(effect.offset, effect.action, (performance.now() - effect.release) * timeScale(), profile) : effect.offset;
        if (!offset) return effect.stop();
        if (effect.last !== offset) drawTriangles(effect.surface, mesh(effect, offset));
        if (!effect.surface.publish()) return effect.stop();
        effect.last = offset;
        effect.painted(offset);
        effect.request = requestAnimationFrame(() => tick(effect));
      } catch {
        effect.stop();
      }
    }

    function prepare(view) {
      try {
        const zone = defaults.reactionZone(view.zone, profile);
        const surface = openSurface({token: view.token, zone});
        if (!surface) return false;
        current = {...view, zone, profile, surface};
        if (view.carry) {
          current.offset = view.carry;
          tick(current);
        }
        return !!current;
      } catch {
        return false;
      }
    }

    function present(frame) {
      if (!current || current.generation !== frame.generation) return false;
      current.offset = defaults.pose(frame, current.carry, profile);
      if (frame.action) {
        // The cursor is released immediately, while the cheek springs back.
        onPull?.(null);
        current.action = frame.action;
        current.release = performance.now();
      } else if (frame.dragging) {
        // Keep the grip at the displaced cheek even after the pull reaches its limit.
        onPull?.(frame.token, frame.zone.part, current.offset.x - frame.dx, current.offset.y - frame.dy);
      }
      if (!current.request) {
        const effect = current;
        // Start a tap after commit in this task, even on displays slower than 100 Hz.
        if (frame.action) queueMicrotask(() => tick(effect));
        else effect.request = requestAnimationFrame(() => tick(effect));
      }
      return true;
    }

    function canRelease(generation) {
      return current?.generation === generation && surfaceReady(current.surface);
    }

    return {prepare, present, canRelease, reset};
  }

  globalThis.ZetaOfficialCheekView = Object.freeze({createCheekView});
})();
