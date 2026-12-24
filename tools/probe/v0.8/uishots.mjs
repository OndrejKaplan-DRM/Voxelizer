// Snímky rozhraní: menu, mise, brífink, hra s HUD, výsledek
import { serve, open } from '../../../test/h.mjs';
const srv = await serve('dist');
const { browser, page, errs } = await open({ menu: true, prewarm: true, vp: { width: 1280, height: 720 } });
const sh = (n) => page.screenshot({ path: `test/out/probe/ui_${n}.jpg`, type: 'jpeg', quality: 80, timeout: 180000 });
await page.waitForTimeout(800);
await sh('menu');
await page.evaluate(() => document.querySelector('#mFire').click());
await sh('missions');
await page.evaluate(() => document.querySelector('#fmList .fmItem').click());
for (let i = 0; i < 300; i++) { await page.waitForTimeout(100); if (await page.evaluate(() => !document.querySelector('#fbGo').disabled)) break; }
await sh('brief');
await page.evaluate(() => { document.querySelector('#fbGo').click(); const v = window.__vox; v.app.hold = true; });
await page.evaluate(async () => { const w = window.__vox.app.world; for (let i = 0; i < 60 * 30; i++) { w.update(1 / 30); if (i % 60 === 0) await new Promise(r => setTimeout(r, 10)); } w.player.yaw = 2.6; w.player.pitch = -0.2; w.player.applyCamera(w.camera, 1); w.game.hudT = 0; w.game.mapT = 0; w.update(1 / 60); });
await page.evaluate(() => { const v = window.__vox; v.app.renderOnce(); });
await sh('play');
await page.evaluate(() => { const G = window.__vox.app.world.game; G.finish(true, 'Test výsledku.'); });
await sh('end');
console.log(JSON.stringify(errs.filter(e => !e.includes('Driver Message')).slice(0, 5)));
await browser.close(); srv.close();
