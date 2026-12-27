import * as THREE from 'three';
import { GLSL_HASH, FH, BASE, STOCK } from './hash.js';
import { BUMPS, noise } from './bumps.js';

export const shared = { uRider: { value: new THREE.Vector2() }, uView: { value: 2000 }, uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uHaze: { value: new THREE.Color(0.60, 0.63, 0.66) }, uWallC: { value: null }, uWallN: { value: null }, uGndC: { value: null }, uGndN: { value: null }, uShops: { value: null }, uNoise: { value: null }, uSkyA: { value: null }, uSkyO: { value: new THREE.Vector2() }, uSkyR: { value: null }, uFloor: { value: 0 }, uTess: { value: new THREE.Vector4() }, uDay: { value: 1 }, uNight: { value: 0 }, uWet: { value: 0 }, uGlow: { value: 1 }, uLamp: { value: null }, uLampC: { value: new THREE.Vector2() }, uHeadP: { value: new THREE.Vector4() }, uHeadD: { value: new THREE.Vector3(0, 0, -1) }, uMir: { value: null }, uMirV: { value: new THREE.Matrix4() }, uMirOn: { value: 0 }, uCabin: { value: 0 } };
shared.uSkyR = { value: shared.uRider.value };
{ const t = new THREE.DataTexture(new Uint8Array(2048 * 2048 * 4).fill(205), 2048, 2048); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; shared.uSkyA.value = t; }
/** Put one square's open-sky picture into the shared 2 km map; it wraps round, so the four squares around the rider never collide. */
export function storeSky(renderer, data, c) { const src = new THREE.DataTexture(data, 1024, 1024), m = (v) => ((v % 2048) + 2048) % 2048; renderer.copyTextureToTexture(src, shared.uSkyA.value, null, new THREE.Vector2(m(c.x), m(c.z - 1024))); src.dispose(); }
// Light that reaches a point from the sky, given what stands around it. The rest arrives as a dim warm bounce off walls and dust.
const SKY = `uniform float uDay, uNight, uWet; uniform sampler2D uLamp; uniform vec2 uLampC; uniform vec4 uHeadP; uniform vec3 uHeadD;
vec3 lamps(vec3 p, vec3 n, float h){ if (uNight < .05) return vec3(0.); vec3 L = textureLod(uLamp, (p.xz + n.xz * 1.1 - uLampC) / 256. + .5, 0.).rgb; L = L / (1. + max(L.r, max(L.g, L.b)) * .9) * (.24 + .76 * max(n.y, 0.) + .62 * length(n.xz)) * exp(-max(h - 4., 0.) * .32); // street lamps and shop light
  vec3 d = p - uHeadP.xyz; float q = length(d); d /= max(q, .01); return (L + vec3(1., .92, .78) * uHeadP.w * smoothstep(.86, .985, dot(d, uHeadD)) * max(dot(n, -d) * .8 + .2, 0.) * 2.6 / (1. + q * q * .010)) * uNight; }
uniform sampler2D uSkyA; uniform vec2 uSkyO, uSkyR; uniform float uFloor; float sA = 1.;
float openSky(vec2 p, float h){ vec4 s = texture(uSkyA, (p + uSkyO) / 2048.); float v = h < 4. ? mix(s.r, s.g, clamp((h - .6) / 3.4, 0., 1.)) : h < 10. ? mix(s.g, s.b, (h - 4.) / 6.) : mix(s.b, s.a, clamp((h - 10.) / 12., 0., 1.)); return mix(v, .8, smoothstep(290., 370., distance(p, uSkyR))); }`, SKY_USE = `#include <aomap_fragment>
 { float k_ = clamp(sA, 0., 1.); reflectedLight.indirectDiffuse *= mix(vec3(.50,.42,.33), vec3(1.), k_); reflectedLight.indirectSpecular *= .15 + .85 * k_; reflectedLight.indirectDiffuse += material.diffuseContribution * lamps(vWp, inverseTransformDirection(normal, viewMatrix), vWp.y - uFloor); }`;
export const skyMap = { SKY, SKY_USE };
{ const t = new THREE.DataTexture(noise, 1024, 1024, THREE.RedFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; shared.uNoise.value = t; }
let csm = null; const waiting = new Set();
export const useShadows = (c) => { csm = c; for (const m of waiting) { m.needsUpdate = true; } };

// Distance haze takes the sun's warmth when you look towards it, and thins with height.
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth; varying vec3 vFogW;\n#endif';
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
  vFogDepth = -mvPosition.z; vFogW = (inverse(viewMatrix) * mvPosition).xyz;
#endif`;
THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\n uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogW; uniform float fogDensity, uGlow; uniform vec3 uSun;\n#endif';
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  { vec3 fd = vFogW - cameraPosition; float L = length(fd), hh = max((vFogW.y + cameraPosition.y) * .5, 0.); float fa = 1. - exp(-L * fogDensity * exp(-hh / 420.)); float fs = max(dot(fd / max(L, 1e-3), uSun), 0.);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor + uGlow * vec3(1., .86, .62) * (pow(fs, 6.) * .10 + pow(fs, 90.) * .2), fa * .97); }
#endif`;

/** Splits a 4x4 picture sheet into a 16-layer GPU texture array. Decoding happens off the main thread. */
export async function sheet(url, srgb, aniso, height) {
  const bmp = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none' }), S = bmp.width / 4, cv = new OffscreenCanvas(S, S), g = cv.getContext('2d', { willReadFrequently: true }), data = new Uint8Array(S * S * 4 * 16);
  for (let i = 0; i < 16; i++) { g.drawImage(bmp, -(i % 4) * S, -(i >> 2) * S); data.set(g.getImageData(0, 0, S, S).data, i * S * S * 4); await new Promise((r) => setTimeout(r)); }
  if (height) { const h = await createImageBitmap(await (await fetch(height)).blob(), { colorSpaceConversion: 'none' }), W = h.width / 4; for (let i = 0; i < 16; i++) { g.drawImage(h, (i % 4) * W, (i >> 2) * W, W, W, 0, 0, S, S); const p = g.getImageData(0, 0, S, S).data; for (let k = 0, o = i * S * S * 4; k < S * S * 4; k += 4) data[o + k + 3] = p[k]; await new Promise((r) => setTimeout(r)); } h.close(); } // relief height travels in the normal map's spare channel
  bmp.close(); const t = new THREE.DataArrayTexture(data, S, S, 16); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true; t.onUpdate = () => { t.image.data = null; t.onUpdate = null; }; return t;
}

/** Adds our surface code to a standard physically based material. `surf` sets: vec3 sC (colour), vec3 sN (world normal), float sR (roughness), float sM (metal), vec3 sE (glow). */
export function pbr(mat, { vHead = '', vMain = '', fHead = '', surf = '', after = '' }) {
  waiting.add(mat); mat.onBeforeCompile = (s, r) => {
    if (csm) { const own = mat.onBeforeCompile, key = mat.customProgramCacheKey; csm.setupMaterial(mat); const theirs = mat.onBeforeCompile; mat.onBeforeCompile = own; mat.customProgramCacheKey = key; theirs.call(mat, s, r); s.defines = { ...s.defines, ...mat.defines }; }
    Object.assign(s.uniforms, shared, mat.userData.uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp; varying vec3 vWn;\n${vHead}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${vMain}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n vec4 wp_ = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\n wp_ = instanceMatrix * wp_;\n#endif\n vWp = (modelMatrix * wp_).xyz; vWn = inverseTransformDirection(transformedNormal, viewMatrix);${after}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nprecision highp sampler2DArray;\nvarying vec3 vWp; varying vec3 vWn; vec3 sC, sN, sE; float sR, sM;\n${SKY}\n#define texture(a, b) texture(a, b, -.5)\nvec3 un(vec4 t){ vec2 p = t.xy * 2. - 1.; return vec3(p, sqrt(max(.05, 1. - dot(p, p)))); }\n${fHead}\n#undef texture`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n sC = diffuseColor.rgb; sN = normalize(vWn); sR = roughness; sM = metalness; sE = vec3(0.); sA = openSky(vWp.xz + sN.xz * .8, vWp.y - uFloor) * 1.25;\n#define texture(a, b) texture(a, b, -.5)\n${surf}\n#undef texture\n if (uWet > 0. && sR > .1) { float w_ = .3 + .7 * smoothstep(.2, .8, normalize(vWn).y); sC *= 1. - .36 * w_; sR = mix(sR, max(.16, sR * .42), w_); }\n diffuseColor.rgb = sC;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = sR;').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = sM;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(sN, 0.)).xyz);').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += sE;').replace('#include <aomap_fragment>', SKY_USE);
  };
  const id = [vHead, vMain, fHead, surf, after].join('|'); let hash = 5381; for (let i = 0; i < id.length; i++) hash = (Math.imul(hash, 33) ^ id.charCodeAt(i)) >>> 0;
  mat.customProgramCacheKey = () => `${hash}${csm ? 's' : ''}`; return mat;
}

export const storeless = (m) => lit(m);
/** Standard material plus our sun shadows and haze, for ready-made models. */
export function lit(mat) { waiting.add(mat); mat.onBeforeCompile = (s, r) => { if (csm) { const own = mat.onBeforeCompile; csm.setupMaterial(mat); const theirs = mat.onBeforeCompile; mat.onBeforeCompile = own; theirs.call(mat, s, r); s.defines = { ...s.defines, ...mat.defines }; } Object.assign(s.uniforms, shared);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\n vec4 wp_ = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\n wp_ = instanceMatrix * wp_;\n#endif\n vWp = (modelMatrix * wp_).xyz;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp;\n${SKY}`).replace('#include <aomap_fragment>', ` sA = openSky(vWp.xz, vWp.y - uFloor) * 1.25;\n${SKY_USE}`); };
  mat.customProgramCacheKey = () => (csm ? 'lit-s' : 'lit'); return mat; }

const PAINT = `
vec3 paint(uint s, float kind, float street){
  float r = rnd(s, 11u, 0u), q = rnd(s, 12u, 0u); vec3 c;
  if (kind == 13.) c = r < .5 ? vec3(.80,.56,.17) : r < .72 ? vec3(.86,.84,.79) : r < .86 ? vec3(.74,.70,.62) : vec3(.72,.42,.36);
  else if (r < .26) c = vec3(.80,.73,.58); else if (r < .42) c = vec3(.83,.80,.73); else if (r < .54) c = vec3(.70,.67,.61); else if (r < .62) c = vec3(.79,.62,.35); else if (r < .69) c = vec3(.55,.67,.55); else if (r < .76) c = vec3(.76,.50,.42); else if (r < .82) c = vec3(.45,.62,.70); else if (r < .88) c = vec3(.80,.70,.36); else if (r < .92) c = vec3(.62,.30,.24); else if (r < .95) c = vec3(.70,.45,.58); else c = vec3(.52,.50,.47);
  c *= vec3(1. + .16 * (rnd(s, 91u, 0u) - .5), 1. + .11 * (rnd(s, 92u, 0u) - .5), 1. + .20 * (rnd(s, 93u, 0u) - .5)); return c * (.84 + .22 * q);
}`;

// Relief: walk along the view ray through the stored height until it goes under the surface, so stones, cracks and brick joints have real depth.
const RELIEF = `vec2 relief(sampler2DArray m, float l, vec2 u, vec2 dir, float depth){ vec2 dx = dFdx(u), dy = dFdy(u); vec2 st = dir * depth / 9.; float h = 1., a = 0., pa = 0.; for (int i = 0; i < 9; i++) { a = textureGrad(m, vec3(u, l), dx, dy).a; if (a >= h) break; pa = a; h -= 1. / 9.; u += st; } float o = clamp((a - h) / max(a - h + (h + 1. / 9. - pa), 1e-3), 0., 1.); return u - st * o; }`;

const WALLS = `uniform vec3 uHaze; ${RELIEF} uniform sampler2DArray uWallC, uWallN, uShops; uniform float uTime; ${GLSL_HASH} ${PAINT}
const float STOCK[32] = float[32](${STOCK.map((v) => v.toFixed(1)).join()});
vec3 wC(float l, vec2 u){ return texture(uWallC, vec3(u, l)).rgb; }
float box2(vec2 q, vec2 lo, vec2 hi, float a){ vec2 k = smoothstep(lo - a, lo + a, q) * (1. - smoothstep(hi - a, hi + a, q)); return k.x * k.y; }
// what a pane mirrors: the row of houses across the road, 18 m off, with sky above; it slides as you walk past
vec3 across(vec3 R, vec3 N, vec3 T, float h, uint seed){
  float t = 18. / max(dot(R, N), .06), y = h + R.y * t, u = dot(vWp + R * t, T) / 8.5, c = floor(u), x = fract(u) * 8.5; uint k = uint(int(c) + 90000); float r = rnd(seed & 7u, k, 3u), top = 3.4 + floor(r * 4.6) * 3.1, aa = .04 + fwidth(y);
  vec2 g = vec2(mod(x, 2.8), mod(y, 3.1)); float win = box2(g, vec2(.8, 1.), vec2(2., 2.3), aa) * smoothstep(1.4, .4, aa), lit = step(.62, rnd(k, uint(int(x / 2.8)), uint(max(int(y / 3.1), 0) + 7)));
  vec3 wall = mix(vec3(.36,.31,.24), vec3(.22,.25,.28), fract(r * 7.3)) * (.75 + .5 * fract(r * 13.7)) * (.05 + .95 * uDay); wall = mix(wall, mix(wall * .3, vec3(.9,.7,.42) * .5, lit * uNight), win);
  return mix(wall, uHaze * 1.2 + vec3(-.05, .0, .10) * R.y * uDay, smoothstep(top - aa, top + aa, y)); }`;

const BUILDING = `
  uint seed = uint(vInfo.x + .5), wid = uint(vMeta.y + .5); float kind = vInfo.y, floors = vInfo.z, street = vMeta.x, len = vMeta.z; vec3 N = normalize(vWn);
  bool shed = kind == 4. || kind == 10.; float old = rnd(seed, 21u, 0u);
  if (vInfo.w > .5) { // roofs
    vec2 u = vLocal.xz; float r = rnd(seed, 31u, 0u), px = fwidth(u.x) + fwidth(u.y); vec3 T = vec3(1,0,0), B = vec3(0,0,-1); float l; vec2 uv;
    float big = vnoise(u * .23 + r * 90.), mid = vnoise(u * 1.1 + 7.);
    if (shed) { l = r < .55 ? 6. : 7.; uv = u / 3.; sC = wC(l, uv); if (l == 6.) sC *= mix(vec3(1.0,1.02,1.05), vec3(.75,.55,.42), smoothstep(.45, .8, big)); sR = .55; sM = l == 6. ? .25 : 0.; }
    else if (floors < 1.5 && r < .34) { l = 10.; uv = u / 2.6; sC = wC(l, uv) * (.55 + .4 * big) * vec3(.82,.80,.82); sR = .9; }
    else { l = big > .62 ? 12. : 11.; uv = u / 4.; vec3 a = wC(11., uv) * vec3(3.1,3.0,2.75), b = wC(5., uv * .7) * vec3(.80,.77,.70); sC = mix(a, b, .5) * mix(.55, 1.05, smoothstep(.2, .75, big)) * (.8 + .3 * mid); sC = mix(sC, vec3(.80,.79,.75) * (.75 + .3 * mid), step(r, .5) * step(.42, r) * .8); sC = mix(sC, vec3(.42,.17,.12) * (.7 + .5 * mid), step(.86, r) * .85); l = 5.; sR = .93; }
    vec3 n = un(texture(uWallN, vec3(uv, l))); sN = normalize(T * n.x + B * n.y + N * n.z * 1.2); sA = openSky(vWp.xz, floors * 3.1 + 1.) * 1.05;
  } else {
    float u = vWall.x, v = vWall.y - ${BASE.toFixed(2)}, px = max(fwidth(vWall.x), fwidth(vWall.y)), show = 1. - smoothstep(.12, .55, px); vec3 T = vec3(N.z, 0., -N.x), V = normalize(cameraPosition - vWp); vec3 vt = vec3(dot(V, T), V.y, max(dot(V, N), .16));
    vec3 tint = paint(seed, kind, street); float tr = rnd(seed, 13u, 0u); vec3 trim = kind == 13. ? vec3(.86,.85,.80) : tr < .5 ? tint * 1.12 + .05 : tr < .7 ? vec3(.40,.20,.15) : tr < .85 ? vec3(.78,.76,.70) : vec3(.25,.36,.42);
    float two = rnd(seed, 24u, 0u); if (!shed && kind != 13. && two < .42) tint = mix(tint, two < .12 ? vec3(.36,.16,.12) : two < .24 ? tint * vec3(.52,.56,.62) : two < .33 ? vec3(.80,.77,.68) : paint(seed + 77u, 0., street), smoothstep(.01, -.01, v - (fract(two * 41.) < .5 ? 1.02 : 3.04))); // a second colour below
    float lay = shed ? (tr < .5 ? 6. : tr < .8 ? 15. : 7.) : old < .22 ? 1. : old < .34 ? 2. : old < .52 ? 4. : old < .66 ? 5. : tr < .5 ? 0. : 3.; if (kind == 13.) lay = old < .4 ? 4. : 0.; if (floors > 5.5 && tr < .25) lay = 13.;
    vec2 uv = vec2(u + float(seed) * .37, v) / (lay == 13. ? 2. : 3.2); if (px < .02) uv = relief(uWallN, lay, uv, -vt.xy / vt.z / (lay == 13. ? 2. : 3.2), (lay == 6. || lay == 15. ? .035 : .018) * (1. - smoothstep(.008, .02, px))); vec3 tex = wC(lay, uv); vec3 tn = un(texture(uWallN, vec3(uv, lay))); if (lay == 1. || lay == 2. || lay == 4.) { float pk = smoothstep(.46, .66, vnoise(vec2(u, v) * .42 + float(seed)) + .30 * exp(-max(v, 0.) * .7)); tex = mix(wC(0., uv), tex, pk); tn = mix(un(texture(uWallN, vec3(uv, 0.))), tn, pk); }
    sC = (lay == 7. || lay == 15. ? tex * 1.5 : tex * 2. * tint); sR = lay == 6. ? .5 : .9; sM = lay == 6. ? .2 : 0.; if (lay == 6.) sC = tex * mix(vec3(1.1), tint * 1.5, .5);
    // years of monsoon: dark mould under the parapet and sills, dust splashed up from the street, faded paint
    float H = floors * ${FH.toFixed(2)}, n1 = vnoise(vec2(u * 1.7 + float(seed), v * .16)), n2 = vnoise(vec2(u * 6.3, v * .5 + float(seed))), n3 = vnoise(vec2(u, v) * .55 + float(wid)), age = .35 + .65 * old;
    float top = smoothstep(2.6 * n1 + .4, 0., H + .8 - v), sill = smoothstep(.95, .15, mod(v, ${FH.toFixed(2)})) * step(1., v / ${FH.toFixed(2)}); float grime = clamp((top * 1.1 + sill * .55 * smoothstep(.35, .9, n2)) * (.35 + n2 * .9) * age + smoothstep(.55, .95, n3) * .35 * age, 0., .85);
    sC = mix(sC, sC * vec3(.30,.31,.29) + vec3(.012,.013,.010), grime); sC = mix(sC, vec3(.36,.29,.22) * (.7 + .5 * n3), .55 * exp(-max(v, 0.) * 1.9) * (.5 + .5 * n2));
    if (!shed) { float band = smoothstep(.02, .0, abs(mod(v, ${FH.toFixed(2)}) - .06) - .09) * step(2.9, v) * step(v, H + .2) * step(rnd(seed, 14u, 0u), .6); sC = mix(sC, trim * (.6 + .4 * n1), band * .75 * mix(.4, 1., show)); }
    sN = N;
    float bw0 = 2.7 + rnd(seed, 1u, 0u) * 1.1, bays = max(1., floor(len / bw0 + .5)), bw = len / bays, fl = floor(v / ${FH.toFixed(2)});
    bool shops = !shed && kind != 5. && kind != 13. && len > 2.6 && (street >= 2. || (street == 1. && rnd(seed, 4u, 0u) < .42));
    if (!shed && len >= 1.9 && v > 0. && fl < floors) {
      float bi = clamp(floor(u / bw), 0., bays - 1.); uint cell = wid * 64u + uint(bi); vec2 q = vec2(u - (bi + .5) * bw, v - fl * ${FH.toFixed(2)}); float r = rnd(seed, cell, uint(fl) + 9u), r2 = rnd(seed, cell, uint(fl) + 109u); vec2 ray = -vt.xy / vt.z;
      bool glass = kind != 5. && kind != 13. && floors >= 3. && street >= 2. && rnd(seed, 90u, 0u) < .24, clad = kind != 13. && street > 0. && len > 5. && rnd(seed, 25u, 0u) < .34 && bi == floor(rnd(seed, 26u, 0u) * bays);
      if (clad && !(fl == 0. && shops)) { float c = rnd(seed, 27u, 0u); vec2 cu = vec2(u, v) / 1.7; vec3 st = c < .35 ? wC(14., cu) * vec3(1.5,1.35,1.2) : c < .7 ? wC(13., cu) * mix(vec3(1.5,1.1,.8), vec3(.7,.75,.8), rnd(seed, 28u, 0u)) : wC(5., cu) * trim * 1.9; sC = mix(st, st * .55, grime * .6); tn = un(texture(uWallN, vec3(cu, c < .35 ? 14. : c < .7 ? 13. : 5.))); sR = .7; }
      int ty = fl == 0. && shops ? (r < .62 ? 3 : 4) : glass && fl > 0. ? 5 : clad && fl > 0. ? 0 : (street > 0. && fl > 0. && rnd(seed, cell, 77u) < .3) ? 2 : (r < .13 ? 0 : 1); float aa = px * .7 + .004;
      if (ty == 5) { // mirrored glass in an aluminium grid
        vec2 g = vec2((q.x + bw * .5) / (bw / floor(bw / 1.15 + .5)), q.y / 1.55), c = floor(g), f = fract(g); float hue = rnd(seed, 95u, 0u), pane = rnd(seed, cell * 7u + uint(c.x) + 31u, uint(fl) * 3u + uint(c.y) + 500u); vec2 e = min(f, 1. - f) * vec2(1.15, 1.55); float bar = 1. - smoothstep(.028, .028 + aa, min(e.x, e.y)); vec3 gt = hue < .4 ? vec3(.10,.22,.34) : hue < .65 ? vec3(.10,.26,.22) : hue < .85 ? vec3(.24,.18,.10) : vec3(.16,.17,.19), wn = normalize(N + T * (pane - .5) * .03 + vec3(0., (fract(pane * 7.) - .5) * .03, 0.)), R = reflect(-V, wn); float fz = .16 + .84 * pow(1. - max(dot(V, wn), 0.), 4.);
        sE = across(R, N, T, float(fl) * 3.1 + q.y, seed) * mix(gt * 2.6, vec3(1.), fz * .6) * (.35 + fz * .65) * (1. - bar); if (uNight > .05 && pane < .34) sE += (pane < .22 ? vec3(.85,.95,1.) : vec3(1.,.75,.45)) * (.25 + .4 * f.y) * uNight * (1. - bar) * .6; sC = mix(gt * .12, vec3(.50,.51,.52), bar); sR = mix(.08, .45, bar); sM = 0.; sN = wn; tn = vec3(0., 0., 1.); }
      else if (ty == 1 || ty == 2) {
        float ww = min(bw - .7, .95 + rnd(seed, 2u, 0u) * .8), wh = 1.15 + rnd(seed, 3u, 0u) * .25; vec2 lo = vec2(-ww * .5, .95), hi = vec2(ww * .5, .95 + wh); if (ty == 2) { lo = vec2(-.55, .05); hi = vec2(.55, 2.15); }
        float in0 = box2(q, lo, hi, aa), surround = box2(q, lo - .09, hi + .09, aa) * (1. - in0); sC = mix(sC, trim * (.75 + .3 * n1), surround * .8);
        if (in0 > .001) {
          vec2 q2 = q + ray * .17; vec3 w; float wr = .85; vec3 wn = N; vec2 inn = step(lo, q2) * step(q2, hi);
          if (inn.x * inn.y < .5 && show > .02) w = sC * .72;
          else {
            q2 = clamp(q2, lo, hi); vec2 e = min(q2 - lo, hi - q2); float fr = 1. - smoothstep(.05, .05 + aa, min(e.x, e.y)), mul = 1. - smoothstep(.022, .022 + aa, abs(fract((q2.x - lo.x) / (hi.x - lo.x) * (ty == 2 ? 2. : 2.)) - .5) * 0. + abs(q2.x)); vec3 frame = rnd(seed, 15u, 0u) < .45 ? vec3(.17,.11,.075) : rnd(seed, 15u, 0u) < .75 ? vec3(.62,.62,.58) : trim * .7;
            bool louvre = kind == 13. || r2 > .74 || ty == 2;
            if (louvre) { float s = fract(q2.y / .062); vec3 lc = kind == 13. ? (rnd(seed, 16u, 0u) < .5 ? vec3(.34,.42,.46) : vec3(.80,.80,.76)) : mix(frame, trim, .4); w = lc * mix(.8, .45 + .75 * s, show * (1. - smoothstep(.02, .05, px))); wr = .7; }
            else { float cu = rnd(seed, cell, uint(fl) + 209u); vec3 room = vec3(.030,.030,.033) + (cu < .45 ? (.5 + .5 * cos(6.28 * (cu * 2.2 + vec3(0., .3, .6)))) * .16 * (.7 + .3 * sin(q2.x * 42.)) * step(abs(q2.x), ww * .5 * (.35 + cu)) : vec3(0.)); w = room; wr = .07; wn = normalize(N + T * (r2 - .5) * .035 + vec3(0., (r - .5) * .03, 0.)); }
            if (!louvre) { vec3 R = reflect(-V, wn); float fz = .09 + .91 * pow(1. - max(dot(V, wn), 0.), 5.); sE = across(R, N, T, float(fl) * 3.1 + q.y, seed) * fz * in0 * (1. - max(fr, mul)); } float ed = max(fr, mul); w = mix(w, frame, ed); wr = mix(wr, .7, step(.5, ed)); w *= .55 + .45 * smoothstep(0., .5, hi.y - q2.y); }
          if (ty == 1 && kind != 13. && rnd(seed, 17u, 0u) < .8) { vec2 g = q + ray * .06; float b = max(1. - smoothstep(.008, .008 + px * .8, abs(fract(g.y / .115) - .5) * .115), 1. - smoothstep(.009, .009 + px * .8, abs(fract(g.x / .30) - .5) * .30)); vec3 gc = rnd(seed, 18u, 0u) < .5 ? vec3(.62,.60,.55) : vec3(.06,.05,.05); float k = b * mix(.12, 1., show); w = mix(w, gc, k); wr = mix(wr, .6, k); wn = mix(wn, N, k); }
          if (uNight > .05 && rnd(seed, cell, uint(fl) + 401u) < (street > 0. ? .5 : .4)) { float cu = rnd(seed, cell, uint(fl) + 402u); vec3 glow = cu < .5 ? vec3(1.,.66,.34) : cu < .8 ? vec3(.82,.95,1.) : vec3(.55,.8,.62); float shut = kind == 13. || r2 > .74 || ty == 2 ? .14 * step(.55, fract(q2.y / .062)) : 1.; float bar = max(1. - smoothstep(.03, .05, abs(q2.x)), smoothstep(hi.y - .07, hi.y - .05, q2.y)); sE += glow * in0 * shut * (1. - bar) * (.35 + .5 * smoothstep(lo.y, hi.y, q2.y)) * (.75 + .25 * sin(q2.x * 38.) * step(.6, cu)) * .62 * uNight; } // someone is home
          sC = mix(sC, w, in0); sR = mix(sR, wr, in0); sN = normalize(mix(sN, wn, in0)); tn = mix(tn, vec3(0., 0., 1.), in0);
        }
      } else if (ty >= 3) {
        vec2 lo = vec2(-bw * .5 + .16, -.05), hi = vec2(bw * .5 - .16, 2.55); float in0 = box2(q, lo, hi, aa); vec3 w; float wr = .8; vec3 wn = N;
        if (ty == 4) { vec2 su = vec2(u, q.y) / 2.4; bool rust = r2 < .3; w = wC(rust ? 9. : 8., su); if (!rust) { float h = rnd(seed, cell, 5u); w *= 1.7 * (h < .4 ? vec3(.50,.55,.58) : h < .6 ? vec3(.20,.36,.55) : h < .8 ? vec3(.20,.42,.30) : vec3(.55,.20,.15)); } else w *= 1.3; vec3 sn = un(texture(uWallN, vec3(su, rust ? 9. : 8.))); wn = normalize(T * sn.x + vec3(0., 1., 0.) * sn.y + N * sn.z); wr = .5; w *= .7 + .3 * smoothstep(0., .7, q.y); }
        else { // look into the shop: a small lit room behind the wall
          vec3 rd = vec3(ray, 1.); float D = 2.6 + r2 * 1.5; float tx = (rd.x > 0. ? hi.x - q.x : lo.x - q.x) / (abs(rd.x) < 1e-3 ? 1e-3 : rd.x), ty_ = (rd.y > 0. ? 2.9 - q.y : -.0 - q.y) / (abs(rd.y) < 1e-3 ? 1e-3 : rd.y), t = min(min(tx, ty_), D); vec3 h = vec3(q + rd.xy * t, t); 
          float stock = STOCK[hs(seed * 31u + cell) & 31u], lod = max(0., log2(px * 190.)); if (t == D) w = textureLod(uShops, vec3((h.x - lo.x) / (hi.x - lo.x), 1. - h.y / 2.9, stock), lod).rgb; else if (t == tx) w = stock == 12. ? textureLod(uShops, vec3(h.z / 4.2 + .52, 1. - h.y / 2.9, stock), lod).rgb : textureLod(uShops, vec3(h.z / 2.9 + r2, 1. - h.y / 2.9, stock == 4. || stock == 5. ? 8. : stock == 1. ? 0. : stock), lod).rgb; else w = rd.y > 0. ? vec3(.55,.53,.48) : vec3(.33,.27,.23) * (.8 + .2 * step(.5, fract(h.x / .6)) ); 
          float lit = .16 + .5 * exp(-abs(h.z - D * .45) * .55) * (.35 + r2 * .65); vec3 lamp = mix(vec3(1., .93, .78), vec3(.88, .96, 1.), step(.35, r2)); sE = w * lamp * lit * in0 * .95; if (rd.y > 0. && t == ty_ && abs(h.z - D * .45) < .05 && abs(h.x) < .55) sE = vec3(2.6) * in0; w *= .10; wr = .9;
          float counter = step(q.y, .92) * step(r2, .55); vec3 cc = textureLod(uShops, vec3(u * .42, 1. - q.y * .34, stock == 12. ? 8. : stock), lod).rgb; float glass = step(.12, q.y) * step(q.y, .86) * step(.03, abs(fract(u / .9) - .5) * .9 - .0); w = mix(w, mix(vec3(.30,.20,.12) * (.7 + .5 * n1), cc * .28, glass), counter); wr = mix(wr, .12, glass * counter); sE = mix(sE, cc * glass * .10, counter); }
        sC = mix(sC, w, in0); sR = mix(sR, wr, in0); sN = normalize(mix(sN, wn, in0)); tn = mix(tn, vec3(0., 0., 1.), in0);
        float sg = box2(q, vec2(-bw * .5 + .05, 2.6), vec2(bw * .5 - .05, 3.35), aa); float sh = rnd(seed, cell, 31u); vec3 sc = sh < .3 ? vec3(.62,.07,.05) : sh < .5 ? vec3(.80,.55,.05) : sh < .7 ? vec3(.06,.15,.42) : sh < .85 ? vec3(.04,.30,.16) : vec3(.72,.71,.68); sC = mix(sC, sc, sg * .9); sR = mix(sR, .35, sg);
      }
    }
    sN = normalize(sN + (T * tn.x + vec3(0., 1., 0.) * tn.y) * 1.25 * show); sA = openSky(vWp.xz + N.xz * 1.6, v) * 1.75 * mix(.45, 1., smoothstep(-.1, .9, v)) * mix(1., .72, smoothstep(.5, .0, H + .1 - v) * step(v, H));
  }`;

const wallAttr = { vHead: 'attribute vec4 wall; attribute vec4 info; varying vec2 vWall; varying vec3 vLocal; flat varying vec4 vInfo; flat varying vec3 vMeta;', vMain: 'vWall = wall.xy / 50.; vMeta = vec3(mod(wall.w, 16.), floor(wall.w / 16.), wall.z / 50.); vInfo = info; vLocal = position;' };
export const building = pbr(new THREE.MeshStandardMaterial({ roughness: 0.9 }), { ...wallAttr, fHead: `uniform vec4 uTess; varying vec2 vWall; varying vec3 vLocal; flat varying vec4 vInfo; flat varying vec3 vMeta; ${WALLS}`, surf: 'if (vInfo.w < .5 && !(vMeta.z == 1. && vMeta.x + vMeta.y == 0.) && distance(vWp.xz, uTess.xy) < uTess.w) discard;' + BUILDING });
// Walls within a few metres are cut as finely as the ground: plaster swells and flakes off, bricks and iron ridges stand out for real. Openings stay flat.
export const wallNear = pbr(new THREE.MeshStandardMaterial({ roughness: 0.9 }), {
  vHead: `attribute vec2 wall; attribute vec3 pack; uniform vec4 uTess; precision highp sampler2DArray; uniform sampler2DArray uWallN; varying vec2 vWall; varying vec3 vLocal; flat varying vec4 vInfo; flat varying vec3 vMeta; ${GLSL_HASH}
float swell(vec2 w, uint seed, float kind, float floors, float len, float street, uint wid){ float u = w.x, v = w.y - ${BASE.toFixed(2)}, old = rnd(seed, 21u, 0u), tr = rnd(seed, 13u, 0u); bool shed = kind == 4. || kind == 10.;
  float lay = shed ? (tr < .5 ? 6. : tr < .8 ? 15. : 7.) : old < .22 ? 1. : old < .34 ? 2. : old < .52 ? 4. : old < .66 ? 5. : tr < .5 ? 0. : 3.; if (kind == 13.) lay = old < .4 ? 4. : 0.; if (floors > 5.5 && tr < .25) lay = 13.;
  vec2 uv = vec2(u + float(seed) * .37, v) / (lay == 13. ? 2. : 3.2); float h = textureLod(uWallN, vec3(uv, lay), 1.).a; if (lay == 1. || lay == 2. || lay == 4.) { float pk = smoothstep(.46, .66, textureLod(uNoise, (vec2(u, v) * .42 + float(seed)) / 256., 0.).r + .30 * exp(-max(v, 0.) * .7)); h = mix(textureLod(uWallN, vec3(uv, 0.), 1.).a, h, pk); }
  float d = h * (lay == 6. || lay == 15. ? .03 : .022) + textureLod(uNoise, (vec2(u, v) * 1.1 + float(seed) * 3.) / 256., 0.).r * .016;
  if (floors >= 3. && street >= 2. && rnd(seed, 90u, 0u) < .24) return 0.; float open = 1.; if (!shed && len >= 1.9 && v > 0.) { float bw0 = 2.7 + rnd(seed, 1u, 0u) * 1.1, bays = max(1., floor(len / bw0 + .5)), bw = len / bays, fl = floor(v / ${FH.toFixed(2)}), bi = clamp(floor(u / bw), 0., bays - 1.); vec2 q = vec2(abs(u - (bi + .5) * bw), v - fl * ${FH.toFixed(2)}); bool shops = kind != 5. && kind != 13. && len > 2.6 && (street >= 2. || (street == 1. && rnd(seed, 4u, 0u) < .42));
    vec2 half_ = fl == 0. && shops ? vec2(bw * .5, 3.4) : vec2(max(.75, .62 + rnd(seed, 2u, 0u) * .4), 2.6); open = max(smoothstep(half_.x - .06, half_.x + .12, q.x), smoothstep(half_.y, half_.y + .1, q.y)); if (!(fl == 0. && shops)) open = max(open, 1. - smoothstep(-.05, .0, q.y)); }
  return d * open * smoothstep(0., .12, min(u, len - u)); }`,
  vMain: `vWall = wall; vLocal = position; float A_ = floor(pack.x + .5), B_ = floor(pack.y + .5), len_ = floor(A_ / 1024.) / 20.; A_ = mod(A_, 1024.); vMeta = vec3(mod(A_, 16.), floor(A_ / 16.), len_); vInfo = vec4(mod(B_, 256.), mod(floor(B_ / 256.), 32.), floor(B_ / 8192.), 0.); vec3 n_ = vec3(cos(pack.z), 0., sin(pack.z)); transformedNormal = normalMatrix * n_;
  transformed += n_ * swell(vWall, uint(vInfo.x + .5), vInfo.y, vInfo.z, len_, vMeta.x, uint(vMeta.y + .5)) * (1. - smoothstep(uTess.w * .7, uTess.w * .97, distance((modelMatrix * vec4(position, 1.)).xz, uTess.xy)));`,
  fHead: `uniform vec4 uTess; varying vec2 vWall; varying vec3 vLocal; flat varying vec4 vInfo; flat varying vec3 vMeta; ${WALLS}`, surf: 'if (distance(vWp.xz, uTess.xy) >= uTess.w) discard;' + BUILDING });


const GROUND = `${RELIEF} uniform sampler2DArray uGndC, uGndN; uniform float uTime; ${GLSL_HASH}
vec3 gC(float l, vec2 u){ return texture(uGndC, vec3(u, l)).rgb; } vec3 gN(float l, vec2 u){ return un(texture(uGndN, vec3(u, l))); } float gR(float l, vec2 u){ return texture(uGndN, vec3(u, l)).b; }
vec3 dust6(vec2 u){ vec3 c = gC(6., u); return mix(vec3(dot(c, vec3(.33))), c, .36) * vec3(1.10,1.06,1.01); }
uniform sampler2D uMir; uniform mat4 uMirV; uniform float uMirOn;
vec4 mirror(vec3 p, vec3 r){ // follow the reflected ray through last frame's picture until it passes behind something
  if (uMirOn < .5) return vec4(0.); float t = .12 + .1 * fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)) + uTime * 7.3)); for (int i = 0; i < 20; i++) { vec4 c = uMirV * vec4(p + r * t, 1.); if (c.w < .05) break; vec2 u = c.xy / c.w * .5 + .5; if (u.x < 0. || u.x > 1. || u.y < 0. || u.y > 1.) break; vec4 s = textureLod(uMir, u, 0.); float g = c.w - s.a; if (g > 0. && g < .25 + t * .34) { vec2 e = smoothstep(vec2(0.), vec2(.08), u) * smoothstep(vec2(0.), vec2(.05), 1. - u); return vec4(s.rgb, e.x * e.y); } t *= 1.30; } return vec4(0.); }
void soak(vec2 p, float extra, vec3 up){ // rain on the ground: a dark film, and water standing where it is low
  float low = vnoise(p * .19 + 11.) * .62 + vnoise(p * .83 + 3.) * .38, pud = smoothstep(.565, .635, low + extra) * uWet; up = normalize(mix(up, vec3(0., 1., 0.), pud)); vec2 q = p * 7., f = fract(q) - .5; float ph = fract(uTime * 1.7 + h21(floor(q)) * 9.), ring = sin(26. * (length(f) - ph * .5)) * exp(-abs(length(f) - ph * .5) * 26.) * (1. - ph) * step(h21(floor(q) + floor(uTime * 1.7 + h21(floor(q)) * 9.)), .55); float nearby = 1. - smoothstep(6., 22., distance(vWp, cameraPosition));
  vec3 V = normalize(cameraPosition - vWp); sN = normalize(mix(sN, up + vec3(f.x, 0., f.y) * ring * .16 * nearby, pud)); sC *= mix(1., .55, pud); sR = mix(sR, .05, pud);
  float nv = max(dot(V, normalize(mix(sN, up, .6))), 0.), F = mix(.10, 1., pud) * (.03 + .97 * pow(1. - nv, 5.)); vec3 R = reflect(-V, normalize(mix(up, sN, .3))); R.y = abs(R.y); vec4 m = mirror(vWp, R); sE += m.rgb * F * m.a; sA *= 1. - .85 * m.a * pud; }
vec3 water(vec2 p, float t, float s){ vec2 a = vec2(0.); for (int i = 0; i < 4; i++) { float f = float(i), k = s * pow(1.9, f); vec2 d = vec2(cos(f * 2.1 + .7), sin(f * 2.1 + .7)); vec2 q = p * k + d * t * (.6 + f * .35) + f * 13.; float e = .08; float n = vnoise(q); a += vec2(vnoise(q + vec2(e, 0.)) - n, vnoise(q + vec2(0., e)) - n) / e / (1. + f * .8); } return vec3(a.x, 0., a.y); }`;

const ROAD = `
  float code = vRoad.z, c = floor(mod(code, 50.) + .01), w = vRoad.w, m = vRoad.x * w, along = vRoad.y; vec2 p = vPos.xz; float px = max(fwidth(p.x), fwidth(p.y)), fine = 1. - smoothstep(.02, .12, px); vec3 up = normalize(vWn); { vec3 V = normalize(cameraPosition - vWp); float rf = 1. - smoothstep(.01, .03, px); if (rf > 0. && code < 98.) { bool fp = code > 96.5; float q = fp ? 2.2 : c <= 4. ? 2.5 : 2.; p += (relief(uGndN, fp ? 3. : c <= 4. ? 0. : 2., p / q, -V.xz / max(V.y, .22) / q, (fp ? .035 : .018) * rf) - p / q) * q; } }
  float n1 = vnoise(p * .13), n2 = vnoise(p * .9 + 40.), n3 = vnoise(p * 3.7 + 9.), n0 = vnoise(p * .021 + 3.); bool one = fract(code) > .25, dirt = code >= 50. && code < 99., cap = code >= 98. && code < 99.6; if (cap) { c = along; along = p.x; } float edge = cap ? 9. : w - abs(m); diffuseColor.a = 1.;
  if (code >= 99.7) { sC = texture(uGndC, vec3(p / 3. + vec2(vPos.y * .2, vPos.y / 3.), 15.)).rgb * vec3(1.15,1.12,1.05) * (.72 + .3 * n2); sR = .9; if (code < 101.5 && code > 100.5) sC *= 1.05; }
  else if (code > 96.5 && code < 97.9) { // footpath with painted kerb
    vec2 uv = p / 2.2; float l = n0 > .5 ? 3. : 4.; sC = gC(l, uv) * vec3(1.35,1.30,1.25) * (.75 + .4 * n2); sN = normalize(up + vec3(gN(l, uv).x, 0., -gN(l, uv).y) * .8); sR = .92; float k = w - 2.1; float a = abs(m); float kerb = step(a, k + .20) * step(k - .1, a); sC = mix(sC, mix(vec3(.035), vec3(.74,.73,.69), step(.5, fract(along / 1.2))) * (.65 + .4 * n3), kerb * (one ? 1. : .85)); sC = mix(sC, vec3(.36,.27,.19), smoothstep(.55, .85, n2) * .55); diffuseColor.a = smoothstep(.0, .25, w - a + n3 * .3 - .15); }
  else if (c >= 30. && c < 40.) { vec2 uv = p / 2.; sC = c > 30.5 ? gC(15., uv) * vec3(.66,.64,.60) * (.8 + .3 * n2) : mix(vec3(dot(gC(11., uv), vec3(.33))), gC(11., uv), .3) * vec3(1.0,.95,.89); sN = normalize(up + vec3(gN(11., uv).x, 0., -gN(11., uv).y)); sR = .95; float tie = step(fract(along / .65), .38) * step(abs(m), 1.37); sC = mix(sC, vec3(.31,.29,.265) * (.8 + .3 * n3), tie * fine * .8); float rail = 1. - smoothstep(.036, .036 + px, abs(abs(m) - .876)); sC = mix(sC, vec3(.27,.22,.19), rail); sR = mix(sR, .28, rail); sM = rail * .9; diffuseColor.a = smoothstep(.0, .4, w - abs(m) + n3 * .5 - .2); }
  else if (dirt) { vec2 uv = p / 3.; sC = mix(gC(5., uv), dust6(uv), smoothstep(.3, .7, n1)) * 1.25; float rut = smoothstep(.45, .1, abs(abs(m) - .75)); sC *= 1. + rut * .12; sN = normalize(up + vec3(gN(6., uv).x, 0., -gN(6., uv).y) * .9); sR = .97; diffuseColor.a = smoothstep(.0, .9, edge + n2 * 1.1 - .45); }
  else {
    bool major = c <= 4.; float cement = major ? 0. : step(.60, vnoise(vec2(floor(vRoad.y / 400.), code) * 7. + n0 * .001)); vec2 uv = p / (major ? 2.5 : 2.), uv2 = p / 7.3 + .37;
    float l = major ? 0. : 2.; vec3 a = gC(l, uv), b = gC(1., uv2); a = mix(textureLod(uGndC, vec3(uv, l), 6.).rgb, a, .44); float mixer = smoothstep(.35, .7, n1 * .7 + n2 * .3); vec3 tar = mix(a * (major ? vec3(1.75,1.85,2.0) : vec3(.62,.61,.60)), b * vec3(1.25,1.17,1.1), mixer * .6);
    vec3 con = gC(15., p / 3.) * vec3(.88,.86,.81); sC = mix(tar, con, cement); vec3 nn = mix(gN(l, uv), gN(1., uv2), mixer); sC = mix(sC, vec3(dot(sC, vec3(.33))), major ? .72 : .3); sN = normalize(up + vec3(nn.x, 0., -nn.y) * .9 * fine); sR = mix(.86, .92, cement);
    if (cement > .5) { float j = 1. - smoothstep(.012, .012 + px, abs(fract(along / 4.) - .5) * 4.); sC *= 1. - j * .5; }
    sC *= mix(1., .82, smoothstep(.9, .2, abs(abs(m) - w * .5)) * float(major)); // tyre-polished tracks
    float patch_ = smoothstep(.735, .745, vnoise(floor(p * 1.) * .0 + p * .35 + 20.)); sC = mix(sC, sC * .55, patch_ * .8); sR -= patch_ * .12;
    float pot = smoothstep(.80, .87, vnoise(p * .55 + 71.) + (n3 - .5) * .22) * (major ? .45 : 1.) * smoothstep(.6, 1.3, edge); sC = mix(sC, mix(gC(13., p / 1.1), gC(0., p / .9), smoothstep(.35, .6, vnoise(p * 6.1))) * vec3(.74,.72,.70), smoothstep(.25, .6, pot) * .85); { float g = dot(sC, vec3(.33)); sC = mix(sC, vec3(g) * vec3(1.06,1.,.93), pot * .7); } sC *= 1. - .35 * smoothstep(.0, .3, pot) * (1. - smoothstep(.3, .7, pot)); 
    float dust = smoothstep(1.1, .0, edge + (n2 - .5) * 1.4 + (n3 - .5) * .5); sC = mix(sC, dust6(p / 2.7) * .82, dust * .55); sR = mix(sR, .97, dust); sC = mix(sC, sC * vec3(1.18,1.10,.98), smoothstep(.4, .8, n0) * .35);
    float wear = smoothstep(.18, .62, n3 * .55 + n2 * .6), pf = 1. - smoothstep(.10, .55, px); if (major && !cap) { float line = 0., yl = 0., hw = .07, dash = step(fract(along / 9.), .36);
      if (!one) { float d = (1. - smoothstep(hw, hw + px, abs(m))) * (c < 2.5 && w > 4.4 ? 1. : dash); if (c <= 2.5) yl = d; else line = d; }
      else if (w > 4.) { float n = floor(w * 2. / 3.3 + .3), lane = w * 2. / n, q = abs(fract((m + w) / lane + .5) - .5) * lane; line = (1. - smoothstep(hw, hw + px, q)) * dash * step(abs(m), w - 1.2); }
      if (c <= 2.) line = max(line, 1. - smoothstep(hw, hw + px, abs(abs(m) - w + .45))); sC = mix(sC, vec3(.74,.73,.69), line * wear * pf * .85); sC = mix(sC, vec3(.74,.50,.07), yl * wear * pf * .85); sR = mix(sR, .6, max(line, yl) * wear); }
    { float n4 = vnoise(p * 9.3 + 2.), rag = edge + (n3 - .5) * .34 + (n2 - .5) * .5 + (n4 - .5) * .13 - .2; diffuseColor.a = cap ? 1. : smoothstep(.0, .05 + px, rag); sC *= mix(1., .62 + .38 * smoothstep(.0, .09, rag), fine); } }
  sA = code < 99.7 ? openSky(vWp.xz, vWp.y - uFloor > 3. ? 12. : 0.) * 1.15 : sA; if (uWet > 0. && code < 97.) soak(p, cap ? 0. : smoothstep(.80, .87, vnoise(p * .55 + 71.)) * .25 + smoothstep(1.3, .3, edge) * .05, up); if (vPos.y > 1e4) discard;`;
// Finely cut ground under the rider (see tess.js): the same surface, with its shape really there. The coarse version leaves a hole of the same size.
const HOLE = 'if (distance(vWp.xz, uTess.xy) < uTess.z) discard;', DISC = 'if (distance(vWp.xz, uTess.xy) >= uTess.z) discard;';
const shape = (H) => `float far_ = distance((modelMatrix * vec4(position, 1.)).xz, uTess.xy), keep_ = 1. - smoothstep(uTess.z * .72, uTess.z * .97, far_); vec2 p_ = position.xz; float e_ = max(.06, far_ * .02); float h0_ = ${H}(p_), hx_ = ${H}(p_ + vec2(e_, 0.)), hz_ = ${H}(p_ + vec2(0., e_)); transformed.y += h0_ * keep_; transformedNormal = normalMatrix * normalize(vec3(-(hx_ - h0_) * keep_ / e_, 1., -(hz_ - h0_) * keep_ / e_));`;
const roadAttr = { vHead: 'attribute vec4 road; varying vec4 vRoad; varying vec3 vPos;', vMain: 'vRoad = road; vPos = position;' }, roadFrag = { fHead: `varying vec4 vRoad; varying vec3 vPos; ${GROUND}`, surf: ROAD };
// Flat roads are painted in order over the ground without writing depth, so overlapping streets never flicker and their edges can crumble into dust.
export const road = pbr(new THREE.MeshStandardMaterial({ depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), { ...roadAttr, fHead: 'uniform vec4 uTess; ' + roadFrag.fHead, surf: HOLE + ROAD });
export const roadNear = pbr(new THREE.MeshStandardMaterial({ depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), { ...roadFrag,
  vHead: `${roadAttr.vHead} attribute float rim; uniform vec4 uTess; uniform sampler2D uNoise; ${BUMPS} float bump_(vec2 p){ float k = floor((rim + 500.) / 1000.); return roadH(p, rim - k * 1000., k); }`, vMain: roadAttr.vMain + shape('bump_'), fHead: 'uniform vec4 uTess; ' + roadFrag.fHead, surf: DISC + ROAD });
export const deck = pbr(new THREE.MeshStandardMaterial(), { ...roadAttr, ...roadFrag });

const WATER = `{ float t = uTime; vec3 wv = water(p, t, .55) * 1.; sN = normalize(vec3(0., 1., 0.) + wv * mix(.10, .02, smoothstep(.1, 2., px))); sR = .06; sM = 0.; sC = tintW; }`;
const LAND = `attribute float rim; uniform vec4 uTess; uniform sampler2D uNoise, uKind; precision highp sampler2DArray; uniform sampler2DArray uGndN; ${BUMPS}
float bump_(vec2 p){ float k = floor((rim + 500.) / 1000.), r = rim - k * 1000.; vec4 q = textureLod(uKind, vec2(p.x / 1024., 1. + p.y / 1024.), 0.); float wat = min(q.r, min(q.g, q.b)), pav = smoothstep(.2, .5, min(q.g, q.b)); if (wat > .3) return 0.; float far = distance((modelMatrix * vec4(p.x, position.y, p.y, 1.)).xz, uTess.xy);
  float land = landH(p) * (1. - .8 * pav) + (textureLod(uGndN, vec3(p / 2.8, pav > .5 ? 3. : 5.), 1.5).a - .6) * mix(.035, .012, pav); return mix(roadH(p, r, k) + .05 - .012 - far * .0016, land, smoothstep(-.12, .12, r)); }`;
export const ground = (tint, kinds, fine) => { const m = pbr(new THREE.MeshStandardMaterial(), {
  vHead: 'varying vec3 vPos;' + (fine ? 'varying float vRim;' + LAND : ''), vMain: 'vPos = position;' + (fine ? 'vRim = rim > 1500. && rim < 2500. ? 9. : rim - floor((rim + 500.) / 1000.) * 1000.;' + shape('bump_') : ''), fHead: `${fine ? 'varying float vRim;' : ''} varying vec3 vPos; uniform vec4 uTess; uniform sampler2D uTint, uKind; ${GROUND}`,
  surf: `${fine ? DISC : HOLE} if (vPos.y < -.35) discard; ${fine ? 'if (vRim < -1.1) { sC = vec3(.1); sR = 1.; } else {' : '{'} vec2 p = vPos.xz, guv = vec2(p.x / 1024., 1. + p.y / 1024.); float px = max(fwidth(p.x), fwidth(p.y)); vec4 k = texture(uKind, guv); vec3 sat = texture(uTint, vec2(guv.x * 128. / 129. + .5 / 129., guv.y * 128. / 129. + .5 / 129.)).rgb; vec3 up = normalize(vWn); { vec3 V = normalize(cameraPosition - vWp); float rf = 1. - smoothstep(.01, .03, px); if (rf > 0.) { bool pv = min(k.g, k.b) - k.r > .3; p += (relief(uGndN, pv ? 3. : 5., p / 2.8, -V.xz / max(V.y, .22) / 2.8, .045 * rf) - p / 2.8) * 2.8; } }
    float n1 = vnoise(p * .11), n2 = vnoise(p * .8 + 5.), n3 = vnoise(p * 4.1); float wat = min(k.r, min(k.g, k.b)), pav = max(0., min(k.g, k.b) - wat), veg = max(0., k.r - wat), sand = max(0., k.g - pav - wat), farm = max(0., k.b - pav - wat); veg = clamp(veg + (n2 - .5) * .9 * step(.02, veg), 0., 1.); pav = smoothstep(.35, .65, pav + (n1 - .5) * .7 + (n2 - .5) * .5) * step(.02, pav); float bare = max(0., 1. - pav - veg - sand - farm);
    vec2 u1 = p / 2.8; float gl = n1 > .5 ? 10. : 9.; { float weedy = smoothstep(.52, .66, vnoise(p * .12 + 33.) + (n3 - .5) * .16) * bare * (1. - smoothstep(.4, .9, sand)); bare -= weedy * .75; veg += weedy * .75; }
    sC = vec3(0.); vec3 nn = vec3(0.); // look up only the surfaces that are really here
    if (bare > .01) { vec3 d5 = gC(5., u1) * vec3(1.36,1.36,1.38); d5 = mix(vec3(dot(d5, vec3(.33))), d5, .62); sC += mix(d5, dust6(u1), smoothstep(.35, .75, n1)) * (.82 + .3 * n3) * bare; nn += gN(5., u1) * bare; }
    if (veg > .01) { sC += mix(gC(10., u1) * vec3(.80,.86,.62), gC(8., u1) * vec3(.85,.80,.62), smoothstep(.45, .8, n2)) * vec3(.94,.97,1.06) * veg; nn += gN(gl, u1) * veg; }
    if (sand > .01) { vec3 g = gC(7., u1); sC += mix(vec3(dot(g, vec3(.33))), g, .55) * vec3(1.16,1.10,1.0) * sand; nn += gN(7., u1) * sand; }
    if (farm > .01) { sC += gC(12., u1) * 1.35 * farm; nn += gN(12., u1) * farm; }
    if (pav > .01) { vec3 tile = gC(3., u1); sC += mix(mix(vec3(dot(tile, vec3(.33))), tile, .5) * vec3(1.42,1.36,1.28), gC(15., p / 3.4) * vec3(1.05,1.02,.95), smoothstep(.45, .55, vnoise(p * .043 + 9.))) * pav * (.72 + .4 * n2); nn += gN(3., u1) * pav; }
    float far = smoothstep(.05, 1.2, px); vec3 macro = pow(max(sat, vec3(.02)), vec3(1.05)) * 1.55; float lm = dot(sC, vec3(.33)), ls = dot(macro, vec3(.33)); sC = mix(sC * mix(vec3(1.), macro / max(ls, .02), .45) * mix(1., clamp(ls / .22, .6, 1.5), .5), macro * (.88 + .24 * n2), far * .72 * (1. - sand)); 
    sN = normalize(up + vec3(nn.x, 0., -nn.y) * .9 * (1. - smoothstep(.03, .3, px))); sR = .96; sC *= .86 + .28 * n1 * n2 + .1 * n3;
    float shore = smoothstep(1.1, -.05, vPos.y) * step(vPos.y, 1.6) * step(.5, sand + 0.); sC *= mix(1., .55, smoothstep(.55, .12, vPos.y) * step(vPos.y, .6)); sR = mix(sR, .35, smoothstep(.45, .1, vPos.y) * step(vPos.y, .5));
    vec3 tintW = vec3(.045,.060,.040) + sat * .10; sA = openSky(vWp.xz, 0.) * 1.15; if (uWet > 0. && wat < .45) soak(p, .02, up); if (wat > .45) ${WATER} }`,
}); m.userData.uniforms = { uTint: { value: tint }, uKind: { value: kinds } }; return m; };

export const sea = pbr(new THREE.MeshStandardMaterial({ depthWrite: false, depthTest: false }), { fHead: GROUND, vHead: '', surf: `vec2 p = vWp.xz + uOff; float px = max(fwidth(p.x), fwidth(p.y)); vec3 wv = water(p, uTime * 1.3, .16) + water(p.yx, uTime, .9) * .5; sN = normalize(vec3(0., 1., 0.) + wv * mix(.22, .03, smoothstep(.2, 12., px))); sR = mix(.07, .22, smoothstep(.2, 9., px)); sC = vec3(.012,.055,.062); float cr = vnoise(p * .035 + uTime * .05) * vnoise(p * .5 - uTime * .25); sC = mix(sC, vec3(.55), smoothstep(.55, .72, cr) * (1. - smoothstep(.3, 3., px)));` });
sea.userData.uniforms = { uOff: { value: new THREE.Vector2() } }; { const old = sea.onBeforeCompile; sea.onBeforeCompile = function (s, r) { old.call(sea, s, r); s.fragmentShader = s.fragmentShader.replace('vec3 sC,', 'uniform vec2 uOff; vec3 sC,'); }; }

export const farLand = pbr(new THREE.MeshStandardMaterial({ color: '#7d8060', roughness: 1 }), { vHead: 'varying vec3 vPos;', vMain: 'vPos = position;', fHead: `uniform vec2 uRider; uniform float uView; varying vec3 vPos; uniform sampler2D uFarMap; uniform vec4 uFarBox; ${GLSL_HASH}`, surf: 'if (vPos.y < .2 || distance(vWp.xz, uRider) < uView) discard; sC = pow(texture(uFarMap, vec2(vPos.x / uFarBox.x, -vPos.z / uFarBox.y)).rgb, vec3(1.05)) * 1.5;' });
farLand.userData.uniforms = { uFarMap: { value: null }, uFarBox: { value: new THREE.Vector4(1, 1, 0, 0) } };
export const skyline = pbr(new THREE.MeshStandardMaterial({ color: '#a39b8a', roughness: 0.9 }), { vHead: 'uniform vec2 uRider; uniform float uView;', vMain: 'if (distance((modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xz, uRider) < uView) transformed *= 0.;', fHead: GLSL_HASH, surf: 'if (uNight > .05 && abs(sN.y) < .5) { vec2 g = floor(vec2(dot(vWp.xz, vec2(-sN.z, sN.x)) / 3.2, vWp.y / 3.1)); float r = h21(g); sE = step(.70, r) * mix(vec3(1.,.62,.28), vec3(.75,.85,1.), step(.9, r)) * .45 * uNight; }' });

/** Railway concrete: vertex colour, tiled where one walks, stained and streaked on the sides. */
export const masonry = () => pbr(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), { fHead: 'uniform sampler2D uNoise;', surf: `vec2 p = vWp.xz + uSkyO; float n1 = texture(uNoise, p / 16.).r, n2 = texture(uNoise, p / 2.).r; vec3 g = normalize(vWn); if (!gl_FrontFacing) sN = g = -g;
  if (vColor.b > vColor.r * 1.5) { float a_ = dot(p, normalize(vec2(g.x, g.z) + 1e-4).yx * vec2(1., -1.)), rib = sin(a_ * 41.), ff = fwidth(a_) * 41., k = 1. - smoothstep(.6, 2.4, ff); vec2 t_ = normalize(vec2(g.x, g.z) + 1e-4).yx * vec2(1., -1.); sN = normalize(sN + vec3(t_.x, 0., t_.y) * cos(a_ * 41.) * .5 * k); sC *= (.86 + .14 * rib * k) * (.75 + .35 * n1); sC = mix(sC, vec3(.42, .30, .20), .55 * smoothstep(.5, .95, n1 * .7 + n2 * .4)); sR = .6; } // corrugated sheet
  else if (abs(g.y) > .8) { vec2 q = p / .4, c = floor(q), f = abs(fract(q) - .5); float w = max(fwidth(q.x), fwidth(q.y)), e = max(f.x, f.y), id = texture(uNoise, (c + .5) / 1024.).r, joint = smoothstep(.47 - w, .485 + w, e) * (1. - smoothstep(.4, 1.2, w)); sC *= .72 + .34 * n1 + .22 * (id - .5) * (1. - smoothstep(.5, 1.5, w)) + .16 * (n2 - .5); sC *= 1. - .45 * joint; sC = mix(sC, sC * vec3(.62, .58, .52), smoothstep(.45, .95, n1) * .7); sR = .92 - .2 * n2; sN = normalize(sN + vec3(id - .5, 0., n2 - .5) * .05); }
  else { vec2 u = vec2(abs(g.x) > abs(g.z) ? p.y : p.x, vWp.y); float d = textureLod(uNoise, u / vec2(5., 60.), 2.5).r, m = textureLod(uNoise, u / 17., 1.5).r; sC *= .7 + .3 * m + .3 * d; sC = mix(sC, vec3(.24, .21, .18), .4 * smoothstep(.3, .95, d * m * 1.7)); }` });
/** Painted steel of a carriage: road dust below, rain streaks, a slight ripple in the sheet. The pattern is fixed to the carriage, not to the world. */
export const carriage = () => pbr(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide }), { vHead: 'varying vec3 vLoc;', vMain: 'vLoc = position;', fHead: 'uniform sampler2D uNoise; varying vec3 vLoc;', surf: `vec3 g = normalize(vWn); if (!gl_FrontFacing) sN = g = -g; vec2 u = vec2(vLoc.z + vLoc.x, vLoc.y); float a = textureLod(uNoise, u / vec2(3., 40.), 2.5).r, b = textureLod(uNoise, vLoc.xz / 9. + vLoc.y * .07, 2.).r, side = 1. - abs(g.y), in_ = step(abs(vLoc.x), 1.6) * step(1.05, vLoc.y) * step(vLoc.y, 3.6) * step(abs(vLoc.z), 10.35);
  sC *= .9 + .12 * a + .08 * b; sC = mix(sC, vec3(.34, .27, .2), (1. - in_) * side * .4 * (1. - smoothstep(.9, 1.9, vLoc.y)) * (.4 + a)); sC *= 1. - .22 * in_ * smoothstep(1.7, 1.1, vLoc.y) * b; sR = mix(.38, .7, b); sN = normalize(sN + vec3(0., (textureLod(uNoise, u / 14., 3.).r - .5) * .05 * side, 0.)); sA = max(sA, .62); sE = sC * vColor.rgb * vec3(1., .97, .9) * in_ * (.17 + .12 * uNight) * (.55 + .45 * max(g.y, 0.) + .25 * abs(g.x));` });
/** Crushed granite between the sleepers, brown with brake dust near the rails. */
export const ballast = () => pbr(new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide }), { fHead: 'uniform sampler2DArray uGndC, uGndN; uniform sampler2D uNoise;', surf: `vec2 p = vWp.xz + uSkyO, u = p / 1.25; vec3 g = normalize(vWn); if (g.y < 0.) g = -g; vec4 q = texture(uGndN, vec3(u, 11.)); vec3 k = un(q); float n = texture(uNoise, p / 7.).r; sC = texture(uGndC, vec3(u, 11.)).rgb; sC = mix(vec3(dot(sC, vec3(.33))), sC, .22) * mix(vec3(1., .88, .77), vec3(1.12, 1.10, 1.07), n) * (.5 + .7 * q.a); sN = normalize(g + vec3(k.x, 0., -k.y) * 1.5); sR = .95;` });
/** Concrete under the ground. No daylight comes here, so its light is worked out from its own lamps. `glow`: brightness at vLoc. */
export const cavern = (glow, bore) => pbr(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), { vHead: 'varying vec3 vLoc;', vMain: 'vLoc = position;', fHead: 'uniform sampler2D uNoise; varying vec3 vLoc;', surf: `vec3 g = normalize(vWn); if (!gl_FrontFacing) g = -g; vec2 u = ${bore ? 'vec2(vLoc.z / 1.5, atan(vLoc.x, vLoc.y - 1.9) * 1.27)' : 'g.y > .7 ? vLoc.xz / .6 : g.y < -.7 ? vLoc.xz / 1.2 : abs(vLoc.x) > 9.9 ? vLoc.zy / vec2(1.8, .9) : vec2(vLoc.z + vLoc.x, vLoc.y) / vec2(1.2, 1.6)'};
  vec2 c = floor(u), f = abs(fract(u) - .5), w = fwidth(u); float id = textureLod(uNoise, (c + .5) / 1024., 0.).r, n = textureLod(uNoise, u / 9., 1.).r, line = max(smoothstep(.485 - w.x, .49 + w.x, f.x), smoothstep(.485 - w.y, .49 + w.y, f.y)) * (1. - smoothstep(.3, .9, max(w.x, w.y)));
  sE = vColor.rgb * (.8 + .16 * n + .14 * id) * (1. - .45 * line) * (${glow}); sC = vec3(0.); sR = ${bore ? '1.' : 'g.y > .7 ? .35 : .8'}; sA = 0.;` });
