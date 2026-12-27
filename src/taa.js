import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const halton = (i, b) => { let f = 1, r = 0; while (i) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const V = 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const F = `varying vec2 v; uniform sampler2D tNow, tOld, tDepth; uniform mat4 back, before, step_; uniform vec2 px, lo, jit; uniform vec3 rider, moved; uniform float fresh;
vec3 y(vec3 c){ c = max(c, 0.); c /= 1. + max(c.r, max(c.g, c.b)); return vec3(dot(c, vec3(.25,.5,.25)), dot(c, vec3(.5,0.,-.5)), dot(c, vec3(-.25,.5,-.25))); }
vec3 rgb(vec3 c){ float t = c.x - c.z; c = max(vec3(t + c.y, c.x + c.z, t - c.y), 0.); return c / max(1. - max(c.r, max(c.g, c.b)), .002); }
vec3 old(vec2 u){ vec2 s = 1. / px, p = u * s, c = floor(p - .5) + .5, f = p - c, w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), w = w1 + w2, o = w2 / w; vec2 a = (c - 1.) * px, b = (c + o) * px, d = (c + 2.) * px;
  vec4 r = vec4(texture2D(tOld, vec2(b.x, a.y)).rgb, 1.) * w.x * w0.y + vec4(texture2D(tOld, vec2(a.x, b.y)).rgb, 1.) * w0.x * w.y + vec4(texture2D(tOld, b).rgb, 1.) * w.x * w.y + vec4(texture2D(tOld, vec2(d.x, b.y)).rgb, 1.) * w3.x * w.y + vec4(texture2D(tOld, vec2(b.x, d.y)).rgb, 1.) * w.x * w3.y; return max(r.rgb / r.a, 0.); }
void main(){ // tNow is smaller than the picture being made: each frame's samples fall on different spots, and together they fill in the fine grid
  vec2 p = v / lo - jit, ctr = floor(p) + .5, d = p - ctr, big = lo / px; vec3 m = vec3(0.), q = m, l = vec3(9.), h = -l, c = m; float near = 1., W = 0.; vec2 at = v; ivec2 top = ivec2(1. / lo + .5) - 1;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { vec2 o = vec2(i, j); ivec2 T = clamp(ivec2(ctr + o), ivec2(0), top); vec3 s = y(texelFetch(tNow, T, 0).rgb); m += s; q += s * s; l = min(l, s); h = max(h, s); vec2 e = o - d; float w = exp(-1.7 * dot(e, e)); c += s * w; W += w; float z = texelFetch(tDepth, T, 0).r; if (z < near) { near = z; at = (ctr + o + jit) * lo; } }
  c /= W; m /= 9.; vec3 sd = sqrt(max(q / 9. - m * m, 0.)); vec4 n_ = vec4(vec3(at, near) * 2. - 1., 1.), w = back * n_, o = step_ * n_; if (distance(w.xyz / w.w, rider) < 1.7) o -= before * vec4(moved * w.w, 0.); vec2 u = o.xy / o.w * .5 + .5 + (v - at);
  if (fresh > .5 || u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1.) { gl_FragColor = vec4(rgb(c), 1.); return; }
  vec3 k = y(old(u)), a = max(l, m - sd * 1.3), b = min(h, m + sd * 1.3), mid = (a + b) * .5, e = (b - a) * .5 + 1e-4, t = abs((k - mid) / e); float over = max(t.x, max(t.y, t.z)); if (over > 1.) k = mid + (k - mid) / over;
  vec2 f = d * big; float hit = mix(1., clamp(exp(-1.1 * dot(f, f)) * 1.15, .12, 1.), clamp(big.x * 4. - 4., 0., 1.)), speed = length((u - v) / px); hit = mix(hit, 1., smoothstep(1., 1.8, over)); // no usable past here: take this frame's smooth guess everywhere, or it would look like a sieve
  gl_FragColor = vec4(rgb(mix(k, c, mix(.09, .2, clamp(speed / 24., 0., 1.)) * hit)), 1.); }`;

/** Temporal anti-aliasing and upscaling: every frame looks through a slightly different sub-pixel, and earlier frames are carried over to where their surface is now. */
export class Temporal extends Pass {
  constructor(camera, from) {
    super(); this.camera = camera; this.from = from; this.i = 0; this.w = this.h = 4; const rt = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }); this.a = rt(); this.b = rt(); this.fresh = 3; this.prev = new THREE.Matrix4(); this.vp = new THREE.Matrix4(); this.last = new THREE.Vector3(); this.origin = null;
    this.u = { tNow: { value: null }, tOld: { value: null }, tDepth: { value: null }, back: { value: new THREE.Matrix4() }, before: { value: new THREE.Matrix4() }, step_: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() }, lo: { value: new THREE.Vector2() }, jit: { value: new THREE.Vector2() }, rider: { value: new THREE.Vector3() }, moved: { value: new THREE.Vector3() }, fresh: { value: 1 } };
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: V, fragmentShader: F, depthTest: false, depthWrite: false })); this.copy = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, vertexShader: V, fragmentShader: 'varying vec2 v; uniform sampler2D t; void main(){ gl_FragColor = texture2D(t, v); }', depthTest: false, depthWrite: false }));
  }
  setSize(w, h) { this.w = w; this.h = h; this.a.setSize(w, h); this.b.setSize(w, h); this.u.px.value.set(1 / w, 1 / h); this.fresh = 2; }
  /** Before drawing: remember the true view, then nudge the camera by part of a pixel. */
  begin(rider, origin) {
    const c = this.camera, k = 1 + (this.i++ % 32), { width: w, height: h } = this.from(), jx = halton(k, 2) - 0.5, jy = halton(k, 3) - 0.5; c.clearViewOffset(); c.updateMatrixWorld(); this.vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); this.u.back.value.copy(this.vp).invert(); this.u.before.value.copy(this.prev);
    if (this.origin && this.origin !== origin) this.u.before.value.multiply(new THREE.Matrix4().makeTranslation(origin.x - this.origin.x, 0, origin.z - this.origin.z)); this.origin = origin; this.u.rider.value.set(rider.x - origin.x, rider.y + 0.8, rider.z - origin.z); this.u.moved.value.set(rider.x - this.last.x, rider.y - this.last.y, rider.z - this.last.z); this.last.set(rider.x, rider.y, rider.z); if (this.u.moved.value.length() > 8) this.fresh = 1;
    this.u.step_.value.multiplyMatrices(this.u.before.value, this.u.back.value); // joined here, in double precision: rounding errors would pile up frame after frame and saw every upright edge
    this.prev.copy(this.vp); c.setViewOffset(w, h, jx, jy, w, h); this.u.lo.value.set(1 / w, 1 / h); this.u.jit.value.set(jx, -jy);
  }
  render(renderer, out) {
    const from = this.from(); this.camera.clearViewOffset(); this.u.tNow.value = from.color; this.u.tOld.value = this.a.texture; this.u.tDepth.value = from.depth; this.u.fresh.value = this.fresh > 0 ? 1 : 0; this.fresh--; renderer.setRenderTarget(this.b); this.quad.render(renderer); [this.a, this.b] = [this.b, this.a];
    this.copy.material.uniforms.t.value = this.a.texture; renderer.setRenderTarget(this.renderToScreen ? null : out); this.copy.render(renderer);
  }
}
