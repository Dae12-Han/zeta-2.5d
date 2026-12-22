(() => {
  'use strict';

  function createHandCursorView({root, signal, onLoad}) {
    let marked, previousCursor;
    // The player can draw its own pointer. Render the hand above the scene without
    // taking pointer events away from the underlying player controls.
    const hand = document.createElement('div');
    hand.setAttribute('aria-hidden', 'true');
    hand.style.cssText = 'position:fixed;left:0;top:0;width:30px;height:30px;pointer-events:none;visibility:visible;z-index:1;filter:drop-shadow(0 1px 2px #0007)';
    hand.innerHTML = `
      <svg viewBox="0 0 32 32" fill="white" stroke="#211d2b" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
        <path d="M10 28c-1-4-4-6-7-11-2-3 1-5 3-3l4 4L7 7c-.7-3 3-4 4-1l3 8V4c0-3 4-3 4 0v10l2-9c.7-3 4.7-2 4 1l-2 9 3-5c1.5-2.5 5-.7 3.5 2l-2.5 6c-1 4-3 6-4 10Z"/>
        <path d="M10 28c0-3-5-7-6-11-1-3 1-5 4-4v-2c0-4 4-5 6-3 1-3 5-3 6 0 2-2 5 0 5 3 3-1 4 2 3 6l-1 4-4 7ZM8 13l5 2c3 1 2 5-1 5l-3-1m5-11v4m6-4v5m5-2v4"/>
      </svg>`;
    const [openHand, closedHand] = hand.querySelectorAll('path');
    function handImage(src, style) {
      const image = document.createElement('img');
      image.alt = '';
      image.style.cssText = 'position:absolute;width:45px;' + style;
      image.addEventListener('load', onLoad, {once: true, signal});
      image.src = src;
      hand.append(image);
      return image;
    }
    // Pivot at the contact point, 15px from each edge of the cursor.
    const wave = handImage(chrome.runtime.getURL('src/zeta/open-hand.webp'),
      'left:-7px;top:8px;transform-origin:22px 7px;transform:rotate(-20deg)');
    const palm = handImage(chrome.runtime.getURL('src/zeta/hair-hand.webp'),
      'left:5px;top:-11px;transform-origin:10px 26px;transform:rotate(-7deg)');
    const poke = handImage(chrome.runtime.getURL('src/zeta/cheek-hand.webp'),
      'left:13px;top:-2px;transform-origin:2px 17px');
    const pinch = handImage(chrome.runtime.getURL('src/zeta/pinch-hand.webp'),
      'left:5px;top:-5px;transform-origin:10px 20px');

    function ownsCursor() {
      return marked.style.cursor === 'none' && marked.style.getPropertyPriority('cursor') === 'important';
    }
    function hideCursor(target) {
      // A page may replace its inline cursor during hover. Preserve its latest declaration.
      if (marked === target && ownsCursor()) return;
      marked = target;
      previousCursor = {value: target.style.cursor, priority: target.style.getPropertyPriority('cursor')};
      target.style.setProperty('cursor', 'none', 'important');
    }
    function clear() {
      if (marked && ownsCursor()) {
        marked.style.setProperty('cursor', previousCursor.value, previousCursor.priority);
      }
      marked?.removeAttribute('data-zeta-face-hover');
      marked = null;
      hand.remove();
    }

    function render(target, part, point, pressed, pull) {
      if (!part) return clear();
      if (marked !== target) clear();
      hideCursor(target);
      marked.dataset.zetaFaceHover = pressed ? 'down' : part;
      let state = wave.naturalWidth ? 'open' : 'fallback';
      if (pressed) {
        if (part === 'hair') state = palm.naturalWidth ? 'palm' : 'closed';
        else if (pull) state = pinch.naturalWidth ? 'pinch-' + part : 'closed';
        else state = poke.naturalWidth ? part : 'closed';
      }
      if (hand.dataset.hand !== state) {
        hand.dataset.hand = state;
        openHand.style.display = state === 'fallback' ? '' : 'none';
        wave.style.display = state === 'open' ? '' : 'none';
        closedHand.style.display = state === 'closed' ? '' : 'none';
        palm.style.display = state === 'palm' ? '' : 'none';
        poke.style.display = state === 'left' || state === 'right' ? '' : 'none';
        pinch.style.display = state.startsWith('pinch-') ? '' : 'none';
        poke.style.transform = pinch.style.transform = part === 'left' ? 'scaleX(-1)' : 'none';
      }
      if (state === 'open') wave.style.scale = part === 'left' ? '-1 1' : 'none';
      // Both the pinch image and its SVG fallback follow the stretched cheek.
      const x = point.x + (pull?.shiftX ?? 0), y = point.y + (pull?.shiftY ?? 0);
      hand.style.transform = 'translate3d(' + (x - 15) + 'px,' + (y - 15) + 'px,0)';
      if (!hand.isConnected) root.append(hand);
    }

    return {render, clear};
  }

  globalThis.ZetaOfficialHandCursorView = Object.freeze({createHandCursorView});
})();
