import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { N8AOPass } from 'n8ao';
import { Temporal } from './taa.js';

// Camera finish: filmic response, slight lens falloff, a warm Chennai grade, edge smoothing and fine grain.
const FINISH = { uniforms: { tDiffuse: { value: null }, px: { value: new THREE.Vector2() }, time: { value: 0 }, exposure: { value: 0.86 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform vec2 px; uniform float time, exposure;
  vec3 film(vec3 c){ mat3 A = mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), B = mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); c = A * c; c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .4329510) + .238081); return clamp(B * c, 0., 1.); }
  vec3 tap(vec2 u){ return film(max(texture2D(tDiffuse, u).rgb, 0.) * exposure / .6); } float lum(vec3 c){ return sqrt(dot(c, vec3(.299,.587,.114))); }
  void main(){ vec3 m = tap(vUv), n = tap(vUv + vec2(0., px.y)), s = tap(vUv - vec2(0., px.y)), e = tap(vUv + vec2(px.x, 0.)), w = tap(vUv - vec2(px.x, 0.)); float lm = lum(m), ln = lum(n), ls = lum(s), le = lum(e), lw = lum(w), hi = max(lm, max(max(ln, ls), max(le, lw))), lo = min(lm, min(min(ln, ls), min(le, lw)));
    vec3 c = m; if (hi - lo > max(.05, hi * .12)) { bool hz = abs(ln + ls - 2. * lm) > abs(le + lw - 2. * lm); vec3 a = hz ? (abs(ln - lm) > abs(ls - lm) ? n : s) : (abs(le - lm) > abs(lw - lm) ? e : w); c = mix(m, a, clamp(abs(lm - (ln + ls + le + lw) * .25) / (hi - lo), 0., .5)); } else c = clamp(m + (m * 4. - n - s - e - w) * .2, 0., 1.);
    float g = dot(c, vec3(.2126,.7152,.0722)); c = mix(vec3(g), c, 1.2); c *= mix(vec3(.985,1.,1.03), vec3(1.025,1.005,.965), smoothstep(.1, .8, g)); vec2 q = vUv - .5; c *= 1. - dot(q, q) * .32;
    c = pow(max(c, 0.), vec3(1. / 2.2)); c = clamp((c - .05) * 1.2, 0., 1.); /* measured against street photographs: factory/match.py */ c += (fract(sin(dot(gl_FragCoord.xy + fract(time) * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5) * .014; gl_FragColor = vec4(c, 1.); }` };

export class Post {
  constructor(renderer, scene, camera, q) {
    renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.scale = q.scale ?? 1; const c = (this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q.ao ? 0 : q.msaa })));
    if (q.ao) { const a = (this.ao = new N8AOPass(scene, camera, 4, 4)); Object.assign(a.configuration, { aoRadius: 2.6, distanceFalloff: 1, intensity: 3.2, gammaCorrection: false, halfRes: true, transparencyAware: false }); a.setQualityMode('Low'); c.addPass(a); const low = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }), whole = a.setSize.bind(a), draw = a.render.bind(a); a.setSize = (w, h) => { this.full = [w, h]; const x = Math.round(w * this.scale), y = Math.round(h * this.scale); low.setSize(x, y); whole(x, y); }; a.render = (r, out, ...rest) => draw(r, low, ...rest); this.taa = new Temporal(camera, () => ({ color: low.texture, depth: a.beautyRenderTarget.depthTexture, width: low.width, height: low.height })); c.addPass(this.taa); } else c.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.16, 0.6, 1.6); c.addPass(this.bloom); this.finish = new ShaderPass(FINISH); c.addPass(this.finish);
  }
  size(w, h, r) { this.composer.setPixelRatio(r); this.composer.setSize(w, h); this.bloom.setSize(w * r / 2, h * r / 2); this.finish.uniforms.px.value.set(1 / (w * r), 1 / (h * r)); }
  /** Draw the scene at a part of the full size; the temporal pass rebuilds the rest. */
  rescale(s) { this.scale = s; if (this.ao) this.ao.setSize(...this.full); }
  render(dt, rider, origin) { if (rider) this.taa?.begin(rider, origin); this.finish.uniforms.time.value += dt; this.composer.render(dt); this.after?.(); }
}
