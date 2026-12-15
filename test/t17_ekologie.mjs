// Ekologie a jedinci: regionální model 300 let (mimo prohlížeč přes import) drží s myslivostí všechny druhy bez vymření,
// bez myslivců přemnožení spárkaté a větší výkyvy; ve světě: pohlaví obou, staří a mláďata, jelen se objevuje, nikdo
// z neplavců není pod hladinou (ani po vhození do řeky), trus vzniká, zabité zvíře ubere z kraje.
import { Ecology, KINDS } from '../src/game/ecology.js';
import { serve, open } from './h.mjs';
const bad = [], R = {};
const sim = (hunt) => { const E = new Ecology(7, 100); E.hunting = hunt; const Y = []; for (let y = 0; y < 300; y++) { E.run(24); if (y >= 50) Y.push(Object.fromEntries(KINDS.map((k) => [k, E.N(k)]))); } return Y; };
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length, cv = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))) / (m + 1e-9); };
const t0 = Date.now(), A = sim(true), Bq = sim(false); R.ms = Date.now() - t0;
R.hunt = Object.fromEntries(KINDS.map((k) => [k, Math.round(mean(A.map((r) => r[k])))]));
R.free = Object.fromEntries(KINDS.map((k) => [k, Math.round(mean(Bq.map((r) => r[k])))]));
const lost = ['srnec', 'jelen', 'zajic', 'divocak', 'kachna', 'liska'].filter((k) => A.slice(-50).every((r) => r[k] < 1));
if (lost.length) bad.push('s myslivostí vymřelo: ' + lost);
if (!(R.free.srnec > R.hunt.srnec * 1.2)) bad.push('bez myslivců nepřemnoženo ' + R.free.srnec + ' vs ' + R.hunt.srnec);
if (!(cv(Bq.map((r) => r.srnec)) > cv(A.map((r) => r.srnec)))) bad.push('bez myslivců nejsou větší výkyvy');
// svět
const srv = await serve();
const { browser, page, errs } = await open();
await page.evaluate(() => { const a = window.__vox.app; a.renderer.render = function () {}; a.hold = true; a.startWorld('krajina', 1234); a.world.post.render = () => {}; });
for (let i = 0; i < 900; i++) { const ok = await page.evaluate(() => { const v = window.__vox, w = v.app.world; v.step(1 / 30, 2); return !!(w.spawned && w.stats().pending === 0); }); if (ok) break; await page.waitForTimeout(60); }
R.w = await page.evaluate(() => {
  const v = window.__vox, w = v.app.world, A = w.animals; A.spawnT = 0;
  for (let i = 0; i < 60; i++) v.step(1 / 10, 30);      // 3 min herního času po 0,1 s – populace se doplní
  const L = A.list.filter((a) => !a.dead && !a.s.bird);
  const W6 = L.filter((a) => !a.s.swim && a.y + a.s.h * 0.9 * (0.5 + 0.5 * a.age) < A.lvl(a.x, a.z) - 0.05 && A.onWater(a.x, a.z)), wetBefore = W6.length;   // hlava pod hladinou (plavání je v pořádku)
  const wetDbg = W6.map((a) => [a.sp, a.st, +a.wetT.toFixed(1), +a.v.toFixed(2), +(A.lvl(a.x, a.z) - a.y).toFixed(2), a.shore == null ? null : +a.shore.toFixed(2), +a.yaw.toFixed(2), a.blocked]);
  // hoď srnce do řeky (nejbližší voda) a sleduj, jestli vyleze
  let deer = L.find((a) => a.sp === 'srnec' || a.sp === 'jelen'), out = null;
  if (deer) { for (let r = 1; r < 60 && !out; r++) for (let q = 0; q < 6.28; q += 0.3) { const x = deer.x + Math.sin(q) * r, z = deer.z + Math.cos(q) * r; if (A.onWater(x, z) && A.lvl(x, z) - v.app.world.animals.groundAt(x, z, A.lvl(x, z)) > 0.5) { out = [x, z]; break; } } }
  let escaped = null;
  if (deer && out) { deer.x = out[0]; deer.z = out[1]; deer.y = A.groundAt(out[0], out[1], A.lvl(out[0], out[1])) ?? deer.y; deer.st = 'wander'; for (let i = 0; i < 40; i++) v.step(1 / 10, 5); escaped = !A.onWater(deer.x, deer.z) || deer.y + deer.s.h * 0.9 > A.lvl(deer.x, deer.z); }
  const sex = { f: L.filter((a) => a.sex === 'f').length, m: L.filter((a) => a.sex === 'm').length };
  // trus: urychlit
  for (const a of L) a.poop = 0; v.step(1 / 10, 3);
  const k0 = w.eco.N('srnec'); const d0 = L.find((a) => a.sp === 'srnec'); if (d0) A.kill(d0);
  return { n: L.length, sp: [...new Set(L.map((a) => a.sp))], sex, old: L.filter((a) => a.old).length, young: L.filter((a) => a.age < 1).length, wetBefore, escaped, out: !!out, poops: A.poops || 0, wetDbg, ecoDrop: +(k0 - w.eco.N('srnec')).toFixed(2), target: A.target('jelen') };
});
if (!(R.w.sex.f > 0 && R.w.sex.m > 0)) bad.push('chybí pohlaví ' + JSON.stringify(R.w.sex));
if (R.w.wetBefore) bad.push('neplavci pod hladinou: ' + R.w.wetBefore);
if (R.w.out && !R.w.escaped) bad.push('srnec/jelen z vody nevylezl');
if (!(R.w.poops > 0)) bad.push('žádný trus');
if (!(R.w.ecoDrop > 0.5)) bad.push('zabití neubralo z kraje ' + R.w.ecoDrop);
// panel Ekosystém: tlačítko v menu jde trefit, přetočení 50 let přidá data a nakreslí graf
R.panel = await page.evaluate(() => {
  const v = window.__vox, $ = (s) => document.querySelector(s), hit = (el) => { const r = el.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return t === el || el.contains(t) ? null : 'překryto: ' + (t && (t.id || t.className)); };
  $('#menu').classList.add('show'); const b = $('#mEko'); const e1 = hit(b); b.click();
  const h0 = v.app.world.eco.hist.length, f = $('#ekoFast'), e2 = hit(f); f.click(); const h1 = v.app.world.eco.hist.length;
  const hb = $('#ekoHunt'); hb.click(); const off = v.app.world.eco.hunting === false; hb.click();
  const cv = $('#ekoCanvas'), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let col = 0; for (let i = 0; i < d.length; i += 16) if (Math.abs(d[i] - d[i + 1]) > 40 || Math.abs(d[i + 1] - d[i + 2]) > 40) col++;
  const leg = $('#ekoLeg').textContent, info = $('#ekoInfo').textContent;
  $('#eko').classList.remove('show');
  return { e1, e2, h0, h1, off, col, leg: leg.slice(0, 80), info: info.slice(0, 120), ms: f.title };
});
if (R.panel.e1 || R.panel.e2) bad.push('panel ' + (R.panel.e1 || R.panel.e2));
if (!(R.panel.h1 - R.panel.h0 >= 500)) bad.push('přetočení nepřidalo data ' + R.panel.h0 + '→' + R.panel.h1);
if (!R.panel.off) bad.push('myslivost nejde vypnout');
if (!(R.panel.col > 200)) bad.push('graf je prázdný ' + R.panel.col);
const pe = errs.filter((e) => /PAGEERROR/.test(e)); if (pe.length) bad.push(pe[0]);
console.log(JSON.stringify(R));
await browser.close(); srv.close();
if (bad.length) { console.log('FAIL ' + bad.join('; ')); process.exit(1); } else console.log('OK');
