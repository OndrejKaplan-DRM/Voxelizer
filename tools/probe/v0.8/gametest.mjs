// Ohnivá linie: start mise, šíření, předpověď, nálože, snímky
import { serve, open } from '../../../test/h.mjs';
import fs from 'fs';
const id = process.argv[2] || 'louka';
const srv = await serve('dist');
const { browser, page, errs } = await open();
const t0 = Date.now();
await page.evaluate((id) => window.__vox.app.startGame(id), id);
for (let i = 0; i < 400; i++) { await page.waitForTimeout(100); if (await page.evaluate(() => { const w = window.__vox.app.world; return w && w.game && w.game.ready; })) break; }
const tReady = (Date.now() - t0) / 1000;
const info = await page.evaluate(() => { const w = window.__vox.app.world, G = w.game, f = G.fire; return { st: G.st, cabins: G.cabins.list.map(c => [Math.round(c.x), Math.round(c.z), +c.y.toFixed(1)]), trees: f.trees.length, fuel0: f.stats.fuel0, animals: G.animals0, panel: !!document.querySelector('#fireBrief.show'), pos: w.player.p.toArray().map(v => +v.toFixed(1)) }; });
console.log('ready', tReady, JSON.stringify(info));
await page.evaluate(() => { const v = window.__vox, G = v.app.world.game; document.querySelector('#fireBrief').classList.remove('show'); G.start(); v.app.hold = true; });
const snap = async (name, cam) => {
  const d = await page.evaluate(async (cam) => {
    const v = window.__vox, w = v.app.world;
    if (cam) { w.player.p.set(cam[0], cam[1], cam[2]); w.player.yaw = cam[3]; w.player.pitch = cam[4]; w.player.fly = true; w.player.v.set(0, 0, 0); w.stream.dirtySel = true; }
    for (let k = 0; k < 40; k++) { w.stream.update(w.camera, 10); w.player.applyCamera(w.camera, 1); if (w.stream.pendingNow() < 5) break; await new Promise(r => setTimeout(r, 50)); }
    w.player.applyCamera(w.camera, 1); w.game.gfx.update(0.016, w.camera.position);
    w.render(v.app.renderer); return v.app.renderer.domElement.toDataURL('image/jpeg', 0.85);
  }, cam);
  fs.writeFileSync(`test/out/probe/g_${name}.jpg`, Buffer.from(d.split(',')[1], 'base64'));
};
// simulace 60 s (po 1/30 s, každých 30 kroků pauza pro workery)
const sim = async (sec) => page.evaluate(async (sec) => { const v = window.__vox, w = v.app.world; const n = Math.round(sec * 30); let mx = 0; for (let i = 0; i < n; i++) { const a = performance.now(); w.update(1 / 30); mx = Math.max(mx, performance.now() - a); if (i % 30 === 0) await new Promise(r => setTimeout(r, 20)); } const f = w.game.fire; return { T: +w.game.T.toFixed(1), burning: f.stats.burning, burnt: f.stats.burnt, torch: f.stats.torching, embers: f.embers.length, flames: w.game.gfx.n, fc: f.fc ? { done: f.fc.done, pops: f.fc.pops } : null, maxMs: +mx.toFixed(1), hp: Math.round(w.player.hp), cab: w.game.cabins.list.map(c => c.st).join(','), smoke: w.smoke.n }; }, sec);
console.log('t+40', JSON.stringify(await sim(40)));
const fire = await page.evaluate(() => { const f = window.__vox.app.world.game.fire; let sx = 0, sz = 0, n = 0; for (const c of f.burnList) { sx += f.cx(c); sz += f.cz(c); n++; } return n ? [sx / n, sz / n] : [0, 0]; });
console.log('fire centroid', fire.map(v => v.toFixed(0)));
await snap('top', [fire[0], 95, fire[1] + 60, 0, -1.0]);
await snap('fp', [fire[0] - 25, 0, fire[1] + 25, -0.8, -0.1].map((v, i) => i === 1 ? null : v).map((v, i) => i === 1 ? 0 : v));
console.log('t+80', JSON.stringify(await sim(40)));
await snap('top2', [fire[0], 110, fire[1] + 80, 0, -0.9]);
// nálože 3 × 50 kg napříč před ohněm, odpálit
const bl = await page.evaluate(() => { const w = window.__vox.app.world, G = w.game, f = G.fire; let sx = 0, sz = 0, n = 0; for (const c of f.burnList) { sx += f.cx(c); sz += f.cz(c); n++; } const cx = sx / n + f.windX * 25, cz = sz / n + f.windZ * 25; const px = -f.windZ, pz = f.windX; for (let i = -1; i <= 1; i++) { const x = cx + px * i * 8, z = cz + pz * i * 8, c = f.idx(x, z); w.blasts.place(x, f.elev[c], z, 50, 1e9, 0, true); } w.player.p.set(cx - f.windX * 80, 60, cz - f.windZ * 80); const k = w.blasts.fireRemote(); return { k, b0: f.stats.burning }; });
console.log('blast', JSON.stringify(bl), JSON.stringify(await sim(3)));
await snap('blast', null);
console.log('t+120', JSON.stringify(await sim(37)));
await snap('top3', [fire[0], 120, fire[1] + 90, 0, -0.95]);
console.log('errs', JSON.stringify(errs.slice(0, 8)));
await browser.close(); srv.close();
