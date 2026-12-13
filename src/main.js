import { actHit, setKeys } from './ui/keymap.js';
// Voxelizer – vstupní bod: renderer, fond workerů, přepínání Dílna/Svět, smyčka, automatická kvalita, testovací API.
import * as THREE from 'three';
import { Pool } from './core/pool.js';
import { Editor } from './editor/editor.js';
import { WorldMode } from './play/worldmode.js';
import { UI } from './ui/ui.js';
import { initInput, endFrame, IN, hit } from './ui/input.js';
import { initTouch, TOUCH, setTouch } from './ui/touch.js';
import { initAudio, setVolume, sfx, bankStats } from './audio/audio.js';
import { VERSION } from './core/const.js';
import { pal, B } from './core/palette.js';
import { LIB } from './core/model.js';

THREE.ColorManagement.enabled = false;   // barvy bereme tak, jak jsou zapsané (sRGB); gamu řeší vlastní shadery
const DEF = { keys: {}, dof: true, q: 1.5, scale: 0.85, sens: 1, vol: 0.8, auto: true, touch: 'auto', tsens: 1 };
class App {
  constructor() {
    this.settings = { ...DEF };
    try { Object.assign(this.settings, JSON.parse(localStorage.getItem('vox-settings') || '{}')); } catch (e) { /* */ }
    setKeys(this.settings.keys);
    const canvas = document.getElementById('c');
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
    this.editor.generate('strom', { druh: 'dub', seme: 3, variabilita: 35 }, true);
    this.applySettings();
    addEventListener('resize', () => this.resize()); this.resize();
    canvas.addEventListener('click', () => { initAudio(); if (this.mode === 'world' && !IN.locked && !TOUCH.on) this.lock(); });
    addEventListener('keydown', () => initAudio(), { once: true });
    addEventListener('pointerdown', () => initAudio(), { once: true });
    this.fpsA = 60; this.lowT = 0; this.highT = 0; this.last = performance.now();
    this.loop = this.loop.bind(this); requestAnimationFrame(this.loop);
  }
  saveSettings() { try { localStorage.setItem('vox-settings', JSON.stringify(this.settings)); } catch (e) { /* */ } }
  applySettings() {
    const S = this.settings;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1) * S.scale);
    this.resize();
    if (this.world) { this.world.setQuality(S.q); this.world.post.enabled = S.dof; }
    setVolume(S.vol);
  }
  resize() {
    const w = innerWidth, h = innerHeight; this.renderer.setSize(w, h, false);
    this.editor.resize(w, h); if (this.world) this.world.resize(w, h);
  }
  setMode(m) {
    if (m === 'world' && !this.world) return this.openWorldStart();
    if (this.mode === 'world' && m !== 'world' && document.pointerLockElement) document.exitPointerLock();
    this.mode = m;
    this.editor.activate(m === 'editor');
    this.ui.mode(m);
    if (m === 'world') { this.ui.hotbar(); }
  }
  openWorldStart() {
    document.getElementById('wsCont').style.display = this.world ? '' : 'none';
    this.ui.show('#worldStart');
  }
  startWorld(type, seed) {
    if (this.world) this.world.dispose();
    this.world = new WorldMode(this, { type, seed, q: this.settings.q });
    this.world.resize(innerWidth, innerHeight);
    this.setMode('world');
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
    if (actHit('help') && this.mode === 'world') this.ui.toggle('#help');
    if (this.mode === 'world' && actHit('inv')) {
      const inv = document.getElementById('inv');
      if (inv.classList.contains('show')) { this.ui.hide(inv); this.lock(); } else { this.ui.inventory(); this.ui.show(inv); if (document.pointerLockElement) document.exitPointerLock(); }
    }
    // dotyk: bez zámku myši; „hraje se“, dokud není otevřený panel
    if (TOUCH.on) IN.locked = this.mode === 'world' && !document.querySelector('.panel.show');
    if (actHit('switch')) this.setMode(this.mode === 'editor' ? 'world' : 'editor');
    if (this.mode === 'world' && this.world) {
      if (this.pendingModel) { this.world.slots[8] = { k: 'model', id: this.pendingModel }; this.pendingModel = null; this.ui.hotbar(); }
      this.world.update(dt);
    } else this.editor.update(dt);
    document.getElementById('clickPlay').classList.toggle('show', this.mode === 'world' && !IN.locked && !document.getElementById('inv').classList.contains('show') && !document.getElementById('worldStart').classList.contains('show') && !!this.world && this.world.spawned);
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
      const S = this.settings;
      if (this.lowT > 3) { this.lowT = 0; if (S.scale > 0.6) S.scale = +(S.scale - 0.1).toFixed(2); else if (S.q > 1.25) S.q = +(S.q - 0.25).toFixed(2); this.applySettings(); this.toast(`Automatická kvalita: rozlišení ${Math.round(S.scale * 100)} %, detail ${S.q}`); }
      if (this.highT > 12 && S.scale < 0.85) { this.highT = 0; S.scale = +(S.scale + 0.05).toFixed(2); this.applySettings(); }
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
