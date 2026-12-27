import * as THREE from 'three';
import { shared, roadNear, wallNear } from './materials.js';
import { kindOf } from './bumps.js';
import { World } from './world.js';

/** Keeps a disc of finely cut ground and road under the rider; the coarse versions leave a matching hole there. */
export class Tess {
  constructor(world, quality) {
    Object.assign(this, { world, sent: new Map(), meshes: [], at: null, busy: false }); this.r = quality.small ? 0 : 27; this.ms = 0;
    if (this.r) { this.w = new Worker(new URL('./tess.worker.js', import.meta.url), { type: 'module' }); this.w.onmessage = (e) => { this.next = e.data; }; this.w.onerror = (e) => { console.error('tessellation', e.message); this.r = 0; }; }
  }
  clear() { for (const m of this.meshes) { m.parent?.remove(m); m.geometry.dispose(); } this.meshes = []; this.at = null; }
  update(x, z, high, speed) {
    if (!this.r) return; const w = this.world;
    if (this.next) { const n = this.next; this.next = null; this.busy = false; this.ms = performance.now() - this.t; if (!high) { this.clear(); this.at = n; for (const o of n.out) { const s = w.squares.get(o.key); if (s?.level !== 0 || s !== this.sent.get(o.key)?.s || s.group !== this.sent.get(o.key).g) { this.clear(); break; } if (o.land) this.add(s, o.land, s.near, 1, ['normal', 3, 3, 'rim', 1, 6]); if (o.road) this.add(s, o.road, roadNear, 2, ['road', 4, 3, 'rim', 1, 7]); if (o.wall) this.add(s, o.wall, wallNear, 4, ['wall', 2, 3, 'pack', 3, 5]); } } }
    if (high && this.at) this.clear();
    if (this.at && this.meshes.some((m) => !m.parent?.parent)) this.clear(); // a square was replaced under us
    const o = w.origin; shared.uTess.value.set((this.at?.x ?? 0) - o.x, (this.at?.z ?? 0) - o.z, this.at ? this.at.r : 0, this.at ? this.at.walls : 0);
    if (this.busy || high || (this.at && Math.hypot(x - this.at.x, z - this.at.z) < Math.max(3.5, speed * 0.5))) return;
    const at = []; for (const s of w.squares.values()) { if (World.gap(s.c, x, z) > this.r) continue; if (s.level !== 0) return; if (this.sent.get(s.key)?.g !== s.group) { const { ter, rn, rc, rw, rf, rx, ry, meta, bx, by, bh, base, kinds } = s.data, f = s.flat?.geometry; this.w.postMessage({ add: s.key, ter, rn, rc, rw, rf, rx, ry, meta, bx, by, bh, base, kinds, kind: Array.from(rc, (c, i) => kindOf(c, rf[i])), pos: f?.attributes.position.array, att: f?.attributes.road.array, idx: f?.index.array }); this.sent.set(s.key, { s, g: s.group }); } at.push([s.key, s.c.x, s.c.z]); }
    for (const [k, v] of this.sent) if (World.gap(v.s.c, x, z) > 900) { this.sent.delete(k); this.w.postMessage({ drop: k }); }
    if (!at.length) return; this.busy = true; this.t = performance.now(); this.w.postMessage({ x, z, y: w.terrain(x, z) ?? 0, walls: 9, r: this.r, least: 0.06, rate: 0.032, at });
  }
  add(s, { v, i }, mat, order, [a, an, ao, b, bn, bo]) {
    const buf = new THREE.InterleavedBuffer(v, 8), g = new THREE.BufferGeometry().setAttribute('position', new THREE.InterleavedBufferAttribute(buf, 3, 0)).setAttribute(a, new THREE.InterleavedBufferAttribute(buf, an, ao)).setAttribute(b, new THREE.InterleavedBufferAttribute(buf, bn, bo)).setIndex(new THREE.BufferAttribute(i, 1));
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = order; m.matrixAutoUpdate = false; s.group.add(m); m.updateMatrixWorld(true); this.meshes.push(m); // frustum: it is always underfoot
  }
}
