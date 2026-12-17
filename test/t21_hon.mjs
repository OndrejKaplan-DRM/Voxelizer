// Hon na Nafoukance: aréna a kolize, ničení podle odolnosti (bedna < cihla < beton, žula nezničitelná), stínění hráče
// za překážkou, útěk Nafoukance před bombou (BFS s mapou nebezpečí), prasknutí zblízka, falešný slib → obrácené ovládání,
// power-up síla, billboard, prohra (manipulace 100 %), výhra, restart, menu, rozpočty kreslení a čas CPU, bez chyb stránky.
import { serve, open } from './h.mjs';
import fs from 'fs';
fs.mkdirSync('test/out', { recursive: true });
const srv = await serve(); const { browser, page, errs } = await open();
const bad = [], R = {};
await page.evaluate(() => { window.__vox.app.hold = true; window.__vox.app.startWorld('krajina', 1234); });
for (let i = 0; i < 500; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.spawned && v.app.world.stats().pending === 0; }); if (ok) break; await page.waitForTimeout(100); }
// 1 start: aréna, Nafoukanci, HUD, postavička, kolize
R.start = await page.evaluate(() => {
  const w = window.__vox.app.world; w.startHunt(1); const H = w.hunt, A = H.arena;
  const hud = getComputedStyle(document.querySelector('#huntHud')).display, cross = getComputedStyle(document.querySelector('#cross')).display;
  return { N: A.N, kinds: [1, 2, 3, 4, 5, 6].map((t) => A.count(t)), leaders: H.leaders.list.length, hud, cross, avatar: H.avatar.g.visible };
});
if (!(R.start.leaders === 2 && R.start.kinds[1] > 20 && R.start.kinds[0] > 20)) bad.push('aréna ' + JSON.stringify(R.start));
if (R.start.hud !== 'block' || R.start.cross !== 'none' || !R.start.avatar) bad.push('HUD/kamera ' + JSON.stringify(R.start));
const step = (s, n = 30) => page.evaluate(([s, n]) => window.__vox.step(s / n, n), [s, n]);
await step(1, 20);
// kolize: hráč jde 2 s proti bedně a do její buňky nevleze
R.wall = await page.evaluate(() => {
  const w = window.__vox.app.world, H = w.hunt, A = H.arena, pl = w.player, N = A.N;
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    if (A.G[A.idx(i, j)] !== 0 || A.G[A.idx(i + 1, j)] !== 2) continue;
    const [x, z] = A.center(i, j); pl.p.set(x, A.ground(x, z) + 0.05, z); pl.v.set(0, 0, 0); pl.yaw = -Math.PI / 2;   // dopředu = +x
    for (let k = 0; k < 120; k++) pl.update(1 / 60, { keys: { fwd: true } });
    const [ci] = A.cell(pl.p.x, pl.p.z); return { i, j, ci, x: +(pl.p.x - x).toFixed(2) };
  }
  return null;
});
if (!R.wall || R.wall.ci !== R.wall.i) bad.push('hráč prošel bednou ' + JSON.stringify(R.wall));
// 5 Nafoukanec před bombou uteče a přežije; bomba přímo u něj ho propíchne
R.dodge = await page.evaluate(async () => {
  const v = window.__vox, w = v.app.world, H = w.hunt, A = H.arena, pl = w.player, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const L = H.leaders.alive()[0], [px, pz] = A.center(1, 1); pl.p.set(px - 40, A.ground(px - 40, pz) + 0.1, pz);   // hráč daleko (Nafoukanec před ním neutíká)
  // volné pole 11 × 11 uprostřed arény s několika pomníky na kryt; Nafoukanec doprostřed, bomba vedle něj
  const N = A.N, c = N >> 1; for (let j = c - 5; j <= c + 5; j++) for (let i = c - 5; i <= c + 5; i++) { if (!A.inside(i, j)) continue; const k = A.idx(i, j); if (A.G[k] >= 1 && A.G[k] <= 4) A.hide(k); A.G[k] = 0; }
  for (const [i, j] of [[c + 3, c + 1], [c - 3, c - 1], [c + 1, c - 3], [c - 1, c + 3]]) { const k = A.idx(i, j); A.G[k] = 1; A.place(k); A.instance(k); } A.mesh[1].instanceMatrix.needsUpdate = true;
  const [lx, lz] = A.center(c, c); L.x = lx; L.z = lz; L.i = c; L.j = c; L.path = []; L.st = 'wander'; L.tm = 0;
  for (const q of H.leaders.alive()) if (q !== L) { const [qx, qz] = A.center(1, N - 2); q.x = qx; q.z = qz; q.i = 1; q.j = N - 2; q.path = []; }
  v.step(1 / 30, 2);
  const b = H.place(c + 1, c, 1, 2.8, false); const t0 = { i: L.i, j: L.j };
  for (let k = 0; k < 20; k++) { v.step(1 / 30, 1); await wait(5); }
  const st = L.st, plan = L.path.length;
  for (let k = 0; k < 120; k++) { v.step(1 / 30, 1); await wait(5); }
  const survived = !L.pop && !L.dead, moved = Math.abs(L.i - t0.i) + Math.abs(L.j - t0.j);
  // propíchnout druhého: bomba s krátkou rozbuškou v sousední buňce
  const L2 = H.leaders.alive().find((q) => q !== L) || L, nb2 = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([a, b]) => A.free(L2.i + a, L2.j + b));
  const m0 = H.meter, s0 = H.score; let popped = null;
  if (nb2) { H.place(L2.i + nb2[0], L2.j + nb2[1], 1, 0.02, false); for (let k = 0; k < 15; k++) { v.step(1 / 30, 1); await wait(5); } popped = !!L2.pop; }
  return { st, plan, survived, moved, popped, dMeter: +(H.meter - m0).toFixed(1), dScore: H.score - s0, alive: H.leaders.alive().length };
});
if (!R.dodge.skip) {
  if (R.dodge.st !== 'dodge' || !R.dodge.survived || !(R.dodge.moved >= 1)) bad.push('Nafoukanec neuhnul bombě ' + JSON.stringify(R.dodge));
  if (R.dodge.popped !== true || !(R.dodge.dScore >= 500)) bad.push('Nafoukanec u bomby nepraskl ' + JSON.stringify(R.dodge));
}
await page.evaluate(() => { const w = window.__vox.app.world; w.startHunt(1, true); for (const L of w.hunt.leaders.list) { const [x, z] = w.hunt.arena.center(w.hunt.arena.N - 2, w.hunt.arena.N - 2); } });
// Nafoukance odvést do rohu (pokusy s bombami je nesmí propíchnout)
await page.evaluate(() => { const w = window.__vox.app.world, H = w.hunt, A = H.arena; H.leaders.list.forEach((L, n) => { const [x, z] = A.center(n ? 1 : A.N - 2, A.N - 2); L.x = x; L.z = z; L.i = n ? 1 : A.N - 2; L.j = A.N - 2; L.path = []; L.inv = 999; }); });
// 2 odolnost: bomba v buňce s bednou, cihlou a betonem ve vzdálenosti 2 buněk (bez stínění) → bedna a cihla pryč, beton stojí
R.resist = await page.evaluate(async () => {
  const v = window.__vox, w = v.app.world, H = w.hunt, A = H.arena, N = A.N, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // vlastní pokusné pole: vyčistit řádek a postavit vzorek (zápis do mřížky + instance)
  const j = N - 3, i0 = 3; for (let i = i0 - 1; i <= i0 + 6; i++) for (const jj of [j - 1, j, j + 1]) { const k = A.idx(i, jj); if (A.G[k] >= 1 && A.G[k] <= 4) A.hide(k); A.G[k] = 0; }
  const put = (i, jj, t) => { const k = A.idx(i, jj); A.G[k] = t; A.D[k] = 0; A.place(k); A.instance(k); };
  put(i0 + 2, j, 2);
  put(i0, j - 1, 4); put(i0 + 1, j + 1, 3); put(i0 + 4, j, 1);
  for (let t = 1; t <= 4; t++) A.mesh[t].instanceMatrix.needsUpdate = true;
  const pl = w.player; const [px, pz] = A.center(i0 + 6, j - 1); pl.p.set(px + 30, A.ground(px + 30, pz) + 0.1, pz);   // hráč stranou
  const before = { bedna: A.G[A.idx(i0 + 2, j)], beton: A.G[A.idx(i0, j - 1)], cihla: A.G[A.idx(i0 + 1, j + 1)], zula: A.G[A.idx(i0 + 4, j)] };
  const b = H.place(i0, j, 1, 0.05, true); for (let k = 0; k < 40; k++) { v.step(1 / 30, 1); await wait(10); }
  const after = { bedna: A.G[A.idx(i0 + 2, j)], beton: A.G[A.idx(i0, j - 1)], cihla: A.G[A.idx(i0 + 1, j + 1)], zula: A.G[A.idx(i0 + 4, j)], dBeton: +A.D[A.idx(i0, j - 1)].toFixed(2) };
  return { placed: !!b, before, after };
});
// beton těsně vedle (0,9 m) přetlak přetíží – proto beton o buňku dál: tady (i0, j−1) je soused; očekávání podle fyziky níže
if (!R.resist.placed) bad.push('bomba nejde položit');
else {
  const a = R.resist.after; if (a.bedna !== 0) bad.push('bedna 2 buňky od bomby přežila'); if (a.zula !== 1) bad.push('žula zničena');
  if (a.cihla !== 0) bad.push('cihla úhlopříčně u bomby přežila');
}
// 3 druhá zkouška odolnosti: beton 2 buňky daleko přežije, bedna ve stejné vzdálenosti ne
R.resist2 = await page.evaluate(async () => {
  const v = window.__vox, w = v.app.world, H = w.hunt, A = H.arena, N = A.N, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const j = 3, i0 = N - 5; for (let i = i0 - 3; i <= i0 + 3; i++) for (const jj of [j - 3, j - 2, j - 1, j, j + 1, j + 2, j + 3]) { if (!A.inside(i, jj)) continue; const k = A.idx(i, jj); if (A.G[k] >= 1 && A.G[k] <= 4) A.hide(k); A.G[k] = 0; }
  const put = (i, jj, t) => { const k = A.idx(i, jj); A.G[k] = t; A.D[k] = 0; A.place(k); A.instance(k); };
  put(i0 + 2, j, 4); put(i0 - 2, j, 2); put(i0, j + 2, 3);
  for (let t = 1; t <= 4; t++) A.mesh[t].instanceMatrix.needsUpdate = true;
  H.place(i0, j, 1, 0.05, true); for (let k = 0; k < 40; k++) { v.step(1 / 30, 1); await wait(10); }
  return { beton: A.G[A.idx(i0 + 2, j)], dBeton: +A.D[A.idx(i0 + 2, j)].toFixed(2), bedna: A.G[A.idx(i0 - 2, j)], cihla: A.G[A.idx(i0, j + 2)], dCihla: +A.D[A.idx(i0, j + 2)].toFixed(2) };
});
if (R.resist2.beton !== 4) bad.push('beton 2 buňky od bomby zničen ' + JSON.stringify(R.resist2));
if (R.resist2.bedna !== 0) bad.push('bedna 2 buňky od bomby přežila ' + JSON.stringify(R.resist2));
// 4 stínění hráče: stejná vzdálenost 4 m, jednou za žulovým pomníkem, jednou volně
R.shield = await page.evaluate(async () => {
  const v = window.__vox, w = v.app.world, H = w.hunt, A = H.arena, pl = w.player, N = A.N, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const j = (N >> 1) + ((N >> 1) % 2 ? 0 : 1), i0 = 4;
  for (let i = 1; i < N - 1; i++) for (const jj of [j - 1, j, j + 1]) { const k = A.idx(i, jj); if (A.G[k] >= 1 && A.G[k] <= 4) A.hide(k); A.G[k] = 0; }
  const k1 = A.idx(i0 + 1, j); A.G[k1] = 1; A.place(k1); A.instance(k1); A.mesh[1].instanceMatrix.needsUpdate = true;
  const hurt = async (pi) => { const [x, z] = A.center(pi, j); pl.p.set(x, A.ground(x, z) + 0.05, z); pl.v.set(0, 0, 0); pl.hp = 100; pl.dead = false; H.place(i0, j, 1, 0.05, true); for (let k = 0; k < 40; k++) { v.step(1 / 30, 1); pl.p.set(x, Math.max(pl.p.y, A.ground(x, z)), z); await wait(10); } return Math.round(100 - pl.hp); };
  const behind = await hurt(i0 + 2); const open = await hurt(i0 - 2);
  pl.hp = 100; pl.dead = false; w.app.ui.death && w.app.ui.death(null);
  return { behind, open };
});
if (!(R.shield.behind < R.shield.open * 0.6)) bad.push('pomník nechrání ' + JSON.stringify(R.shield));
// 6 falešný slib → obrácené ovládání; power-up síla; ověřovač faktů chrání
R.items = await page.evaluate(() => {
  const v = window.__vox, w = v.app.world, H = w.hunt, A = H.arena, pl = w.player;
  const [i, j] = A.cell(pl.p.x, pl.p.z); const [x, z] = A.center(1, 1); pl.p.set(x, A.ground(x, z) + 0.05, z); const ci = 1, cj = 1;
  H.fakePromise(ci, cj); v.step(1 / 30, 2); const curse = H.curse && H.curse.kind, K = { fwd: true, back: false, left: false, right: false }; H.keys(K);
  H.curse = null; H.item(ci, cj, 'sila'); v.step(1 / 30, 2); const kg = H.stats.kg;
  H.item(ci, cj, 'overovac'); v.step(1 / 30, 2); H.fakePromise(ci, cj); v.step(1 / 30, 2); const curse2 = H.curse && H.curse.kind;
  return { curse, swapped: K.back === true && K.fwd === false, kg, curse2, check: +H.check.toFixed(1) };
});
if (R.items.curse !== 'obracene' || !R.items.swapped) bad.push('slib neprokleje ' + JSON.stringify(R.items));
if (!(R.items.kg > 1.5)) bad.push('síla nepřibyla ' + JSON.stringify(R.items));
if (R.items.curse2) bad.push('ověřovač faktů nechránil ' + JSON.stringify(R.items));
// 7 billboard: blokuje buňku, přidává manipulaci, slabý výbuch ho zničí
R.board = await page.evaluate(async () => {
  const v = window.__vox, w = v.app.world, H = w.hunt, A = H.arena, N = A.N, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let c = null; for (let j = 2; j < N - 2 && !c; j++) for (let i = 2; i < N - 2 && !c; i++) if (A.free(i, j) && A.free(i + 2, j) && A.free(i + 1, j)) c = [i, j];
  if (!c) return { skip: true };
  const ok = A.addBoard(c[0] + 2, c[1], H.portrait(H.leaders.list[0])); const blocks = A.solid(...(() => { const [x, z] = A.center(c[0] + 2, c[1]); const g = A.ground(x, z); return [x - 0.1, g + 0.5, z - 0.1, x + 0.1, g + 1.5, z + 0.1]; })());
  H.place(c[0], c[1], 1, 0.02, true); for (let k = 0; k < 20; k++) { v.step(1 / 30, 1); await wait(5); }
  return { ok, blocks, after: A.G[A.idx(c[0] + 2, c[1])] };
});
if (!R.board.skip && (!R.board.ok || !R.board.blocks || R.board.after !== 0)) bad.push('billboard ' + JSON.stringify(R.board));
// 8 čas CPU Honu na snímek (bez kreslení) a rozpočty kreslení
R.perf = await page.evaluate(() => {
  const v = window.__vox, w = v.app.world, a = v.app; const r0 = a.renderer.render; a.renderer.render = function () {};
  const t0 = performance.now(); for (let k = 0; k < 120; k++) v.step(1 / 60, 1); const ms = (performance.now() - t0) / 120;
  let th = 0; const H = w.hunt; const t1 = performance.now(); for (let k = 0; k < 120; k++) H.update(1 / 60); th = (performance.now() - t1) / 120;
  a.renderer.render = r0; a.renderer.info.reset(); a.renderer.info.autoReset = false; v.app.renderOnce(); const calls = a.renderer.info.render.calls, tris = a.renderer.info.render.triangles; a.renderer.info.autoReset = true;
  return { frameMs: +ms.toFixed(2), huntMs: +th.toFixed(2), calls, tris, terrain: w.terrain.stats.calls, ttris: Math.round(w.terrain.stats.tris) };
});
if (R.perf.calls + R.perf.terrain > 250) bad.push('moc volání kreslení ' + JSON.stringify(R.perf));
if (R.perf.tris + R.perf.ttris > 1.5e6) bad.push('moc trojúhelníků ' + JSON.stringify(R.perf));
if (R.perf.huntMs > 2.5) bad.push('Hon zdržuje snímek ' + R.perf.huntMs + ' ms');
// snímek z taktické kamery
const png = await page.evaluate(() => window.__vox.snap()); fs.writeFileSync('test/out/t21_hon.png', Buffer.from(png.split(',')[1], 'base64'));
// 9 prohra: manipulace 100 %; restart; výhra; menu
R.end = await page.evaluate(() => {
  const v = window.__vox, w = v.app.world; let H = w.hunt; for (const L of H.leaders.list) L.inv = 0; H.meter = 99.5; H.meterAdd(0.6); v.step(1 / 30, 3);
  const lose = H.st, endShown = document.querySelector('#huntEnd').classList.contains('show');
  w.startHunt(1, true); H = w.hunt; const st0 = H.st, endHidden = !document.querySelector('#huntEnd').classList.contains('show');
  for (const L of H.leaders.alive()) H.leaders.pop(L, L.x + 1, L.z); for (let k = 0; k < 60; k++) v.step(1 / 30, 1);
  const win = H.st, stars = H.result && H.result.stars;
  v.app.lock = () => {};   // bez zámku kurzoru (v headless nafukuje paměť)
  const $ = (s) => document.querySelector(s); $('#menu').classList.add('show'); window.__vox.app.ui.menuState(); const txt = $('#mHunt').textContent; const b = $('#mHunt').getBoundingClientRect(), t = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2), hit = t === $('#mHunt') || $('#mHunt').contains(t);
  $('#mHunt').click(); const off = !w.hunt && !document.body.classList.contains('hunt'); $('#menu').classList.remove('show');
  return { lose, endShown, st0, endHidden, win, stars, txt, hit, off };
});
if (R.end.lose !== 'lose' || !R.end.endShown) bad.push('prohra při 100 % ' + JSON.stringify(R.end));
if (R.end.st0 !== 'run' || !R.end.endHidden) bad.push('restart ' + JSON.stringify(R.end));
if (R.end.win !== 'win') bad.push('výhra po propíchnutí všech ' + JSON.stringify(R.end));
if (!R.end.hit || !R.end.off) bad.push('tlačítko v menu ' + JSON.stringify(R.end));
const pe = errs.filter((e) => /PAGEERROR/.test(e)); if (pe.length) bad.push(pe[0]);
console.log(JSON.stringify(R));
await browser.close(); srv.close();
if (bad.length) { console.log('FAIL ' + bad.join('; ')); process.exit(1); } else console.log('OK');
