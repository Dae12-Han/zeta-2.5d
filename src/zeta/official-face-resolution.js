(() => {
  'use strict';

  const {scaleFace, scaleEyes} = typeof module === 'object' && module.exports
    ? require('./official-hover-policy.js') : globalThis.ZetaOfficialHoverPolicy;
  const CACHE_LIMIT = 12;

  function matches(size, other) {
    return !!size && !!other && size.width === other.width && size.height === other.height;
  }

  function createFaceResolution({
    measureBitmap, readCalibration, detect, needsOutline, isCurrent, onResult, onStatus, onReady
  }) {
    const cache = new Map();
    let scene = {items: [], ready: false};
    let active = null;

    function current(owner, item) {
      return scene === owner && isCurrent(item.token);
    }

    function cached(item) {
      const entry = cache.get(item.url);
      return matches(item.bitmapSize, entry) ? entry : null;
    }

    // Store only automatic results, in bitmap pixels. Edits stay in the scene.
    function remember(item, face, eyes, bands, coverage) {
      if (!item.bitmapSize) return;
      cache.delete(item.url);
      if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
      cache.set(item.url, {...item.bitmapSize, face, eyes, bands, coverage});
    }

    function publish({token, bitmapSize, face, eyes, bands, coverage, stage}) {
      onResult(token, {bitmapSize, face, eyes, bands, coverage, stage});
    }

    function ready(owner) {
      owner.ready = true;
      const missing = owner.items.filter(item => !item.face).length;
      if (!owner.items.length) onStatus('waiting');
      else if (!missing) onStatus('ready');
      else onStatus(missing === owner.items.length ? 'missing' : 'partial', missing);
      if (scene === owner) onReady(owner.items.map(item => item.token));
    }

    function cancel(job) {
      if (!job || job !== active) return;
      active = null;
      job.cancel();
    }

    function start(request) {
      const {promise, cancel} = detect(request);
      active = {promise: promise.catch(() => ({face: null})), cancel, eyesOnly: request.eyesOnly};
      return active;
    }

    async function resolveTouch(owner, item) {
      onStatus('resolving');
      let saved;
      try {
        item.bitmapSize = await measureBitmap(item.token);
        if (!current(owner, item)) return false;
        if (item.bitmapSize) saved = await readCalibration(item.url, item.bitmapSize);
      } catch {
        if (!current(owner, item)) return false;
        onStatus('readFailed');
      }
      if (!current(owner, item)) return false;
      let entry = cached(item);
      if (!saved && !entry?.face) {
        const outline = needsOutline(item.token);
        const job = start({url: item.url, outline});
        const {face, bands, coverage, stage} = await job.promise;
        if (active !== job) return false;
        active = null;
        if (!current(owner, item)) return false;
        item.stage = stage;
        if (face) item.bitmapSize ??= {width: face.width, height: face.height};
        const valid = matches(item.bitmapSize, face);
        const {eyes = null, ...touch} = valid ? face : {};
        const bounds = valid ? bands : null;
        remember(item, touch.zones ? touch : null, eyes, outline ? bounds ?? null : undefined,
          matches(item.bitmapSize, coverage) ? coverage : null);
        entry = cached(item);
      }
      item.face = scaleFace(saved ?? entry?.face ?? null, item);
      item.eyes = scaleEyes(entry?.eyes, entry, item);
      item.bands = entry?.bands;
      item.coverage = entry?.coverage;
      publish(item);
      return true;
    }

    async function replace(items) {
      if (!scene) return;
      const previous = scene;
      const owner = {
        items: items.map(({token, url, width, height}) => ({token, url, width, height})),
        ready: false
      };
      // Identity changes before cancellation, even for A → B → A with identical URLs.
      scene = owner;
      cancel(active);
      if (previous.ready && previous.items.some(item => !item.face)) onStatus('clear');
      for (const item of owner.items) {
        if (scene !== owner || !(await resolveTouch(owner, item))) return;
      }
      if (scene === owner) ready(owner);
    }

    function copies(owner, source) {
      return owner.items.filter(item => item.url === source.url && matches(item.bitmapSize, source.bitmapSize));
    }

    function apply(token, face) {
      const owner = scene;
      const item = owner?.items.find(entry => entry.token === token);
      if (!owner?.ready || !item?.bitmapSize || !current(owner, item)) return;
      const original = scaleFace(face, item.bitmapSize);
      for (const other of copies(owner, item)) {
        other.face = scaleFace(original, other);
        publish(other);
      }
      if (scene === owner) ready(owner);
    }

    function requestEyes(token, {outline = false, valid = () => true}) {
      const owner = scene;
      if (!owner?.ready || active) return null;
      const item = owner.items.find(entry => entry.token === token);
      if (!item?.face || !item.bitmapSize || !current(owner, item)) return null;
      // Undefined is untried. Null records a failed attempt even on subsequent moves.
      if (item.eyes !== undefined && (!outline || item.bands !== undefined)) return null;
      const job = start({url: item.url, eyesOnly: true, outline});
      const promise = job.promise.then(({face, bands, coverage}) => {
        if (active !== job) return;
        // Checking a scene watch may synchronously retire this request.
        const accepted = current(owner, item) && valid();
        if (active !== job) return;
        active = null;
        if (!accepted) return;
        const matched = matches(item.bitmapSize, face);
        const eyes = matched ? face.eyes ?? null : null;
        const nextBands = outline ? (matched ? bands ?? null : null) : item.bands;
        // The frame reads opacity before landmark detection, even on a saved face.
        const pixels = matches(item.bitmapSize, coverage) ? coverage : item.coverage ?? null;
        remember(item, cached(item)?.face ?? null, eyes, nextBands, pixels);
        for (const other of copies(owner, item)) {
          other.eyes = scaleEyes(eyes, item.bitmapSize, other);
          other.bands = nextBands;
          other.coverage = pixels;
          publish(other);
        }
      });
      return {promise, cancel: () => cancel(job)};
    }

    function requestOutline(valid, selected) {
      if (!scene?.ready || active) return null;
      // A calibrated portrait may have skipped detection entirely. Fetch its
      // pixel mask on hover, sharing the eye queue with optional gaze bands.
      const item = scene.items.find(entry => entry.face && entry.bitmapSize && (
        (entry.bands === undefined && needsOutline(entry.token)) ||
        (entry.coverage === undefined && entry.token === selected)));
      return item ? requestEyes(item.token, {outline: needsOutline(item.token), valid}) : null;
    }

    function cancelEyes() {
      if (active?.eyesOnly) cancel(active);
    }

    function dispose() {
      scene = null;
      cancel(active);
      cache.clear();
    }

    return {replace, apply, requestEyes, requestOutline, cancelEyes, dispose};
  }

  const api = {createFaceResolution};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialFaceResolution = Object.freeze(api);
})();
