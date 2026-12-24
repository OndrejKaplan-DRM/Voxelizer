// Načtení: počty a časy úloh workerů do spawnu a do dotažení
import { serve, open } from '../../../test/h.mjs';
const srv = await serve('dist');
const { browser, page } = await open();
await page.evaluate(() => { window.__vox.app.renderer.render = function () {}; window.__vox.app.world = null; });
const t0 = Date.now();
await page.evaluate(() => { const v = window.__vox; v.app.pool.stats = { gen: 0, mesh: 0, genMs: 0, meshMs: 0 }; v.app.startWorld('krajina', 1234); v.app.world.post.render = () => {}; });
let sp = null;
for (let i = 0; i < 600; i++) {
  await page.waitForTimeout(100);
  const s = await page.evaluate(() => { const v = window.__vox, w = v.app.world, P = v.app.pool.stats; return { spawned: w.spawned, pend: w.stream.pendingNow(), gen: P.gen, mesh: P.mesh, genMs: P.genMs, meshMs: P.meshMs }; });
  if (s.spawned && !sp) sp = { t: (Date.now() - t0) / 1000, ...s };
  if (s.spawned && s.pend === 0) { console.log(JSON.stringify({ spawn: sp, all: { t: (Date.now() - t0) / 1000, ...s }, genAvg: (s.genMs / s.gen).toFixed(2), meshAvg: (s.meshMs / s.mesh).toFixed(2) })); break; }
}
await browser.close(); srv.close();
