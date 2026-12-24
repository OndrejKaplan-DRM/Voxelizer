// kalibrace Honu: (a) hráč nic nedělá – za jak dlouho manipulace dojde na 100 %; (b) jednoduchý robot – kolik Nafoukanců propíchne
import { serve, open } from '../../../test/h.mjs';
const LV = +(process.env.LV || 1);
const srv = await serve(); const { browser, page, errs } = await open();
await page.evaluate(() => { window.__vox.app.hold = true; window.__vox.app.startWorld('krajina', 1234); });
for (let i = 0; i < 500; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.spawned && v.app.world.stats().pending === 0; }); if (ok) break; await page.waitForTimeout(100); }
const idle = await page.evaluate(async (LV) => {
  const v = window.__vox, w = v.app.world, a = v.app; a.renderer.render = function () {}; w.startHunt(LV); const H = w.hunt, out = [];
  const [x, z] = H.arena.center(1, 1); 
  for (let s = 0; s < 600 && H.st === 'run'; s++) { for (let k = 0; k < 2; k++) v.step(1 / 20, 10); w.player.p.set(x - 30, H.arena.ground(x - 30, z) + 0.1, z); if (s % 30 === 0) out.push([s, Math.round(H.meter), H.arena.count(5), H.leaders.alive().map((L) => L.st[0]).join('')]); await new Promise((r) => setTimeout(r, 0)); }
  return { st: H.st, t: Math.round(H.t), meter: Math.round(H.meter), boards: H.arena.count(5), out };
}, LV);
console.log('IDLE', JSON.stringify(idle));
const bot = await page.evaluate(async (LV) => {
  const v = window.__vox, w = v.app.world; w.startHunt(LV, true); const H = w.hunt, A = H.arena, pl = w.player, log = [];
  for (let s = 0; s < 240 && H.st === 'run'; s++) {
    const L = H.leaders.alive()[0]; if (!L) break;
    // k Nafoukanci: volná buňka ve vzdálenosti 2 (pokud je), bomba, pak úkryt daleko
    const cand = []; for (let j = L.j - 3; j <= L.j + 3; j++) for (let i = L.i - 3; i <= L.i + 3; i++) if (A.free(i, j) && !H.bombAt(i, j) && Math.abs(i - L.i) + Math.abs(j - L.j) >= 2) cand.push([i, j]);
    if (cand.length) { const [i, j] = cand[(Math.random() * cand.length) | 0], [x, z] = A.center(i, j); pl.p.set(x, A.ground(x, z) + 0.05, z); H.dropBomb(); }
    const [sx, sz] = A.center(1, 1); pl.p.set(sx - 25, A.ground(sx - 25, sz) + 0.1, sz); pl.hp = 100; pl.dead = false;
    for (let k = 0; k < 4; k++) v.step(1 / 20, 5);
    if (s % 20 === 0) log.push([Math.round(H.t), H.leaders.alive().length, Math.round(H.meter)]);
    await new Promise((r) => setTimeout(r, 0));
  }
  return { st: H.st, t: Math.round(H.t), alive: H.leaders.alive().length, meter: Math.round(H.meter), log };
}, LV);
console.log('BOT', JSON.stringify(bot));
console.log('errs', errs.filter((e) => /PAGEERROR/.test(e)).slice(0, 3));
await browser.close(); srv.close();
