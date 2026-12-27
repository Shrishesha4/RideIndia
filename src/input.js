// Keyboard, mouse, gamepad and touch, all turned into the same set of wishes.
const HOLD = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'space', KeyE: 'rise', KeyQ: 'sink', ShiftLeft: 'run', ShiftRight: 'run', KeyH: 'horn' };
const TAP = { KeyF: 'use', KeyG: 'drone', KeyV: 'view', KeyR: 'reset', KeyM: 'map', KeyP: 'pause', Escape: 'pause' }, PAD = { 3: 'use', 12: 'drone', 5: 'view', 8: 'map', 9: 'pause', 13: 'reset' };

export class Input {
  constructor(canvas, onTap, settings) {
    Object.assign(this, { canvas, onTap, settings, keys: {}, dx: 0, dy: 0, stick: null, was: {}, idle: 0, locked: false }); const free = (e) => e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.metaKey || e.ctrlKey;
    addEventListener('keydown', (e) => { if (e.code === 'Escape' || !free(e)) { if (HOLD[e.code] && !this.off) { this.keys[HOLD[e.code]] = true; e.preventDefault(); } if (TAP[e.code] && !e.repeat) onTap(TAP[e.code]); } }); addEventListener('keyup', (e) => { if (HOLD[e.code]) this.keys[HOLD[e.code]] = false; }); addEventListener('blur', () => { this.keys = {}; });
    canvas.addEventListener('click', () => { if (matchMedia('(pointer: fine)').matches && !this.off) canvas.requestPointerLock?.()?.catch?.(() => {}); }); document.addEventListener('pointerlockchange', () => { const on = document.pointerLockElement === canvas; if (this.locked && !on && !this.off) onTap('pause'); this.locked = on; });
    let drag = null; canvas.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' || !this.locked) { drag = e; canvas.setPointerCapture(e.pointerId); } }); canvas.addEventListener('pointermove', (e) => { if (this.locked) this.turn(e.movementX, e.movementY); else if (drag?.pointerId === e.pointerId) { this.turn((e.clientX - drag.clientX) * 1.6, (e.clientY - drag.clientY) * 1.6); drag = e; } }); for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { drag = null; });
    canvas.addEventListener('wheel', (e) => { this.zoom = (this.zoom ?? 0) + e.deltaY * 0.001; e.preventDefault(); }, { passive: false });
    const pad = document.querySelector('#stick'), nub = pad.firstElementChild; const at = (e) => { const b = pad.getBoundingClientRect(), x = (e.clientX - b.x) / b.width * 2 - 1, y = (e.clientY - b.y) / b.height * 2 - 1, L = Math.max(1, Math.hypot(x, y)); this.stick = [x / L, y / L]; nub.style.transform = `translate(${x / L * 40}px, ${y / L * 40}px)`; }; pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); at(e); }); pad.addEventListener('pointermove', (e) => { if (this.stick) at(e); }); for (const n of ['pointerup', 'pointercancel']) pad.addEventListener(n, () => { this.stick = null; nub.style.transform = ''; });
    for (const b of document.querySelectorAll('#touch [data-hold]')) { b.addEventListener('pointerdown', () => { this.keys[b.dataset.hold] = true; }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, () => { this.keys[b.dataset.hold] = false; }); } for (const b of document.querySelectorAll('[data-tap]')) b.addEventListener('click', () => onTap(b.dataset.tap));
  }
  turn(x, y) { const s = this.settings.look * 0.0022; this.dx += x * s; this.dy += y * s * (this.settings.invert ? -1 : 1); this.idle = 0; }
  release() { document.exitPointerLock?.(); this.keys = {}; }
  /** The wishes for this frame. */
  read(dt, fly) {
    const q = this.keys, z = (v) => (Math.abs(v) < 0.14 ? 0 : v), k = { gas: +!!q.up, brake: +!!q.down, turn: +!!q.right - +!!q.left, hand: !!q.space, jump: !!q.space, run: !!q.run, rise: +!!(q.rise || q.space), sink: +!!q.sink, horn: !!q.horn }; this.idle += dt;
    if (this.stick) { k.turn = this.stick[0]; k.gas = Math.max(0, -this.stick[1]); k.brake = Math.max(0, this.stick[1]); }
    const g = navigator.getGamepads?.().find((p) => p?.mapping === 'standard'); if (g) { const b = (i) => g.buttons[i]?.value ?? 0, a = g.axes.map(z); k.turn = a[0] || k.turn; if (fly) { k.gas = Math.max(k.gas, -a[1]); k.brake = Math.max(k.brake, a[1]); k.rise = Math.max(k.rise, b(7)); k.sink = Math.max(k.sink, b(6)); } else { k.gas = Math.max(k.gas, b(7), -a[1] * (b(7) + b(6) ? 0 : 1)); k.brake = Math.max(k.brake, b(6), a[1]); } k.hand ||= b(1) > 0.5; k.jump ||= b(0) > 0.5; k.run ||= b(10) > 0.5 || b(4) > 0.5; k.horn ||= b(11) > 0.5; if (a[2] || a[3]) this.turn(a[2] * dt * 900, a[3] * dt * 700); for (const [i, n] of Object.entries(PAD)) { const on = b(i) > 0.5; if (on && !this.was[i]) this.onTap(n); this.was[i] = on; } }
    k.gas = Math.min(1, k.gas); return k;
  }
}
