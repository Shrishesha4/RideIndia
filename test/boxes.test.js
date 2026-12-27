import test from 'node:test'; import assert from 'node:assert/strict'; import { boxes } from '../src/hash.js';
test('vehicle boxes: side by side, end to end, across and at an angle', () => {
  const bus = [0, 0, 0, 11, 2.8]; assert.equal(boxes(...bus, 0, -5, 0, 4, 1.8), true); // a car inside its front half
  assert.equal(boxes(...bus, 2.4, 0, 0, 4, 1.8), false); assert.equal(boxes(...bus, 2.2, 0, 0, 4, 1.8), true); // beside it
  assert.equal(boxes(...bus, 0, -7.6, 0, 4, 1.8), false); assert.equal(boxes(...bus, 0, -7.4, Math.PI, 4, 1.8), true); // nose to nose
  assert.equal(boxes(...bus, 3.5, 0, Math.PI / 2, 4, 1.8), false); assert.equal(boxes(...bus, 3.3, 0, Math.PI / 2, 4, 1.8), true); // crossing
  assert.equal(boxes(0, 0, Math.PI / 4, 4, 1, 2, 2, Math.PI / 4, 4, 1), false); // parallel on the diagonal, though their outlines touch
});
