(() => {
  'use strict';

  const {hairPatch, hairField, hairMesh, blendHair, recoverHair, hairTiming} =
    typeof module === 'object' && module.exports ? require('./official-hair.js') : globalThis.ZetaOfficialHair;

  // Clip at physical pixel centers. Adjacent triangles share a half-open edge,
  // so translucent hair never receives two blends or a transparent seam.
  function clipTriangle(ctx, points) {
    const first = value => Math.ceil(value - .5);
    const ys = points.map(p => p.y);
    const end = first(Math.max(...ys));
    ctx.beginPath();
    for (let row = first(Math.min(...ys)); row < end; row++) {
      const y = row + .5;
      let left = Infinity, right = -Infinity;
      for (let i = 0; i < 3; i++) {
        const p = points[i], q = points[(i + 1) % 3];
        if ((p.y > y) === (q.y > y)) continue;
        const x = p.x + (q.x - p.x) * ((y - p.y) / (q.y - p.y));
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
      if (first(right) > first(left)) ctx.rect(first(left), row, first(right) - first(left), 1);
    }
    ctx.clip();
  }

  function drawHairPatch({ctx, texture}, patch, mesh) {
    const {width, height} = ctx.canvas;
    const sx = width / patch.width, sy = height / patch.height;
    const destination = ({X, Y}) => ({x: (X + patch.cx) * sx, y: (Y + patch.cy) * sy});
    ctx.resetTransform();
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(texture, 0, 0);
    // Leave the padding and every stationary triangle exactly as cropped.
    for (const {p, q, r, a, b, c, d} of mesh.triangles) {
      if ([p, q, r].every(v => v.x === v.X && v.y === v.Y)) continue;
      const x = p.x + patch.cx, y = p.y + patch.cy;
      const origin = destination(p);
      ctx.save();
      try {
        clipTriangle(ctx, [origin, destination(q), destination(r)]);
        ctx.clearRect(0, 0, width, height);
        ctx.setTransform(a, b * sy / sx, c * sx / sy, d,
          origin.x - sx * (a * x + c * y), origin.y - sy * (b * x + d * y));
        ctx.drawImage(texture, 0, 0);
      } finally {
        ctx.restore();
      }
    }
  }

  function deadline(ms, fn) {
    const timer = setTimeout(fn, ms);
    return () => clearTimeout(timer);
  }

  // The injected compositor owns image identity, layer checks, one immutable
  // crop and mask cleanup. offset() reports translation since opening or null.
  function createHairView({
    openSurface, draw = drawHairPatch, after = deadline, now = () => performance.now(),
    request = fn => requestAnimationFrame(fn), cancel = id => cancelAnimationFrame(id)
  }) {
    let current = null;

    function reset(generation) {
      if (current?.generation !== generation) return;
      const effect = current;
      current = null;
      // A failed cancellation must not leave the original image masked.
      try {
        effect.clearDeadline?.();
      } finally {
        try {
          if (effect.request != null) cancel(effect.request);
        } finally {
          effect.surface.dispose();
        }
      }
    }

    function schedule(effect) {
      if (effect.request == null && current === effect) {
        effect.request = request(() => tick(effect));
      }
    }

    function firstReturn({frame, dragPainted}) {
      return !dragPainted && frame && frame.phase !== 'tap' && !frame.delta.x && !frame.delta.y;
    }

    function visibleStroke({surface, patch}, field, progress = 1) {
      const {canvas} = surface.ctx;
      const sx = canvas.width / patch.width, sy = canvas.height / patch.height;
      return field.some(v => Math.hypot(v.x * sx, v.y * sy) * progress >= .25);
    }

    function pose(effect, offset, residual) {
      const {zone, frame} = effect;
      const {point, delta, peakPoint, phase} = frame;
      const brush = {...zone, x: zone.x + offset.x, y: zone.y + offset.y};
      // Release is the last opportunity to show a pending, nearly completed return.
      if (firstReturn(effect) || (phase === 'release' && effect.carry &&
          !visibleStroke(effect, hairField(brush, point, delta)))) {
        return hairField(brush, peakPoint,
          {x: peakPoint.x - point.x + delta.x, y: peakPoint.y - point.y + delta.y}, false, residual);
      }
      return hairField(brush, point, delta, phase === 'tap', residual);
    }

    function nextFrame(effect, offset, time) {
      const {frame, zone, carry, last} = effect;
      if (effect.release != null) {
        if (!effect.origin) {
          // Never replay a previously painted extreme on release.
          const residual = carry && effect.release - effect.start < hairTiming.blend ? last : null;
          effect.origin = effect.dragPainted ? last : hairMesh(zone, pose(effect, offset, residual))?.field;
          if (!effect.origin) return null;
        }
        const field = recoverHair(effect.origin, time - effect.release, frame.phase === 'tap');
        return field && {field};
      }
      const from = effect.blendStart ?? effect.start;
      const elapsed = time - from, duration = effect.start + hairTiming.blend - from;
      const returned = firstReturn(effect);
      const target = frame && !returned ? pose(effect, offset) : null;
      // The old field can finish fading before the new stroke becomes visible.
      const deferStroke = carry != null && target != null && !effect.dragPainted &&
        !visibleStroke(effect, target, Math.min(1, elapsed / duration));
      const to = target && !deferStroke ? target : hairField(zone, zone, {x: 0, y: 0});
      const field = blendHair(carry, to, elapsed, duration);
      return {field: returned ? pose(effect, offset, field) : field, deferStroke};
    }

    function validOffset(offset) {
      return offset && Number.isFinite(offset.x) && Number.isFinite(offset.y);
    }

    function paint(effect, {field, deferStroke = false}, offset) {
      const {zone, surface, patch} = effect;
      const mesh = hairMesh(zone, field);
      if (!mesh || surface.ctx.isContextLost()) return false;
      draw(surface, patch, mesh);
      if (current !== effect || !surface.publish(offset) || current !== effect) return false;
      effect.x = offset.x;
      effect.y = offset.y;
      effect.last = mesh.field;
      effect.painted(mesh.field, {deferStroke});
      return true;
    }

    function tick(effect) {
      if (current !== effect) return;
      effect.request = null;
      try {
        if (!effect.valid() || current !== effect) return effect.stop();
        const offset = effect.surface.offset();
        if (!validOffset(offset) || effect.surface.ctx.isContextLost()) return effect.stop();
        const time = now();
        const moved = offset.x !== effect.x || offset.y !== effect.y;
        const frame = effect.frame;
        if ((frame || effect.carry) && (moved || frame !== effect.drawn || effect.release != null)) {
          const next = nextFrame(effect, offset, time);
          if (!next || !paint(effect, next, offset)) return effect.stop();
          const blending = effect.carry && time - effect.start < hairTiming.blend;
          const returned = firstReturn(effect);
          if (frame?.phase === 'drag' && !next.deferStroke) {
            effect.dragPainted = true;
            if (blending) {
              // Continue from the published mesh until the original blend deadline.
              // A one-frame peak on previously still hair must not linger.
              effect.carry = returned ? effect.carry.map((v, i) =>
                v.x || v.y ? effect.last[i] : v) : effect.last;
              effect.blendStart = time;
            }
          }
          effect.drawn = blending || returned ? null : frame;
        }
        schedule(effect);
      } catch {
        effect.stop();
      }
    }

    function prepare(view) {
      if (current) return false;
      const patch = hairPatch(view.zone);
      if (!patch || Math.max(patch.width, patch.height) > 1024) return false;
      const surface = openSurface({token: view.token, generation: view.generation, zone: view.zone, patch});
      if (!surface) return false;
      const effect = {...view, surface, patch, drawn: null};
      current = effect;
      try {
        effect.start = now();
        // A completed round trip can still own a surface but has nothing to blend.
        if (!effect.carry?.some(v => v.x || v.y)) effect.carry = null;
        const canvas = surface.ctx?.canvas;
        if (!canvas || !canvas.width || !canvas.height || Math.max(canvas.width, canvas.height) > 1024 ||
            surface.ctx.isContextLost() || surface.texture?.width !== canvas.width ||
            surface.texture.height !== canvas.height || !view.valid()) return false;
        // Replace the old patch in this task, before the browser can show a gap.
        const offset = surface.offset();
        if (!validOffset(offset) || (effect.carry && !paint(effect, {field: effect.carry}, offset))) return false;
        schedule(effect);
        return current === effect;
      } finally {
        if (current === effect && effect.request == null) reset(view.generation);
      }
    }

    function present(frame) {
      if (!current || frame.generation !== current.generation || current.release != null) return false;
      const effect = current;
      effect.frame = frame;
      if (frame.phase !== 'drag') {
        const time = now();
        effect.release = frame.releasedAt ?? time;
        const remaining = hairTiming[frame.phase] - (time - effect.release);
        if (remaining <= 0) return false;
        // A slow or suspended animation loop must not own the patch indefinitely.
        effect.clearDeadline = after(Math.ceil(remaining), () => {
          if (current === effect) effect.stop();
        });
      }
      return true;
    }

    return {prepare, present, reset, now};
  }

  const api = {createHairView};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialHairView = Object.freeze(api);
})();
