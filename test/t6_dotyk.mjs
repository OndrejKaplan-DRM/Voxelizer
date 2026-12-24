// Dotykové ovládání na emulovaném telefonu (na výšku i na šířku) a tabletu: zapnutí, rozložení (nic nezakrývá střed obrazu),
// joystick = chůze, tažení = rozhlížení, klepnutí = stavba, tlačítko skoku; Dílna: 1 prst kreslí, 2 prsty přiblíží, dvojí klepnutí zaměří.
import { serve, open } from './h.mjs';
import fs from 'fs';
fs.mkdirSync('test/out', { recursive: true });
const srv = await serve();
const DEV = [['telefon', { width: 393, height: 851 }, 2.75], ['telefon_sirka', { width: 851, height: 393 }, 2.75], ['tablet', { width: 820, height: 1180 }, 2]];
const bad = [], R = {};
// syntetické dotyky (PointerEvent typu touch)
const T = (page, type, el, id, x, y) => page.evaluate(([type, sel, id, x, y]) => {
  const t = sel === 'canvas' ? document.getElementById('c') : document.querySelector(sel);
  t.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true }));
}, [type, el, id, x, y]);
for (const [name, vp, dpr] of DEV) {
  const { browser, page, errs } = await open({ vp, ctx: { hasTouch: true, isMobile: true, deviceScaleFactor: 1 } });
  const r = R[name] = {};
  await page.evaluate(() => { window.__vox.app.hold = true; });
  r.touchOn = await page.evaluate(() => document.body.dataset.touch === '1');
  // Dílna: lišta, kreslení jedním prstem, přiblížení dvěma, dvojí klepnutí
  await page.evaluate(() => window.__vox.step(1 / 60, 2));
  r.ed = {};
  const cx = vp.width / 2, cy = vp.height / 2;
  r.ed.n0 = await page.evaluate(() => window.__vox.app.editor.count());
  await T(page, 'pointerdown', 'canvas', 1, cx, cy); await T(page, 'pointerup', 'canvas', 1, cx, cy);
  await page.evaluate(() => window.__vox.step(1 / 60, 2));
  r.ed.n1 = await page.evaluate(() => window.__vox.app.editor.count());
  r.ed.d0 = await page.evaluate(() => window.__vox.app.editor.controls.dist);
  await T(page, 'pointerdown', 'canvas', 1, cx - 40, cy); await T(page, 'pointerdown', 'canvas', 2, cx + 40, cy);
  for (let i = 1; i <= 8; i++) { await T(page, 'pointermove', 'canvas', 1, cx - 40 - i * 12, cy); await T(page, 'pointermove', 'canvas', 2, cx + 40 + i * 12, cy); }
  await T(page, 'pointerup', 'canvas', 1, cx - 136, cy); await T(page, 'pointerup', 'canvas', 2, cx + 136, cy);
  r.ed.d1 = await page.evaluate(() => window.__vox.app.editor.controls.dist);
  r.ed.n2 = await page.evaluate(() => window.__vox.app.editor.count());
  await page.waitForTimeout(400);
  await T(page, 'pointerdown', 'canvas', 1, cx, cy); await T(page, 'pointerup', 'canvas', 1, cx, cy);
  await T(page, 'pointerdown', 'canvas', 1, cx, cy); await T(page, 'pointerup', 'canvas', 1, cx, cy);
  r.ed.n3 = await page.evaluate(() => window.__vox.app.editor.count());
  r.ed.d3 = await page.evaluate(() => window.__vox.app.editor.controls.dist);
  await page.evaluate(() => window.__vox.step(1 / 60, 2));
  await page.screenshot({ path: `test/out/dotyk_dilna_${name}.png` });
  if (!(r.ed.n1 > r.ed.n0)) bad.push(name + ': jeden prst nekreslí');
  if (!(r.ed.d1 < r.ed.d0 * 0.8)) bad.push(name + ': roztažení nepřiblížilo');
  if (r.ed.n2 !== r.ed.n1) bad.push(name + ': dva prsty kreslily');
  if (r.ed.n3 !== r.ed.n2) bad.push(name + ': dvojí klepnutí kreslilo');
  // Svět
  await page.evaluate(() => window.__vox.app.startWorld('plocha', 5));
  for (let i = 0; i < 400; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.spawned; }); if (ok) break; await page.waitForTimeout(120); }
  for (let i = 0; i < 20; i++) { await page.evaluate(() => window.__vox.step(1 / 30, 3)); await page.waitForTimeout(40); }
  // rozložení: obdélníky ovládacích prvků
  r.lay = await page.evaluate(() => {
    const W = innerWidth, H = innerHeight, rs = [];
    for (const s of ['.tstick', '.tpad', '#hotbar', '#top']) { const e = document.querySelector(s); if (!e) continue; const b = e.getBoundingClientRect(); if (b.width && getComputedStyle(e).display !== 'none') rs.push([s, b.left, b.top, b.right, b.bottom]); }
    const area = rs.filter((q) => q[0] !== '#top').reduce((a, q) => a + (q[3] - q[1]) * (q[4] - q[2]), 0) / (W * H);
    const cx0 = W * 0.3, cx1 = W * 0.7, cy0 = H * 0.3, cy1 = H * 0.7;
    const center = rs.filter((q) => q[1] < cx1 && q[3] > cx0 && q[2] < cy1 && q[4] > cy0).map((q) => q[0]);
    const over = []; for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) { const a = rs[i], b = rs[j]; if (a[1] < b[3] && a[3] > b[1] && a[2] < b[4] && a[4] > b[2]) over.push(a[0] + '×' + b[0]); }
    const off = rs.filter((q) => q[1] < -1 || q[2] < -1 || q[3] > W + 1 || q[4] > H + 1).map((q) => q[0]);
    return { area: +area.toFixed(3), center, over, off, locked: window.__vox.IN.locked };
  });
  if (r.lay.center.length) bad.push(name + ': střed zakrývá ' + r.lay.center.join(','));
  if (r.lay.over.length) bad.push(name + ': překryv ' + r.lay.over.join(','));
  if (r.lay.off.length) bad.push(name + ': mimo obrazovku ' + r.lay.off.join(','));
  if (r.lay.area > 0.2) bad.push(name + ': ovládání zabírá ' + r.lay.area);
  if (!r.lay.locked) bad.push(name + ': svět nehraje (locked false)');
  await page.evaluate(() => window.__vox.snap()); await page.screenshot({ path: `test/out/dotyk_svet_${name}.png` });
  // joystick nahoru 1 s → chůze vpřed
  const st = await page.evaluate(() => { const b = document.querySelector('.tstick').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
  const p0 = await page.evaluate(() => { const p = window.__vox.app.world.player; return [p.p.x, p.p.z, p.yaw]; });
  await T(page, 'pointerdown', '.tstick', 5, st[0], st[1]); await T(page, 'pointermove', '.tstick', 5, st[0], st[1] - 45);
  await page.evaluate(() => window.__vox.step(1 / 30, 30));
  await T(page, 'pointerup', '.tstick', 5, st[0], st[1] - 45);
  const p1 = await page.evaluate(() => { const p = window.__vox.app.world.player; return [p.p.x, p.p.z]; });
  r.walk = +Math.hypot(p1[0] - p0[0], p1[1] - p0[1]).toFixed(2);
  if (!(r.walk > 2)) bad.push(name + ': joystick nehýbe (' + r.walk + ' m)');
  // tažení po plátně → otočení
  await T(page, 'pointerdown', 'canvas', 6, cx, cy); await T(page, 'pointermove', 'canvas', 6, cx + 100, cy);
  await page.evaluate(() => window.__vox.step(1 / 30, 1));
  await T(page, 'pointerup', 'canvas', 6, cx + 100, cy);
  const yaw1 = await page.evaluate(() => window.__vox.app.world.player.yaw);
  r.turn = +(yaw1 - p0[2]).toFixed(2);
  if (!(r.turn < -0.2)) bad.push(name + ': tažení neotáčí ' + r.turn);
  // pohled dolů a klepnutí → stavba kostky
  // od 0.9.0 je na „1“ nálož – kostka (tráva) je ve slotu 2
  await page.evaluate(() => { const w = window.__vox.app.world, p = w.player; w.sel = 1; p.pitch = -1.0; window.__vox.step(1 / 30, 2); });
  const b0 = await page.evaluate(() => { const w = window.__vox.app.world; return w.world.edits.size; });
  await T(page, 'pointerdown', 'canvas', 7, cx, cy); await T(page, 'pointerup', 'canvas', 7, cx, cy);
  await page.evaluate(() => window.__vox.step(1 / 30, 3));
  r.placed = await page.evaluate(() => window.__vox.app.world.world.edits.size) - b0;
  if (!(r.placed > 0)) bad.push(name + ': klepnutí nestaví');
  // skok
  await page.evaluate(() => window.__vox.step(1 / 30, 20));
  const y0 = await page.evaluate(() => window.__vox.app.world.player.p.y);
  await T(page, 'pointerdown', '.tb[data-id=jump]', 8, 0, 0);
  await page.evaluate(() => window.__vox.step(1 / 60, 10));
  await T(page, 'pointerup', '.tb[data-id=jump]', 8, 0, 0);
  r.jump = +((await page.evaluate(() => window.__vox.app.world.player.p.y)) - y0).toFixed(2);
  if (!(r.jump > 0.2)) bad.push(name + ': skok ' + r.jump);
  const E = errs.filter((e) => !e.includes('ReadPixels') && !e.includes('GPU stall'));
  if (E.length) bad.push(name + ': ' + E.slice(0, 2).join(' | '));
  await browser.close();
}
console.log(JSON.stringify(R));
console.log(bad.length ? 'FAIL ' + bad.join(' | ') : 'OK');
srv.close(); process.exit(bad.length ? 1 : 0);
