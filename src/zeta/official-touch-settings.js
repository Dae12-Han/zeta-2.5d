(() => {
  'use strict';

  function createTouchSettings({read, write, onChange, onError}) {
    let enabled = false;
    let revision = 0;

    // An external change supersedes pending work even when the value is unchanged.
    function apply(value) {
      revision++;
      enabled = value !== false;
      onChange();
    }

    async function load() {
      const request = ++revision;
      let value;
      try {
        value = await read();
      } catch {
        if (request !== revision) return;
        apply(false);
        onError('read');
        return;
      }
      if (request === revision) apply(value);
    }

    async function toggle() {
      const previous = enabled;
      apply(!previous);
      const request = revision;
      try {
        await write(!previous);
      } catch {
        if (request !== revision) return;
        apply(previous);
        onError('write');
      }
    }

    return {get enabled() { return enabled; }, apply, load, toggle};
  }

  const api = {createTouchSettings};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialTouchSettings = Object.freeze(api);
})();
