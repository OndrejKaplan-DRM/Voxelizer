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
import { initAudio, setVolume, sfx, bankStats, AU } from './audio/audio.js';
import { natureStats, natureCall } from './audio/nature.js';
import { VERSION } from './core/const.js';
import { pal, B } from './core/palette.js';
import { LIB } from './core/model.js';
import { PRESETS, effective } from './core/quality.js';
import { setPhysLevel } from './play/physics.js';
import { MISSIONS, freeMission } from './game/missions.js';
import { installBench } from './ui/bench.js';
import { installEko } from './ui/ekopanel.js';

THREE.ColorManagement.enabled = false;   // barvy bereme tak, jak jsou zapsané (sRGB); gamu řeší vlastní shadery
const SETV = 4;   // 3 = 0.8.0: předvolby kvality; 4 = 0.9.0: nejmenší voxel 2× (T460 8 cm) – detail a předvolba zpět na výchozí
const DEF = { sv: SETV, keys: {}, preset: 't460', dof: true, q: 1.0, minL: 3, range: 600, scale: 0.85, sens: 1, vol: 0.8, auto: true, touch: 'auto', tsens: 1 };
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
    // ztráta kontextu WebGL (slabé iGPU ve Windows, TDR): Three.js obnoví své objekty samo, terén a textury požáru
    // jsou vlastní GL → po obnově se postaví znovu a chunky se přemeshují z dat (zůstala v paměti)
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.glLost = true; }, false);
    canvas.addEventListener('webglcontextrestored', () => { this.glLost = false; if (this.world && this.world.restoreGL) this.world.restoreGL(); }, false);
    const hc = navigator.hardwareConcurrency || 4;
    this.pool = new Pool(Math.max(1, Math.min(3, hc - 1)));
    this.pool.onMain = () => setTimeout(() => this.toast('Tady (náhled v okně) nejdou vlákna – svět se staví pomaleji. Stažený soubor nebo artefakt běží plnou rychlostí.', 7), 600);
    if (this.pool.fallback) this.pool.onMain();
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
    canvas.addEventListener('click', () => { initAudio(); if (this.mode === 'world' && !IN.locked && !TOUCH.on && !anyPanel() && !(this.world && this.world.tour.on)) this.lock(); });
    // dotyk v režimu „samo“ se vypne, jakmile se pohne skutečná myš (notebook s dotykovým displejem)
    addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && TOUCH.on && TOUCH.force === 'auto' && (Math.abs(e.movementX) + Math.abs(e.movementY) > 2)) setTouch(false); });
    this.ui.menuState(); openPanel(this, '#menu');
    installBench(this); installEko(this);
    // předehřátí: krajina první mise se generuje už pod menu (workery), takže „Ohnivá linie → Louka“ je hned hratelná
    if (/noprewarm/.test(location.search)) this.noPrewarm = true;
    if (/noprecompile/.test(location.search)) this.noPrecompile = true;   // jen pro srovnávací zkoušku
    setTimeout(() => { if (!this.world && !this.noPrewarm) { this.startGame('louka', true); } }, 400);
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
    if (m === 'world' && this.world && this.world.prewarm) this.dropPrewarm();
    if (m === 'world' && !this.world) return this.openWorldStart();
    this.started = true;
    if (this.mode === 'world' && m !== 'world' && document.pointerLockElement) document.exitPointerLock();
    this.mode = m;
    this.editor.activate(m === 'editor');
    this.ui.mode(m);
    if (m === 'world') { this.ui.hotbar(); if (lock) this.lock(); }   // přepnutí kliknutím: rovnou hrát, bez dalšího kliknutí
    document.body.classList.toggle('game', m === 'world' && !!(this.world && this.world.game));
    this.ui.menuState();
  }
  openWorldStart() {
    document.getElementById('wsCont').style.display = this.world ? '' : 'none';
    openPanel(this, '#worldStart');
  }
  async startWorld(type, seed, fresh) {
    this.noPrewarm = true;
    if (this.world) this.world.dispose();
    this.ui.hideFire && this.ui.hideFire();
    if (fresh) { const { del } = await import('./core/store.js'); await del('worlds', `v4:${type}:${seed}`); }
    this.settings.lastWorld = { type, seed }; this.saveSettings();
    this.world = new WorldMode(this, { type, seed, quality: this.quality() });
    this.world.resize(innerWidth, innerHeight);
    this.setMode('world', true);
  }
  // Ohnivá linie: nový svět pro misi (bez uložených změn), brífink se otevře po načtení palivové mapy
  startGame(id, prewarm = false) {
    // předehřátý svět stejné mise převzít (jen když ještě nezačala)
    if (!prewarm && this.world && this.world.prewarm && this.world.game && this.world.game.M.id === id) {
      this.world.prewarm = false; this.setMode('world', false); this.world.game.activate(); return;
    }
    const M0 = id === 'volna' ? freeMission(mulberry((Date.now() & 0xffffff) | 1)) : MISSIONS.find((m) => m.id === id);
    if (!M0) return;
    const M = { ...M0, salt: (this.gameRuns = (this.gameRuns || 0) + 1) };
    if (this.world) this.world.dispose();
    this.ui.hideFire && this.ui.hideFire();
    this.world = new WorldMode(this, { type: 'krajina', seed: M.seed, quality: this.quality(), mission: M });
    this.world.resize(innerWidth, innerHeight);
    if (prewarm) { this.world.prewarm = true; return; }
    this.setMode('world', false);
  }
  // sandbox nebo jiná mise: předehřátý svět zahodit
  dropPrewarm() { if (this.world && this.world.prewarm) { this.world.dispose(); this.world = null; } }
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
    if (this.mode === 'world' && actHit('inv') && !(this.world && ((this.world.tour && this.world.tour.on) || this.world.hunt))) {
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
    if (this.world && this.world.prewarm) this.world.update(dt);     // předehřátí: jen streamování a palivová mapa
    if (this.mode === 'world' && this.world) {
      if (this.pendingModel) { this.world.slots[8] = { k: 'model', id: this.pendingModel }; this.pendingModel = null; this.ui.hotbar(); }
      this.world.update(dt);
    } else this.editor.update(dt);
    document.getElementById('clickPlay').classList.toggle('show', this.mode === 'world' && !IN.locked && !this.freeMouse && !anyPanel() && !!this.world && this.world.spawned && !this.world.tour.on);
    document.getElementById('loading').classList.toggle('show', this.mode === 'world' && !!this.world && !this.world.spawned);
  }
  renderOnce() { if (this.glLost) return; if (this.mode === 'world' && this.world) this.world.render(this.renderer); else this.editor.render(this.renderer); }
  loop(now) {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    if (this.hold) return;
    const c0 = performance.now();
    this.step(dt);
    this.renderOnce();
    endFrame();
    // měření a automatická kvalita
    this.fpsA += ((1 / Math.max(dt, 1e-3)) - this.fpsA) * 0.05;
    this.cpuA = (this.cpuA || 0) + ((performance.now() - c0) - (this.cpuA || 0)) * 0.05;     // CPU snímku (simulace + příprava kreslení)
    if (!this.hz) { this._hzN = (this._hzN || 0) + 1; if (!this._hz0) this._hz0 = now; else if (now - this._hz0 > 1000 && this._hzN > 20) this.hz = (this._hzN - 1) * 1000 / (now - this._hz0); }
    if (!this.tReady && this.mode === 'world' && this.world && this.world.spawned) this.tReady = performance.now();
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

function mulberry(a) { return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const app = new App();
// testovací a ladicí API
window.__vox = {
  app, VERSION, pal, B, LIB, IN,
  step: (dt = 1 / 60, n = 1) => { for (let i = 0; i < n; i++) { app.step(dt); endFrame(); } },
  renderOnce: () => app.renderOnce(),
  snap: () => { app.renderOnce(); return app.renderer.domElement.toDataURL('image/png'); },
  bank: () => bankStats(),
  sfx, nature: () => natureStats(), natureCall, AU,
};
