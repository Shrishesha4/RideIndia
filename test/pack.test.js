import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzip, decode } from '../src/pack.js';
import { terrainAt, N } from '../src/ground.js';

const world = new URL('../public/world/', import.meta.url), manifest = JSON.parse(readFileSync(new URL('manifest.json', world)));
const keys = Object.keys(manifest.packs), sum = (a) => a.reduce((x, y) => x + y, 0);

test('every sampled square decodes and its tables agree', async () => {
  const pick = keys.filter((_, i) => i % Math.ceil(keys.length / 200) === 0);
  for (const k of pick) {
    const f = readFileSync(new URL(`${k}.bin`, world)), d = decode(await gunzip(f)); assert.equal(d.ter.length, N * N, k);
    for (const [n, r, x, y] of [['bn', 'br', 'bx', 'by'], ['an', 'ar', 'ax', 'ay']]) if (d[n]) { assert.equal(sum(d[n]), d[r].length, k); assert.equal(sum(d[r]), d[x].length, k); assert.equal(d[x].length, d[y].length, k); }
    if (d.bn) { assert.ok(d.bh.every((h) => h >= 20 && h <= 3200), `${k} heights`); assert.ok(d.br.every((n) => n >= 3), k); }
    if (d.rn) { assert.equal(sum(d.rn), d.rx.length, k); assert.ok(d.ri.every((i) => i <= d.names.length), k); assert.ok(d.rx.every((v) => v >= -1 && v <= 10241) && d.ry.every((v) => v >= -1 && v <= 10241), `${k} roads stay inside`); }
  }
});

test('ground height matches the grid at its corners and is continuous', () => {
  const ter = Int32Array.from({ length: N * N }, (_, i) => (i * 37) % 200);
  assert.equal(terrainAt(ter, 32 * 5, -32 * 7), ter[7 * N + 5] / 10);
  for (let i = 0; i < 500; i++) { const x = Math.random() * 1000, z = -Math.random() * 1000; assert.ok(Math.abs(terrainAt(ter, x, z) - terrainAt(ter, x + 1e-4, z)) < 0.01); }
});
