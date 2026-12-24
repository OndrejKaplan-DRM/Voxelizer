// Profil 0.7.0: čas načtení, CPU na snímek (render vypnutý), volání kreslení a trojúhelníky.
import { serve, open } from '../../../test/h.mjs';
const srv = await serve('dist');
const t0 = Date.now();
const { browser, page, errs } = await open();
const tReady = (Date.now() - t0) / 1000;
// render vypnout (měříme CPU), smyčka rAF běží
await page.evaluate(() => { const v = window.__vox; v._r = v.app.renderer.render.bind(v.app.renderer); v.app.renderer.render = function () {}; });
const tW = Date.now();
await page.evaluate(() => window.__vox.app.startWorld('krajina', 1234));
let spawned = false;
for (let i = 0; i < 600 && !spawned; i++) { await page.waitForTimeout(100); spawned = await page.evaluate(() => window.__vox.app.world.spawned); }
const tSpawn = (Date.now() - tW) / 1000;
const s1 = await page.evaluate(() => window.__vox.app.world.stats());
// dostreamovat 10 s
await page.waitForTimeout(10000);
const s2 = await page.evaluate(() => ({ st: window.__vox.app.world.stats(), prof: window.__vox.app.world.stream.prof }));
// CPU na snímek: 300 kroků update + render stub, hráč stojí
const stand = await page.evaluate(() => {
  const v = window.__vox, w = v.app.world; v.app.hold = true;
  const t = []; for (let i = 0; i < 200; i++) { const a = performance.now(); w.update(1 / 60); t.push(performance.now() - a); }
  t.sort((a, b) => a - b); return { med: t[100].toFixed(2), p90: t[180].toFixed(2), max: t[199].toFixed(2) };
});
// běh vpřed: nastavit klávesu
const run = await page.evaluate(async () => {
  const v = window.__vox, w = v.app.world;
  v.IN.keys = v.IN.keys || {};
  const prof0 = { ...w.stream.prof };
  const t = []; const x0 = w.player.p.x, z0 = w.player.p.z;
  w.player.yaw = 0.3;
  for (let i = 0; i < 240; i++) {
    const a = performance.now();
    // přímé řízení hráče vpřed během
    w.player.update(1 / 60, { keys: { fwd: true, run: true } });
    w.update(1 / 60);
    t.push(performance.now() - a);
    if (i % 20 === 0) await new Promise(r => setTimeout(r, 16));
  }
  const prof = {}; for (const k in w.stream.prof) prof[k] = +(w.stream.prof[k] - prof0[k]).toFixed(1);
  t.sort((a, b) => a - b); return { med: t[120].toFixed(2), p90: t[216].toFixed(2), max: t[239].toFixed(2), moved: Math.hypot(w.player.p.x - x0, w.player.p.z - z0).toFixed(1), prof };
});
// jeden skutečný snímek: volání a trojúhelníky
const gpu = await page.evaluate(() => {
  const v = window.__vox, w = v.app.world, r = v.app.renderer; r.render = v._r;
  r.info.autoReset = false; r.info.reset();
  const a = performance.now(); w.render(r); const ms = performance.now() - a;
  return { calls: r.info.render.calls, tris: r.info.render.triangles, geoms: r.info.memory.geometries, ms: ms.toFixed(0), scene: w.scene.children.length, lodMeshes: w.stream.group.children.length };
});
console.log(JSON.stringify({ tReady, tSpawn, s1, s2, stand, run, gpu, errs: errs.slice(0, 5) }, null, 1));
await browser.close(); srv.close();
