// Dílna: ovládání kamery (šipky, WASD, Q/E, kolečko, pravé tažení), pravé klepnutí = opak nástroje, dvojklik = zaměření.
import { serve, open, snap } from './h.mjs';
import fs from 'fs';
fs.mkdirSync('test/out', { recursive: true });
const srv = await serve();
const { browser, page, errs } = await open();
const R = {}, bad = [];
await page.evaluate(() => { window.__vox.app.hold = true; const ed = window.__vox.app.editor; ed.generate('krychle', { a: 12, b: 12, c: 12 }, true); window.__vox.step(1 / 60, 2); });
const cam = () => page.evaluate(() => { const c = window.__vox.app.editor.camera, k = window.__vox.app.editor.controls; return { p: c.position.toArray(), q: c.quaternion.toArray(), d: k.dist }; });
const hold = async (code, n = 20) => { await page.keyboard.down(code); for (let i = 0; i < n; i++) await page.evaluate(() => window.__vox.step(1 / 60, 1)); await page.keyboard.up(code); await page.evaluate(() => window.__vox.step(1 / 60, 1)); };
await page.mouse.move(640, 360);
const c0 = await cam();
const ang = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.q[0] * b.q[0] + a.q[1] * b.q[1] + a.q[2] * b.q[2] + a.q[3] * b.q[3])));
for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS', 'KeyQ', 'KeyE']) {
  const a = await cam(); await hold(k); const b = await cam(); R[k] = +ang(a, b).toFixed(2); if (R[k] < 0.3) bad.push('klávesa ' + k + ' neotáčí');
}
// přes pól: 3 s šipka nahoru = víc než 180°
{ await hold('ArrowUp', 120); const c = await cam(); R.overPole = c.p.map((v) => +v.toFixed(2)); }
await page.keyboard.press('Home'); await page.evaluate(() => window.__vox.step(1 / 60, 2));
R.homeOk = ang(await cam(), c0) < 0.01; if (!R.homeOk) bad.push('Home nevrací pohled');
// kolečko
{ const a = await cam(); await page.mouse.wheel(0, -300); await page.evaluate(() => window.__vox.step(1 / 60, 1)); const b = await cam(); R.zoom = [a.d, b.d].map((v) => +v.toFixed(2)); if (!(b.d < a.d * 0.9)) bad.push('kolečko nepřibližuje'); }
// pravé tažení
{ const a = await cam(); await page.mouse.move(640, 360); await page.mouse.down({ button: 'right' }); await page.mouse.move(760, 400, { steps: 8 }); await page.mouse.up({ button: 'right' }); await page.evaluate(() => window.__vox.step(1 / 60, 1)); const b = await cam(); R.rdrag = +ang(a, b).toFixed(2); if (R.rdrag < 0.2) bad.push('pravé tažení neotáčí'); }
await page.keyboard.press('Home'); await page.evaluate(() => window.__vox.step(1 / 60, 5));
// míř na krychli: najdi pixel s voxelem
const pt = await page.evaluate(() => { const ed = window.__vox.app.editor, el = window.__vox.app.renderer.domElement, r = el.getBoundingClientRect();
  for (let y = 0.3; y < 0.9; y += 0.02) for (let x = 0.3; x < 0.7; x += 0.02) { ed.mouse.set(x * 2 - 1, -(y * 2 - 1)); const h = ed.pickRay(); if (h && !h.floor) return [r.left + x * r.width, r.top + y * r.height]; } return null; });
if (!pt) bad.push('nenašla jsem krychli na obrazovce');
else {
  const n0 = await page.evaluate(() => window.__vox.app.editor.count());
  await page.mouse.move(pt[0], pt[1]); await page.mouse.click(pt[0], pt[1], { button: 'right' }); await page.evaluate(() => window.__vox.step(1 / 60, 1));
  const n1 = await page.evaluate(() => window.__vox.app.editor.count()); R.rclick = [n0, n1]; if (n1 !== n0 - 1) bad.push('pravé klepnutí nemaže');
  const d0 = (await cam()).d;
  await page.mouse.dblclick(pt[0], pt[1]); await page.evaluate(() => window.__vox.step(1 / 60, 1));
  const n2 = await page.evaluate(() => window.__vox.app.editor.count()); const c = await cam();
  R.dbl = { count: n2, d: +c.d.toFixed(2), d0: +d0.toFixed(2) }; if (!(c.d < d0)) bad.push('dvojklik nezaměřil'); if (n2 - n1 > 1) bad.push('dvojklik nechal 2 voxely');
}
await snap(page, 'test/out/dilna_cam.png');
console.log(JSON.stringify(R)); const e = errs.filter((x) => !x.includes('ReadPixels')); if (e.length) bad.push(...e.slice(0, 5));
console.log(bad.length ? 'CHYBY: ' + bad.join(' | ') : 'OK');
await browser.close(); srv.close(); process.exit(bad.length ? 1 : 0);
