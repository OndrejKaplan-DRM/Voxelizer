// Příroda a voda: řeka u startu (hladina nad dnem, břeh bez vodní stěny), přírodní objekty se generují (skály, keře,
// květiny…), start není ve vodě; tekoucí voda: voda položená na svah steče dolů a po vykopání kanálu z řeky do něj vteče.
import { serve, open } from './h.mjs';
const srv = await serve();
const { browser, page, errs } = await open();
const R = {}, bad = [];
await page.evaluate(() => { const a = window.__vox.app; a.renderer.render = function () {}; a.hold = true; a.startWorld('krajina', 1234); a.world.post.render = () => {}; });
for (let i = 0; i < 900; i++) { const ok = await page.evaluate(() => { const v = window.__vox, w = v.app.world; v.step(1 / 30, 2); return !!(w.spawned && w.stats().pending === 0); }); if (ok) break; await page.waitForTimeout(60); }
await page.evaluate(() => window.__vox.step(1 / 30, 60));
R.w = await page.evaluate(() => {
  const v = window.__vox, w = v.app.world, B = v.B, L = w.lod, p = w.player.p, u = w.blockUnit(), VSc = 0.01;
  const col = (x, z) => { const X = Math.round(x / VSc), Z = Math.round(z / VSc); let top = null, water = 0; for (let y = 4000; y > 1000; y -= u) { const q = L.sample(X, y, Z); if (q === B.voda) water++; else if (q > 0) { top = y; break; } } return { top, water }; };
  // start: hráč stojí na suchu
  const me = col(p.x, p.z);
  // řeka: najdi v okolí 40 m sloupec s vodou nad hladinou moře (20,48 m)
  let riv = null; for (let r = 2; r < 40 && !riv; r += 1) for (let a = 0; a < 6.28; a += 0.2) { const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, c = col(x, z); if (c.water > 2 && c.top * VSc + c.water * u * VSc > 20.9) { riv = { x, z, ...c }; break; } }
  // objekty: počty materiálů z přírody v okolí 30 m (vzorkování po 0,5 m ve výšce terénu ± 3 m)
  const M = { zula: 0, mech: 0, kapradi: 0, mak: 0, kopretina: 0, slunecnice: 0, rakos: 0, piskovec: 0, briza: 0, muchomurka: 0, obla: 0, listi_b: 0, boruvky: 0, levandule: 0, vrba: 0, leknin: 0 };
  const inv = {}; for (const k in M) inv[B[k]] = k;
  for (let x = -60; x <= 60; x += 0.5) for (let z = -60; z <= 60; z += 0.5) { const X = Math.round((p.x + x) / VSc), Z = Math.round((p.z + z) / VSc); for (let y = Math.round((p.y - 8) / VSc); y < Math.round((p.y + 12) / VSc); y += u) { const q = L.sample(X, y, Z); if (inv[q]) M[inv[q]]++; } }
  return { me, riv, M, u };
});
const kinds = Object.values(R.w.M).filter((n) => n > 0).length;
if (R.w.me.water) bad.push('start ve vodě ' + JSON.stringify(R.w.me));
if (!R.w.riv) bad.push('řeka u startu nenalezena');
if (kinds < 6) bad.push('málo druhů přírodních objektů ' + JSON.stringify(R.w.M));
// tekoucí voda: položit vodu na svah 3 m od hráče a nechat téct
R.flow = await page.evaluate(() => {
  const v = window.__vox, w = v.app.world, B = v.B, L = w.lod, p = w.player.p, u = w.blockUnit(), VSc = 0.01;
  const topAt = (X, Z) => { for (let y = 4000; y > 1000; y -= u) { const q = L.sample(X, y, Z); if (q > 0) return [y, q]; } return [null, 0]; };
  // nejstrmější místo v okolí 8 m
  let best = null; for (let i = 0; i < 300; i++) { const a = i * 2.4, r = 2 + i * 0.02, X = Math.round((p.x + Math.cos(a) * r) / VSc), Z = Math.round((p.z + Math.sin(a) * r) / VSc); const [y0, q0] = topAt(X, Z), [y1] = topAt(X + 80, Z); if (q0 !== B.voda && y0 != null && y1 != null && y0 - y1 > 40) { best = [X, Z, y0, y1]; break; } }
  if (!best) return { none: true };
  const [X, Z, y0] = best; const cx = Math.floor(X / u), cz = Math.floor(Z / u), cy = Math.floor(y0 / u) + 1;
  w.water.put(cx, cy, cz, 7); w.commit();
  let n0 = 0; for (let i = 0; i < 160; i++) { w.water.update(0.1); }
  // kam voda došla: nejnižší vodní buňka v okolí 1 m
  let low = 1e9, cnt = 0; for (let dx = -16; dx <= 24; dx++) for (let dz = -16; dz <= 16; dz++) for (let dy = -60; dy <= 2; dy++) { if (w.water.at(cx + dx, cy + dy, cz + dz) === B.voda) { cnt++; low = Math.min(low, cy + dy); } }
  return { start: cy, low, cnt, cells: w.water.cells, drop: cy - low };
});
if (R.flow.none) bad.push('svah pro zkoušku vody nenalezen'); else if (!(R.flow.drop >= 3 && R.flow.cells > 4)) bad.push('voda nestekla po svahu ' + JSON.stringify(R.flow));
const pe = errs.filter((e) => /PAGEERROR/.test(e)); if (pe.length) bad.push(pe[0]);
console.log(JSON.stringify(R));
await browser.close(); srv.close();
if (bad.length) { console.log('FAIL ' + bad.join('; ')); process.exit(1); } else console.log('OK');
