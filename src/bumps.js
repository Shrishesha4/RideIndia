// The shape of the street in centimetres: potholes, patches, broken edges, trodden earth. The shader moves the drawn surface by it and the wheels feel the same numbers.
// A smooth random field, stored once: a single lookup replaces a page of arithmetic per pixel. Four samples to a step, 1024 across.
export const noise = (() => { const S = 1024, k = S / 256, r = new Float32Array(65536); let q = 7; for (let i = 0; i < 65536; i++) r[i] = (q = (q * 16807) % 2147483647) / 2147483647; const a = new Uint8Array(S * S), at = (x, y) => r[(y & 255) * 256 + (x & 255)], f = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const X = x / k, Y = y / k, i = X | 0, j = Y | 0, u = f(X - i), v = f(Y - j); a[y * S + x] = 255 * ((at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v); } return a; })();

export const BUMPS = `
float nz(vec2 p){ return textureLod(uNoise, p / 256., 0.).r; }
float roadH(vec2 p, float rim, float k){ if (k > 1.5 && k < 2.5) return 0.; float e = -rim, wave = (nz(p * .35 + 3.) - .5) * .04; if (k > 2.5) return wave * 2. + (nz(p * 1.7 + 9.) - .5) * .06 * smoothstep(0., .6, e) - smoothstep(.6, 0., e) * .05;
  return wave + smoothstep(.735, .745, nz(p * .35 + 20.)) * .013 - smoothstep(.80, .87, nz(p * .55 + 71.) + (nz(p * 3.7 + 9.) - .5) * .22) * (k < .5 ? .025 : .075) * smoothstep(.6, 1.3, e) - smoothstep(.55, 0., e) * .045; }
float landH(vec2 p){ return (nz(p * .8 + 5.) - .35) * .08 + (nz(p * 3.1) - .5) * .03; }`;

const st = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function nz(x, y) { const a = noise, u = x * 4 - 0.5, v = y * 4 - 0.5, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, at = (p, q) => a[(q & 1023) * 1024 + (p & 1023)] / 255; return (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g; }
export const landH = (x, z) => (nz(x * 0.8 + 5, z * 0.8 + 5) - 0.35) * 0.08 + (nz(x * 3.1, z * 3.1) - 0.5) * 0.03;
export function roadH(x, z, rim, k) { if (k === 2) return 0; const e = -rim, wave = (nz(x * 0.35 + 3, z * 0.35 + 3) - 0.5) * 0.04; if (k === 3) return wave * 2 + (nz(x * 1.7 + 9, z * 1.7 + 9) - 0.5) * 0.06 * st(0, 0.6, e) - st(0.6, 0, e) * 0.05;
  return wave + st(0.735, 0.745, nz(x * 0.35 + 20, z * 0.35 + 20)) * 0.013 - st(0.80, 0.87, nz(x * 0.55 + 71, z * 0.55 + 71) + (nz(x * 3.7 + 9, z * 3.7 + 9) - 0.5) * 0.22) * (k === 0 ? 0.025 : 0.075) * st(0.6, 1.3, e) - st(0.55, 0, e) * 0.045; }
/** 0 main road, 1 street, 2 railway, 3 earth track. */
export const kindOf = (c, flags) => (c >= 30 ? 2 : flags & 4 ? 3 : c <= 4 ? 0 : 1);
