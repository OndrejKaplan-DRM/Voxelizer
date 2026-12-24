// Rozložení času jednotlivých částí update při běhu (render vypnutý)
import { serve, open } from '../../../test/h.mjs';
const srv = await serve('dist');
const { browser, page } = await open();
await page.evaluate(() => { window.__vox.app.renderer.render = function () {}; });
await page.evaluate(() => { window.__vox.app.startWorld('krajina', 1234); window.__vox.app.world.post.render = () => {}; });
for (let i = 0; i < 300; i++) { await page.waitForTimeout(100); if (await page.evaluate(() => window.__vox.app.world.spawned && window.__vox.app.world.stream.pendingNow() === 0)) break; }
const r = await page.evaluate(async () => {
  const v = window.__vox, w = v.app.world, s = w.stream; v.app.hold = true;
  const D = { sel: [], vis: [], frame: [], disp: [] };
  const os = s.select.bind(s); s.select = (...a) => { const t = performance.now(); os(...a); D.sel.push(performance.now() - t); };
  const ov = s.computeVisible.bind(s); s.computeVisible = (...a) => { const t = performance.now(); ov(...a); D.vis.push(performance.now() - t); };
  const op = w.lod.levels[2].padded.bind(w.lod.levels[2]);
  for (const W of w.lod.levels) { const o = W.padded.bind(W); W.padded = (...a) => { const t = performance.now(); const r = o(...a); D.disp.push(performance.now() - t); return r; }; }
  w.player.yaw = 0.3;
  for (let i = 0; i < 400; i++) { const a = performance.now(); w.player.update(1 / 60, { keys: { fwd: true, run: true } }); w.update(1 / 60); D.frame.push(performance.now() - a); if (i % 10 === 0) await new Promise(r => setTimeout(r, 30)); }
  const q = (A) => { if (!A.length) return null; const B = A.slice().sort((a, b) => a - b); return { n: A.length, med: +B[B.length >> 1].toFixed(2), p90: +B[Math.floor(B.length * 0.9)].toFixed(2), max: +B[B.length - 1].toFixed(2), sum: +A.reduce((a, b) => a + b, 0).toFixed(1) }; };
  return { sel: q(D.sel), vis: q(D.vis), padded: q(D.disp), frame: q(D.frame), needed: s.needed.size };
});
console.log(JSON.stringify(r));
await browser.close(); srv.close();
