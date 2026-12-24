import { serve, open } from '../../../test/h.mjs';
const srv = await serve(process.env.DIST || 'dist');
const { browser, page, errs } = await open();
const wait = async () => { for (let i = 0; i < 900; i++) { const ok = await page.evaluate(() => { const v = window.__vox, w = v.app.world; v.step(1 / 30, 2); return !!(w.spawned && w.stats().pending === 0); }); if (ok) break; await page.waitForTimeout(60); } };
await page.evaluate(() => { const a = window.__vox.app; a.renderer.render = function () {}; a.hold = true; a.startWorld('krajina', 4321); a.world.post.render = () => {}; });
await wait(); await page.evaluate(() => window.__vox.step(1 / 30, 90));
const R = await page.evaluate(() => { const v = window.__vox, w = v.app.world, B = v.B, Rg = w.lod.ray, p = w.player.p, u = w.blockUnit(), out = {};
  const solid = (x, y, z) => { const q = Rg.get(x, y, z); return q > 0 && q !== B.voda; };
  const top = (x, z) => { let y = Math.round(p.y / 0.01) + 300; while (y > -2000 && !solid(x, y, z)) y -= 1; return y; };
  const cx = Math.round(p.x / 0.01), cz = Math.round(p.z / 0.01), T = (f) => { const t0 = performance.now(); f(); return +(performance.now() - t0).toFixed(1); };
  out.u = u;
  for (const m of [2, 8, 16]) { w.block = m * u; const h = { x: cx + 200 + m * u, y: top(cx + 200 + m * u, cz), z: cz, nx: 0, ny: 1, nz: 0 }; out['cube' + m] = T(() => w.place(h, B.kamen)); }
  const h = { x: cx - 300, y: top(cx - 300, cz), z: cz, nx: 0, ny: 1, nz: 0, v: B.trava };
  for (const r of [w.brush || 0]) out.dig = T(() => w.dig(h));
  out.explode = T(() => w.explode(cx - 300, top(cx - 300, cz + 300), cz + 300, 70)); out.explode2 = T(() => w.explode(cx + 300, top(cx + 300, cz - 300), cz - 300, 70)); out.far = T(() => w.explode(cx + 2500, top(cx + 2500, cz), cz, 70));
  return out; });
console.log('COST', JSON.stringify(R));
await browser.close(); srv.close();
