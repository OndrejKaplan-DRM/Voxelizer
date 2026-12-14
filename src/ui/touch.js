// Dotykové ovládání (mobil, tablet). Zapne se samo při prvním dotyku (nebo v Nastavení natvrdo).
// Svět: joystick vlevo dole (pohyb, na okraji běh), tažení kdekoli jinde = rozhlížení, klepnutí = stavět / použít nástroj,
// podržení = kopat, tlačítka vpravo dole (skok, krčení, létání, kopat, stavět, TNT, velikost, inventář).
// Akce tlačítek jdou přes virtuální akce IN.va / IN.vaHit, takže svět i Dílna čtou totéž co z klávesnice (act/actHit).
// Dílna: gesta řeší CamCtl (2 prsty otáčí a přibližují, kroucení naklání, 3 prsty posouvají), tady jen lišta tlačítek.
import { IN } from './input.js';

export const TOUCH = { on: false, force: 'auto' };
const $ = (s) => document.querySelector(s);

function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

export function setTouch(on) {
  TOUCH.on = !!on; document.body.dataset.touch = TOUCH.on ? '1' : '';
}

export function initTouch(app) {
  const canvas = app.renderer.domElement;
  const S = app.settings;
  TOUCH.force = S.touch || 'auto';
  const coarse = matchMedia && matchMedia('(pointer: coarse)').matches;
  setTouch(TOUCH.force === 'on' || (TOUCH.force === 'auto' && coarse));
  addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && TOUCH.force === 'auto' && !TOUCH.on) setTouch(true); }, true);

  // ---------- Svět ----------
  const root = el('div', '', ''); root.id = 'touchW';
  const stick = el('div', 'tstick', '<div class="knob"></div>'); root.append(stick);
  const knob = stick.firstChild;
  const B = [
    // [id, ikona, popis, druh: hold = drží akci, tap = jeden stisk, m0/m2 = tlačítko myši]
    ['jump', '⤒', 'Skok / nahoru', 'hold'], ['crouch', '⤓', 'Krčit / dolů', 'hold'],
    ['m0', '⛏', 'Kopat', 'm0'], ['m2', '▣', 'Stavět / použít', 'm2'],
    ['fly', '✈', 'Létání', 'tap'], ['tTnt', '🧨', 'TNT (znovu = 50 / 400 / 3 200 kg)', 'tap'],
    ['smaller', '−', 'Menší kostka', 'tap'], ['bigger', '+', 'Větší kostka', 'tap'],
    ['inv', '☰', 'Inventář', 'tap'], ['run', '»', 'Běh (přepínač)', 'toggle'],
    ['detonate', '📡', 'Ohnivá linie: rozbuška', 'tap'], ['forecast', '🗺', 'Ohnivá linie: předpověď', 'tap'],
  ];
  const pad = el('div', 'tpad'); root.append(pad);
  const btnEls = {};
  for (const [id, ic, title, kind] of B) {
    const b = el('button', 'tb', ic); b.title = title; b.dataset.id = id; pad.append(b); btnEls[id] = b;
    // tlačítka jen pro hru / jen pro sandbox (ať ovládání nezabírá víc plochy)
    if (id === 'detonate' || id === 'forecast') b.classList.add('gOnly'); else if (id === 'm0' || id === 'fly' || id === 'smaller' || id === 'bigger' || id === 'inv') b.classList.add('sOnly');
    const down = (e) => {
      e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch (_) { /* */ }
      if (kind === 'm0') { IN.mouse[0] = true; IN.clicked[0] = true; }
      else if (kind === 'm2') { IN.mouse[2] = true; IN.clicked[2] = true; }
      else if (kind === 'toggle') { const on = !IN.va.has(id); if (on) IN.va.add(id); else IN.va.delete(id); b.classList.toggle('on', on); return; }
      else { IN.va.add(id); IN.vaHit.add(id); if (id === 'crouch') IN.va.add('down'); }
      b.classList.add('on');
    };
    const up = (e) => {
      if (kind === 'toggle') return;
      e.preventDefault(); b.classList.remove('on');
      if (kind === 'm0') IN.mouse[0] = false; else if (kind === 'm2') IN.mouse[2] = false; else { IN.va.delete(id); if (id === 'crouch') IN.va.delete('down'); }
    };
    b.addEventListener('pointerdown', down); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  document.body.append(root);

  // joystick: pevný střed, poloměr R px; za 85 % poloměru se běží
  let sid = null, sc = null; const R = 52;
  const setStick = (dx, dy) => {
    const d = Math.hypot(dx, dy), k = d > R ? R / d : 1; dx *= k; dy *= k;
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const nx = dx / R, ny = dy / R, dead = 0.28;
    for (const a of ['fwd', 'back', 'left', 'right']) IN.va.delete(a);
    if (ny < -dead) IN.va.add('fwd'); if (ny > dead) IN.va.add('back');
    if (nx < -dead) IN.va.add('left'); if (nx > dead) IN.va.add('right');
    if (!btnEls.run.classList.contains('on')) { if (d > R * 0.92) IN.va.add('run'); else IN.va.delete('run'); }
  };
  stick.addEventListener('pointerdown', (e) => {
    e.preventDefault(); sid = e.pointerId; try { stick.setPointerCapture(e.pointerId); } catch (_) { /* */ }
    const r = stick.getBoundingClientRect(); sc = [r.left + r.width / 2, r.top + r.height / 2];
    setStick(e.clientX - sc[0], e.clientY - sc[1]);
  });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === sid) setStick(e.clientX - sc[0], e.clientY - sc[1]); });
  const stickUp = (e) => { if (e.pointerId !== sid) return; sid = null; knob.style.transform = ''; for (const a of ['fwd', 'back', 'left', 'right']) IN.va.delete(a); if (!btnEls.run.classList.contains('on')) IN.va.delete('run'); };
  stick.addEventListener('pointerup', stickUp); stick.addEventListener('pointercancel', stickUp);

  // rozhlížení a klepnutí na plátno (jen ve Světě a jen dotykem)
  const looks = new Map();
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || app.mode !== 'world') return;
    e.preventDefault();
    const L = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), moved: 0, dig: false };
    L.timer = setTimeout(() => { if (L.moved < 12) { L.dig = true; IN.mouse[0] = true; IN.clicked[0] = true; navigator.vibrate?.(15); } }, 380);
    looks.set(e.pointerId, L);
  });
  canvas.addEventListener('pointermove', (e) => {
    const L = looks.get(e.pointerId); if (!L) return;
    const k = 1.9 * (S.tsens || 1);
    IN.dx += (e.clientX - L.x) * k; IN.dy += (e.clientY - L.y) * k; L.x = e.clientX; L.y = e.clientY;
    L.moved = Math.max(L.moved, Math.hypot(e.clientX - L.x0, e.clientY - L.y0));
  });
  const lookUp = (e) => {
    const L = looks.get(e.pointerId); if (!L) return; looks.delete(e.pointerId); clearTimeout(L.timer);
    if (L.dig) IN.mouse[0] = false;
    else if (L.moved < 12 && performance.now() - L.t < 350 && e.type === 'pointerup') { IN.mouse[2] = true; IN.clicked[2] = true; IN.rel2 = 2; }
  };
  canvas.addEventListener('pointerup', lookUp); canvas.addEventListener('pointercancel', lookUp);

  // ---------- Dílna: lišta ----------
  const bar = el('div', ''); bar.id = 'touchE';
  const E = app.editor;
  const eb = [
    ['panel', '☰', 'Panel nástrojů', () => document.body.classList.toggle('edOpen')],
    ['hand', '✋', 'Jeden prst otáčí (jinak kreslí)', (b) => { E.controls.hand = !E.controls.hand; b.classList.toggle('on', E.controls.hand); }],
    ['opp', '◐', 'Opačná akce nástroje (kreslit ↔ mazat)', (b) => { E.touchOpp = !E.touchOpp; b.classList.toggle('on', E.touchOpp); }],
    ['undo', '↶', 'Zpět', () => E.undo(false)], ['redo', '↷', 'Znovu', () => E.undo(true)],
    ['focus', '⌖', 'Zaměřit na střed (dvojité klepnutí = na místo)', () => E.controls.reset()],
  ];
  for (const [id, ic, title, fn] of eb) { const b = el('button', 'tb', ic); b.title = title; b.dataset.id = id; b.addEventListener('click', (e) => { e.preventDefault(); fn(b); }); bar.append(b); }
  document.body.append(bar);
}
