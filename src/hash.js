// The same whole-number hash runs in JavaScript and in the shaders, so built geometry (sunshades, balconies, signs) lands exactly on the painted windows.
export const hash = (x) => { x = x >>> 0; x ^= x >>> 16; x = Math.imul(x, 0x7feb352d); x ^= x >>> 15; x = Math.imul(x, 0x846ca68b); x ^= x >>> 16; return x >>> 0; };
export const rnd = (a, b = 0, c = 0) => (hash((hash((hash(a) + b) >>> 0) + c) >>> 0) & 0xffff) / 65536;
export const GLSL_HASH = `
uint hs(uint x){ x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u; return x; }
float rnd(uint a, uint b, uint c){ return float(hs(hs(hs(a) + b) + c) & 0xffffu) / 65536.; }
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
uniform sampler2D uNoise; float vnoise(vec2 p){ return texture(uNoise, p / 256.).r; }`;

// Facade rules shared by the wall shader and the detail builder.
/** Do two boxes on the ground overlap? Each is centre, heading (clockwise from north), length and width. */
export function boxes(x, z, h, len, wide, X, Z, H, Len, Wide) {
  const dx = X - x, dz = Z - z, s = Math.sin(h), c = Math.cos(h), S = Math.sin(H), C = Math.cos(H), k = Math.abs(s * S + c * C), n = Math.abs(s * C - c * S);
  return Math.abs(dx * s - dz * c) < (len + Len * k + Wide * n) / 2 && Math.abs(dx * c + dz * s) < (wide + Len * n + Wide * k) / 2 && Math.abs(dx * S - dz * C) < (Len + len * k + wide * n) / 2 && Math.abs(dx * C + dz * S) < (Wide + len * n + wide * k) / 2;
}
export const FH = 3.1, BASE = 0.3;
export function facade(seed, kind, floors, wall, street, len) {
  const industrial = kind === 4 || kind === 10, bw0 = 2.7 + rnd(seed, 1) * 1.1, bays = Math.max(1, Math.round(len / bw0)), bw = len / bays;
  return { glass: !industrial && kind !== 5 && kind !== 13 && floors >= 3 && street >= 2 && rnd(seed, 90) < 0.24, clad: !industrial && kind !== 13 && street > 0 && len > 5 && rnd(seed, 25) < 0.34 ? Math.floor(rnd(seed, 26) * bays) : -1, bays, bw, ww: Math.min(bw - 0.7, 0.95 + rnd(seed, 2) * 0.8), wh: 1.15 + rnd(seed, 3) * 0.25, sill: 0.95, blank: len < 1.9 || industrial,
    shops: !industrial && kind !== 5 && kind !== 13 && len > 2.6 && (street >= 2 || (street === 1 && rnd(seed, 4) < 0.42)) };
}
/** What each of the 32 trades on the sign sheet keeps on its shelves: a picture in art/shops.webp. */
export const STOCK = [4, 0, 6, 10, 1, 14, 9, 5, 15, 2, 5, 12, 1, 15, 0, 1, 12, 8, 3, 12, 11, 13, 1, 2, 12, 9, 12, 1, 14, 6, 12, 3];
/** 0 blank, 1 window, 2 balcony door, 3 open shop, 4 shuttered shop, 5 glass front */
export function bay(f, seed, wall, street, i, floor) {
  if (f.blank) return 0; const r = rnd(seed, wall * 64 + i, floor + 9);
  if (floor === 0 && f.shops) return r < 0.62 ? 3 : 4; if (f.glass && floor > 0) return 5; if (i === f.clad && floor > 0) return 0;
  if (street > 0 && floor > 0 && rnd(seed, wall * 64 + i, 77) < 0.3) return 2;
  return r < 0.13 ? 0 : 1;
}
