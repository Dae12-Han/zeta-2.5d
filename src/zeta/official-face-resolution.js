(() => {
  'use strict';

  const {scaleFace} = typeof module === 'object' && module.exports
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
    function remember(item, face, bands, coverage) {
      if (!item.bitmapSize) return;
      cache.delete(item.url);
      if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
      cache.set(item.url, {...item.bitmapSize, face, bands, coverage});
    }

    function publish({token, bitmapSize, face, bands, coverage, stage}) {
      onResult(token, {bitmapSize, face, bands, coverage, stage});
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
      active = {promise: promise.catch(() => ({face: null})), cancel, coverageOnly: request.coverageOnly};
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
        const bounds = valid ? bands : null;
        remember(item, valid ? face : null, outline ? bounds ?? null : undefined,
          matches(item.bitmapSize, coverage) ? coverage : null);
        entry = cached(item);
      }
      item.face = scaleFace(saved ?? entry?.face ?? null, item);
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

    function requestOutline(valid = () => true, selected) {
      const owner = scene;
      if (!owner?.ready || active) return null;
      // Saved touch coordinates need only the bitmap's transparency.
      const item = owner.items.find(entry => entry.face && entry.bitmapSize && (
        (entry.bands === undefined && needsOutline(entry.token)) ||
        (entry.coverage === undefined && entry.token === selected)));
      if (!item || !current(owner, item)) return null;
      const outline = needsOutline(item.token);
      const job = start({url: item.url, coverageOnly: true, outline});
      const promise = job.promise.then(({bands, coverage}) => {
        if (active !== job) return;
        // A scene check can synchronously cancel this request.
        const accepted = current(owner, item) && valid();
        if (active !== job) return;
        active = null;
        if (!accepted) return;
        const matched = matches(item.bitmapSize, coverage);
        const pixels = matched ? coverage : item.coverage ?? null;
        const nextBands = outline ? (matched ? bands ?? null : null) : item.bands;
        remember(item, cached(item)?.face ?? null, nextBands, pixels);
        for (const other of copies(owner, item)) {
          other.bands = nextBands;
          other.coverage = pixels;
          publish(other);
        }
      });
      return {promise, cancel: () => cancel(job)};
    }

    function cancelOutline() {
      if (active?.coverageOnly) cancel(active);
    }

    function dispose() {
      scene = null;
      cancel(active);
      cache.clear();
    }

    return {replace, apply, requestOutline, cancelOutline, dispose};
  }

  const api = {createFaceResolution};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialFaceResolution = Object.freeze(api);
})();
