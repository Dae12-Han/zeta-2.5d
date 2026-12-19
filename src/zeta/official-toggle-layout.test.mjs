import test from 'node:test';
import assert from 'node:assert/strict';
import layout from './official-toggle-layout.js';

const {toggleSlot} = layout;
const viewport = {width: 320, height: 500};
const normal = {width: 100, height: 32};
const compact = {width: 44, height: 32};
const rail = (left, right) => ({left, right, top: 0, bottom: 500});

test('prefer the top right, then the left, then the widest interior gap', () => {
  assert.deepEqual(toggleSlot([], normal, viewport), {top: 10, right: 10});
  assert.deepEqual(toggleSlot([rail(240, 320)], normal, viewport), {top: 10, right: 210});
  const rails = [rail(0, 20), rail(130, 140), rail(280, 320)];
  assert.deepEqual(toggleSlot(rails, normal, viewport), {top: 10, right: 60});
});

test('a narrow gap can fit the compact button but a covered viewport has no slot', () => {
  const sides = [rail(0, 134), rail(186, 320)];
  assert.equal(toggleSlot(sides, normal, viewport), null);
  assert.deepEqual(toggleSlot(sides, compact, viewport), {top: 10, right: 138});
  assert.equal(toggleSlot([rail(0, 320)], compact, viewport), null);
});

test('move below a control without rounding into it or clipping the bottom', () => {
  const bar = [{...rail(0, 320), bottom: 48.3}];
  assert.deepEqual(toggleSlot(bar, normal, {width: 320, height: 81}), {top: 49, right: 10});
  assert.equal(toggleSlot(bar, normal, {width: 320, height: 80}), null);
});
