// Off the main thread: download a square, decode it, and build GPU-ready arrays. Coordinates are square-local: x east, y up, z south.
import { gunzip, decode } from './pack.js';
import { terrainAt, N, CELL, PACK } from './ground.js';
import { hash, rnd } from './hash.js';
import { detail, occupancy, trees } from './detail.js';
import { Earcut } from 'three/src/extras/Earcut.js';
import { SITES } from './sites.js';
import skyUrl from './sky.wasm?url';

// Ground classes as colour channels: red plants, green sand, blue farm soil, green+blue paving, white water, black bare earth.
const VEG = '#d00', SAND = '#0f0', FARM = '#00d', PAVE = '#0ff', WET = '#fff', AREA = { 0: SAND, 1: WET, 2: '#b00', 3: SAND, 4: '#f00', 5: '#a00', 6: '#c00', 7: '#e00', 8: FARM, 9: '#e00', 10: SAND, 11: WET, 12: '#500', 13: '#300', 14: PAVE, 15: null, 16: '#a00', 17: PAVE, 18: null, 19: '#400', 20: '#900', 21: WET };
const cache = new Map();

async function load(key, url) {
  if (!cache.has(key)) {
    cache.set(key, (async () => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      return clearSites(decode(await gunzip(await r.arrayBuffer())), key);
    })());
    cache.get(key).catch(() => cache.delete(key));
    if (cache.size > 24) cache.delete(cache.keys().next().value);
  }
  return cache.get(key);
}

/** Plain mapped blocks make way for the modelled landmarks. Squares are keyed by column and row; the map origin is square 412, 1409. */
function clearSites(d, key) {
  const [a, b] = key.split('_').map(Number), X = (a - 412) * PACK, Z = (1409 - b) * PACK, near = SITES.filter((s) => s.x > X - 60 && s.x < X + PACK + 60 && s.z < Z + 60 && s.z > Z - PACK - 60); if (!near.length || !d.bn) return d;
  const o = { bn: [], br: [], bx: [], by: [], bh: [], bk: [] }; let r = 0, p = 0; for (let i = 0; i < d.bn.length; i++) { const r0 = r, p0 = p; for (let k = 0; k < d.bn[i]; k++) p += d.br[r++]; let x = 0, z = 0; for (let k = p0; k < p; k++) { x += d.bx[k]; z += d.by[k]; } x = X + x / (p - p0) / 10; z = Z - z / (p - p0) / 10; if (near.some((s) => Math.hypot(s.x - x, s.z - z) < s.clear)) continue; o.bn.push(d.bn[i]); o.bh.push(d.bh[i]); o.bk.push(d.bk[i]); for (let k = r0; k < r; k++) o.br.push(d.br[k]); for (let k = p0; k < p; k++) { o.bx.push(d.bx[k]); o.by.push(d.by[k]); } }
  for (const k in o) d[k] = Int32Array.from(o[k]); return d;
}

function eachPoly(d, n, r, x, y, fn) {
  let ring = 0, at = 0;
  for (let i = 0; i < (d[n]?.length ?? 0); i++) {
    const start = at, r0 = ring;
    for (let k = 0; k < d[n][i]; k++) at += d[r][ring++];
    fn(i, start, at, r0, ring);
  }
}

function paintGround(d, size) {
  const cv = new OffscreenCanvas(size, size), g = cv.getContext('2d', { alpha: false }), s = size / PACK, urban = Math.min(1, (d.bn?.length ?? 0) / 900);
  g.fillStyle = `rgb(${Math.round(120 * (1 - urban) ** 1.5 + 14)},0,0)`; g.fillRect(0, 0, size, size);
  g.setTransform(s / 10, 0, 0, -s / 10, 0, size); // draw in decimetres, north up
  const path = (x, y, from, to) => { g.moveTo(x[from], y[from]); for (let i = from + 1; i < to; i++) g.lineTo(x[i], y[i]); };
  const areas = (wet) => eachPoly(d, 'an', 'ar', 'ax', 'ay', (i, a, b, r0, r1) => {
    const c = AREA[d.ak[i]]; if (!c || (c === WET || d.ak[i] === 0) !== wet) return;
    g.beginPath(); let p = a;
    for (let r = r0; r < r1; r++) { path(d.ax, d.ay, p, p += d.ar[r]); g.closePath(); }
    g.fillStyle = c; g.fill('evenodd');
  });
  areas(false);
  g.globalAlpha = 0.75; g.fillStyle = urban > 0.5 ? '#044' : '#000'; // swept earth and cement around homes
  eachPoly(d, 'bn', 'br', 'bx', 'by', (i, a, b) => {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let k = a; k < b; k++) { x0 = Math.min(x0, d.bx[k]); x1 = Math.max(x1, d.bx[k]); y0 = Math.min(y0, d.by[k]); y1 = Math.max(y1, d.by[k]); }
    g.fillRect(x0 - 35, y0 - 35, x1 - x0 + 70, y1 - y0 + 70);
  });
  g.globalAlpha = 1; g.lineCap = g.lineJoin = 'round';
  const lines = (test, style, extra) => { let at = 0; for (let i = 0; i < (d.rn?.length ?? 0); i++) { const n = d.rn[i]; if (test(d.rc[i], d.rf[i])) { g.beginPath(); path(d.rx, d.ry, at, at + n); g.strokeStyle = style; g.lineWidth = d.rw[i] * 2 + extra; g.stroke(); } at += n; } };
  lines((c, f) => c < 40 && !(f & 1), urban > 0.5 ? '#077' : '#100', 26); areas(true); lines((c) => c >= 40 && c < 50, WET, 0); lines((c) => c >= 50, PAVE, 0);
  return cv.transferToImageBitmap();
}

function tint(d) { // satellite ground colour, one sample every 16 m
  const n = 65 * 65, out = new Uint8Array(n * 4); for (let j = 0; j < 65; j++) for (let i = 0; i < 65; i++) { const a = j * 65 + i, b = ((64 - j) * 65 + i) * 4; out[b] = d.sr ? d.sr[a] * 4 : 118; out[b + 1] = d.sg ? d.sg[a] * 4 : 108; out[b + 2] = d.sb ? d.sb[a] * 4 : 84; out[b + 3] = 255; } return out;
}

// Which walls face a street, and how big a street: 0 none, 1 lane, 2 local road, 3 main road.
function streets(d) {
  const G = 64, cells = new Map(); let at = 0;
  for (let i = 0; i < (d.rn?.length ?? 0); i++) { const n = d.rn[i], c = d.rc[i]; if (c <= 8 && !((d.rf[i] & 1) && d.rz[at + (n >> 1)] > 25)) for (let k = at; k < at + n - 1; k++) { const s = [d.rx[k], d.ry[k], d.rx[k + 1] - d.rx[k], d.ry[k + 1] - d.ry[k], d.rw[i], c <= 3 ? 3 : c <= 5 ? 2 : 1]; const L = Math.max(1, Math.ceil(Math.hypot(s[2], s[3]) / 160)); for (let q = 0; q <= L; q++) { const key = Math.floor((s[0] + s[2] * q / L) / 160) * 1024 + Math.floor((s[1] + s[3] * q / L) / 160); let a = cells.get(key); if (!a) cells.set(key, a = new Set()); a.add(s); } } at += n; }
  return (x, y, nx, ny) => { const px = x + nx * 30, py = y + ny * 30, gx = Math.floor(px / 160), gy = Math.floor(py / 160); let best = 0; for (let i = gx - 1; i <= gx + 1; i++) for (let j = gy - 1; j <= gy + 1; j++) for (const s of cells.get(i * 1024 + j) ?? []) { if (s[5] <= best) continue; const L = s[2] * s[2] + s[3] * s[3] || 1, t = Math.min(1, Math.max(0, ((px - s[0]) * s[2] + (py - s[1]) * s[3]) / L)), dx = s[0] + s[2] * t - x, dy = s[1] + s[3] * t - y, D = Math.hypot(dx, dy); if (D < s[4] + (s[5] === 3 ? 95 : 60) && dx * nx + dy * ny > 0.35 * D) best = s[5]; } return best; };
}

// 4 m mask of inland water, so nobody rides across a lake.
function wetMask(d) {
  const cv = new OffscreenCanvas(256, 256), g = cv.getContext('2d', { willReadFrequently: true }); g.setTransform(0.025, 0, 0, -0.025, 0, 256);
  eachPoly(d, 'an', 'ar', 'ax', 'ay', (i, a, b, r0, r1) => { if (d.ak[i] !== 1) return; g.beginPath(); let p = a; for (let r = r0; r < r1; r++) { for (let k = 0; k < d.ar[r]; k++, p++) k ? g.lineTo(d.ax[p], d.ay[p]) : g.moveTo(d.ax[p], d.ay[p]); g.closePath(); } g.fill('evenodd'); });
  let at = 0; for (let i = 0; i < (d.rn?.length ?? 0); i++) { const n = d.rn[i]; if ((d.rc[i] === 40 || d.rc[i] === 41) && d.rw[i] >= 60) { g.beginPath(); for (let k = 0; k < n; k++) k ? g.lineTo(d.rx[at + k], d.ry[at + k]) : g.moveTo(d.rx[at], d.ry[at]); g.lineWidth = d.rw[i] * 2; g.stroke(); } at += n; }
  const px = g.getImageData(0, 0, 256, 256).data, out = new Uint8Array(65536); for (let i = 0; i < 65536; i++) out[i] = px[i * 4 + 3] > 127 ? 1 : 0; return out;
}

function terrain(ter) {
  const pos = new Float32Array(N * N * 3), nor = new Int8Array(N * N * 4), at = (i, j) => ter[Math.min(Math.max(j, 0), N - 1) * N + Math.min(Math.max(i, 0), N - 1)] / 10;
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) {
    pos.set([i * CELL, at(i, j), -j * CELL], k * 3);
    const nx = at(i - 1, j) - at(i + 1, j), nz = at(i, j + 1) - at(i, j - 1), l = 127 / Math.hypot(nx, 2 * CELL, nz);
    nor.set([nx * l, 2 * CELL * l, nz * l, 0], k * 4);
  }
  return { pos, nor };
}

class Mesh {
  constructor() { this.p = []; this.a = []; this.i = []; }
  v(x, y, z, a, b, c, d) { this.p.push(x, y, z); this.a.push(a, b, c, d); return this.p.length / 3 - 1; }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  done() { return this.i.length ? { pos: new Float32Array(this.p), att: new Float32Array(this.a), idx: new Uint32Array(this.i) } : null; }
}

// Attribute per road vertex: across (-1..1), metres along, surface code, half width. Codes >= 100 are plain concrete.
function roads(d, far) {
  const flat = new Mesh(), deck = new Mesh(), list = [], piers = []; let at = 0;
  for (let i = 0; i < (d.rn?.length ?? 0); i++) { list.push([i, at]); at += d.rn[i]; }
  const lines = list.filter(([i]) => (d.rc[i] === 31 || d.rc[i] === 32) && d.rf[i] & 1), sister = (self, x, z) => { let best = null, bd = 7; for (const [i, a] of lines) if (i !== self) for (let k = a; k < a + d.rn[i] - 1; k++) { const x0 = d.rx[k] / 10, z0 = -d.ry[k] / 10, ex = d.rx[k + 1] / 10 - x0, ez = -d.ry[k + 1] / 10 - z0, t = Math.min(1, Math.max(0, ((x - x0) * ex + (z - z0) * ez) / (ex * ex + ez * ez || 1))), X = x0 + ex * t, Z = z0 + ez * t, D = Math.hypot(X - x, Z - z); if (D < bd && D > 2.4) { bd = D; best = [X, Z, i]; } } return best; }; // the other track of the same line
  const rank = (c) => (c >= 30 ? 20 : 15 - c);
  list.sort((a, b) => rank(d.rc[a[0]]) - rank(d.rc[b[0]]));
  const jobs = []; for (const [i, from] of list) jobs.push([i, from, false]);
  for (const [i, from, walk] of jobs) {
    const c = d.rc[i], fl = d.rf[i], n = d.rn[i], bridge = fl & 1, metro = bridge && (c === 31 || c === 32), hw = metro ? 2.25 : d.rw[i] / 10 + (walk ? 2.1 : 0);
    if (c >= 40 || (far && c > 7 && c < 30)) continue;
    const code = walk ? 97 + (fl & 2 ? 0.5 : 0) : c + (fl & 4 ? 50 : 0) + (fl & 2 ? 0.5 : 0), pts = [];
    for (let k = 0; k < n; k++) {
      const x = d.rx[from + k] / 10, z = -d.ry[from + k] / 10, h = d.rz[from + k] / 10, q = pts.at(-1);
      if (q) {
        const L = Math.hypot(x - q[0], z - q[1]); if (L < 0.05) continue;
        const m = metro ? Math.ceil(L / 14) : bridge ? 1 : Math.ceil(L / (far ? 64 : 16));
        for (let s = 1; s < m; s++) pts.push([q[0] + (x - q[0]) * s / m, q[1] + (z - q[1]) * s / m, bridge ? q[2] + (h - q[2]) * s / m : 0]);
      }
      pts.push([x, z, h]);
    }
    if (pts.length < 2) continue;
    const M = bridge ? deck : flat, y = (x, z, h) => terrainAt(d.ter, x, z) + h + 0.05;
    if (!bridge && !far && !walk && hw > 1.5) for (const e of [0, pts.length - 1]) { // round ends close the gaps at junctions
      const [x, z] = pts[e], o = M.v(x, y(x, z, 0), z, 0.5, c, code >= 50 ? 98 : 99, hw); let prev = -1;
      for (let s = 0; s <= 10; s++) { const t = s / 10 * Math.PI * 2, X = x + Math.cos(t) * hw, Z = z - Math.sin(t) * hw, v = M.v(X, y(X, Z, 0), Z, 0.5, c, code >= 50 ? 98 : 99, hw); if (prev >= 0) M.i.push(o, prev, v); prev = v; }
    }
    let along = 0, pl = -1, pr = -1, last = null, pier = 12, span = 13;
    for (let k = 0; k < pts.length; k++) {
      const [x, z, h] = pts[k], a = pts[k - 1] ?? pts[k], b = pts[k + 1] ?? pts[k];
      let ax = x - a[0], az = z - a[1], bx = b[0] - x, bz = b[1] - z; const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1;
      ax /= la; az /= la; bx /= lb; bz /= lb; if (k) along += la; if (!k) { ax = bx; az = bz; } if (k === pts.length - 1) { bx = ax; bz = az; }
      let nx = -(az + bz), nz = ax + bx; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
      const m = hw / Math.max(0.5, nx * -az + nz * ax), rx = x + nx * m, rz = z + nz * m, lx = x - nx * m, lz = z - nz * m;
      const yr = bridge ? y(x, z, h) : y(rx, rz, 0), yl = bridge ? yr : y(lx, lz, 0);
      const l = M.v(lx, yl, lz, -1, along, code, hw), r = M.v(rx, yr, rz, 1, along, code, hw);
      const site = c === 32 ? rnd(hash((x / 90 | 0) * 977 + (z / 90 | 0)), 5) : 1; // lines still being built: bare columns, capped columns, or finished deck, stretch by stretch
      if (metro) { span += la; if (!far && span >= 27 && h > 4) { span = 0; const mate = sister(i, x, z); if (!mate || mate[2] < i) { const mx = mate ? (x + mate[0]) / 2 : x, mz = mate ? (z + mate[1]) / 2 : z, g = terrainAt(d.ter, mx, mz) - 0.4, reach = mate ? Math.hypot(x - mate[0], z - mate[1]) / 2 + 2 : 1.9, top = yr - 1.75, ring = (y0, r0, x0, y1, r1, x1, code) => { let q = null; for (let e = 0; e <= 10; e++) { const a = e / 10 * Math.PI * 2, C = Math.cos(a), S = Math.sin(a), A = M.v(mx + nx * C * r0 * x0 + ax * S * r0, y0, mz + nz * C * r0 * x0 + az * S * r0, 0, 0, code, 1), B = M.v(mx + nx * C * r1 * x1 + ax * S * r1, y1, mz + nz * C * r1 * x1 + az * S * r1, 0, 0, code, 1); if (q) { M.quad(q[0], A, B, q[1]); M.quad(A, q[0], q[1], B); } q = [A, B]; } }; ring(g, 1.05, 1, site < 0.28 ? top - 2.2 : top - 1.6, 1.05, 1, 100); if (site >= 0.28) { ring(top - 1.6, 1.05, 1, top - 0.5, 1.15, reach / 1.15, 100); ring(top - 0.5, 1.15, reach / 1.15, top, 1.15, reach / 1.15, 100); } else for (let e = 0; e < 9; e++) { const a = e / 9 * 6.283, X = mx + Math.cos(a) * 0.85, Z = mz + Math.sin(a) * 0.85, A = M.v(X, top - 2.3, Z, 0, 0, 102.4, 1), B = M.v(X + 0.07, top - 2.3, Z, 0, 0, 102.4, 1), C = M.v(X + 0.07, top - 0.4, Z, 0, 0, 102.4, 1), D = M.v(X, top - 0.4, Z, 0, 0, 102.4, 1); M.quad(A, B, C, D); M.quad(B, A, D, C); } piers.push(mx, mz, 1.1, top); } } }
      if (c === 32 && site < 0.55) { last = null; pl = -1; along += 0; continue; }
      if (pl >= 0) M.quad(pr, r, l, pl);
      if (bridge && last) {
        const wall = (x0, y0, z0, x1, y1, z1, lo, hi, out) => { const A = M.v(x0, y0 + lo, z0, 0, 0, 100, 1), B = M.v(x1, y1 + lo, z1, 0, 0, 100, 1), C = M.v(x1, y1 + hi, z1, 0, 0, 101, 1), D = M.v(x0, y0 + hi, z0, 0, 0, 101, 1); out ? M.quad(A, B, C, D) : M.quad(B, A, D, C); };
        const up = Math.min(h, last.h) > 2 ? 0.9 : 0;
        for (const [x0, z0, x1, z1, s] of [[last.lx, last.lz, lx, lz, 0], [last.rx, last.rz, rx, rz, 1]]) { wall(x0, last.y, z0, x1, yr, z1, metro ? -1.75 : -1.1, up, s); if (up) wall(x0, last.y, z0, x1, yr, z1, 0, up, 1 - s); }
        const low = metro ? 1.75 : 1.1, A = M.v(last.lx, last.y - low, last.lz, 0, 0, 102, 1), B = M.v(last.rx, last.y - low, last.rz, 0, 0, 102, 1), C = M.v(rx, yr - low, rz, 0, 0, 102, 1), D = M.v(lx, yr - low, lz, 0, 0, 102, 1); M.quad(A, D, C, B);
        pier += la;
        if (!far && !metro && pier > 25 && h > 3.5) { pier = 0; piers.push(x, z, 0.9, yr - 1.1); const w = Math.min(hw * 0.4, 1.6), g = terrainAt(d.ter, x, z), P = [[-w, -.7], [w, -.7], [w, .7], [-w, .7]].map(([s, t]) => [x + nx * s + ax * t, z + nz * s + az * t]); for (let q = 0; q < 4; q++) { const [x0, z0] = P[q], [x1, z1] = P[(q + 1) % 4]; wall(x1, yr, z1, x0, yr, z0, g - yr, -1.05, 1); wall(x1, yr, z1, x0, yr, z0, g - yr, -1.05, 0); } }
      }
      last = { lx, lz, rx, rz, y: yr, h }; pl = l; pr = r;
    }
  }
  return { flat: flat.done(), deck: deck.done(), piers: new Float32Array(piers) };
}

function buildings(d, far, white) {
  const count = d.bn?.length ?? 0, base = new Float32Array(count), street = streets(d), meta = [], Q = [0, 1, 2, 3].map(() => ({ nv: 0, ni: 0, list: [] }));
  eachPoly(d, 'bn', 'br', 'bx', 'by', (i, a, b, r0, r1) => {
    let lo = 1e9, sx = 0, sy = 0, area = 0;
    for (let k = a; k < b; k++) { lo = Math.min(lo, terrainAt(d.ter, d.bx[k] / 10, -d.by[k] / 10)); sx += d.bx[k]; sy += d.by[k]; }
    for (let k = a, e = a + d.br[r0]; k < e; k++) { const m = k + 1 === e ? a : k + 1; area += d.bx[k] * d.by[m] - d.bx[m] * d.by[k]; }
    base[i] = Math.max(lo, 0.3) - 0.2; area = Math.abs(area) / 200;
    if (far && (d.bh[i] < 45 || area < 45)) return;
    const n = b - a, q = Q[(sx / n > 5120 ? 1 : 0) + (sy / n > 5120 ? 2 : 0)], holes = [];
    for (let r = r0, p = 0; r < r1 - 1; r++) holes.push(p += d.br[r]);
    const flat = new Array(n * 2); for (let k = 0; k < n; k++) { flat[k * 2] = d.bx[a + k]; flat[k * 2 + 1] = d.by[a + k]; }
    const tri = Earcut.triangulate(flat, holes.length ? holes : undefined, 2);
    const lip = !far && d.bh[i] > 32 && ![4, 10].includes(d.bk[i] & 31); q.nv += n * (lip ? 9 : 5); q.ni += n * (lip ? 12 : 6) + tri.length; q.list.push([i, a, r0, r1, n, tri, area, lip]);
  });
  const out = Q.map((q) => {
    if (!q.ni) return null;
    const pos = new Float32Array(q.nv * 3), nor = new Int8Array(q.nv * 4), uv = new Uint16Array(q.nv * 4), info = new Uint8Array(q.nv * 4), idx = new Uint32Array(q.ni); let v = 0, t = 0;
    const put = (x, y, z, nx, ny, nz, u, w, seed, i, len = 0, flags = 0) => { pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z; nor[v * 4] = nx; nor[v * 4 + 1] = ny; nor[v * 4 + 2] = nz; uv[v * 4] = u; uv[v * 4 + 1] = w; uv[v * 4 + 2] = len; uv[v * 4 + 3] = flags; info[v * 4] = seed; info[v * 4 + 1] = d.bk[i] & 31 || (white && !d.bk[i] ? 13 : 0); info[v * 4 + 2] = Math.min(255, Math.max(1, Math.round((d.bh[i] - 5) / 31))); info[v * 4 + 3] = ny ? 255 : 0; return v++; };
    for (const [i, a, r0, r1, n, tri, area, lip] of q.list) {
      const y0 = base[i], h = d.bh[i] / 10 + 0.2, y1 = y0 + h, seed = hash(d.bx[a] * 7919 + d.by[a]) & 255; let p = a;
      for (let r = r0; r < r1; r++) {
        const m = d.br[r]; let A = 0; for (let k = 0; k < m; k++) { const s = p + k, e = p + (k + 1) % m; A += d.bx[s] * d.by[e] - d.bx[e] * d.by[s]; }
        const ccw = (A > 0) === (r === r0);
        for (let k = 0; k < m; k++) {
          let s = p + k, e = p + (k + 1) % m; if (!ccw) [s, e] = [e, s];
          const x0 = d.bx[s] / 10, z0 = -d.by[s] / 10, x1 = d.bx[e] / 10, z1 = -d.by[e] / 10, L = Math.hypot(x1 - x0, z1 - z0) || 1, nx = -(z1 - z0) / L * 127, nz = (x1 - x0) / L * 127, u = Math.min(L * 50, 65535), w = h * 50, st = street((d.bx[s] + d.bx[e]) / 2, (d.by[s] + d.by[e]) / 2, nx / 127, -nz / 127), fl = st + 16 * (k & 63); if (!far) meta.push(i, s, e, st, k & 63, seed);
          const o = put(x0, y0, z0, nx, 0, nz, 0, 0, seed, i, u, fl); put(x1, y0, z1, nx, 0, nz, u, 0, seed, i, u, fl); put(x1, y1, z1, nx, 0, nz, u, w, seed, i, u, fl); put(x0, y1, z0, nx, 0, nz, 0, w, seed, i, u, fl);
          idx[t++] = o; idx[t++] = o + 1; idx[t++] = o + 2; idx[t++] = o; idx[t++] = o + 2; idx[t++] = o + 3;
          if (lip) { const g = nx / 127 * -0.12, j = nz / 127 * -0.12, b = y1 - 0.9, w = put(x1 + g, b, z1 + j, -nx, 0, -nz, 0, 200, seed, i, 50, 0); put(x0 + g, b, z0 + j, -nx, 0, -nz, u, 200, seed, i, 50, 0); put(x0 + g, y1, z0 + j, -nx, 0, -nz, u, 245, seed, i, 50, 0); put(x1 + g, y1, z1 + j, -nx, 0, -nz, 0, 245, seed, i, 50, 0); idx[t++] = w; idx[t++] = w + 1; idx[t++] = w + 2; idx[t++] = w; idx[t++] = w + 2; idx[t++] = w + 3; }
        }
        p += m;
      }
      const o = v; for (let k = 0; k < n; k++) put(d.bx[a + k] / 10, lip ? y1 - 0.9 : y1, -d.by[a + k] / 10, 0, 127, 0, 0, 0, seed, i);
      for (let k = 0; k < tri.length; k += 3) { // make every roof triangle face up
        const [A, B, C] = [tri[k], tri[k + 1], tri[k + 2]], cr = (d.bx[a + B] - d.bx[a + A]) * (d.by[a + C] - d.by[a + A]) - (d.bx[a + C] - d.bx[a + A]) * (d.by[a + B] - d.by[a + A]);
        idx[t++] = o + A; idx[t++] = o + (cr > 0 ? B : C); idx[t++] = o + (cr > 0 ? C : B);
      }
    }
    return { pos, nor, uv, info, idx };
  });
  return { out, base, meta: new Int32Array(meta) };
}

// 32 m lookup grid of building edges for collisions: only nearby walls are ever tested.
function walls(d) {
  const G = 40, cells = Array.from({ length: G * G }, () => []), cell = (v) => Math.min(Math.max(Math.floor(v / 320) + 4, 0), G - 1);
  eachPoly(d, 'bn', 'br', 'bx', 'by', (i, a, b, r0, r1) => {
    let p = a;
    for (let r = r0; r < r1; r++) { const m = d.br[r];
      for (let k = 0; k < m; k++) { const s = p + k, e = p + (k + 1) % m;
        for (let gx = cell(Math.min(d.bx[s], d.bx[e])); gx <= cell(Math.max(d.bx[s], d.bx[e])); gx++) for (let gy = cell(Math.min(d.by[s], d.by[e])); gy <= cell(Math.max(d.by[s], d.by[e])); gy++) cells[gy * G + gx].push(s, e, i); }
      p += m; }
  });
  const start = new Uint32Array(G * G + 1); cells.forEach((c, i) => { start[i + 1] = start[i] + c.length; });
  const items = new Uint32Array(start[G * G]); cells.forEach((c, i) => items.set(c, start[i]));
  return { start, items };
}

const extra = (d, key) => { // worked out once per square, only when first needed
  if (d.occ) return; const w = WHITE.has(key); d.occ = occupancy(d, eachPoly); d.kinds = Uint8Array.from(d.bk ?? [], (k) => k & 31 || (w ? 13 : 0));
};
const WHITE = new Set(['363_1289', '364_1289', '364_1288', '364_1290']); // Pondicherry's White Town

// Open sky above every metre of the square, worked out by a small WebAssembly program: r, g, b, a = 0.6, 4, 10 and 22 m up.
let sky = null;
async function openSky(d, list) {
  if (!sky) sky = WebAssembly.instantiateStreaming(fetch(skyUrl)).then(({ instance: { exports: e } }) => { const a = new Float32Array(e.memory.buffer, e.dirs(), 24); for (let i = 0; i < 12; i++) { const t = (i + 0.5) / 6 * Math.PI; a[i * 2] = Math.cos(t); a[i * 2 + 1] = Math.sin(t); } return e; });
  const e = await sky, S = 1024, cv = new OffscreenCanvas(S, S), g = cv.getContext('2d', { willReadFrequently: true }); g.setTransform(0.1, 0, 0, -0.1, 0, S);
  eachPoly(d, 'bn', 'br', 'bx', 'by', (i, a, b, r0, r1) => { const v = Math.min(255, Math.max(1, d.bh[i] / 4 | 0)); g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); let p = a; for (let r = r0; r < r1; r++) { for (let k = 0; k < d.br[r]; k++, p++) k ? g.lineTo(d.bx[p], d.by[p]) : g.moveTo(d.bx[p], d.by[p]); g.closePath(); } g.fill('evenodd'); });
  const px = g.getImageData(0, 0, S, S).data, H = new Uint8Array(e.memory.buffer, e.height(), S * S); for (let i = 0; i < S * S; i++) H[i] = px[i * 4 + 3] > 127 ? px[i * 4] : 0;
  e.run(e.dirs()); const out = new Uint8Array(e.memory.buffer, e.sky(), S * S * 4).slice();
  for (let i = 0; i < list.length; i += 6) { const X = list[i], Z = list[i + 2] + S, h = list[i + 3], R = Math.min(9, h * 0.42); if (h < 2.5) continue; for (let y = Math.max(0, Z - R | 0); y <= Math.min(S - 1, Z + R); y++) for (let x = Math.max(0, X - R | 0); x <= Math.min(S - 1, X + R); x++) { const q = Math.hypot(x - X, y - Z) / R; if (q > 1) continue; const k = (y * S + x) * 4, f = 0.42 + 0.58 * q * q; out[k] *= f; if (h > 7) out[k + 1] *= f; } }
  return out;
}

self.onmessage = async ({ data: { id, key, url, far, tex, tile, coast } }) => {
  try {
    if (tile) { const d = await load(key, url); if (!d.meta) { const b = buildings(d, false, WHITE.has(key)); d.meta = b.meta; d.base = b.base; } extra(d, key); const r = { id, key, tile, ...detail(d, d.occ, tile[0], tile[1]) }, move = [r.raise.buffer, r.lie.buffer, r.lamps.buffer]; const walk = (o) => { if (ArrayBuffer.isView(o)) move.push(o.buffer); else if (o && typeof o === 'object') Object.values(o).forEach(walk); }; walk([r.flags, r.solid, r.trim, r.signs, r.inst]); return postMessage(r, move); }
    const d = await load(key, url), t0 = performance.now(), b = buildings(d, far, WHITE.has(key)), msg = { id, key, far, ground: paintGround(d, tex), tint: tint(d), terrain: terrain(d.ter), roads: roads(d, far), buildings: b.out };
    msg.data = { ter: d.ter.slice() };
    if (!far) Object.assign(msg.data, { walls: walls(d), wet: wetMask(d), base: b.base, meta: b.meta }, Object.fromEntries(['bx', 'by', 'bh', 'rn', 'rc', 'rw', 'rf', 'ri', 'rx', 'ry', 'rz', 'pk', 'px', 'py'].map((k) => [k, (d[k] ?? new Int32Array()).slice()])), { names: d.names });
    extra(d, key); if (!far) { msg.data.kinds = d.kinds.slice(); d.meta = b.meta.slice(); d.base = b.base.slice(); } msg.trees = trees(d, d.occ, key, coast ?? 0.2);
    if (!far) msg.sky = await openSky(d, msg.trees);
    msg.ms = performance.now() - t0;
    const move = [msg.ground], walk = (o) => { if (ArrayBuffer.isView(o)) move.push(o.buffer); else if (o && typeof o === 'object' && !(o instanceof ImageBitmap)) Object.values(o).forEach(walk); };
    walk(msg); postMessage(msg, move);
  } catch (e) { postMessage({ id, key, error: String(e) }); }
};
