// sonda Honu: start, pár kroků, snímek z taktické kamery, stav
import { serve, open } from '../../../test/h.mjs';
import fs from 'fs';
const srv = await serve(); const { browser, page, errs } = await open();
await page.evaluate(() => { window.__vox.app.hold = true; window.__vox.app.startWorld('krajina', 1234); });
for (let i = 0; i < 500; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.spawned && v.app.world.stats().pending === 0; }); if (ok) break; await page.waitForTimeout(100); }
const r = await page.evaluate(() => { const w = window.__vox.app.world; w.startHunt(1); const H = w.hunt, A = H.arena; return { N: A.N, X0: A.X0, Z0: A.Z0, counts: [1, 2, 3, 4, 6].map((t) => A.count(t)), leaders: H.leaders.list.map((L) => [L.type, L.i, L.j]), pl: w.player.p.toArray().map((v) => +v.toFixed(1)) }; });
console.log(JSON.stringify(r));
for (let i = 0; i < 120; i++) { const p = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.stats().pending; }); if (p === 0 && i > 20) break; await page.waitForTimeout(50); }
const shot = async (n) => { const png = await page.evaluate(() => window.__vox.snap()); fs.writeFileSync('test/out/probe/' + n, Buffer.from(png.split(',')[1], 'base64')); };
await shot('hunt_a.png');
const s2 = await page.evaluate(() => { const w = window.__vox.app.world, H = w.hunt; return { st: H.st, meter: +H.meter.toFixed(2), leaders: H.leaders.list.map((L) => [L.st, +L.x.toFixed(1), +L.z.toFixed(1), L.bubble ? L.bubble.el.textContent : '']), cam: w.camera.position.toArray().map((v) => +v.toFixed(1)) }; });
console.log(JSON.stringify(s2));
console.log('errs', JSON.stringify(errs.slice(0, 5)));
await browser.close(); srv.close();
