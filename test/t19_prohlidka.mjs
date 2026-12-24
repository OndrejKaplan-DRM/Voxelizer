// Prohlídka krajiny: P zapne, kamera vyjede nad krajinu, tažení posouvá, kolečko vzdaluje, dvojklik přeletí, mezerník = vyhlídkový let
// (kamera nikdy pod terénem, terén se streamuje za kamerou), Enter = hráč sem, tlačítko v menu, dva prsty = přiblížení; rozpočty kreslení.
import { serve, open } from './h.mjs';
import fs from 'fs';
fs.mkdirSync('test/out', { recursive: true });
const srv = await serve(); const { browser, page, errs } = await open();
const bad = [], R = {};
await page.evaluate(() => { window.__vox.app.hold = true; window.__vox.app.startWorld('krajina', 1234); });
for (let i = 0; i < 500; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.spawned && v.app.world.stats().pending === 0; }); if (ok) break; await page.waitForTimeout(100); }
const st = () => page.evaluate(() => { const w = window.__vox.app.world, T = w.tour, c = w.camera.position; return { on: T.on, cls: document.body.classList.contains('tour'), T: [T.T.x, T.T.z].map((v) => +v.toFixed(1)), D: +T.D.toFixed(1), cD: +T.cD.toFixed(1), alt: +(c.y - T.ground(c.x, c.z)).toFixed(1), cam: [c.x, c.y, c.z].map((v) => +v.toFixed(1)), pl: w.player.p.toArray().map((v) => +v.toFixed(1)), auto: T.auto, focus: +w.post.focus.toFixed(1), tilt: w.post.tilt }; });
const step = (s, n = 30) => page.evaluate(([s, n]) => window.__vox.step(s / n, n), [s, n]);
// 1 P
R.p0 = await st(); await page.keyboard.press('KeyP'); await step(0.1, 2); await step(2.5, 40); R.on = await st();
if (!R.on.on || !R.on.cls) bad.push('P nezapnulo prohlídku ' + JSON.stringify(R.on));
if (!(R.on.alt > 40)) bad.push('kamera nevyjela nad krajinu ' + R.on.alt);
// 2 tažení doprava o 200 px: bod se posune proti pravé ruce kamery
const box = await page.evaluate(() => { const r = window.__vox.app.renderer.domElement.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
const t0 = await st();
await page.mouse.move(box[0], box[1]); await page.mouse.down(); for (let i = 1; i <= 5; i++) await page.mouse.move(box[0] + i * 40, box[1]); await page.mouse.up();
await step(1, 20); const t1 = await st();
R.drag = Math.hypot(t1.T[0] - t0.T[0], t1.T[1] - t0.T[1]);
if (!(R.drag > 10)) bad.push('tažení neposunulo mapu ' + R.drag);
// 3 kolečko: dál
await page.mouse.wheel(0, 600); await step(1, 20); const t2 = await st(); R.wheel = [t1.D, t2.D];
if (!(t2.D > t1.D * 1.5)) bad.push('kolečko nevzdálilo ' + R.wheel);
// 4 dvojklik pod středem (na zem): přelet a přiblížení
await page.mouse.dblclick(box[0], box[1] + 120); await step(2, 30); const t3 = await st(); R.fly = { d: +Math.hypot(t3.T[0] - t2.T[0], t3.T[1] - t2.T[1]).toFixed(1), D: [t2.D, t3.D] };
if (!(R.fly.d > 5 && t3.D < t2.D)) bad.push('dvojklik nepřeletěl ' + JSON.stringify(R.fly));
// 5 vyhlídkový let 20 s: kamera stále nad zemí, terén se dostreamuje
await page.keyboard.press('Space'); await step(0.1, 2);
R.flight = await page.evaluate(async () => {
  const v = window.__vox, w = v.app.world, T = w.tour, c = w.camera.position, x0 = T.T.x, z0 = T.T.z; let minAlt = 1e9, maxPend = 0;
  for (let i = 0; i < 100; i++) { v.step(1 / 30, 6); minAlt = Math.min(minAlt, c.y - T.ground(c.x, c.z)); maxPend = Math.max(maxPend, w.stats().pending); await new Promise((r) => setTimeout(r, 15)); }
  const auto = T.auto; T.auto = false;   // zastavit a počkat, až se terén za kamerou dostaví
  let k = 0; for (; k < 300 && w.stats().pending > 0; k++) { v.step(1 / 30, 2); await new Promise((r) => setTimeout(r, 40)); }
  return { auto, dist: +Math.hypot(T.T.x - x0, T.T.z - z0).toFixed(1), minAlt: +minAlt.toFixed(2), maxPend, settle: k };
});
if (!R.flight.auto || !(R.flight.dist > 60)) bad.push('vyhlídkový let neletí ' + JSON.stringify(R.flight));
if (!(R.flight.minAlt >= 2)) bad.push('kamera pod terénem ' + R.flight.minAlt);
if (R.flight.settle >= 300) bad.push('terén se za kamerou nedostreamoval');
// 6 rozpočty a snímek z výšky
await page.mouse.wheel(0, 900); await step(2, 30);
for (let i = 0; i < 300; i++) { const p = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.stats().pending; }); if (p === 0) break; await page.waitForTimeout(40); }
R.view = await page.evaluate(() => { const v = window.__vox, w = v.app.world, s = w.terrain.stats; const png = v.snap(); return { calls: s.calls, draws: s.draws, tris: Math.round(s.tris), png, st: { D: w.tour.D, focus: w.post.focus } }; });
fs.writeFileSync('test/out/t19_prohlidka.png', Buffer.from(R.view.png.split(',')[1], 'base64')); delete R.view.png;
if (R.view.calls > 250) bad.push('moc volání kreslení ' + R.view.calls);
if (R.view.tris > 1.5e6) bad.push('moc trojúhelníků ' + R.view.tris);
// 7 dva prsty: roztažení = přiblížení
R.pinch = await page.evaluate(() => { const T = window.__vox.app.world.tour, D0 = T.D; T.ptr.set(1, { x: 400, y: 400 }); T.ptr.set(2, { x: 500, y: 400 }); T.pinch(2, 500, 400); T.pinch(2, 700, 400); T.ptr.clear(); T.pd = null; return [D0, T.D]; });
if (!(R.pinch[1] < R.pinch[0] * 0.7)) bad.push('dva prsty nepřiblížily ' + R.pinch);
// 8 Enter: hráč sem
const before = await st(); await page.keyboard.press('Enter'); await step(0.5, 10); const t4 = await st();
R.here = { T: before.T, pl: t4.pl, on: t4.on, d: +Math.hypot(t4.pl[0] - before.T[0], t4.pl[2] - before.T[1]).toFixed(1) };
if (t4.on || t4.cls) bad.push('Enter neukončil prohlídku');
if (!(R.here.d < 60)) bad.push('hráč se nepřesunul ' + JSON.stringify(R.here));
// 9 menu: tlačítko zapne a vypne, Esc → menu → Pokračovat nechá volnou myš
R.menu = await page.evaluate(() => { const $ = (s) => document.querySelector(s), w = window.__vox.app.world; $('#menu').classList.add('show'); const b = $('#mTour'), r = b.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); b.click(); const a = w.tour.on, txt = (window.__vox.app.ui.menuState(), b.textContent); b.click(); return { hit: t === b || b.contains(t), a, txt, b: w.tour.on }; });
if (!R.menu.hit || !R.menu.a || R.menu.b) bad.push('tlačítko v menu ' + JSON.stringify(R.menu));
const pe = errs.filter((e) => /PAGEERROR/.test(e)); if (pe.length) bad.push(pe[0]);
console.log(JSON.stringify(R));
await browser.close(); srv.close();
if (bad.length) { console.log('FAIL ' + bad.join('; ')); process.exit(1); } else console.log('OK');
