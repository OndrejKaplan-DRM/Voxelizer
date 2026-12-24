// Výbuch 3 200 kg: čas detonace na hlavním vlákně, snímky update během výbuchu, snímky obrazu
import { serve, open } from '../../../test/h.mjs';
import fs from 'fs';
const srv = await serve('dist');
const { browser, page, errs } = await open();
await page.evaluate(() => window.__vox.app.startWorld('krajina', 1234));
for (let i = 0; i < 300; i++) { await page.waitForTimeout(100); if (await page.evaluate(() => window.__vox.app.world.spawned && window.__vox.app.world.stream.pendingNow() === 0)) break; }
const r = await page.evaluate(async ([KG, DIST]) => {
  const v = window.__vox, w = v.app.world; v.app.hold = true;
  const p = w.player.p; let x = 0, z = 0, g = null;
  for (let a = 0; a < 6.28 && g == null; a += 0.4) { x = p.x + Math.cos(a) * DIST; z = p.z + Math.sin(a) * DIST; g = w.animals.groundAt(x, z, null); if (g != null && g < 21) g = null; }
  w.player.yaw = Math.atan2(-(x - p.x), -(z - p.z)); w.player.pitch = 0.05; w.player.applyCamera(w.camera, 1);
  const c = w.blasts.place(x, g, z, KG, 0.01); w.player.hp = 1e9;
  const t = []; let det = 0;
  for (let i = 0; i < 240; i++) {
    const a = performance.now(); w.update(1 / 60); const d = performance.now() - a; t.push(d);
    if (i < 3) det = Math.max(det, d);
    if (i % 20 === 0) await new Promise(r => setTimeout(r, 30));
  }
  const s = t.slice(3).sort((a, b) => a - b);
  return { pos: w.player.p.toArray().map(v=>+v.toFixed(1)), dead: w.player.dead, det: +det.toFixed(1), med: +s[s.length >> 1].toFixed(2), p90: +s[Math.floor(s.length * 0.9)].toFixed(2), max: +s[s.length - 1].toFixed(2), smoke: w.smoke.n, debris: w.debris.n, parts: w.parts.n, events: w.blasts.events.length, regen: [...w.stream.needed].filter(c => c.regen || c.busy).length };
}, [+(process.argv[2]||400), +(process.argv[3]||160)]);
console.log(JSON.stringify(r));
for (const [i, steps] of [[0, 0], [1, 60], [2, 180]]) {
  const png = await page.evaluate((n) => { const v = window.__vox, w = v.app.world; for (let k = 0; k < n; k++) w.update(1 / 60); w.render(v.app.renderer); return { d: v.app.renderer.domElement.toDataURL('image/png'), path: w.post.path, smoke: w.smoke.n }; }, steps);
  fs.writeFileSync(`test/out/probe/tnt_${i}.png`, Buffer.from(png.d.split(',')[1], 'base64')); console.log(i, png.path, png.smoke);
}
console.log(errs.slice(0, 5));
await browser.close(); srv.close();
