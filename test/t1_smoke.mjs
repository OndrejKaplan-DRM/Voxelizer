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
const tW = Date.now();
await page.evaluate(() => window.__vox.app.startWorld('krajina', 1234));
let ok = false;
for (let i = 0; i < 400 && !ok; i++) {
  ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.spawned; });
  if (!ok) await page.waitForTimeout(150);
}
R.spawnS = (Date.now() - tW) / 1000;
R.spawn = await page.evaluate(() => window.__vox.app.world.stats());
// nechat dostreamovat a hráče dopadnout
for (let i = 0; i < 60; i++) { await page.evaluate(() => window.__vox.step(1 / 30, 3)); await page.waitForTimeout(60); }
R.afterFall = await page.evaluate(() => { const w = window.__vox.app.world; return { ...w.stats(), ground: w.player.ground }; });
await snap(page, 'test/out/world.png');
// chůze vpřed 3 s (simulovaná klávesa W přes IN)
R.walk = await page.evaluate(() => {
  const v = window.__vox, w = v.app.world, p = w.player;
  const IN = null; const k = { fwd: true };
  // od 0.9.0 jsou u startu balvany, keře a řeka: zkusit 4 směry, platí nejdelší cesta (člověk by překážku obešel)
  const s0 = p.p.clone(), yaw0 = p.yaw; let best = 0, out = null;
  for (let d = 0; d < 4; d++) {
    p.p.copy(s0); p.v.set(0, 0, 0); p.yaw = yaw0 + d * Math.PI / 2;
    for (let i = 0; i < 180; i++) { p.update(1 / 60, { keys: k }); }
    const m = Math.hypot(p.p.x - s0.x, p.p.z - s0.z); if (m > best) { best = m; out = { moved: +m.toFixed(2), y: +p.p.y.toFixed(2), ground: p.ground, dir: d }; }
  }
  p.p.copy(s0); p.v.set(0, 0, 0); p.yaw = yaw0;
  return out;
});
// dostreamovat okolí nové polohy
for (let i = 0; i < 200; i++) { const ok = await page.evaluate(() => { const v = window.__vox, w = v.app.world; v.step(1 / 30, 2); w.stream.dirtySel = true; return w.stream.readyNear(); }); if (ok) break; await page.waitForTimeout(80); }
// kopání a stavění
R.dig = await page.evaluate(() => {
  const v = window.__vox, w = v.app.world;
  w.player.pitch = -1.2; w.player.applyCamera(w.camera, 0.016);
  const h = w.target(); if (!h) return 'bez cíle';
  const before = w.lod.ray.get(h.x, h.y, h.z); w.dig(h); const after = w.lod.ray.get(h.x, h.y, h.z);
  const h2 = w.target(); w.place(h2, v.B.cihla);
  return { before, after, placed: w.lod.ray.get(h2.x + h2.nx, h2.y + h2.ny, h2.z + h2.nz) === v.B.cihla };
});
R.explode = await page.evaluate(() => {
  const v = window.__vox, w = v.app.world, p = w.player.p;
  const VS = 0.01, x = Math.floor(p.x / VS) + 300, z = Math.floor(p.z / VS), y = Math.floor(p.y / VS) - 50;
  const cnt = () => { let n = 0; for (let dz = -60; dz <= 60; dz += 3) for (let dy = -60; dy <= 60; dy += 3) for (let dx = -60; dx <= 60; dx += 3) if (w.lod.ray.get(x + dx, y + dy, z + dz)) n++; return n; };
  const n0 = cnt(); const te = performance.now(); w.explode(x, y, z, 70); var ms = performance.now() - te; const n1 = cnt();
  return { before: n0, after: n1, parts: w.parts.n, ms: Math.round(ms) };
});
for (let i = 0; i < 10; i++) { await page.evaluate(() => window.__vox.step(1 / 30, 1)); await page.waitForTimeout(50); }
await snap(page, 'test/out/world_explode.png');
R.bank = await page.evaluate(() => window.__vox.bank());
R.errs = errs.slice(0, 20);
R.timeS = (Date.now() - t0) / 1000;
const bad = [];
if (R.editor.fallback) bad.push('workery nejedou');
if (!(R.walk.moved > 10)) bad.push('chůze ' + R.walk.moved);
if (typeof R.dig !== 'object' || R.dig.after !== 0 || !R.dig.placed) bad.push('kopání/stavění ' + JSON.stringify(R.dig));
if (!(R.explode.after < R.explode.before)) bad.push('výbuch nic neodstranil');
if (!(R.spawnS < 60)) bad.push('spawn trval ' + R.spawnS + ' s');
const E = errs.filter((e) => !e.includes('ReadPixels')); if (E.length) bad.push(...E.slice(0, 5));
delete R.bank.byEv; R.errs = E;
console.log(JSON.stringify(R));
console.log(bad.length ? 'CHYBY: ' + bad.join(' | ') : 'OK');
process.exitCode = bad.length ? 1 : 0;
await browser.close(); srv.close();
