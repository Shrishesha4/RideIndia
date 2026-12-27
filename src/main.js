import * as THREE from 'three';
import { World } from './world.js';
import { Player } from './player.js';
import { Input } from './input.js';
import { Menu, settings } from './menu.js';
import { SPECS } from './vehicle.js';
import '@fontsource/baloo-thambi-2/600.css';
import '@fontsource/mukta-malar/400.css';
import '@fontsource/mukta-malar/600.css';
import '@fontsource/oswald/600.css';
import { CityMap } from './map.js';
import * as mats from './materials.js';
import { Light } from './light.js';
import { Post } from './post.js';
import { Props } from './props.js';
import { People } from './people.js';
import { Crowd } from './crowd.js';
import { Physics } from './physics.js';
import { Metro } from './metro.js';
import { Sound } from './audio.js';
import { Landmarks } from './landmarks.js';
import { Tess } from './tess.js';
import { Mood } from './mood.js';

const $ = (s) => document.querySelector(s), q = new URLSearchParams(location.search), base = `${import.meta.env.BASE_URL}world/`;
const say = (t) => { $('#veil p').textContent = t; };

async function start() {
  const canvas = $('#view'), renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  const phone = matchMedia('(pointer: coarse)').matches;
  // tiers trade view distance for speed; the resolution then follows the measured frame time
  const TIERS = [{ view: 900, tex: 512, dpr: 1, shadow: 1024, cascades: 1, shadowFar: 70, small: true, ao: false, msaa: 0 }, { view: 1500, tex: 1024, dpr: 1, shadow: 1024, cascades: 2, shadowFar: 160, small: true, ao: true, msaa: 0, scale: 0.7 }, { view: 2300, tex: 1024, dpr: 1.5, shadow: 2048, cascades: 3, shadowFar: 320, ao: true, msaa: 4, scale: 0.75 }, { view: 3200, tex: 2048, dpr: 2, shadow: 3072, cascades: 3, shadowFar: 450, ao: true, msaa: 4, scale: 0.8 }];
  let tier = Math.min(3, Math.max(0, +(q.get('q') ?? (settings.quality === 'auto' ? (phone ? 0 : 2) : settings.quality)))); const quality = { ...TIERS[tier], aniso: Math.min(tier > 1 ? 8 : 2, renderer.capabilities.getMaxAnisotropy()) };
  let ratio = Math.min(devicePixelRatio, quality.dpr);
  const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0, 0.00021); scene.fog.color = mats.shared.uHaze.value; // the constructor copies its colour, and this one has to follow the weather
  const camera = new THREE.PerspectiveCamera(settings.fov, 1, 0.3, 45000);
  const sea = new THREE.Mesh(new THREE.CircleGeometry(40000, 64).rotateX(-Math.PI / 2), mats.sea); sea.renderOrder = -1; sea.frustumCulled = false; sea.receiveShadow = false; scene.add(sea);
  const light = new Light(renderer, scene, camera, quality), post = new Post(renderer, scene, camera, quality);
  const resize = () => { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); post.size(innerWidth, innerHeight, ratio); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); light.resize(); }; addEventListener('resize', resize); resize();

  const art = `${import.meta.env.BASE_URL}art/`, sfx = quality.small ? '_s' : '';
  const [manifest, wc, wn, gc, gn, , shops] = await Promise.all([fetch(`${base}manifest.json`, { cache: 'no-cache' }).then((r) => r.json()), mats.sheet(`${art}wall_col${sfx}.webp`, true, quality.aniso), mats.sheet(`${art}wall_nrm${sfx}.webp`, false, quality.aniso, `${art}wall_hgt${sfx}.webp`), mats.sheet(`${art}ground_col${sfx}.webp`, true, quality.aniso), mats.sheet(`${art}ground_nrm${sfx}.webp`, false, quality.aniso, `${art}ground_hgt${sfx}.webp`), light.load('sky_cloudy'), mats.sheet(`${art}shops${sfx}.webp`, true, quality.aniso)]); mats.shared.uShops.value = shops;
  Object.assign(mats.shared.uWallC, { value: wc }); mats.shared.uWallN.value = wn; mats.shared.uGndC.value = gc; mats.shared.uGndN.value = gn; mats.useShadows(light.csm); resize();
  const world = new World(scene, manifest, base, quality), me = new Player(world, scene), props = (world.props = new Props(scene, world, quality)); me.look = settings.outfit; me.seed = settings.seed; props.load().then(() => me.dress(props)).catch((e) => console.error('props', e));
  const tess = new Tess(world, quality), people = new People(scene, world, quality), crowd = new Crowd(world, people, props, quality); props.sees = (x, z) => people.sees(x, z) || Math.hypot(x - me.x, z - me.z) < 14; people.load().catch((e) => console.error('people', e));
  const physics = new Physics(world, props, people, scene); physics.load().catch((e) => console.error('physics', e));
  const landmarks = new Landmarks(scene, world), sound = new Sound(world); const metro = new Metro(scene, world); metro.load(`${base}metro.bin?v=${manifest.version}`, `${base}rail.bin?v=${manifest.version}`).catch((e) => console.error('metro', e));
  const mood = new Mood(renderer, scene, camera, light, post, world, props, crowd); mood.metro = metro; props.loaded = () => mood.set();
  me.meet = (x, z, r) => physics.meet(me, crowd, x, z, r, Math.sin(me.heading) * me.speed + Math.cos(me.heading) * me.side, -Math.cos(me.heading) * me.speed + Math.sin(me.heading) * me.side);
  const live = { hit: (w, vx, vz) => { crowd.fallen(physics, { ...w, face: w.face }, { x: vx, y: 0.6, z: vz }, w); me.speed *= 0.93; sound.crash(4); }, horn: (c) => sound.beep(c, me, [Math.cos(cam.yaw), Math.sin(cam.yaw)]) };
  /** Come off a two-wheeler: you and it go separate ways, then you get up. */
  function thrown(v) { const h = me.heading, vel = { x: Math.sin(h) * v * 0.8, y: 1.4, z: -Math.cos(h) * v * 0.8 }, who = { name: me.look, clip: 'ride', clock: 0, x: me.x, y: me.y, z: me.z, face: h, lean: me.tilt, tint: [1, 1, 1, me.seed] }, doll = physics.tumble(who, vel, (d) => { me.down = null; if (!going) { me.put(d.x, d.z, h); me.under = world.surface(d.x, d.z, me.y); } }); if (!doll) return; physics.loosen({ model: me.mode, x: me.x, y: me.y, z: me.z, heading: h, color: me.color }, { x: vel.x * 0.5, y: 0.6, z: vel.z * 0.5, spin: { x: (Math.random() - 0.5) * 4, y: (Math.random() - 0.5) * 5, z: 2 } }); me.become('foot'); me.down = doll; }
  let going = null;
  const map = new CityMap($('#map'), (x, z) => go(x, z), manifest.edge); map.load(`${base}city.bin?v=${manifest.version}`).catch((e) => console.error('map', e)); world.loadFar().catch((e) => console.error('far', e));
  const toast = (t) => { $('#toast').textContent = t; $('#toast').hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { $('#toast').hidden = true; }, 2600); };
  function go(x, z, heading) { if (!manifest.packs[world.keyAt(x, z)]) return toast('That spot is open sea or outside the map.'); map.hide(); menu.toggle(false); canvas.focus(); if (me.down) physics.end(me.down); me.down = null; if (me.fly) me.become('foot'); metro.aboard = null; me.aboard = false; going = { x, z, heading, t: performance.now() }; Object.assign(me, { x, z, speed: 0, side: 0 }); say('Laying out the streets'); $('#veil').hidden = false; }

  // what you can do right now
  const LANE = [0.35, 0.36, 0.45]; let near = null; const reach = () => { near = me.foot && !me.aboard ? [props.nearest(me.x, me.z, 1.9), crowd.nearest(me.x, me.z, 2.2)].filter(Boolean)[0] ?? null : null; };
  const use = () => { if (me.fly || me.down || going) return; if (metro.aboard) { const st = metro.alight(); if (typeof st === 'string') return toast(st); me.aboard = false; const r = world.nearestRoad(st.x, st.z); me.put(r?.x ?? st.x, r?.z ?? st.z, r?.heading ?? 0); me.under = world.surface(me.x, me.z, me.y); cam.yaw = me.heading; return; } if (me.spec) { const r = me.exit(); if (typeof r === 'string') toast(r); return; } reach(); if (!near) { const t = me.foot && metro.offer(me); if (!t) return toast('No vehicle close enough'); t.take(); me.aboard = true; me.clip = 'idle'; return; } near.take(); me.enter(near); cam.yaw = me.heading; };
  const drone = () => { if (going || me.down) return; if (me.aboard) return toast('Get off first'); if (me.fly) { const r = world.nearestRoad(me.x, me.z); me.become('foot'); if (r) me.put(r.x, r.z, me.heading); return; } if (me.spec && Math.abs(me.speed) > 4) return toast('Slow down first'); if (me.spec) me.exit(); const { x, z, y, heading } = me; me.become('drone'); Object.assign(me, { x, z, y: y + 2.4, heading, vy: 1.2 }); cam.yaw = heading; };
  const actions = { use, drone, view: () => { cam.first = !cam.first; }, reset: () => go(me.x, me.z), map: () => { if (map.open) map.hide(); else { input.release(); menu.toggle(false); map.show(me); } }, pause: () => { if (map.open) map.hide(); else menu.toggle(); } };
  const input = new Input(canvas, (n) => { if (menu.open && !['pause', 'map'].includes(n)) return; actions[n](); }, settings);
  const menu = new Menu({ resume: () => menu.toggle(false), map: actions.map, change: (open) => { input.off = open; if (open) input.release(); else canvas.focus(); }, look: () => { me.look = settings.outfit; me.seed = settings.seed; },
    vehicle: (m) => { menu.toggle(false); if (going) return; if (me.aboard) return toast('Get off first'); if (m === 'drone') { if (!me.fly) { me.speed = 0; drone(); } return; } const r = me.fly && world.nearestRoad(me.x, me.z); me.become(m, LANE); if (r) me.put(r.x, r.z, r.heading); cam.yaw = me.heading; }, setting: (k) => { if (k === 'quality') { const u = new URL(location.href); u.searchParams.delete('q'); u.searchParams.set('at', `${Math.round(me.x)},${Math.round(me.z)}`); location.href = u; } if (k === 'fps') $('#fps').hidden = !settings.fps; if (k === 'time' || k === 'weather') mood.set(); } });
  $('#mapClose').onclick = () => map.hide(); $('#fps').hidden = !settings.fps;

  const cam = { yaw: 0, pitch: 0.12, first: false, zoom: 1, dist: 5 }, eye = new THREE.Vector3(), look = new THREE.Vector3(); let last = performance.now(), avg = 16, slow = 0, calm = 0, hold = 1, frames = 0, hud = 0;
  const stats = { frames: 0, worst: 0, long: 0 }, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const [lon, lat] = (q.get('at') ?? '').split(',').map(Number); const spawn = q.get('at') && manifest.packs[world.keyAt(lon, lat)] ? [lon, lat] : [100, 300]; // ?at=x,z in metres from the origin
  go(...spawn);

  /** Draw one of everything behind the loading screen, so no shader is ever compiled while you are moving. */
  let warmed = false; function warm() { warmed = true; const back = []; scene.traverse((o) => { if (!o.isMesh) return; const g = o.geometry; back.push([o, o.visible, o.count, g.instanceCount, o.frustumCulled]); o.visible = true; o.frustumCulled = false; if (o.isInstancedMesh && !o.count) o.count = 1; if (g.isInstancedBufferGeometry && !g.instanceCount) g.instanceCount = 1; }); for (const l of light.csm.lights) l.shadow.needsUpdate = true; post.render(0.016, me, world.origin); for (const [o, v, c, n, f] of back) { o.visible = v; o.frustumCulled = f; if (o.isInstancedMesh) o.count = c; if (o.geometry.isInstancedBufferGeometry) o.geometry.instanceCount = n; } }

  function aim(dt) { // where the camera stands and looks
    const s = me.spec, v = Math.hypot(me.speed, me.side); cam.yaw += input.dx; cam.pitch = Math.min(me.fly || cam.first ? 1.5 : 1.25, Math.max(cam.first || me.fly || me.aboard ? -1.1 : -0.35, cam.pitch + input.dy)); input.dx = input.dy = 0; if (input.zoom) { cam.zoom = Math.min(2.6, Math.max(0.55, cam.zoom * (1 + input.zoom))); input.zoom = 0; }
    if (s && input.idle > 1.1 && v > 2) { cam.yaw += wrap(me.heading + (me.speed < -1 ? Math.PI : 0) - cam.yaw) * (1 - Math.exp(-dt * Math.min(4.5, 1 + v * 0.3))); cam.pitch += (0.12 - cam.pitch) * (1 - Math.exp(-dt * 1.2)); }
    const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw), sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch); camera.near = cam.first || me.aboard ? 0.14 : 0.3;
    if ((cam.first || me.aboard) && !me.down) { if (me.aboard) eye.set(me.x, me.y + 1.52, me.z); else me.eye(eye); camera.up.set(s?.two ? Math.cos(me.heading) * me.tilt * 0.5 : 0, 1, s?.two ? Math.sin(me.heading) * me.tilt * 0.5 : 0).normalize(); }
    else { const [d0, up] = s?.cam ?? (me.fly ? [2.6, 0.25] : [3.3, 1.55]), want = (d0 + v * (s ? 0.045 : 0)) * cam.zoom, tx = me.x + (me.foot ? cy * 0.35 : 0), tz = me.z + (me.foot ? sy * 0.35 : 0), ty = me.y + up; let d = want; for (let f = 0.2; f <= 1.001; f += 0.2) { const y = ty + sp * want * f, c = world.collide(tx - sy * cp * want * f, tz + cy * cp * want * f, y - 0.2, 0.3); if (c.hit) { d = Math.max(0.9, want * (f - 0.2)); break; } }
      cam.dist += (d - cam.dist) * (d < cam.dist ? 1 : 1 - Math.exp(-dt * 4)); eye.set(tx - sy * cp * cam.dist, ty + sp * cam.dist, tz + cy * cp * cam.dist); eye.y = Math.max(eye.y, (world.terrain(eye.x, eye.z) ?? -9) + 0.35); camera.up.set(0, 1, 0); }
    camera.position.set(eye.x - world.origin.x, eye.y, eye.z - world.origin.z); look.set(camera.position.x + sy * cp, camera.position.y - sp, camera.position.z - cy * cp); camera.lookAt(look);
    const fov = settings.fov + (s ? v * 0.26 : 0); camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix();
  }

  function frame(now) {
    const raw = now - last; last = now; const dt = Math.min(raw / 1000, 0.05), paused = menu.open || map.open; if (map.open) return;
    stats.frames++; if (!going) { stats.worst = Math.max(stats.worst, raw); if (raw > 50) stats.long++; }
    if (going) {
      const ok = world.settled(going.x, going.z, 900) && props.ready && people.ready && metro.ready && props.settled(going.x, going.z, 150), late = now - going.t > 15000;
      if (ok || (late && world.ready(going.x, going.z))) { if (!warmed) warm(); const r = world.nearestRoad(going.x, going.z); me.put(r?.x ?? going.x, r?.z ?? going.z, going.heading ?? r?.heading ?? 0); me.under = world.surface(me.x, me.z, me.y); cam.yaw = me.heading; cam.pitch = 0.12; going = null; $('#veil').hidden = true; }
      else if (late) say('Still loading. Check your connection.'); if (going) { let n = 0, all = 0; for (const q of world.squares.values()) if (World.gap(q.c, going.x, going.z) < 700) { all++; n += q.level >= 0; } $('#veil').style.setProperty('--done', all ? n / all : 0); }
    } else if (!paused) { const k = input.read(dt, me.fly); me.wantsHorn = k.horn; if (k.horn) crowd.honk = 1.2; metro.tock(dt); if (metro.aboard) { me.events.length = 0; if (metro.ride(dt, k, cam, me)) { const st = metro.aboard.l.stops.at(-1).st; metro.aboard = null; me.aboard = false; const r = world.nearestRoad(st.x, st.z); me.put(r?.x ?? st.x, r?.z ?? st.z, r?.heading ?? 0); toast(`${st.name}: end of the line`); } } else me.step(dt, k, cam.yaw); for (const [n, v] of me.events) if (n === 'crash') sound.crash(v); for (const [n, v] of me.events) if (n === 'crash' && v > 6.5 && me.spec?.two) { thrown(v + 2); break; } physics.update(dt, me, crowd); crowd.blocks = [...physics.loose, ...physics.dolls]; }
    const hs = Math.sin(me.heading), hc = Math.cos(me.heading); { const v = metro.aboard?.v ?? 0; world.update(me.x, me.z, hs * (me.speed + v) + hc * me.side, -hc * (me.speed + v) + hs * me.side); }
    if (world.skies.length) mats.storeSky(renderer, ...world.skies.shift()); mats.shared.uSkyO.value.set(((world.origin.x % 2048) + 2048) % 2048, ((world.origin.z % 2048) + 2048) % 2048); mats.shared.uFloor.value = world.terrain(me.x, me.z) ?? 0;
    aim(paused ? 0 : dt); tess.update(me.x, me.z, me.y - (world.terrain(me.x, me.z) ?? 0) > 25, Math.abs(me.speed)); props.update(me.x, me.z); landmarks.update(me); if (!going) metro.update(paused ? 0 : dt, me); if (people.ready) { if (!going && !paused) crowd.update(dt, me, live); camera.updateMatrixWorld(); people.look(camera); people.begin(); crowd.draw(physics.loose); physics.draw(world.origin); if (!me.aboard) me.draw(world.origin, paused ? 0 : dt, people, cam.first); if (!going) metro.people(people, me); people.end(); }
    camera.updateMatrixWorld(); props.view(camera);
    sea.position.set(camera.position.x, -0.1, camera.position.z); mats.sea.userData.uniforms.uOff.value.set(world.origin.x % 4096, world.origin.z % 4096);
    sound.update(dt, me, crowd, metro, cam, paused || !!going); if (metro.aboard?.clack && !paused && sound.ready) for (const w of [0, 110]) setTimeout(() => sound.burst(150, 2.5, 0.28, 0.09), w);
    { // the eye opens up in a narrow lane and closes again in the sun
      const h = eye.y - (world.terrain(eye.x, eye.z) ?? 0); let o = 0; for (let i = 0; i < 6; i++) o += world.open(eye.x + Math.sin(cam.yaw) * i * 3, eye.z - Math.cos(cam.yaw) * i * 3) / 6; const want = 0.78 * mood.k.expo * (1 + (1 - mood.k.night) * Math.max(0, 0.64 - o) * 1.6 * Math.max(0, 1 - h / 14)), u = post.finish.uniforms.exposure; u.value += (want - u.value) * (going ? 1 : 1 - Math.exp(-dt * 1.3)); }
    if (!paused) mats.shared.uTime.value += dt; if (!going) mood.update(me, paused, !!metro.under); mats.shared.uCabin.value = me.aboard ? 0.10 + 0.16 * mats.shared.uNight.value + (metro.under ? 0.08 : 0) : 0; if (mood.k?.wet) mood.rain.visible = !me.aboard; light.update(); post.render(dt, me, world.origin);
    // automatic quality: first resolution, then view distance
    if (!going && raw < 200) { avg += (raw - avg) * 0.04; if (++frames % 45 === 0 && !q.has('q') && settings.quality === 'auto') {
      if (avg > 17.9) { calm = 0; if (post.ao && post.scale > 0.5) { post.rescale(Math.max(0.5, post.scale * 0.92)); hold = Math.min(16, hold * 2); } else if (ratio > 0.8) { ratio = Math.max(0.75, ratio * 0.9); hold = Math.min(16, hold * 2); resize(); } else if (tier > 0 && ++slow > 2) { tier--; slow = 0; quality.view = TIERS[tier].view; quality.tex = TIERS[tier].tex; } }
      else if (avg < 17.1 && ++calm > hold) { calm = 0; if (ratio < Math.min(devicePixelRatio, quality.dpr)) { ratio = Math.min(ratio * 1.06, devicePixelRatio, quality.dpr); resize(); } else if (post.ao && post.scale < 1) post.rescale(Math.min(1, post.scale * 1.05)); } // try a little sharper, less often after each failure
    } }
    if (now - hud > 120) { hud = now; const v = Math.hypot(me.speed, me.side); $('#speed').textContent = metro.aboard ? Math.round((metro.aboard.v ?? 0) * 3.6) : me.fly ? Math.round(me.y - (world.terrain(me.x, me.z) ?? 0)) : me.foot ? '' : Math.round(v * 3.6); $('#unit').textContent = metro.aboard ? 'km/h' : me.fly ? `m up, ${Math.round(v * 3.6)} km/h` : me.foot ? '' : 'km/h'; $('#ride').textContent = metro.aboard?.note ?? me.title;
      const p = map.nearestPlace(me.x, me.z); $('#place').textContent = p?.n ?? ''; $('#placeTa').textContent = p?.ta ?? ''; $('#road').textContent = me.under.name || ''; reach(); const train = !near && me.foot && !going && metro.offer(me); $('#prompt').hidden = !(near || train || metro.aboard?.stop) || paused; $('#prompt span').textContent = near ? `Take the ${SPECS[near.model].name}` : train ? train.text : 'Get off here'; if (settings.fps) $('#fps').textContent = `${Math.round(1000 / avg)} fps`; }
  }
  renderer.setAnimationLoop(frame);
  window.game = { mood, tess, landmarks, sound, metro, physics, people, crowd, props, light, post, scene, mats, world, bike: me, me, map, menu, go, cam, input, settings, actions, get keys() { return input.keys; }, renderer, camera, stats, quality, get busy() { return !!going; }, get ratio() { return ratio; }, get fps() { return 1000 / avg; } };
}
start().catch((e) => { console.error(e); say('The city could not load. Reload the page to try again.'); });
