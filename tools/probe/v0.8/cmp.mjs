// Srovnání 0.7.0 a 0.8 ze stejných kamer → mřížka snímků
import { serve, open, startWorld, shot } from './hh.mjs';
import { execSync } from 'child_process';
const cams = JSON.parse(process.argv[2] || '[[0.3,31.7,0.3,0.8,-0.15],[0.3,31.7,0.3,3.14,-0.25]]');
const out = 'test/out/probe/cmp'; execSync('mkdir -p ' + out);
for (const [name, dir, port] of [['v07', (process.env.OLD_DIST || '../v07/dist'), 8741], ['v08', 'dist', 8742]]) {
  const srv = await serve(dir, port); const { browser, page, errs } = await open(port);
  await startWorld(page);
  for (let i = 0; i < cams.length; i++) {
    // nechat dostreamovat novou polohu
    await page.evaluate((c) => { const w = window.__vox.app.world; w.player.p.set(c[0], c[1], c[2]); w.player.yaw = c[3]; w.player.pitch = c[4]; w.player.applyCamera(w.camera, 1); w.stream.dirtySel = true; }, cams[i]);
    for (let k = 0; k < 80; k++) { await page.evaluate(() => { const v = window.__vox; v.app.hold = true; v.app.world.stream.update(v.app.world.camera, 8); }); await page.waitForTimeout(60); if (await page.evaluate(() => { const s = window.__vox.app.world.stream; return (s.pendingNow ? s.pendingNow() : s.stats.pending) === 0; })) break; }
    await shot(page, `${out}/${name}_${i}.png`, cams[i]);
  }
  console.log(name, errs.slice(0, 3));
  await browser.close(); srv.close();
}
// mřížka: řádky = kamery, sloupce = verze
const rows = cams.map((_, i) => `\\( ${out}/v07_${i}.png ${out}/v08_${i}.png +append \\)`).join(' ');
try { execSync(`convert ${rows} -append -resize 50% ${out}/grid.png`); } catch (e) { console.log('convert?', e.message.slice(0, 100)); }
