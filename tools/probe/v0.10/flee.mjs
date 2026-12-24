import { serve, open } from '../../../test/h.mjs';
const srv = await serve(); const { browser, page } = await open();
// stejná příprava jako t7
const txt = (await import('fs')).readFileSync('test/t7_zvirata.mjs', 'utf8');
await page.evaluate(() => { window.__vox.app.hold = true; });
const m = txt.match(/startWorld\([^)]*\)/); console.log('start', m && m[0]);
await page.evaluate((s) => { (0, eval)('window.__vox.app.' + s); }, m[0]);
for (let i = 0; i < 400; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world && v.app.world.spawned && v.app.world.stats().pending === 0; }); if (ok) break; await page.waitForTimeout(100); }
const r = await page.evaluate(() => {
  const v = window.__vox, w = v.app.world, p = w.player, A = w.animals;
  const ok = (x, z) => { for (let dx = -16; dx <= 64; dx += 4) for (const dz of [-6, 0, 6]) { const h0 = A.groundAt(x + dx, z + dz); if (h0 == null || A.onWater(x + dx, z + dz)) return false; } return true; };
  for (let r = 0; r < 300; r += 6) for (let a = 0; a < 6.28; a += 0.5) { const x = p.p.x + Math.cos(a) * r, z = p.p.z + Math.sin(a) * r; if (ok(x, z)) { p.p.x = x; p.p.z = z; p.p.y = A.groundAt(x, z) + 0.05; p.v.set(0, 0, 0); return [x, z]; } }
});
for (let i = 0; i < 200; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.stats().pending === 0; }); if (ok) break; await page.waitForTimeout(60); }
const tr = await page.evaluate(() => {
  const w = window.__vox.app.world, A = w.animals, p = w.player; A.list.length = 0; A.spawnT = 1e9; w.sky.t = 0.4; p.crouch = false;
  let x = p.p.x + 8, z = p.p.z, y = A.groundAt(x, z); const q = A.add('srnec', x, y, z, 900, 1); q.hunger = 0; q.thirst = 0;
  const out = [];
  for (let k = 0; k < 9; k++) { window.__vox.step(1 / 30, 10); out.push([q.st, +(q.x - p.p.x).toFixed(1), +(q.z - p.p.z).toFixed(1), +q.y.toFixed(1), +(q.want ? q.want.x - p.p.x : 0).toFixed(1), q.spd && +q.spd.toFixed(1)]); }
  return { p: [p.p.x, p.p.z].map((v) => +v.toFixed(1)), out };
});
console.log(JSON.stringify(r), JSON.stringify(tr));
await browser.close(); srv.close();
