import { serve, open } from '../../../test/h.mjs';
import fs from 'fs';
const LV = +(process.env.LV || 3);
const srv = await serve(); const { browser, page } = await open();
await page.evaluate(() => { window.__vox.app.hold = true; window.__vox.app.startWorld('krajina', 1234); });
for (let i = 0; i < 500; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.spawned && v.app.world.stats().pending === 0; }); if (ok) break; await page.waitForTimeout(100); }
await page.evaluate((LV) => {
  const v = window.__vox, w = v.app.world; w.startHunt(LV); const H = w.hunt, A = H.arena, pl = w.player;
  // hráč 3 buňky od středu, Nafoukanci před ním
  const c = A.N >> 1; for (let j = c - 3; j <= c + 3; j++) for (let i = c - 4; i <= c + 3; i++) { const k = A.idx(i, j); if (A.G[k] >= 2 && A.G[k] <= 4) A.hide(k); if (A.G[k] !== 1) A.G[k] = 0; }
  const [px, pz] = A.center(c - 3, c); pl.p.set(px, A.ground(px, pz) + 0.05, pz); pl.yaw = -Math.PI / 2 + 0.25; pl.pitch = 0.05;
  H.leaders.list.forEach((L, n) => { const ii = c + (n % 2) * 2 - 0, jj = c - 2 + n * 1.3 | 0; const [x, z] = A.center(ii, jj); L.x = x; L.z = z; L.i = ii; L.j = jj; L.path = []; L.st = 'rally'; L.tm = 99; L.wave = 99; L.yaw = Math.PI / 2 + 0.3; L.inv = 99; });
  H.leaders.bubble(H.leaders.list[0], 'Jen já vím, co chce lid!', true); if (H.leaders.list[1]) H.leaders.bubble(H.leaders.list[1], 'Fakta? To je jen názor elit!', true);
  H.place(c - 1, c, 2.6, 99, true); H.item(c - 2, c + 1, 'sila'); H.item(c - 2, c - 1, 'slib');
  for (let k = 0; k < 4; k++) v.step(1 / 30, 1);
}, LV);
for (let i = 0; i < 80; i++) { const p = await page.evaluate(() => { const v = window.__vox; v.step(1 / 60, 1); return v.app.world.stats().pending; }); if (p === 0 && i > 10) break; await page.waitForTimeout(60); }
await page.evaluate(() => { const v = window.__vox; v.app.renderOnce(); });
await page.screenshot({ path: 'test/out/probe/hunt_b.png', timeout: 180000 });
// výbuch: bomba odpálena, snímek ohnivé koule s Nafoukancem
await page.evaluate(() => { const v = window.__vox, w = v.app.world, H = w.hunt; for (const L of H.leaders.list) L.inv = 0; const b = H.bombs[0]; if (b) { b.fuse = 0.01; } w.player.p.x -= 9; for (let k = 0; k < 9; k++) v.step(1 / 30, 1); v.app.renderOnce(); });
await page.screenshot({ path: 'test/out/probe/hunt_c.png', timeout: 180000 });
await page.evaluate(() => { const v = window.__vox; for (let k = 0; k < 24; k++) v.step(1 / 30, 1); v.app.renderOnce(); });
await page.screenshot({ path: 'test/out/probe/hunt_d.png', timeout: 180000 });
await browser.close(); srv.close();
