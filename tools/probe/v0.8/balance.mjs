// Vyváženost: mise bez zásahu vs. jednoduchý „robot“ (řada náloží napříč předpovědí 60–100 s před chatami, voda u chat)
import { serve, open } from '../../../test/h.mjs';
const id = process.argv[2] || 'louka', mode = process.argv[3] || 'bot';
const srv = await serve('dist');
const { browser, page, errs } = await open();
await page.evaluate(() => { const a = window.__vox.app; a.renderer.render = function () {}; });
await page.evaluate((id) => { const a = window.__vox.app; a.startGame(id); a.world.post.render = () => {}; }, id);
for (let i = 0; i < 400; i++) { await page.waitForTimeout(100); if (await page.evaluate(() => { const w = window.__vox.app.world; return w && w.game && w.game.ready; })) break; }
const r = await page.evaluate(async (mode) => {
  const v = window.__vox, w = v.app.world, G = w.game, f = G.fire; document.querySelector('#fireBrief').classList.remove('show'); G.start(); v.app.hold = true;
  const log = []; let acted = 0;
  const step = async (sec) => { for (let i = 0; i < sec * 20; i++) { w.player.hp = Math.max(w.player.hp, 50); w.update(1 / 20); if (G.st === 'end') return; if (i % 40 === 0) await new Promise(r => setTimeout(r, 5)); } };
  const fcDone = async () => { f.forecastStart(240); while (!f.forecastStep(50)); return f.fc; };
  // robot: v čase t vybere buňky s příchodem 50–110 s v okolí 70 m od každé chaty a položí na ně řadu náloží (rozestup 7 m)
  const act = async () => {
    const fc = await fcDone(); const T = f.T;
    for (const c of G.cabins.list) {
      if (c.st !== 'ok') continue;
      const pts = []; const tc = fc.A[f.idx(c.x, c.z)] - T; if (!(tc < 1e6)) { log.push(['cabin safe', Math.round(c.x)]); continue; }
      f.forCells(c.x, c.z, 75, (q, d) => { const t = fc.A[q] - T; if (t > tc - 80 && t < tc - 20 && t > 15 && d > 32 && (q % 3 === 0)) pts.push([f.cx(q), f.cz(q), t]); });
      // vyber body napříč: řadit podle úhlu od chaty, brát každých 7 m oblouku
      pts.sort((a, b) => Math.atan2(a[1] - c.z, a[0] - c.x) - Math.atan2(b[1] - c.z, b[0] - c.x));
      let last = null, n = 0;
      for (const p of pts) { if (G.stock[50] <= 0 || n >= 6) break; if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 7) continue; const q = f.idx(p[0], p[1]); w.blasts.place(p[0], f.elev[q], p[1], 50, 1e9, 0, true); G.stock[50]--; G.used[50]++; last = p; n++; }
      log.push(['cabin', Math.round(c.x), Math.round(c.z), 'charges', n]);
    }
    // hráč daleko, odpálit
    { const px = G.M.cx - f.windX * 130, pz = G.M.cz - f.windZ * 130, q = f.idx(px, pz); w.player.p.set(px, (q >= 0 ? f.elev[q] : 40) + 1.5, pz); w.player.v.set(0, 0, 0); w.player.fly = false; }
    const k = w.blasts.fireRemote(); log.push(['fire', k, 'T', Math.round(T)]); acted++;
  };
  for (let t = 0; t < 520 && G.st !== 'end'; t += 5) {
    if (mode === 'bot' && (t === 40 || t === 100 || t === 160 || t === 220)) await act();
    if (mode === 'bot' && t > 40 && t % 20 === 0) for (const c of G.cabins.list) if (c.st === 'fire' && G.stock.water > 0) { w.blasts.place(c.x + 3, c.y, c.z + 3, 'water', 1e9, 0, true); G.stock.water--; G.used.water++; w.blasts.fireRemote(); log.push(['water', Math.round(c.x)]); }
    await step(5);
    if (t % 30 === 0) log.push(['t', t, 'burning', f.stats.burning, 'burnt', f.stats.burnt, 'cab', G.cabins.list.map(c => c.st).join('/')]);
  }
  return { st: G.st, result: G.result && { win: G.result.win, why: G.result.why, total: G.result.total, stars: G.result.stars, parts: G.result.parts.map(p => p[0] + ' ' + p[1]) }, log };
}, mode);
console.log(JSON.stringify(r.result));
for (const l of r.log) console.log(JSON.stringify(l));
console.log('errs', JSON.stringify(errs.filter(e => !e.includes('Driver')).slice(0, 4)));
await browser.close(); srv.close();
