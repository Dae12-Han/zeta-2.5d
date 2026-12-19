(() => {
  'use strict';

  const defaults = globalThis.ZetaOfficialCheek;

  // A regular source grid maps to two affine triangles per cell. Keep the
  // perimeter fixed and reduce the displacement if a triangle would fold.
  function mesh({zone, left, top, width, height, profile}, offset) {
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
      const triangles = [];
      function triangle(p, q, r, sign) {
        const a = (q.X - p.X) / (sign * dx), b = (q.Y - p.Y) / (sign * dx);
        const c = (r.X - p.X) / (sign * dy), d = (r.Y - p.Y) / (sign * dy);
        if (a * d - b * c <= .02) return false;
        triangles.push({p, q, r, a, b, c, d});
        return true;
      }
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const k = j * (n + 1) + i;
          const right = points[k + 1], below = points[k + n + 1];
          if (!triangle(points[k], right, below, 1) ||
              !triangle(points[k + n + 2], below, right, -1)) break;
        }
      }
      if (triangles.length === 2 * n * n) return triangles;
    }
    throw new Error('Invalid cheek mesh');
  }

  function draw(effect, offset) {
    const {ctx, texture, width, height} = effect;
    const sx = ctx.canvas.width / width, sy = ctx.canvas.height / height;
    ctx.setTransform(sx, 0, 0, sy, 0, 0);
    ctx.clearRect(0, 0, width, height);
    // Adjacent antialiased edges contribute complementary alpha.
    ctx.globalCompositeOperation = 'lighter';
    for (const {p, q, r, a, b, c, d} of mesh(effect, offset)) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(p.X, p.Y);
      ctx.lineTo(q.X, q.Y);
      ctx.lineTo(r.X, r.Y);
      ctx.closePath();
      ctx.clip();
      ctx.transform(a, b, c, d, p.X - a * p.x - c * p.y, p.Y - b * p.x - d * p.y);
      ctx.drawImage(texture, 0, 0, width, height);
      ctx.restore();
    }
  }

  function compatible(image, style) {
    if (!image.complete || !image.naturalWidth || !image.isConnected ||
        style.objectFit !== 'contain' || style.opacity !== '1' || style.filter !== 'none' ||
        style.clipPath !== 'none' || style.mixBlendMode !== 'normal' ||
        !style.maskMode.split(', ').every(mode => mode === 'match-source') ||
        !style.maskSize.split(', ').every(size => size === 'auto') ||
        !style.maskPosition.split(', ').every(position => position === '0% 0%') ||
        !style.maskComposite.split(', ').every(op => op === 'add') ||
        style.backgroundImage !== 'none' || style.backgroundColor !== 'rgba(0, 0, 0, 0)') return false;
    for (const side of ['Top', 'Bottom', 'Left', 'Right']) {
      if (parseFloat(style['padding' + side]) || parseFloat(style['border' + side + 'Width'])) return false;
    }
    for (let el = image; el; el = el.parentElement) {
      const css = getComputedStyle(el);
      if (css.rotate !== 'none' || css.scale !== 'none' || css.perspective !== 'none' ||
          Number(css.zoom) !== 1) return false;
      if (css.transform === 'none') continue;
      const m = new DOMMatrixReadOnly(css.transform);
      if (!m.is2D || m.a !== 1 || m.b || m.c || m.d !== 1) return false;
    }
    return true;
  }

  function setup(view) {
    const {zone, image} = view;
    const {source} = zone;
    const style = getComputedStyle(image);
    if (!compatible(image, style) || style.maskImage !== 'none' || !(zone.faceWidth > 0)) return null;
    const rect = image.getBoundingClientRect();
    const x = Math.floor(zone.x - rect.left - zone.rx) - 1;
    const y = Math.floor(zone.y - rect.top - zone.ry) - 1;
    const width = Math.ceil(zone.x - rect.left + zone.rx) + 1 - x;
    const height = Math.ceil(zone.y - rect.top + zone.ry) + 1 - y;
    const density = Math.max(2, devicePixelRatio);
    if (x < 0 || y < 0 || x + width > rect.width || y + height > rect.height ||
        Math.max(width, height) * density > 1024) return null;
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width * density);
    canvas.height = Math.ceil(height * density);
    // Crop the already loaded sprite once. No pixel readback or second image request.
    const texture = canvas.cloneNode();
    const crop = texture.getContext('2d'), ctx = canvas.getContext('2d');
    if (!ctx || !crop) return null;
    const left = rect.left + x, top = rect.top + y;
    const sx = image.naturalWidth / source.width, sy = image.naturalHeight / source.height;
    crop.drawImage(image, (left - source.x) * sx, (top - source.y) * sy,
      width * sx, height * sy, 0, 0, texture.width, texture.height);
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'all:initial;display:block;position:absolute;left:0;top:0;pointer-events:none';
    Object.assign(canvas.style, {width: width + 'px', height: height + 'px', zIndex: style.zIndex});
    const strip = (direction, start, size) => 'linear-gradient(to ' + direction +
      ',black ' + start + 'px,transparent ' + start + 'px ' + (start + size) + 'px,black ' + (start + size) + 'px)';
    return {...view, canvas, ctx, texture, rect, x, y, width, height, left, top,
      position: style.objectPosition, mask: strip('right', x, width) + ',' + strip('bottom', y, height),
      original: image.style.maskImage, priority: image.style.getPropertyPriority('mask-image')};
  }

  function ownsMask(effect) {
    const style = effect.image.style;
    return effect.applied && style.maskImage === effect.applied &&
      style.getPropertyPriority('mask-image') === 'important';
  }

  function paint(effect, offset) {
    const {image, canvas, ctx, rect, x, y} = effect;
    const style = getComputedStyle(image);
    const box = image.getBoundingClientRect();
    if (ctx.isContextLost() || !compatible(image, style) || style.objectPosition !== effect.position ||
        box.width !== rect.width || box.height !== rect.height || style.zIndex !== canvas.style.zIndex ||
        (effect.applied ? !ownsMask(effect) || !canvas.isConnected : style.maskImage !== 'none')) return false;
    if (effect.last !== offset) draw(effect, offset);
    if (!effect.applied) image.after(canvas);
    const current = canvas.getBoundingClientRect();
    if (current.width !== effect.width || current.height !== effect.height ||
        getComputedStyle(canvas).pointerEvents !== 'none') return false;
    const dx = box.left + x - current.left, dy = box.top + y - current.top;
    if (dx || dy) {
      effect.dx = (effect.dx ?? 0) + dx;
      effect.dy = (effect.dy ?? 0) + dy;
      canvas.style.transform = 'translate(' + effect.dx + 'px, ' + effect.dy + 'px)';
    }
    if (!effect.applied) {
      image.style.setProperty('mask-image', effect.mask, 'important');
      effect.applied = image.style.maskImage;
      if (!effect.applied || style.maskImage === 'none') return false;
    }
    effect.last = offset;
    effect.painted(offset);
    return true;
  }

  function createCheekView({profile = defaults.defaultProfile, timeScale = () => 1} = {}) {
    let current;

    function reset(id) {
      const effect = current;
      if (!effect || effect.generation !== id) return;
      current = null;
      cancelAnimationFrame(effect.request);
      effect.canvas.remove();
      if (ownsMask(effect)) {
        effect.image.style.setProperty('mask-image', effect.original, effect.priority);
      }
    }

    function tick(effect) {
      if (current !== effect) return;
      try {
        if (!effect.valid()) return effect.stop();
        const offset = effect.action ?
          defaults.recover(effect.offset, effect.action, (performance.now() - effect.release) * timeScale(), profile) : effect.offset;
        if (!offset || !paint(effect, offset)) return effect.stop();
        effect.request = requestAnimationFrame(() => tick(effect));
      } catch {
        effect.stop();
      }
    }

    function prepare(view) {
      try {
        current = setup({...view, zone: defaults.reactionZone(view.zone, profile), profile});
        if (!current) return false;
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
        current.action = frame.action;
        current.release = performance.now();
      }
      if (!current.request) {
        const effect = current;
        // Start a tap after commit in this task, even on displays slower than 100 Hz.
        if (frame.action) queueMicrotask(() => tick(effect));
        else effect.request = requestAnimationFrame(() => tick(effect));
      }
      return true;
    }

    return {prepare, present, reset};
  }

  globalThis.ZetaOfficialCheekView = Object.freeze({createCheekView});
})();
