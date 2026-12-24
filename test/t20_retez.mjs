// Řetězová reakce: rozložení odpovídá fyzice (kroky v dosahu přenosu, mezery za ním), odpal zblízka odmítnut,
// bez relé se řetěz zastaví, s relé uprostřed mezer dojde daleko (aspoň 2 hvězdy); hodnocení, další úroveň, bez chyb stránky.
import { serve, open } from './h.mjs';
const srv = await serve(); const { browser, page, errs } = await open();
const bad = [], R = {};
await page.evaluate(() => { window.__vox.app.hold = true; window.__vox.app.startWorld('krajina', 1234); });
for (let i = 0; i < 500; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.spawned && v.app.world.stats().pending === 0; }); if (ok) break; await page.waitForTimeout(100); }
const run = (relays) => page.evaluate(async (relays) => {
  const v = window.__vox, w = v.app.world, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  if (w.chain) { w.chain.dispose(); w.chain = null; }
  w.startChain(1); const C = w.chain, it = C.items, rs = (await import('data:text/javascript,')) && null;
  // geometrie: po sobě jdoucí nálože – mezera (gap) je za přenosem, ostatní kroky v něm
  const T = it.filter((c) => c.kind !== 'relay'), I = (c) => 0.6 * Math.cbrt(c.kg * 10);
  const steps = []; for (let i = 1; i < T.length; i++) { const d = Math.hypot(T[i].x - T[i - 1].x, T[i].z - T[i - 1].z); steps.push(+(d / Math.max(I(T[i]), I(T[i - 1]))).toFixed(2)); }
  // odpal zblízka
  C.start(); const refused = C.st === 'lay';
  let placed = 0;
  if (relays) for (let i = 1; i < T.length; i++) { const d = Math.hypot(T[i].x - T[i - 1].x, T[i].z - T[i - 1].z); if (d > Math.min(I(T[i]), I(T[i - 1]))) { const x = (T[i].x + T[i - 1].x) / 2, z = (T[i].z + T[i - 1].z) / 2; if (C.relays > 0) { C.placed(x, C.ground(x, z), z, 50); placed++; } } }
  // ustoupit 90 m (za start, proti směru řetězu)
  const s = T[0], p = w.player.p, dx = s.x - T[T.length - 1].x, dz = s.z - T[T.length - 1].z, L = Math.hypot(dx, dz) || 1;
  w.player.spawnAt(s.x + dx / L * 90, s.z + dz / L * 90);
  for (let i = 0; i < 30; i++) { v.step(1 / 30, 2); await wait(20); }
  C.start(); const started = C.st === 'run';
  for (let i = 0; i < 600 && C.st === 'run'; i++) { v.step(1 / 30, 3); if (i % 10 === 0) await wait(10); }
  return { n: T.length - 1, steps, refused, placed, started, st: C.st, res: C.result, hp: Math.round(w.player.hp), hud: document.querySelector('#chainHud').textContent.slice(0, 140) };
}, relays);
R.none = await run(false);
R.relay = await run(true);
if (!R.none.refused) bad.push('odpal zblízka nebyl odmítnut');
if (!R.relay.started || R.relay.st !== 'end') bad.push('řetěz nedoběhl ' + JSON.stringify(R.relay));
const gapsOK = R.relay.steps.every((k) => k < 1 || k > 1.2); if (!gapsOK) bad.push('kroky rozložení na hraně přenosu ' + R.relay.steps);
if (R.none.res && R.relay.res && !(R.relay.res.boom > R.none.res.boom)) bad.push('relé nepomohla ' + R.none.res.boom + ' vs ' + R.relay.res.boom);
if (!(R.relay.res && R.relay.res.stars >= 2)) bad.push('s relé méně než 2 hvězdy ' + JSON.stringify(R.relay.res));
if (!(R.relay.hp > 0)) bad.push('hráč v bezpečné vzdálenosti zemřel');
// další úroveň: víc náloží
R.next = await page.evaluate(() => { const w = window.__vox.app.world, C = w.chain, n0 = C.total; C.next(1); return { lv: C.level, n0, n1: C.total, relays: C.relays }; });
if (!(R.next.lv === 2 && R.next.n1 >= R.next.n0)) bad.push('další úroveň ' + JSON.stringify(R.next));
const pe = errs.filter((e) => /PAGEERROR/.test(e)); if (pe.length) bad.push(pe[0]);
console.log(JSON.stringify(R));
await browser.close(); srv.close();
if (bad.length) { console.log('FAIL ' + bad.join('; ')); process.exit(1); } else console.log('OK');
