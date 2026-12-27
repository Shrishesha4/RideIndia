import * as THREE from 'three';
import { SPECS, assemble, droneModel } from './vehicle.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (dt, k) => 1 - Math.exp(-dt * k);

/** You: on foot, driving anything on the street, or flying the drone. World metres; heading clockwise from north. */
export class Player {
  constructor(world, scene) {
    Object.assign(this, { world, scene, mode: 'pulsar', color: [0.02, 0.02, 0.025], look: 'shirt', seed: 0, x: 0, z: 0, y: 2, vy: 0, heading: 0, speed: 0, side: 0, yaw: 0, tilt: 0, steer: 0, pitch: 0, roll: 0, slope: 0, km: 0, clock: 0, clip: 'idle', under: {}, acc: 0, events: [] });
    this.drone = droneModel(); this.drone.root.visible = false; scene.add(this.drone.root);
  }
  get spec() { return SPECS[this.mode]; } get fly() { return this.mode === 'drone'; } get foot() { return this.mode === 'foot'; }
  get title() { return this.foot ? 'On foot' : this.fly ? 'Drone' : this.spec.name[0].toUpperCase() + this.spec.name.slice(1); }

  /** Called once the models are in, and whenever the vehicle changes. */
  dress(props) { this.props = props ?? this.props; if (this.car) { this.scene.remove(this.car.root); this.car.dispose(); this.car = null; } if (this.spec && this.props?.ready) { this.car = assemble(this.props, this.mode, this.color); this.scene.add(this.car.root); } }
  become(mode, color) { this.mode = mode; if (color) this.color = color; Object.assign(this, { speed: 0, side: 0, yaw: 0, tilt: 0, pitch: 0, roll: 0, vy: 0, steer: 0, clip: 'idle' }); this.drone.root.visible = mode === 'drone'; this.dress(); }
  put(x, z, heading) { Object.assign(this, { x, z, heading, speed: 0, side: 0, yaw: 0, vy: 0, tilt: 0, steer: 0, down: null }); this.y = (this.world.terrain(x, z) ?? 2) + 0.05; }

  /** Get out: stand beside the vehicle, which stays where it is. */
  exit() {
    if (!this.spec) return false; if (Math.abs(this.speed) > 4) return 'Slow down first'; const s = this.spec, rx = Math.cos(this.heading), rz = Math.sin(this.heading); let spot = null;
    for (const k of [1, -1]) { const d = (s.wide / 2 + 0.55) * k, x = this.x + rx * d, z = this.z + rz * d, c = this.world.collide(x, z, this.y + 0.3, 0.3); if (!c.hit) { spot = c; break; } spot ??= c; }
    this.props.leave({ model: this.mode, x: this.x, y: this.y, z: this.z, heading: this.heading, color: this.color }); this.become('foot'); this.x = spot.x; this.z = spot.z; return true;
  }
  /** Get into a vehicle found by props.nearest or taken from the traffic. */
  enter(v) { this.become(v.model, v.color); Object.assign(this, { x: v.x, y: v.y, z: v.z, heading: v.heading }); }

  step(dt, k, cam) {
    this.events.length = 0; this.dt = dt; if (this.down) { Object.assign(this, { x: this.down.x, y: this.down.y - 0.4, z: this.down.z, speed: 0, side: 0 }); return; } this.steer += (k.turn - this.steer) * ease(dt, this.spec?.two ? 7 : 5);
    if (this.fly) this.hover(dt, k, cam); else if (this.foot) this.walk(dt, k, cam); else if (this.spec.two) this.lean(dt, k); else this.drive(dt, k);
    if (!this.fly) { const g = this.under.y ?? this.y; if (this.y > g + 0.25 || this.vy > 0) { this.vy -= 9.81 * dt; this.y += this.vy * dt; if (this.y < g) { if (this.vy < -4) this.events.push(['land', -this.vy]); this.y = g; this.vy = 0; } } else { this.y += (g - this.y) * ease(dt, 16); this.vy = 0; } }
    this.km += Math.hypot(this.speed, this.side) * dt / 1000;
  }

  /** Move by (dx, dz) in small steps so nothing fast can skip through a wall. Returns the part of the movement that was possible. */
  move(dx, dz, circles, r) {
    const D = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(D / 0.35)); let hit = 0, jolt = 0;
    for (let i = 0; i < n; i++) {
      let x = this.x + dx / n, z = this.z + dz / n; const ox = x, oz = z; for (const c of circles) { const cx = x + Math.sin(this.heading) * c, cz = z - Math.cos(this.heading) * c, q = this.world.collide(cx, cz, this.y + 0.3, r), m = this.meet?.(q.x, q.z, r, this.dt); if (m && (m.x || m.z || m.jolt)) { q.x += m.x; q.z += m.z; q.hit = q.hit || m.x || m.z; if (m.jolt) { jolt = Math.max(jolt, m.jolt); } } if (q.hit) { const px = q.x - cx, pz = q.z - cz; x += px; z += pz; if (c) this.heading += clamp((px * Math.cos(this.heading) + pz * Math.sin(this.heading)) / c * 0.5, -0.05, 0.05); } }
      hit = Math.max(hit, Math.hypot(x - ox, z - oz) / (D / n + 1e-6)); const s = this.world.surface(x, z, this.y); if (!s.known) { this.speed = this.side = 0; return 1; } // the next square is still arriving
      if ((this.under.deck && s.y < this.y - 1.2) || (s.wet && !this.under.wet)) { this.speed *= 0.7; this.side = 0; if (this.under.deck) { const d = this.under.dir, f = Math.cos(d - this.heading) >= 0 ? d : d + Math.PI; this.heading += wrap(f - this.heading) * 0.3; } return 1; } // guard rails and water edges
      this.x = x; this.z = z; this.under = s;
    }
    if (jolt) { const v = Math.hypot(this.speed, this.side); this.events.push(['crash', jolt]); this.speed *= Math.max(0, 1 - jolt / Math.max(v, 0.1)); }
    return Math.min(1, hit);
  }
  crash(hit, v) { if (hit > 0.35 && v * hit > 2.5) this.events.push(['crash', v * hit]); }

  walk(dt, k, cam) {
    const f = k.gas - k.brake, t = k.turn, L = Math.min(1, Math.hypot(f, t)), want = L * (k.run ? 5.6 : 1.55); if (L > 0.05) { const a = cam + Math.atan2(t, f); this.heading += wrap(a - this.heading) * ease(dt, 11); }
    this.speed += (want - this.speed) * ease(dt, want > this.speed ? 7 : 11); if (k.jump && this.vy === 0 && this.y <= (this.under.y ?? this.y) + 0.06) { this.vy = 4.1; this.y += 0.01; }
    const v = this.speed * dt; if (v > 1e-5) this.move(Math.sin(this.heading) * v, -Math.cos(this.heading) * v, [0], 0.28); else this.under = this.world.surface(this.x, this.z, this.y);
    const clip = this.speed > 3 ? 'run' : this.speed > 0.25 ? 'walk' : 'idle'; if (clip !== this.clip) { this.clip = clip; this.clock = 0; } this.clock += dt * (clip === 'run' ? this.speed / 4.6 : clip === 'walk' ? this.speed / 1.25 : 1); this.tilt = 0;
  }

  power(dt, k, off) { // engine, brakes, air and rolling drag, as one acceleration
    const s = this.spec, top = off ? s.top * 0.35 : this.under.unpaved ? s.top * 0.6 : s.top, v = this.speed; let a = k.gas * s.acc * Math.max(0, 1 - (Math.max(v, 0) / s.top) ** 1.6); if (k.brake) a -= v > 0.4 ? k.brake * s.brake : k.brake * Math.min(3, s.acc) * (v > -4 ? 1 : 0);
    a -= v * 0.03 + v * Math.abs(v) * 0.0016 + (k.gas || k.brake ? 0 : clamp(v * 3, -0.7, 0.7)); if (v > top) a -= (v - top) * 1.4 + 2; if (k.hand) a -= clamp(v * 6, -1, 1) * (s.two ? s.brake : 5.5); this.acc = a; return a;
  }

  lean(dt, k) { // two wheels: the rider leans into the turn
    const off = this.under.road == null || this.under.road >= 9, a = this.power(dt, k, off), was = this.speed; this.speed += a * dt; if (was * this.speed < 0 && !k.gas && !k.brake) this.speed = 0;
    const v = Math.abs(this.speed), rate = this.steer * Math.min(1.7, v * 0.5, 8.5 / Math.max(v, 1)) * Math.sign(this.speed); this.heading += rate * dt; this.yaw = rate;
    const hit = this.move(Math.sin(this.heading) * this.speed * dt, -Math.cos(this.heading) * this.speed * dt, [0.45, -0.45], 0.36); if (hit > 0.02) { this.crash(hit, v); this.speed *= 1 - 0.55 * hit; }
    this.tilt += (Math.atan(rate * v / 9.8) - this.tilt) * ease(dt, 7); this.pitch += (clamp(-a * 0.007, -0.05, 0.07) - this.pitch) * ease(dt, 6);
  }

  drive(dt, k) { // three or more wheels: tyres that grip, slide and let go
    const s = this.spec, off = this.under.road == null || this.under.road >= 9, L = s.len * 0.6, half = L / 2, mu = s.grip * (off ? 0.7 : 1), g = 9.81, I = (s.len ** 2 + s.wide ** 2) / 11, lock = 0.62 / (1 + (Math.abs(this.speed) / 11) ** 1.35), delta = this.steer * lock, a = this.power(dt, k, off), n = Math.max(1, Math.ceil(dt / 0.006)), h = dt / n; this.delta = delta; let u = this.speed, w = this.side, r = this.yaw; const was = u; let dx = 0, dz = 0, H = this.heading;
    for (let i = 0; i < n; i++) {
      if (Math.abs(u) < 3) { r += (u * Math.tan(delta) / L - r) * Math.min(1, h * 18); w -= w * Math.min(1, h * 12); u += a * h; }
      else { const lim = mu * g / 2, C = lim * 7.5, lr = k.hand ? lim * 0.42 : lim, sg = Math.sign(u), Ff = -clamp(C * (Math.atan2(w + half * r, Math.abs(u)) - delta * sg), -lim, lim), Fr = -clamp(C * 1.12 * Math.atan2(w - half * r, Math.abs(u)), -lr, lr); u += (a + w * r - Ff * Math.sin(delta)) * h; w += (Ff + Fr - u * r) * h; r += (half * Ff - half * Fr) / I * h; }
      H += r * h; dx += (Math.sin(H) * u + Math.cos(H) * w) * h; dz += (-Math.cos(H) * u + Math.sin(H) * w) * h; }
    if (was * u < 0 && !k.gas && !k.brake) u = 0; Object.assign(this, { speed: u, side: w, yaw: r, heading: H }); this.skid = Math.abs(w) > 1.6 || (k.hand && Math.abs(u) > 3);
    const v = Math.hypot(u, w), R = s.wide / 2 + 0.02, e = s.len / 2 - R, hit = this.move(dx, dz, s.len > 7 ? [e, e / 2, 0, -e / 2, -e] : [e, 0, -e], R); if (hit > 0.02) { this.crash(hit, v); this.speed *= 1 - 0.6 * hit; this.side *= 1 - hit; this.yaw *= 1 - 0.7 * hit; }
    this.rollV = (this.rollV ?? 0) + ((clamp(-u * r * 0.0085, -0.09, 0.09) - this.roll) * 90 - (this.rollV ?? 0) * 9) * Math.min(dt, 0.03); this.roll += this.rollV * dt; this.pitchV = (this.pitchV ?? 0) + ((clamp(-a * 0.0055, -0.035, 0.05) - this.pitch) * 90 - (this.pitchV ?? 0) * 9) * Math.min(dt, 0.03); this.pitch += this.pitchV * dt; // body on springs
    const t = (d) => { const x = this.x + Math.sin(this.heading) * d, z = this.z - Math.cos(this.heading) * d; return (this.under.deck ? this.world.surface(x, z, this.y).y : this.world.terrain(x, z)) ?? this.y; }; this.slope += (Math.atan((t(half) - t(-half)) / L) - this.slope) * ease(dt, 9); this.tilt = 0;
  }

  hover(dt, k, cam) { // a stabilised quadcopter: it tilts to move, holds its height, drifts a little in the wind and settles when the sticks are free
    this.heading += wrap(cam - this.heading) * ease(dt, 5); const max = k.run ? 0.62 : 0.4, t = (this.t = (this.t ?? 0) + dt); this.pitch += (-(k.gas - k.brake) * max - this.pitch) * ease(dt, 4.5); this.roll += (k.turn * max - this.roll) * ease(dt, 4.5);
    const gx = Math.sin(t * 0.7) * 0.25 + Math.sin(t * 1.9 + 2) * 0.14, gz = Math.cos(t * 0.6) * 0.22 + Math.sin(t * 2.3) * 0.12, v = Math.hypot(this.speed, this.side), drag = 0.17 + v * 0.0075; const n = Math.max(1, Math.ceil(v * dt / 0.4)); this.speed += (-9.81 * Math.tan(this.pitch) - this.speed * drag + gx) * dt; this.side += (9.81 * Math.tan(this.roll) - this.side * drag + gz) * dt;
    const lift = (k.rise - k.sink) * (k.run ? 11 : 6) * (1 + Math.max(0, this.y - 40) / 120); this.vy += (lift - this.vy) * ease(dt, 3); const floor = (this.world.terrain(this.x, this.z) ?? 0) + 0.35, h = this.heading;
    for (let i = 0; i < n; i++) { const x = this.x + (Math.sin(h) * this.speed + Math.cos(h) * this.side) * dt / n, z = this.z + (-Math.cos(h) * this.speed + Math.sin(h) * this.side) * dt / n, c = this.world.collide(x, z, this.y - 0.2, 0.4); if (c.hit) { if (v > 3) this.events.push(['crash', v * 0.4]); this.speed *= -0.25; this.side *= -0.25; this.x = c.x; this.z = c.z; break; } this.x = x; this.z = z; }
    this.y = clamp(this.y + (this.vy + Math.sin(t * 1.3) * 0.04) * dt, floor, 900); this.under = {}; this.tilt = 0;
  }

  /** Eye position for the first-person view, world metres. */
  eye(out) { const e = this.fly ? [0, -0.05, -0.2] : this.foot ? [0, 1.58, -0.12] : this.spec.eye, s = Math.sin(this.heading), c = Math.cos(this.heading); return out.set(this.x + c * e[0] - s * e[2], this.y + e[1], this.z + s * e[0] + c * e[2]); }

  draw(origin, dt, people, hideSelf) {
    const X = this.x - origin.x, Z = this.z - origin.z;
    if (this.car) { const { root, body, wheels } = this.car, two = this.spec.two; root.position.set(X, this.y, Z); root.rotation.set(this.slope * (two ? 0 : 1), -this.heading, 0, 'YXZ'); body.rotation.set(-this.pitch, 0, two ? -this.tilt : -this.roll, 'YXZ'); for (const w of wheels) { w.spin.rotation.x -= this.speed * dt / w.r; w.rotation.y = w.front ? -(two ? this.steer * 0.22 / (1 + Math.abs(this.speed) * 0.25) : this.delta ?? 0) : 0; } root.visible = !this.down || !two; }
    if (this.fly) { const d = this.drone; d.root.position.set(X, this.y, Z); d.root.rotation.set(this.pitch, -this.heading, -this.roll, 'YXZ'); d.gimbal.rotation.x = -this.pitch; for (const r of d.rotors) r.rotation.y += 1.9; d.root.visible = !hideSelf; return; }
    if (this.down || !people.outfits[this.look] || (hideSelf && !this.spec?.two)) return; const tint = [1, 1, 1, this.seed]; if (this.foot) return people.draw(this.look, this.vy > 0.5 ? 'run' : this.clip, this.vy > 0.5 ? 0.18 : this.clock, this.x, this.y, this.z, this.heading, 0, tint, 0);
    const s = this.spec, f = s.fwd ?? 0; people.draw(this.look, s.seat, 0, this.x + Math.sin(this.heading) * f, this.y + (s.up ?? 0), this.z - Math.cos(this.heading) * f, this.heading, s.two ? this.tilt : this.roll, tint, 0);
  }
}
