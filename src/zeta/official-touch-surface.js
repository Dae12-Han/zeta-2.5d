(() => {
  'use strict';

  const {surfaceBounds: measureSurfaceBounds, snap, sameLayout, surfacePlacement} =
    typeof module === 'object' && module.exports
      ? require('./official-touch-surface-layout.js') : globalThis.ZetaOfficialTouchSurfaceLayout;

  const owners = new WeakMap();
  // Chrome 116–119 exposes only prefixed masks and calls additive
  // composition "source-over". Use the same property for paint and cleanup.
  const legacyMask = !globalThis.CSS?.supports('mask-mode', 'match-source');
  const maskImage = legacyMask ? '-webkit-mask-image' : 'mask-image';
  const maskComposite = legacyMask ? '-webkit-mask-composite' : 'mask-composite';

  function defaultMask(style) {
    const size = legacyMask ? style.webkitMaskSize : style.maskSize;
    const position = legacyMask ? style.webkitMaskPosition : style.maskPosition;
    const composite = legacyMask ? style.webkitMaskComposite : style.maskComposite;
    return (legacyMask || style.maskMode.split(', ').every(mode => mode === 'match-source')) &&
      size.split(', ').every(value => value === 'auto') &&
      position.split(', ').every(value => value === '0% 0%') &&
      composite.split(', ').every(value => value === (legacyMask ? 'source-over' : 'add'));
  }

  function drawTriangles(effect, triangles) {
    const {ctx, texture, width, height} = effect;
    const sx = ctx.canvas.width / width, sy = ctx.canvas.height / height;
    ctx.setTransform(sx, 0, 0, sy, 0, 0);
    ctx.clearRect(0, 0, width, height);
    // Adjacent antialiased edges contribute complementary alpha.
    ctx.globalCompositeOperation = 'lighter';
    for (const {p, q, r, a, b, c, d} of triangles) {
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

  function drawPixelAligned({ctx, texture}, patch, mesh) {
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

  // Official portraits blend inside an isolated stack. Only accept the
  // observed single black shadow, never arbitrary filters or additive layers.
  function shadowPadding(style) {
    if (style.mixBlendMode === 'normal' && style.filter === 'none') return 0;
    if (style.mixBlendMode !== 'plus-lighter') return null;
    const match = /^drop-shadow\(rgba\(0, 0, 0, 0\.15\) 0px ([\d.]+)px ([\d.]+)px\)$/.exec(style.filter);
    if (!match) return null;
    const offset = Number(match[1]), blur = Number(match[2]);
    if (!(offset <= 25 && blur <= 25 && blur > 0)) return null;
    return Math.ceil(offset + 3 * blur);
  }

  function translations(image, style) {
    if (!image.complete || !image.naturalWidth || !image.isConnected ||
        style.objectFit !== 'contain' || style.opacity !== '1' || shadowPadding(style) === null ||
        style.clipPath !== 'none' ||
        !defaultMask(style) ||
        style.backgroundImage !== 'none' || style.backgroundColor !== 'rgba(0, 0, 0, 0)') return false;
    for (const side of ['Top', 'Bottom', 'Left', 'Right']) {
      if (parseFloat(style['padding' + side]) || parseFloat(style['border' + side + 'Width'])) return false;
    }
    let tx = 0, ty = 0, imageX = 0, imageY = 0;
    for (let el = image; el; el = el.parentElement) {
      const css = getComputedStyle(el);
      if (css.rotate !== 'none' || css.scale !== 'none' || css.perspective !== 'none') return false;
      if (Number(css.zoom) !== 1) {
        // Older Chrome can report device scaling as root zoom even when
        // layout and viewport coordinates still refer to the same CSS pixels.
        if (!legacyMask || el !== document.documentElement) return false;
        const box = image.getBoundingClientRect();
        if (Math.abs(box.width - parseFloat(style.width)) > .01 ||
            Math.abs(box.height - parseFloat(style.height)) > .01) return false;
      }
      if (css.transform !== 'none') {
        const m = new DOMMatrixReadOnly(css.transform);
        if (!m.is2D || m.a !== 1 || m.b || m.c || m.d !== 1) return false;
        tx += m.e;
        ty += m.f;
      }
      if (css.translate !== 'none') {
        const [x, y = '0px'] = css.translate.split(' ');
        const box = el.getBoundingClientRect();
        tx += x.endsWith('%') ? parseFloat(x) * box.width / 100 : parseFloat(x);
        ty += y.endsWith('%') ? parseFloat(y) * box.height / 100 : parseFloat(y);
        if (!Number.isFinite(tx + ty)) return false;
      }
      if (el === image) {
        imageX = tx;
        imageY = ty;
      }
    }
    return {tx, ty, parentX: tx - imageX, parentY: ty - imageY};
  }

  function surfaceBounds(zone, {left, top, width, height}, patch, pixelRatio = devicePixelRatio) {
    return measureSurfaceBounds(zone, {left, top, width, height}, patch, pixelRatio);
  }

  function createZoneIssue({hairPatch, reactionZone}) {
    return (zone, rect, pixelRatio) => {
      const hair = zone.part === 'hair';
      const patch = hair ? hairPatch(zone, rect) : undefined;
      if (hair && !patch) return 'hair';
      const target = hair ? zone : reactionZone(zone);
      const {issue} = surfaceBounds(target, rect, patch, pixelRatio);
      return issue === 'bounds' ? (hair ? 'hair' : 'cheek') : issue;
    };
  }

  function surfaceShift(image, style) {
    // A gesture may be re-grabbed while our own mask is still recovering.
    const effect = owners.get(image);
    if (style.getPropertyValue(maskImage) !== 'none' && !(effect && ownsMask(effect))) return null;
    return translations(image, style);
  }

  function supportsSurface(image, style = getComputedStyle(image)) {
    return Boolean(surfaceShift(image, style));
  }

  // A shadow needs alpha from neighbouring pixels. Copy the surrounding
  // ring once, filter the group and clip AFTER filtering. Filtering a bare
  // rectangle would cast a second, rectangular shadow onto the portrait.
  function shadowLayer(image, source, bounds, canvas, padding) {
    const {width, height, left, top} = bounds;
    const layer = document.createElement('div');
    const ring = document.createElement('canvas');
    const w = width + 2 * padding, h = height + 2 * padding;
    const density = Math.min(devicePixelRatio, Math.floor(1024 / Math.max(w, h)));
    ring.width = Math.round(w * density);
    ring.height = Math.round(h * density);
    const ctx = ring.getContext('2d');
    if (!ctx || !ring.width || !ring.height) return null;
    ctx.scale(ring.width / w, ring.height / h);
    ctx.translate(padding, padding);
    ctx.drawImage(image, source.x - left, source.y - top, source.width, source.height);
    ctx.clearRect(0, 0, width, height);
    ring.style.cssText = canvas.style.cssText;
    Object.assign(ring.style, {left: -padding + 'px', top: -padding + 'px', width: w + 'px', height: h + 'px'});
    layer.style.cssText = canvas.style.cssText;
    layer.setAttribute('aria-hidden', 'true');
    layer.append(ring, canvas);
    return {layer, ring, ctx, padding, bitmapWidth: ring.width, bitmapHeight: ring.height};
  }

  function openSurface({image, zone, patch}) {
    if (!image || owners.has(image)) return null;
    const {source} = zone;
    const style = getComputedStyle(image);
    const shift = surfaceShift(image, style);
    if (!shift || !(zone.faceWidth > 0)) return null;
    const rect = image.getBoundingClientRect();
    const bounds = surfaceBounds(zone, rect, patch);
    if (bounds.issue) return null;
    const {x, y, width, height, extent} = bounds;
    const padding = shadowPadding(style);
    const canvas = document.createElement('canvas');
    const texture = canvas.cloneNode();
    const crop = texture.getContext('2d'), ctx = canvas.getContext('2d');
    if (!ctx || !crop) return null;
    const left = rect.left + x, top = rect.top + y;
    const density = Math.min(2 * Math.max(1, devicePixelRatio), 1024 / extent);
    texture.width = canvas.width = Math.round(width * density);
    texture.height = canvas.height = Math.round(height * density);
    // Sample in destination coordinates, which can differ from a srcset bitmap.
    const sx = texture.width / width, sy = texture.height / height;
    crop.drawImage(image, (source.x - left) * sx, (source.y - top) * sy,
      source.width * sx, source.height * sy);

    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'all:initial;display:block;position:absolute;left:0;top:0;pointer-events:none';
    Object.assign(canvas.style, {width: width + 'px', height: height + 'px'});
    const shadow = padding ? shadowLayer(image, source, {width, height, left, top}, canvas, padding) : null;
    if (padding && !shadow) return null;
    const layer = shadow?.layer ?? canvas;
    Object.assign(layer.style, {zIndex: style.zIndex, filter: style.filter, mixBlendMode: style.mixBlendMode});
    const feather = shadow ? Math.min(6, width / 4, height / 4) : 0;
    const hair = shadow && zone.part === 'hair';
    if (hair) {
      layer.style.setProperty(legacyMask ? '-webkit-mask-repeat' : 'mask-repeat', 'no-repeat');
      layer.style.setProperty(maskImage, hairMask(0, 0, width, height, true));
    } else if (feather) {
      // In an additive sprite stack the two masks can share the edge pixels.
      // Their alpha weights must sum to one, including at the corners.
      const fade = direction => `linear-gradient(to ${direction},transparent,black ${feather}px,black calc(100% - ${feather}px),transparent)`;
      layer.style.setProperty(maskImage, fade('right') + ',' + fade('bottom'));
      layer.style.setProperty(maskComposite, legacyMask ? 'source-in' : 'intersect');
    }
    const effect = {image, canvas, layer, shadow, ctx, texture, rect, x, y, width, height, feather, hair,
      url: image.currentSrc || image.src,
      filter: style.filter, position: style.objectPosition, dx: 0, dy: 0, clips: [],
      original: image.style.getPropertyValue(maskImage), priority: image.style.getPropertyPriority(maskImage)};
    owners.set(image, effect);
    return {
      ctx, texture, left, top, width, height,
      offset() {
        const state = inspect(effect);
        // Before the first frame the canvas is intentionally detached.
        if (!state || (effect.published && !patchBounds(effect))) return null;
        return {x: state.box.left - rect.left, y: state.box.top - rect.top};
      },
      publish: () => publish(effect),
      dispose() {
        if (owners.get(image) !== effect) return;
        owners.delete(image);
        (effect.clips[0] ?? layer).remove();
        if (ownsMask(effect)) image.style.setProperty(maskImage, effect.original, effect.priority);
      }
    };
  }

  // The hair mesh only moves inside the ellipse. Keep the stationary rim
  // and corners on the original sprite to avoid a rectangular resampling seam.
  function hairMask(x, y, width, height, replacement) {
    const center = (x + width / 2) + 'px ' + (y + height / 2) + 'px';
    const stops = replacement ? 'black 62%, transparent 94%' : 'transparent 62%, black 94%';
    return `radial-gradient(ellipse ${width / 2 - 1}px ${height / 2 - 1}px at ${center}, ${stops})`;
  }

  function strip(direction, start, size, feather) {
    const end = start + size;
    return `linear-gradient(to ${direction},black ${start}px,transparent ${start + feather}px ${end - feather}px,black ${end}px)`;
  }

  // Absolute siblings can skip overflow clips between an in-flow image and
  // their containing block. Mirror rounded frames at their full size so the
  // browser resolves percentages, elliptical corners and inner border radii.
  function syncClips({layer: canvas, image, clips}, position, pixelRatio) {
    const rounded = [];
    const bounds = {left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity};
    const limit = (clips[0] ?? canvas).offsetParent;
    if (position !== 'absolute' && position !== 'fixed') {
      for (let el = image.parentElement; el && el !== limit; el = el.parentElement) {
        const css = getComputedStyle(el);
        const clipX = css.overflowX !== 'visible', clipY = css.overflowY !== 'visible';
        if (!clipX && !clipY) continue;
        const box = el.getBoundingClientRect();
        if (clipX && clipY && css.borderRadius !== '0px') rounded.push({box, css});
        const x = box.left + el.clientLeft, y = box.top + el.clientTop;
        if (clipX) {
          bounds.left = Math.max(bounds.left, snap(x, pixelRatio));
          bounds.right = Math.min(bounds.right, snap(x + el.clientWidth, pixelRatio));
        }
        if (clipY) {
          bounds.top = Math.max(bounds.top, snap(y, pixelRatio));
          bounds.bottom = Math.min(bounds.bottom, snap(y + el.clientHeight, pixelRatio));
        }
      }
    }

    // Only our canvas moves between these pointer-transparent layers. Keep
    // the original image, its ancestors and their layout untouched.
    while (clips.length > rounded.length) clips.pop().replaceWith(canvas);
    for (const [i, {box, css}] of rounded.reverse().entries()) {
      let layer = clips[i];
      if (!layer) {
        layer = document.createElement('div');
        layer.style.cssText = 'all:initial;position:absolute;left:0;top:0;pointer-events:none;' +
          'overflow:hidden;box-sizing:border-box;border:solid transparent';
        layer.style.zIndex = canvas.style.zIndex;
        canvas.before(layer);
        layer.append(canvas);
        clips.push(layer);
      }
      const current = layer.getBoundingClientRect();
      const style = layer.style;
      style.left = (parseFloat(style.left) + box.left - current.left) + 'px';
      style.top = (parseFloat(style.top) + box.top - current.top) + 'px';
      style.width = box.width + 'px';
      style.height = box.height + 'px';
      style.borderWidth = css.borderWidth;
      style.borderRadius = css.borderRadius;
    }
    return bounds;
  }

  function ownsMask(effect) {
    const style = effect.image.style;
    return effect.applied && style.getPropertyValue(maskImage) === effect.applied &&
      style.getPropertyPriority(maskImage) === 'important';
  }

  function inspect(effect) {
    const {image, layer, ctx, rect} = effect;
    if (owners.get(image) !== effect || (image.currentSrc || image.src) !== effect.url) return null;
    const style = getComputedStyle(image);
    const box = image.getBoundingClientRect();
    const shift = translations(image, style);
    if (ctx.isContextLost() || !shift || style.filter !== effect.filter || style.objectPosition !== effect.position ||
        box.width !== rect.width || box.height !== rect.height || style.zIndex !== layer.style.zIndex ||
        (effect.published && !layer.isConnected) ||
        (effect.applied ? !ownsMask(effect) : style.getPropertyValue(maskImage) !== 'none')) return null;
    return {style, box, shift};
  }

  // CSS sizing and the canvas bitmap can change independently. Neither
  // invalidates the context when a page hides or resizes our replacement.
  function aligned(child, box, padding) {
    const rect = child.getBoundingClientRect();
    return getComputedStyle(child).pointerEvents === 'none' &&
      ['left', 'top'].every(side => sameLayout(rect[side], box[side] - padding)) &&
      ['width', 'height'].every(side => sameLayout(rect[side], box[side] + 2 * padding));
  }

  function patchBounds({canvas, layer, shadow, texture, width, height, filter}) {
    const style = getComputedStyle(layer);
    const box = layer.getBoundingClientRect();
    if (shadow && (shadow.ctx.isContextLost() || shadow.ring.parentNode !== layer ||
        canvas.parentNode !== layer || style.mixBlendMode !== 'plus-lighter' ||
        shadow.ring.width !== shadow.bitmapWidth || shadow.ring.height !== shadow.bitmapHeight ||
        !aligned(canvas, box, 0) || !aligned(shadow.ring, box, shadow.padding) ||
        !shadow.ring.checkVisibility({checkOpacity: true, checkVisibilityCSS: true}))) return null;
    if (canvas.width !== texture.width || canvas.height !== texture.height ||
        !canvas.checkVisibility({checkOpacity: true, checkVisibilityCSS: true}) ||
        style.pointerEvents !== 'none' || style.filter !== filter) return null;
    if (!sameLayout(box.width, width) || !sameLayout(box.height, height)) return null;
    return box;
  }

  function publish(effect) {
    const state = inspect(effect);
    if (!state) return false;
    const {style, box, shift} = state;
    const {image, layer, x, y} = effect;
    if (!effect.published) {
      image.after(layer);
      effect.published = true;
    }
    const pixelRatio = devicePixelRatio;
    const bounds = syncClips(effect, style.position, pixelRatio);
    const current = patchBounds(effect);
    if (!current) return false;
    const {dx, dy, insets, maskX, maskY, maskWidth, maskHeight} = surfacePlacement({
      left: box.left, top: box.top, currentLeft: current.left, currentTop: current.top, shift, bounds,
      x, y, width: effect.width, height: effect.height, dx: effect.dx, dy: effect.dy, pixelRatio
    });
    if (dx !== effect.dx || dy !== effect.dy) {
      effect.dx = dx;
      effect.dy = dy;
      layer.style.transform = 'translate(' + dx + 'px, ' + dy + 'px)';
    }
    // Keep the additive layer off the stationary one-pixel hair padding,
    // even if a fractional mask edge exposes the shadow's sampling ring.
    if (effect.hair) {
      layer.style.clipPath = insets.some(Boolean)
        ? 'inset(' + insets.map(value => Math.max(1, value)).join('px ') + 'px)'
        : 'inset(1px round 50%)';
    } else {
      layer.style.clipPath = effect.shadow || insets.some(Boolean) ? 'inset(' + insets.join('px ') + 'px)' : 'none';
    }
    const {feather} = effect;
    const mask = effect.hair ? hairMask(maskX, maskY, maskWidth, maskHeight, false) :
      strip('right', maskX, maskWidth, feather) + ',' + strip('bottom', maskY, maskHeight, feather);
    if (effect.mask !== mask) {
      image.style.setProperty(maskImage, mask, 'important');
      effect.mask = mask;
      effect.applied = image.style.getPropertyValue(maskImage);
      if (!effect.applied || style.getPropertyValue(maskImage) === 'none') return false;
    }
    return true;
  }

  // Layout, mask ownership or the canvas can change between the last frame
  // and pointerup. Check without painting or requiring a first frame.
  function surfaceReady(surface) {
    try {
      const offset = surface.offset();
      return Number.isFinite(offset?.x) && Number.isFinite(offset?.y) && !surface.ctx.isContextLost();
    } catch {
      return false;
    }
  }

  const api = {supportsSurface, surfaceBounds, createZoneIssue, openSurface, drawTriangles, drawPixelAligned, surfaceReady};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialTouchSurface = Object.freeze(api);
})();
