import * as THREE from 'three';
import { lit } from './materials.js';

// How each thing drives. top m/s, acc and brake m/s2, cam [distance, height], eye = first-person camera [right, up, back] in metres.
const base = { car: { len: 4.1, wide: 1.72, top: 42, acc: 4.6, brake: 9.5, grip: 0.95, seat: 'car', cam: [6.2, 2.1], eye: [0.36, 1.16, -0.55], r: 0.31 } };
export const SPECS = {
  pulsar: { name: 'motorcycle', len: 2.05, wide: 0.8, two: true, top: 38, acc: 7.5, brake: 11, seat: 'ride', cam: [4.6, 1.75], eye: [0, 1.62, 0.02], axles: [[0, 0.31, -0.7, 0.325], [0, 0.31, 0.64, 0.325]] },
  scooter: { name: 'scooter', len: 1.8, wide: 0.7, two: true, top: 24, acc: 4.2, brake: 8, seat: 'ride', cam: [4.3, 1.7], eye: [0, 1.62, 0.05], r: 0.23 },
  bicycle: { name: 'bicycle', len: 1.8, wide: 0.55, two: true, top: 9, acc: 1.7, brake: 5, seat: 'ride', cam: [4, 1.7], eye: [0, 1.65, 0.05], r: 0.34 },
  auto: { name: 'auto', len: 2.75, wide: 1.3, top: 16.5, acc: 2.6, brake: 6.5, grip: 0.72, seat: 'drive', cam: [5.2, 2], eye: [0, 1.38, -0.42], axles: [[0, 0.215, -1.03, 0.22], [-0.54, 0.215, 0.86, 0.22], [0.54, 0.215, 0.86, 0.22]] },
  ambassador: { ...base.car, name: 'Ambassador', len: 4.32, top: 31, acc: 2.9, brake: 7, grip: 0.8, r: 0.34 },
  minitruck: { ...base.car, name: 'mini truck', len: 3.4, wide: 1.5, top: 24, acc: 2.6, brake: 6.5, grip: 0.75, eye: [0.36, 1.45, -1], r: 0.27 },
  lorry: { ...base.car, name: 'lorry', len: 8.2, wide: 2.5, top: 23, acc: 1.5, brake: 5.5, grip: 0.68, cam: [12.5, 4.2], eye: [0.6, 2.5, -3.2], up: 1.15, fwd: 2.9, r: 0.5 },
  bus: { ...base.car, name: 'bus', len: 11.4, wide: 2.6, top: 22, acc: 1.35, brake: 5, grip: 0.68, cam: [15.5, 4.6], eye: [0.7, 2.2, -5.2], up: 0.75, fwd: 4.7, r: 0.5 },
  ...Object.fromEntries([0, 1, 2, 3, 5, 8].map((i) => [`car${i}`, { ...base.car, name: ['saloon', 'hatchback', 'hatchback', 'hatchback', '', 'hatchback', '', '', 'SUV'][i], len: i === 8 ? 4.6 : i === 0 ? 4.4 : 3.95, top: 40 + i }])),
};

/** Where the wheels are: the places a model touches the ground. */
function contacts(meshes, r) {
  const hits = []; for (const m of meshes) { const P = m.geometry.attributes.position; for (let i = 0; i < P.count; i++) if (P.getY(i) < 0.045) { const x = P.getX(i), z = P.getZ(i), h = hits.find((q) => Math.abs(q.x / q.n - x) < 0.35 && Math.abs(q.z / q.n - z) < r * 1.1); if (h) { h.x += x; h.z += z; h.n++; } else hits.push({ x, z, n: 1 }); } }
  return hits.filter((h) => h.n > 3).map((h) => [h.x / h.n, r, h.z / h.n, r * 1.06]);
}

/** A drivable copy of a parked model: body and wheels as separate parts, painted its own colour. */
export function assemble(props, model, color) {
  const spec = SPECS[model], src = props.pools[model][0].meshes, axles = spec.axles ?? contacts(src, spec.r), root = new THREE.Group(), body = new THREE.Group(), wheels = axles.map(([x, y, z]) => { const g = new THREE.Group(), s = new THREE.Group(); g.position.set(x, y, z); g.add(s); g.spin = s; g.front = z < 0; g.r = y; return g; }); root.add(body); (spec.two ? body : root).add(...wheels);
  for (const { geometry: geo, material } of src) {
    const mat = material.clone(); mat.userData = material.userData; lit(mat); if (material.userData.paint) mat.color.multiply(new THREE.Color(...color));
    const P = geo.attributes.position, I = geo.index?.array ?? Array.from({ length: P.count }, (_, i) => i), bins = axles.map(() => []).concat([[]]); for (let i = 0; i < I.length; i += 3) { let w = axles.length; for (let k = 0; k < axles.length; k++) { const [x, y, z, r] = axles[k]; let all = true; for (let q = 0; q < 3 && all; q++) { const v = I[i + q]; all = Math.hypot(P.getZ(v) - z, P.getY(v) - y) < r && Math.abs(P.getX(v) - x) < (spec.two ? 0.075 : spec.len > 7 ? 0.32 : 0.17); } if (all) { w = k; break; } } bins[w].push(I[i], I[i + 1], I[i + 2]); }
    bins.forEach((b, k) => { if (!b.length) return; const g = new THREE.BufferGeometry(); for (const n of Object.keys(geo.attributes)) g.setAttribute(n, geo.attributes[n]); g.setIndex(b); if (k < axles.length) { const Q = P.clone(), [x, y, z] = axles[k]; for (let i = 0; i < Q.count; i++) Q.setXYZ(i, P.getX(i) - x, P.getY(i) - y, P.getZ(i) - z); g.setAttribute('position', Q); } const m = new THREE.Mesh(g, mat); m.castShadow = material.name !== 'glass'; m.receiveShadow = true; m.frustumCulled = false; m.renderOrder = 4; (k < axles.length ? wheels[k].spin : body).add(m); });
  }
  return { root, body, wheels, dispose() { root.traverse((o) => { if (o.isMesh) { o.material.dispose(); o.geometry.setIndex(null); } }); } };
}

/** A small camera drone, built from simple shapes. */
export function droneModel() {
  const root = new THREE.Group(), M = (c, r = 0.5, m = 0.1, o = {}) => lit(new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...o })), grey = M('#54585c'), dark = M('#17181a'), glass = M('#050608', 0.08), add = (g, m, x, y, z, to = root) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; o.renderOrder = 4; to.add(o); return o; };
  add(new THREE.CapsuleGeometry(0.045, 0.13, 6, 12).rotateX(Math.PI / 2).scale(1.15, 0.8, 1), grey, 0, 0, 0); add(new THREE.BoxGeometry(0.07, 0.03, 0.12), dark, 0, 0.035, 0.02); const gimbal = new THREE.Group(); gimbal.position.set(0, -0.03, -0.12); root.add(gimbal); add(new THREE.BoxGeometry(0.05, 0.045, 0.05), dark, 0, 0, 0, gimbal); add(new THREE.CylinderGeometry(0.016, 0.018, 0.02, 14).rotateX(Math.PI / 2), glass, 0, 0, -0.033, gimbal);
  const blur = lit(new THREE.MeshStandardMaterial({ color: '#1b1c1e', transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })), rotors = []; for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const a = add(new THREE.BoxGeometry(0.018, 0.014, 0.17), grey, x * 0.085, 0.005, z * 0.095); a.rotation.y = Math.atan2(x, z); add(new THREE.CylinderGeometry(0.014, 0.016, 0.035, 10), dark, x * 0.145, 0.02, z * 0.155); const d = add(new THREE.CircleGeometry(0.095, 24).rotateX(-Math.PI / 2), blur, x * 0.145, 0.042, z * 0.155); d.castShadow = false; const b = add(new THREE.BoxGeometry(0.19, 0.003, 0.014), dark, x * 0.145, 0.041, z * 0.155); rotors.push(b); add(new THREE.SphereGeometry(0.006, 6, 5), M(z < 0 ? '#ff2a1a' : '#24ff5a', 0.4, 0, { emissive: z < 0 ? '#ff2a1a' : '#24ff5a', emissiveIntensity: 6 }), x * 0.145, -0.004, z * 0.155); }
  root.scale.setScalar(1.5); return { root, rotors, gimbal };
}
