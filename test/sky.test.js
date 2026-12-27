import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('open sky: full in the open, less beside a tall wall, more again higher up', async () => {
  const { instance: { exports: e } } = await WebAssembly.instantiate(readFileSync(new URL('../src/sky.wasm', import.meta.url))), N = 1024, d = new Float32Array(e.memory.buffer, e.dirs(), 24);
  for (let i = 0; i < 12; i++) { const a = (i + 0.5) / 6 * Math.PI; d[i * 2] = Math.cos(a); d[i * 2 + 1] = Math.sin(a); }
  const h = new Uint8Array(e.memory.buffer, e.height(), N * N); for (let y = 300; y < 700; y++) for (let x = 500; x < 520; x++) h[y * N + x] = 40; // a 16 m wall, 0.4 m per step
  e.run(e.dirs()); const at = (x, y, l) => new Uint8Array(e.memory.buffer, e.sky(), N * N * 4)[(y * N + x) * 4 + l];
  assert.ok(at(100, 100, 0) >= 254); assert.ok(at(522, 500, 0) < 160, `beside the wall ${at(522, 500, 0)}`); assert.ok(at(522, 500, 0) < at(540, 500, 0)); assert.ok(at(522, 500, 2) > at(522, 500, 0)); assert.ok(at(522, 500, 3) >= 254); assert.ok(at(0, 0, 0) >= 254, 'edges stay in bounds');
});
