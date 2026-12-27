import * as THREE from 'three';
import { terrainAt, N, PACK } from './ground.js';
import { gunzip } from './pack.js';
import * as mats from './materials.js';
import { landH, roadH, kindOf } from './bumps.js';

const NEAR = 380, NEAR_KEEP = 620;

const terrainIndex = (() => {
  const a = [];
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const k = j * N + i; a.push(k, k + 1, k + N + 1, k, k + N + 1, k + N); }
  return new THREE.BufferAttribute(new Uint16Array(a), 1);
})();
const terrainUv = (() => {
  const a = new Float32Array(N * N * 2);
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k += 2) { a[k] = i / (N - 1); a[k + 1] = 1 - j / (N - 1); }
  return new THREE.BufferAttribute(a, 2);
})();

/** Streams map squares around the rider. World x = metres east, z = metres south of Marina Beach. */
export class World {
  constructor(scene, manifest, base, quality) {
    Object.assign(this, { scene, manifest, base, quality, squares: new Map(), queue: [], skies: [], origin: { x: 0, z: 0 }, pos: { x: 0, z: 0 }, errors: 0 });
    this.root = scene.add(new THREE.Group()).children.at(-1);
    this.job = 0;
    this.workers = Array.from({ length: Math.min(4, Math.max(2, (navigator.hardwareConcurrency || 4) - 2)) }, () => {
      const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); w.busy = 0; w.onmessage = (e) => this.receive(w, e.data); return w;
    });
  }

  worker() { const w = this.workers.reduce((a, b) => (b.busy < a.busy ? b : a)); return w.busy < 2 ? w : null; }
  corner(key) { const [a, b] = key.split('_').map(Number), [ox, oy] = this.manifest.origin; return { x: a * PACK - ox, z: -(b * PACK - oy) }; }
  keyAt(x, z) { const [ox, oy] = this.manifest.origin; return `${Math.floor((x + ox) / PACK)}_${Math.floor((oy - z) / PACK)}`; }
  static gap(c, x, z) { return Math.hypot(Math.max(c.x - x, 0, x - c.x - PACK), Math.max(z - c.z, 0, c.z - PACK - z)); }

  /** Re-centre the scene near the rider so 32-bit graphics maths never sees large numbers (no jitter 150 km out). */
  recentre(x, z) {
    const ox = Math.round(x / PACK) * PACK, oz = Math.round(z / PACK) * PACK, o = this.origin;
    if (Math.abs(x - o.x) < PACK * 1.5 && Math.abs(z - o.z) < PACK * 1.5) return;
    this.origin = { x: ox, z: oz };
    for (const s of this.squares.values()) if (s.group) this.place(s);
    this.placeFar?.();
  }
  place(s) { s.group.position.set(s.c.x - this.origin.x, 0, s.c.z - this.origin.z); s.group.updateMatrixWorld(true); }

  update(x, z, vx = 0, vz = 0) {
    this.pos = { x, z }; this.recentre(x, z); this.skyline?.(x, z);
    mats.shared.uRider.value.set(x - this.origin.x, z - this.origin.z); mats.shared.uView.value = this.quality.view;
    const view = this.quality.view, [ox, oy] = this.manifest.origin, ci = Math.floor((x + ox) / PACK), cj = Math.floor((oy - z) / PACK), r = Math.ceil(view / PACK), want = [];
    for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) {
      const key = `${i}_${j}`; if (!this.manifest.packs[key]) continue;
      let s = this.squares.get(key); const c = s?.c ?? this.corner(key), gap = World.gap(c, x, z); if (gap > view) continue;
      if (!s) this.squares.set(key, s = { key, c, level: -1, asked: -1, tries: 0 });
      const level = gap < NEAR || (s.level === 0 && gap < NEAR_KEEP) ? 0 : 1;
      if (level !== s.level && level !== s.asked && !(s.retry > performance.now())) want.push([World.gap(c, x + vx * 6, z + vz * 6) + level * 400, s, level]); // look 6 s ahead
    }
    want.sort((a, b) => a[0] - b[0]);
    for (const [, s, level] of want) {
      const w = this.workers.reduce((a, b) => (b.busy < a.busy ? b : a)); if (w.busy >= 2) break;
      w.busy++; s.asked = level; s.job = ++this.job;
      w.postMessage({ id: s.job, key: s.key, url: `${this.base}${s.key}.bin?v=${this.manifest.packs[s.key]}`, far: level === 1, tex: level ? this.quality.tex / 2 : this.quality.tex, coast: 0.2 });
    }
    for (const s of this.squares.values()) if (World.gap(s.c, x, z) > view + 500) { this.drop(s); this.squares.delete(s.key); }
    // At most one square reaches the GPU per frame: that is what keeps streaming free of hitches.
    const m = this.queue.shift(); if (m) m.tile ? this.props.install(m.tile, m.m) : this.install(m);
  }

  receive(w, m) {
    w.busy--; if (m.tile || String(m.id).includes(':')) return this.props.receive(m); const s = this.squares.get(m.key);
    if (!s || s.job !== m.id) { m.ground?.close(); return; }
    if (m.error) { this.errors++; s.asked = -1; s.retry = performance.now() + Math.min(30000, 1000 * 2 ** s.tries++); console.warn('map square failed', m.error); return; }
    m.far ? this.queue.push(m) : this.queue.unshift(m);
  }

  install(m) {
    const s = this.squares.get(m.key); if (!s || s.job !== m.id) { m.ground.close(); return; }
    const g = new THREE.Group(); g.matrixAutoUpdate = false; g.position.set(0, 0, 0);
    const add = (geo, mat, order) => { geo.computeBoundingSphere(); const o = new THREE.Mesh(geo, mat); o.renderOrder = order; o.matrixAutoUpdate = false; o.receiveShadow = true; o.castShadow = order >= 3 && !m.far; g.add(o); };
    const attr = (a, n, norm) => new THREE.BufferAttribute(a, n, norm);
    const map = new THREE.Texture(m.ground); map.flipY = false; map.anisotropy = this.quality.aniso; map.needsUpdate = true; map.onUpdate = () => { m.ground.close(); map.onUpdate = null; };
    const t = new THREE.BufferGeometry().setAttribute('position', attr(m.terrain.pos, 3)).setAttribute('normal', attr(m.terrain.nor, 4, true)).setAttribute('uv', terrainUv).setIndex(terrainIndex);
    const tint = new THREE.DataTexture(m.tint, 65, 65); tint.colorSpace = THREE.SRGBColorSpace; tint.magFilter = tint.minFilter = THREE.LinearFilter; tint.needsUpdate = true;
    add(t, mats.ground(tint, map), 1); const near = m.far ? null : mats.ground(tint, map, true); let flat = null;
    for (const [k, order] of [['flat', 2], ['deck', 3]]) {
      const r = m.roads[k]; if (!r) continue;
      const geo = new THREE.BufferGeometry().setAttribute('position', attr(r.pos, 3)).setAttribute('road', attr(r.att, 4)).setIndex(attr(r.idx, 1));
      if (k === 'flat') { const n = new Int8Array(r.pos.length / 3 * 4); for (let i = 1; i < n.length; i += 4) n[i] = 127; geo.setAttribute('normal', attr(n, 4, true)); } else geo.computeVertexNormals();
      add(geo, mats[k === 'flat' ? 'road' : 'deck'], order); if (k === 'flat') flat = g.children.at(-1);
    }
    for (const b of m.buildings) if (b) add(new THREE.BufferGeometry().setAttribute('position', attr(b.pos, 3)).setAttribute('normal', attr(b.nor, 4, true)).setAttribute('wall', attr(b.uv, 4)).setAttribute('info', attr(b.info, 4)).setIndex(attr(b.idx, 1)), mats.building, 4);
    s.sky = null; if (m.sky) { this.skies.push([m.sky, s.c]); s.sky = m.sky; }
    this.drop(s); Object.assign(s, { near, flat, group: g, level: m.far ? 1 : 0, asked: -1, data: Object.assign(m.data, { piers: m.roads.piers }), trees: m.trees, cards: null, tries: 0, map, tint, ms: m.ms });
    g.matrixAutoUpdate = true; this.place(s); this.root.add(g); this.props?.square(s);
  }

  drop(s) {
    if (!s.group) return;
    this.root.remove(s.group); s.map.dispose(); s.tint.dispose(); s.near?.dispose();
    s.group.children.forEach((o, i) => { if (o === s.cards) { for (const k of ['position', 'normal', 'uv']) o.geometry.deleteAttribute(k); o.geometry.index = null; } if (i === 0) { o.geometry.deleteAttribute('uv'); o.geometry.setIndex(null); o.material.dispose(); } o.geometry.dispose(); });
    s.group = null;
  }

  async loadFar() {
    new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}art/region.webp`, (t) => { t.colorSpace = THREE.SRGBColorSpace; mats.farLand.userData.uniforms.uFarMap.value = t; });
    const f = new Float32Array(await gunzip(await (await fetch(`${this.base}far.bin?v=${this.manifest.version}`)).arrayBuffer())), [count, w, h] = f, step = 512, [px, py] = this.manifest.far, [ox, oy] = this.manifest.origin;
    const pos = new Float32Array(w * h * 3), idx = [];
    for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
      pos.set([i * step, f[3 + k], -j * step], k * 3);
      if (i < w - 1 && j < h - 1 && Math.max(f[3 + k], f[4 + k], f[3 + k + w], f[4 + k + w]) > 0) idx.push(k, k + 1, k + w + 1, k, k + w + 1, k + w);
    }
    const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)).setIndex(idx); geo.computeVertexNormals();
    mats.farLand.userData.uniforms.uFarBox.value.set((w - 1) * step, (h - 1) * step, 0, 0); const land = new THREE.Mesh(geo, mats.farLand); land.renderOrder = 0; land.frustumCulled = false;
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), sky = new THREE.InstancedMesh(box, mats.skyline, count), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), t = f.subarray(3 + w * h);
    const X = px * PACK - ox, Z = -(py * PACK - oy);
    const all = new Float32Array(count * 16), high = new Float32Array(count); for (let i = 0; i < count; i++) { const [x, y, a, b, r, hh] = t.subarray(i * 6, i * 6 + 6), gx = Math.min(w - 1, Math.max(0, Math.round((x - X) / step))), gy = Math.min(h - 1, Math.max(0, Math.round((y + Z) / step))); high[i] = hh; m.compose(new THREE.Vector3(x - X, Math.max(0, f[3 + gy * w + gx]), -y - Z), q.setFromAxisAngle(up, r), new THREE.Vector3(a, hh, b)).toArray(all, i * 16); }
    this.skyline = (px, pz) => { const at = this.skyAt; if (at && Math.hypot(px - at[0], pz - at[1]) < 300) return; this.skyAt = [px, pz]; let n = 0; const A = sky.instanceMatrix.array; for (let i = 0; i < count; i++) { const D = Math.hypot(all[i * 16 + 12] + X - px, all[i * 16 + 14] + Z - pz); if (D < this.quality.view - 400 || high[i] < D * 0.0022) continue; A.set(all.subarray(i * 16, i * 16 + 16), n++ * 16); } sky.count = n; sky.instanceMatrix.clearUpdateRanges(); sky.instanceMatrix.addUpdateRange(0, n * 16); sky.instanceMatrix.needsUpdate = true; }; // under two pixels tall: not drawn
    sky.frustumCulled = false; sky.renderOrder = 4;
    const far = new THREE.Group(); far.add(land, sky); this.scene.add(far);
    this.placeFar = () => far.position.set(X - this.origin.x, 0, Z - this.origin.z); this.placeFar();
  }

  /** Detailed squares touching a small circle around a point. */
  *around(x, z, r) { for (const s of this.squares.values()) if (s.level === 0 && World.gap(s.c, x, z) <= r) yield s; }
  ready(x, z) { const k = this.keyAt(x, z); return !this.manifest.packs[k] || this.squares.get(k)?.level === 0; }
  settled(x, z, r) { for (const s of this.squares.values()) if (World.gap(s.c, x, z) < r && s.level < 0) return false; return this.ready(x, z); }
  terrain(x, z) { const s = this.squares.get(this.keyAt(x, z)); return s?.data ? terrainAt(s.data.ter, x - s.c.x, z - s.c.z) : null; }

  /** How much sky is open above a point on the street, 0 to 1. */
  open(x, z) { const s = this.squares.get(this.keyAt(x, z)); return s?.sky ? s.sky[(Math.min(1023, Math.max(0, 1024 + Math.floor(z - s.c.z))) * 1024 + Math.min(1023, Math.max(0, Math.floor(x - s.c.x)))) * 4 + 1] / 255 : 1; }

  /** What is under a wheel at (x, z) for something currently at height y. */
  surface(x, z, y) {
    const g = this.terrain(x, z), out = { y: g ?? y, road: null, name: '', deck: false, wet: false, known: g !== null, dir: 0 }; if (g === null) return out;
    let best = Infinity;
    for (const s of this.around(x, z, 20)) {
      const d = s.data, lx = (x - s.c.x) * 10, ly = -(z - s.c.z) * 10; let at = 0;
      for (let i = 0; i < d.rn.length; i++) {
        const n = d.rn[i], c = d.rc[i], hw = d.rw[i] + 3;
        if (c < 30) for (let k = at; k < at + n - 1; k++) {
          const ax = d.rx[k], ay = d.ry[k], ex = d.rx[k + 1] - ax, ey = d.ry[k + 1] - ay, L = ex * ex + ey * ey; if (!L) continue;
          const t = Math.min(1, Math.max(0, ((lx - ax) * ex + (ly - ay) * ey) / L)), dd = Math.hypot(lx - ax - ex * t, ly - ay - ey * t); if (dd > hw) continue;
          const bridge = d.rf[i] & 1, h = (d.rz[k] + (d.rz[k + 1] - d.rz[k]) * t) / 10, ry = g + h + 0.05; if (ry > y + 1.2) continue;
          const score = -h * 1000 + dd / hw + c * 0.01; if (score >= best) continue;
          best = score; out.y = ry + (bridge ? 0 : roadH(lx / 10, -ly / 10, (dd - d.rw[i]) / 10, kindOf(c, d.rf[i]))); out.road = c; out.deck = !!bridge && h > 1.5; out.name = d.names[d.ri[i] - 1] ?? ''; out.unpaved = !!(d.rf[i] & 4); out.dir = Math.atan2(ex, ey);
        }
        at += n;
      }
    }
    if (out.road === null) { const s = this.squares.get(this.keyAt(x, z)), d = s.data; out.y += landH(x - s.c.x, z - s.c.z) * 0.6; out.wet = g < -0.3 || !!d.wet?.[Math.min(255, 255 + Math.floor((z - s.c.z) / 4) + 1) * 256 + Math.min(255, Math.floor((x - s.c.x) / 4))]; }
    if (!out.deck) { const up = this.props?.raise(x, z); if (up) { out.y = g + up; out.unpaved = out.wet = false; } }
    return out;
  }

  /** Push a circle out of building walls. Returns the corrected point and whether anything was hit. */
  collide(x, z, y, r) {
    let hit = false;
    for (let pass = 0; pass < 2; pass++) for (const s of this.around(x, z, 60)) {
      const d = s.data, w = d.walls; let lx = x - s.c.x, ly = -(z - s.c.z); const gx = Math.floor(lx / 32) + 4, gy = Math.floor(ly / 32) + 4;
      for (let i = Math.max(0, gx - 1); i <= Math.min(39, gx + 1); i++) for (let j = Math.max(0, gy - 1); j <= Math.min(39, gy + 1); j++) for (let k = w.start[j * 40 + i]; k < w.start[j * 40 + i + 1]; k += 3) {
        const a = w.items[k], b = w.items[k + 1], o = w.items[k + 2]; if (y > d.base[o] + d.bh[o] / 10) continue;
        const ax = d.bx[a] / 10, ay = d.by[a] / 10, ex = d.bx[b] / 10 - ax, ey = d.by[b] / 10 - ay, L = ex * ex + ey * ey; if (!L) continue;
        const t = Math.min(1, Math.max(0, ((lx - ax) * ex + (ly - ay) * ey) / L)), qx = lx - ax - ex * t, qy = ly - ay - ey * t, q = Math.hypot(qx, qy);
        if (q < r && q > 1e-6) { lx += qx / q * (r - q); ly += qy / q * (r - q); x = s.c.x + lx; z = s.c.z - ly; hit = true; }
      }
    }
    for (const [px, pz, R0] of this.posts ?? []) { const dx = x - px, dz = z - pz, R = R0 + r; if (Math.abs(dx) < R && Math.abs(dz) < R) { const q = Math.hypot(dx, dz); if (q < R && q > 1e-6) { x += dx / q * (R - q); z += dz / q * (R - q); hit = true; } } }
    for (const s of this.around(x, z, 5)) for (let i = 0, P = s.data.piers ?? []; i < P.length; i += 4) { const dx = x - s.c.x - P[i], dz = z - s.c.z - P[i + 1], q = Math.hypot(dx, dz), R = P[i + 2] + r; if (q < R && q > 1e-6 && y < P[i + 3]) { x += dx / q * (R - q); z += dz / q * (R - q); hit = true; } } // flyover and metro columns
    for (const t of this.props?.tiles.values() ?? []) { if (!t.solid?.length || x < t.x - 3 || x > t.x + 131 || z > t.z + 3 || z < t.z - 131) continue; // compound walls
      const S = t.solid, lx = x - t.c.x, lz = z - t.c.z; for (let i = 0; i < S.length; i += 5) { const ex = S[i + 2] - S[i], ez = S[i + 3] - S[i + 1], u = Math.min(1, Math.max(0, ((lx - S[i]) * ex + (lz - S[i + 1]) * ez) / (ex * ex + ez * ez))), qx = lx - S[i] - ex * u, qz = lz - S[i + 1] - ez * u, q = Math.hypot(qx, qz); if (q < r + 0.1 && q > 1e-6 && y < S[i + 4]) { x += qx / q * (r + 0.1 - q); z += qz / q * (r + 0.1 - q); hit = true; break; } } }
    return { x, z, hit };
  }

  /** Is this point inside a building? Counts the outer walls met on the way east. */
  indoors(x, z) {
    let inside = false; for (const s of this.around(x, z, 60)) { const d = s.data, w = d.walls, X = (x - s.c.x) * 10, Y = -(z - s.c.z) * 10, j = Math.floor(Y / 320) + 4, seen = new Set(); if (j < 0 || j > 39) continue;
      for (let i = Math.max(0, Math.floor(X / 320) + 4); i < 40; i++) for (let k = w.start[j * 40 + i]; k < w.start[j * 40 + i + 1]; k += 3) { const a = w.items[k], b = w.items[k + 1]; if (seen.has(a)) continue; seen.add(a); if ((d.by[a] > Y) !== (d.by[b] > Y) && X < d.bx[a] + (d.bx[b] - d.bx[a]) * (Y - d.by[a]) / (d.by[b] - d.by[a])) inside = !inside; } }
    return inside;
  }

  /** Every wall within r metres, once: ends in world metres, then bottom and top height. */
  *wallsNear(x, z, r) {
    for (const s of this.around(x, z, r)) { const d = s.data, w = d.walls, lx = x - s.c.x, ly = -(z - s.c.z), seen = new Set(), lo = (v) => Math.max(0, Math.floor(v / 32) + 4), hi = (v) => Math.min(39, Math.floor(v / 32) + 4);
      for (let i = lo(lx - r); i <= hi(lx + r); i++) for (let j = lo(ly - r); j <= hi(ly + r); j++) for (let k = w.start[j * 40 + i]; k < w.start[j * 40 + i + 1]; k += 3) { const a = w.items[k], b = w.items[k + 1], o = w.items[k + 2]; if (seen.has(a)) continue; seen.add(a); const ax = d.bx[a] / 10, ay = d.by[a] / 10, bx = d.bx[b] / 10, by = d.by[b] / 10, t = Math.min(1, Math.max(0, ((lx - ax) * (bx - ax) + (ly - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1))); if (Math.hypot(ax + (bx - ax) * t - lx, ay + (by - ay) * t - ly) < r) yield [ax + s.c.x, s.c.z - ay, bx + s.c.x, s.c.z - by, d.base[o] - 0.5, d.base[o] + d.bh[o] / 10]; } }
    for (const t of this.props?.tiles.values() ?? []) for (let i = 0, S = t.solid ?? []; i < S.length; i += 5) { const ax = S[i] + t.c.x, az = S[i + 1] + t.c.z; if (Math.hypot(ax - x, az - z) < r) yield [ax, az, S[i + 2] + t.c.x, S[i + 3] + t.c.z, S[i + 4] - 2.2, S[i + 4]]; }
  }

  nearestRoad(x, z) {
    let best = null, bd = Infinity;
    for (const s of this.around(x, z, 700)) {
      const d = s.data, lx = (x - s.c.x) * 10, ly = -(z - s.c.z) * 10; let at = 0;
      for (let i = 0; i < d.rn.length; i++) {
        const n = d.rn[i], c = d.rc[i];
        if (c <= 8 && !(d.rf[i] & 1)) for (let k = at; k < at + n - 1; k++) {
          const ax = d.rx[k], ay = d.ry[k], ex = d.rx[k + 1] - ax, ey = d.ry[k + 1] - ay, L = ex * ex + ey * ey; if (L < 100) continue;
          const t = Math.min(0.9, Math.max(0.1, ((lx - ax) * ex + (ly - ay) * ey) / L)), px = ax + ex * t, py = ay + ey * t, q = Math.hypot(lx - px, ly - py) + (c > 5 ? 150 : 0);
          if (q < bd) { bd = q; best = { x: s.c.x + px / 10, z: s.c.z - py / 10, heading: Math.atan2(ex, ey) }; }
        }
        at += n;
      }
    }
    return best;
  }
}
