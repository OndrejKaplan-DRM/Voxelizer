// Tok z pohledu hráče: otevřít, menu → Ohnivá linie → Louka, brífink, start; časy (render vypnutý i zapnutý)
import { serve, open } from '../../../test/h.mjs';
const render = process.argv[2] === 'render';
const srv = await serve('dist');
const t0 = Date.now();
const { browser, page, errs } = await open({ menu: true, prewarm: true });
if (!render) await page.evaluate(() => { const a = window.__vox.app; a.renderer.render = function () {}; const o = a.startGame.bind(a); a.startGame = (...x) => { const r = o(...x); if (a.world) a.world.post.render = () => {}; return r; }; if (a.world) a.world.post.render = () => {}; });
const tJs = (Date.now() - t0) / 1000;
// hráč hned klikne na Ohnivá linie → Louka
await page.evaluate(() => { document.querySelector('#mFire').click(); });
const items = await page.evaluate(() => [...document.querySelectorAll('#fmList .fmItem b')].map(b => b.textContent));
await page.evaluate(() => { document.querySelector('#fmList .fmItem').click(); });
let tBrief = 0, tGo = 0;
for (let i = 0; i < 600; i++) {
  await page.waitForTimeout(100);
  const s = await page.evaluate(() => ({ brief: document.querySelector('#fireBrief').classList.contains('show'), go: !document.querySelector('#fbGo').disabled, txt: document.querySelector('#fbGo').textContent }));
  if (s.brief && !tBrief) tBrief = (Date.now() - t0) / 1000;
  if (s.brief && s.go) { tGo = (Date.now() - t0) / 1000; break; }
}
await page.evaluate(() => document.querySelector('#fbGo').click());
await page.waitForTimeout(1500);
const st = await page.evaluate(() => { const w = window.__vox.app.world, G = w.game; return { st: G.st, T: +G.T.toFixed(1), hud: document.querySelector('#gHud').classList.contains('show'), map: document.querySelector('#gMap').classList.contains('show'), hot: w.slots.map(s => s.id).join(','), hotbar: document.querySelectorAll('#hotbar .slot').length, prewarm: !!w.prewarm }; });
console.log(JSON.stringify({ render, tJs, items, tBrief, tGo, st, errs: errs.slice(0, 5) }));
await browser.close(); srv.close();
