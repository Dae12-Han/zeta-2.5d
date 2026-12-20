(() => {
  'use strict';

  const sample = event => ({id: event.pointerId, x: event.clientX, y: event.clientY});
  const mouse = event => event.isTrusted && event.pointerType === 'mouse' && event.isPrimary;
  const consume = event => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  function clickTarget(start, end) {
    for (let node = start; node; node = node.parentNode) {
      if (node.contains(end)) return node;
    }
    return null;
  }

  function expectedClick({id, element}, event) {
    // The page can capture a hair press on a different layer. A captured
    // release clicks that layer even when it is not an ancestor of the image.
    return {
      id, x: Math.floor(event.clientX), y: Math.floor(event.clientY),
      target: event.target.hasPointerCapture(id) ? event.target : clickTarget(element, event.target)
    };
  }

  function matchClick(expected, event) {
    if (!event.isTrusted || event.pointerType !== 'mouse' || event.button !== 0) return false;
    if (expected.id === event.pointerId && expected.target === event.target &&
        expected.x === Math.floor(event.clientX) && expected.y === Math.floor(event.clientY)) consume(event);
    return true; // The first primary click expires the expectation even on mismatch.
  }

  // A gesture can be cancelled before release anywhere on the stage.
  // Guard only the click paired with this press, even after view disposal.
  function guardReleaseClick(win, {id, element}) {
    const lifetime = new AbortController();
    const options = {capture: true, signal: lifetime.signal};
    const stop = () => lifetime.abort();
    let expected = null;
    function trackRelease(event) {
      if (!mouse(event) || event.pointerId !== id || (event.buttons & 1)) return;
      if (event.button !== 0) return stop();
      expected = expectedClick({id, element}, event);
    }
    // Observe release before the mounted handler can consume a handled stroke.
    win.addEventListener('pointermove', trackRelease, options);
    win.addEventListener('pointerup', trackRelease, options);
    win.addEventListener('click', event => {
      if (expected && matchClick(expected, event)) stop();
    }, options);
    win.addEventListener('pointerdown', event => { if (mouse(event)) stop(); }, options);
    win.addEventListener('pointercancel', event => { if (event.pointerId === id) stop(); }, options);
    win.addEventListener('pagehide', stop, options);
  }

  function mount({doc = document, signal, pick, session, isEditorScroll, imageFor}) {
    const win = doc.defaultView;
    const options = {capture: true, signal};
    let pointer = null;
    let click = null;

    function release() {
      const held = pointer;
      pointer = null;
      held?.drag?.abort();
      if (held && !held.hair && held.element.hasPointerCapture(held.id)) held.element.releasePointerCapture(held.id);
    }

    function cancel() {
      click = null;
      release();
      session.cancel();
    }

    function down(event) {
      if (!mouse(event)) return;
      click = null;
      if (pointer || event.button !== 0 || event.buttons !== 1) return;
      const point = sample(event);
      const target = pick(point.x, point.y);
      const accepted = session.down(point, target, dragging => {
        if (!pointer || pointer.chord) return;
        // Capturing a cheek prevented native image drag. A scene change
        // releases capture early, so its synthetic follow-up click can escape.
        if (dragging && !pointer.hair && accepted !== 'preview' &&
            pointer.element instanceof win.HTMLImageElement && pointer.element.draggable) {
          guardReleaseClick(win, pointer);
        }
        release();
      });
      if (!accepted) return;
      // A deferred IME press needs capture and preventDefault even on hair.
      const hair = accepted !== 'deferred' && target?.zone?.part === 'hair';
      pointer = {element: event.target, id: point.id, chord: false, hair, target};
      if (accepted === 'preview') guardReleaseClick(win, pointer);
      if (hair) {
        // Track on the document without retargeting native outside clicks.
        pointer.image = imageFor?.(target.token) ?? event.target;
        // Let the page prevent drag first. A handler can stop the event on
        // either leg of the path before it bubbles back to the window.
        pointer.drag = new AbortController();
        for (const node of event.composedPath()) {
          node.addEventListener('dragstart', preventImageDrag, {capture: true, signal: pointer.drag.signal});
          node.addEventListener('dragstart', preventImageDrag, {signal: pointer.drag.signal});
        }
        return;
      }
      try {
        event.target.setPointerCapture(point.id);
      } catch {
        cancel();
        return;
      }
      consume(event);
    }

    function track(event) {
      const held = pointer;
      if (!held || !mouse(event) || held.id !== event.pointerId) return;
      // Capture can keep delivering moves outside this frame without pointerout.
      const point = sample(event);
      const history = event.getCoalescedEvents?.().map(sample) ?? [];
      const width = win.innerWidth, height = win.innerHeight;
      const outside = ({id, x, y}) => id === held.id && (x < 0 || y < 0 || x >= width || y >= height);
      if (outside(point) || history.some(outside)) return cancel();

      // Extra buttons cancel the action. Track only the pending primary click.
      if (!held.chord && (event.buttons & ~1)) {
        held.chord = true;
        session.cancel();
      }
      if (event.buttons & 1) {
        if (held.chord) return;
        // Measure every intermediate position, but present only the latest one.
        session.move(point, history);
        if (!held.hair) consume(event);
        return;
      }

      // The primary button may go up during pointermove, before the last button.
      if (event.button !== 0) return cancel();
      const {x, y} = point;
      click = held.blockedDrag ? null : expectedClick(held, event);
      release();
      if (held.chord) return;
      if (event.type === 'pointerup') {
        if (!held.hair) consume(event);
        const result = session.up(point, pick(x, y, held.target));
        if (held.hair) {
          if (result === 'handled') consume(event);
          else click = null;
        }
      } else {
        session.cancel();
        if (held.hair) click = null;
        else consume(event);
      }
    }

    // A cancelled stroke across a passive sprite can select the image node.
    // Chromium then starts a selection drag on the receiving ancestor and
    // cancels the next stroke. Never take over a text or multi-node selection.
    function selectedPortrait(target) {
      const {image, element} = pointer;
      if (target !== element || !target.contains(image) || target.draggable) return false;
      const selection = win.getSelection();
      if (selection?.rangeCount !== 1 || selection.isCollapsed) return false;
      const range = selection.getRangeAt(0);
      return range.startContainer === image.parentNode && range.endContainer === image.parentNode &&
        range.endOffset === range.startOffset + 1 && range.startContainer.childNodes[range.startOffset] === image;
    }

    function preventImageDrag(event) {
      const atEnd = event.currentTarget === win && event.eventPhase === Event.BUBBLING_PHASE;
      if (!atEnd && !event.cancelBubble) return;
      if (!event.isTrusted || !pointer?.hair || event.defaultPrevented) return;
      // A pointer-events:none portrait can own the stroke while the image
      // underneath received the press and starts Chromium's native drag.
      const pressedImage = event.target === pointer.element && event.target instanceof win.HTMLImageElement;
      if (event.target !== pointer.image && !pressedImage && !selectedPortrait(event.target)) return;
      event.preventDefault();
      if (event.defaultPrevented && !pointer.blockedDrag) {
        pointer.blockedDrag = true;
        guardReleaseClick(win, pointer);
      }
    }

    doc.addEventListener('pointerdown', down, options);
    doc.addEventListener('pointermove', track, options);
    doc.addEventListener('pointerup', track, options);
    doc.addEventListener('click', event => {
      if (click && matchClick(click, event)) click = null;
    }, options);
    for (const type of ['lostpointercapture', 'pointercancel']) {
      doc.addEventListener(type, event => {
        if (pointer?.id === event.pointerId) cancel();
      }, options);
    }
    doc.addEventListener('keydown', event => {
      if (event.key === 'Escape') cancel();
    }, options);
    doc.addEventListener('pointerout', event => {
      if (pointer?.id === event.pointerId && !event.relatedTarget) cancel();
    }, options);
    doc.addEventListener('visibilitychange', cancel, options);
    for (const type of ['blur', 'resize']) win.addEventListener(type, cancel, {signal});
    // Following the caret in the reply box doesn't move the portrait.
    win.addEventListener('scroll', event => {
      if (!isEditorScroll?.(event.target)) cancel();
    }, options);
    signal.addEventListener('abort', cancel, {once: true});
    return cancel;
  }

  globalThis.ZetaOfficialCheekPointer = Object.freeze({mount});
})();
