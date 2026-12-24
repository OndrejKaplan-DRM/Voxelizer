import { serve, open, snap } from '../../../test/h.mjs';
const srv = await serve();
const { browser, page, errs } = await open();
const wait = async () => { for (let i = 0; i < 900; i++) { const ok = await page.evaluate(() => { const v = window.__vox, w = v.app.world; v.step(1 / 30, 2); return !!(w.spawned && w.stats().pending === 0); }); if (ok) break; await page.waitForTimeout(60); } };
await page.evaluate(() => { const a = window.__vox.app; a.hold = true; a.startWorld('krajina', 4321); });
await wait(); await page.evaluate(() => window.__vox.step(1 / 30, 90));
await page.evaluate(() => { const v = window.__vox, w = v.app.world, B = v.B, Rg = w.lod.ray, p = w.player.p, u = w.blockUnit();
  const solid = (x, y, z) => { const q = Rg.get(x, y, z); return q > 0 && q !== B.voda; };
  const top = (x, z) => { let y = Math.round(p.y / 0.01) + 300; while (y > -2000 && !solid(x, y, z)) y -= 1; return y; };
  const cx = Math.round(p.x / 0.01), cz = Math.round(p.z / 0.01);
  // věž: 3 kostky 4u na sobě 3 m před hráčem (+x), vedle cihla 8u
  w.block = 4 * u; let h = { x: cx + 300, y: top(cx + 300, cz), z: cz, nx: 0, ny: 1, nz: 0 };
  for (let k = 0; k < 3; k++) { const c = w.cubeAt(h, B.cihla); w.place(h, k === 1 ? B.zlato : B.cihla); h = { x: c.x0 + c.b / 2, y: c.y0 + c.b - 1, z: c.z0 + c.b / 2, nx: 0, ny: 1, nz: 0 }; }
  w.block = 8 * u; const h2 = { x: cx + 300, y: top(cx + 300, cz + 80), z: cz + 80, nx: 0, ny: 1, nz: 0 }; w.place(h2, B.kamen);
  w.player.yaw = -Math.PI / 2; w.player.pitch = -0.15; w.stream.dirtySel = true; });
for (let k = 0; k < 4; k++) { await page.evaluate(() => window.__vox.step(1 / 30, 20)); await page.waitForTimeout(300); await wait(); }
const info = await page.evaluate(() => { const w = window.__vox.app.world; return { alive: w.build.save().length, list: w.build.list.length, l0: w.lod.levels[0].chunks.size, yaw: w.player.yaw }; });
console.log('INFO', JSON.stringify(info));
await snap(page, 'test/out/probe/build_fix.png');
console.log('ERR', errs.filter((e) => /PAGEERROR/.test(e)).slice(0, 2).join(' | '));
await browser.close(); srv.close();
