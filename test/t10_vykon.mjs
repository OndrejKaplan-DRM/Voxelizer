// Výkonové rozpočty 0.8.0 (sandbox: 2 jádra, 1 worker, swiftshader → CPU měřit s vypnutým kreslením; počty kreslení z jednoho snímku).
// Meze jsou pro sandbox; na T460 (3 workery, skutečná GPU) se čeká podobný CPU čas a GPU snímek odhadem 3–6 ms.
import { serve, open } from './h.mjs';
const srv = await serve();
const { browser, page, errs } = await open();
const R = {}; const bad = [];
await page.evaluate(() => { const a = window.__vox.app; a._render = a.renderer.render.bind(a.renderer); a.renderer.render = function () {}; });
// 1) načtení světa (krajina 1234, předvolba T460)
const t0 = Date.now();
await page.evaluate(() => { const a = window.__vox.app; a.startWorld('krajina', 1234); a.world._post = a.world.post.render.bind(a.world.post); a.world.post.render = () => {}; });
for (let i = 0; i < 400; i++) { await page.waitForTimeout(100); if (await page.evaluate(() => window.__vox.app.world.spawned)) break; }
R.spawnS = (Date.now() - t0) / 1000;
for (let i = 0; i < 200; i++) { await page.waitForTimeout(100); if (await page.evaluate(() => window.__vox.app.world.stream.pendingNow() === 0)) break; }
R.allS = (Date.now() - t0) / 1000;
// 2) CPU při běhu
R.run = await page.evaluate(async () => {
  const v = window.__vox, w = v.app.world; v.app.hold = true; w.player.yaw = 0.3; const t = [];
  for (let i = 0; i < 360; i++) { const a = performance.now(); w.player.keys = null; v.IN.va.add('fwd'); v.IN.va.add('run'); v.IN.locked = true; v.app.step(1 / 60); t.push(performance.now() - a); if (i % 15 === 0) await new Promise((r) => setTimeout(r, 20)); }
  v.IN.va.delete('fwd'); v.IN.va.delete('run'); v.IN.locked = false;
  for (let i = 0; i < 120; i++) { w.stream.update(w.camera, 8); if (w.stream.pendingNow() === 0) break; await new Promise((r) => setTimeout(r, 50)); }
  const s = t.slice(20).sort((a, b) => a - b); const q = (p) => +s[Math.floor(s.length * p)].toFixed(2);
  return { med: q(0.5), p90: q(0.9), p99: q(0.99), moved: +Math.hypot(w.player.p.x - 0.3, w.player.p.z - 0.3).toFixed(1) };
});
// 3) kreslení: 4 směry, skutečný snímek
R.views = await page.evaluate(() => {
  const v = window.__vox, w = v.app.world; v.app.renderer.render = v.app._render; w.post.render = w._post; const out = [];
  for (const yaw of [0, 1.57, 3.14, 4.71]) { w.player.yaw = yaw; w.player.pitch = -0.1; w.player.applyCamera(w.camera, 1); v.app.renderer.info.reset(); w.render(v.app.renderer); const T = w.terrain.stats; out.push({ calls: T.calls, ranges: T.draws, tris: Math.round(T.tris), three: v.app.renderer.info.render.calls }); }
  return { out, md: !!w.terrain.md, usedMB: w.terrain.stats.usedMB, nodes: w.stream.stats.needed, quads: w.stream.stats.quads };
});
// 4) hra: velký požár (CPU)
await page.evaluate(() => { const a = window.__vox.app; a.hold = false; a.renderer.render = function () {}; a.startGame('louka'); a.world.post.render = () => {}; });
for (let i = 0; i < 400; i++) { await page.waitForTimeout(100); if (await page.evaluate(() => { const w = window.__vox.app.world; return w.game && w.game.ready; })) break; }
R.game = await page.evaluate(async () => {
  const v = window.__vox, w = v.app.world, G = w.game; document.querySelector('#fireBrief').classList.remove('show'); G.start(); v.app.hold = true;
  for (let i = 0; i < 100 * 20; i++) { w.update(1 / 20); if (i % 50 === 0) await new Promise((r) => setTimeout(r, 5)); }
  const t = []; for (let i = 0; i < 300; i++) { const a = performance.now(); w.update(1 / 60); t.push(performance.now() - a); if (i % 30 === 0) await new Promise((r) => setTimeout(r, 10)); }
  const s = t.sort((a, b) => a - b); const q = (p) => +s[Math.floor(s.length * p)].toFixed(2);
  return { med: q(0.5), p90: q(0.9), p99: q(0.99), burning: G.fire.stats.burning, burnt: G.fire.stats.burnt, flames: G.gfx.n, smoke: w.smoke.n, st: G.st, T: Math.round(G.T), panels: [...document.querySelectorAll('.panel.show')].map((e) => e.id).join(',') };
});
console.log(JSON.stringify(R));
if (R.spawnS > 12) bad.push('spawn ' + R.spawnS + ' s');
if (R.run.med > 1.5 || R.run.p99 > 8) bad.push('CPU při běhu ' + JSON.stringify(R.run));
if (!(R.run.moved > 20)) bad.push('hráč neběžel ' + R.run.moved);
for (const o of R.views.out) { if (o.calls > (R.views.md ? 3 : 2000)) bad.push('volání terénu ' + o.calls); if (o.tris > 500000) bad.push('trojúhelníků ' + o.tris); if (o.three > 40) bad.push('volání Three.js ' + o.three); }
if (R.game.med > 2.5 || R.game.p90 > 6) bad.push('CPU hry ' + JSON.stringify(R.game));
if (!(R.game.burning > 500)) bad.push('požár v testu výkonu neběží ' + JSON.stringify(R.game));
const E = errs.filter((e) => !e.includes('Driver Message')); if (E.length) bad.push(...E.slice(0, 4));
console.log(bad.length ? 'CHYBY: ' + bad.join(' | ') : 'OK');
process.exitCode = bad.length ? 1 : 0;
await browser.close(); srv.close();
