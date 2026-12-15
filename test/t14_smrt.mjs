// Smrt a návrat: ve hře se po smrti vrátíš na stanoviště (−300 bodů, 4 s ochrana), mise běží dál; překryv „Zemřel jsi“
// nikdy nezůstane v novém světě (0.8.0: po smrti a nové misi se hrálo „jako mrtvý“ v temném obraze).
import { serve, open } from './h.mjs';
const srv = await serve();
const { browser, page, errs } = await open();
const R = {}, bad = [];
const stub = () => page.evaluate(() => { const a = window.__vox.app; a.renderer.render = function () {}; if (a.world) a.world.post.render = () => {}; });
await page.evaluate(() => { const a = window.__vox.app; a.hold = true; a.startGame('louka'); });
await stub();
for (let i = 0; i < 900; i++) { const ok = await page.evaluate(() => { const v = window.__vox, w = v.app.world; v.step(1 / 30, 2); return !!(w.game && w.game.st === 'brief' && w.stats().pending === 0); }); if (ok) break; await page.waitForTimeout(60); }
const ov = `const o = document.querySelector('#death'); const shown = o.classList.contains('show');`;
R.die = await page.evaluate(`(() => { const v = window.__vox, w = v.app.world, G = w.game; G.start(); document.querySelectorAll('.panel.show').forEach((p) => p.classList.remove('show')); v.step(1 / 30, 10); w.hurt(500, 'oheň'); v.step(1 / 30, 2); ${ov} return { dead: w.player.dead, shown, hint: document.querySelector('#deathHint').textContent, st: G.st, deaths: G.deaths }; })()`);
if (!R.die.dead || !R.die.shown || !/stanoviště/.test(R.die.hint)) bad.push('smrt ve hře ' + JSON.stringify(R.die));
if (R.die.st !== 'play') bad.push('smrt ukončila misi ' + R.die.st);
R.back = await page.evaluate(`(() => { const v = window.__vox, w = v.app.world, G = w.game; v.step(1 / 30, 75); v.IN.clicked[0] = true; v.step(1 / 30, 1); ${ov} return { dead: w.player.dead, hp: w.player.hp, shown, deaths: G.deaths, safe: +(G.safeT - w.t).toFixed(1), eyeDrop: w.player.eyeDrop, roll: +w.player.roll.toFixed(2), st: G.st, smrti: (G.score().parts.find((p) => p[0] === 'Smrti') || [])[2] }; })()`);
if (R.back.dead || R.back.hp !== 100 || R.back.shown || R.back.deaths !== 1 || !(R.back.safe > 3) || R.back.eyeDrop || R.back.roll) bad.push('návrat ' + JSON.stringify(R.back));
if (R.back.smrti !== -300) bad.push('penalizace ' + R.back.smrti);
// mrtvý → nová mise a sandbox: překryv pryč, hráč živý
R.next = await page.evaluate(`(() => { const v = window.__vox, a = v.app; a.world.hurt(500, 'oheň'); v.step(1 / 30, 2); const was = document.querySelector('#death').classList.contains('show'); a.startGame('jezero'); a.world.post.render = () => {}; v.step(1 / 30, 2); ${ov} return { was, shown, dead: a.world.player.dead }; })()`);
if (!R.next.was || R.next.shown || R.next.dead) bad.push('nová mise po smrti ' + JSON.stringify(R.next));
await page.evaluate(() => { const a = window.__vox.app; a.startWorld('krajina', 1234); a.world.post.render = () => {}; });
for (let i = 0; i < 600; i++) { const ok = await page.evaluate(() => { const v = window.__vox, w = v.app.world; v.step(1 / 30, 2); return !!(w.spawned && w.stats().pending === 0); }); if (ok) break; await page.waitForTimeout(60); }
R.sand = await page.evaluate(`(() => { const v = window.__vox, a = v.app; const w = a.world; w.hurt(500, 'pád'); v.step(1 / 30, 75); v.IN.clicked[0] = true; v.step(1 / 30, 1); ${ov} return { shown, dead: w.player.dead, hp: w.player.hp }; })()`);
if (R.sand.shown || R.sand.dead || R.sand.hp !== 100) bad.push('sandbox návrat ' + JSON.stringify(R.sand));
const pe = errs.filter((e) => /PAGEERROR/.test(e)); if (pe.length) bad.push(pe[0]);
console.log(JSON.stringify(R));
await browser.close(); srv.close();
if (bad.length) { console.log('FAIL ' + bad.join('; ')); process.exit(1); } else console.log('OK');
