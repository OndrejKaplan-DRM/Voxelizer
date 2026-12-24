import { serve, open } from '../../../test/h.mjs';
import fs from 'fs';
const srv = await serve(); const { browser, page } = await open();
await page.evaluate(() => { window.__vox.app.hold = true; window.__vox.app.startWorld('krajina', 1234); });
for (let i = 0; i < 500; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.spawned && v.app.world.stats().pending === 0; }); if (ok) break; await page.waitForTimeout(100); }
const shot = async (n) => { const png = await page.evaluate(() => window.__vox.snap()); fs.writeFileSync('test/out/probe/' + n, Buffer.from(png.split(',')[1], 'base64')); };
await page.evaluate(() => { const w = window.__vox.app.world; w.startChain(2); const C = w.chain, T = C.items; const s = T[0], e = T[T.length - 1]; const T2 = w.tour; T2.enter(); T2.T.set((s.x + e.x) / 2, 0, (s.z + e.z) / 2); T2.cT.copy(T2.T); T2.D = T2.cD = 75; T2.pitch = T2.cPitch = 1.0; T2.tilt = 0; });
for (let i = 0; i < 60; i++) { const p = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.stats().pending; }); if (p === 0 && i > 5) break; await page.waitForTimeout(60); }
await shot('chain_plan.png');
// odpálit zdálky, snímek uprostřed řetězu
await page.evaluate(() => { const w = window.__vox.app.world, C = w.chain, s = C.items[0]; w.player.spawnAt(s.x + 70, s.z + 70); C.st = 'lay'; const B = w.blasts; B.charges.splice(B.charges.indexOf(s), 1); C.st = 'run'; C.t = 0; B.detonate(s); });
for (let i = 0; i < 9; i++) await page.evaluate(() => window.__vox.step(1 / 30, 3));
await shot('chain_boom.png');
await browser.close(); srv.close();
