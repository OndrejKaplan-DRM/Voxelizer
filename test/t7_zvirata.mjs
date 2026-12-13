// Zvířata: populace kolem hráče, na zemi, útěk před hráčem, připlížení v podřepu, spánek v noci, lov vlka, výbuch, úder, hejno ve vzduchu.
import { serve, open, snap } from './h.mjs';
import fs from 'fs';
fs.mkdirSync('test/out', { recursive: true });
const srv = await serve();
const { browser, page, errs } = await open();
const bad = [], R = {};
await page.evaluate(() => { window.__vox.app.hold = true; window.__vox.app.startWorld('krajina', 1234); });
for (let i = 0; i < 500; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.spawned && v.app.world.stats().pending === 0; }); if (ok) break; await page.waitForTimeout(120); }
// 40 s života (populace se doplní)
for (let i = 0; i < 20; i++) { await page.evaluate(() => window.__vox.step(1 / 30, 60)); await page.waitForTimeout(30); }
R.pop = await page.evaluate(() => { const A = window.__vox.app.world.animals; const c = {}; for (const a of A.list) c[a.sp] = (c[a.sp] || 0) + 1; return { c, st: A.stats() }; });
for (const k of ['srnec', 'vlk', 'zajic', 'havran']) if (!(R.pop.c[k] > 0)) bad.push('chybí ' + k);
R.ground = await page.evaluate(() => { const A = window.__vox.app.world.animals; let bad = 0, n = 0; for (const a of A.list) { if (a.s.bird || a.dead) continue; n++; const g = A.groundAt(a.x, a.z, a.y); if (g == null || Math.abs(g - a.y) > 0.25) bad++; } return { n, bad }; });
if (R.ground.bad > R.ground.n * 0.15) bad.push('zvířata mimo zem ' + JSON.stringify(R.ground));
R.air = await page.evaluate(() => { const A = window.__vox.app.world.animals; return A.list.filter((a) => a.s.bird && a.air && a.y > a.gy + 4).length; });
// scénáře na čistém stavu: zvířata do řady před hráče
const setup = (a) => page.evaluate((a) => {
  const w = window.__vox.app.world, A = w.animals, p = w.player; A.list.length = 0; A.spawnT = 1e9; w.sky.t = a.t ?? 0.4; p.crouch = !!a.crouch;
  const out = [];
  for (const [k, dx, dz, o] of a.list) { const x = p.p.x + dx, z = p.p.z + dz, y = A.groundAt(x, z); const q = A.add(k, x, y, z, 900 + out.length, 1); Object.assign(q, o || {}); out.push(q.id); }
  return out;
}, a);
const get = () => page.evaluate(() => { const w = window.__vox.app.world, p = w.player.p; return w.animals.list.map((a) => ({ id: a.id, sp: a.sp, st: a.st, dead: a.dead, d: +Math.hypot(a.x - p.x, a.z - p.z).toFixed(1), y: +a.y.toFixed(2) })); });
const step = (s) => page.evaluate((s) => window.__vox.step(1 / 30, Math.round(s * 30)), s);
// 1 útěk
await setup({ list: [['srnec', 8, 0, { hunger: 0, thirst: 0 }]] }); await step(3); R.flee = (await get())[0];
if (!(R.flee.d > 14)) bad.push('srnec neutekl ' + JSON.stringify(R.flee));
// 2 připlížení v podřepu (12 m)
await setup({ crouch: true, list: [['srnec', 12, 0, { hunger: 0, thirst: 0 }]] }); await step(2); R.sneak = (await get())[0];
if (R.sneak.st === 'flee') bad.push('srnec utíká i před plížícím se hráčem');
await page.evaluate(() => { window.__vox.app.world.player.crouch = false; });
// 3 noc: spánek
await setup({ t: 0.9, list: [['srnec', 30, 5, { tired: 0.7, hunger: 0, thirst: 0 }], ['zajic', 30, -5, { tired: 0.7, hunger: 0, thirst: 0 }], ['havran', 30, 0, { tired: 0.7 }]] }); await step(2); R.night = await get();
if (R.night.filter((a) => a.st === 'sleep').length < 2) bad.push('v noci nespí ' + JSON.stringify(R.night));
// 4 lov: hladový vlk a zajíc 40 m od hráče
await setup({ t: 0.9, list: [['vlk', 40, 0, { hunger: 0.95, tired: 0 }], ['zajic', 52, 0, { hunger: 0, thirst: 0, tired: 0 }]] });
let hunt = null; for (let i = 0; i < 12; i++) { await step(2.5); hunt = await get(); if (hunt.find((a) => a.sp === 'zajic')?.dead) break; }
R.hunt = hunt;
if (!hunt.find((a) => a.sp === 'zajic')?.dead) bad.push('vlk neulovil ' + JSON.stringify(hunt));
await step(3); R.eat = (await get()).find((a) => a.sp === 'vlk')?.st;
// 5 výbuch
await setup({ list: [['srnec', 30, 0, {}], ['srnec', 60, 0, { hunger: 0, thirst: 0 }]] });
await page.evaluate(() => { const w = window.__vox.app.world, a = w.animals.list[0]; w.animals.blast(a.x + 1, a.y, a.z, 2.9, 50); }); await step(1); R.blast = await get();
if (!R.blast[0].dead || R.blast[1].st !== 'flee') bad.push('výbuch ' + JSON.stringify(R.blast));
// 6 úder
await setup({ list: [['vlk', 2.5, 0, { hunger: 0, tired: 0 }]] });
R.hit = await page.evaluate(() => { const w = window.__vox.app.world, A = w.animals, a = A.list[0], c = w.camera.position; const d = { x: a.x - c.x, y: a.y + 0.5 - c.y, z: a.z - c.z }; const L = Math.hypot(d.x, d.y, d.z); d.x /= L; d.y /= L; d.z /= L; const q = A.pick(c, d, 5); if (q) { A.hit(q); A.hit(q); } return { picked: !!q, dead: a.dead }; });
if (!R.hit.picked || !R.hit.dead) bad.push('úder ' + JSON.stringify(R.hit));
// snímek: přehlídka před kamerou
await setup({ list: [['srnec', 5, -1.6, { hunger: 0, thirst: 0, tired: 0 }], ['srnec', 6.5, 0.2, { hunger: 0.9, thirst: 0, tired: 0 }], ['vlk', 5, 1.8, { hunger: 0, tired: 0 }], ['zajic', 3.5, 0.6, { hunger: 0, thirst: 0, tired: 0 }], ['havran', 3.2, -0.6, { tired: 0 }], ['havran', 3.4, -0.9, { tired: 0 }]] });
await page.evaluate(() => { const w = window.__vox.app.world, p = w.player; p.yaw = -Math.PI / 2; p.pitch = -0.2; for (const a of w.animals.list) { a.yaw = (a.id % 2 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.6; a.spd = 0; a.st = 'graze'; a.tm = 30; a.look = a.sp === 'srnec' ? 1 : 0; } window.__vox.step(1 / 30, 2); });
await page.evaluate(() => { for (const a of window.__vox.app.world.animals.list) { a.st = a.sp === 'srnec' && a.hunger > 0.5 ? 'graze' : 'wander'; a.pause = 99; } window.__vox.step(1 / 30, 1); });
await snap(page, 'test/out/zvirata.png');
R.ms = await page.evaluate(() => { const w = window.__vox.app.world, A = w.animals; A.list.length = 0; A.spawnT = 0; for (let i = 0; i < 30; i++) window.__vox.step(1 / 30, 1); for (let i = 0; i < 60; i++) { A.spawnT = 0; window.__vox.step(1 / 30, 1); } const t0 = performance.now(); for (let i = 0; i < 60; i++) A.update(1 / 30); return { n: A.list.length, msPerFrame: +((performance.now() - t0) / 60).toFixed(2) }; });
if (R.ms.msPerFrame > 3) bad.push('zvířata stojí ' + R.ms.msPerFrame + ' ms/snímek');
const E = errs.filter((e) => !e.includes('ReadPixels') && !e.includes('GPU stall')); if (E.length) bad.push('chyby: ' + E.slice(0, 3).join(' | '));
console.log(JSON.stringify(R));
console.log(bad.length ? 'FAIL ' + bad.join(' | ') : 'OK');
await browser.close(); srv.close(); process.exit(bad.length ? 1 : 0);
