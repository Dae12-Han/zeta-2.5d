(() => {
  'use strict';

  const {sameScene} = globalThis.ZetaOfficialScene;

  function createCalibrationDialog({
    room, actorFor, captureScene, isCurrent, save, imageRect, supportsSurface, zoneIssue, notify
  }) {
    function editScene(actor) {
      const scene = captureScene(actor);
      return scene && scene.snapshot.key === room && scene.snapshot.sprite.name === actor.name ? scene : null;
    }

    function canEdit(token) {
      const actor = actorFor(token);
      if (!actor || !editScene(actor)) return false;
      if (actor.bitmapSize) return true;
      notify('이미지 원본 크기를 확인하지 못했어요. 다시 열어 주세요.');
      return false;
    }

    function open(token, opener, onClose) {
      const actor = actorFor(token);
      const start = actor && editScene(actor);
      if (!start) return null;

      const {image, width, height, url} = actor;
      const controller = new AbortController();
      const {signal} = controller;
      const abort = () => controller.abort();
      const watch = start.watch(abort);
      const valid = () => !signal.aborted && isCurrent() && actorFor(token) === actor &&
        image.complete && image.naturalWidth === width && image.naturalHeight === height &&
        watch.valid() && sameScene(start.snapshot, editScene(actor)?.snapshot);
      let closed = false;

      function dispose() {
        closed = true;
        watch.cancel();
        abort();
      }

      function finish(result) {
        if (closed) return;
        const apply = result && valid();
        dispose();
        onClose(apply ? result : null);
      }

      try {
        document.addEventListener('visibilitychange', abort, {signal});
        const {project, scaleFace} = globalThis.ZetaOfficialHoverPolicy;
        const editor = globalThis.ZetaOfficialCalibration.createCalibration({
          size: {width, height}, face: actor.face, valid,
          save: face => save(url, scaleFace(face, actor.bitmapSize)),
          placementIssue(face) {
            if (!supportsSurface(image)) return 'surface';
            const rect = imageRect(image);
            const zones = project(face, rect, getComputedStyle(image).objectPosition);
            return zones.map(zone => zoneIssue(zone, rect)).find(Boolean) ?? null;
          }
        });
        globalThis.ZetaOfficialCalibrationView.openCalibration({image, opener, session: editor, signal, onClose: finish});
        return abort;
      } catch (error) {
        dispose();
        throw error;
      }
    }

    return {canEdit, open};
  }

  globalThis.ZetaOfficialCalibrationDialog = Object.freeze({createCalibrationDialog});
})();
