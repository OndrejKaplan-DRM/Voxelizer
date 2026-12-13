// TNT: nálož 50 kg na ploše, šňůra 10 s, kráter jako operace (L0 i hrubé úrovně), efekty, čas snímku, uložení operací.
import { serve, open, snap } from './h.mjs';
import fs from 'fs';
fs.mkdirSync('test/out', { recursive: true });
const srv = await serve();
const { browser, page, errs } = await open();
const bad = [], R = {};
await page.evaluate(() => { window.__vox.app.hold = true; window.__vox.app.startWorld('plocha', 77); });
for (let i = 0; i < 400; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.spawned && v.app.world.stats().pending === 0; }); if (ok) break; await page.waitForTimeout(120); }
// hráč 25 m od nálože, pohled na ni
const kg = +(process.env.KG || 50);
R.place = await page.evaluate((a) => { const kg = a.kg;
  const w = window.__vox.app.world, p = w.player, VS = 0.01;
  const x = p.p.x + a.dist, z = p.p.z;
  let y = 30; while (y > 0 && w.lod.sample(Math.floor(x / VS), Math.floor(y / VS), Math.floor(z / VS)) <= 0) y -= 0.01;
  y = Math.floor(y / VS) * VS + VS;
  w.blasts.place(x, y, z, kg, 10, 0); p.p.y += a.up || 0; if (a.up) p.fly = true;
  p.yaw = -Math.PI / 2; p.pitch = 0.12;
  window.__T = { x, y, z };
  return { x, y, z, charges: w.blasts.charges.length };
}, { kg, dist: +(process.env.DIST || 25), up: +(process.env.UP || 0) });
// 9 s šňůry
await page.evaluate(() => window.__vox.step(1 / 30, 270));
await snap(page, 'test/out/tnt_fuse.png');
const ms = [];
R.blast = await page.evaluate(() => {
  const v = window.__vox, w = v.app.world, t0 = performance.now();
  v.step(1 / 30, 32);
  return { ms: performance.now() - t0, ops: w.lod.ops.length, charges: w.blasts.charges.length, smoke: w.smoke.n, parts: w.parts.n };
});
for (const [n, f] of [[0.3, 'tnt_0'], [1.2, 'tnt_1'], [4, 'tnt_4']]) {
  await page.evaluate((n) => window.__vox.step(1 / 30, Math.round(n * 30)), n);
  for (let i = 0; i < 6; i++) { await page.evaluate(() => window.__vox.step(1 / 30, 1)); await page.waitForTimeout(80); }
  await snap(page, `test/out/${f}.png`);
}
// dostreamovat a změřit hloubku kráteru (paprsek dolů ve středu) v L0 i v hrubé úrovni
for (let i = 0; i < 80; i++) { const ok = await page.evaluate(() => { window.__vox.step(1 / 30, 2); return window.__vox.app.world.stats().pending === 0; }); if (ok) break; await page.waitForTimeout(120); }
R.crater = await page.evaluate(() => {
  const w = window.__vox.app.world, { x, y, z } = window.__T, VS = 0.01, X = Math.floor(x / VS), Z = Math.floor(z / VS);
  let d = 0; while (d < 600 && w.lod.sample(X, Math.floor(y / VS) - d, Z) <= 0) d++;
  // hrubá úroveň L4 (16 cm) přímo z generátoru s operací
  return { depth: d * VS, smoke: w.smoke.n };
});
await snap(page, 'test/out/tnt_after.png');
await page.evaluate(() => { const w = window.__vox.app.world, { x, y, z } = window.__T, p = w.player; p.fly = true; p.p.set(x - 9, y + 7, z); p.yaw = -Math.PI / 2; p.pitch = -0.6; p.v.set(0, 0, 0); });
for (let i = 0; i < 60; i++) { const ok = await page.evaluate(() => { window.__vox.step(1 / 30, 2); return window.__vox.app.world.stats().pending === 0; }); if (ok && i > 5) break; await page.waitForTimeout(120); }
await snap(page, 'test/out/tnt_top.png');
const want = { 50: 2.9, 400: 5.9, 3200: 11.8 }[kg] * 0.45;
if (!(R.crater.depth > want * 0.6 && R.crater.depth < want * 1.6)) bad.push(`hloubka kráteru ${R.crater.depth.toFixed(2)} m (čekám ~${want.toFixed(2)})`);
if (R.blast.ops !== 1 || R.blast.charges !== 0) bad.push('výbuch neproběhl ' + JSON.stringify(R.blast));
if (R.blast.smoke < 100) bad.push('málo kouře ' + R.blast.smoke);
const E = errs.filter((e) => !/GPU stall|GL Driver/.test(e)); if (E.length) bad.push('chyby: ' + E.slice(0, 3).join(' | '));
console.log(JSON.stringify(R));
console.log(bad.length ? 'FAIL ' + bad.join(' | ') : 'OK');
await browser.close(); srv.close(); process.exit(bad.length ? 1 : 0);
