// Menu a navigace (vzor: Sluneční soustava 200): úvodní obrazovka, pauza na Esc, celá obrazovka, ukončení.
// Pravidla: Esc vždy o krok zpět (okno → hra, hra → menu, menu → hra); ztráta zámku myši, kterou nezpůsobila aplikace
// sama, otevře menu; okna se navzájem zavírají (vždy jen jedno).
import { IN } from './input.js';
import { TOUCH } from './touch.js';

const $ = (s) => document.querySelector(s);
const PANELS = ['#menu', '#worldStart', '#inv', '#settings', '#help', '#quit', '#fireMenu', '#fireBrief', '#fireEnd', '#bench', '#eko'];

export const NAV = { own: false };   // true = zámek myši uvolňuje aplikace sama (okno, Alt) → neotvírat menu

export function openPanel(app, sel) {
  for (const p of PANELS) if (p !== sel) $(p).classList.remove('show');
  $(sel).classList.add('show');
  if (document.pointerLockElement) { NAV.own = true; document.exitPointerLock(); }
  app.ui.menuState && app.ui.menuState();
}
export function closePanels() { for (const p of PANELS) $(p).classList.remove('show'); }
export const anyPanel = () => PANELS.some((p) => $(p).classList.contains('show'));

export function fullscreen(on) {
  const d = document;
  if (on == null) on = !d.fullscreenElement;
  try { if (on) d.documentElement.requestFullscreen && d.documentElement.requestFullscreen().catch(() => {}); else d.exitFullscreen && d.exitFullscreen().catch(() => {}); } catch (e) { /* */ }
}

export async function quit(app) {
  if (app.world) { try { await app.world.save(); } catch (e) { /* */ } }
  if (app.editor && app.editor.autosave) { try { await app.editor.autosave(); } catch (e) { /* */ } }
  if (document.fullscreenElement) fullscreen(false);
  try { window.close(); } catch (e) { /* */ }
  // prohlížeč zavře jen okno otevřené skriptem – jinak poctivé hlášení
  setTimeout(() => openPanel(app, '#quit'), 250);
}

// Esc a ztráta zámku myši
export function initNav(app) {
  document.addEventListener('pointerlockchange', () => {
    const lost = !document.pointerLockElement;
    if (lost && !NAV.own && app.mode === 'world' && !TOUCH.on && !anyPanel()) openPanel(app, '#menu');
    if (!lost) NAV.own = false;
  });
  addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' || e.defaultPrevented) return;
    if (document.querySelector('.kbtn.on')) return;   // přemapování klávesy si Esc bere samo
    if (app.mode === 'editor' && app.editor.sel && app.editor.sel.size && !anyPanel()) return;   // Esc zruší výběr v Dílně
    e.preventDefault();
    back(app);
  });
  $('#fsBtn').onclick = () => fullscreen();
  $('#quitBtn').onclick = () => quit(app);
  $('#menuBtn').onclick = () => (anyPanel() ? back(app) : openPanel(app, '#menu'));
  document.addEventListener('fullscreenchange', () => { const on = !!document.fullscreenElement; for (const b of document.querySelectorAll('[data-fs]')) b.textContent = on ? '⛶ Z celé obrazovky' : '⛶ Celá obrazovka'; $('#fsBtn').title = on ? 'Zpět z celé obrazovky (F11)' : 'Celá obrazovka (F11)'; });
  // klik na ztmavené pozadí mimo okno = zavřít (inventář, nápověda, nastavení)
  document.addEventListener('pointerdown', (e) => {
    const open = ['#inv', '#help', '#settings'].find((p) => $(p).classList.contains('show'));
    if (!open || $(open).contains(e.target) || $('#top').contains(e.target) || $('#hotbar').contains(e.target)) return;
    e.preventDefault(); e.stopPropagation(); back(app);
  }, true);
  // pravé tlačítko v inventáři = zavřít
  $('#inv').addEventListener('contextmenu', (e) => { e.preventDefault(); back(app); });
}

// o krok zpět
export function back(app) {
  const open = PANELS.filter((p) => $(p).classList.contains('show'));
  if (open.length) {
    const top = open[open.length - 1];
    $(top).classList.remove('show');
    if (top === '#worldStart' || top === '#settings' || top === '#help' || top === '#fireMenu' || top === '#bench' || top === '#eko') { if (!app.started) return openPanel(app, '#menu'); }
    if (top === '#fireBrief' && app.world && app.world.game && app.world.game.st === 'brief' && !app.world.game.ready) return openPanel(app, '#menu');
    if (top === '#menu' && !app.started) { app.started = true; }   // úvod zavřený Esc: zůstaň v Dílně
    if (app.mode === 'world' && !anyPanel() && !(app.world && app.world.tour && app.world.tour.on)) app.lock();   // v prohlídce zůstává volná myš
    return;
  }
  openPanel(app, '#menu');
}
export { IN };
