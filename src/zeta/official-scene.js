(() => {
  'use strict';

  function selectSprite(sprites, text, selected) {
    if (selected) {
      return sprites.find(sprite => sprite.image === selected.image && sprite.url === selected.url);
    }
    if (sprites.length === 1) return sprites[0];
    const speaker = text.split('\n', 1)[0].trim();
    const matches = sprites.filter(sprite => sprite.name === speaker);
    return matches.length === 1 ? matches[0] : null;
  }

  // Dialogue and image identities are opaque. Compare them without reading the DOM.
  function sameScene(start, now) {
    return !!now && now.key === start.key && now.dialogue === start.dialogue &&
      now.line === start.line && now.sprite.image === start.sprite.image &&
      now.sprite.url === start.sprite.url && now.sprite.name === start.sprite.name;
  }

  const api = {selectSprite, sameScene};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialScene = Object.freeze(api);
})();
