(() => {
  'use strict';

  const {issue, snapshot} = typeof module === 'object' && module.exports ?
    require('./official-calibration-geometry.js') : globalThis.ZetaOfficialCalibrationGeometry;

  async function imageKey(url) {
    const bytes = new TextEncoder().encode(url);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return 'officialCalibration:v1:' + Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
  }

  function createCalibrationStore(local) {
    // Serialize per asset before the asynchronous digest, including reads after a save.
    const pending = new Map();
    function enqueue(url, run) {
      const previous = pending.get(url) ?? Promise.resolve();
      const task = previous.then(() => imageKey(url)).then(run);
      const clear = () => {
        if (pending.get(url) === settled) pending.delete(url);
      };
      const settled = task.then(clear, clear);
      pending.set(url, settled);
      return task;
    }
    return {
      read(url, {width, height}) {
        return enqueue(url, async key => {
          const value = (await local.get(key))[key];
          if (issue(value) || value.width !== width || value.height !== height) return null;
          return snapshot(value);
        });
      },
      write(url, face) {
        if (issue(face)) throw new TypeError('Invalid calibration');
        const value = snapshot(face);
        return enqueue(url, key => local.set({[key]: value}));
      }
    };
  }

  const api = {createCalibrationStore};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialCalibrationStore = Object.freeze(api);
})();
