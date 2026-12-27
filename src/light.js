import * as THREE from 'three';
import { CSM } from 'three/addons/csm/CSM.js';
import { shared } from './materials.js';

/** Photographed sky as background, reflections and fill light, plus a sun with cascaded shadows. */
export class Light {
  constructor(renderer, scene, camera, quality) { Object.assign(this, { renderer, scene, camera, quality }); }
  async load(name) {
    const [info, img] = await Promise.all([fetch(`${import.meta.env.BASE_URL}art/${name}.json`).then((r) => r.json()), new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}art/${name}.webp`)]);
    img.wrapS = THREE.RepeatWrapping; img.minFilter = THREE.LinearFilter; img.generateMipmaps = false; img.colorSpace = THREE.NoColorSpace;
    const az = (this.azimuth = 2.35), el = THREE.MathUtils.degToRad(info.elevation); // afternoon sun from the south-west
    this.dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    const uni = { sky: { value: img }, shift: { value: info.u - az / (Math.PI * 2) }, sun: { value: this.dir }, disc: { value: 1 }, haze: shared.uHaze, mode: { value: 0 }, wet: { value: 0 }, warm: { value: new THREE.Color(1, 0.6, 0.3) }, uTime: shared.uTime };
    const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthTest: false, depthWrite: false, toneMapped: false, uniforms: uni,
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position.z = gl_Position.w * .99999; }',
      fragmentShader: `varying vec3 d; uniform sampler2D sky; uniform float shift, disc, mode, wet, uTime; uniform vec3 sun, haze, warm; float hh(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
        void main(){ vec3 n = normalize(d); float u = atan(n.x, -n.z) / 6.2831853 + shift, v = clamp(asin(clamp(n.y, 0., 1.)) / 1.5707963, .001, .999);
          vec3 c = pow(texture2D(sky, vec2(u, v)).rgb, vec3(2.6)) * 4.; float s = max(dot(n, sun), 0.);
          c = mix(vec3(dot(c, vec3(.25,.6,.15))), c, .86) * 1.34; c = mix(haze * 1.12, c, smoothstep(-.02, .55, n.y) * .86); c += vec3(1., .86, .62) * (pow(s, 6.) * .10 + pow(s, 90.) * .35 + disc * smoothstep(.99985, .99995, s) * 16.);
          float up = max(n.y, 0.), photo = dot(texture2D(sky, vec2(u, v)).rgb, vec3(.33));
          if (mode > .5 && mode < 1.5) { float to = max(dot(normalize(vec3(n.x, 0., n.z)), normalize(vec3(sun.x, 0., sun.z))), 0.); vec3 low = mix(vec3(.62,.36,.30), vec3(1.5,.62,.20), to * to), high = mix(vec3(.20,.24,.40), vec3(.42,.34,.42), to); c = mix(low, high, smoothstep(0., .5, up)); c = mix(c, mix(vec3(.50,.30,.32), vec3(1.7,.72,.30), pow(to, 3.)) * (.55 + photo), smoothstep(.45, .8, photo) * smoothstep(.02, .18, up) * .75); c += warm * (pow(s, 6.) * .30 + pow(s, 80.) * .9 + disc * smoothstep(.9997, .9999, s) * 14.); }
          else if (mode > 1.5) { c = vec3(.012,.016,.030) + vec3(.13,.082,.045) * exp(-up * 6.) + vec3(.010,.009,.012) * smoothstep(.4, .9, photo); vec3 q = floor(n * 620.); float st = hh(q); c += step(.9988, st) * smoothstep(.12, .4, up) * (.10 + .3 * hh(q + 7.)) * (1. - smoothstep(.5, .7, photo)) * disc; c += vec3(.75,.82,1.) * (pow(s, 300.) * .05 + disc * smoothstep(.99992, .99996, s) * 2.6); }
          if (wet > .5) { float roll = photo * .5 + .5 * texture2D(sky, vec2(u * 2. + uTime * .0006, clamp(v * .7 + .2, .001, .999))).g; vec3 g = haze * mix(1.05, 1.5, smoothstep(0., .8, up)) * (.72 + .42 * roll); c = g; }
          if (n.y < 0.) c = mix(haze, haze * vec3(.62, .56, .48), smoothstep(0., -.35, n.y));
          gl_FragColor = vec4(c, 1.); }` });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), mat); dome.frustumCulled = false; dome.renderOrder = -2;
    this.noon = this.dir.clone(); this.uni = uni; this.dome = dome; this.paint(0, false, this.dir, '#fff0dc');
    this.scene.environmentIntensity = 0.95; shared.uSun.value.copy(this.dir);
    const q = this.quality; this.csm = new CSM({ maxFar: q.shadowFar, cascades: q.cascades, mode: 'custom', customSplitsCallback: (n, near, far, t) => { const S = n === 3 ? [18 / far, 80 / far, 1] : n === 2 ? [30 / far, 1] : [1]; S.forEach((v) => t.push(v)); }, parent: this.scene, shadowMapSize: q.shadow, lightDirection: this.dir.clone().negate(), camera: this.camera, lightIntensity: 5.2, lightMargin: 260, lightFar: 1200 });
    this.csm.fade = true; for (const l of this.csm.lights) { l.color.set('#fff0dc'); l.shadow.normalBias = 0.04; l.shadow.bias = -0.0002; }
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
  }
  /** Repaint the sky (0 afternoon, 1 sunset, 2 night) and take new fill light from it. */
  paint(mode, wet, sun, warm) { const u = this.uni; u.mode.value = mode; u.wet.value = wet ? 1 : 0; u.sun.value = sun; u.warm.value.set(warm); const s = new THREE.Scene().add(this.dome), pm = new THREE.PMREMGenerator(this.renderer), old = this.env; u.disc.value = 0; this.env = pm.fromScene(s, 0, 0.1, 10, { size: 256 }); this.scene.environment = this.env.texture; u.disc.value = 1; pm.dispose(); old?.dispose(); this.scene.add(this.dome); }
  resize() { this.csm?.updateFrustums(); }
  update() { // the near shadow layer refreshes every frame, wider ones take turns
    this.csm.update(); const n = (this.tick = (this.tick ?? 0) + 1), L = this.csm.lights; L.forEach((l, i) => { l.shadow.autoUpdate = false; if (i === 0 || n < 4 || (i === 1 ? n % 2 === 0 : n % 6 === 1)) l.shadow.needsUpdate = true; });
  }
}
