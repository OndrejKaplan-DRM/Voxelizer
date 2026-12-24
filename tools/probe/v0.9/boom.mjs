// snímky výbuchu 400 kg v časech T (s); cwd = repo; výstup PNG do OUT
import fs from 'fs';
const H = await import(process.cwd() + '/test/h.mjs');
const OUT = process.env.OUT || 'test/out/probe/boom', KG = +(process.env.KG || 400), D = +(process.env.D || 70);
const TS = (process.env.TS || '0.25,0.7,1.4,2.4,4,7').split(',').map(Number);
const srv = await H.serve();
const { browser, page, errs } = await H.open({ vp: { width: 960, height: 540 } });
await page.evaluate(() => { const a = window.__vox.app; a.hold = true; a._r = a.renderer.render; a.renderer.render = function () {}; a.startWorld('krajina', 1234); a.world._pr = a.world.post.render; a.world.post.render = () => {}; });
for (let i = 0; i < 900; i++) { const ok = await page.evaluate(() => { const v = window.__vox, w = v.app.world; v.step(1 / 30, 2); return !!(w.spawned && w.stats().pending === 0); }); if (ok) break; await page.waitForTimeout(50); }
const info = await page.evaluate(([KG, D]) => {
  const v = window.__vox, w = v.app.world, p = w.player; w.sky.t = 0.47; p.fly = true; p.p.y += 6; p.pitch = 0.05;
  const yaw = p.yaw, fx = -Math.sin(yaw), fz = -Math.cos(yaw), x = p.p.x + fx * D, z = p.p.z + fz * D;
  let y = 0; for (let yy = 120; yy > -10; yy -= 0.1) { if (w.lod.ray.get(Math.floor(x / 0.01), Math.floor(yy / 0.01), Math.floor(z / 0.01)) > 0) { y = yy + 0.1; break; } }
  w.blasts.place(x, y, z, KG, 0.05, yaw); v.step(1 / 60, 2);
  return { x, y, z };
}, [KG, D]);
await page.evaluate(() => { const a = window.__vox.app; a.renderer.render = a._r; a.world.post.render = a.world._pr; });
let t = 0; const shots = [];
for (const T of TS) {
  const n = Math.max(1, Math.round((T - t) * 60)); await page.evaluate((n) => window.__vox.step(1 / 60, n), n); t += n / 60;
  const png = await page.evaluate(() => { const a = window.__vox.app; a.renderOnce(); return a.renderer.domElement.toDataURL('image/png'); });
  const f = `${OUT}_${T.toFixed(2)}.png`; fs.writeFileSync(f, Buffer.from(png.split(',')[1], 'base64')); shots.push(f);
  const st = await page.evaluate(() => { const S = window.__vox.app.world.smoke; return [S.fire.n, S.smoke.n]; });
  console.log(T, st.join('/'));
}
console.log(JSON.stringify(info), errs.filter((e) => /PAGEERROR|INVALID/.test(e)).slice(0, 3));
await browser.close(); srv.close();
