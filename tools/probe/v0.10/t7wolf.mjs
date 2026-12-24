// Zvířata (8 druhů): populace kolem hráče, na zemi, útěk před hráčem, připlížení v podřepu, spánek v noci, lov vlka, výbuch, úder, hejno ve vzduchu.
import { serve, open, snap } from '../../../test/h.mjs';
import fs from 'fs';

const srv = await serve();
const { browser, page, errs } = await open();
const bad = [], R = {};
await page.evaluate(() => { window.__vox.app.hold = true; window.__vox.app.startWorld('krajina', 1234); });
for (let i = 0; i < 500; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.spawned && v.app.world.stats().pending === 0; }); if (ok) break; await page.waitForTimeout(120); }
// 40 s života (populace se doplní)
for (let i = 0; i < 20; i++) { await page.evaluate(() => window.__vox.step(1 / 30, 60)); await page.waitForTimeout(30); }
R.pop = await page.evaluate(() => { const A = window.__vox.app.world.animals; const c = {}; for (const a of A.list) c[a.sp] = (c[a.sp] || 0) + 1; return { c, st: A.stats() }; });
for (const k of ['srnec', 'vlk', 'zajic', 'havran', 'liska', 'divocak']) if (!(R.pop.c[k] > 0)) bad.push('chybí ' + k);
R.ground = await page.evaluate(() => { const A = window.__vox.app.world.animals; let bad = 0, n = 0; for (const a of A.list) { if (a.s.bird || a.dead) continue; n++; const g = A.groundAt(a.x, a.z, a.y); if (g == null || Math.abs(g - a.y) > 0.25) bad++; } return { n, bad }; });
R.duckPop = R.pop.c.kachna || 0;
if (R.ground.bad > R.ground.n * 0.15) bad.push('zvířata mimo zem ' + JSON.stringify(R.ground));
R.air = await page.evaluate(() => { const A = window.__vox.app.world.animals; return A.list.filter((a) => a.s.bird && a.air && a.y > a.gy + 4).length; });
// scénáře na čistém stavu: zvířata do řady před hráče – na rovné suché louce (od 0.9.0 teče u startu řeka)
await page.evaluate(() => {
  const v = window.__vox, w = v.app.world, p = w.player, A = w.animals;
  const ok = (x, z) => { for (let dx = -16; dx <= 64; dx += 4) for (const dz of [-6, 0, 6]) { const h0 = A.groundAt(x + dx, z + dz); if (h0 == null || A.onWater(x + dx, z + dz)) return false; } return true; };
  for (let r = 0; r < 300; r += 6) for (let a = 0; a < 6.28; a += 0.5) { const x = p.p.x + Math.cos(a) * r, z = p.p.z + Math.sin(a) * r; if (ok(x, z)) { p.p.x = x; p.p.z = z; p.p.y = A.groundAt(x, z) + 0.05; p.v.set(0, 0, 0); return; } }
});
for (let i = 0; i < 200; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.stats().pending === 0; }); if (ok) break; await page.waitForTimeout(60); }
// druhé kolo: až s načtenými chunky jsou vidět balvany a kmeny (dřív hledání vidělo jen výšku generátoru) – ověřit a případně hledat dál
for (let round = 0; round < 4; round++) {
  const moved = await page.evaluate(() => {
    const v = window.__vox, w = v.app.world, p = w.player, A = w.animals;
    const ok = (x, z) => { for (let dx = -16; dx <= 64; dx += 2) for (const dz of [-6, -3, 0, 3, 6]) { const h0 = A.groundAt(x + dx, z + dz); if (h0 == null || A.onWater(x + dx, z + dz)) return false; } return true; };
    if (ok(p.p.x, p.p.z)) return false;
    for (let r = 6; r < 300; r += 6) for (let a = 0; a < 6.28; a += 0.5) { const x = p.p.x + Math.cos(a) * r, z = p.p.z + Math.sin(a) * r; if (ok(x, z)) { p.p.x = x; p.p.z = z; p.p.y = A.groundAt(x, z) + 0.05; p.v.set(0, 0, 0); return true; } }
    return false;
  });
  if (!moved) break;
  for (let i = 0; i < 200; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.stats().pending === 0; }); if (ok) break; await page.waitForTimeout(60); }
}
// scénáře na čistém stavu: zvířata do řady před hráče
const setup = (a) => page.evaluate((a) => {
  const w = window.__vox.app.world, A = w.animals, p = w.player; A.list.length = 0; A.spawnT = 1e9; w.sky.t = a.t ?? 0.4; p.crouch = !!a.crouch;
  const out = [];
  for (const [k, dx, dz, o] of a.list) { let x = p.p.x + dx, z = p.p.z + dz, y = A.groundAt(x, z); for (let j = 1; y == null && j < 12; j++) { x += 0.6; y = A.groundAt(x, z); } const q = A.add(k, x, y ?? p.p.y, z, 900 + out.length, 1); Object.assign(q, o || {}); out.push(q.id); }   // balvan / kmen v cestě → kousek vedle
  return out;
}, a);
const get = () => page.evaluate(() => { const w = window.__vox.app.world, p = w.player.p; return w.animals.list.map((a) => ({ id: a.id, sp: a.sp, st: a.st, dead: a.dead, d: +Math.hypot(a.x - p.x, a.z - p.z).toFixed(1), y: +a.y.toFixed(2) })); });
// po 10 snímcích vrátit řízení: workery mezitím dodají chunky (jako ve hře) – jinak zvíře v jedné dávce 90 snímků „stojí“ na nenačtené zemi
const step = async (s) => { for (let n = Math.round(s * 30); n > 0; n -= 10) await page.evaluate((k) => window.__vox.step(1 / 30, k), Math.min(10, n)); };

for (let k = 0; k < 2; k++) {
  await setup({ t: 0.9, list: [['vlk', 40, 0, { hunger: 0.95, tired: 0 }], ['zajic', 52, 0, { hunger: 0, thirst: 0, tired: 0, limp: 1 }]] });
  const T = [];
  for (let i = 0; i < 40; i++) { await page.evaluate(() => window.__vox.step(1 / 30, 6)); T.push(await page.evaluate(() => { const w = window.__vox.app.world, L = w.animals.list, v = L.find((a) => a.s.pred), z = L.find((a) => a.sp === 'zajic'), p = w.player.p; const f = (n) => +n.toFixed(1); return [v.st, f(v.x - p.x), f(v.z - p.z), f(v.yaw), f(v.want ?? 0), f(v.v), f(v.det || 0), f(v.blocked || 0), v.detSide ?? 0, '|', z.st, f(z.x - p.x), f(z.z - p.z), f(z.v), f(Math.hypot(v.x - z.x, v.z - z.z))]; })); }
  console.log('TR', k, JSON.stringify(T));
}
await browser.close(); srv.close();
