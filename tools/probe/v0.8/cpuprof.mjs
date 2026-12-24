// CPU po subsystémech při běhu (render vypnutý). Argument: JSON {q,minL,range}
import { serve, open } from '../../../test/h.mjs';
const cfg = JSON.parse(process.argv[2] || "{}");
const srv = await serve('dist');
const { browser, page } = await open();
await page.evaluate(() => { window.__vox.app.renderer.render = function () {}; });
await page.evaluate((c) => { const v = window.__vox; v.app.startWorld('krajina', 1234); }, cfg);
for (let i = 0; i < 300; i++) { await page.waitForTimeout(100); if (await page.evaluate(() => window.__vox.app.world.spawned && window.__vox.app.world.stats().pending === 0)) break; }
const r = await page.evaluate(async () => {
  const v = window.__vox, w = v.app.world; v.app.hold = true;
  const acc = {}; const wrap = (obj, name, label) => { const f = obj[name].bind(obj); obj[name] = function (...a) { const t = performance.now(); const r = f(...a); acc[label] = (acc[label] || 0) + performance.now() - t; return r; }; };
  wrap(w.player, 'update', 'player'); wrap(w.stream, 'update', 'stream'); wrap(w.animals, 'update', 'animals'); wrap(w.blasts, 'update', 'blasts');
  wrap(w.smoke, 'update', 'smoke'); wrap(w.sky, 'update', 'sky'); wrap(w.parts, 'update', 'parts'); wrap(w.debris, 'update', 'debris');
  if (w.guardCamera) wrap(w, 'guardCamera', 'guard'); if (w.target) wrap(w, 'target', 'target');
  const s0 = { ...w.stream.prof };
  w.player.yaw = 0.3; const t = []; const N = 300;
  // klávesa vpřed přes IN (skutečná cesta vstupu)
  v.IN.down = v.IN.down || {};
  for (let i = 0; i < N; i++) {
    const a = performance.now();
    w.player.update(1 / 60, { keys: { fwd: true, run: true } });
    v.app.step(1 / 60);
    t.push(performance.now() - a);
    if (i % 10 === 0) await new Promise(r => setTimeout(r, 30));
  }
  const sp = {}; for (const k in w.stream.prof) sp[k] = +((w.stream.prof[k] - s0[k]) / N).toFixed(3);
  for (const k in acc) acc[k] = +(acc[k] / N).toFixed(3);
  t.sort((a, b) => a - b);
  return { frame: { med: +t[N >> 1].toFixed(2), p90: +t[Math.floor(N * 0.9)].toFixed(2), p99: +t[Math.floor(N * 0.99)].toFixed(2), max: +t[N - 1].toFixed(2) }, perFrame: acc, streamParts: sp, animals: w.animals.list.length };
});
console.log(JSON.stringify(r));
await browser.close(); srv.close();
