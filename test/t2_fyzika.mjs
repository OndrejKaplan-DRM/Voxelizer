// Fyzika hráče na ploché mapě: schod 1 voxel vyšlápne, zeď 3 voxely zastaví, krčení na hraně nespadne, skok, voda, létání.
import { serve, open } from './h.mjs';
const srv = await serve();
const { browser, page, errs } = await open();
await page.evaluate(() => { window.__vox.app.hold = true; window.__vox.app.startWorld('plocha', 77); });
for (let i = 0; i < 300; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.spawned && v.app.world.stream.stats.genQ === 0; }); if (ok) break; await page.waitForTimeout(100); }
const R = await page.evaluate(() => {
  const v = window.__vox, w = v.app.world, p = w.player, B = v.B, out = {};
  const run = (keys, s) => { for (let i = 0; i < s * 60; i++) p.update(1 / 60, { keys }); };
  const reset = (x, z) => { p.p.set(x, 10.5, z); p.v.set(0, 0, 0); p.yaw = 0; p.fly = false; run({}, 0.5); };
  // povrch: y=20 voxel tráva → podlaha 10,5 m
  reset(0.25, 0.25); out.floorY = +p.p.y.toFixed(3); out.ground = p.ground;
  // schod 1 voxel ve směru -Z (yaw 0 = dopředu -Z)
  for (let x = -4; x <= 4; x++) w.edit(x, 21, -6, B.kamen);
  let my = 0; for (let i = 0; i < 90; i++) { p.update(1 / 60, { keys: { fwd: true } }); my = Math.max(my, p.p.y); } out.step1 = { y: +my.toFixed(2), z: +p.p.z.toFixed(2) };
  // zeď 3 voxely
  reset(10.25, 0.25);
  for (let x = 16; x <= 26; x++) for (let y = 21; y <= 23; y++) w.edit(x, y, -6, B.kamen);
  run({ fwd: true }, 2); out.wall3 = { z: +p.p.z.toFixed(2), blocked: p.p.z > -3.0 };
  // skok přes zeď 2 voxely (1 m) – s rozběhem
  reset(30.25, 0.25);
  for (let x = 56; x <= 66; x++) for (let y = 21; y <= 22; y++) w.edit(x, y, -6, B.kamen);
  for (let i = 0; i < 120; i++) p.update(1 / 60, { keys: { fwd: true, run: true, jump: i > 30 && i < 40, jumpPressed: i === 31 } });
  out.jump2 = { z: +p.p.z.toFixed(2), over: p.p.z < -3.5 };
  // krčení na hraně jámy
  reset(50.25, 0.25);
  for (let x = 96; x <= 106; x++) for (let z = -14; z <= -6; z++) for (let y = 15; y <= 20; y++) w.edit(x, y, z, 0);
  run({ fwd: true, crouch: true }, 3); out.crouchEdge = { y: +p.p.y.toFixed(2), z: +p.p.z.toFixed(2), safe: p.p.y > 10.4 };
  // bez krčení spadne
  run({ fwd: true }, 2); out.fall = { y: +p.p.y.toFixed(2) };
  // voda: bazén a plavání nahoru
  reset(70.25, 0.25);
  for (let x = 136; x <= 146; x++) for (let z = -6; z <= 6; z++) for (let y = 14; y <= 20; y++) w.edit(x, y, z, B.voda);
  p.p.set(70.75, 8, 0.25); p.v.set(0, 0, 0); run({}, 1); out.sink = { y: +p.p.y.toFixed(2), water: p.inWater };
  run({ jump: true }, 2); out.swimUp = { y: +p.p.y.toFixed(2), water: p.inWater, head: p.headWater };
  // létání
  reset(-20.25, 0.25); p.fly = true; run({ jump: true }, 1); out.fly = { y: +p.p.y.toFixed(2), fly: p.fly };
  return out;
});
R.errs = errs.filter((e) => !e.includes('ReadPixels'));
const ok = R.ground && R.step1.y > 10.9 && R.wall3.blocked && R.jump2.over && R.crouchEdge.safe && R.fall.y < 10 && R.sink.water && R.swimUp.y > R.sink.y && R.fly.y > 14 && !R.errs.length;
console.log(JSON.stringify(R), ok ? 'OK' : 'SELHALO');
await browser.close(); srv.close();
process.exit(ok ? 0 : 1);
