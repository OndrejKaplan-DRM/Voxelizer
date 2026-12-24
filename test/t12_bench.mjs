// Benchmark z menu (to jediné Ondra spustí na T460, aby zjistil skutečné FPS): s předehřátou misí v pozadí
// musí měřit svět mise (ne Dílnu), požár musí během měření běžet (otevřený panel hru nepozastaví), panel s výsledkem
// musí zůstat vidět a měřicí scéna se pak zahodí a předehřeje se čerstvá mise. Kreslení je vypnuté (swiftshader),
// měří se tok, ne čísla.
import { serve, open } from './h.mjs';
const srv = await serve();
const { browser, page, errs } = await open({ menu: true, prewarm: true });
const R = {}, bad = [];
await page.evaluate(() => {
  const a = window.__vox.app; a.renderer.render = function () {};
  const o = a.startGame.bind(a); a.startGame = (...x) => { const r = o(...x); if (a.world) a.world.post.render = () => {}; return r; };
  if (a.world) a.world.post.render = () => {};
  a.benchN = 30; a.benchPre = 20;
});
// předehřátá mise musí existovat dřív, než se benchmark spustí (jinak se testuje jiná větev)
for (let i = 0; i < 100; i++) { if (await page.evaluate(() => !!(window.__vox.app.world && window.__vox.app.world.prewarm))) break; await page.waitForTimeout(100); }
R.pre = await page.evaluate(() => { const a = window.__vox.app; return { prewarm: !!(a.world && a.world.prewarm), mode: a.mode }; });
if (!R.pre.prewarm) bad.push('předehřátá mise chybí ' + JSON.stringify(R.pre));
const click = (sel) => page.evaluate((sel) => { const b = document.querySelector(sel); const r = b.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); const hit = top === b || b.contains(top); b.click(); return hit; }, sel);
R.hitMenu = await click('#mBench');
// stav v okamžiku, kdy benchmark začne měřit (MutationObserver – krátké měření se mezi dotazy testu nestihne zachytit)
await page.evaluate(() => {
  const o = document.querySelector('#benchOut');
  new MutationObserver(() => {
    if (window.__mid || !o.textContent.startsWith('Měřím')) return;
    const a = window.__vox.app, G = a.world && a.world.game;
    window.__mid = { mode: a.mode, bench: document.querySelector('#bench').classList.contains('show'), brief: document.querySelector('#fireBrief').classList.contains('show'), st: G && G.st, burning: G && G.fire.stats.burning };
  }).observe(o, { childList: true, characterData: true, subtree: true });
});
R.hitRun = await click('#benchRun');
if (!R.hitMenu || !R.hitRun) bad.push('tlačítka benchmarku překrytá ' + JSON.stringify([R.hitMenu, R.hitRun]));
// během měření: svět mise, panel benchmarku vidět, brífink ne
let mid = null, done = false; const t0 = Date.now();
for (let i = 0; i < 2400 && !done; i++) {
  await page.waitForTimeout(100);
  const s = await page.evaluate(() => { const a = window.__vox.app, o = document.querySelector('#benchOut').textContent; return { mid: window.__mid || null, end: !!a.lastBench || /selhal/.test(o) }; });
  mid = s.mid; done = s.end;
}
R.mid = mid; R.sec = Math.round((Date.now() - t0) / 1000);
if (!mid) bad.push('měření nezačalo');
else if (mid.mode !== 'world' || !mid.bench || mid.brief || mid.st !== 'play') bad.push('stav během měření ' + JSON.stringify(mid));
R.end = await page.evaluate(() => {
  const a = window.__vox.app, B = a.lastBench, o = document.querySelector('#benchOut').textContent;
  return { text: o.split('\n').filter((l) => /Snímků|Terén|selhal|120 FPS|60 FPS/.test(l)), n: B && B.n, burning: B && B.burning, draws: B && B.draws, bench: document.querySelector('#bench').classList.contains('show'),
    panels: [...document.querySelectorAll('.panel.show')].map((e) => e.id), mode: a.mode, hold: a.hold, benchOn: a.benchOn, prewarm: !!(a.world && a.world.prewarm), mission: a.world && a.world.game && a.world.game.M.id, btn: document.querySelector('#benchRun').disabled };
});
if (!R.end.text.some((l) => l.startsWith('Snímků:'))) bad.push('chybí výsledek ' + JSON.stringify(R.end.text));
if (R.end.text.some((l) => /selhal/.test(l))) bad.push('benchmark selhal');
if (!(R.end.n >= 20)) bad.push('málo snímků ' + R.end.n);
if (!(R.end.burning > 0)) bad.push('požár během benchmarku neběžel (pozastavený panelem?)');
if (!R.end.bench || R.end.panels.length !== 1) bad.push('panel s výsledkem ' + JSON.stringify(R.end.panels));
if (R.end.mode !== 'editor' || R.end.hold || R.end.benchOn || R.end.btn) bad.push('úklid po benchmarku ' + JSON.stringify(R.end));
if (!R.end.prewarm || R.end.mission !== 'louka') bad.push('po benchmarku není čerstvá předehřátá mise ' + JSON.stringify(R.end));
const pe = errs.filter((e) => /PAGEERROR|INVALID/.test(e));
if (pe.length) bad.push('chyby ' + pe.slice(0, 3).join(' | '));
console.log(JSON.stringify(R));
await browser.close(); srv.close();
if (bad.length) { console.log('FAIL ' + bad.join('; ')); process.exit(1); } else console.log('OK');
