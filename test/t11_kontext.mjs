// Ztráta a obnovení kontextu WebGL (TDR ovladače u slabého iGPU, uspání notebooku): hra nesmí spadnout ani zamrznout,
// terén se po obnovení postaví znovu z dat v paměti, textura požáru se vytvoří znovu a obraz je zase vidět.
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
await page.evaluate(() => { const w = window.__vox.app.world, p = w.player; p.pitch = -0.35; });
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
