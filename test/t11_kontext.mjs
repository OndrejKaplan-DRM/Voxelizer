// Souhra vlastního GL terénu s Three.js (cíl kreslení, stav rozbalování textur) a ztráta a obnovení kontextu WebGL
// (TDR ovladače u slabého iGPU, uspání notebooku): hra nesmí spadnout ani zamrznout, terén se po obnovení postaví znovu
// z dat v paměti, textura požáru se vytvoří znovu a obraz je zase vidět.
import { serve, open } from './h.mjs';
const srv = await serve();
const { browser, page, errs } = await open();
const R = {}, bad = [];
await page.evaluate(() => { const a = window.__vox.app; a.hold = true; a.startGame('louka'); });
for (let i = 0; i < 900; i++) {
  const ok = await page.evaluate(() => { const v = window.__vox, w = v.app.world; v.step(1 / 30, 2); return !!(w && w.game && w.game.st === 'brief' && w.stats().pending === 0); });
  if (ok) break; await page.waitForTimeout(100);
}
await page.evaluate(() => { const G = window.__vox.app.world.game; G.start(); for (let i = 0; i < 200; i++) window.__vox.step(1 / 20, 1); });
// jas středu obrazu po vykreslení (stejná úloha jako render)
const shot = () => page.evaluate(() => {
  const a = window.__vox.app, w = a.world, gl = a.renderer.getContext();
  a.renderOnce(); const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, px = new Uint8Array(4 * 64 * 64);
  gl.readPixels((W >> 1) - 32, (H >> 1) - 64, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, px);
  let s = 0; for (let i = 0; i < px.length; i += 4) s += px[i] + px[i + 1] + px[i + 2];
  const t = w.terrain.stats; return { lum: +(s / (3 * 64 * 64)).toFixed(1), draws: t.draws, chunks: t.chunks, tris: t.tris };
});
// souhra s Three.js (deník 2026-12-14, dvě chyby):
// (a) terrain.draw volá resetState(), který zruší i cíl kreslení → v cestě přes cíl (DoF) by obloha šla do plátna a v obraze byla černá;
// (b) cizí stav rozbalování textur (FLIP_Y, ROW_LENGTH) nesmí převrátit ani rozházet tabulku chunků
R.gl = await page.evaluate(() => {
  const v = window.__vox, a = v.app, w = a.world, gl = a.renderer.getContext(), P = w.post, p = w.player;
  p.pitch = -0.35; v.step(1 / 60, 1);
  const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
  const grab = (x, y, ww, hh) => { const px = new Uint8Array(4 * ww * hh); gl.readPixels(x, y, ww, hh, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
  const avg = (px) => { const s = [0, 0, 0]; for (let i = 0; i < px.length; i += 4) { s[0] += px[i]; s[1] += px[i + 1]; s[2] += px[i + 2]; } return s.map((q) => +(q / (px.length / 4)).toFixed(1)); };
  const mad = (A, B) => { let s = 0; for (let i = 0; i < A.length; i += 4) s += Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]); return +(s / (A.length / 4 * 3)).toFixed(2); };
  const sky = () => avg(grab((W >> 1) - 32, H - 40, 64, 24)), ter = () => grab(0, 0, W, H >> 2);
  const e0 = P.enabled, l0 = P.lowFx;
  // (b) pohled dolů na terén: dvakrát stejný snímek = šum, pak s cizím stavem rozbalování
  P.enabled = false; P.lowFx = false; a.renderOnce(); const t1 = ter();
  a.renderOnce(); const t2 = ter();
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 200); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 1); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);   // platné, ale cizí hodnoty
  a.renderOnce(); const t3 = ter(), nDraw = w.terrain.stats.draws;
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  // (a) nad stromy a pohled vzhůru: horní okraj obrazu je jistě obloha
  const y0 = p.p.y, f0 = p.fly, sd = window.__vox.app.world.sky.u.sunDir.value; p.fly = true; p.p.y += 30; p.pitch = 0.6; p.yaw = Math.atan2(sd.x, sd.z); v.step(1 / 60, 1);   // zády ke slunci
  a.renderOnce(); const pD = P.path, sD = sky();
  P.enabled = true; a.renderOnce(); const pR = P.path, sR = sky();
  P.enabled = e0; P.lowFx = l0; p.p.y = y0; p.fly = f0; p.v.set(0, 0, 0);
  return { pD, pR, sD, sR, noise: mad(t1, t2), poison: mad(t1, t3), terAvg: avg(t1), nDraw };
});
if (R.gl.pD !== 'direct' || R.gl.pR !== 'rt') bad.push('cesty kreslení ' + R.gl.pD + '/' + R.gl.pR);
if (!(R.gl.sD[2] > R.gl.sD[0])) bad.push('horní okraj není obloha ' + JSON.stringify(R.gl.sD));
if (!(R.gl.sR[0] + R.gl.sR[1] + R.gl.sR[2] > 60) || R.gl.sR.some((c, i) => Math.abs(c - R.gl.sD[i]) > 30)) bad.push('obloha v cestě přes cíl ' + JSON.stringify([R.gl.sD, R.gl.sR]));
if (!(R.gl.nDraw > 256)) bad.push('málo dílčích kreslení pro zkoušku převrácení tabulky: ' + R.gl.nDraw);   // < 2 řádky tabulky by převrácení neodhalilo
if (!(R.gl.poison <= R.gl.noise + 3)) bad.push('cizí pixelStorei rozbil terén ' + JSON.stringify([R.gl.noise, R.gl.poison]));
await page.evaluate(() => { const w = window.__vox.app.world, p = w.player; p.pitch = -0.35; window.__vox.step(1 / 60, 1); });
R.before = await shot();
// ztráta kontextu
R.lost = await page.evaluate(async () => {
  const a = window.__vox.app, gl = a.renderer.getContext(), ext = gl.getExtension('WEBGL_lose_context');
  if (!ext) return { ext: false };
  const ev = new Promise((r) => a.renderer.domElement.addEventListener('webglcontextlost', () => r(true), { once: true }));
  ext.loseContext(); await ev; window.__vox.ext = ext;
  let threw = null; try { for (let i = 0; i < 30; i++) { window.__vox.step(1 / 20, 1); a.renderOnce(); } } catch (e) { threw = String(e); }
  return { ext: true, glLost: a.glLost, threw, burning: a.world.game.fire.stats.burning };
});
if (!R.lost.ext) bad.push('WEBGL_lose_context chybí (test nejde provést)');
if (R.lost.threw) bad.push('výjimka bez kontextu ' + R.lost.threw);
// obnovení
R.restored = await page.evaluate(async () => {
  const a = window.__vox.app, ext = window.__vox.ext;
  const ev = new Promise((r) => a.renderer.domElement.addEventListener('webglcontextrestored', () => r(true), { once: true }));
  ext.restoreContext(); await ev; await new Promise((r) => setTimeout(r, 50));
  return { glLost: a.glLost };
});
for (let i = 0; i < 600; i++) {
  const ok = await page.evaluate(() => { const v = window.__vox, w = v.app.world; v.step(1 / 30, 1); return w.stats().pending === 0; });
  if (ok) break; await page.waitForTimeout(100);
}
R.after = await shot();
R.after2 = await shot();
if (R.restored.glLost) bad.push('po obnovení stále glLost');
if (!(R.after2.chunks > 0.6 * R.before.chunks && R.after2.draws > 0)) bad.push('terén po obnovení chybí ' + JSON.stringify(R.after2));
if (!(R.after2.lum > 0.5 * R.before.lum)) bad.push('obraz po obnovení tmavý ' + JSON.stringify([R.before.lum, R.after2.lum]));
const pe = errs.filter((e) => /PAGEERROR|INVALID|GL_INVALID/.test(e));
if (pe.length) bad.push('chyby ' + pe.slice(0, 3).join(' | '));
R.errs = errs.slice(0, 6);
console.log(JSON.stringify(R));
await browser.close(); srv.close();
if (bad.length) { console.log('FAIL ' + bad.join('; ')); process.exit(1); } else console.log('OK');
