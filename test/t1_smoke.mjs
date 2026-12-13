// Kouřový test: Dílna se načte, strom se vymeshuje, Svět se vygeneruje, hráč stojí na zemi, chůze, kopání, stavění, výbuch.
import { serve, open, snap } from './h.mjs';
import fs from 'fs';
fs.mkdirSync('test/out', { recursive: true });
const srv = await serve();
const { browser, page, errs } = await open();
const R = {};
const t0 = Date.now();
await page.evaluate(() => { window.__vox.app.hold = true; });
// Dílna
R.editor = await page.evaluate(() => { const v = window.__vox; v.step(1 / 60, 3); return { voxels: v.app.editor.count(), meshes: v.app.editor.group.children.length, workers: v.app.pool.size, fallback: v.app.pool.fallback }; });
await snap(page, 'test/out/editor.png');
// generátory
R.gens = await page.evaluate(() => {
  const v = window.__vox, ed = v.app.editor, out = {};
  for (const g of ['koule', 'torus', 'krychle', 'saturn', 'kasna', 'domek']) { ed.generate(g, Object.fromEntries(Object.entries({ koule: { r: 10 }, torus: { R: 12, r: 4 }, krychle: { a: 12, b: 12, c: 12 }, saturn: { r: 10, sklon: 20 }, kasna: { r: 10 }, domek: { a: 14, b: 12, patra: 1 } }[g])), true); v.step(1 / 60, 1); out[g] = ed.count(); }
  ed.undo(); v.step(1 / 60, 1); out.undo = ed.count();
  return out;
});
await snap(page, 'test/out/editor_domek_undo.png');
// Svět
await page.evaluate(() => window.__vox.app.startWorld('krajina', 1234));
let ok = false;
for (let i = 0; i < 400 && !ok; i++) {
  ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.spawned; });
  if (!ok) await page.waitForTimeout(150);
}
R.spawnS = (Date.now() - t0) / 1000;
R.spawn = await page.evaluate(() => window.__vox.app.world.stats());
// nechat dostreamovat a hráče dopadnout
for (let i = 0; i < 60; i++) { await page.evaluate(() => window.__vox.step(1 / 30, 3)); await page.waitForTimeout(60); }
R.afterFall = await page.evaluate(() => { const w = window.__vox.app.world; return { ...w.stats(), ground: w.player.ground }; });
await snap(page, 'test/out/world.png');
// chůze vpřed 3 s (simulovaná klávesa W přes IN)
R.walk = await page.evaluate(() => {
  const v = window.__vox, w = v.app.world, p = w.player;
  const IN = null; const k = { fwd: true };
  const x0 = p.p.x, z0 = p.p.z;
  for (let i = 0; i < 180; i++) { p.update(1 / 60, { keys: k }); }
  return { moved: +Math.hypot(p.p.x - x0, p.p.z - z0).toFixed(2), y: +p.p.y.toFixed(2), ground: p.ground };
});
// kopání a stavění
R.dig = await page.evaluate(() => {
  const v = window.__vox, w = v.app.world;
  w.player.pitch = -1.2; w.player.applyCamera(w.camera, 0.016);
  const h = w.target(); if (!h) return 'bez cíle';
  const before = w.world.get(h.x, h.y, h.z); w.dig(h); const after = w.world.get(h.x, h.y, h.z);
  const h2 = w.target(); w.place(h2, v.B.cihla);
  return { before, after, placed: w.world.get(h2.x + h2.nx, h2.y + h2.ny, h2.z + h2.nz) === v.B.cihla };
});
R.explode = await page.evaluate(() => {
  const v = window.__vox, w = v.app.world, p = w.player.p;
  const x = Math.floor(p.x / 0.5) + 12, z = Math.floor(p.z / 0.5), y = Math.floor(p.y / 0.5) - 2;
  let n0 = 0; for (let dz = -5; dz <= 5; dz++) for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) if (w.world.get(x + dx, y + dy, z + dz)) n0++;
  w.explode(x, y, z, 5);
  let n1 = 0; for (let dz = -5; dz <= 5; dz++) for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) if (w.world.get(x + dx, y + dy, z + dz)) n1++;
  return { before: n0, after: n1, parts: w.parts.n };
});
for (let i = 0; i < 10; i++) { await page.evaluate(() => window.__vox.step(1 / 30, 1)); await page.waitForTimeout(50); }
await snap(page, 'test/out/world_explode.png');
R.bank = await page.evaluate(() => window.__vox.bank());
R.errs = errs.slice(0, 20);
R.timeS = (Date.now() - t0) / 1000;
console.log(JSON.stringify(R, null, 1));
await browser.close(); srv.close();
