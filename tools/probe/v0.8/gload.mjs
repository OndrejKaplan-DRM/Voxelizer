// Proč se svět mise načítá pomalu: průběh fronty
import { serve, open } from '../../../test/h.mjs';
const srv = await serve('dist');
const t0 = Date.now();
const { browser, page } = await open({ menu: true, prewarm: process.argv[2] === 'pre' });
await page.evaluate(() => { window.__vox.app.renderer.render = function () {}; });
await page.evaluate(() => { if (!window.__vox.app.world) window.__vox.app.startGame('louka'); else { document.querySelector('#mFire').click(); document.querySelector('#fmList .fmItem').click(); } });
for (let i = 0; i < 60; i++) {
  await page.waitForTimeout(500);
  const s = await page.evaluate(() => { const v = window.__vox, w = v.app.world, P = v.app.pool; return { sp: w.spawned, need: w.stream.needed.size, pend: w.stream.pendingNow(), gen: P.stats.gen, mesh: P.stats.mesh, genMs: +(P.stats.genMs / Math.max(1, P.stats.gen)).toFixed(2), inflight: P.inflight(), roots: (w.stream.roots || []).length, rootsReady: (w.stream.roots || []).filter(c => w.stream.ready(c)).length, mode: v.app.mode, pw: !!w.prewarm, pos: w.player.p.toArray().map(v => Math.round(v)) }; });
  console.log(((Date.now() - t0) / 1000).toFixed(1), JSON.stringify(s));
  if (s.sp) break;
}
await browser.close(); srv.close();
