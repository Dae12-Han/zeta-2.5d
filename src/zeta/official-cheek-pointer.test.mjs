import test from 'node:test';
import assert from 'node:assert/strict';
import './official-cheek-pointer.js';

// Browser automation cannot reliably force a batch of coalesced mouse samples.
test('viewport exit in a batch or on release cancels before forwarding the event', () => {
  const listeners = {};
  const doc = {
    defaultView: {innerWidth: 320, innerHeight: 500, addEventListener() {}},
    addEventListener(type, listener) { listeners[type] = listener; }
  };
  let captured = false;
  const target = {
    setPointerCapture() { captured = true; },
    hasPointerCapture() { return captured; },
    releasePointerCapture() { captured = false; }
  };
  const calls = [];
  globalThis.ZetaOfficialCheekPointer.mount({
    doc, signal: new AbortController().signal, pick: () => ({}),
    session: {
      down: () => true, move: () => calls.push('move'),
      up: () => calls.push('up'), cancel: () => calls.push('cancel')
    }
  });
  const point = (clientX, clientY, pointerId = 1) => ({clientX, clientY, pointerId});
  function send(type, position, history = []) {
    listeners[type]({
      type, target, isTrusted: true, isPrimary: true, pointerType: 'mouse', ...position,
      button: 0, buttons: type === 'pointerup' ? 0 : 1, getCoalescedEvents: () => history,
      preventDefault() {}, stopImmediatePropagation() {}
    });
  }
  const center = point(160, 250);
  send('pointerdown', center);
  send('pointermove', center, [point(0, 0), point(320, 50), center]);
  assert.equal(captured, false);
  send('pointerup', center);
  send('pointerdown', center);
  send('pointerup', point(160, 500));
  assert.equal(captured, false);
  send('pointerdown', center);
  send('pointermove', center, [point(-1, 0, 2), point(0, 0), point(319.75, 499.75)]);
  send('pointerup', center);
  assert.deepEqual(calls, ['cancel', 'cancel', 'move', 'up']);
});
