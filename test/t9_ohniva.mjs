// Ohnivá linie: tok menu → mise → brífink → hra, šíření požáru, předpověď, nálože na rozbušku (pás bez paliva, sfouknutí),
// vodní vak, varování u chat, kruh bezpečí, skóre a uložení hvězd, žádné chyby stránky.
import { serve, open } from './h.mjs';
const srv = await serve();
const { browser, page, errs } = await open({ menu: true, prewarm: true });
const R = {}; const bad = [];
await page.evaluate(() => { const a = window.__vox.app; a.renderer.render = function () {}; const o = a.startGame.bind(a); a.startGame = (...x) => { const r = o(...x); if (a.world) a.world.post.render = () => {}; return r; }; if (a.world) a.world.post.render = () => {}; });
// menu → mise
R.menu = await page.evaluate(() => { const b = document.querySelector('#mFire'); const r = b.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); b.click(); return { hit: top === b || b.contains(top), items: document.querySelectorAll('#fmList .fmItem').length, open: document.querySelector('#fireMenu').classList.contains('show') }; });
if (!R.menu.hit || R.menu.items !== 5 || !R.menu.open) bad.push('menu misí ' + JSON.stringify(R.menu));
await page.evaluate(() => document.querySelector('#fmList .fmItem').click());
let ok = false; const t0 = Date.now();
for (let i = 0; i < 600 && !ok; i++) { await page.waitForTimeout(100); ok = await page.evaluate(() => !document.querySelector('#fbGo').disabled && document.querySelector('#fireBrief').classList.contains('show')); }
R.readyS = (Date.now() - t0) / 1000; if (!ok) bad.push('brífink nepovolil start');
await page.evaluate(() => document.querySelector('#fbGo').click());
R.start = await page.evaluate(() => { const w = window.__vox.app.world, G = w.game; return { st: G.st, cabins: G.cabins.list.length, trees: G.fire.trees.length, animals: G.animals0, slots: w.slots.map((s) => s.id).join(',') }; });
if (R.start.st !== 'play' || R.start.cabins !== 2 || R.start.trees < 500) bad.push('start ' + JSON.stringify(R.start));
// 45 s požáru
R.fire = await page.evaluate(async () => { const v = window.__vox, w = v.app.world, G = w.game, f = G.fire; v.app.hold = true; for (let i = 0; i < 45 * 20; i++) { w.update(1 / 20); if (i % 40 === 0) await new Promise((r) => setTimeout(r, 5)); } f.forecastStart(240); while (!f.forecastStep(50)); G.gfx.setForecast(f.fc); return { burning: f.stats.burning, burnt: f.stats.burnt, fcPops: f.fc.pops, flames: G.gfx.n, hud: document.querySelector('#gHud').classList.contains('show'), map: document.querySelector('#gMap').classList.contains('show') }; });
if (!(R.fire.burning > 50 && R.fire.burnt > 50)) bad.push('požár se nešíří ' + JSON.stringify(R.fire));
if (!(R.fire.fcPops > 500)) bad.push('předpověď prázdná');
if (!R.fire.hud || !R.fire.map) bad.push('HUD/mapa chybí');
// nálož 50 kg na hořící místo, rozbuška: kráter vyčistí palivo, vlna sfoukne plameny v okolí
R.blast = await page.evaluate(async () => {
  const v = window.__vox, w = v.app.world, G = w.game, f = G.fire;
  const c = f.burnList.find((q) => f.state[q] === 1); const x = f.cx(c), z = f.cz(c);
  let near0 = 0; f.forCells(x, z, 30, (q) => { if (f.state[q] === 1) near0++; });
  w.blasts.place(x, f.elev[c], z, 50, 1e9, 0, true); G.stock[50]--;
  const fx = x + 150, fz = z, fc = f.idx(fx, fz); w.player.p.set(fx, (fc >= 0 ? f.elev[fc] : 40) + 1, fz); w.player.fly = false;
  const k = w.blasts.fireRemote();
  for (let i = 0; i < 12; i++) w.update(1 / 20);
  let near1 = 0, cleared = 0; f.forCells(x, z, 30, (q, d) => { if (f.state[q] === 1) near1++; if (d < 3 && f.fuel[q] === 0) cleared++; });
  return { k, near0, near1, cleared, hp: Math.round(w.player.hp) };
});
if (R.blast.k !== 1 || !(R.blast.cleared > 10) || !(R.blast.near1 < R.blast.near0 * 0.6)) bad.push('výbuch v požáru ' + JSON.stringify(R.blast));
// vodní vak: uhasí kruh
R.water = await page.evaluate(() => { const v = window.__vox, w = v.app.world, G = w.game, f = G.fire; const c = f.burnList.find((q) => f.state[q] === 1); if (c == null) return { skip: true }; const x = f.cx(c), z = f.cz(c); w.blasts.place(x, f.elev[c], z, 'water', 1e9, 0, true); w.blasts.fireRemote(); for (let i = 0; i < 6; i++) w.update(1 / 20); let n = 0; f.forCells(x, z, 9, (q) => { if (f.state[q] === 1) n++; }); return { left: n }; });
if (!R.water.skip && R.water.left > 2) bad.push('vodní vak neuhasil: ' + R.water.left);
// varování: nálož u chaty, kruh bezpečí při míření
R.warn = await page.evaluate(() => { const v = window.__vox, w = v.app.world, G = w.game, C = G.cabins.list[0]; const seen = []; const o = v.app.toast.bind(v.app); v.app.toast = (t) => { seen.push(t); o(t); }; v.IN.clicked[2] = true; w.sel = 0; const h = { x: Math.floor((C.x + 6) / 0.01), y: Math.floor((C.y - 0.05) / 0.01), z: Math.floor(C.z / 0.01) }; G.input(h, 0.016); v.IN.clicked[2] = false; return { warned: seen.some((t) => t.includes('rozmetá')), ring: G.ringA.visible && G.ringB.visible, rA: +G.ringA.scale.x.toFixed(1), rB: +G.ringB.scale.x.toFixed(1) }; });
if (!R.warn.warned || !R.warn.ring || !(R.warn.rB > R.warn.rA)) bad.push('varování/kruh ' + JSON.stringify(R.warn));
// konec a skóre
R.end = await page.evaluate(() => { const G = window.__vox.app.world.game; G.finish(true, 'test'); const s = JSON.parse(localStorage.getItem('vox-fire') || '{}'); return { st: G.st, total: G.result.total, stars: G.result.stars, panel: document.querySelector('#fireEnd').classList.contains('show'), saved: !!s.louka, rows: document.querySelectorAll('#feTable tr').length }; });
if (R.end.st !== 'end' || !R.end.panel || !R.end.saved || R.end.rows < 5) bad.push('výsledek ' + JSON.stringify(R.end));
const E = errs.filter((e) => !e.includes('Driver Message')); if (E.length) bad.push(...E.slice(0, 4));
console.log(JSON.stringify(R));
console.log(bad.length ? 'CHYBY: ' + bad.join(' | ') : 'OK');
process.exitCode = bad.length ? 1 : 0;
await browser.close(); srv.close();
