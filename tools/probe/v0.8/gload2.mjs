import { serve, open } from '../../../test/h.mjs';
const srv = await serve('dist');
const { browser, page } = await open({ menu: true });
await page.evaluate(() => { window.__vox.app.renderer.render = function () {}; });
await page.evaluate(() => { window.__vox.app.startGame('louka'); });
await page.waitForTimeout(4000);
const cdp = await page.context().newCDPSession(page);
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start');
const fr = await page.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else res(n / 3); }; requestAnimationFrame(f); }));
const { profile } = await cdp.send('Profiler.stop');
console.log('rAF/s', fr);
const self = new Map(); const idx = new Map(profile.nodes.map((n) => [n.id, n]));
for (let i = 0; i < profile.samples.length; i++) { const n = idx.get(profile.samples[i]); const k = n.callFrame.functionName + ':' + n.callFrame.lineNumber + ':' + (n.callFrame.url||'').split('/').pop(); self.set(k, (self.get(k) || 0) + (profile.timeDeltas[i] || 0)); }
for (const [k, v] of [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log((v / 1000).toFixed(1).padStart(7), k);
await browser.close(); srv.close();
