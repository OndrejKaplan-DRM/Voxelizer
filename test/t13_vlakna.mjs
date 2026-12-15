// Vlákna: náhled souboru v okně claude.ai neumí Worker z blob: (přepisuje na blob-request://). Pool zkusí data: URL,
// pak hlavní vlákno; worker, který se vytvoří, ale neozve (CSP načtení), se pozná pingem. Ve všech případech se svět načte.
import { serve, open } from './h.mjs';
const srv = await serve();
const R = {}, bad = [];
const V = {
  dataUrl: `(() => { const W = window.Worker; window.Worker = function (u, o) { if (String(u).startsWith('blob:')) throw new DOMException("Failed to construct 'Worker': Script at 'blob-request://blob-1' cannot be accessed from origin 'https://www.claudeusercontent.com'.", 'SecurityError'); return new W(u, o); }; })();`,
  zadne: `(() => { window.Worker = function () { throw new DOMException("Failed to construct 'Worker'", 'SecurityError'); }; })();`,
  mlci: `(() => { window.Worker = function () { this.postMessage = () => {}; this.terminate = () => {}; }; })();`,
};
for (const [name, init] of Object.entries(V)) {
  const { browser, page, errs } = await open({ init });
  const t0 = Date.now();
  await page.evaluate(() => { const a = window.__vox.app; a.renderer.render = function () {}; a.hold = true; a.startWorld('krajina', 1234); a.world.post.render = () => {}; });
  let ok = false;
  for (let i = 0; i < 900 && !ok; i++) { ok = await page.evaluate(() => { const v = window.__vox, w = v.app.world; v.step(1 / 30, 1); return !!(w.spawned && w.stats().pending === 0); }); if (!ok) await page.waitForTimeout(30); }
  const s = await page.evaluate(() => { const a = window.__vox.app, P = a.pool; return { via: P.via, fallback: P.fallback, why: (P.why || '').slice(0, 60), spawned: a.world.spawned, chunks: a.world.stats().chunks }; });
  R[name] = { ...s, sec: (Date.now() - t0) / 1000, warn: errs.filter((e) => /Workery nejdou/.test(e)).length };
  const want = name === 'dataUrl' ? 'data' : 'main';
  if (s.via !== want) bad.push(`${name}: cesta ${s.via}, čekáno ${want}`);
  if (!ok) bad.push(`${name}: svět se nenačetl (${JSON.stringify(s)})`);
  if (R[name].warn) bad.push(`${name}: strašidelné varování v konzoli`);
  const pe = errs.filter((e) => /PAGEERROR/.test(e)); if (pe.length) bad.push(name + ': ' + pe[0]);
  await browser.close();
}
console.log(JSON.stringify(R));
srv.close();
if (bad.length) { console.log('FAIL ' + bad.join('; ')); process.exit(1); } else console.log('OK');
