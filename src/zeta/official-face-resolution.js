(() => {
  'use strict';

  const {scaleFace, scaleEyes} = typeof module === 'object' && module.exports
    ? require('./official-hover-policy.js') : globalThis.ZetaOfficialHoverPolicy;
  const CACHE_LIMIT = 12;

  function sameSize(size, other) {
    return !!size && !!other && size.width === other.width && size.height === other.height;
  }

  function createFaceResolution({
    measureBitmap, readCalibration, detect, needsOutline, isCurrent, onStale, onResult, onStatus, onReady
  }) {
    const cache = new Map();
    let entries = [];
    let active = null;
    let disposed = false;

    function finish(job, cancel = false) {
      if (!job || active !== job) return;
      active = null;
      if (cancel) job.request?.cancel();
      job.onFinish?.();
    }

    // Each task owns one slot until it completes or is retired by replace/apply/dispose.
    function current(job) {
      if (active !== job) return false;
      if (isCurrent(job.entry.token)) return true;
      finish(job, true);
      onStale();
      return false;
    }

    function cachedFor(entry) {
      const cached = cache.get(entry.url);
      return sameSize(entry.bitmapSize, cached) ? cached : null;
    }

    function remember(entry, result) {
      if (!entry.bitmapSize) return;
      cache.delete(entry.url);
      if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
      cache.set(entry.url, {...entry.bitmapSize, ...result});
    }

    function eyePatch(entry, cached) {
      return {
        eyes: scaleEyes(cached.eyes, cached, entry),
        bands: cached.bands,
        coverage: cached.coverage
      };
    }

    function showFace(entry, face, stage) {
      const cached = cachedFor(entry);
      entry.face = scaleFace(face, entry);
      onResult(entry.token, {face: entry.face, bitmapSize: entry.bitmapSize, stage,
        ...(cached && eyePatch(entry, cached))});
    }

    async function resolveFace(job) {
      const {entry} = job;
      let saved;
      try {
        const size = await measureBitmap(entry.token);
        if (!current(job)) return;
        entry.bitmapSize = size;
        if (size) saved = await readCalibration(entry.url, size);
      } catch {
        if (!current(job)) return;
        onStatus('calibrationFailed');
      }
      if (!current(job)) return;
      let face = saved || cachedFor(entry)?.face;
      let stage;
      if (!face) {
        const outline = needsOutline(entry.token);
        job.request = detect({url: entry.url, outline});
        const result = await job.request.promise;
        if (!current(job)) return;
        if (result?.face && !entry.bitmapSize) {
          const {width, height} = result.face;
          entry.bitmapSize = {width, height};
        }
        const {eyes = null, ...touch} = sameSize(entry.bitmapSize, result?.face) ? result.face : {};
        face = touch.zones ? touch : null;
        stage = result?.stage;
        remember(entry, {face, eyes,
          bands: outline ? (face && result.bands) ?? null : undefined,
          coverage: sameSize(entry.bitmapSize, result?.coverage) ? result.coverage : null});
      }
      finish(job);
      showFace(entry, face, stage);
      advance();
    }

    function advance() {
      if (disposed || active?.kind === 'face') return;
      const entry = entries.find(item => item.face === undefined);
      if (entry) {
        finish(active, true);
        const job = active = {kind: 'face', entry};
        onStatus('detecting');
        if (current(job)) void resolveFace(job);
      } else {
        const missing = entries.filter(item => !item.face).length;
        onStatus(!entries.length ? 'waiting' : !missing ? 'ready' :
          missing === entries.length ? 'missing' : 'partial', missing);
        onReady();
      }
    }

    async function resolveEyes(job, outline, valid) {
      const {entry} = job;
      job.request = detect({url: entry.url, eyesOnly: true, outline});
      const result = await job.request.promise;
      if (!current(job)) return;
      const allowed = valid();
      if (active !== job) return;
      finish(job);
      if (!allowed || !result) return;
      const prior = cachedFor(entry);
      const matching = sameSize(entry.bitmapSize, result.face);
      const cached = {...entry.bitmapSize, face: prior?.face ?? null,
        eyes: matching ? result.face.eyes ?? null : null,
        bands: outline ? (matching ? result.bands ?? null : null) : undefined,
        coverage: sameSize(entry.bitmapSize, result.coverage) ? result.coverage : prior?.coverage ?? null};
      remember(entry, cached);
      for (const other of entries) {
        if (other.url === entry.url && sameSize(other.bitmapSize, cached)) {
          onResult(other.token, eyePatch(other, cached));
        }
      }
    }

    function requestEyes(token, {valid, onFinish}) {
      if (disposed || active) return null;
      const entry = entries.find(item => item.token === token);
      if (!entry?.face || !entry.bitmapSize || !isCurrent(token)) return null;
      const job = active = {kind: 'eyes', entry, onFinish};
      void resolveEyes(job, needsOutline(token), valid);
      return () => finish(job, true);
    }

    function apply(token, face) {
      const source = entries.find(entry => entry.token === token);
      if (!source?.bitmapSize || !isCurrent(token)) return;
      const original = scaleFace(face, source.bitmapSize);
      for (const entry of entries) {
        if (entry.url === source.url && sameSize(entry.bitmapSize, original)) {
          if (active?.kind === 'face' && active.entry === entry) finish(active, true);
          showFace(entry, original);
        }
      }
      advance();
    }

    return {
      replace(items) {
        if (disposed) return;
        finish(active, true);
        entries = items.map(({token, url, width, height}) => ({token, url, width, height}));
        advance();
      },
      apply,
      requestEyes,
      isBusy: () => active !== null,
      cancelEyes() {
        if (active?.kind === 'eyes') finish(active, true);
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        finish(active, true);
        entries = [];
        cache.clear();
      }
    };
  }

  const api = {createFaceResolution};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialFaceResolution = Object.freeze(api);
})();
