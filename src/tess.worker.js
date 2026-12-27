// Cuts the ground and roads around the rider into centimetre-sized triangles, away from the main thread. All coordinates are square-local.
import { terrainAt, N, CELL } from './ground.js';
import url from './tess.wasm?url';

const ready = WebAssembly.instantiateStreaming(fetch(url)).then((m) => m.instance.exports), known = new Map();

self.onmessage = async ({ data: m }) => {
  if (m.add) { known.set(m.add, m); return; } if (m.drop) { known.delete(m.drop); return; }
  const e = await ready, V = new Float32Array(e.memory.buffer, e.verts(), 1 << 21), T = new Uint32Array(e.memory.buffer, e.tris(), 3 << 19), G = new Float32Array(e.memory.buffer, e.segs(), 6 * 4096), out = [], move = [];
  const cut = (nv, nt, x, y, z, slot, ns, r = m.r, least = m.least, rate = m.rate) => { const n = e.run(nv, nt, x, y, z, r, least, rate); if (!n) return null; if (slot) e.rim(ns, slot); const v = V.slice(0, e.count() * 8), i = new Uint32Array(e.memory.buffer, e.out(), n * 3).slice(); move.push(v.buffer, i.buffer); return { v, i }; };
  for (const [key, cx, cz] of m.at) {
    const d = known.get(key); if (!d) continue; const x = m.x - cx, z = m.z - cz, r = m.r; let ns = 0, at = 0;
    for (let i = 0; i < d.rn.length; i++) { const n = d.rn[i]; if (d.rc[i] < 40 && !(d.rf[i] & 1)) for (let k = at; k < at + n - 1 && ns < 4096; k++) { const x0 = d.rx[k] / 10, z0 = -d.ry[k] / 10, x1 = d.rx[k + 1] / 10, z1 = -d.ry[k + 1] / 10, q = r + 12; if (Math.min(x0, x1) > x + q || Math.max(x0, x1) < x - q || Math.min(z0, z1) > z + q || Math.max(z0, z1) < z - q) continue; G.set([x0, z0, x1, z1, d.rc[i] === 31 || d.rc[i] === 32 ? 2.25 : d.rw[i] / 10, d.kind[i]], ns++ * 6); } at += n; }
    let nv = 0, nt = 0; const lo = (v) => Math.max(0, Math.floor((v - r) / CELL)), hi = (v) => Math.min(N - 2, Math.floor((v + r) / CELL)), h = (i, j) => d.ter[Math.min(Math.max(j, 0), N - 1) * N + Math.min(Math.max(i, 0), N - 1)] / 10, i0 = lo(x), i1 = hi(x), j0 = lo(-z), j1 = hi(-z), w = i1 - i0 + 2;
    if (i1 < i0 || j1 < j0) continue;
    for (let j = j0; j <= j1 + 1; j++) for (let i = i0; i <= i1 + 1; i++) { const nx = h(i - 1, j) - h(i + 1, j), nz = h(i, j + 1) - h(i, j - 1), l = 1 / Math.hypot(nx, 2 * CELL, nz); V.set([i * CELL, h(i, j), -j * CELL, nx * l, 2 * CELL * l, nz * l, 0, 0], nv++ * 8); if (i <= i1 && j <= j1) { const k = (j - j0) * w + i - i0; T.set([k, k + 1, k + w + 1, k, k + w + 1, k + w], nt * 3); nt += 2; } }
    const gy = m.y, land = cut(nv, nt, x, gy, z, 6, ns); let road = null;
    if (d.idx) { const map = new Map(); nv = nt = 0; const P = d.pos, A = d.att, I = d.idx, put = (q) => { let k = map.get(q); if (k === undefined) { map.set(q, k = nv++); V.set([P[q * 3], m.y, P[q * 3 + 2], A[q * 4], A[q * 4 + 1], A[q * 4 + 2], A[q * 4 + 3], 0], k * 8); } return k; };
      for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3; if (Math.min(P[a], P[b], P[c]) > x + r || Math.max(P[a], P[b], P[c]) < x - r || Math.min(P[a + 2], P[b + 2], P[c + 2]) > z + r || Math.max(P[a + 2], P[b + 2], P[c + 2]) < z - r) continue; T[nt * 3] = put(I[t]); T[nt * 3 + 1] = put(I[t + 1]); T[nt++ * 3 + 2] = put(I[t + 2]); }
      road = cut(nv, nt, x, gy, z, 7, ns); if (road) for (let i = 0, v = road.v; i < v.length; i += 8) v[i + 1] = terrainAt(d.ter, v[i], v[i + 2]) + 0.05; }
    // house walls close by: u and v along the wall, then three packed numbers (street, wall and length; seed, use and floors; facing)
    nv = nt = 0; const M = d.meta, w2 = m.walls; for (let q = 0; q < M.length; q += 6) { const a = M[q + 1], b = M[q + 2], x0 = d.bx[a] / 10, z0 = -d.by[a] / 10, x1 = d.bx[b] / 10, z1 = -d.by[b] / 10; if (Math.min(x0, x1) > x + w2 || Math.max(x0, x1) < x - w2 || Math.min(z0, z1) > z + w2 || Math.max(z0, z1) < z - w2) continue; const i = M[q], L = Math.hypot(x1 - x0, z1 - z0) || 1, U = Math.min(L * 50 | 0, 65535) / 50, h = d.bh[i] / 10 + 0.2, y0 = d.base[i], A = M[q + 3] + 16 * M[q + 4] + 1024 * Math.round(U * 20), B = M[q + 5] + 256 * d.kinds[i] + 8192 * Math.min(255, Math.max(1, Math.round((d.bh[i] - 5) / 31))), C = Math.atan2(x1 - x0, -(z1 - z0));
      if (nv + 4 > 60000) break; V.set([x0, y0, z0, 0, 0, A, B, C, x1, y0, z1, U, 0, A, B, C, x1, y0 + h, z1, U, h, A, B, C, x0, y0 + h, z0, 0, h, A, B, C], nv * 8); T.set([nv, nv + 1, nv + 2, nv, nv + 2, nv + 3], nt * 3); nv += 4; nt += 2; }
    const wall = nt ? cut(nv, nt, x, gy + 1.4, z, 0, 0, w2, 0.055, 0.036) : null;
    out.push({ key, land, road, wall });
  }
  postMessage({ x: m.x, z: m.z, r: m.r, walls: m.walls, out }, move);
};
