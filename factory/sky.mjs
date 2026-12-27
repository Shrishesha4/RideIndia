// Turns a photographed HDR sky (Poly Haven, CC0) into a small web file and finds its sun. Value = (byte/255)^2.6 * 4.
import { readFileSync, writeFileSync } from 'node:fs'; import sharp from 'sharp'; import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'; import { FloatType } from 'three';
const L = new HDRLoader(); L.setDataType(FloatType);
for (const [n, out] of [['kloofendal_48d_partly_cloudy_puresky', 'sky_cloudy'], ['kloofendal_43d_clear_puresky', 'sky_clear']]) {
  const b = readFileSync(`data/raw/tex/${n}.hdr`), h = L.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), { width: W, height: H, data: d } = h, half = H / 2; let best = 0, bi = 0;
  for (let i = 0; i < W * half; i++) { const v = d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]; if (v > best) { best = v; bi = i; } }
  const sx = bi % W, sy = (bi / W) | 0, o = Buffer.alloc(W * half * 3); let hz = [0, 0, 0], c = 0;
  for (let y = 0; y < half; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, k = (y * W + x) * 3; for (let j = 0; j < 3; j++) { const v = Math.min(d[i + j], 4); o[k + j] = Math.round(255 * (v / 4) ** (1 / 2.6)); if (y > half * 0.93) hz[j] += v; } if (y > half * 0.93) c++; }
  const r = await sharp(o, { raw: { width: W, height: half, channels: 3 } }).webp({ quality: 95, smartSubsample: true }).toFile(`public/art/${out}.webp`);
  const info = { u: (sx + .5) / W, elevation: 90 - (sy + .5) / H * 180, horizon: hz.map((v) => +(v / c).toFixed(3)) }; writeFileSync(`public/art/${out}.json`, JSON.stringify(info)); console.log(out, W, H, 'max', best.toFixed(0), info, (r.size / 1e6).toFixed(2), 'MB');
}
