// snímek prohlídky z výšky: hned a po dostreamování
import { serve, open } from '../../../test/h.mjs';
import fs from 'fs';
const [X = -70, Z = 283, D = 290, YAW = 0, P = 0.75] = process.argv.slice(2).map(Number);
const srv = await serve(); const { browser, page } = await open();
await page.evaluate(() => { window.__vox.app.hold = true; window.__vox.app.startWorld('krajina', 1234); });
for (let i = 0; i < 500; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.spawned && v.app.world.stats().pending === 0; }); if (ok) break; await page.waitForTimeout(100); }
await page.evaluate(([X, Z, D, YAW, P]) => { const w = window.__vox.app.world, T = w.tour; T.enter(); T.T.set(X, 0, Z); T.cT.set(X, T.ground(X, Z), Z); T.D = T.cD = D; T.yaw = T.cYaw = YAW; T.pitch = T.cPitch = P; window.__vox.step(1 / 30, 2); }, [X, Z, D, YAW, P]);
const shot = async (name) => { const png = await page.evaluate(() => window.__vox.snap()); fs.writeFileSync('test/out/probe/' + name, Buffer.from(png.split(',')[1], 'base64')); };
if (process.env.ZOOM) { for (let i = 0; i < 20; i++) await page.evaluate(() => window.__vox.step(1 / 30, 3)); await page.evaluate((z) => { const T = window.__vox.app.world.tour; T.D = z; window.__vox.step(2 / 30, 30); }, +process.env.ZOOM); }
await shot('tour_a.png');
await page.evaluate(() => { const t = window.__vox.app.world.terrain, o = t.draw; t._o = o; t.draw = function (l, c, p) { if (p === 'water') return; return o.call(this, l, c, p); }; });
await shot('tour_a_nowater.png');
const holes = await page.evaluate(() => { const st = window.__vox.app.world.stream, out = [];
  // stejné krytí jako computeVisible (s hold): kořen bez krytí = díra; u částečného krytí najdi nejhlubší nekrytý uzel
  const rec = (c) => { if (!c.split || !c.kids) { if (st.shown(c)) return [c]; if (!c.hold) return null; const o = []; for (const k of c.hold) { const r = k.dead ? null : rec(k); if (!r) return null; o.push(...r); } return o; } const o = []; for (const k of c.kids) { const r = rec(k); if (!r) return st.shown(c) ? [c] : null; o.push(...r); } return o; };
  for (const r of st.roots) if (!rec(r) && st.inView(r)) out.push({ L: r.L, c: [r.cx, r.cy, r.cz], state: r.state, split: r.split, kids: r.kids ? r.kids.map((k) => (st.shown(k) ? 1 : 0) + ':' + k.state).join(',') : null, hold: r.hold ? r.hold.length : 0 });
  return { n: st.roots.length, holes: out.slice(0, 10), nh: out.length }; });
console.log('holes', JSON.stringify(holes));
const col = await page.evaluate(() => { const v = window.__vox, w = v.app.world, st = w.stream, cam = w.camera, T = w.tour;
  const dir = new (cam.position.constructor)(0.1, 0.5, 0.5).unproject(cam).sub(cam.position).normalize(), p = cam.position.clone(); let hit = null;
  for (let s = 0, k = 1; s < 4000; s += k, k = Math.min(10, k * 1.05)) { p.addScaledVector(dir, k); if (p.y <= T.ground(p.x, p.z)) { hit = [p.x, p.z]; break; } }
  if (!hit) return 'nohit'; const [x, z] = hit, out = [];
  for (const c of st.visible) { const sz = 32 * (0.01 * Math.pow(2, c.L)); if (x >= c.cx * sz && x < (c.cx + 1) * sz && z >= c.cz * sz && z < (c.cz + 1) * sz) out.push({ L: c.L, cy: c.cy, q: c.quads, gpu: !!c.gpu, st: c.state, mv: c.meshVer, ver: c.ver, uni: c.uni, data: !!c.data }); }
  return { hit: hit.map(Math.round), out }; });
console.log('col', JSON.stringify(col));
const ov = await page.evaluate(() => { const st = window.__vox.app.world.stream, L = st.drawList.filter((c) => c.gpu).map((c) => [c.gpu.q0, c.gpu.q0 + c.gpu.n, c.L, c.cx, c.cy, c.cz, !!c.hold]).sort((a, b) => a[0] - b[0]); const bad = []; for (let i = 1; i < L.length; i++) if (L[i][0] < L[i - 1][1]) bad.push([L[i - 1], L[i]]);
  const byL = {}; for (const c of st.drawList) { const k = 'L' + c.L; byL[k] = (byL[k] || 0) + 1; }
  const all = []; for (const W of st.lod.levels) for (const c of W.chunks.values()) if (c.gpu) all.push([c.gpu.q0, c.gpu.q0 + c.gpu.n, c.L, st.needed.has(c), !!c.dead]); all.sort((a, b) => a[0] - b[0]); const bad2 = []; for (let i = 1; i < all.length; i++) if (all[i][0] < all[i - 1][1]) bad2.push([all[i - 1], all[i]]);
  const t = window.__vox.app.world.terrain; return { n: L.length, bad: bad.slice(0, 4), byL, bad2: bad2.slice(0, 4), nb2: bad2.length, capU: t.capU, err: t.gl.getError() }; });
console.log('overlap', JSON.stringify(ov));
const dl = await page.evaluate(() => { const st = window.__vox.app.world.stream, L = st.drawList; const by = {}; for (const c of L) { const k = 'L' + c.L + (c.uni ? ' uni' + c.uni : ' data'); by[k] = (by[k] || 0) + 1; } return by; });
console.log('drawList', JSON.stringify(dl));
await page.evaluate(() => { const st = window.__vox.app.world.stream; st._dl = st.drawList; const o = st.computeVisible; st._cv = o; st.computeVisible = function () { o.call(this); this.drawList = this.drawList.filter((c) => c.uni); }; st.computeVisible(); });
await shot('tour_a_uni.png');
await page.evaluate(() => { const st = window.__vox.app.world.stream; st.computeVisible = st._cv; st.computeVisible(); });
const l8 = await page.evaluate(() => { const st = window.__vox.app.world.stream; return st.drawList.filter((c) => c.L === 8).map((c) => ({ c: [c.cx, c.cy, c.cz], q: c.quads, uni: c.uni, data: !!c.data, held: !!c._held, edited: !!c.edited, ver: c.ver, mv: c.meshVer })); });
console.log('L8', JSON.stringify(l8));
const side = async (name, px, py, pz, tx, ty, tz) => { const png = await page.evaluate(([px, py, pz, tx, ty, tz]) => { const v = window.__vox, w = v.app.world, cam = w.camera; w.tour.on = false; cam.position.set(px, py, pz); cam.lookAt(tx, ty, tz); cam.updateMatrixWorld(); w.post.focus = 300; w.post.tilt = 0; v.app.renderOnce(); const d = v.app.renderer.domElement.toDataURL('image/png'); w.tour.on = true; return d; }, [px, py, pz, tx, ty, tz]); fs.writeFileSync('test/out/probe/' + name, Buffer.from(png.split(',')[1], 'base64')); };
for (const LL of [3, 4, 5, 6, 7, 8, 9]) { await page.evaluate((LL) => { const st = window.__vox.app.world.stream; st.computeVisible = function () { st._cv.call(this); this.drawList = this.drawList.filter((c) => c.L === LL); }; st.computeVisible(); }, LL); await shot('tour_L' + LL + '.png'); }
await side('tour_side.png', 200, 120, 450, -70, 20, 450);
await page.evaluate(() => { const st = window.__vox.app.world.stream; st.computeVisible = st._cv; st.computeVisible(); });
const info = await page.evaluate(() => { const w = window.__vox.app.world, out = []; const L = [['scene', w.scene], ['fx', w.fxScene]]; for (const [nm, sc] of L) if (sc) sc.children.forEach((o, i) => out.push([nm, i, o.type, o.name || '', o.visible, o.isMesh ? (o.geometry && o.geometry.type) : '', o.position.toArray().map((v) => Math.round(v)), o.scale.toArray().map((v) => +v.toFixed(1))])); return out; });
console.log(JSON.stringify(info));
// po jednom skrýt a změřit změnu jasu v oblasti krabice (střed obrazu nahoře)
const base = await page.evaluate(() => { const v = window.__vox, c = v.app.renderer.domElement; v.renderOnce(); const g = document.createElement('canvas'); g.width = c.width; g.height = c.height; const x = g.getContext('2d'); x.drawImage(c, 0, 0); const d = x.getImageData(c.width * 0.4, c.height * 0.25, c.width * 0.2, c.height * 0.15).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return s / (d.length / 4); });
console.log('base', base);
await page.evaluate(() => { const t = window.__vox.app.world.terrain; t.draw = t._o; });
let k = 0; for (; k < 400; k++) { const p = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.stats().pending; }); if (p === 0) break; await page.waitForTimeout(50); }
await shot('tour_b.png'); console.log('settle', k);
await browser.close(); srv.close();
