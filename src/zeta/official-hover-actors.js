(() => {
  'use strict';

  function createHoverActors() {
    let actors = [];

    function actorFor(token) {
      return actors.find(actor => actor.token === token);
    }

    function matches(next) {
      return actors.length === next.length && actors.every(({image, url, name, width, height}, index) =>
        image === next[index].image && url === next[index].url && name === next[index].name &&
        width === image.naturalWidth && height === image.naturalHeight);
    }

    function replace(next) {
      actors = next.map(({image, url, name, dialogue}) => ({
        image, url, name, dialogue,
        token: Symbol(), width: image.naturalWidth, height: image.naturalHeight
      }));
      return actors.map(({token, url, width, height}) => ({token, url, width, height}));
    }

    function updateDialogue(next) {
      actors.forEach((actor, index) => { actor.dialogue = next[index].dialogue; });
    }

    function applyResult(token, result) {
      const actor = actorFor(token);
      if (!actor) return false;
      Object.assign(actor, result);
      return true;
    }

    return {
      get list() { return actors; },
      get dialogue() { return actors[0]?.dialogue; },
      actorFor, matches, replace, updateDialogue, applyResult
    };
  }

  globalThis.ZetaOfficialHoverActors = Object.freeze({createHoverActors});
})();
