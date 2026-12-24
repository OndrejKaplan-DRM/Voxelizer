import { serve, open } from '../../../test/h.mjs';
const srv = await serve();
const { browser, page, errs } = await open();
const wait = async () => { for (let i = 0; i < 900; i++) { const ok = await page.evaluate(() => { const v = window.__vox, w = v.app.world; v.step(1 / 30, 2); return !!(w.spawned && w.stats().pending === 0); }); if (ok) break; await page.waitForTimeout(60); } };
await page.evaluate(() => { const a = window.__vox.app; a.renderer.render = function () {}; a.hold = true; a.startWorld('krajina', 4321); a.world.post.render = () => {}; });
await wait(); await page.evaluate(() => window.__vox.step(1 / 30, 90));
const diag = () => page.evaluate(() => { const v = window.__vox, w = v.app.world, L = w.lod, Rg = L.ray, cubes = w.build.list.map((c) => [c.x0, c.y0, c.z0, c.b, c.v]);
  return { edits: L.edits.size, list: w.build.list.length, alive: w.build.save().length, cells: cubes.map(([x, y, z, b, vv]) => [Rg.get(x + (b >> 1), y + (b >> 1), z + (b >> 1)), vv, L.levelAt(x + (b >> 1), y + (b >> 1), z + (b >> 1))]), loaded: !!w.loadedPlayer,
    l0: [...L.edits.keys()].slice(0, 3).map((k) => { const c = L.levels[0].chunks.get(k); return c ? c.state : 'none'; }) }; });
await page.evaluate(() => { const v = window.__vox, w = v.app.world, B = v.B, Rg = w.lod.ray, p = w.player.p, u = w.blockUnit();
  const solid = (x, y, z) => { const q = Rg.get(x, y, z); return q > 0 && q !== B.voda; };
  const top = (x, z) => { let y = Math.round(p.y / 0.01) + 300; while (y > -2000 && !solid(x, y, z)) y -= 1; return y; };
  const cx = Math.round(p.x / 0.01), cz = Math.round(p.z / 0.01); w.block = 2 * u;
  for (const dx of [150, 300, 600]) { const h = { x: cx + dx, y: top(cx + dx, cz), z: cz, nx: 0, ny: 1, nz: 0 }; w.place(h, B.cihla); } });
console.log('PRED', JSON.stringify(await diag()));
await page.evaluate(() => { window.__vox.app.world.stream.dirtySel = true; }); await page.evaluate(() => window.__vox.step(1 / 30, 10)); await wait();
console.log('RESEL', JSON.stringify(await diag()));
await page.evaluate(() => { const p = window.__vox.app.world.player.p; window.__px = [p.x, p.y, p.z]; p.x += 400; }); await page.evaluate(() => window.__vox.step(1 / 30, 10)); await wait();
await page.evaluate(() => { const p = window.__vox.app.world.player.p; p.x = window.__px[0]; p.y = window.__px[1] + 0.5; p.z = window.__px[2]; }); await page.evaluate(() => window.__vox.step(1 / 30, 10)); await wait();
for (let k = 0; k < 6; k++) { await page.evaluate(() => window.__vox.step(1 / 30, 30)); await page.waitForTimeout(300); await wait(); }
console.log('ZPET', JSON.stringify(await diag()));
await browser.close(); srv.close();
