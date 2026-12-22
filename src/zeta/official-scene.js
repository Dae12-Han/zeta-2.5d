(() => {
  'use strict';

  function selectSprite(sprites, text, selected) {
    if (selected) {
      if (!selected.imageId) return;
      return sprites.find(sprite => sprite.imageId === selected.imageId && sprite.url === selected.url);
    }
    if (sprites.length === 1) return sprites[0];
    const speaker = text.split('\n', 1)[0].trim();
    const matches = sprites.filter(sprite => sprite.name === speaker);
    return matches.length === 1 ? matches[0] : null;
  }

  // Dialogue and image identities are opaque. Compare them without reading the DOM.
  function sameScene(start, now) {
    return !!now && !!start.dialogueId && !!start.sprite.imageId &&
      now.key === start.key && now.dialogueId === start.dialogueId &&
      now.line === start.line && now.sprite.imageId === start.sprite.imageId &&
      now.sprite.url === start.sprite.url && now.sprite.name === start.sprite.name;
  }

  const api = {selectSprite, sameScene};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialScene = Object.freeze(api);
})();
