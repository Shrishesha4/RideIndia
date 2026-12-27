import { gunzip } from './pack.js';

const RANK = { city: 0, town: 1, suburb: 2, quarter: 3, island: 3, village: 3, neighbourhood: 4, hamlet: 4 }, MINZOOM = [0, 0, 0.012, 0.03, 0.07];

/** Full-screen map: drag, zoom, search, and click anywhere to ride there. */
export class CityMap {
  constructor(el, onGo, edge) {
    this.edge = edge; // x, z, width, height of the mapped region; open sea continues east
    this.el = el; this.cv = el.querySelector('canvas'); this.g = this.cv.getContext('2d'); this.onGo = onGo; this.view = { x: 0, z: 0, s: 0.02 }; this.rider = { x: 0, z: 0, heading: 0 };
    const pts = new Map(); let moved = 0, pinch = 0;
    this.cv.addEventListener('pointerdown', (e) => { pts.set(e.pointerId, e); moved = 0; this.cv.setPointerCapture(e.pointerId); });
    this.cv.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId); if (!p) return; pts.set(e.pointerId, e); moved += Math.hypot(e.clientX - p.clientX, e.clientY - p.clientY);
      if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (pinch) this.zoom(d / pinch, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2); pinch = d; moved = 99; return; }
      this.view.x -= (e.clientX - p.clientX) / this.view.s; this.view.z -= (e.clientY - p.clientY) / this.view.s; this.paint();
    });
    const end = (e) => { if (pts.delete(e.pointerId) && !pts.size && moved < 6 && e.type === 'pointerup') { const p = this.toWorld(e.clientX, e.clientY); this.onGo(p.x, p.z); } pinch = 0; };
    this.cv.addEventListener('pointerup', end); this.cv.addEventListener('pointercancel', end);
    this.cv.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * 0.0016), e.clientX, e.clientY); }, { passive: false });
    this.input = el.querySelector('input'); this.list = el.querySelector('ul'); this.input.addEventListener('input', () => this.search());
    this.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.list.querySelector('button')?.click(); });
    addEventListener('resize', () => this.open && this.paint());
  }
  async load(url) {
    const d = JSON.parse(new TextDecoder().decode(await gunzip(await (await fetch(url)).arrayBuffer())));
    const path = (a, p, close) => { p.moveTo(a[0], -a[1]); for (let i = 2; i < a.length; i += 2) p.lineTo(a[i], -a[i + 1]); if (close) p.closePath(); };
    this.land = new Path2D(); d.land.forEach((a) => path(a, this.land, true)); this.water = new Path2D(); d.water.forEach((a) => path(a, this.water, true));
    this.roads = {}; for (const [c, a] of d.roads) path(a, this.roads[c] ??= new Path2D());
    this.places = d.places.map(([t, n, ta, x, y]) => ({ rank: RANK[t] ?? 4, kind: t, n, ta, x, z: -y })).sort((a, b) => a.rank - b.rank);
    this.stops = d.stops.map(([k, n, x, y]) => ({ kind: k === 3 ? 'railway station' : 'bus stop', n, x, z: -y, stop: true })); if (this.open) this.paint();
  }
  toWorld(px, py) { return { x: this.view.x + (px - innerWidth / 2) / this.view.s, z: this.view.z + (py - innerHeight / 2) / this.view.s }; }
  zoom(f, px, py) { const a = this.toWorld(px, py), v = this.view; v.s = Math.min(3, Math.max(0.004, v.s * f)); const b = this.toWorld(px, py); v.x += a.x - b.x; v.z += a.z - b.z; this.paint(); }
  show(rider) { this.open = true; this.el.hidden = false; this.rider = rider; Object.assign(this.view, { x: rider.x, z: rider.z }); this.paint(); this.input.value = ''; this.search(); this.input.focus(); }
  hide() { this.open = false; this.el.hidden = true; }
  search() {
    const q = this.input.value.trim().toLowerCase(), hit = !q || !this.places ? [] : [...this.places, ...this.stops].filter((p) => p.n.toLowerCase().includes(q) || p.ta?.includes(q)).sort((a, b) => b.n.toLowerCase().startsWith(q) - a.n.toLowerCase().startsWith(q)).slice(0, 8);
    this.list.replaceChildren(...hit.map((p) => { const li = document.createElement('li'), b = document.createElement('button'), s = document.createElement('small'); b.textContent = p.n; s.textContent = p.kind; b.append(s); b.onclick = () => this.onGo(p.x, p.z); li.append(b); return li; }));
  }
  nearestPlace(x, z) { let best = null, bd = 6000; for (const p of this.places ?? []) { const d = Math.hypot(p.x - x, p.z - z) * (p.rank < 2 ? 1.6 : 1); if (d < bd) { bd = d; best = p; } } return best; }
  paint() { if (this.raf) return; this.raf = requestAnimationFrame(() => { this.raf = 0; this.render(); }); }
  render() {
    const { g, cv, view: v } = this, dpr = Math.min(devicePixelRatio, 2), W = innerWidth, H = innerHeight; if (cv.width !== W * dpr || cv.height !== H * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#d3cab8'; g.fillRect(0, 0, cv.width, cv.height); if (!this.land) return; g.save();
    g.setTransform(v.s * dpr, 0, 0, v.s * dpr, (W / 2 - v.x * v.s) * dpr, (H / 2 - v.z * v.s) * dpr); const [ex, ez, ew, eh] = this.edge; g.beginPath(); g.rect(ex, ez, ew + 4e5, eh); g.clip(); g.fillStyle = '#a9c0c0'; g.fillRect(ex, ez, ew + 4e5, eh); g.fillStyle = '#ece4d2'; g.fill(this.land, 'evenodd'); g.fillStyle = '#a9c0c0'; g.fill(this.water);
    g.lineCap = g.lineJoin = 'round'; for (const [c, col, w, min] of [[30, '#9a8f86', 1, 0.01], [4, '#fffdf6', 1.3, 0.025], [3, '#fffdf6', 1.8, 0.012], [31, '#5b6fa8', 2, 0.008], [2, '#e2b45c', 1.8, 0], [1, '#d9822b', 2.2, 0], [0, '#c4532d', 2.6, 0]]) if (this.roads[c] && v.s > min) { g.strokeStyle = col; g.lineWidth = Math.max(w / v.s, c < 5 ? (c < 3 ? 10 : 7) : 0) ; g.stroke(this.roads[c]); }
    g.restore(); g.setTransform(dpr, 0, 0, dpr, 0, 0); const at = (p) => [(p.x - v.x) * v.s + W / 2, (p.z - v.z) * v.s + H / 2], used = [];
    g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = '#ece4d2'; const label = (p, size, col) => { const [x, y] = at(p); if (x < -50 || y < -20 || x > W + 50 || y > H + 20) return; g.font = `${size >= 14 ? 650 : 500} ${size}px system-ui, sans-serif`; const w = g.measureText(p.n).width / 2 + 5; if (used.some((u) => Math.abs(u[0] - x) < u[2] + w && Math.abs(u[1] - y) < size + 5)) return; used.push([x, y, w]); g.strokeText(p.n, x, y); g.fillStyle = col; g.fillText(p.n, x, y); };
    for (const p of this.places) if (v.s >= MINZOOM[p.rank]) label(p, [17, 14, 12.5, 11.5, 11][p.rank], '#3a342b');
    if (v.s > 0.12) for (const p of this.stops) { const [x, y] = at(p); if (x < 0 || y < 0 || x > W || y > H) continue; g.fillStyle = p.kind[0] === 'r' ? '#5b6fa8' : '#a3472a'; g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill(); if (v.s > 0.3) label({ ...p, z: p.z + 14 / v.s }, 11, '#6a4636'); }
    const [x, y] = at(this.rider); g.save(); g.translate(x, y); g.rotate(this.rider.heading); g.fillStyle = '#b3261e'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 9); g.lineTo(0, 4); g.lineTo(-8, 9); g.closePath(); g.fill(); g.stroke(); g.restore();
  }
}
