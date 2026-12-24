// Experiment: počet uzlů, quadů a čas načtení pro různé (q, minL, range).
import { serve, open } from '../../../test/h.mjs';
const cfgs = JSON.parse(process.argv[2] || '[[1.5,0,1100],[1.0,2,600]]');
const srv = await serve('dist');
const out = [];
for (const [q, minL, range] of cfgs) {
  const { browser, page } = await open();
  await page.evaluate(() => { const v = window.__vox; v.app.renderer.render = function () {}; });
  const tW = Date.now();
  await page.evaluate(({ q, minL, range }) => { const v = window.__vox; v.app.settings.q = q; v.app.startWorld('krajina', 1234); const s = v.app.world.stream; s.minL = minL; s.range = range; s.dirtySel = true; }, { q, minL, range });
  let spawned = false;
  for (let i = 0; i < 600 && !spawned; i++) { await page.waitForTimeout(100); spawned = await page.evaluate(() => window.__vox.app.world.spawned); }
  const tSpawn = (Date.now() - tW) / 1000;
  let tAll = 0; for (let i = 0; i < 300; i++) { await page.waitForTimeout(100); const p = await page.evaluate(() => window.__vox.app.world.stats().pending); if (p === 0) { tAll = (Date.now() - tW) / 1000; break; } }
  const st = await page.evaluate(() => { const s = window.__vox.app.world.stats(); return { needed: s.needed, visible: s.visible, quads: s.quads, drawn: s.drawn, perL: s.perL.join(',') }; });
  const run = await page.evaluate(async () => {
    const v = window.__vox, w = v.app.world; v.app.hold = true; w.player.yaw = 0.3;
    const t = []; let busy = 0;
    for (let i = 0; i < 300; i++) { const a = performance.now(); w.player.update(1 / 60, { keys: { fwd: true, run: true } }); w.update(1 / 60); t.push(performance.now() - a); if (i % 10 === 0) await new Promise(r => setTimeout(r, 30)); }
    t.sort((a, b) => a - b); return { med: +t[150].toFixed(2), p90: +t[270].toFixed(2), max: +t[299].toFixed(2) };
  });
  out.push({ q, minL, range, tSpawn, tAll, ...st, run });
  console.log(JSON.stringify(out[out.length - 1]));
  await browser.close();
}
srv.close();
