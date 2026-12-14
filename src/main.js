import { act, actHit, setKeys } from './ui/keymap.js';
// Voxelizer – vstupní bod: renderer, fond workerů, přepínání Dílna/Svět, smyčka, automatická kvalita, testovací API.
import * as THREE from 'three';
import { Pool } from './core/pool.js';
import { Editor } from './editor/editor.js';
import { WorldMode } from './play/worldmode.js';
import { UI } from './ui/ui.js';
import { initInput, endFrame, IN, hit } from './ui/input.js';
import { initTouch, TOUCH, setTouch } from './ui/touch.js';
import { initNav, openPanel, closePanels, anyPanel, NAV, back } from './ui/menu.js';
import { initAudio, setVolume, sfx, bankStats } from './audio/audio.js';
import { VERSION } from './core/const.js';
import { pal, B } from './core/palette.js';
import { LIB } from './core/model.js';
import { PRESETS, effective } from './core/quality.js';
import { setPhysLevel } from './play/physics.js';

THREE.ColorManagement.enabled = false;   // barvy bereme tak, jak jsou zapsané (sRGB); gamu řeší vlastní shadery
const SETV = 3;   // 3 = 0.8.0: předvolby kvality (stará nastavení detailu a rozmazání se vrátí na předvolbu T460)
const DEF = { sv: SETV, keys: {}, preset: 't460', dof: false, q: 1.0, minL: 2, range: 600, scale: 0.85, sens: 1, vol: 0.8, auto: true, touch: 'auto', tsens: 1 };
class App {
  constructor() {
    this.settings = { ...DEF };
    try { Object.assign(this.settings, JSON.parse(localStorage.getItem('vox-settings') || '{}')); } catch (e) { /* */ }
    // nová verze nastavení: dočasné stavy (dotyk, rozlišení snížené automatikou) se vrátí na výchozí, klávesy a hlasitost zůstanou
    if (this.settings.sv !== SETV) { this.settings.touch = 'auto'; for (const k of ['scale', 'q', 'preset', 'dof', 'minL', 'range']) this.settings[k] = DEF[k]; this.settings.sv = SETV; }
    setKeys(this.settings.keys);
    const canvas = document.getElementById('c');
    // kontrola při startu: bez WebGL2 čitelná hláška místo černé obrazovky
    if (!document.createElement('canvas').getContext('webgl2')) {
      document.body.insertAdjacentHTML('beforeend', '<div style="position:fixed;inset:0;display:grid;place-items:center;background:#111;color:#eee;font:18px sans-serif;padding:2em;text-align:center">Voxelizer potřebuje WebGL 2. Zapni v prohlížeči hardwarovou akceleraci nebo zkus Chrome, Edge či Firefox.</div>');
      throw new Error('WebGL2 není k dispozici');
    }
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;   // vlastní shadery řeší gamu samy
    this.renderer.setClearColor(0x000000);
    const hc = navigator.hardwareConcurrency || 4;
    this.pool = new Pool(Math.max(1, Math.min(3, hc - 1)));
    initInput(canvas);
    this.editor = new Editor(this);
    this.world = null;
    this.ui = new UI(this);
    this.mode = null;
    initTouch(this);
    this.setMode('editor');
    initNav(this); this.started = false;
    this.editor.generate('strom', { druh: 'dub', seme: 3, variabilita: 35 }, true);
    this.applySettings();
    addEventListener('resize', () => this.resize()); this.resize();
    canvas.addEventListener('click', () => { initAudio(); if (this.mode === 'world' && !IN.locked && !TOUCH.on && !anyPanel()) this.lock(); });
    // dotyk v režimu „samo“ se vypne, jakmile se pohne skutečná myš (notebook s dotykovým displejem)
    addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && TOUCH.on && TOUCH.force === 'auto' && (Math.abs(e.movementX) + Math.abs(e.movementY) > 2)) setTouch(false); });
    this.ui.menuState(); openPanel(this, '#menu');
    addEventListener('keydown', () => initAudio(), { once: true });
    addEventListener('pointerdown', () => initAudio(), { once: true });
    this.fpsA = 60; this.lowT = 0; this.highT = 0; this.last = performance.now();
    this.loop = this.loop.bind(this); requestAnimationFrame(this.loop);
  }
  saveSettings() { try { localStorage.setItem('vox-settings', JSON.stringify(this.settings)); } catch (e) { /* */ } }
  // účinná kvalita: předvolba (T460 / vyvážená / kino) nebo vlastní hodnoty; rozlišení může automatika snížit i v předvolbě
  quality() { const S = this.settings, E = effective(S); if (S.scaleAuto) E.scale = Math.min(E.scale, S.scaleAuto); return E; }
  applySettings() {
    const S = this.settings, E = this.quality();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1) * E.scale);
    this.resize();
    setPhysLevel(E.phys);
    if (this.world) { this.world.setQuality(E); }
    setVolume(S.vol);
  }
  resize() {
    const w = innerWidth, h = innerHeight; this.renderer.setSize(w, h, false);
    this.editor.resize(w, h); if (this.world) this.world.resize(w, h);
  }
  setMode(m, lock) {
    if (m === 'world' && !this.world) return this.openWorldStart();
    this.started = true;
    if (this.mode === 'world' && m !== 'world' && document.pointerLockElement) document.exitPointerLock();
    this.mode = m;
    this.editor.activate(m === 'editor');
    this.ui.mode(m);
    if (m === 'world') { this.ui.hotbar(); if (lock) this.lock(); }   // přepnutí kliknutím: rovnou hrát, bez dalšího kliknutí
    this.ui.menuState();
  }
  openWorldStart() {
    document.getElementById('wsCont').style.display = this.world ? '' : 'none';
    openPanel(this, '#worldStart');
  }
  async startWorld(type, seed, fresh) {
    if (this.world) this.world.dispose();
    if (fresh) { const { del } = await import('./core/store.js'); await del('worlds', `v4:${type}:${seed}`); }
    this.settings.lastWorld = { type, seed }; this.saveSettings();
    this.world = new WorldMode(this, { type, seed, quality: this.quality() });
    this.world.resize(innerWidth, innerHeight);
    this.setMode('world', true);
  }
  lock() { const c = this.renderer.domElement; if (c.requestPointerLock) { try { const p = c.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* */ } } }
  giveModel(id) {
    if (!this.world) { this.toast('Nejdřív otevři Svět – model bude ve slotu 9.'); this.pendingModel = id; return; }
    this.world.slots[8] = { k: 'model', id }; this.world.sel = 8; this.ui.hotbar(); this.toast('Model je ve slotu 9. Přepni na Svět a pravým tlačítkem ho postav (R otočí).');
  }
  toast(t) { this.ui.toast(t); }
  step(dt) {
    // globální klávesy
    if (actHit('debug')) this.ui.toggle('#dbg');
    if (actHit('help')) { if (document.getElementById('help').classList.contains('show')) back(this); else openPanel(this, '#help'); }
    if (this.mode === 'world' && actHit('inv')) {
      if (document.getElementById('inv').classList.contains('show')) back(this); else { this.ui.inventory(); openPanel(this, '#inv'); }
    }
    if (this.mode === 'editor' && hit('Tab') && !anyPanel()) this.ui.toggleEdPanel();   // Tab v Dílně = panel nástrojů (úzké okno)
    // Alt (podržet) = volná myš: klikni na lištu, slot nebo tlačítko; puštěním se hra zase zamkne
    if (this.mode === 'world' && !TOUCH.on) {
      const free = act('free');
      if (free && IN.locked) { NAV.own = true; this.freeMouse = true; document.exitPointerLock(); }
      if (!free && this.freeMouse) { this.freeMouse = false; if (!anyPanel()) this.lock(); }
    }
    // dotyk: bez zámku myši; „hraje se“, dokud není otevřený panel
    if (TOUCH.on) IN.locked = this.mode === 'world' && !document.querySelector('.panel.show');
    if (actHit('switch')) this.setMode(this.mode === 'editor' ? 'world' : 'editor', true);
    if (this.mode === 'world' && this.world) {
      if (this.pendingModel) { this.world.slots[8] = { k: 'model', id: this.pendingModel }; this.pendingModel = null; this.ui.hotbar(); }
      this.world.update(dt);
    } else this.editor.update(dt);
    document.getElementById('clickPlay').classList.toggle('show', this.mode === 'world' && !IN.locked && !this.freeMouse && !anyPanel() && !!this.world && this.world.spawned);
    document.getElementById('loading').classList.toggle('show', this.mode === 'world' && !!this.world && !this.world.spawned);
  }
  renderOnce() { if (this.mode === 'world' && this.world) this.world.render(this.renderer); else this.editor.render(this.renderer); }
  loop(now) {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    if (this.hold) return;
    this.step(dt);
    this.renderOnce();
    endFrame();
    // měření a automatická kvalita
    this.fpsA += ((1 / Math.max(dt, 1e-3)) - this.fpsA) * 0.05;
    if (this.settings.auto && this.mode === 'world' && this.world && this.world.spawned) {
      if (this.fpsA < 45) { this.lowT += dt; this.highT = 0; } else if (this.fpsA > 58) { this.highT += dt; this.lowT = 0; } else { this.lowT = 0; this.highT = 0; }
      const S = this.settings, E = this.quality();
      if (this.lowT > 3 && E.scale > 0.55) { this.lowT = 0; S.scaleAuto = +(E.scale - 0.1).toFixed(2); this.applySettings(); this.toast(`Automatická kvalita: rozlišení ${Math.round(S.scaleAuto * 100)} %`); }
      // dohrávání nestíhá (víc než 40 % uzlů čeká déle než 8 s): ubrat detail, ne rozlišení – generování je na procesoru
      const st = this.world.stream.stats; if (st.needed && st.pending / st.needed > 0.4) this.backT = (this.backT || 0) + dt; else this.backT = 0;
      if (this.highT > 12 && S.scaleAuto) { this.highT = 0; S.scaleAuto = +(S.scaleAuto + 0.05).toFixed(2); if (S.scaleAuto >= effective(S).scale) S.scaleAuto = 0; this.applySettings(); }
    }
    if (!this._hudT || now - this._hudT > 250) { this._hudT = now; this.ui.hud(this.world && this.mode === 'world' ? this.world.stats() : null, this.fpsA); }
  }
}

const app = new App();
// testovací a ladicí API
window.__vox = {
  app, VERSION, pal, B, LIB, IN,
  step: (dt = 1 / 60, n = 1) => { for (let i = 0; i < n; i++) { app.step(dt); endFrame(); } },
  renderOnce: () => app.renderOnce(),
  snap: () => { app.renderOnce(); return app.renderer.domElement.toDataURL('image/png'); },
  bank: () => bankStats(),
  sfx,
};
