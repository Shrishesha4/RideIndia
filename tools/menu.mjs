// Checks the pause menu's time and weather settings with real input, and that they survive a reload. usage: node tools/menu.mjs [url]
import assert from 'node:assert/strict'; import { chromium } from 'playwright-core'; const url = process.argv[2] ?? 'http://localhost:5199/';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1280, height: 720 } }), bad = []; p.on('pageerror', (e) => bad.push(e.message)); p.on('console', (m) => m.type() === 'error' && bad.push(m.text().slice(0, 300)));
const ready = () => p.waitForFunction(() => window.game && !game.busy, null, { timeout: 60000 }), sel = (v) => p.locator('select').filter({ has: p.locator(`option[value="${v}"]`) }).first();
const now = () => p.evaluate(() => ({ t: game.settings.time, w: game.settings.weather, night: game.mood.k.night, wet: game.mood.k.wet, rain: game.mood.rain.visible, lit: game.scene?.fog?.color.r }));
try {
  await p.goto(`${url}?at=-1063,1840`); await ready(); await p.waitForTimeout(1500); await p.keyboard.press('Escape'); await p.waitForTimeout(600); if (!(await sel('dusk').isVisible())) for (const t of ['Settings', 'Options']) { const q = p.getByText(t, { exact: true }).first(); if (await q.isVisible().catch(() => false)) await q.click(); }
  await sel('dusk').selectOption('night'); await sel('rain').selectOption('rain'); await p.waitForTimeout(500); if (process.argv[3]) await p.screenshot({ path: process.argv[3] }); let s = await now(); assert.equal(s.night, 1); assert.equal(s.wet, true); assert.equal(s.rain, true);
  await p.reload(); await ready(); s = await now(); assert.equal(s.t, 'night'); assert.equal(s.w, 'rain'); assert.equal(s.night, 1); assert.deepEqual(bad, []); console.log('menu ok', JSON.stringify(s));
} finally { await b.close(); }
