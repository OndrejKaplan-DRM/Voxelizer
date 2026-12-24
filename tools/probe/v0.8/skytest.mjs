import { serve, open } from '../../../test/h.mjs';
import fs from 'fs';
const srv = await serve('dist');
const { browser, page, errs } = await open();
await page.evaluate(() => window.__vox.app.startWorld('krajina', 1234));
for (let i = 0; i < 300; i++) { await page.waitForTimeout(100); if (await page.evaluate(() => window.__vox.app.world.spawned && window.__vox.app.world.stream.pendingNow() === 0)) break; }
for (const mode of ['direct', 'low']) {
  const r = await page.evaluate((m) => { const v = window.__vox, w = v.app.world; v.app.hold = true; w.player.yaw = 0.8; w.player.pitch = 0.1; w.player.applyCamera(w.camera, 1); w.post.smokeN = () => (m === 'low' ? 1 : 0); w.render(v.app.renderer); return { d: v.app.renderer.domElement.toDataURL('image/png'), path: w.post.path, under: w.player.headWater, pos: w.player.p.toArray() }; }, mode);
  fs.writeFileSync(`test/out/probe/sky_${mode}.png`, Buffer.from(r.d.split(',')[1], 'base64')); console.log(mode, r.path, r.under, r.pos);
}
await browser.close(); srv.close();
