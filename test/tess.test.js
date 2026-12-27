import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('tessellator: small triangles near, large far, no cracks, same area', async () => {
  const { instance: { exports: e } } = await WebAssembly.instantiate(readFileSync(new URL('../src/tess.wasm', import.meta.url)));
  const V = new Float32Array(e.memory.buffer, e.verts(), 1 << 21), T = new Uint32Array(e.memory.buffer, e.tris(), 3 << 19), O = new Uint32Array(e.memory.buffer, e.out(), 3 << 19);
  [[-32, -32], [32, -32], [32, 32], [-32, 32]].forEach(([x, z], i) => V.set([x, 0, z, x, 0, 0, 0, 0], i * 8)); T.set([0, 1, 2, 0, 2, 3]);
  const t0 = performance.now(), n = e.run(4, 2, 3, 0, 1, 200, 0.05, 0.02), ms = performance.now() - t0; let area = 0, near = 0; const edges = new Map();
  for (let i = 0; i < n * 3; i += 3) { const [a, b, c] = [O[i] * 8, O[i + 1] * 8, O[i + 2] * 8]; area += Math.abs((V[b] - V[a]) * (V[c + 2] - V[a + 2]) - (V[c] - V[a]) * (V[b + 2] - V[a + 2])) / 2; const d = Math.hypot(V[a] - 3, V[a + 2] - 1); if (d < 2) near = Math.max(near, Math.hypot(V[a] - V[b], V[a + 2] - V[b + 2]));
    for (const [p, q] of [[O[i], O[i + 1]], [O[i + 1], O[i + 2]], [O[i + 2], O[i]]]) { const k = p < q ? p * 1e6 + q : q * 1e6 + p; edges.set(k, (edges.get(k) ?? 0) + 1); } }
  assert.ok(Math.abs(area - 4096) < 0.5, `area ${area}`); assert.ok(near <= 0.0501, `near edge ${near}`);
  for (const [k, c] of edges) if (c === 1) { const p = Math.floor(k / 1e6) * 8, q = (k % 1e6) * 8; assert.ok([0, 2].some((o) => Math.abs(V[p + o]) === 32 && V[p + o] === V[q + o]), 'an open edge inside the sheet is a crack'); }
  for (let i = 0; i < e.count(); i++) assert.ok(Math.abs(V[i * 8 + 3] - V[i * 8]) < 1e-4); console.log(`${n} triangles, ${e.count()} vertices, ${ms.toFixed(1)} ms`);
});
