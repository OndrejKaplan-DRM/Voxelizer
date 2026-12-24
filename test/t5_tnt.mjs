// Výbuch TNT podle fyziky (src/fx/blast.js): kráter, stromy, hráč (přetlak, odhození, zranění, smrt), řetězení, rychlost.
// SC=a: 50 kg na ploše, hráč 25 m; SC=b: 3 200 kg v lese, hráč 90 m, 50 kg 6 m od ní (přenos), 400 kg 30 m (odhozena);
// SC=c: 400 kg, hráč 15 m (smrt). Bez SC běží všechny tři.
import { serve, open, snap } from './h.mjs';
import fs from 'fs';
import { blastInfo, overpressure } from '../src/fx/blast.js';
const BOOST = 10;   // tnt.js: účinná hmota = kg × 10 (Ondrova volba)
const X = (kg) => blastInfo(kg * BOOST, 1);
fs.mkdirSync('test/out', { recursive: true });
const srv = await serve();
const bad = [], R = {};
const which = process.env.SC ? [process.env.SC] : ['a', 'b', 'c'];
const step = (page, s, fps = 30) => page.evaluate(([s, fps]) => window.__vox.step(1 / fps, Math.round(s * fps)), [s, fps]);
async function world(page, type, seed) {
  await page.evaluate(([t, s]) => { window.__vox.app.hold = true; window.__vox.app.startWorld(t, s); }, [type, seed]);
  for (let i = 0; i < 500; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.spawned && v.app.world.stats().pending === 0; }); if (ok) break; await page.waitForTimeout(120); }
}
async function settle(page, n = 120) { for (let i = 0; i < n; i++) { const ok = await page.evaluate(() => { window.__vox.step(1 / 30, 2); return window.__vox.app.world.stats().pending === 0; }); if (ok && i > 3) break; await page.waitForTimeout(100); } }
// nálož do vzdálenosti dx od hráče (po ose x), na povrch
const place = (page, dx, dz, kg, fuse) => page.evaluate(([dx, dz, kg, fuse]) => {
  const w = window.__vox.app.world, p = w.player, x = p.p.x + dx, z = p.p.z + dz, y = w.animals.groundAt(x, z);
  return w.blasts.place(x, y, z, kg, fuse, 0) && { x, y, z };
}, [dx, dz, kg, fuse]);
const depth = (page, c) => page.evaluate((c) => { const w = window.__vox.app.world, WATER = window.__vox.B.voda; let d = 0; while (d < 800 && (w.lod.sample(Math.floor(c.x / 0.01), Math.floor(c.y / 0.01) - d, Math.floor(c.z / 0.01)) <= 0 || w.lod.sample(Math.floor(c.x / 0.01), Math.floor(c.y / 0.01) - d, Math.floor(c.z / 0.01)) === WATER)) d++; return d * 0.01; }, c);
// vzorek „stromovitých“ voxelů v mezikruží (nad zemí 2–12 m)
const woods = (page, c, r0, r1) => page.evaluate(([c, r0, r1]) => { const w = window.__vox.app.world, A = w.animals; let n = 0, m = 0; for (let i = 0; i < 1500; i++) { const a = (i * 2.399) % 6.283, r = r0 + (r1 - r0) * ((i * 0.618) % 1), x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, g = A.groundAt(x, z) ?? c.y; for (let h = 2; h < 12; h += 1) { m++; if (w.lod.sample(Math.floor(x / 0.01), Math.floor((g + h) / 0.01), Math.floor(z / 0.01)) > 0) n++; } } return n / m; }, [c, r0, r1]);
const E = (errs) => errs.filter((e) => !e.includes('ReadPixels') && !e.includes('GPU stall'));

if (which.includes('a')) {
  const { browser, page, errs } = await open();
  await world(page, 'plocha', 77);
  const c = await place(page, 25, 0, 50, 10);
  await page.evaluate(() => { const p = window.__vox.app.world.player; p.yaw = -Math.PI / 2; p.pitch = 0.1; });
  await step(page, 9.9); await snap(page, 'test/out/tnt_a_fuse.png');
  const t0 = Date.now(); await step(page, 0.15, 60); R.a_ms = Date.now() - t0;
  await snap(page, 'test/out/tnt_a_0.png');
  await step(page, 0.4, 60); await snap(page, 'test/out/tnt_a_1.png');
  await step(page, 3); await snap(page, 'test/out/tnt_a_2.png');
  await step(page, 12); await snap(page, 'test/out/tnt_a_3.png');
  await settle(page);
  R.a = await page.evaluate(() => { const w = window.__vox.app.world; return { ...w.stats().blast, hp: w.player.hp, crater: w.lastCraterMs }; });
  R.a.depth = await depth(page, c);
  { const D = X(50).crater.depth, P = overpressure(25 / X(50).k); R.a.expect = { D: +D.toFixed(2), P: +P.toFixed(0) };
  if (!(R.a.depth > D * 0.6 && R.a.depth < D * 1.4)) bad.push('a: hloubka kráteru ' + R.a.depth + ' (fyzika ' + D.toFixed(2) + ' m)');
  if (!(R.a.P > P * 0.8 && R.a.P < P * 1.25)) bad.push('a: přetlak u hráče ' + R.a.P + ' (fyzika ' + P.toFixed(0) + ')'); }
  await page.evaluate(([x, y, z]) => { const p = window.__vox.app.world.player; p.fly = true; p.p.set(x - 6, y + 5, z); p.pitch = -0.7; }, [c.x, c.y, c.z]);
  await settle(page); await snap(page, 'test/out/tnt_a_top.png');
  if (E(errs).length) bad.push('a: ' + E(errs).slice(0, 2).join(' | '));
  await browser.close();
}
if (which.includes('b')) {
  const { browser, page, errs } = await open();
  await world(page, 'krajina', 1234);
  // místo pro nálož: suchá zem (nad hladinou) s nejhustším lesem v mezikruží 12–40 m, 90 m od hráče
  let best = null;
  for (let k = 0; k < 12; k++) {
    const a = k * Math.PI / 6, dx = Math.cos(a) * 90, dz = Math.sin(a) * 90;
    const q = await page.evaluate(([dx, dz]) => { const w = window.__vox.app.world, p = w.player, x = p.p.x + dx, z = p.p.z + dz; return { x, z, y: w.animals.groundAt(x, z) }; }, [dx, dz]);
    if (!(q.y > 20.48 + 2)) continue;
    const f = await woods(page, q, 12, 40); if (!best || f > best.f) best = { dx, dz, f };
  }
  if (!best) { bad.push('b: nenašla jsem suché místo'); best = { dx: 90, dz: 0 }; }
  const ux = best.dx / 90, uz = best.dz / 90;
  const c = await place(page, best.dx, best.dz, 3200, 3);
  // 50 kg 6 m za ní (přenos), 400 kg 30 m bokem (odhozena, ohnivá koule ji zapálí nebo utrhne šňůru)
  const c2 = await place(page, best.dx + ux * 6, best.dz + uz * 6, 50, 30), c3 = await place(page, best.dx - uz * 30, best.dz + ux * 30, 400, 30);
  await page.evaluate(([ux, uz]) => { const p = window.__vox.app.world.player; p.yaw = Math.atan2(-ux, -uz); p.pitch = 0.12; p.fly = true; p.p.y += 14; }, [ux, uz]);
  await settle(page, 40);
  R.b_before = { near: await woods(page, c, 12, 40), mid: await woods(page, c, 40, 70), far: await woods(page, c, 70, 110) };
  await step(page, 2.95);
  const t0 = Date.now(); await step(page, 0.05, 60); R.b_ms = Date.now() - t0;
  await snap(page, 'test/out/tnt_b_0.png');
  // mezi snímky krátké kroky s čekáním, ať workery stihnou přegenerovat zasažené chunky jako ve skutečné hře
  const live = async (dt) => { for (let t = 0; t < dt - 1e-6; t += 1 / 15) { await step(page, Math.min(1 / 15, dt - t), 30); await page.waitForTimeout(25); } };
  for (const [dt, f] of [[0.25, 1], [1.2, 2], [4, 3], [12, 4], [25, 5]]) { await live(dt); await snap(page, `test/out/tnt_b_${f}.png`); }
  await settle(page, 200);
  R.b = await page.evaluate(() => { const w = window.__vox.app.world; return { ...w.stats().blast, hp: w.player.hp, dead: w.player.dead, crater: w.lastCraterMs, ops: w.lod.ops.length, charges: w.blasts.charges.map((q) => q.kg + ':' + q.st) }; });
  R.b.depth = await depth(page, c);
  R.b_after = { near: await woods(page, c, 12, 40), mid: await woods(page, c, 40, 70), far: await woods(page, c, 70, 110) };
  if (R.b.ops < 2) bad.push('b: druhá nálož (6 m) se nepřenesla ' + JSON.stringify(R.b));
  { const D = X(3200).crater.depth; if (!(R.b.depth > D * 0.6 && R.b.depth < D * 1.4)) bad.push('b: hloubka kráteru ' + R.b.depth + ' (fyzika ' + D.toFixed(2) + ' m)'); }
  if (R.b_before.near > 0.02 && R.b_after.near > R.b_before.near * 0.3) bad.push('b: stromy do 40 m zůstaly ' + JSON.stringify([R.b_before, R.b_after]));
  await page.evaluate(([x, y, z]) => { const p = window.__vox.app.world.player; p.fly = true; p.dead = false; p.p.set(x - 45, y + 30, z - 10); p.yaw = -Math.PI / 2 + 0.2; p.pitch = -0.45; }, [c.x, c.y, c.z]);
  await settle(page, 200); await snap(page, 'test/out/tnt_b_top.png');
  if (E(errs).length) bad.push('b: ' + E(errs).slice(0, 2).join(' | '));
  await browser.close();
}
if (which.includes('c')) {
  const { browser, page, errs } = await open();
  await world(page, 'plocha', 5);
  await place(page, 15, 0, 400, 2);
  await step(page, 3);
  R.c = await page.evaluate(() => { const w = window.__vox.app.world; return { ...w.stats().blast, hp: w.player.hp, dead: w.player.dead }; });
  if (!R.c.dead) bad.push('c: hráč 15 m od 400 kg přežil ' + JSON.stringify(R.c));
  if (E(errs).length) bad.push('c: ' + E(errs).slice(0, 2).join(' | '));
  await browser.close();
}
console.log(JSON.stringify(R));
console.log(bad.length ? 'FAIL ' + bad.join(' | ') : 'OK');
srv.close(); process.exit(bad.length ? 1 : 0);
