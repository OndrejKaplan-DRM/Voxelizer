// Fyzika hráče na ploché mapě (rozměry v metrech, voxel 1 cm): schod 25 cm vyšlápne, zeď 1,5 m zastaví, krčení na hraně nespadne, skok, voda, létání.
import { serve, open } from './h.mjs';
const srv = await serve();
const { browser, page, errs } = await open();
await page.evaluate(() => { window.__vox.app.hold = true; window.__vox.app.startWorld('plocha', 77); });
for (let i = 0; i < 300; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.spawned; }); if (ok) break; await page.waitForTimeout(100); }
const R = await page.evaluate(() => {
  const v = window.__vox, w = v.app.world, p = w.player, B = v.B, out = {}, VS = 0.01;
  // kvádr v metrech [x0,x1) × [y0,y1) × [z0,z1)
  const box = (x0, y0, z0, x1, y1, z1, val) => { w.region(Math.round(x0 / VS), Math.round(y0 / VS), Math.round(z0 / VS), Math.round(x1 / VS) - 1, Math.round(y1 / VS) - 1, Math.round(z1 / VS) - 1, () => val); w.commit(); };
  const run = (keys, s) => { for (let i = 0; i < s * 60; i++) p.update(1 / 60, { keys }); };
  const reset = (x, z) => { p.p.set(x, 10.29, z); p.v.set(0, 0, 0); p.yaw = 0; p.fly = false; run({}, 0.5); };
  // povrch plochy: 10,24 m
  reset(0.25, 0.25); out.floorY = +p.p.y.toFixed(3); out.ground = p.ground;
  // schod 1 voxel ve směru -Z (yaw 0 = dopředu -Z)
  box(-1, 10.24, -3.5, 1.5, 10.49, -2.5, B.kamen);
  let my = 0; for (let i = 0; i < 90; i++) { p.update(1 / 60, { keys: { fwd: true } }); my = Math.max(my, p.p.y); } out.step1 = { y: +my.toFixed(2), z: +p.p.z.toFixed(2) };
  // zeď 3 voxely
  reset(10.25, 0.25);
  box(8, 10.24, -3.2, 13, 11.74, -2.8, B.kamen);
  run({ fwd: true }, 2); out.wall3 = { z: +p.p.z.toFixed(2), blocked: p.p.z > -3.0 };
  // skok přes zídku 0,8 m – s rozběhem
  reset(30.25, 0.25);
  box(28, 10.24, -3.2, 33, 11.04, -2.8, B.kamen);
  for (let i = 0; i < 120; i++) p.update(1 / 60, { keys: { fwd: true, run: true, jump: i > 30 && i < 40, jumpPressed: i === 31 } });
  out.jump2 = { z: +p.p.z.toFixed(2), over: p.p.z < -3.5 };
  // krčení na hraně jámy
  reset(50.25, 0.25);
  box(48, 7.24, -7, 53, 10.24, -3, 0);
  run({ fwd: true, crouch: true }, 3); out.crouchEdge = { y: +p.p.y.toFixed(2), z: +p.p.z.toFixed(2), safe: p.p.y > 10.14 };
  // bez krčení spadne
  run({ fwd: true }, 2); out.fall = { y: +p.p.y.toFixed(2) };
  // voda: bazén a plavání nahoru
  reset(70.25, 0.25);
  box(69, 7.24, -1, 72, 10.24, 1.5, B.voda);
  p.p.set(70.25, 8.24, 0.25); p.v.set(0, 0, 0); run({}, 1); out.sink = { y: +p.p.y.toFixed(2), water: p.inWater };
  run({ jump: true }, 2); out.swimUp = { y: +p.p.y.toFixed(2), water: p.inWater, head: p.headWater };
  // létání
  reset(-20.25, 0.25); p.fly = true; run({ jump: true }, 1); out.fly = { y: +p.p.y.toFixed(2), fly: p.fly };
  // uvíznutí ve hmotě: blok kolem hráče → vyprostí se nahoru
  reset(90.25, 0.25); box(89.5, 10.24, -0.5, 91, 12.4, 1, B.kamen); p.applyCamera(w.camera, 0); w.guardCamera(0.1);
  out.unstick = { p: p.p.toArray().map((q) => +q.toFixed(2)), ok: Math.hypot(p.p.x - 90.25, p.p.y - 10.24, p.p.z - 0.25) > 0.5 };
  // průchod zdmi: kamera ve zdi → ztmavení
  reset(95.25, 0.25); p.noclip = true; box(94.5, 10.24, -0.5, 96, 13, 1, B.kamen); p.applyCamera(w.camera, 0); w.guardCamera(0.5);
  out.inside = +w.inside.toFixed(2); p.noclip = false;
  return out;
});
R.errs = errs.filter((e) => !e.includes('ReadPixels'));
const ok = R.ground && R.step1.y > 10.44 && R.wall3.blocked && R.jump2.over && R.crouchEdge.safe && R.fall.y < 9.74 && R.sink.water && R.swimUp.y > R.sink.y && R.fly.y > 14.4 && R.unstick.ok && R.inside > 0.5 && !R.errs.length;
console.log(JSON.stringify(R), ok ? 'OK' : 'SELHALO');
await browser.close(); srv.close();
process.exit(ok ? 0 : 1);
