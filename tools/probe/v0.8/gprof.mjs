// CPU profil hry při velkém požáru (render vypnutý)
import { serve, open } from '../../../test/h.mjs';
const srv = await serve('dist');
const { browser, page } = await open();
await page.evaluate(() => { window.__vox.app.renderer.render = function () {}; });
await page.evaluate(() => window.__vox.app.startGame('louka'));
for (let i = 0; i < 400; i++) { await page.waitForTimeout(100); if (await page.evaluate(() => { const w = window.__vox.app.world; return w && w.game && w.game.ready; })) break; }
await page.evaluate(() => { const v = window.__vox, w = v.app.world; w.post.render = () => {}; document.querySelector('#fireBrief').classList.remove('show'); w.game.start(); v.app.hold = true; });
await page.evaluate(async () => { const w = window.__vox.app.world; for (let i = 0; i < 90 * 30; i++) { w.update(1 / 30); if (i % 60 === 0) await new Promise(r => setTimeout(r, 10)); } });
const cdp = await page.context().newCDPSession(page);
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 100 }); await cdp.send('Profiler.start');
const r = await page.evaluate(async () => { const w = window.__vox.app.world, G = w.game; const acc = {}; const wrap = (o, n, l) => { const f = o[n].bind(o); o[n] = (...a) => { const t = performance.now(); const r = f(...a); acc[l] = (acc[l] || 0) + performance.now() - t; return r; }; };
  wrap(G.fire, 'step', 'fire.step'); wrap(G.gfx, 'update', 'gfx'); wrap(G.fire, 'writeTexture', 'tex'); wrap(w.smoke, 'update', 'smoke'); wrap(G, 'heat', 'heat'); wrap(G, 'animalsFire', 'animals'); wrap(G.fire, 'forecastStep', 'fc'); wrap(w.animals, 'update', 'anim'); wrap(w.stream, 'update', 'stream'); wrap(G.audio, 'update', 'audio'); wrap(G.cabins, 'update', 'cabins');
  const t = []; for (let i = 0; i < 300; i++) { const a = performance.now(); w.update(1 / 60); t.push(performance.now() - a); if (i % 30 === 0) await new Promise(r => setTimeout(r, 10)); }
  for (const k in acc) acc[k] = +(acc[k] / 300).toFixed(3); t.sort((a, b) => a - b);
  return { med: +t[150].toFixed(2), p90: +t[270].toFixed(2), max: +t[299].toFixed(2), acc, burning: G.fire.stats.burning, smoke: w.smoke.n, flames: G.gfx.n }; });
const { profile } = await cdp.send('Profiler.stop');
console.log(JSON.stringify(r));
const self = new Map(); const idx = new Map(profile.nodes.map((n) => [n.id, n]));
for (let i = 0; i < profile.samples.length; i++) { const n = idx.get(profile.samples[i]); const k = n.callFrame.functionName + ':' + n.callFrame.lineNumber; self.set(k, (self.get(k) || 0) + (profile.timeDeltas[i] || 0)); }
for (const [k, v] of [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 18)) console.log((v / 1000).toFixed(1).padStart(7), k);
await browser.close(); srv.close();
