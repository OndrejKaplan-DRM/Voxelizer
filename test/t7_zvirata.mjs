// Zvířata (8 druhů): populace kolem hráče, na zemi, útěk před hráčem, připlížení v podřepu, spánek v noci, lov vlka, výbuch, úder, hejno ve vzduchu.
import { serve, open, snap } from './h.mjs';
import fs from 'fs';
fs.mkdirSync('test/out', { recursive: true });
const srv = await serve();
const { browser, page, errs } = await open();
const bad = [], R = {};
await page.evaluate(() => { window.__vox.app.hold = true; window.__vox.app.startWorld('krajina', 1234); });
for (let i = 0; i < 500; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.spawned && v.app.world.stats().pending === 0; }); if (ok) break; await page.waitForTimeout(120); }
// 40 s života (populace se doplní); druh se počítá, když se během té doby v okolí objevil – zajíc na útěku
// může za 40 s doběhnout za hranici 170 m (od 0.10.0 ho nezastaví „schody“ hrubého detailu) a pak se teprve doplní
const seen = {};
for (let i = 0; i < 20; i++) { await page.evaluate(() => window.__vox.step(1 / 30, 60)); await page.waitForTimeout(30); for (const k of await page.evaluate(() => window.__vox.app.world.animals.list.map((a) => a.sp))) seen[k] = 1; }
R.pop = await page.evaluate(() => { const A = window.__vox.app.world.animals; const c = {}; for (const a of A.list) c[a.sp] = (c[a.sp] || 0) + 1; return { c, st: A.stats() }; });
R.seen = Object.keys(seen).sort().join(',');
for (const k of ['srnec', 'vlk', 'zajic', 'havran', 'liska', 'divocak']) if (!seen[k]) bad.push('chybí ' + k);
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

// 7 liška loví zajíce za soumraku
await setup({ t: 0.25, list: [['liska', 40, 0, { hunger: 0.95, tired: 0 }], ['zajic', 50, 0, { hunger: 0, thirst: 0, tired: 0, stam: 2 }]] });
let fox = null; for (let i = 0; i < 12; i++) { await step(2.5); fox = await get(); if (fox.find((a) => a.sp === 'zajic')?.dead) break; }
R.fox = fox; if (!fox.find((a) => a.sp === 'zajic')?.dead) bad.push('liška neulovila ' + JSON.stringify(fox));
// 8 divočák s mládětem zaútočí na hráče a zraní ho
await page.evaluate(() => { const p = window.__vox.app.world.player; p.hp = 100; p.dead = false; });
// směr s rovným přístupem (bez schodu mezi divočákem a hráčem – přes 1,3 m vysoký schod by jen dorážel do svahu)
const bdir = await page.evaluate(() => { const w = window.__vox.app.world, A = w.animals, p = w.player.p;
  for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8, c = Math.cos(a), s = Math.sin(a); let ok = true;
    for (let r = 0.5; r <= 7.5 && ok; r += 0.5) { const x = p.x + c * r, z = p.z + s * r, g = A.groundAt(x, z, p.y); if (g == null || Math.abs(g - p.y) > 0.35 || A.wet(x, g, z)) ok = false; }
    if (ok) return a; }
  return 0; });
R.boarDir = +bdir.toFixed(2);
const rot = (dx, dz) => [dx * Math.cos(bdir) - dz * Math.sin(bdir), dx * Math.sin(bdir) + dz * Math.cos(bdir)];
await setup({ list: [['divocak', ...rot(5, 0), { hunger: 0, thirst: 0, tired: 0 }], ['divocak', ...rot(7, 1), { hunger: 0, thirst: 0, tired: 0, age: 0.3 }]] });
await page.evaluate(() => { const A = window.__vox.app.world.animals; A.list[1].herd = A.list[0].herd; });
let hp0 = 100, boar = null; for (let i = 0; i < 16; i++) { await step(0.5); boar = await page.evaluate(() => { const w = window.__vox.app.world; const a = w.animals.list[0], p = w.player.p; return { hp: w.player.hp, charges: w.animals.charges || 0, st: a.st, d: +Math.hypot(a.x - p.x, a.z - p.z).toFixed(2), dy: +(p.y - a.y).toFixed(2) }; }); if (boar.charges) break; }
R.boar = boar; if (!(boar.charges === 1 && boar.hp < hp0 && boar.hp > 60)) bad.push('divočák nezaútočil ' + JSON.stringify(boar));
await page.evaluate(() => { const p = window.__vox.app.world.player; p.hp = 100; p.dead = false; });
// 9 rozmnožování: dva syté dospělé srnce s odpočtem na nule
await setup({ list: [['srnec', 30, 0, { hunger: 0, thirst: 0, tired: 0, breed: 0.01 }], ['srnec', 31, 1, { hunger: 0, thirst: 0, tired: 0, breed: 500 }]] });
await step(0.5); R.birth = await page.evaluate(() => { const A = window.__vox.app.world.animals; return { n: A.list.length, young: A.list.filter((a) => a.age < 1).length, mom: A.list.some((a) => a.mom) }; });
if (!(R.birth.young === 1 && R.birth.mom)) bad.push('nerodí se ' + JSON.stringify(R.birth));
// 10 kachny: na vodě plavou po hladině, před hráčem odletí a vrátí se na vodu
R.water = await page.evaluate(() => { const w = window.__vox.app.world, A = w.animals, p = w.player.p; for (let r = 10; r < 160; r += 6) for (let i = 0; i < 24; i++) { const an = i / 24 * Math.PI * 2, x = p.x + Math.sin(an) * r, z = p.z + Math.cos(an) * r; if (A.onWater(x, z) && A.onWater(x + 3, z) && A.onWater(x - 3, z) && A.onWater(x, z + 3) && A.onWater(x, z - 3)) return [x - p.x, z - p.z]; } return null; });
if (R.water) {
  const home = await page.evaluate(() => window.__vox.app.world.player.p.toArray());
  await page.evaluate((wp) => { const w = window.__vox.app.world, A = w.animals; A.list.length = 0; A.spawnT = 1e9; w.sky.t = 0.4; const p = w.player.p; for (let i = 0; i < 3; i++) A.add('kachna', p.x + wp[0] + i * 0.5, A.lvl(p.x + wp[0] + i * 0.5, p.z + wp[1]) - 0.03, p.z + wp[1], 950, 1); }, R.water);
  await step(4);
  R.swim = await page.evaluate(() => { const A = window.__vox.app.world.animals; return A.list.map((a) => ({ st: a.st, dy: +(a.y - A.lvl(a.x, a.z)).toFixed(2), air: a.air })); });
  if (R.swim.some((d) => d.air || Math.abs(d.dy) > 0.1)) bad.push('kachny neplavou ' + JSON.stringify(R.swim));
  await page.evaluate(() => { const w = window.__vox.app.world, a = w.animals.list[0]; w.player.p.set(a.x + 3, a.y + 0.2, a.z); w.player.fly = true; w.player.v.set(0, 0, 0); });
  await step(1); R.duckFlee = await page.evaluate(() => window.__vox.app.world.animals.list.map((a) => a.air));
  if (!R.duckFlee.some(Boolean)) bad.push('kachny neodletěly');
  await page.evaluate(() => { const w = window.__vox.app.world, a = w.animals.list[0]; w.player.p.x += 60; });
  await step(25); R.duckBack = await page.evaluate(() => { const A = window.__vox.app.world.animals; return A.list.map((a) => ({ air: a.air, wet: A.onWater(a.x, a.z), dy: +(a.y - A.lvl(a.x, a.z)).toFixed(2) })); });
  if (!R.duckBack.some((d) => !d.air && d.wet)) bad.push('kachny se nevrátily na vodu ' + JSON.stringify(R.duckBack));
  await page.evaluate((h) => { const w = window.__vox.app.world; w.player.p.fromArray(h); w.player.fly = false; w.player.v.set(0, 0, 0); }, home);
  await step(1);
} else R.swim = 'bez vody v okolí';
// snímek: přehlídka před kamerou
await setup({ list: [['srnec', 5, -1.6, { hunger: 0, thirst: 0, tired: 0 }], ['srnec', 6.5, 0.2, { hunger: 0.9, thirst: 0, tired: 0 }], ['vlk', 5, 1.8, { hunger: 0, tired: 0 }], ['zajic', 3.5, 0.6, { hunger: 0, thirst: 0, tired: 0 }], ['havran', 3.2, -0.6, { tired: 0 }], ['havran', 3.4, -0.9, { tired: 0 }], ['liska', 4.2, -2.6, { hunger: 0, tired: 0 }], ['divocak', 7.5, 2.4, { hunger: 0, thirst: 0, tired: 0 }]] });
await page.evaluate(() => { const w = window.__vox.app.world, p = w.player; p.yaw = -Math.PI / 2; p.pitch = -0.2; for (const a of w.animals.list) { a.yaw = (a.id % 2 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.6; a.spd = 0; a.st = 'graze'; a.tm = 30; a.look = a.sp === 'srnec' ? 1 : 0; } window.__vox.step(1 / 30, 2); });
await page.evaluate(() => { for (const a of window.__vox.app.world.animals.list) { a.st = a.sp === 'srnec' && a.hunger > 0.5 ? 'graze' : 'wander'; a.pause = 99; } window.__vox.step(1 / 30, 1); });
await snap(page, 'test/out/zvirata.png');
R.ms = await page.evaluate(() => { const w = window.__vox.app.world, A = w.animals; A.list.length = 0; A.spawnT = 0; for (let i = 0; i < 30; i++) window.__vox.step(1 / 30, 1); for (let i = 0; i < 60; i++) { A.spawnT = 0; window.__vox.step(1 / 30, 1); } const t0 = performance.now(); for (let i = 0; i < 60; i++) A.update(1 / 30); return { n: A.list.length, msPerFrame: +((performance.now() - t0) / 60).toFixed(2) }; });
if (R.ms.msPerFrame > 3) bad.push('zvířata stojí ' + R.ms.msPerFrame + ' ms/snímek');
const E = errs.filter((e) => !e.includes('ReadPixels') && !e.includes('GPU stall')); if (E.length) bad.push('chyby: ' + E.slice(0, 3).join(' | '));
console.log(JSON.stringify(R));
console.log(bad.length ? 'FAIL ' + bad.join(' | ') : 'OK');
await browser.close(); srv.close(); process.exit(bad.length ? 1 : 0);
