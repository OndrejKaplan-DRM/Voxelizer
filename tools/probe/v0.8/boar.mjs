// divočák: 12 opakování scénáře 8 z t7 v jedné stránce (cwd = repo, které se testuje)
const H = await import(process.cwd() + '/test/h.mjs');
const srv = await H.serve();
const { browser, page, errs } = await H.open();
await page.evaluate(() => { window.__vox.app.hold = true; window.__vox.app.startWorld('krajina', 1234); });
for (let i = 0; i < 500; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.spawned && v.app.world.stats().pending === 0; }); if (ok) break; await page.waitForTimeout(120); }
const setup = (a) => page.evaluate((a) => {
  const w = window.__vox.app.world, A = w.animals, p = w.player; A.list.length = 0; A.spawnT = 1e9; w.sky.t = a.t ?? 0.4; p.crouch = !!a.crouch;
  const out = [];
  for (const [k, dx, dz, o] of a.list) { const x = p.p.x + dx, z = p.p.z + dz, y = A.groundAt(x, z); const q = A.add(k, x, y, z, 900 + out.length, 1); Object.assign(q, o || {}); out.push(q.id); }
  return out;
}, a);
const step = (s) => page.evaluate((s) => window.__vox.step(1 / 30, Math.round(s * 30)), s);
const res = [];
for (let k = 0; k < (+process.env.N || 12); k++) {
  await page.evaluate(() => { const w = window.__vox.app.world, p = w.player; p.hp = 100; p.dead = false; w.animals.charges = 0; });
  await setup({ list: [['divocak', 5, 0, { hunger: 0, thirst: 0, tired: 0 }], ['divocak', 7, 1, { hunger: 0, thirst: 0, tired: 0, age: 0.3 }]] });
  await page.evaluate(() => { const A = window.__vox.app.world.animals; A.list[1].herd = A.list[0].herd; });
  let b = null, minD = 99, maxUp = -99;
  for (let i = 0; i < 16; i++) { await step(0.5); b = await page.evaluate(() => { const w = window.__vox.app.world; const a = w.animals.list[0], p = w.player.p; return { hp: w.player.hp, charges: w.animals.charges || 0, st: a.st, d: +Math.hypot(a.x - p.x, a.z - p.z).toFixed(2), dy: +(p.y - a.y).toFixed(2), py: +p.y.toFixed(2) }; }); minD = Math.min(minD, b.d); maxUp = Math.max(maxUp, -b.dy); if (b.charges) break; }
  res.push({ ok: b.charges === 1 && b.hp < 100, minD, boarAbove: +maxUp.toFixed(2), py: b.py, st: b.st });
}
console.log(JSON.stringify({ n: res.length, ok: res.filter((r) => r.ok).length, res }));
await browser.close(); srv.close();
