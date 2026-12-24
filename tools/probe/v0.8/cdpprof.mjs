// CPU profil přes CDP během běhu hráče (render vypnutý) → vlastní čas po funkcích
import { serve, open } from '../../../test/h.mjs';
const mode = process.argv[2] || 'run';
const srv = await serve('dist');
const { browser, page } = await open();
const cdp = await page.context().newCDPSession(page);
await page.evaluate((m) => { const v = window.__vox; if (m !== 'render') v.app.renderer.render = function () {}; }, mode);
await page.evaluate((m) => { window.__vox.app.startWorld('krajina', 1234); if (m !== 'render') window.__vox.app.world.post.render = () => {}; }, mode);
for (let i = 0; i < 300; i++) { await page.waitForTimeout(100); if (await page.evaluate(() => window.__vox.app.world.spawned && window.__vox.app.world.stream.pendingNow() === 0)) break; }
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 100 }); await cdp.send('Profiler.start');
await page.evaluate(async (m) => {
  const v = window.__vox, w = v.app.world; v.app.hold = true; w.player.yaw = 0.3;
  for (let i = 0; i < 400; i++) { w.player.update(1 / 60, { keys: { fwd: true, run: true } }); v.app.step(1 / 60); if (m === 'render') v.app.renderOnce(); if (i % 10 === 0) await new Promise(r => setTimeout(r, 20)); }
}, mode);
const { profile } = await cdp.send('Profiler.stop');
const self = new Map(); const dt = profile.timeDeltas; const idx = new Map(profile.nodes.map((n, i) => [n.id, n]));
const tot = new Map();
for (let i = 0; i < profile.samples.length; i++) { const n = idx.get(profile.samples[i]); const k = n.callFrame.functionName + ' ' + (n.callFrame.url || '').split('/').pop() + ':' + n.callFrame.lineNumber; self.set(k, (self.get(k) || 0) + (dt[i] || 0)); }
const arr = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25);
const sum = [...self.values()].reduce((a, b) => a + b, 0);
console.log('total ms', (sum / 1000).toFixed(0));
for (const [k, v] of arr) console.log((v / 1000).toFixed(1).padStart(7), k);
await browser.close(); srv.close();
