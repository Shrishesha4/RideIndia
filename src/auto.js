import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pbr } from './materials.js';

/** A Chennai auto, modelled from the reference photos: yellow body, black canvas hood, one front wheel. Front towards -z, metres. */
export function autoParts(lite = false) {
  const Y = '#f0a202', K = '#121214', G = '#3a3c3f', col = (g, hex, rough = 0.5) => { g = g.index ? g.toNonIndexed() : g; const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
  const slab = (pts, w, hex, bevel = 0.03, x = 0) => { const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(-z, y))), g = new THREE.ExtrudeGeometry(s, { depth: w - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: lite ? 1 : 3, curveSegments: lite ? 2 : 8, steps: 1 }); g.translate(0, 0, -(w - bevel * 2) / 2).rotateY(Math.PI / 2).translate(x, 0, 0); return col(g, hex); };
  const box = (w, h, d, x, y, z, hex, rx = 0) => col(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), hex);
  const rod = (r, a, b, hex) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), v = B.clone().sub(A); return col(new THREE.CylinderGeometry(r, r, v.length(), lite ? 3 : 7).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize())).translate(...A.add(B).multiplyScalar(0.5)), hex); };
  const wheel = (x, z) => [col(new THREE.TorusGeometry(0.16, 0.055, lite ? 4 : 8, lite ? 9 : 20).rotateY(Math.PI / 2).translate(x, 0.215, z), '#0c0c0d'), col(new THREE.CylinderGeometry(0.13, 0.13, 0.07, lite ? 7 : 16).rotateZ(Math.PI / 2).translate(x, 0.215, z), '#8d8f92')];
  const arc = (cz, cy, r, a0, a1, n = 7) => Array.from({ length: n }, (_, i) => { const a = a0 + (a1 - a0) * i / (n - 1); return [cz + Math.cos(a) * r, cy + Math.sin(a) * r]; });
  const P = [
    slab([[-1.24, 0.42], [-1.29, 0.62], [-1.2, 0.84], [-1.02, 0.99], [-0.9, 0.99], [-0.93, 0.72], [-0.86, 0.36], [-1.0, 0.36], ...arc(-1.02, 0.22, 0.24, Math.PI * 0.3, Math.PI * 0.8)], 1.02, Y, 0.09), // front cowl
    box(1.18, 0.05, 1.75, 0, 0.34, -0.05, G), box(1.2, 0.12, 0.1, 0, 0.4, -0.82, Y),
    slab([[0.12, 0.34], [0.1, 0.74], [0.34, 0.9], [1.2, 0.93], [1.3, 0.72], [1.26, 0.38], ...arc(0.86, 0.22, 0.27, 0.6, Math.PI - 0.6)], 1.26, Y, 0.05), // passenger tub
    slab([[-0.78, 1.6], [-0.4, 1.7], [0.5, 1.73], [1.08, 1.67], [1.25, 1.5], [1.31, 0.93], [1.26, 0.93], [1.19, 1.47], [1.05, 1.61], [0.5, 1.68], [-0.4, 1.65], [-0.76, 1.56]], 1.3, K, 0.015), // canvas hood
    ...[-0.62, 0.62].flatMap((x) => [slab([[0.72, 0.92], [0.66, 1.3], [0.52, 1.68], [1.05, 1.64], [1.2, 1.48], [1.28, 0.93]], 0.03, K, 0.005, x), rod(0.018, [x, 0.95, -0.98], [x, 1.58, -0.74], K), rod(0.016, [x, 0.38, 0.05], [x, 1.68, 0.12], K), box(0.035, 0.06, 0.55, x, 1.0, 0.35, G), slab([[0.1, 0.36], [0.1, 0.42], [-0.8, 0.42], [-0.8, 0.36]], 0.04, Y, 0.005, x)]),
    box(1.2, 0.035, 0.03, 0, 1.585, -0.75, K), box(1.2, 0.05, 0.05, 0, 0.99, -0.98, K), rod(0.012, [0, 0.99, -0.97], [0, 1.57, -0.75], K),
    box(0.62, 0.1, 0.3, 0, 0.72, -0.18, '#2a1a14'), box(0.6, 0.26, 0.06, 0, 0.92, 0.0, '#2a1a14', -0.1), box(1.12, 0.14, 0.42, 0, 0.82, 0.5, '#3d1a16'), box(1.12, 0.42, 0.1, 0, 1.08, 0.78, '#3d1a16', -0.14),
    rod(0.014, [-0.3, 1.02, -0.72], [0.3, 1.02, -0.72], G), rod(0.02, [0, 0.6, -0.9], [0, 1.02, -0.73], G),
    col(new THREE.SphereGeometry(0.095, lite ? 6 : 14, lite ? 4 : 10).scale(1, 1, 0.5).translate(0, 0.76, -1.29), '#f3f0e2'), col(new THREE.TorusGeometry(0.1, 0.014, lite ? 3 : 6, lite ? 7 : 20).translate(0, 0.76, -1.28), '#b7babd'), ...[-0.36, 0.36].flatMap((x) => [box(0.09, 0.06, 0.04, x, 0.8, -1.26, '#e07a10'), box(0.1, 0.13, 0.03, x * 1.45, 0.62, 1.33, '#8c0f0c')]),
    box(0.5, 0.11, 0.015, 0, 0.5, -1.36, '#c79c12'), box(0.42, 0.12, 0.015, 0, 0.52, 1.355, '#c79c12'), box(0.9, 0.05, 0.05, 0, 0.36, 1.34, G), box(0.34, 0.2, 0.01, 0, 1.3, 1.292, '#5b5e60', -0.1), box(1.27, 0.05, 1.02, 0, 0.66, 0.76, '#0c6b34'),
    ...[-0.68, 0.68].flatMap((x) => [rod(0.008, [x * 0.92, 1.3, -0.86], [x, 1.32, -0.92], K), col(new THREE.SphereGeometry(0.055, lite ? 4 : 8, lite ? 3 : 6).scale(1, 1.2, 0.35).translate(x, 1.32, -0.93), K)]), ...wheel(0, -1.03), ...wheel(-0.54, 0.86), ...wheel(0.54, 0.86),
  ];
  const body = mergeGeometries(P); const gl = new THREE.PlaneGeometry(1.16, 0.62).rotateX(0.36).rotateY(Math.PI).translate(0, 1.28, -0.875); gl.deleteAttribute('uv');
  return [{ geo: body, mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.05 }) }, { geo: gl, mat: new THREE.MeshStandardMaterial({ color: '#0a0d0f', roughness: 0.05, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }), glass: true }];
}

/** Painted on every auto: a yellow number plate front and back (one of eight), ribbed lamps, and the words so many carry on the hood. */
export function autoPaint() {
  const cv = new OffscreenCanvas(1024, 512), g = cv.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle'; ['TN 09 AX 4127', 'TN 01 BC 8830', 'TN 07 CF 2694', 'TN 22 DK 5519', 'TN 05 AH 7043', 'TN 10 BZ 3386', 'TN 04 AS 9271', 'TN 12 CJ 1658'].forEach((t, i) => { g.fillStyle = '#f2c21a'; g.fillRect(0, i * 64, 512, 64); g.strokeStyle = '#1a1712'; g.lineWidth = 3; g.strokeRect(4, i * 64 + 4, 504, 56); g.fillStyle = '#14120e'; g.font = '700 46px "Arial Narrow", Arial, sans-serif'; g.fillText(t, 256, i * 64 + 34, 470); });
  const word = (t, y, px, c) => { g.fillStyle = c; g.font = `800 ${px}px "Baloo Thambi 2", "Noto Sans Tamil", "Tamil Sangam MN", sans-serif`; g.fillText(t, 768, y, 490); }; word('பிரசவத்திற்கு இலவசம்', 44, 50, '#f4d32a'); word('FREE FOR CHILDBIRTH', 100, 34, '#f4f1e6'); word('வாழ்க வளமுடன்', 176, 56, '#7a0f0c');
  for (let i = 0; i < 2; i++) { const x = 520 + i * 130; g.fillStyle = '#3c0504'; g.fillRect(x, 232, 120, 156); g.fillStyle = '#b3140f'; g.fillRect(x + 6, 238, 108, 90); g.fillStyle = '#d8700e'; g.fillRect(x + 6, 332, 108, 50); g.fillStyle = 'rgba(255,190,170,.28)'; for (let k = 0; k < 9; k++) g.fillRect(x + 8 + k * 12, 238, 4, 144); }
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const at = (w, h, x, y, z, [u, v, uw, vh], back, tip = 0) => { const p = new THREE.PlaneGeometry(w, h), U = p.attributes.uv; for (let i = 0; i < 4; i++) U.setXY(i, u + U.getX(i) * uw, 1 - (v + (1 - U.getY(i)) * vh)); return p.rotateX(tip).rotateY(back ? 0 : Math.PI).translate(x, y, z); }, plate = [0, 0, .499, .125];
  const geo = mergeGeometries([at(.4, .1, 0, .52, 1.3645, plate, true), at(.47, .095, 0, .5, -1.3695, plate), at(.098, .127, -.522, .62, 1.3465, [.508, .453, .117, .305], true), at(.098, .127, .522, .62, 1.3465, [.508, .453, .117, .305], true), at(.8, .17, 0, 1.13, 1.312, [.5, .0, .5, .25], true, -.1), at(.62, .1, 0, .81, 1.362, [.5, .27, .5, .15], true, .28)]);
  const mat = pbr(new THREE.MeshStandardMaterial({ map, roughness: .4, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { vHead: 'varying vec2 vS;', vMain: 'vS = uv; if (uv.x < .5) vS.y -= floor(fract(instanceColor.r * 7.31 + instanceColor.g * 3.7 + instanceColor.b * 5.3) * 8.) / 8.;', fHead: 'varying vec2 vS;', surf: 'vec4 t = texture(map, vS); if (t.a < .1) discard; sC = t.rgb / max(vColor.rgb, .02); diffuseColor.a = t.a; sR = .4; if (vS.x > .5 && vS.y < .56) sE = t.rgb * .5 * uNight;' });
  mat.userData.paint = true; return { geo, mat };
}
