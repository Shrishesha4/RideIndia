// Packs photographed surfaces (Poly Haven, CC0) into 4x4 sheets the game splits into GPU texture arrays. Output: public/art/*.webp
import sharp from 'sharp';
import { existsSync } from 'node:fs';
const R = 'data/raw/tex/', S = 1024;
// tint: true means the photo is made neutral so the game can paint it any colour while keeping every stain and crack
const SETS = {
  wall: [['painted_plaster_wall', 1], ['worn_plaster_wall', 1], ['peeling_painted_wall', 1], ['plastered_wall_04', 1], ['worn_mossy_plasterwall', 1], ['concrete_wall_006', 1], ['corrugated_iron_02', 1], ['rusty_corrugated_iron'], ['painted_metal_shutter', 1], ['rusty_metal_shutter'], ['clay_roof_tiles_02'], ['concrete_floor_worn_001'], ['concrete_moss'], ['rectangular_facade_tiles', 1], ['red_brick_03'], ['concrete_block_wall']],
  ground: [['worn_asphalt'], ['asphalt_02'], ['asphalt_04'], ['concrete_pavers_02'], ['interlocking_concrete_pavers'], ['dirt'], ['sandy_gravel_02'], ['coast_sand_01'], ['withered_grass'], ['sparse_grass'], ['leafy_grass'], ['brown_mud_dry'], ['farm_soil'], ['red_laterite_soil_stones'], ['granite_tile'], ['white_plaster_02']],
};
const raw = async (f, ch) => (await sharp(f).resize(S, S).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true })).data;
const meta = {};
for (const [set, list] of Object.entries(SETS)) {
  const col = [], nrm = []; meta[set] = [];
  for (let i = 0; i < list.length; i++) {
    const [n, tint] = list[i], c = await raw(`${R}${n}_col.jpg`), no = await raw(`${R}${n}_nor.jpg`), ar = existsSync(`${R}${n}_arm.jpg`) ? await raw(`${R}${n}_arm.jpg`) : null;
    const lin = (v) => (v / 255) ** 2.2; let m = [0, 0, 0]; for (let k = 0; k < c.length; k += 3) for (let j = 0; j < 3; j++) m[j] += lin(c[k + j]); m = m.map((v) => v / (S * S));
    const L = (m[0] + m[1] + m[2]) / 3;
    for (let k = 0; k < c.length; k += 3) {
      const ao = ar ? 0.55 + 0.45 * ar[k] / 255 : 1;
      for (let j = 0; j < 3; j++) { let v = lin(c[k + j]) * ao; if (tint) v = Math.min(1, v / m[j] * 0.5); c[k + j] = Math.round(255 * v ** (1 / 2.2)); }
      no[k + 2] = ar ? ar[k + 1] : 200; // blue slot carries roughness
    }
    const at = { left: (i % 4) * S, top: (i >> 2) * S }, w = { raw: { width: S, height: S, channels: 3 } };
    col.push({ input: Buffer.from(c), ...w, ...at }); nrm.push({ input: Buffer.from(no), ...w, ...at }); meta[set].push([n, tint ? 0.5 : +L.toFixed(3)]);
  }
  const sheet = async (parts, name, q) => { const big = await sharp({ create: { width: S * 4, height: S * 4, channels: 3, background: '#000' } }).composite(parts).removeAlpha().raw().toBuffer(); const o = { raw: { width: S * 4, height: S * 4, channels: 3 } }; for (const [sfx, size] of [['', S * 4], ['_s', S * 2]]) { const r = await sharp(big, o).resize(size).webp({ quality: q, smartSubsample: true }).toFile(`public/art/${name}${sfx}.webp`); console.log(name + sfx, (r.size / 1e6).toFixed(1), 'MB'); } };
  await sheet(col, `${set}_col`, 80); await sheet(nrm, `${set}_nrm`, 82);
}
console.log(JSON.stringify(meta));
