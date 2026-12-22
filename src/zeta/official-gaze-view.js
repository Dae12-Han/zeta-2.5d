(() => {
  'use strict';
  const {direction, shift} = globalThis.ZetaOfficialGaze;
  const {placement} = globalThis.ZetaOfficialHoverPolicy;
  const {openSurface, inUse} = globalThis.ZetaOfficialTouchSurface;

  function eyePatch(eyes, source, scale) {
    const points = eyes.flatMap(eye => eye.outline);
    const xs = points.map(p => source.x + scale * p.x);
    const ys = points.map(p => source.y + scale * p.y);
    const left = Math.floor(Math.min(...xs)) - 2, top = Math.floor(Math.min(...ys)) - 2;
    const width = Math.ceil(Math.max(...xs)) + 2 - left;
    const height = Math.ceil(Math.max(...ys)) + 2 - top;
    return {left, top, width, height};
  }

  // A clipped foreground layer can cover the edge of an eye but miss its
  // centre. Bound the number of hit tests independently of the bitmap size.
  function eyeProbes(eyes, source, scale) {
    const probes = [];
    for (const {center, outline} of eyes) {
      let left = center, right = center, top = center, bottom = center;
      for (const p of outline) {
        if (p.x < left.x) left = p;
        if (p.x > right.x) right = p;
        if (p.y < top.y) top = p;
        if (p.y > bottom.y) bottom = p;
      }
      for (const p of [center, left, right, top, bottom]) {
        probes.push({x: source.x + scale * p.x, y: source.y + scale * p.y});
      }
    }
    return probes;
  }

  function open(image, face, patch, source, scale) {
    const surface = openSurface({image, zone: {source, faceWidth: face.faceWidth * scale},
      patch, overlay: true});
    if (surface) surface.ctx.canvas.dataset.zetaGaze = '';
    return surface;
  }

  function draw({ctx, texture, width, height, left, top}, eyes, aim, source, scale) {
    ctx.resetTransform();
    ctx.clearRect(0, 0, texture.width, texture.height);
    ctx.scale(texture.width / width, texture.height / height);
    ctx.translate(source.x - left, source.y - top);
    ctx.scale(scale, scale);
    for (const eye of eyes) {
      const delta = shift(eye, aim);
      ctx.save();
      ctx.beginPath();
      for (const p of eye.outline) ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.clip();
      // Fade displacement at the iris perimeter using nested, translated crops.
      for (let i = 1; i <= 6; i++) {
        const weight = i / 6;
        ctx.beginPath();
        ctx.arc(eye.center.x + delta.x * .5, eye.center.y + delta.y * .5,
          eye.radius * (2.1 - weight), 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(texture, (left - source.x) / scale + delta.x * weight,
          (top - source.y) / scale + delta.y * weight, width / scale, height / scale);
      }
      ctx.restore();
    }
  }

  function createGaze({captureScene}) {
    let current = null;

    function reset() {
      const old = current;
      current = null;
      old?.watch.cancel();
      old?.surface?.dispose();
    }

    function move(actors, point, pointedActor) {
      if (current?.scene.pointed && pointedActor(point)?.token !== current.actor.token) reset();
      if (current) {
        current.point = point;
        return;
      }
      if (!actors.some(actor => actor.face && actor.eyes !== null)) return;
      let waiting = false;
      const scene = captureScene(() => {
        const target = pointedActor(point);
        waiting = !!target?.waiting;
        return actors.find(actor => actor.token === target?.token);
      });
      if (!scene) return;
      const {sprite, dialogueId} = scene.identity;
      const actor = actors.find(a => a.imageId === sprite.imageId && a.url === sprite.url &&
        a.name === sprite.name && a.dialogueId === dialogueId);
      if (!actor?.face || (!waiting && actor.eyes === null)) return;
      current = {actor, scene, point, pointedActor, waiting, actors, watch: scene.watch(reset), aim: {x: 0, y: 0}};
    }

    function paint(requestEyes, exposed) {
      if (!current) return false;
      const state = current;
      const {actor: {image, face, eyes, url}, watch, point, aim} = state;
      try {
        if (!watch.valid() || !state.scene.editorCurrent() ||
            !image.complete || (image.currentSrc || image.src) !== url ||
            image.naturalWidth !== face.width ||
            image.naturalHeight !== face.height || document.hidden) return reset();
        // A layout change can move the portrait off a stationary pointer.
        if (state.scene.pointed) {
          const target = state.pointedActor(point);
          if (state.waiting) {
            if (target?.waiting) return false;
            // Re-select only after the watched scene and editor survived the
            // wait. A press, edit, leave or scene change discards this point.
            reset();
            if (target) move(state.actors, point, state.pointedActor);
            return !!current;
          }
          if (target?.waiting || target?.token !== state.actor.token) return reset();
        }
        if (eyes === null) return reset();
        if (eyes === undefined) {
          requestEyes(state.actor, state.scene);
          return false;
        }
        // A recovering stroke still owns the surface. Its disposal removes
        // the canvas, waking the hover observer with this last point intact.
        if (!state.surface && inUse(image)) return false;
        const {left, top, width, height} = image.getBoundingClientRect();
        const {source, scale} = placement({width: face.width, height: face.height},
          {left, top, width, height}, getComputedStyle(image).objectPosition);
        if (!(scale > 0) || !Number.isFinite(source.x + source.y)) return reset();
        const patch = eyePatch(eyes, source, scale);
        const visible = exposed(image, patch, eyeProbes(eyes, source, scale));
        if (visible === undefined && !state.surface) return false;
        if (!visible) return reset();
        const target = direction(eyes, {
          x: (point.x - source.x) / scale, y: (point.y - source.y) / scale
        });
        const now = performance.now();
        const blend = 1 - Math.exp(-Math.min(64, now - (state.time ?? now - 16)) / 42);
        state.time = now;
        const moving = Math.hypot(target.x - aim.x, target.y - aim.y) > .01;
        aim.x += (target.x - aim.x) * (moving ? blend : 1);
        aim.y += (target.y - aim.y) * (moving ? blend : 1);
        if (!moving && !aim.x && !aim.y) return reset();
        if (!state.surface) {
          state.source = source;
          state.surface = open(image, face, patch, source, scale);
        }
        if (!state.surface || !state.surface.offset()) return reset();
        draw(state.surface, eyes, aim, state.source, scale);
        if (!state.surface.publish()) return reset();
        return moving;
      } catch {
        reset();
        return false;
      }
    }

    return {move, paint, reset};
  }

  globalThis.ZetaOfficialGazeView = Object.freeze({createGaze});
})();
