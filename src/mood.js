// Time of day and weather: sun, sky, haze, street lamps, headlights, rain, puddle reflections and umbrellas.
import * as THREE from 'three';
import { shared, storeless } from './materials.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { settings } from './menu.js';

const D = Math.PI / 180, dir = (az, el) => new THREE.Vector3(Math.sin(az * D) * Math.cos(el * D), Math.sin(el * D), -Math.cos(az * D) * Math.cos(el * D));
// az and el say where the sun (or moon) stands; day is how much of the sun's glow through leaves and skin is left
const TIMES = {
  day: { sun: null, color: '#fff0dc', power: 5.2, env: 0.95, haze: [0.60, 0.63, 0.66], fog: 0.00021, expo: 1, day: 1, night: 0, mode: 0 },
  dusk: { sun: dir(262, 9), color: '#ff9b52', power: 3.4, env: 0.8, haze: [0.60, 0.42, 0.32], fog: 0.00032, expo: 1.12, day: 0.6, night: 0.35, mode: 1 },
  night: { sun: dir(120, 48), color: '#8fb0ff', power: 0.34, env: 1.9, haze: [0.085, 0.062, 0.052], fog: 0.0004, expo: 1.75, day: 0.02, night: 1, mode: 2 },
};
const RAIN = { day: { haze: [0.46, 0.49, 0.52], power: 0.55, env: 1.15, expo: 1.25 }, dusk: { haze: [0.30, 0.28, 0.30], power: 0.35, env: 1.05, expo: 1.7 }, night: { haze: [0.052, 0.048, 0.052], power: 0.03, env: 1.6, expo: 1.8 } };
const SPAN = 256, SPOTS = 1500, DROPS = 5200;

export class Mood {
  constructor(renderer, scene, camera, light, post, world, props, crowd) {
    Object.assign(this, { renderer, scene, camera, light, post, world, props, crowd, spots: [], glows: [], at: { x: 1e9, z: 1e9 }, k: null });
    // a live map of lamp light on the ground, 256 m across, painted afresh every frame after dark
    this.map = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, depthBuffer: false }); shared.uLamp.value = this.map.texture;
    const quad = (n, vert, frag, extra) => { const g = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(2, 2); g.index = p.index; g.setAttribute('position', p.attributes.position); const A = [0, 1].map(() => new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('iA', A[0]); g.setAttribute('iB', A[1]); g.instanceCount = 0; const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: vert, fragmentShader: frag, ...extra })); m.frustumCulled = false; return Object.assign(m, { A, set: (i, a, b) => { A[0].array.set(a, i * 4); A[1].array.set(b, i * 4); }, send: (n) => { g.instanceCount = n; for (const q of A) { q.clearUpdateRanges(); q.addUpdateRange(0, n * 4); q.needsUpdate = true; } } }); };
    this.pools = quad(SPOTS, `attribute vec4 iA, iB; varying vec2 v; varying vec3 c; void main(){ v = position.xy; c = iB.rgb; gl_Position = vec4((iA.xy + position.xy * iA.z) / ${SPAN / 2}., 0., 1.); }`, 'varying vec2 v; varying vec3 c; void main(){ float f = max(0., 1. - dot(v, v)); gl_FragColor = vec4(c * f * f * f, 1.); }', { depthTest: false, side: THREE.DoubleSide }); this.board = new THREE.Scene().add(this.pools);
    this.halo = quad(SPOTS, 'attribute vec4 iA, iB; varying vec2 v; varying vec3 c; void main(){ v = position.xy; c = iB.rgb; vec4 p = viewMatrix * vec4(iA.xyz, 1.); float s = iA.w * (1. + -p.z * .012); p.xy += position.xy * s; p.z += .25; gl_Position = projectionMatrix * p; }', 'varying vec2 v; varying vec3 c; void main(){ float d = length(v), f = max(0., 1. - d); gl_FragColor = vec4(c * (f * f * f * .22 + smoothstep(.16, .07, d) * 2.2), 1.); }'); this.halo.renderOrder = 20; scene.add(this.halo);
    this.rain = this.streaks(); scene.add(this.rain); this.brolly = this.umbrellas(); scene.add(this.brolly);
    // last frame, half size, with its depth: puddles look things up in it
    this.mirror = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }); this.keep = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, z: { value: null }, nf: { value: new THREE.Vector2() } }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'varying vec2 v; uniform sampler2D t, z; uniform vec2 nf; void main(){ float d = texture2D(z, v).r; gl_FragColor = vec4(min(texture2D(t, v).rgb, 8.), min(nf.x * nf.y / (nf.y - d * (nf.y - nf.x)), 60000.)); }' })); shared.uMir.value = this.mirror.texture;
    post.after = () => this.reflect(); this.set();
  }

  /** Apply the chosen time and weather. */
  set() {
    const T = TIMES[settings.time] ?? TIMES.day, wet = settings.weather === 'rain', k = (this.k = { ...T, ...(wet ? RAIN[settings.time] ?? RAIN.day : {}), wet }); if (wet) { k.fog *= 3.2; k.day *= 0.15; }
    const L = this.light, s = T.sun ?? L.noon; L.dir = s; shared.uSun.value.copy(s); L.csm.lightDirection.copy(s).negate(); for (const l of L.csm.lights) { l.color.set(k.color); l.intensity = k.power; } shared.uHaze.value.setRGB(...k.haze); this.scene.fog.density = k.fog; this.scene.environmentIntensity = k.env; shared.uDay.value = k.day; shared.uNight.value = k.night; shared.uWet.value = wet ? 1 : 0; shared.uGlow.value = wet || k.night > 0.9 ? 0 : 1;
    L.paint(k.mode, wet, s, k.color); this.props.turnSun?.(); this.rain.visible = wet; this.brolly.visible = wet; this.halo.visible = k.night > 0.1; this.at.x = 1e9; this.under = false; L.tick = 0; if (this.post.taa) this.post.taa.fresh = 2; this.post.bloom.strength = k.night > 0.9 ? 0.42 : 0.16; this.post.bloom.threshold = k.night > 0.9 ? 0.75 : 1.6;
  }

  streaks() {
    const g = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(1, 1); g.index = p.index; g.setAttribute('position', p.attributes.position); const a = new Float32Array(DROPS * 3).map(() => Math.random()); g.setAttribute('iR', new THREE.InstancedBufferAttribute(a, 3)); g.instanceCount = DROPS;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: shared.uTime, uHaze: shared.uHaze, drift: { value: new THREE.Vector3() } }, vertexShader: `attribute vec3 iR; uniform float uTime; uniform vec3 drift; varying float a; varying float e; void main(){ vec3 B = vec3(26., 15., 26.), fall = vec3(1.1, -9.5 - iR.x * 2., .7); vec3 q = mod(iR * B + fall * uTime - cameraPosition - drift, B) - B * .5; vec3 c = cameraPosition + q; float D = length(q); vec3 up = normalize(fall), side = normalize(cross(up, q)); c += side * position.x * (.004 + D * .0011) + up * position.y * .42; a = smoothstep(.6, 2., D) * smoothstep(13., 9., D); e = position.x * 2.; gl_Position = projectionMatrix * viewMatrix * vec4(c, 1.); }`, fragmentShader: 'uniform vec3 uHaze; varying float a, e; void main(){ gl_FragColor = vec4(uHaze * 1.5 + .02, a * .42 * (1. - e * e)); }' })); m.frustumCulled = false; m.renderOrder = 30; return m;
  }
  umbrellas() {
    const R = 0.52, N = 8, p = []; for (let i = 0; i < N; i++) for (let j = 0; j < 4; j++) { const at = (a, t) => { const w = i + a, sag = 1 - 0.07 * Math.sin(a * Math.PI) * t, r = R * Math.sin(t * 1.25) / Math.sin(1.25) * sag; return [Math.cos(w / N * 6.2832) * r, 0.30 * (Math.cos(t * 1.25) - 1), Math.sin(w / N * 6.2832) * r]; }; for (let q = 0; q < 2; q++) { const a = q / 2, b = (q + 1) / 2, t = j / 4, u = (j + 1) / 4, A = at(a, t), B = at(b, t), C = at(b, u), E = at(a, u); p.push(...A, ...C, ...B, ...A, ...E, ...C); } }
    const dome = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); dome.computeVertexNormals(); const stick = new THREE.CylinderGeometry(0.007, 0.007, 0.78, 5).translate(0, -0.4, 0).toNonIndexed(); stick.deleteAttribute('uv'); const paint = (g, c) => g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => c).flat(), 3));
    const m = new THREE.InstancedMesh(mergeGeometries([paint(dome, [1, 1, 1]), paint(stick, [0.25, 0.25, 0.25])]), storeless(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.55 })), 110); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(330).fill(1), 3); m.frustumCulled = false; m.castShadow = true; m.count = 0; return m;
  }
  static hasBrolly(w) { return (w.tint[3] * 37.7) % 1 < 0.6; }

  /** Everything that shines near (x, z): street lamps, tube lights and open shops. */
  gather(x, z) {
    this.at = { x, z }; this.spots.length = this.glows.length = 0; for (const g of this.metro?.near.values() ?? []) for (const [X, y, Z] of g.userData.lamps ?? []) { const d = Math.hypot(X - x, Z - z); if (d < 320) this.glows.push([X, y, Z, 0.26, 1.9, 2.2, 2.4]); if (d < 150) this.spots.push([X, Z, 11, 0.30, 0.35, 0.37]); } for (const t of this.props.tiles.values()) if (t.lamps && t.c) for (let i = 0, a = t.lamps; i < a.length; i += 4) { const X = a[i] + t.c.x, Z = a[i + 2] + t.c.z, d = Math.hypot(X - x, Z - z), k = a[i + 3]; if (d > 320) continue; const out = (X * 7.3 + Z * 3.1) % 1; if (k === 0) { if (Math.abs(out) < 0.06) continue; this.glows.push([X, a[i + 1], Z, 0.55, 3.2, 1.9, 0.8]); if (d < 150) this.spots.push([X, Z, 20, 0.80, 0.46, 0.19]); } else if (k === 1) { this.glows.push([X, a[i + 1], Z, 0.3, 1.9, 2.3, 2.6]); if (d < 150) this.spots.push([X, Z, 14, 0.30, 0.37, 0.40]); } else if (k === 4) { if (Math.abs(out) < 0.2) continue; const w = out > 0.55; this.glows.push([X, a[i + 1], Z, 0.17, ...(w ? [2.2, 1.35, 0.6] : [1.7, 2.0, 2.2])]); if (d < 150) this.spots.push([X, Z, 6.5, ...(w ? [0.26, 0.165, 0.08] : [0.17, 0.205, 0.22])]); } else if (d < 150) this.spots.push([X, Z, 5.4, ...(k === 2 ? [0.20, 0.15, 0.095] : [0.14, 0.165, 0.175])]); }
  }

  update(me, paused, under) {
    if (under !== this.under) { this.under = under; for (const l of this.light.csm.lights) l.intensity = under ? 0 : this.k.power; this.scene.environmentIntensity = this.k.env * (under ? 0.8 : 1); } // no sun in a tunnel
    const k = this.k, o = this.world.origin, d = this.rain.material.uniforms.drift.value; d.set(o.x % 26, 0, o.z % 26);
    if (k.night > 0.1) {
      if (Math.hypot(me.x - this.at.x, me.z - this.at.z) > 6 || this.props.dirty || !(this.tick = ((this.tick ?? 0) + 1) % 90)) this.gather(me.x, me.z); const c = [Math.round((me.x - o.x) * 4) / 4, Math.round((me.z - o.z) * 4) / 4]; shared.uLampC.value.set(...c); let n = 0, g = 0;
      const spot = (x, z, r, a, b, e) => { if (n < SPOTS) this.pools.set(n++, [x - o.x - c[0], z - o.z - c[1], r, 0], [a, b, e, 0]); }, glow = (x, y, z, s, a, b, e) => { if (g < SPOTS) this.halo.set(g++, [x - o.x, y, z - o.z, s], [a, b, e, 0]); }; for (const s of this.spots) spot(...s); for (const s of this.glows) glow(...s);
      const eye = this.camera.position, car = (v, len, wide, two) => { const s = Math.sin(v.heading), q = -Math.cos(v.heading), y = v.y + (len > 7 ? 1.0 : 0.72), fx = v.x + s * len / 2, fz = v.z + q * len / 2, bx = v.x - s * len / 2, bz = v.z - q * len / 2, ahead = (eye.x + o.x - v.x) * s + (eye.z + o.z - v.z) * q > 0; for (const e of two ? [0] : [-0.38, 0.38]) { const ox = -q * e * wide, oz = s * e * wide; if (ahead) glow(fx + ox, y, fz + oz, two ? 0.34 : 0.3, 3.0, 2.75, 2.3); else glow(bx + ox, y + 0.05, bz + oz, 0.17, 2.2, 0.10, 0.04); } spot(fx + s * 5, fz + q * 5, 4.6, 0.22, 0.20, 0.16); spot(fx + s * 2, fz + q * 2, 2.4, 0.16, 0.145, 0.12); spot(bx - s * 0.7, bz - q * 0.7, 1.5, 0.10, 0.006, 0.003); };
      for (const v of this.crowd.cars) if (!v.fresh && v.D < 150) car(v, v.len, v.wide, v.wide < 1); if (me.spec && !me.down) car(me, me.spec.len, me.spec.wide, me.spec.two); this.pools.send(n); this.halo.send(g);
      const s = Math.sin(me.heading), q = -Math.cos(me.heading); shared.uHeadP.value.set(me.x - o.x + s * (me.spec?.len ?? 0) / 2, me.y + 0.8, me.z - o.z + q * (me.spec?.len ?? 0) / 2, me.spec && !me.down ? 1 : 0); shared.uHeadD.value.set(s, -0.06, q).normalize();
      const R = this.renderer, was = R.getRenderTarget(), clear = R.getClearColor(new THREE.Color()), alpha = R.getClearAlpha(); R.setRenderTarget(this.map); R.setClearColor(0, 1); R.clear(); R.render(this.board, this.camera); R.setRenderTarget(was); R.setClearColor(clear, alpha);
    } else shared.uHeadP.value.w = 0;
    if (k.wet) { const m = this.brolly, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1); let n = 0; for (const w of this.crowd.walkers) { if (w.fresh || w.D > 90 || n >= 110 || !Mood.hasBrolly(w)) continue; const s = w.tint[3], tall = this.crowd.people.outfits[w.name]?.tall ?? 1.68, c = Math.cos(w.face), q = Math.sin(w.face); M.compose(V.set(w.x - o.x + c * 0.13 + q * 0.12, w.y + tall + 0.33, w.z - o.z + q * 0.13 - c * 0.12), Q.setFromEuler(E.set(-0.12 * Math.sin(w.clock * 5) * 0.2 - 0.1, -w.face, 0.06, 'YXZ')), S); m.setMatrixAt(n, M); const h = (s * 91.3) % 1, C = h < 0.62 ? [0.012, 0.012, 0.014] : h < 0.72 ? [0.35, 0.02, 0.05] : h < 0.82 ? [0.02, 0.07, 0.28] : h < 0.91 ? [0.25, 0.05, 0.22] : [0.02, 0.2, 0.12]; m.instanceColor.array.set(C, n++ * 3); } m.count = n; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; }
  }

  /** Keep this frame for the puddles of the next. */
  reflect() { if (!this.k.wet || !this.post.taa) { shared.uMirOn.value = 0; return; } const t = this.post.taa, w = Math.round(t.w / 2), h = Math.round(t.h / 2), f = t.from(); if (this.mirror.width !== w || this.mirror.height !== h) this.mirror.setSize(w, h); const u = this.keep.material.uniforms; u.t.value = t.a.texture; u.z.value = f.depth; u.nf.value.set(this.camera.near, this.camera.far); const R = this.renderer, was = R.getRenderTarget(); R.setRenderTarget(this.mirror); this.keep.render(R); R.setRenderTarget(was); shared.uMirV.value.copy(t.vp); shared.uMirOn.value = 1; }
}
