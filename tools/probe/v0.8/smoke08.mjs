// Rychlá kontrola 0.8: start světa, jeden skutečný snímek, chyby, statistiky
import { serve, open } from '../../../test/h.mjs';
import fs from 'fs';
const srv = await serve('dist');
const { browser, page, errs } = await open();
const t0 = Date.now();
await page.evaluate(() => { const v = window.__vox; v._r = v.app.renderer.render.bind(v.app.renderer); });
await page.evaluate(() => window.__vox.app.startWorld('krajina', 1234));
let ok = false;
for (let i = 0; i < 400 && !ok; i++) { await page.waitForTimeout(100); ok = await page.evaluate(() => window.__vox.app.world.spawned); }
const tSpawn = (Date.now() - t0) / 1000;
for (let i = 0; i < 100; i++) { await page.waitForTimeout(100); if (await page.evaluate(() => window.__vox.app.world.stream.pendingNow() === 0)) break; }
const tAll = (Date.now() - t0) / 1000;
const r = await page.evaluate(() => {
  const v = window.__vox, w = v.app.world; v.app.hold = true;
  w.player.pitch = -0.15; w.player.applyCamera(w.camera, 0.016);
  const out = [];
  for (const yaw of [0, 1.57, 3.14, 4.71]) {
    w.player.yaw = yaw; w.player.applyCamera(w.camera, 0.016);
    const a = performance.now(); w.render(v.app.renderer); const ms = performance.now() - a;
    out.push({ yaw, draws: w.terrain.stats.draws, calls: w.terrain.stats.calls, tris: Math.round(w.terrain.stats.tris), chunks: w.terrain.stats.chunks, culled: w.terrain.stats.culled, threeCalls: v.app.renderer.info.render.calls, ms: Math.round(ms) });
  }
  return { out, st: w.stats(), md: !!w.terrain.md };
});
const png = await page.evaluate(() => { const v = window.__vox; v.app.world.player.yaw = 0.8; v.app.world.player.applyCamera(v.app.world.camera, 0.016); return v.snap(); });
fs.writeFileSync('test/out/probe/out_smoke08.png', Buffer.from(png.split(',')[1], 'base64'));
console.log(JSON.stringify({ tSpawn, tAll, md: r.md, views: r.out, needed: r.st.needed, quads: r.st.quads, path: r.st.path, gpuMB: r.st.gpuMB, errs: errs.filter(e => !e.includes('Driver Message')).slice(0, 8) }, null, 1));
await browser.close(); srv.close();
