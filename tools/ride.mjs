// Smoothness test: rides and flies through the real game and reports frame times. usage: node tools/ride.mjs [seconds]
import { chromium } from 'playwright-core';
const secs = +(process.argv[2] ?? 12), legs = { georgetown: [623, -4896], tnagar: [-4975, 1076], ecr: [-8883, 47879], pondicherry: [-48857, 123293] };
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
for (const [name, [x, z]] of Object.entries(legs).filter(([n]) => !process.env.LEG || n === process.env.LEG)) for (const fly of [false, true]) { // one at a time: pages running together would spoil the timings
  const p = await b.newPage({ viewport: { width: +(process.env.W ?? 1440), height: +(process.env.H ?? 900) } }); p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  await p.goto(`http://localhost:5199/?q=2&at=${x},${z}`); await p.waitForFunction(() => window.game && !game.busy, null, { timeout: 40000 });
  const r = await p.evaluate(async ([fly, secs, mood]) => {
    const g = game, b = g.bike; if (mood) { [g.settings.time, g.settings.weather] = mood.split(','); g.mood.set(); await new Promise((r) => setTimeout(r, 1500)); } if (fly) { b.become('drone'); b.y += 60; g.keys.run = true; } g.keys.up = true; const t = [], from = [b.x, b.z]; let last = performance.now(), stop = last + secs * 1000, stuck = 0, jump = 0, px = b.x, pz = b.z, py = b.y;
    await new Promise((done) => { const f = (n) => { t.push(n - last); last = n; if (!fly && !b.down && b.foot) b.become('pulsar'); if (!fly) { // follow the road: aim along it, turn round when blocked
      if (b.under.dir !== undefined && b.under.road != null) { const a = Math.cos(b.under.dir - b.heading) >= 0 ? b.under.dir : b.under.dir + Math.PI, e = Math.atan2(Math.sin(a - b.heading), Math.cos(a - b.heading)); g.keys.right = e > .06; g.keys.left = e < -.06; } if (Math.abs(b.speed) < .3) stuck++; if (stuck > 40) { b.heading += 2.2; stuck = 0; } }
      jump = Math.max(jump, Math.abs(b.y - py)); py = b.y; n < stop ? requestAnimationFrame(f) : done(); }; requestAnimationFrame(f); });
    g.keys.up = false; t.shift(); const s = [...t].sort((a, b) => a - b), sum = t.reduce((a, b) => a + b, 0);
    return { fps: +(1000 * t.length / sum).toFixed(1), p99ms: +s[Math.floor(s.length * .99)].toFixed(1), worstMs: +s.at(-1).toFixed(1), over25ms: s.filter((v) => v > 25).length, frames: t.length, metres: Math.round(Math.hypot(b.x - from[0], b.z - from[1])), maxStepUp: +jump.toFixed(2), tris: g.renderer.info.render.triangles, calls: g.renderer.info.render.calls, geoms: g.renderer.info.memory.geometries, heapMB: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1e6), errors: g.world.errors };
  }, [fly, secs, process.env.MOOD]);
  console.log(name, fly ? 'fly ' : 'ride', JSON.stringify(r)); await p.close();
}
await b.close();
