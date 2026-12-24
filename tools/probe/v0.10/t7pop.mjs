import { serve, open } from '../../../test/h.mjs';
const srv = await serve();
const { browser, page } = await open();
await page.evaluate(() => { window.__vox.app.hold = true; window.__vox.app.startWorld('krajina', 1234); });
for (let i = 0; i < 500; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.spawned && v.app.world.stats().pending === 0; }); if (ok) break; await page.waitForTimeout(120); }
const T = [];
for (let i = 0; i < 20; i++) {
  await page.evaluate(() => window.__vox.step(1 / 30, 60)); await page.waitForTimeout(30);
  T.push(await page.evaluate(() => { const A = window.__vox.app.world.animals, p = window.__vox.app.world.player.p; const z = A.list.filter((a) => a.sp === 'zajic'); return [A.target('zajic'), z.length, z.filter((a) => a.dead).length, z.map((a) => a.st + ':' + Math.round(Math.hypot(a.x - p.x, a.z - p.z))).join(' ')]; }));
}
console.log(JSON.stringify(T));
await browser.close(); srv.close();
