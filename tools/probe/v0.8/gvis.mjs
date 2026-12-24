// Vizuální kontrola Ohnivé linie: pohled z očí na frontu, hořící koruna, výbuch, noc
import { serve, open } from '../../../test/h.mjs';
import fs from 'fs';
const id = process.argv[2] || 'louka', simS = +(process.argv[3] || 70);
const srv = await serve('dist');
const { browser, page, errs } = await open({ vp: { width: 1280, height: 720 } });
await page.evaluate((id) => window.__vox.app.startGame(id), id);
for (let i = 0; i < 400; i++) { await page.waitForTimeout(100); if (await page.evaluate(() => { const w = window.__vox.app.world; return w && w.game && w.game.ready; })) break; }
await page.evaluate(() => { const v = window.__vox, G = v.app.world.game; document.querySelector('#fireBrief').classList.remove('show'); G.start(); v.app.hold = true; });
const sim = (sec) => page.evaluate(async (sec) => { const w = window.__vox.app.world; for (let i = 0; i < Math.round(sec * 30); i++) { w.update(1 / 30); if (i % 30 === 0) await new Promise(r => setTimeout(r, 15)); } return { T: w.game.T, burning: w.game.fire.stats.burning, torch: w.game.fire.stats.torching }; }, sec);
console.log(JSON.stringify(await sim(simS)));
// bod na frontě: hořící buňka nejblíž hráči; postavit se 18 m od ní do spáleniště (proti větru), dívat se na ni
const view = await page.evaluate(() => { const w = window.__vox.app.world, f = w.game.fire; let best = null, bd = 1e9; const p = w.player.p; for (const c of f.burnList) { if (f.state[c] !== 1) continue; const d = Math.hypot(f.cx(c) - p.x, f.cz(c) - p.z); if (d < bd) { bd = d; best = c; } } const x = f.cx(best), z = f.cz(best); const ex = x - f.windX * 20 + f.windZ * 6, ez = z - f.windZ * 20 - f.windX * 6, ce = f.idx(ex, ez); return { x, z, ex, ez, ey: f.elev[ce], yaw: Math.atan2(-(x - ex), -(z - ez)) }; });
const shot = async (name, cam, steps = 0) => {
  const d = await page.evaluate(async ([cam, steps]) => {
    const v = window.__vox, w = v.app.world;
    if (cam) { w.player.p.set(cam[0], cam[1], cam[2]); w.player.yaw = cam[3]; w.player.pitch = cam[4]; w.player.fly = !!cam[5]; w.player.v.set(0, 0, 0); w.stream.dirtySel = true; }
    for (let k = 0; k < 60; k++) { w.stream.update(w.camera, 10); w.player.applyCamera(w.camera, 1); if (w.stream.pendingNow() < 3) break; await new Promise(r => setTimeout(r, 40)); }
    for (let k = 0; k < steps; k++) w.update(1 / 30);
    if (cam) { w.player.p.set(cam[0], cam[1], cam[2]); w.player.yaw = cam[3]; w.player.pitch = cam[4]; }
    w.player.applyCamera(w.camera, 1); w.game.gfx.update(0.001, w.camera.position);
    w.render(v.app.renderer); return v.app.renderer.domElement.toDataURL('image/jpeg', 0.88);
  }, [cam, steps]);
  fs.writeFileSync(`test/out/probe/v_${name}.jpg`, Buffer.from(d.split(',')[1], 'base64'));
};
await shot('front', [view.ex, view.ey + 0.02, view.ez, view.yaw, 0.02, 0]);
await shot('front_hi', [view.ex, view.ey + 12, view.ez, view.yaw, -0.35, 1]);
// hořící koruna
const tr = await page.evaluate(() => { const w = window.__vox.app.world, f = w.game.fire; const t = f.trees.find((t) => t.st === 1); if (!t) return null; const ex = t.x - 14, ez = t.z + 4, c = f.idx(ex, ez); return { x: t.x, z: t.z, ex, ez, ey: f.elev[c], yaw: Math.atan2(-(t.x - ex), -(t.z - ez)), H: t.H }; });
if (tr) await shot('crown', [tr.ex, tr.ey + 1.5, tr.ez, tr.yaw, 0.25, 1]);
// výbuch 400 kg 70 m před frontou, hráč 120 m od něj
const bx = await page.evaluate(() => { const w = window.__vox.app.world, f = w.game.fire, p = w.player.p; let sx = 0, sz = 0, n = 0; for (const c of f.burnList) { sx += f.cx(c); sz += f.cz(c); n++; } const x = sx / n + f.windX * 45, z = sz / n + f.windZ * 45, c = f.idx(x, z); w.blasts.place(x, f.elev[c], z, 400, 1e9, 0, true); const ex = x - f.windZ * 150, ez = z + f.windX * 150, ce = f.idx(ex, ez); w.player.p.set(ex, (ce >= 0 ? f.elev[ce] : 40) + 25, ez); w.blasts.fireRemote(); return { x, z, ex, ez, ey: (ce >= 0 ? f.elev[ce] : 40) + 25, yaw: Math.atan2(-(x - ex), -(z - ez)) }; });
await shot('boom1', [bx.ex, bx.ey, bx.ez, bx.yaw, -0.08, 1], 6);
await shot('boom2', [bx.ex, bx.ey, bx.ez, bx.yaw, -0.05, 1], 30);
await shot('boom3', [bx.ex, bx.ey, bx.ez, bx.yaw, -0.05, 1], 120);
// noc
await page.evaluate(() => { window.__vox.app.world.sky.t = 0.95; window.__vox.app.world.sky.update(0.01, window.__vox.app.world.camera); });
await shot('night', [view.ex, view.ey + 14, view.ez, view.yaw, -0.35, 1], 2);
console.log('errs', JSON.stringify(errs.slice(0, 6)));
await browser.close(); srv.close();
