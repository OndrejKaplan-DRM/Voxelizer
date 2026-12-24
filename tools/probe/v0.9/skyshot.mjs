import fs from 'fs';
const H = await import(process.cwd() + '/test/h.mjs');
const srv = await H.serve();
const { browser, page, errs } = await H.open({ vp: { width: 960, height: 540 } });
await page.evaluate(() => { const a = window.__vox.app; a.hold = true; a._r = a.renderer.render; a.renderer.render = function () {}; a.startWorld('krajina', 1234); a.world._pr = a.world.post.render; a.world.post.render = () => {}; });
for (let i = 0; i < 900; i++) { const ok = await page.evaluate(() => { const v = window.__vox, w = v.app.world; v.step(1 / 30, 2); return !!(w.spawned && w.stats().pending === 0); }); if (ok) break; await page.waitForTimeout(50); }
await page.evaluate(() => { const a = window.__vox.app; a.renderer.render = a._r; a.world.post.render = a.world._pr; const p = a.world.player; p.fly = true; p.p.y += 25; });
const C = (process.env.C || 'den:0.42:0:sun:0.15,zapad:0.735:0:sun:0.05,noc:0.0:4:moon:0.25,hvezdy:0.02:0:up:0.9').split(',');
for (const c of C) {
  const [name, t, day, aim, pitch] = c.split(':');
  const png = await page.evaluate(([t, day, aim, pitch]) => {
    const v = window.__vox, a = v.app, w = a.world, p = w.player; w.sky.t = +t; w.sky.day = +day; w.sky.speed = 0; v.step(1 / 60, 1);
    const d = aim === 'sun' ? w.sky.u.sunDir.value : aim === 'moon' ? w.sky.u.moonDir.value : { x: 0.3, y: 0.8, z: 0.5 };
    p.yaw = Math.atan2(-d.x, -d.z); p.pitch = aim === 'up' ? +pitch : Math.asin(Math.max(-0.5, Math.min(0.9, d.y))) * 0.6 + +pitch; v.step(1 / 60, 1);
    a.renderOnce(); return a.renderer.domElement.toDataURL('image/png');
  }, [t, day, aim, pitch]);
  fs.writeFileSync(`test/out/probe/sky_${name}.png`, Buffer.from(png.split(',')[1], 'base64'));
}
console.log(errs.filter((e) => /PAGEERROR|INVALID|ERROR/.test(e)).slice(0, 3));
await browser.close(); srv.close();
