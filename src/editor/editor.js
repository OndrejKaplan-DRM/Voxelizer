import { act, actHit } from '../ui/keymap.js';
// Rozhraní „Dílna“: modelování z voxelů. Kreslit, mazat, barvit, kapátko, výplň, kouzelná hůlka (výběr), kvádr,
// zrcadlení, generátory tvarů, undo/redo, knihovna modelů.
import * as THREE from 'three';
import { CamCtl } from './camctl.js';
import { VS, CS, PN3, M_SOLID } from '../core/const.js';
import { VoxelWorld } from '../core/world.js';
import { meshChunk } from '../core/mesher.js';
import { makeVoxMaterial, buildGeometry, SHARED } from '../render/voxmat.js';
import { pal, B, colorIndex, hexOf } from '../core/palette.js';
import { raycast } from '../play/physics.js';
import { runGen } from './shapes.js';
import { modelFromWorld, modelVoxels, libSave, LIB } from '../core/model.js';
import { sfx } from '../audio/audio.js';
import { IN, hit, key } from '../ui/input.js';

export const TOOLS = ['draw', 'erase', 'paint', 'pick', 'fill', 'wand', 'box'];
export const TOOL_NAMES = { draw: 'Kreslit (B)', erase: 'Mazat (X)', paint: 'Barvit (P)', pick: 'Kapátko (I)', fill: 'Výplň (F)', wand: 'Hůlka – výběr (G)', box: 'Kvádr (K)' };

export class Editor {
  constructor(app, N = 128) {
    this.app = app; this.N = N; this.H = N;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x353c47);
    this.camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.01, 500);
    this.matO = makeVoxMaterial(false); this.matT = makeVoxMaterial(true);
    this.group = new THREE.Group(); this.scene.add(this.group);
    this.newModel(N);
    // mřížka a hranice
    const L = N * VS;
    this.grid = new THREE.GridHelper(L, N, 0x5a6270, 0x3a414c); this.grid.position.set(L / 2, 0.001, L / 2); this.scene.add(this.grid);
    this.bounds = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(L, L, L)), new THREE.LineBasicMaterial({ color: 0x4a5260 }));
    this.bounds.position.set(L / 2, L / 2, L / 2); this.scene.add(this.bounds);
    const axes = new THREE.AxesHelper(2); this.scene.add(axes);
    // kurzor
    this.cur = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(VS * 1.01, VS * 1.01, VS * 1.01)), new THREE.LineBasicMaterial({ color: 0xffffff }));
    this.scene.add(this.cur); this.cur.visible = false;
    this.boxPrev = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0x55ddff }));
    this.scene.add(this.boxPrev); this.boxPrev.visible = false;
    // výběr (instance průhledných kostek)
    this.selMax = 30000;
    this.selMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(VS * 1.02, VS * 1.02, VS * 1.02), new THREE.MeshBasicMaterial({ color: 0x40c8ff, transparent: true, opacity: 0.35, depthWrite: false }), this.selMax);
    this.selMesh.count = 0; this.selMesh.frustumCulled = false; this.scene.add(this.selMesh);
    this.sel = new Set();
    // kamera: volná rotace (pravé tlačítko táhnout, šipky/WASD, Q/E náklon), kolečko přibližuje k místu pod kurzorem, prostřední posouvá
    this.controls = new CamCtl(this.camera, app.renderer.domElement);
    this.controls.set(new THREE.Vector3(L / 2, L * 0.18, L / 2), L * 1.25);
    this.controls.onRightClick = (e) => this.secondary(e);
    this.tool = 'draw'; this.color = colorIndex(0xe05a3a); this.mirror = [false, false, false];
    this.undoS = []; this.redoS = []; this.op = null;
    this.mouse = new THREE.Vector2(); this.ray = new THREE.Raycaster();
    this.dragging = false; this.lastCell = null; this.boxA = null;
    this.name = 'model';
    const el = app.renderer.domElement;
    // dotyk: druhý prst zruší rozdělaný tah; dvojité klepnutí = zaměřit; podržení = opačná akce nástroje
    this.controls.onMulti = () => { clearTimeout(this.lpT); if (this.dragging) { this.dragging = false; const made = this.op && this.op.size; this.commitOp(); if (made) this.undo(false); } };
    this.touchDown = (e) => {
      const C = this.controls, now = performance.now(), r = el.getBoundingClientRect();
      this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      const lt = this.lastTap; this.lastTap = { t: now, x: e.clientX, y: e.clientY, u: this.undoS.length };
      if (lt && now - lt.t < 320 && Math.hypot(e.clientX - lt.x, e.clientY - lt.y) < 30) {   // dvojité klepnutí
        while (this.undoS.length > lt.u) this.undo(false);
        this.lastOpT = 0; this.lastTap = null; this.focusAt(); return true;
      }
      clearTimeout(this.lpT);
      const x0 = e.clientX, y0 = e.clientY; this.lpXY = [x0, y0, 0];
      this.lpT = setTimeout(() => {
        if (this.lpXY[2] > 10 || C.touches.size !== 1) return;
        if (this.dragging) { this.dragging = false; const made = this.op && this.op.size; this.commitOp(); if (made) this.undo(false); }
        this.secondary(e); navigator.vibrate?.(15);
      }, 480);
      if (C.hand || C.touches.size > 1) return true;
      if (this.touchOpp) { this.secondary(e); return true; }
      return false;
    };
    this.onDown = (e) => { if (!this.active || e.button !== 0) return; if (e.pointerType === 'touch' && this.touchDown(e)) return; this.dragging = true; this.lastCell = null; this.beginOp(); this.apply(e, true); };
    this.onMove = (e) => { if (!this.active) return; if (this.lpXY && e.pointerType === 'touch') this.lpXY[2] = Math.max(this.lpXY[2], Math.hypot(e.clientX - this.lpXY[0], e.clientY - this.lpXY[1])); const r = el.getBoundingClientRect(); this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); if (this.dragging) this.apply(e, false); };
    this.onUp = (e) => { if (e.pointerType === 'touch') clearTimeout(this.lpT); if (e.button !== 0 || !this.dragging) return; this.dragging = false; this.commitOp(); };
    this.onDbl = (e) => { if (!this.active || e.button !== 0) return; this.focusAt(); };
    el.addEventListener('dblclick', this.onDbl);
    el.addEventListener('pointerdown', this.onDown); el.addEventListener('pointermove', this.onMove); addEventListener('pointerup', this.onUp);
  }
  newModel(N = this.N) {
    if (this.world) for (const c of this.world.chunks.values()) this.drop(c);
    this.N = N; this.vs = VS;
    this.world = new VoxelWorld({ cyMin: 0, cyMax: Math.ceil(N / CS) - 1, below: 0, sideAir: true });
    for (let cz = 0; cz < Math.ceil(N / CS); cz++) for (let cy = 0; cy < Math.ceil(N / CS); cy++) for (let cx = 0; cx < Math.ceil(N / CS); cx++) { const c = this.world.ensure(cx, cy, cz); c.state = 2; }
    this.dirty = new Set();
    this.world.onDirty = (c) => this.dirty.add(c);
    this.undoS = []; this.redoS = []; this.sel = new Set(); if (this.selMesh) this.selMesh.count = 0;
  }
  drop(c) { for (const k of ['mesh', 'water']) if (c[k]) { this.group.remove(c[k]); c[k].geometry.dispose(); c[k] = null; } }
  remesh(c) {
    this.app.pool.syncPal();
    const P = this.world.padded(c, this._pad || (this._pad = new Uint16Array(PN3)));
    const r = meshChunk(P, this.app.pool.MAT, this.app.pool.RGB);
    this.drop(c);
    if (!r) return;
    const mk = (s, mat, o) => { const m = new THREE.Mesh(buildGeometry(s), mat); m.position.set(c.cx * CS * VS, c.cy * CS * VS, c.cz * CS * VS); m.scale.setScalar(VS); m.renderOrder = o; this.group.add(m); return m; };
    if (r.o) c.mesh = mk(r.o, this.matO, 0);
    if (r.t) c.water = mk(r.t, this.matT, 10);
  }
  inside(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < this.N && y < this.N && z < this.N; }
  // zápis se záznamem pro undo a se zrcadlením
  setV(x, y, z, v, mirror = true) {
    const pts = [[x, y, z]];
    if (mirror) {
      const N = this.N;
      for (let a = 0; a < 3; a++) if (this.mirror[a]) { const n = pts.length; for (let i = 0; i < n; i++) { const q = pts[i].slice(); q[a] = N - 1 - q[a]; pts.push(q); } }
    }
    for (const [X, Y, Z] of pts) {
      if (!this.inside(X, Y, Z)) continue;
      const old = this.world.get(X, Y, Z); if (old === v) continue;
      this.world.set(X, Y, Z, v);
      if (this.op) { const k = X + Y * 4096 + Z * 16777216; if (!this.op.has(k)) this.op.set(k, [old, v]); else this.op.get(k)[1] = v; }
    }
  }
  beginOp() { this.op = new Map(); }
  commitOp() {
    if (this.op && this.op.size) { this.undoS.push(this.op); if (this.undoS.length > 200) this.undoS.shift(); this.redoS = []; this.app.ui.editorInfo(); this.lastOpT = performance.now(); }
    this.op = null;
  }
  // pravé klepnutí: vedlejší akce nástroje (kreslit ↔ mazat, barvit → nabrat barvu, výplň → vymazat oblast, hůlka → odebrat z výběru, kvádr → zrušit)
  secondary(e) {
    const h = this.pickRay(); if (!h || h.floor) { if (this.tool === 'box') { this.boxA = null; this.boxPrev.visible = false; } return; }
    const T = this.tool;
    this.beginOp();
    if (T === 'draw' || T === 'erase') { this.setV(h.x, h.y, h.z, 0); sfx('ui.back', null, { vol: 0.2 }); }
    else if (T === 'paint' || T === 'pick') { this.color = h.v; this.app.ui.editorPalette(); }
    else if (T === 'fill') this.flood(h.x, h.y, h.z, (x, y, z) => this.setV(x, y, z, 0, false));
    else if (T === 'wand') { this.flood(h.x, h.y, h.z, (x, y, z) => this.sel.delete(x + y * 4096 + z * 16777216)); this.showSel(); }
    else if (T === 'box') { this.boxA = null; this.boxPrev.visible = false; }
    this.commitOp();
  }
  // dvojklik: druhé klepnutí se vrátí a kamera se zaměří na voxel pod kurzorem (do prázdna = výchozí pohled)
  focusAt() {
    if (['draw', 'erase', 'paint', 'fill'].includes(this.tool) && this.lastOpT && performance.now() - this.lastOpT < 600) this.undo(false);
    const h = this.pickRay();
    if (!h) { this.controls.reset(); return; }
    this.controls.focus(new THREE.Vector3((h.x + 0.5) * VS, (h.y + 0.5) * VS, (h.z + 0.5) * VS), Math.min(this.controls.dist, 1.5));
    sfx('ui.move', null, { vol: 0.3 });
  }
  undo(redo = false) {
    const op = (redo ? this.redoS : this.undoS).pop(); if (!op) return;
    for (const [k, [o, n]] of op) { const x = k % 4096, y = Math.floor(k / 4096) % 4096, z = Math.floor(k / 16777216); this.world.set(x, y, z, redo ? n : o); }
    (redo ? this.undoS : this.redoS).push(op);
    sfx('ui.back', null, { vol: 0.4 });
  }
  pickRay() {
    this.ray.setFromCamera(this.mouse, this.camera);
    const o = this.ray.ray.origin, d = this.ray.ray.direction;
    const h = raycast(this.world, o, d, 300, (v) => v !== 0);
    if (h && this.inside(h.x, h.y, h.z)) return h;
    // podlaha y = 0
    if (d.y < 0) {
      const t = -o.y / d.y, x = Math.floor((o.x + d.x * t) / VS), z = Math.floor((o.z + d.z * t) / VS);
      if (this.inside(x, 0, z)) return { x, y: -1, z, nx: 0, ny: 1, nz: 0, v: 0, floor: true };
    }
    return null;
  }
  apply(e, first) {
    const h = this.pickRay(); if (!h) return;
    const T = this.tool;
    const cellKey = `${h.x},${h.y},${h.z},${h.nx},${h.ny},${h.nz}`;
    if (!first && cellKey === this.lastCell) return;
    this.lastCell = cellKey;
    const ax = h.x + h.nx, ay = h.y + h.ny, az = h.z + h.nz;
    if (T === 'draw') { if (this.inside(ax, ay, az)) { this.setV(ax, ay, az, this.color); if (first) sfx('ui.move', null, { vol: 0.25 }); } }
    else if (T === 'erase') { if (!h.floor) this.setV(h.x, h.y, h.z, 0); }
    else if (T === 'paint') { if (!h.floor) this.setV(h.x, h.y, h.z, this.color); }
    else if (T === 'pick' && first) { if (!h.floor) { this.color = h.v; this.app.ui.editorPalette(); } }
    else if (T === 'fill' && first) { if (!h.floor) this.flood(h.x, h.y, h.z, (x, y, z) => this.setV(x, y, z, this.color, false)); }
    else if (T === 'wand' && first) {
      if (!e.shiftKey) this.sel.clear();
      if (!h.floor) this.flood(h.x, h.y, h.z, (x, y, z) => this.sel.add(x + y * 4096 + z * 16777216));
      this.showSel();
    } else if (T === 'box' && first) {
      const c = [ax, ay, az];
      if (!this.boxA) { this.boxA = c; }
      else {
        const [x0, y0, z0] = this.boxA; this.boxA = null; this.boxPrev.visible = false;
        for (let z = Math.min(z0, c[2]); z <= Math.max(z0, c[2]); z++) for (let y = Math.min(y0, c[1]); y <= Math.max(y0, c[1]); y++) for (let x = Math.min(x0, c[0]); x <= Math.max(x0, c[0]); x++) this.setV(x, y, z, e.altKey ? 0 : this.color);
        sfx('ui.select', null, { vol: 0.4 });
      }
    }
  }
  // 3D záplava přes sousedy stejné barvy (6-sousedství)
  flood(x, y, z, fn, limit = 300000) {
    const v = this.world.get(x, y, z); if (!v) return 0;
    const seen = new Set(), st = [[x, y, z]]; let n = 0;
    while (st.length && n < limit) {
      const [a, b, c] = st.pop(); const k = a + b * 4096 + c * 16777216;
      if (seen.has(k) || !this.inside(a, b, c) || this.world.get(a, b, c) !== v) continue;
      seen.add(k); fn(a, b, c); n++;
      st.push([a + 1, b, c], [a - 1, b, c], [a, b + 1, c], [a, b - 1, c], [a, b, c + 1], [a, b, c - 1]);
    }
    return n;
  }
  showSel() {
    const m = new THREE.Matrix4(); let i = 0;
    for (const k of this.sel) { if (i >= this.selMax) break; const x = k % 4096, y = Math.floor(k / 4096) % 4096, z = Math.floor(k / 16777216); m.makeTranslation((x + 0.5) * VS, (y + 0.5) * VS, (z + 0.5) * VS); this.selMesh.setMatrixAt(i++, m); }
    this.selMesh.count = i; this.selMesh.instanceMatrix.needsUpdate = true;
    this.app.ui.editorInfo();
  }
  // operace nad výběrem
  selApply(kind, arg) {
    if (!this.sel.size) { this.app.toast('Nejdřív vyber hůlkou (W) část modelu.'); return; }
    this.beginOp();
    const pts = [...this.sel].map((k) => [k % 4096, Math.floor(k / 4096) % 4096, Math.floor(k / 16777216)]);
    const vals = pts.map(([x, y, z]) => this.world.get(x, y, z));
    let cx = 0, cz = 0; for (const p of pts) { cx += p[0]; cz += p[2]; } cx = Math.round(cx / pts.length); cz = Math.round(cz / pts.length);
    let np = null;
    if (kind === 'delete') { for (const [x, y, z] of pts) this.setV(x, y, z, 0, false); this.sel.clear(); }
    else if (kind === 'paint') { for (const [x, y, z] of pts) this.setV(x, y, z, this.color, false); }
    else if (kind === 'move') np = pts.map(([x, y, z]) => [x + arg[0], y + arg[1], z + arg[2]]);
    else if (kind === 'copy') np = pts.map(([x, y, z]) => [x + arg[0], y + arg[1], z + arg[2]]);
    else if (kind === 'rot') np = pts.map(([x, y, z]) => [cx - (z - cz), y, cz + (x - cx)]);
    else if (kind === 'mirror') np = pts.map(([x, y, z]) => [2 * cx - x, y, z]);
    if (np) {
      if (kind !== 'copy') for (const [x, y, z] of pts) this.setV(x, y, z, 0, false);
      this.sel.clear();
      np.forEach(([x, y, z], i) => { if (this.inside(x, y, z)) { this.setV(x, y, z, vals[i], false); this.sel.add(x + y * 4096 + z * 16777216); } });
    }
    this.commitOp(); this.showSel();
  }
  generate(name, params, replace = false) {
    this.beginOp();
    if (replace) for (let z = 0; z < this.N; z++) for (let y = 0; y < this.N; y++) for (let x = 0; x < this.N; x++) if (this.world.get(x, y, z)) this.setV(x, y, z, 0, false);
    const c = this.N >> 1;
    const r = runGen(name, { ...params, _N: this.N }, (x, y, z, v, onlyAir) => { if (!this.inside(x, y, z)) return; if (onlyAir && this.world.get(x, y, z)) return; this.setV(x, y, z, v, false); }, c, 0, c, this.color);
    if (r && r.vs) { this.vs = r.vs; this.app.toast(`Voxel modelu: ${Math.round(r.vs * 100)} cm (strom se vejde do mřížky)`); }
    this.commitOp();
    sfx('ui.save', null, { vol: 0.5 });
  }
  clear() { this.beginOp(); for (let z = 0; z < this.N; z++) for (let y = 0; y < this.N; y++) for (let x = 0; x < this.N; x++) if (this.world.get(x, y, z)) this.setV(x, y, z, 0, false); this.commitOp(); }
  count() { let n = 0; for (const c of this.world.chunks.values()) if (c.data) for (let i = 0; i < c.data.length; i++) if (c.data[i]) n++; return n; }
  async saveToLib(name) {
    const m = modelFromWorld(this.world, this.N, this.N, this.N, name || this.name);
    if (!m) { this.app.toast('Model je prázdný.'); return null; }
    m.vs = this.vs || VS;
    if (this.libId) m.id = this.libId;
    const id = await libSave(m); this.libId = id; this.name = m.name;
    this.app.toast(`Uloženo do knihovny: ${m.name} (${m.count} voxelů)`); sfx('ui.save', null, {});
    return id;
  }
  loadModel(m) {
    this.newModel(Math.max(this.N, Math.ceil(Math.max(m.sx, m.sy, m.sz) / CS) * CS));
    const ox = (this.N - m.sx) >> 1, oz = (this.N - m.sz) >> 1;
    for (const [x, y, z, v] of modelVoxels(m, 0)) this.world.set(ox + x, y, oz + z, v);
    this.libId = m.id; this.name = m.name; this.vs = m.vs || 0.05;
    this.app.toast(`Načteno: ${m.name}`);
  }
  // --- smyčka ---
  activate(on) {
    this.active = on; this.controls.enabled = on;
  }
  update(dt) {
    // klávesové zkratky
    const ctrl = key('ControlLeft') || key('ControlRight') || key('MetaLeft');
    if (ctrl && hit('KeyZ')) this.undo(key('ShiftLeft') || key('ShiftRight'));
    else if (ctrl && hit('KeyY')) this.undo(true);
    else if (ctrl && hit('KeyD')) this.selApply('copy', [2, 0, 0]);
    else if (!ctrl) {
      const map = { eDraw: 'draw', eErase: 'erase', ePaint: 'paint', ePick: 'pick', eFill: 'fill', eWand: 'wand', eBox: 'box' };
      for (const k in map) if (actHit(k)) { this.tool = map[k]; this.boxA = null; this.app.ui.editorTools(); }
      if (hit('Delete') || hit('Backspace')) this.selApply('delete');
      if (this.sel.size) {
        const mv = { ArrowLeft: [-1, 0, 0], ArrowRight: [1, 0, 0], ArrowUp: [0, 0, -1], ArrowDown: [0, 0, 1], PageUp: [0, 1, 0], PageDown: [0, -1, 0] };
        if (key('ShiftLeft') || key('ShiftRight')) for (const k in mv) if (hit(k)) this.selApply('move', mv[k]);
        if (actHit('sRot')) this.selApply('rot');
        if (actHit('sMirror')) this.selApply('mirror');
        if (hit('Escape')) { this.sel.clear(); this.showSel(); }
      }
    }
    for (const c of this.dirty) this.remesh(c);
    if (this.dirty.size) this.app.ui.editorInfo();
    this.dirty.clear();
    if (actHit('cHome')) this.controls.reset();
    this.controls.update(dt, act, ctrl || (this.sel.size && (key('ShiftLeft') || key('ShiftRight'))) || this.app.ui.typing);
    // kurzor
    const h = this.active ? this.pickRay() : null;
    this.cur.visible = !!h;
    if (h) {
      const onFace = this.tool === 'draw' || this.tool === 'box';
      const x = onFace ? h.x + h.nx : h.x, y = onFace ? h.y + h.ny : h.y, z = onFace ? h.z + h.nz : h.z;
      this.cur.position.set((x + 0.5) * VS, (y + 0.5) * VS, (z + 0.5) * VS);
      this.cur.material.color.set(this.tool === 'erase' ? 0xff5050 : 0xffffff);
      if (this.boxA) {
        const [x0, y0, z0] = this.boxA; const a = [Math.min(x0, x), Math.min(y0, y), Math.min(z0, z)], b = [Math.max(x0, x) + 1, Math.max(y0, y) + 1, Math.max(z0, z) + 1];
        this.boxPrev.visible = true; this.boxPrev.scale.set((b[0] - a[0]) * VS, (b[1] - a[1]) * VS, (b[2] - a[2]) * VS);
        this.boxPrev.position.set((a[0] + b[0]) / 2 * VS, (a[1] + b[1]) / 2 * VS, (a[2] + b[2]) / 2 * VS);
      }
    }
    // pevné světlo Dílny
    SHARED.sunDir.value.set(0.45, 0.8, 0.35).normalize();
    SHARED.sunCol.value.setRGB(1.0, 0.97, 0.9); SHARED.skyCol.value.setRGB(0.62, 0.68, 0.78); SHARED.gndCol.value.setRGB(0.32, 0.3, 0.3);
    SHARED.fogNear.value = 1e4; SHARED.fogFar.value = 2e4; SHARED.under.value = 0;
    SHARED.time.value += dt;
  }
  resize(w, h) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  render(r) { r.render(this.scene, this.camera); }
}
