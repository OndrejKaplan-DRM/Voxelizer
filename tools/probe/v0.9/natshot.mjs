import fs from 'fs';
const H = await import(process.cwd() + '/test/h.mjs');
const srv = await H.serve();
const { browser, page, errs } = await H.open({ vp: { width: 960, height: 540 } });
const X = +(process.env.X || 11), Z = +(process.env.Z || 17), Y = +(process.env.Y || 14), YAW = +(process.env.YAW || 0.8), PITCH = +(process.env.PITCH || -0.5);
await page.evaluate(([X, Z]) => { const a = window.__vox.app; a.hold = true; a._r = a.renderer.render; a.renderer.render = function () {}; a.startWorld('krajina', 1234); const w = a.world; w._pr = w.post.render; w.post.render = () => {}; w.player.p.set(X, 40, Z); w.player.fly = true; }, [X, Z]);
for (let i = 0; i < 1200; i++) { const ok = await page.evaluate(() => { const v = window.__vox, w = v.app.world; v.step(1 / 30, 2); return !!(w.spawned && w.stats().pending === 0); }); if (ok) break; await page.waitForTimeout(50); }
const png = await page.evaluate(([X, Z, Y, YAW, PITCH]) => { const v = window.__vox, a = v.app, w = a.world, p = w.player; a.renderer.render = a._r; w.post.render = w._pr; p.p.set(X, Y + 20, Z); p.fly = true; p.yaw = YAW; p.pitch = PITCH; w.sky.t = 0.4; w.sky.speed = 0; for (let i = 0; i < 30; i++) v.step(1 / 30, 1); a.renderOnce(); return a.renderer.domElement.toDataURL('image/png'); }, [X, Z, Y, YAW, PITCH]);
fs.writeFileSync(process.env.OUT || 'test/out/probe/nat.png', Buffer.from(png.split(',')[1], 'base64'));
console.log(errs.filter((e) => /PAGEERROR|INVALID|ERROR/.test(e)).slice(0, 3));
await browser.close(); srv.close();
