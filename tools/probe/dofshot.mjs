import fs from 'fs';
const H = await import(process.cwd() + '/test/h.mjs');
const srv = await H.serve();
const { browser, page, errs } = await H.open({ vp: { width: 960, height: 540 } });
await page.evaluate(() => { const a = window.__vox.app; a.hold = true; a._r = a.renderer.render; a.renderer.render = function () {}; a.startWorld('krajina', 1234); a.world._pr = a.world.post.render; a.world.post.render = () => {}; });
for (let i = 0; i < 900; i++) { const ok = await page.evaluate(() => { const v = window.__vox, w = v.app.world; v.step(1 / 30, 2); return !!(w.spawned && w.stats().pending === 0); }); if (ok) break; await page.waitForTimeout(50); }
await page.evaluate(() => { const a = window.__vox.app; a.renderer.render = a._r; a.world.post.render = a.world._pr; });
const out = [];
for (const [name, pitch, on] of [['blizko', -0.55, 1], ['blizko0', -0.55, 0], ['dal', 0.02, 1]]) {
  const r = await page.evaluate(([pitch, on]) => {
    const v = window.__vox, a = v.app, w = a.world, p = w.player; w.sky.t = 0.4; w.sky.speed = 0; p.pitch = pitch; p.yaw = 2.2; w.post.enabled = !!on;
    for (let i = 0; i < 40; i++) v.step(1 / 30, 1);     // ostření se ustálí
    a.renderOnce(); return { png: a.renderer.domElement.toDataURL('image/png'), focus: +w.post.focus.toFixed(1), path: w.post.path };
  }, [pitch, on]);
  fs.writeFileSync(`test/out/probe/dof_${name}.png`, Buffer.from(r.png.split(',')[1], 'base64')); out.push([name, r.focus, r.path]);
}
console.log(JSON.stringify(out), errs.filter((e) => /PAGEERROR|INVALID|ERROR/.test(e)).slice(0, 3));
await browser.close(); srv.close();
