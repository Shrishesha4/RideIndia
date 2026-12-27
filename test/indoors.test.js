import { test } from 'node:test'; import assert from 'node:assert/strict'; import { World } from '../src/world.js';
test('a point is indoors only within the outer walls, also in the notch of an L-shaped house', () => {
  const P = [[100, 100], [500, 100], [500, 300], [300, 300], [300, 500], [100, 500]], bx = P.map((p) => p[0]), by = P.map((p) => p[1]), cells = Array.from({ length: 1600 }, () => []); // an L, in tenths of a metre
  P.forEach((_, a) => { const b = (a + 1) % 6; for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) { const lo = (v) => (v - 4) * 320, hit = (u, v, k) => Math.max(u, v) >= lo(k) && Math.min(u, v) <= lo(k) + 320; if (hit(bx[a], bx[b], i) && hit(by[a], by[b], j)) cells[j * 40 + i].push(a, b, 0); } });
  const start = [0], items = []; for (const c of cells) { items.push(...c); start.push(items.length); } const w = { around: () => [{ c: { x: 0, z: 0 }, data: { bx, by, walls: { start, items } } }] }, at = (x, y) => World.prototype.indoors.call(w, x, -y);
  assert.deepEqual([at(20, 20), at(40, 20), at(20, 40), at(40, 40), at(5, 20), at(60, 20), at(20, 60)], [true, true, true, false, false, false, false]);
});
