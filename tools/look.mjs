// Drives the real game in Chrome. usage: node tools/look.mjs outDir "name=x,z[,heading][,fly height]" ...
import { chromium } from 'playwright-core';
const [out, ...shots] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
await Promise.all(shots.map(async (s) => {
  const [name, at] = s.split('='), [x, z, heading, up] = at.split(',').map(Number), p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const said = new Set(); p.on('console', (m) => { const t = m.text(), k = (t.match(/ERROR: .*/)?.[0] ?? t).slice(0, 160); if (['error', 'warning'].includes(m.type()) && !said.has(k) && said.size < 6) { said.add(k); console.log(name, m.type(), k, t.match(/^> .*/m)?.[0]?.slice(0, 300) ?? ''); } }); p.on('pageerror', (e) => console.log(name, 'PAGE ERROR', e.message));
  await p.goto(`http://localhost:5199/?q=2&at=${x},${z}`);
  try {
    await p.waitForFunction(() => window.game && !game.busy, null, { timeout: 40000 });
    await p.evaluate(([h, u]) => { if (!Number.isNaN(h) && h !== undefined && h !== null) game.bike.heading = h * Math.PI / 180; if (u) { game.bike.fly = true; game.bike.y = u; } }, [heading, up]);
    await p.waitForTimeout(9000);
    console.log(name, JSON.stringify(await p.evaluate(() => { const i = game.renderer.info; let n = 0; const ms = []; for (const s of game.world.squares.values()) if (s.group) { n++; ms.push(s.ms); } return { fps: +game.fps.toFixed(0), calls: i.render.calls, tris: i.render.triangles, squares: n, buildMs: Math.round(Math.max(...ms)), errors: game.world.errors, at: [Math.round(game.bike.x), Math.round(game.bike.z), +game.bike.y.toFixed(1)], road: game.bike.under.name, gpu: (() => { const g = game.renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL).slice(0, 60) : ''; })() }; })));
    await p.screenshot({ path: `${out}/${name}.png` });
  } catch (e) { console.log(name, 'FAILED', e.message.slice(0, 300)); await p.screenshot({ path: `${out}/${name}.png` }); }
  await p.close();
}));
await b.close();
