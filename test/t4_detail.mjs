// Detail v pohybu: podíl požadovaných jemných uzlů (úrovně 0–3 do 6 m), které jsou opravdu zobrazené, když hráč jde / běží
// reálným časem (smyčka běží uvnitř stránky, zprávy workerů se doručují mezi snímky jako v prohlížeči).
import { serve, open } from './h.mjs';
const srv = await serve();
const { browser, page, errs } = await open();
const R = {};
for (const run of [false, true]) {
  await page.evaluate(() => { window.__vox.app.hold = true; window.__vox.app.startWorld('plocha', 5); });
  for (let i = 0; i < 600; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.spawned && v.app.world.stream.stats.pending < 30; }); if (ok) break; await page.waitForTimeout(100); }
  R[run ? 'beh' : 'chuze'] = await page.evaluate(async (run) => {
    const v = window.__vox, w = v.app.world, S = w.stream; v.IN.locked = true; w.player.yaw = 0.6; v.IN.down.add('KeyW'); if (run) v.IN.down.add('ShiftLeft');
    const fr = [], ft = []; let last = performance.now();
    for (let i = 0; i < 360; i++) {
      const t = performance.now(); v.step(Math.min(0.05, (t - last) / 1000), 1); last = t; ft.push(performance.now() - t);
      let D = 0, ok = 0;
      for (const c of S.needed) if (c.L <= 3 && !c.split) { if (S.dist(c, w.camera.position) > 6) continue; D++; if (S.visible.has(c)) ok++; }
      if (i > 30) fr.push(D ? ok / D : 1);
      await new Promise((r) => setTimeout(r, 12));
    }
    v.IN.down.clear(); fr.sort((a, b) => a - b); ft.sort((a, b) => a - b);
    return { avg: +(fr.reduce((a, b) => a + b, 0) / fr.length).toFixed(3), p10: +fr[Math.floor(fr.length * 0.1)].toFixed(3), msMed: +ft[ft.length >> 1].toFixed(1), ms95: +ft[Math.floor(ft.length * 0.95)].toFixed(1), m: +w.player.p.length().toFixed(1) };
  }, run);
}
const E = errs.filter((e) => !e.includes('ReadPixels'));
const ok = R.chuze.avg > 0.9 && R.beh.avg > 0.75 && !E.length;
console.log(JSON.stringify({ ...R, errs: E.slice(0, 3) }), ok ? 'OK' : 'SELHALO');
await browser.close(); srv.close(); process.exit(ok ? 0 : 1);
