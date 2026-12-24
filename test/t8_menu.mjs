// Menu, Esc, inventář a hodnoty položek (E2.0): úvodní menu, Esc o krok zpět, inventář (Tab, Esc, pravé tlačítko,
// klik mimo, číslo nad položkou), opakované číslo = hodnota položky, zásoba TNT, zhaslé nálože neblokují.
import { serve, open } from './h.mjs';
const srv = await serve();
const bad = [], R = {};
const { browser, page, errs } = await open({ menu: true });
const vis = (s) => page.evaluate((s) => document.querySelector(s).classList.contains('show'), s);
R.menuAtStart = await vis('#menu');
if (!R.menuAtStart) bad.push('úvodní menu není vidět');
for (const id of ['#mCont', '#mWorld', '#mEd', '#mSet', '#mHelp', '#mFs', '#mQuit', '#fsBtn', '#quitBtn', '#menuBtn']) if (!(await page.$(id))) bad.push('chybí ' + id);
// Esc z úvodu → Dílna; Esc znovu → menu
await page.keyboard.press('Escape'); R.escClose = !(await vis('#menu'));
await page.keyboard.press('Escape'); R.escOpen = await vis('#menu');
if (!R.escClose || !R.escOpen) bad.push('Esc nepřepíná menu ' + JSON.stringify([R.escClose, R.escOpen]));
// nastavení z menu, Esc zpět do menu
await page.click('#mSet'); R.set = await vis('#settings'); await page.keyboard.press('Escape'); R.setBack = !(await vis('#settings'));
if (!R.set || !R.setBack) bad.push('nastavení z menu / Esc');
await page.evaluate(() => { for (const p of document.querySelectorAll('.panel')) p.classList.remove('show'); });
// svět
await page.evaluate(() => { window.__vox.app.hold = true; window.__vox.app.startWorld('plocha', 31, true); });
for (let i = 0; i < 400; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world && v.app.world.spawned && v.app.world.stats().pending === 0; }); if (ok) break; await page.waitForTimeout(100); }
const step = (n = 2) => page.evaluate((n) => window.__vox.step(1 / 30, n), n);
const key = async (code) => { await page.keyboard.down(code); await step(1); await page.keyboard.up(code); await step(1); };
// inventář: Tab otevře, Esc zavře; Tab, pravé tlačítko; Tab, klik mimo
await key('Tab'); R.invTab = await vis('#inv'); await page.keyboard.press('Escape'); await step(); R.invEsc = !(await vis('#inv'));
await key('Tab'); await page.click('#inv h2', { button: 'right' }); await step(); R.invRight = !(await vis('#inv'));
await key('KeyE'); await page.mouse.click(30, 400); await step(); R.invOut = !(await vis('#inv'));
if (!R.invTab || !R.invEsc || !R.invRight || !R.invOut) bad.push('inventář se nezavírá ' + JSON.stringify([R.invTab, R.invEsc, R.invRight, R.invOut]));
// číslo nad položkou = do slotu
await key('Tab');
const box = await page.evaluate(() => { const e = [...document.querySelectorAll('#invGrid .slot')].find((q) => /3200 kg/.test(q.title)); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
await page.mouse.move(box[0], box[1]); await page.keyboard.press('Digit3'); await step();
R.slot3 = await page.evaluate(() => window.__vox.app.world.slots[2]);
if (!(R.slot3 && R.slot3.id === 'tnt' && R.slot3.kg === 3200)) bad.push('číslo nad položkou nevložilo do slotu 3 ' + JSON.stringify(R.slot3));
await page.keyboard.press('Escape'); await step();
// hodnota položky: TNT opakované číslo → těžší, kostka → větší (svět bez zámku myši: přes itemStep a hotbar)
R.kg = await page.evaluate(() => { const w = window.__vox.app.world; w.sel = 7; w.slots[7] = { k: 'tool', id: 'tnt', kg: 50 }; w.itemStep(1); const a = w.slots[7].kg; w.itemStep(1); const b = w.slots[7].kg; w.itemStep(1); return [a, b, w.slots[7].kg]; });
if (R.kg.join() !== '400,3200,3200') bad.push('TNT hodnota ' + R.kg);
R.block = await page.evaluate(() => { const w = window.__vox.app.world; w.sel = 1; const a = w.block; w.itemStep(1); const b = w.block; w.itemStep(-1); return [a, b, w.block]; });
if (!(R.block[1] > R.block[0] && R.block[2] === R.block[0])) bad.push('kostka hodnota ' + R.block);
// klik na vybraný slot hotbaru = +, pravý = −
R.hot = await page.evaluate(() => { const w = window.__vox.app.world, s = document.querySelectorAll('#hotbar .slot'); w.sel = 1; const a = w.block; s[1].click(); const b = w.block; document.querySelectorAll('#hotbar .slot')[1].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })); return [a, b, w.block]; });
if (!(R.hot[1] > R.hot[0] && R.hot[2] === R.hot[0])) bad.push('hotbar klik ± ' + R.hot);
// zásoba a zhaslé nálože: 6 zhaslých nebrání položení, zásoba ubývá
R.tnt = await page.evaluate(() => {
  const w = window.__vox.app.world, p = w.player;
  for (let i = 0; i < 6; i++) { w.blasts.place(p.p.x + 40 + i * 3, p.p.y, p.p.z + 30, 50, 99, 0); w.blasts.charges[w.blasts.charges.length - 1].st = 'dud'; }
  const before = w.stock[400], n0 = w.blasts.charges.length;
  // simulace pravého kliknutí: přímo větev pokládání
  w.slots[7] = { k: 'tool', id: 'tnt', kg: 400 }; w.sel = 7;
  window.__vox.IN.locked = true; p.pitch = -1.2; window.__vox.IN.mouse[2] = true; window.__vox.IN.clicked[2] = true; w.placeT = 0;
  w.update(1 / 30); window.__vox.IN.mouse[2] = false; window.__vox.IN.locked = false;
  return { before, after: w.stock[400], n0, n1: w.blasts.charges.length };
});
if (!(R.tnt.n1 === R.tnt.n0 + 1 && R.tnt.after === R.tnt.before - 1)) bad.push('TNT se nepoložilo při 6 zhaslých ' + JSON.stringify(R.tnt));
// Esc ve světě (bez zámku) otevře menu, „Pokračovat ve hře“
await page.keyboard.press('Escape'); await step(); R.worldMenu = await vis('#menu');
R.contTxt = await page.evaluate(() => document.querySelector('#mCont').textContent);
if (!R.worldMenu || !/hře/.test(R.contTxt)) bad.push('menu ve světě ' + JSON.stringify([R.worldMenu, R.contTxt]));
await page.click('#mCont'); await step(); R.contClose = !(await vis('#menu'));
if (!R.contClose) bad.push('Pokračovat nezavřel menu');
// Ukončit: uloží a ukáže hlášení (okno prohlížeč nezavře)
await page.keyboard.press('Escape'); await step(); await page.click('#mQuit'); await page.waitForTimeout(600); R.quit = await vis('#quit');
if (!R.quit) bad.push('Ukončit nic neukázal');
const E = errs.filter((e) => !e.includes('ReadPixels') && !e.includes('GPU stall') && !e.includes('pointer lock') && !e.includes('Pointer Lock') && !e.includes('may close only'));
if (E.length) bad.push(E.slice(0, 3).join(' | '));
console.log(JSON.stringify(R));
console.log(bad.length ? 'FAIL ' + bad.join(' | ') : 'OK');
await browser.close(); srv.close(); process.exit(bad.length ? 1 : 0);
