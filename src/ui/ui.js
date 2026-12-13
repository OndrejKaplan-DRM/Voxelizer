import { ACTIONS, keysOf, keyName, setKeys } from './keymap.js';
import { TOUCH, setTouch } from './touch.js';
import { IN } from './input.js';
// HTML rozhraní: horní lišta, panel Dílny, hotbar a inventář Světa, nastavení, nápověda, oznámení.
import { pal, B, cssOf, colorIndex, hexOf, N_BUILTIN } from '../core/palette.js';
import { M_SOLID, M_GLASS, M_EMIT, M_WATER, M_LEAVES, VERSION } from '../core/const.js';
import { GENS } from '../editor/shapes.js';
import { SPECIES } from '../world/trees.js';
import { TOOLS as ETOOLS, TOOL_NAMES } from '../editor/editor.js';
import { BLOCKS, TOOLS as WTOOLS } from '../play/worldmode.js';
import { LIB, libLoad, libDelete, modelToJSON, modelFromJSON, libSave } from '../core/model.js';
import { sfx } from '../audio/audio.js';

const $ = (s, r = document) => r.querySelector(s);
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const k in attrs) { if (k === 'on') for (const ev in attrs.on) e.addEventListener(ev, attrs.on[ev]); else if (k === 'style') e.style.cssText = attrs[k]; else if (k in e && k !== 'list') e[k] = attrs[k]; else e.setAttribute(k, attrs[k]); }
  for (const c of kids) if (c != null) e.append(c);
  return e;
};
const MATS = [[M_SOLID, 'pevný'], [M_GLASS, 'sklo'], [M_EMIT, 'svítí'], [M_LEAVES, 'listí'], [M_WATER, 'voda']];
const EDPAL = ['kamen', 'tmavykamen', 'bridlice', 'mramor', 'bila', 'cerna', 'cihla', 'prkna', 'kmen', 'hlina', 'pisek', 'pisek_r', 'trava', 'trava2', 'listi', 'listi_s', 'jehlici', 'listi_p', 'strecha', 'zlato', 'snih', 'led', 'sklo', 'voda', 'lampa', 'lava', 'krystal', 'kvet_r', 'kvet_z', 'oblak', 'sedlo', 'jil'];

export class UI {
  constructor(app) {
    this.app = app;
    this.build();
  }
  build() {
    const A = this.app;
    // horní lišta
    $('#tabEd').onclick = () => A.setMode('editor');
    $('#tabWorld').onclick = () => A.openWorldStart();
    $('#btnHelp').onclick = () => this.toggle('#help');
    $('#btnSet').onclick = () => { this.settings(); this.toggle('#settings'); };
    $('#ver').textContent = 'v' + VERSION;
    for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => this.hide(b.closest('.panel'));
    // start světa
    $('#wsGo').onclick = () => { const t = $('#wsType').value, s = parseInt($('#wsSeed').value, 10) || 1; this.hide('#worldStart'); A.startWorld(t, s); };
    $('#wsRand').onclick = () => { $('#wsSeed').value = Math.floor(Math.random() * 99999); };
    $('#wsCont').onclick = () => { this.hide('#worldStart'); A.setMode('world'); };
    // klik do obrazu ve Světě = zamknout myš
    $('#clickPlay').onclick = () => A.lock();
    this.editorPanel();
    this.hotbar();
  }
  toggle(s) { const e = typeof s === 'string' ? $(s) : s; e.classList.toggle('show'); }
  show(s) { (typeof s === 'string' ? $(s) : s).classList.add('show'); }
  hide(s) { (typeof s === 'string' ? $(s) : s).classList.remove('show'); }
  mode(m) {
    $('#tabEd').classList.toggle('on', m === 'editor'); $('#tabWorld').classList.toggle('on', m === 'world');
    document.body.dataset.mode = m;
  }
  hp(v) { const e = $('#hp'); if (!e) return; e.classList.toggle('show', v < 99.5); e.firstChild.style.width = Math.max(0, v) + '%'; }
  death(cause) { const e = $('#death'); if (!e) return; e.classList.toggle('show', !!cause); if (cause) $('#deathCause').textContent = 'Příčina: ' + cause; }
  toast(t) {
    const e = h('div', { className: 'toast', textContent: t }); $('#toasts').append(e);
    setTimeout(() => e.classList.add('out'), 2600); setTimeout(() => e.remove(), 3200);
  }
  // ---------- Dílna ----------
  editorPanel() {
    const P = $('#edPanel'); P.innerHTML = '';
    const ed = () => this.app.editor;
    // nástroje
    P.append(h('h3', {}, 'Nástroje'));
    const tools = h('div', { className: 'tools', id: 'edTools' });
    for (const t of ETOOLS) tools.append(h('button', { className: 'tbtn', textContent: TOOL_NAMES[t], on: { click: () => { ed().tool = t; ed().boxA = null; this.editorTools(); } } }));
    P.append(tools);
    const mir = h('div', { className: 'row' }, 'Zrcadlit: ');
    ['X', 'Y', 'Z'].forEach((a, i) => mir.append(h('label', { className: 'chk' }, h('input', { type: 'checkbox', on: { change: (e) => { ed().mirror[i] = e.target.checked; } } }), a)));
    P.append(mir);
    P.append(h('div', { className: 'row' },
      h('button', { textContent: '↶ Zpět', title: 'Ctrl+Z', on: { click: () => ed().undo(false) } }),
      h('button', { textContent: '↷ Znovu', title: 'Ctrl+Y', on: { click: () => ed().undo(true) } }),
      h('button', { textContent: 'Vymazat vše', on: { click: () => ed().clear() } })));
    // výběr
    P.append(h('h3', {}, 'Výběr (hůlka)'));
    P.append(h('div', { className: 'row', id: 'selRow' },
      h('button', { textContent: 'Smazat', on: { click: () => ed().selApply('delete') } }),
      h('button', { textContent: 'Obarvit', on: { click: () => ed().selApply('paint') } }),
      h('button', { textContent: 'Otočit (R)', on: { click: () => ed().selApply('rot') } }),
      h('button', { textContent: 'Zrcadlit (M)', on: { click: () => ed().selApply('mirror') } }),
      h('button', { textContent: 'Kopie (Ctrl+D)', on: { click: () => ed().selApply('copy', [2, 0, 0]) } })));
    // paleta
    P.append(h('h3', {}, 'Barva a materiál'));
    const pg = h('div', { className: 'palette', id: 'edPal' });
    P.append(pg);
    const cr = h('div', { className: 'row' });
    const ci = h('input', { type: 'color', id: 'edColor', value: '#e05a3a' });
    const ms = h('select', { id: 'edMat' }); for (const [m, n] of MATS) ms.append(h('option', { value: m, textContent: n }));
    const applyC = () => { ed().color = colorIndex(parseInt(ci.value.slice(1), 16), +ms.value); this.editorPalette(); };
    ci.oninput = applyC; ms.onchange = applyC;
    cr.append('Vlastní: ', ci, ms); P.append(cr);
    // generátory
    P.append(h('h3', {}, 'Generátory tvarů'));
    const gs = h('select', { id: 'genSel' }); for (const k in GENS) gs.append(h('option', { value: k, textContent: GENS[k].name }));
    const gp = h('div', { className: 'gparams', id: 'genParams' });
    const rep = h('label', { className: 'chk' }, h('input', { type: 'checkbox', id: 'genRep', checked: true }), 'nahradit model');
    gs.onchange = () => this.genParams();
    P.append(h('div', { className: 'row' }, gs, rep), gp,
      h('div', { className: 'row' }, h('button', { className: 'prim', textContent: 'Vytvořit', on: { click: () => ed().generate(gs.value, this.readParams(), $('#genRep').checked) } })));
    this.genParams();
    // model a knihovna
    P.append(h('h3', {}, 'Model'));
    P.append(h('div', { className: 'row' }, h('input', { id: 'edName', value: 'můj model', style: 'flex:1' }),
      h('button', { className: 'prim', textContent: 'Uložit do knihovny', on: { click: async () => { await ed().saveToLib($('#edName').value); this.library(); this.hotbar(); } } })));
    P.append(h('div', { className: 'row' },
      h('button', { textContent: 'Nový', on: { click: () => { ed().newModel(64); ed().libId = null; this.editorInfo(); } } }),
      h('button', { textContent: 'Export souboru', on: { click: () => this.exportModel() } }),
      h('label', { className: 'btnlike' }, 'Import', h('input', { type: 'file', accept: '.json', style: 'display:none', on: { change: (e) => this.importModel(e) } }))));
    P.append(h('div', { id: 'edInfo', className: 'info' }));
    P.append(h('h3', {}, 'Knihovna modelů'));
    P.append(h('div', { id: 'lib', className: 'lib' }));
    this.editorTools(); this.editorPalette(); libLoad().then(() => { this.library(); this.hotbar(); });
  }
  genParams() {
    const g = GENS[$('#genSel').value], box = $('#genParams'); box.innerHTML = '';
    for (const k in g.params) {
      const v = g.params[k];
      let inp;
      if (k === 'druh') { inp = h('select', {}); for (const s in SPECIES) inp.append(h('option', { value: s, textContent: s })); inp.value = v; }
      else inp = h('input', { type: 'number', value: v, style: 'width:64px' });
      inp.dataset.k = k;
      box.append(h('label', { className: 'gp' }, k + ' ', inp));
    }
  }
  readParams() {
    const p = {}; for (const e of $('#genParams').querySelectorAll('[data-k]')) p[e.dataset.k] = e.tagName === 'SELECT' ? e.value : +e.value; return p;
  }
  editorTools() { const ed = this.app.editor; if (!ed) return; [...$('#edTools').children].forEach((b, i) => b.classList.toggle('on', ETOOLS[i] === ed.tool)); }
  editorPalette() {
    const ed = this.app.editor, pg = $('#edPal'); if (!pg) return; pg.innerHTML = '';
    const list = EDPAL.map((n) => B[n]);
    for (let r = 0; r < 6; r++) for (let g = 0; g < 6; g++) for (let b = 0; b < 6; b += 1) if ((r + g + b) % 2 === 0 || r === g && g === b) list.push(colorIndex((r * 51) << 16 | (g * 51) << 8 | (b * 51)));
    for (const i of list) {
      const m = pal.mat[i];
      pg.append(h('div', { className: 'sw' + (ed && ed.color === i ? ' on' : '') + (m === M_GLASS ? ' glass' : m === M_EMIT ? ' emit' : m === M_WATER ? ' water' : ''), title: (pal.name[i] || cssOf(i)), style: `background:${cssOf(i)}`, on: { click: () => { ed.color = i; this.editorPalette(); } } }));
    }
    if (ed) { const ci = $('#edColor'); if (ci) ci.value = cssOf(ed.color); const ms = $('#edMat'); if (ms) ms.value = pal.mat[ed.color]; }
  }
  editorInfo() {
    const ed = this.app.editor, e = $('#edInfo'); if (!ed || !e) return;
    clearTimeout(this._eit); this._eit = setTimeout(() => { e.textContent = `Voxelů: ${ed.count()} · mřížka ${ed.N}³ · výběr ${ed.sel.size} · kroků zpět ${ed.undoS.length}`; }, 80);
  }
  library() {
    const L = $('#lib'); if (!L) return; L.innerHTML = '';
    if (!LIB.list.length) L.append(h('div', { className: 'info' }, 'Zatím prázdná. Ulož model tlačítkem výše.'));
    for (const m of LIB.list) {
      L.append(h('div', { className: 'libit' },
        h('span', { className: 'nm', textContent: `${m.name}`, title: `${m.sx}×${m.sy}×${m.sz}, ${m.count} voxelů` }),
        h('button', { textContent: 'Otevřít', on: { click: () => { this.app.editor.loadModel(m); $('#edName').value = m.name; this.editorInfo(); } } }),
        h('button', { textContent: 'Do světa', title: 'Dá model do slotu 9 v hotbaru Světa', on: { click: () => { this.app.giveModel(m.id); } } }),
        h('button', { textContent: '✕', title: 'Smazat', on: { click: async () => { await libDelete(m.id); this.library(); } } })));
    }
  }
  exportModel() {
    const ed = this.app.editor;
    import('../core/model.js').then(({ modelFromWorld }) => {
      const m = modelFromWorld(ed.world, ed.N, ed.N, ed.N, $('#edName').value); if (!m) return this.toast('Model je prázdný.');
      const blob = new Blob([JSON.stringify({ format: 'voxelizer-model', v: 1, ...modelToJSON(m) })], { type: 'application/json' });
      const a = h('a', { href: URL.createObjectURL(blob), download: (m.name || 'model').replace(/[^\w\-áčďéěíňóřšťúůýž]+/gi, '_') + '.vox.json' }); document.body.append(a); a.click(); a.remove();
    });
  }
  async importModel(e) {
    const f = e.target.files[0]; if (!f) return;
    try { const j = JSON.parse(await f.text()); const m = modelFromJSON(j); m.id = null; this.app.editor.loadModel(m); $('#edName').value = m.name; this.toast('Model načten ze souboru.'); }
    catch (er) { this.toast('Soubor se nepodařilo načíst: ' + er.message); }
    e.target.value = '';
  }
  // ---------- Svět ----------
  slotHTML(s) {
    if (!s) return h('div', { className: 'slot' });
    if (s.k === 'block') return h('div', { className: 'slot', title: pal.name[s.v] || '' }, h('div', { className: 'cube', style: `background:${cssOf(s.v)}` }));
    if (s.k === 'tool') { const t = WTOOLS[s.id] || { name: s.id, icon: '?' }; const e = h('div', { className: 'slot', title: t.name }, h('div', { className: 'ico', textContent: t.icon })); if (s.id === 'tnt') e.append(h('div', { className: 'lbl', textContent: (s.kg || 50) + ' kg' })); return e; }
    const m = LIB.list.find((q) => q.id === s.id);
    return h('div', { className: 'slot', title: m ? 'Model: ' + m.name + ' (R = otočit)' : 'Model – vyber v inventáři (E)' }, h('div', { className: 'ico', textContent: '🧱' }), h('div', { className: 'lbl', textContent: m ? m.name : 'model' }));
  }
  hotbar() {
    const w = this.app.world, hb = $('#hotbar'); if (!hb) return; hb.innerHTML = '';
    if (!w) return;
    w.slots.forEach((s, i) => { const e = this.slotHTML(s); e.classList.toggle('on', i === w.sel); e.append(h('div', { className: 'num', textContent: i + 1 })); e.onclick = () => { w.sel = i; this.hotbar(); }; hb.append(e); });
    this._hbSel = w.sel;
  }
  inventory() {
    const w = this.app.world, inv = $('#invGrid'); inv.innerHTML = '';
    const give = (s) => { w.slots[w.sel] = s; this.hotbar(); sfx('ui.select', null, { vol: 0.4 }); };
    inv.append(h('h4', {}, 'Bloky'));
    const g1 = h('div', { className: 'ig' }); for (const n of BLOCKS) { const s = { k: 'block', v: B[n] }; const e = this.slotHTML(s); e.title = n; e.onclick = () => give(s); g1.append(e); }
    inv.append(g1, h('h4', {}, 'Nástroje a kouzla'));
    const g2 = h('div', { className: 'ig' }); for (const id in WTOOLS) { const s = { k: 'tool', id }; const e = this.slotHTML(s); e.onclick = () => give(s); g2.append(e); }
    inv.append(g2, h('h4', {}, 'Modely z Dílny'));
    const g3 = h('div', { className: 'ig' });
    if (!LIB.list.length) g3.append(h('div', { className: 'info' }, 'V Dílně ulož model do knihovny a objeví se tady.'));
    for (const m of LIB.list) { const s = { k: 'model', id: m.id }; const e = this.slotHTML(s); e.onclick = () => give(s); g3.append(e); }
    inv.append(g3, h('div', { className: 'info' }, 'Klikni na položku – vloží se do vybraného slotu hotbaru (1–9).'));
  }
  hud(stats, fps) {
    const w = this.app.world;
    if (w && this._hbSel !== w.sel) this.hotbar();
    const d = $('#dbg');
    if (d.classList.contains('show')) {
      const r = this.app.renderer.info.render;
      d.textContent = `FPS ${fps.toFixed(0)} · draw ${r.calls} · troj. ${(r.triangles / 1000).toFixed(0)}k · rozlišení ${(this.app.settings.scale * 100).toFixed(0)}%\n` +
        (stats ? `uzly ${stats.visible}/${stats.needed} · úrovně ${stats.perL.join('/')} · quadů ${(stats.quads / 1000).toFixed(0)}k · meshů ${stats.drawn} · čeká ${stats.pending}\npoloha ${stats.pos.join(', ')} · ${stats.clock}${stats.fly ? ' · létání' : ''}${stats.water ? ' · voda' : ''}\nworkery ${this.app.pool.size}${this.app.pool.fallback ? ' (hlavní vlákno!)' : ''} · gen ${(this.app.pool.stats.genMs / Math.max(1, this.app.pool.stats.gen)).toFixed(1)} ms · mesh ${(this.app.pool.stats.meshMs / Math.max(1, this.app.pool.stats.mesh)).toFixed(1)} ms` : '');
    }
    $('#fps').textContent = fps.toFixed(0) + ' fps';
  }
  settings() {
    const S = this.app.settings, box = $('#setBody'); box.innerHTML = '';
    const row = (lbl, inp) => box.append(h('label', { className: 'setrow' }, h('span', {}, lbl), inp));
    const rng = (k, min, max, step, fmt, on) => { const i = h('input', { type: 'range', min, max, step, value: S[k] }); const o = h('b', { textContent: fmt(S[k]) }); i.oninput = () => { S[k] = +i.value; o.textContent = fmt(S[k]); on && on(); this.app.saveSettings(); }; const w = h('span', { className: 'rng' }, i, o); return w; };
    row('Detail (LOD)', rng('q', 1, 4, 0.25, (v) => `${v} (1 cm do ${(v * 64 * 0.01).toFixed(2)} m)`, () => this.app.applySettings()));
    row('Rozlišení', rng('scale', 0.4, 1, 0.05, (v) => `${Math.round(v * 100)} %`, () => this.app.applySettings()));
    row('Citlivost myši', rng('sens', 0.3, 3, 0.1, (v) => v.toFixed(1)));
    row('Hlasitost', rng('vol', 0, 1, 0.05, (v) => `${Math.round(v * 100)} %`, () => this.app.applySettings()));
    const ac = h('input', { type: 'checkbox', checked: S.auto }); ac.onchange = () => { S.auto = ac.checked; this.app.saveSettings(); };
    row('Automatická kvalita (drží 50+ fps)', ac);
    const df = h('input', { type: 'checkbox', checked: S.dof }); df.onchange = () => { S.dof = df.checked; this.app.applySettings(); this.app.saveSettings(); };
    row('Kamerové rozmazání (blízko < 20 cm, dálka > 100 m)', df);
    const tc = h('select', {}); for (const [v, t] of [['auto', 'samo při dotyku'], ['on', 'zapnuto'], ['off', 'vypnuto']]) tc.append(h('option', { value: v, textContent: t, selected: (S.touch || 'auto') === v }));
    tc.onchange = () => { S.touch = tc.value; TOUCH.force = tc.value; setTouch(tc.value === 'on' || (tc.value === 'auto' && TOUCH.on)); if (tc.value === 'off') IN.locked = false; this.app.saveSettings(); };
    row('Dotykové ovládání (mobil, tablet)', tc);
    row('Citlivost dotyku', rng('tsens', 0.3, 3, 0.1, (v) => v.toFixed(1)));
    // ovládání: klik na klávesu → stiskni novou (Esc zruší, Backspace vrátí výchozí)
    box.append(h('h3', { textContent: 'Ovládání (klikni na klávesu a stiskni novou · Esc zruší · ⌫ výchozí)' }));
    for (const [grp, nm] of [['svet', 'Svět'], ['dilna', 'Dílna'], ['oba', 'Obojí']]) {
      box.append(h('div', { className: 'info', textContent: nm }));
      for (const [id, g, lbl] of ACTIONS) {
        if (g !== grp) continue;
        const b = h('button', { className: 'kbtn', textContent: keysOf(id).map(keyName).join(' / ') });
        b.onclick = () => {
          b.textContent = 'stiskni klávesu…'; b.classList.add('on');
          const on = (e) => {
            e.preventDefault(); e.stopPropagation(); removeEventListener('keydown', on, true); b.classList.remove('on');
            S.keys = S.keys || {};
            if (e.code === 'Backspace') delete S.keys[id];
            else if (e.code !== 'Escape') S.keys[id] = [e.code, ...keysOf(id).filter((c) => c !== e.code)].slice(0, 2);
            setKeys(S.keys); this.app.saveSettings(); b.textContent = keysOf(id).map(keyName).join(' / ');
            const dup = ACTIONS.filter(([o, og]) => o !== id && (og === g || og === 'oba' || g === 'oba') && keysOf(o).includes(e.code)).map((a) => a[2]);
            if (dup.length && e.code !== 'Escape' && e.code !== 'Backspace') this.app.toast('Pozor, stejná klávesa je i u: ' + dup.join(', '));
          };
          addEventListener('keydown', on, true);
        };
        row(lbl, b);
      }
    }
    const rs = h('button', { className: 'kbtn', textContent: 'Vrátit všechny klávesy' }); rs.onclick = () => { S.keys = {}; setKeys(S.keys); this.app.saveSettings(); this.settings(); };
    row('', rs);
    box.append(h('div', { className: 'info' }, 'Detail = jak daleko drží nejjemnější 1cm voxely; každá další úroveň je 2× hrubší a 2× dál. T460: 1,5 a rozlišení 75–85 %. Ultra (1 cm do 2 m, 2 cm do 4 m, 4 cm do 8 m …) = 3,25 – asi 4× víc geometrie, pro silnější grafiku.'));
  }
}
