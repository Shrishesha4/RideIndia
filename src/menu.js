import { SPECS } from './vehicle.js';

const DEFAULTS = { quality: 'auto', volume: 0.8, look: 1, invert: false, traffic: 1, people: 1, fov: 62, fps: false, outfit: 'shirt', seed: 0, time: 'day', weather: 'clear' }, KEY = 'chennai-settings';
export const settings = { ...DEFAULTS }; try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* private browsing: defaults are fine */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* same */ } };
const LOOKS = { shirt: 'Shirt and trousers', office: 'Office wear', youth: 'Short sleeves', tee: 'T-shirt and jeans', saree: 'Saree', chudidar: 'Chudidar', kurti: 'Kurti' };
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

/** Pause menu. The game stays visible behind it, stopped. */
export class Menu {
  constructor(on) {
    Object.assign(this, { on, root: document.querySelector('#menu'), page: document.querySelector('#page'), open: false }); this.nav = [...this.root.querySelectorAll('nav button')];
    for (const b of this.nav) b.addEventListener('click', () => { if (b.dataset.page) this.show(b.dataset.page); else this.on[b.dataset.do](); });
    this.root.addEventListener('keydown', (e) => { if (e.key !== 'Tab') return; const f = [...this.root.querySelectorAll('button, input, select, a')].filter((n) => n.offsetParent), a = f[0], z = f.at(-1); if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } });
  }
  toggle(open = !this.open) { if (open === this.open) return; this.open = open; this.root.hidden = !open; document.body.classList.toggle('paused', open); if (open) { this.show('vehicles'); this.nav[0].focus(); } this.on.change(open); }
  show(name) { for (const b of this.nav) b.toggleAttribute('aria-current', b.dataset.page === name); this.page.replaceChildren(...this[name]()); this.page.scrollTop = 0; }

  vehicles() {
    const pick = (mode, label, note) => el('button', { className: 'pick', type: 'button', onclick: () => this.on.vehicle(mode) }, el('b', { textContent: label }), el('span', { textContent: note })), kmh = (s) => `${Math.round(s.top * 3.6 / 5) * 5} km/h`;
    return [el('h2', { textContent: 'Vehicles' }), el('p', { textContent: 'Pick one to start in it here. You can also walk up to any parked or slow vehicle and press F.' }), el('div', { className: 'grid' }, pick('foot', 'On foot', 'Walk, run, jump'), pick('drone', 'Drone', 'Up to 900 m high'), ...['pulsar', 'scooter', 'bicycle', 'auto', 'ambassador', 'car0', 'car1', 'car8', 'minitruck', 'lorry', 'bus'].map((m) => pick(m, SPECS[m].name[0].toUpperCase() + SPECS[m].name.slice(1), kmh(SPECS[m]))))];
  }
  character() {
    const list = Object.entries(LOOKS).map(([k, label]) => el('button', { className: 'pick', type: 'button', ariaPressed: String(settings.outfit === k), onclick: () => { settings.outfit = k; save(); this.on.look(); this.show('character'); } }, el('b', { textContent: label })));
    return [el('h2', { textContent: 'Character' }), el('div', { className: 'grid' }, ...list), el('button', { type: 'button', textContent: 'New colours', onclick: () => { settings.seed = 0.01 + Math.random() * 0.98; save(); this.on.look(); } })];
  }
  settings() {
    const row = (label, input, out) => el('label', { className: 'row' }, el('span', { textContent: label }), input, ...(out ? [out] : []));
    const range = (label, key, min, max, step, show) => { const out = el('output', { textContent: show(settings[key]) }), i = el('input', { type: 'range', min, max, step, value: settings[key], oninput: () => { settings[key] = +i.value; out.textContent = show(settings[key]); save(); this.on.setting(key); } }); return row(label, i, out); };
    const check = (label, key) => { const i = el('input', { type: 'checkbox', checked: settings[key], onchange: () => { settings[key] = i.checked; save(); this.on.setting(key); } }); return row(label, i); }, pc = (v) => `${Math.round(v * 100)}%`;
    const q = el('select', { onchange: () => { settings.quality = q.value; save(); this.on.setting('quality'); } }, ...[['auto', 'Automatic'], ['0', 'Low'], ['1', 'Medium'], ['2', 'High'], ['3', 'Ultra']].map(([value, textContent]) => el('option', { value, textContent, selected: settings.quality === value })));
    const choose = (key, list) => { const s = el('select', { onchange: () => { settings[key] = s.value; save(); this.on.setting(key); } }, ...list.map(([value, textContent]) => el('option', { value, textContent, selected: settings[key] === value }))); return s; };
    return [el('h2', { textContent: 'Settings' }), row('Time of day', choose('time', [['day', 'Afternoon'], ['dusk', 'Sunset'], ['night', 'Night']])), row('Weather', choose('weather', [['clear', 'Clear'], ['rain', 'Monsoon rain']])), row('Graphics quality', q), el('p', { className: 'note', textContent: 'Changing quality reloads the game at the same spot.' }), range('Field of view', 'fov', 50, 85, 1, (v) => `${v}°`), range('Traffic', 'traffic', 0, 1.5, 0.1, pc), range('People', 'people', 0, 1.5, 0.1, pc), range('Volume', 'volume', 0, 1, 0.05, pc), range('Look speed', 'look', 0.3, 2.5, 0.1, (v) => v.toFixed(1)), check('Invert up and down', 'invert'), check('Show frame rate', 'fps')];
  }
  controls() {
    const rows = [['Move, accelerate, steer', 'W A S D', 'Left stick, triggers'], ['Look around', 'Mouse', 'Right stick'], ['Get in, get out', 'F', 'Y'], ['Handbrake, jump', 'Space', 'B, A'], ['Run, fly faster', 'Shift', 'LB'], ['Horn', 'H', 'R3'], ['Change view', 'V', 'RB'], ['Launch or land the drone', 'G', 'D-pad up'], ['Drone up, down', 'E or Space, Q', 'RT, LT'], ['Map', 'M', 'View'], ['Back to the nearest road', 'R', 'D-pad down'], ['Pause', 'Esc or P', 'Menu']];
    return [el('h2', { textContent: 'Controls' }), el('table', {}, el('thead', {}, el('tr', {}, ...['Action', 'Keyboard and mouse', 'Gamepad'].map((t) => el('th', { textContent: t, scope: 'col' })))), el('tbody', {}, ...rows.map(([a, b, c]) => el('tr', {}, el('th', { textContent: a, scope: 'row' }), el('td', { textContent: b }), el('td', { textContent: c })))))];
  }
  credits() {
    const link = (href, textContent) => el('a', { href, textContent, target: '_blank', rel: 'noopener' }), li = (...k) => el('li', {}, ...k);
    return [el('h2', { textContent: 'Credits' }), el('ul', {}, li('Streets and places: ', link('https://www.openstreetmap.org/copyright', '© OpenStreetMap contributors')), li('Buildings: ', link('https://overturemaps.org', 'Overture Maps'), ', Google Open Buildings, Microsoft'), li('Elevation: Copernicus DEM © DLR, Airbus, ESA'), li('Ground colour: contains modified Copernicus Sentinel-2 data 2024'), li('Trees: Meta and World Resources Institute canopy height'), li('Surfaces and skies: ', link('https://polyhaven.com', 'Poly Haven'), ' (CC0)'), li('People: ', link('https://github.com/microsoft/Microsoft-Rocketbox', 'Microsoft Rocketbox'), ' (MIT)'), li('Vehicles and props: Sketchfab artists under CC BY, named one by one in docs/CREDITS.md'))];
  }
}
