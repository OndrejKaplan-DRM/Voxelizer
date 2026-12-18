// Stavění „kostky cukru“: kostka na terénu je celá, nikde nevisí víc než o čtvrt hrany a do svahu se vnoří nejvýš o ¾;
// kostka na kostce (nahoru i do strany, i jiné velikosti) sedí přesně v mřížce sousedky; řada na terénu drží patra
// první kostky; překryv s kostkou ani s hráčem nejde; kostky se uloží se světem.
// Kostky po přepočtu streamování (jemné chunky L0 se uvolní, zůstane kreslená úroveň 4–8 cm – do 0.9.0 tam úprava nedošla
// a kostky zmizely). Uložení a znovu načtení světa (worldsave.js): voxely kostek, seznam kostek, poloha hráče a sloty.
import { serve, open } from './h.mjs';
const srv = await serve();
const { browser, page, errs } = await open();
const R = {}, bad = [];
await page.evaluate(() => { const a = window.__vox.app; a.renderer.render = function () {}; a.hold = true; a.startWorld('krajina', 4321); a.world.post.render = () => {}; });
for (let i = 0; i < 900; i++) { const ok = await page.evaluate(() => { const v = window.__vox, w = v.app.world; v.step(1 / 30, 2); return !!(w.spawned && w.stats().pending === 0); }); if (ok) break; await page.waitForTimeout(60); }
await page.evaluate(() => window.__vox.step(1 / 30, 90));   // hráč dopadne na zem
R.t = await page.evaluate(() => {
  const v = window.__vox, w = v.app.world, B = v.B, Rg = w.lod.ray, u = w.blockUnit(), p = w.player.p, VSc = 0.01;
  const solid = (x, y, z) => { const q = Rg.get(x, y, z); return q > 0 && q !== B.voda; };
  const top = (x, z) => { let y = Math.round(p.y / VSc) + 300; while (y > -2000 && !solid(x, y, z)) y -= 1; return y; };     // nejvyšší pevný voxel L0
  const hitAt = (x, z) => ({ x, y: top(x, z), z, nx: 0, ny: 1, nz: 0 });
  // celá kostka: středy buněk u
  const full = (c) => { let n = 0, k = 0; for (let x = c.x0 + (u >> 1); x < c.x0 + c.b; x += u) for (let y = c.y0 + (u >> 1); y < c.y0 + c.b; y += u) for (let z = c.z0 + (u >> 1); z < c.z0 + c.b; z += u) { n++; if (Rg.get(x, y, z) === c.v) k++; } return k / n; };
  // pod půdorysem: mezera nad terénem a vnoření (bez vlastní kostky – terén z doby před stavbou)
  const foot = (c, before) => { let gap = 0, emb = 0; for (const s of before) { gap = Math.max(gap, c.y0 - s); emb = Math.max(emb, s - c.y0); } return { gap, emb }; };
  const surfs = (c) => { const a = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const x = c.x0 + (u >> 1) + Math.round(i * (c.b - u) / 2), z = c.z0 + (u >> 1) + Math.round(j * (c.b - u) / 2); a.push(top(x, z) + 1); } return a; };
  const out = {}; const cx = Math.round(p.x / VSc), cz = Math.round(p.z / VSc);
  // 1) kostka 2u na terénu 1,5 m před hráčem
  w.block = 2 * u; const h1 = hitAt(cx + 150, cz); const c1 = w.cubeAt(h1, B.cihla); const s1 = surfs(c1); w.place(h1, B.cihla); c1.v = B.cihla;
  out.c1 = { ...foot(c1, s1), full: full(c1), mode: c1.mode, b: c1.b };
  // 2) na ni nahoru, 3) do strany (+x), 4) větší kostka 4u nahoru na druhou
  const h2 = { x: c1.x0 + c1.b / 2, y: c1.y0 + c1.b - 1, z: c1.z0 + c1.b / 2, nx: 0, ny: 1, nz: 0 }; const c2 = w.cubeAt(h2, B.cihla); w.place(h2, B.cihla);
  const h3 = { x: c1.x0 + c1.b - 1, y: c1.y0 + c1.b / 2, z: c1.z0 + c1.b / 2, nx: 1, ny: 0, nz: 0 }; const c3 = w.cubeAt(h3, B.kamen); w.place(h3, B.kamen); c3.v = B.kamen;
  w.block = 4 * u; const h4 = { x: c2.x0 + 1, y: c2.y0 + c2.b - 1, z: c2.z0 + 1, nx: 0, ny: 1, nz: 0 }; const c4 = w.cubeAt(h4, B.prkna); w.place(h4, B.prkna); c4.v = B.prkna;
  out.stack = { c2: [c2.mode, c2.x0 - c1.x0, c2.y0 - c1.y0, c2.z0 - c1.z0], c3: [c3.mode, c3.x0 - c1.x0, c3.y0 - c1.y0, c3.z0 - c1.z0, full(c3)], c4: [c4.mode, c4.y0 - c2.y0, (c4.x0 - c2.x0) % c4.b, full(c4)] };
  // 5) řada na terénu: další kostka 2u o 1,2 hrany vedle první (mimo sousedku) drží patra první
  w.block = 2 * u; const h5 = hitAt(c1.x0 + c1.b / 2, c1.z0 - Math.round(1.6 * c1.b)); const c5 = w.cubeAt(h5, B.cihla); const s5 = surfs(c5); w.place(h5, B.cihla); c5.v = B.cihla;
  out.row = { mode: c5.mode, dy: (c5.y0 - c1.y0) % c1.b, dx: ((c5.x0 - c1.x0) % c1.b + c1.b) % c1.b, ...foot(c5, s5), full: full(c5) };
  // 6) svah: najdi v okolí 6 m místo s převýšením ≥ 25 cm na 48 cm a polož kostku 6u
  let best = null; for (let i = 0; i < 400 && !best; i++) { const x = cx + Math.round(Math.sin(i * 2.4) * (100 + i * 1.3)), z = cz + Math.round(Math.cos(i * 2.4) * (100 + i * 1.3)); const d = Math.abs(top(x + 48, z) - top(x, z)); if (d >= 25 && d < 60) { let lo = 1e9, hi = -1e9; for (let a = 0; a <= 48; a += 24) for (let b = 0; b <= 48; b += 24) { const t = top(x + a, z + b); lo = Math.min(lo, t); hi = Math.max(hi, t); } if (hi - lo < 60) best = [x, z, d]; } }   // svah, ne balvan (od 0.9.0 u startu leží kameny)
  if (best) { w.block = 6 * u; const h6 = hitAt(best[0], best[1]); const c6 = w.cubeAt(h6, B.kamen); const s6 = surfs(c6); w.place(h6, B.kamen); c6.v = B.kamen; out.slope = { d: best[2], ...foot(c6, s6), full: full(c6), b: c6.b, mode: c6.mode, top: c6.y0 + c6.b - Math.max(...s6) }; }
  // 7) překryv a hráč
  out.overlap = w.build.overlaps(c1.x0, c1.y0, c1.z0, c1.b);
  // hráč stojí na kostce c3 → kostka na její vršek by šla do hráče
  w.block = 2 * u; p.set((c3.x0 + c3.b / 2) * VSc, (c3.y0 + c3.b) * VSc, (c3.z0 + c3.b / 2) * VSc); const hp = { x: c3.x0 + 2, y: c3.y0 + c3.b - 1, z: c3.z0 + 2, nx: 0, ny: 1, nz: 0 }; out.onPlayer = w.cubeAt(hp, B.cihla).ok;
  out.saved = w.build.save().length; out.u = u;
  return out;
});
const t = R.t, u = t.u;
if (!(t.c1.full === 1 && t.c1.gap <= 0.25 * t.c1.b + u && t.c1.emb <= 0.85 * t.c1.b + u)) bad.push('kostka na terénu ' + JSON.stringify(t.c1));
if (JSON.stringify(t.stack.c2) !== JSON.stringify(['stack', 0, t.c1.b, 0])) bad.push('kostka nahoru ' + JSON.stringify(t.stack.c2));
if (!(t.stack.c3[0] === 'stack' && t.stack.c3[1] === t.c1.b && t.stack.c3[2] === 0 && t.stack.c3[3] === 0 && t.stack.c3[4] === 1)) bad.push('kostka do strany ' + JSON.stringify(t.stack.c3));
if (!(t.stack.c4[0] === 'stack' && t.stack.c4[1] === t.c1.b && t.stack.c4[3] === 1)) bad.push('větší kostka nahoru ' + JSON.stringify(t.stack.c4));
if (!(t.row.mode === 'row' && t.row.dy === 0 && t.row.dx === 0 && t.row.full === 1 && t.row.gap <= 0.25 * t.c1.b + u)) bad.push('řada na terénu ' + JSON.stringify(t.row));
if (!t.slope) bad.push('svah nenalezen'); else if (!(t.slope.full === 1 && t.slope.gap <= Math.max((t.slope.d > t.slope.b ? 0.4 : 0.25) * t.slope.b + u, t.slope.gap + t.slope.emb - 0.75 * t.slope.b + u) && t.slope.top >= u)) bad.push('kostka na svahu ' + JSON.stringify(t.slope));
if (!t.overlap) bad.push('překryv kostek nehlídán'); if (t.onPlayer) bad.push('kostka do hráče');
if (t.saved < 5) bad.push('uložené kostky ' + t.saved);
// 8) přepočet streamování: kostky musí zůstat i bez jemných chunků L0
const n0 = await page.evaluate(() => { const w = window.__vox.app.world; w.stream.dirtySel = true; return w.build.save().length; });
for (let k = 0; k < 3; k++) { await page.evaluate(() => window.__vox.step(1 / 30, 20)); await page.waitForTimeout(200); for (let i = 0; i < 300; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.stats().pending === 0; }); if (ok) break; await page.waitForTimeout(60); } }
R.resel = await page.evaluate((n0) => { const w = window.__vox.app.world; return { n0, n1: w.build.save().length, l0: w.lod.levels[0].chunks.size }; }, n0);
if (!(R.resel.n1 === R.resel.n0 && R.resel.n0 >= 5)) bad.push('kostky po přepočtu streamování ' + JSON.stringify(R.resel));
// 9) uložit, spustit svět znovu, porovnat
const before = await page.evaluate(async () => {
  const w = window.__vox.app.world, Rg = w.lod.ray, p = w.player.p;
  w.slots[3] = { k: 'block', v: window.__vox.B.mramor };   // změněný slot se musí vrátit
  const cubes = w.build.save(), cells = cubes.map(([x0, y0, z0, b]) => Rg.get(x0 + (b >> 1), y0 + (b >> 1), z0 + (b >> 1)));
  await w.save();
  return { cubes, cells, pl: [p.x, p.y, p.z], slot: JSON.stringify(w.slots[3]) };
});
await page.evaluate(() => { const a = window.__vox.app; a.startWorld('krajina', 4321); a.world.post.render = () => {}; });
for (let i = 0; i < 900; i++) { const ok = await page.evaluate(() => { const v = window.__vox, w = v.app.world; v.step(1 / 30, 2); return !!(w.spawned && w.stats().pending === 0); }); if (ok) break; await page.waitForTimeout(60); }
R.persist = await page.evaluate((b) => {
  const w = window.__vox.app.world, Rg = w.lod.ray, p = w.player.p, cubes = w.build.save();
  const cells = b.cubes.map(([x0, y0, z0, s]) => Rg.get(x0 + (s >> 1), y0 + (s >> 1), z0 + (s >> 1)));
  return { n0: b.cubes.length, n1: cubes.length, sameCubes: JSON.stringify(cubes) === JSON.stringify(b.cubes), cellsOk: cells.filter((c, i) => c === b.cells[i] && c > 0).length,
    loaded: !!w.loadedPlayer, dPl: +Math.hypot(p.x - b.pl[0], p.z - b.pl[2]).toFixed(2), slot: JSON.stringify(w.slots[3]) === b.slot };
}, before);
{ const q = R.persist; if (!(q.n1 === q.n0 && q.sameCubes && q.cellsOk === q.n0 && q.loaded && q.dPl < 0.5 && q.slot)) bad.push('uložení světa ' + JSON.stringify(q)); }
const pe = errs.filter((e) => /PAGEERROR/.test(e)); if (pe.length) bad.push(pe[0]);
console.log(JSON.stringify(R));
await browser.close(); srv.close();
if (bad.length) { console.log('FAIL ' + bad.join('; ')); process.exit(1); } else console.log('OK');
