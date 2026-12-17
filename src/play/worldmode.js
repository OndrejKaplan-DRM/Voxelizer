import { act, actHit } from '../ui/keymap.js';
// Rozhraní „Svět“: procházení, stavění, kopání, výbuchy, razítko modelů z Dílny, den a noc, ukládání.
import * as THREE from 'three';
const _sq = new THREE.Quaternion(), _se = new THREE.Euler();
import { VS, CS, M_WATER, M_GLASS, M_LEAVES, M_EMIT, ckey, ckeyX, ckeyY, ckeyZ } from '../core/const.js';
import { hash3 } from '../core/noise.js';
const hash01 = (x, y, z) => hash3(x, y, z, 99);
import { LodWorld } from '../core/lodworld.js';
import { B, pal, hexOf, cssOf, N_BUILTIN, palCustomList, palRemap } from '../core/palette.js';
import { WORLDS, heightAt, genChunk, dryNear, soundEnv } from '../world/gen.js';
import { LodStreamer } from '../world/lodstream.js';
import { makeVoxMaterial, SHARED } from '../render/voxmat.js';
import { Sky } from '../render/sky.js';
import { Particles } from '../render/particles.js';
import { Post } from '../render/post.js';
import { Terrain } from '../render/terrain.js';
import { Game } from '../game/game.js';
import { FIRE } from '../game/firetex.js';
import { anyPanel } from '../ui/menu.js';
import { Smoke } from '../render/smoke.js';
import { Blasts } from './tnt.js';
import { Animals } from './animals.js';
import { Ecology } from '../game/ecology.js';
import { Nature } from '../audio/nature.js';
import { Tour } from './tour.js';
import { ChainGame } from '../game/chain.js';
import { HuntGame } from '../game/hunt.js';
import { Debris } from '../render/debris.js';
import { WIND } from '../render/smoke.js';
import { STRENGTH } from '../fx/blast.js';
import { Player } from './player.js';
import { Builder } from './build.js';
import { WaterFlow } from './water.js';
import { raycast, boxHits, solidAt } from './physics.js';
import { IN, key, hit } from '../ui/input.js';
import { sfx, ambience, setListener } from '../audio/audio.js';
import { LIB, modelVoxels, rotatedSize } from '../core/model.js';
import * as store from '../core/store.js';
import { rle, unrle } from '../core/store.js';
import { CS3 } from '../core/const.js';

const BLOCKS = ['trava', 'hlina', 'kamen', 'pisek', 'prkna', 'kmen', 'listi', 'cihla', 'sklo', 'voda', 'lampa', 'mramor', 'strecha', 'zlato', 'snih', 'led', 'lava', 'krystal', 'tmavykamen', 'bridlice', 'oblak', 'bila', 'cerna', 'jehlici', 'kvet_r', 'kvet_z'];
export const TOOLS = { tnt: { name: 'TNT (X střídá 50 / 400 / 3 200 kg)', icon: '🧨' }, bomb: { name: 'Malý výbuch (kouzlo)', icon: '💥' }, wand: { name: 'Hůlka světla', icon: '✨' } };
// nálože: zápalná šňůra (s) a poloměr kráteru (m) podle empirie povrchového výbuchu R ≈ 0,8·W^(1/3)
export const TNT = { 50: { fuse: 10, R: 2.9, max: 12, regen: 30, name: 'soudek' }, 400: { fuse: 20, R: 5.9, max: 4, regen: 90, name: 'bedna' }, 3200: { fuse: 40, R: 11.8, max: 2, regen: 240, name: 'paleta' } };
const KGS = [50, 400, 3200];

export class WorldMode {
  constructor(app, { type = 'krajina', seed = 1234, quality = null, mission = null } = {}) {
    if (app.ui && app.ui.death) app.ui.death(null);      // překryv „Zemřel jsi“ z minulého světa nesmí zůstat (hraní „jako mrtvý“)
    const Q = quality || { q: 1, minL: 2, range: 600, dof: false, lowFx: true };
    this.app = app; this.type = type; this.seed = seed;
    const W = WORLDS[type] || WORLDS.krajina;
    this.scene = new THREE.Scene();
    this.fxScene = new THREE.Scene();      // kouř, oheň, prstence: kreslí se po vodě (s efekty v ½ rozlišení)
    this.camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.03, Q.range * 1.3);
    this.lod = new LodWorld({ yMin: W.yMin, yMax: W.yMax, below: B.tmavykamen });
    this.build = new Builder(this); this.water = new WaterFlow(this);
    this.world = this.lod.L0;
    this.lod.gen = (L, cx, cy, cz) => genChunk(type, seed, L, cx, cy, cz, this.lod.opsFor({ L, cx, cy, cz }));
    this.matO = makeVoxMaterial(false); this.matT = makeVoxMaterial(true);
    this.sky = new Sky(this.scene);
    this.parts = new Particles(this.scene);
    this.smoke = new Smoke(this.fxScene); this.blasts = new Blasts(this);
    this.terrain = new Terrain(app.renderer);
    this.post = new Post(this.terrain, this.fxScene); this.post.enabled = !!Q.dof; this.post.lowFx = Q.lowFx !== false; this.post.shafts = Q.shafts || 0;
    this.post.sunDir = SHARED.sunDir.value; this.post.sunCol = SHARED.sunCol.value; this.focusI = 1 / 20;
    this.post.smokeN = () => this.smoke.n + this.rings.length + (this.fxCount ? this.fxCount() : 0);
    this.stream = new LodStreamer({ lod: this.lod, pool: app.pool, terrain: this.terrain, worldType: type, seed, q: Q.q, range: Q.range, minL: Q.minL });
    this.player = new Player(this.lod);
    this.tour = new Tour(this);
    this.nature = new Nature(); this.senv = { forest: 0, water: 0, flow: 0 }; this.senvT = 9;
    this.eco = new Ecology(seed, 100);     // ekosystém kraje 10 × 10 km: hustoty a složení zvířat kolem hráče
    this.animals = new Animals(this);
    this.debris = new Debris(this.scene, (x, z, y) => this.animals.groundAt(x, z, y));
    this.windA = hash01(seed, 3, 7) * Math.PI * 2; this.windS = 1 + hash01(seed, 5, 1) * 4;
    const [sx, sz] = dryNear(type, seed, W.spawn[0] + 0.3, W.spawn[1] + 0.3);
    this.player.p.set(sx, heightAt(type, seed, sx, sz) + 0.3, sz);
    this.block = 2 * this.blockUnit(); this.brush = Math.round(this.block * 0.8);   // hrana stavební kostky a poloměr štětce (voxely = cm)
    this.spawned = false;
    // zvýraznění cíle
    const hb = new THREE.BoxGeometry(VS * 1.004, VS * 1.004, VS * 1.004);
    this.hl = new THREE.LineSegments(new THREE.EdgesGeometry(hb), new THREE.LineBasicMaterial({ color: 0x101010, transparent: true, opacity: 0.55 }));
    this.hl.visible = false; this.scene.add(this.hl);
    this.ghost = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0x40c0ff }));
    this.ghost.visible = false; this.scene.add(this.ghost);
    this.rings = [];
    // hotbar: 9 slotů
    this.slots = [
      { k: 'tool', id: 'tnt', kg: 50 }, { k: 'block', v: B.trava }, { k: 'block', v: B.kamen }, { k: 'block', v: B.prkna }, { k: 'block', v: B.cihla },
      { k: 'block', v: B.sklo }, { k: 'block', v: B.lampa }, { k: 'block', v: B.voda }, { k: 'model', id: null },
    ];
    this.sel = 0; this.rot = 0; this.digT = 0; this.placeT = 0;
    // zásoba náloží: každý druh se sám doplňuje (po regen s jeden kus) do max; v inventáři jde doplnit hned
    this.stock = { 50: 12, 400: 4, 3200: 2 }; this.stockT = { 50: 0, 400: 0, 3200: 0 }; this.lastL = -9;
    this.shake = 0; this.saveT = 0; this.t = 0;
    this.lights = []; this.touched = new Set();
    setListener(() => ({ pos: this.camera.position, right: new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion) }));
    if (mission) {      // Ohnivá linie: bez načítání uloženého světa, hráč na startu mise
      const [x, z] = dryNear(type, seed, mission.cx + mission.spawn[0], mission.cz + mission.spawn[1]);
      this.player.p.set(x, heightAt(type, seed, x, z) + 0.3, z); this.player.yaw = Math.atan2(-(mission.ignite[0][0] - mission.spawn[0]), -(mission.ignite[0][1] - mission.spawn[1]));
      this.game = new Game(this, mission);
    } else this.load();
  }
  get id() { return `v4:${this.type}:${this.seed}`; }
  // předvolba kvality za běhu (detail, nejjemnější úroveň, dohled, rozmazání, kouř v ½ rozlišení)
  setQuality(E) {
    const s = this.stream; s.q = E.q; s.minL = E.minL; s.range = E.range; s.dirtySel = true;
    const u = this.blockUnit(); this.block = Math.max(u, Math.round(this.block / u) * u); this.brush = Math.max(u, this.brush);
    this.post.enabled = !!E.dof; this.post.lowFx = E.lowFx !== false; this.post.shafts = E.shafts || 0;
  }

  // --- úpravy světa ---
  edit(x, y, z, v) { const r = this.lod.region(x, y, z, x, y, z, () => v); for (const c of r.touched) this.touched.add(c); return r.n > 0; }
  // hromadná úprava kvádru ve voxelech L0 (viz LodWorld.region)
  region(x0, y0, z0, x1, y1, z1, fn) { const r = this.lod.region(x0, y0, z0, x1, y1, z1, fn); for (const c of r.touched) this.touched.add(c); return r.n; }
  // po dávce úprav: okamžitý přemesh dotčených chunků L0 (+ sousedů na hraně) a promítnutí do hrubších úrovní
  commit() {
    if (!this.touched.size) return;
    const set = new Set();
    for (const c of this.touched) { if (!c) continue; set.add(c); for (const [a, b, e] of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]) { const n = this.world.chunk(c.cx + a, c.cy + b, c.cz + e); if (n && n.state === 2 && this.stream.meshQ.has(n)) set.add(n); } }
    for (const c of set) if (this.stream.needed.has(c)) this.stream.remeshNow(c);
    this.touched.clear();
    this.lod.flush();
    this.dirtySave = true;
  }
  sphere(x, y, z, r, fn) { const R2 = r * r, ri = Math.ceil(r); for (let dz = -ri; dz <= ri; dz++) for (let dy = -ri; dy <= ri; dy++) for (let dx = -ri; dx <= ri; dx++) { const d = dx * dx + dy * dy + dz * dz; if (d <= R2) fn(x + dx, y + dy, z + dz, d / R2); } }
  target() {
    const dir = new THREE.Vector3(); this.camera.getWorldDirection(dir);
    return raycast(this.lod.ray, this.camera.position, dir, 6);
  }
  // výběr nástroje klávesou: první slot, který vyhovuje; jinak se nástroj vloží do aktuálního slotu
  pick(test, make) {
    const i = this.slots.findIndex(test);
    if (i >= 0) this.sel = i; else if (make) this.slots[this.sel] = make;
    this.app.ui.hotbar();
  }
  // TNT: první stisk vybere, další stisky střídají 50 / 400 / 3 200 kg
  pickTnt() {
    const i = this.slots.findIndex((s) => s.k === 'tool' && s.id === 'tnt');
    if (i >= 0 && this.sel === i) { const s = this.slots[i]; s.kg = s.kg === 50 ? 400 : s.kg === 400 ? 3200 : 50; }
    else if (i >= 0) this.sel = i;
    else this.slots[this.sel] = { k: 'tool', id: 'tnt', kg: 50 };
    const s = this.slots[this.sel]; this.app.toast(`TNT ${s.kg} kg · zápalná šňůra ${TNT[s.kg].fuse} s · pravým tlačítkem polož`);
    this.app.ui.hotbar();
  }
  // velikosti štětce a kostky: 1, 2, 3, 5, 8, 10, 15, 20, 30, 50 cm
  // stavební jednotka = nejjemnější kreslený voxel (T460 8 cm): menší kostka by se v hrubší úrovni ztratila (většina z 8)
  blockUnit() { return 1 << (this.stream ? this.stream.minL : 3); }
  sizeStep(d) {
    const u = this.blockUnit(), S = [1, 2, 3, 4, 6, 8].map((k) => k * u);
    let i = S.findIndex((q) => q >= this.block); if (i < 0) i = S.length - 1;
    i = Math.max(0, Math.min(S.length - 1, i + d)); this.block = S[i]; this.brush = Math.max(u, Math.round(S[i] * 0.8));
    this.app.toast(`Kostka ${this.block} cm · štětec ⌀ ${this.brush * 2} cm`);
  }
  slotItem() { return this.slots[this.sel]; }
  // hodnota vybrané položky o krok (d = +1 / −1): kostka a štětec, hmotnost TNT, natočení modelu
  itemStep(d) {
    const s = this.slots[this.sel]; if (!s) return;
    if (s.k === 'block') this.sizeStep(d);
    else if (s.k === 'tool' && s.id === 'tnt') { const i = Math.max(0, Math.min(2, KGS.indexOf(s.kg || 50) + d)); s.kg = KGS[i]; const T = TNT[s.kg]; this.app.toast(`TNT ${s.kg} kg (${T.name}) · šňůra ${T.fuse} s · zásoba ${this.stock[s.kg]}/${T.max}`); }
    else if (s.k === 'model') { this.rot = (this.rot + (d > 0 ? 1 : 3)) % 4; this.app.toast('Model otočen o ' + this.rot * 90 + '°'); }
    else if (s.k === 'tool' && s.id === 'wand') this.sizeStep(d);
    this.app.ui.hotbar();
  }
  // nálože: doplňování zásoby v čase
  tickStock(dt) {
    for (const kg of KGS) { if (this.stock[kg] >= TNT[kg].max) { this.stockT[kg] = 0; continue; } this.stockT[kg] += dt; if (this.stockT[kg] >= TNT[kg].regen) { this.stockT[kg] = 0; this.stock[kg]++; this.app.ui.hotbar(); } }
  }
  refill() { for (const kg of KGS) this.stock[kg] = TNT[kg].max; this.app.ui.hotbar(); }
  // kopání: koule o poloměru brush (cm = voxely L0); tmavý kámen u dna se nekope
  dig(h) {
    const v = h.v, r = this.brush, R2 = r * r, floorV = Math.ceil(0.5 / VS);
    const n = this.region(h.x - r, h.y - r, h.z - r, h.x + r, h.y + r, h.z + r, (x, y, z, w) => {
      if (!w) return; const dx = x - h.x, dy = y - h.y, dz = z - h.z; if (dx * dx + dy * dy + dz * dz > R2) return;
      if (w === B.tmavykamen && y < floorV) return; return 0;
    });
    this.commit();
    if (n) this.water.wakeBox(h.x - r, h.y - r, h.z - r, h.x + r, h.y + r, h.z + r);   // voda vedle vykopané díry do ní vteče
    if (!n) return;
    const c = (h.x + 0.5) * VS, cy = (h.y + 0.5) * VS, cz = (h.z + 0.5) * VS;
    this.parts.burst(c, cy, cz, 8 + Math.min(30, n >> 9), hexOf(v), 2.2, 0.6, Math.max(0.01, r * VS * 0.25));
    const m = pal.mat[v];
    sfx(m === M_GLASS ? 'glass.break' : (v === B.kmen || v === B.prkna) ? 'debris.wood' : m === M_LEAVES ? 'swipe' : 'debris.stone', { x: c, y: cy, z: cz }, { vol: 0.35 + Math.min(0.5, n / 60000) });
  }
  // stavění: kostka o hraně block (cm) zarovnaná na mřížku kostek
  // kam by šla kostka (náhled i stavba): „kostky cukru“ (build.js); voda zůstává po staru – vyplní jen prázdno v mřížce
  cubeAt(h, v) {
    const b = this.block, u = this.blockUnit();
    if (pal.mat[v] === M_WATER) { const x0 = Math.floor((h.x + h.nx) / b) * b, y0 = Math.floor((h.y + h.ny) / b) * b, z0 = Math.floor((h.z + h.nz) / b) * b; return { x0, y0, z0, b, mode: 'water', ok: true }; }
    const R = this.lod.ray, solid = (x, y, z) => { const w = R.get(x, y, z); return w > 0 && pal.mat[w] !== M_WATER; };
    const c = this.build.cubeAt(h, b, u, solid), p = this.player.p, hw = this.player.hw, { x0, y0, z0 } = c;
    const inPl = x0 * VS < p.x + hw && (x0 + b) * VS > p.x - hw && y0 * VS < p.y + this.player.h && (y0 + b) * VS > p.y && z0 * VS < p.z + hw && (z0 + b) * VS > p.z - hw;
    c.ok = !inPl && !this.build.overlaps(x0, y0, z0, b);
    return c;
  }
  place(h, v) {
    const c = this.cubeAt(h, v); if (!c.ok) return;
    const { x0, y0, z0, b } = c, water = c.mode === 'water';
    const n = this.region(x0, y0, z0, x0 + b - 1, y0 + b - 1, z0 + b - 1, water ? (x, y, z, w) => (!w || pal.mat[w] === M_WATER ? v : undefined) : () => v);
    this.commit();
    if (!water && n) this.build.add(x0, y0, z0, b, v);
    if (water && n) this.water.placed(x0, y0, z0, x0 + b - 1, y0 + b - 1, z0 + b - 1);   // položená voda teče
    if (n) sfx(water ? 'hit.water' : 'crate.hit', { x: x0 * VS, y: y0 * VS, z: z0 * VS }, { vol: 0.45, rate: 1.3 });
  }
  // výbuch: koule o poloměru r voxelů; okraj je roztřepený po 4cm blocích (hash buňky), úlomky z náhodného vzorku
  explode(x, y, z, r = 70) {
    const cols = [], R2 = r * r, floorV = Math.ceil(0.5 / VS), g = 4;
    this.region(x - r, y - r, z - r, x + r, y + r, z + r, (X, Y, Z, v) => {
      if (!v) return; const dx = X - x, dy = Y - y, dz = Z - z, d = (dx * dx + dy * dy + dz * dz) / R2; if (d > 1) return;
      if (d > 0.7 && hash01(Math.floor(X / g), Math.floor(Y / g), Math.floor(Z / g)) < 0.35) return;
      if (v === B.tmavykamen && Y < floorV) return;
      if (cols.length < 40 && hash01(Z, X, Y) < 0.00002) cols.push([X, Y, Z, hexOf(v)]);
      return 0;
    });
    this.commit();
    this.dirtySave = true;
    const c = new THREE.Vector3((x + 0.5) * VS, (y + 0.5) * VS, (z + 0.5) * VS);
    for (const [X, Y, Z, hx] of cols) this.parts.burst((X + 0.5) * VS, (Y + 0.5) * VS, (Z + 0.5) * VS, 2, hx, 9, 1.6, 0.1);
    for (let i = 0; i < 120; i++) this.parts.spawn(c.x, c.y, c.z, (Math.random() - 0.5) * 16, Math.random() * 9, (Math.random() - 0.5) * 16, 1, 0.55 + Math.random() * 0.3, 0.15, 0.35 + Math.random() * 0.4, 0.22, 0.05);
    for (let i = 0; i < 70; i++) { const g = 0.25 + Math.random() * 0.2; this.parts.spawn(c.x + (Math.random() - 0.5) * 2, c.y, c.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 3, 1.5 + Math.random() * 2.5, (Math.random() - 0.5) * 3, g, g, g, 2.5 + Math.random() * 2, 0.6, -0.04); }
    // rázová vlna
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.0, 48), new THREE.MeshBasicMaterial({ color: 0xfff0d0, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
    ring.position.copy(c); ring.rotation.x = -Math.PI / 2; ring.userData.t = 0; this.fxScene.add(ring); this.rings.push(ring);
    const flash = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0.9, depthWrite: false }));
    flash.position.copy(c); flash.userData.t = 0; flash.userData.flash = true; this.fxScene.add(flash); this.rings.push(flash);
    // hráč: odhození a otřes
    const dp = this.player.p.clone().add(new THREE.Vector3(0, 0.9, 0)).sub(c); const dist = dp.length();
    if (dist < r * VS * 5) { const k = 14 / (1 + dist * dist * 0.15); dp.normalize().multiplyScalar(k); this.player.v.add(dp); this.player.v.y += k * 0.3; }
    this.shake = Math.max(this.shake, 1.2 / (1 + dist * 0.15));
    sfx(dist > 40 ? 'explo.far' : 'explo.near', c, { vol: 1 });
    if (dist < 30) sfx('explo.debris', c, { vol: 0.7, delay: 0.25 });
  }
  // výbuch W kg TNT na zemi: tvarová operace pro všechny úrovně (kráter, výhoz, stromy, ohoření) + stavby v upravených chuncích
  addCrater(x, y, z, W, soil = 1) {
    const o = { t: 'crater', x: +x.toFixed(3), y: +y.toFixed(3), z: +z.toFixed(3), W, soil, seed: (Math.random() * 2 ** 31) >>> 0 };
    const bits = [], t0 = performance.now();
    const touched = this.lod.addOp(o, this.type, this.seed, (v) => this.strengthOf(v), bits);
    for (const c of touched) if (this.stream.needed.has(c)) this.stream.remeshNow(c);
    this.lod.flush();
    // úlomky staveb: kousky odletí od středu rychlostí podle přetlaku
    for (const [bx, by, bz, v, d] of bits) { const k = Math.min(40, 120 / (1 + d)), dx = (bx - x) / (d + 0.01), dy = (by - y) / (d + 0.01), dz = (bz - z) / (d + 0.01); this.debris.spawn(bx, by, bz, dx * k, dy * k + 3, dz * k, 0.04 + Math.random() * 0.1, hexOf(v), 700, 25); }
    this.stream.dirtySel = true; this.dirtySave = true;
    this.lastCraterMs = performance.now() - t0;
    return o;
  }
  // pevnost materiálu proti přetlaku (kPa)
  strengthOf(v) {
    const T = this._str || (this._str = new Float32Array(65536).fill(STRENGTH.default));
    if (!this._strInit) {
      this._strInit = true;
      const set = (names, val) => { for (const n of names) if (B[n] != null) T[B[n]] = val; };
      set(['listi', 'listi_p', 'listi_s', 'jehlici', 'kvet_r', 'kvet_z', 'trava2'], STRENGTH.listi); set(['sklo', 'led'], STRENGTH.sklo);
      set(['prkna', 'strecha'], STRENGTH.prkna); set(['kmen'], STRENGTH.kmen); set(['cihla'], STRENGTH.cihla);
      set(['kamen', 'mramor', 'bridlice', 'tmavykamen'], STRENGTH.kamen); set(['zlato'], STRENGTH.zlato);
      set(['hlina', 'pisek', 'snih', 'trava'], 90); set(['voda', 'lava'], 1e9); set(['lampa', 'krystal', 'oblak', 'bila', 'cerna'], 150);
    }
    return T[v];
  }
  // povrch pod náloží: skála kráter zmenší, písek zvětší
  soilAt(x, y, z) {
    const v = this.lod.sample(Math.floor(x / VS), Math.floor((y - 0.05) / VS), Math.floor(z / VS));
    return v === B.kamen || v === B.tmavykamen || v === B.bridlice || v === B.mramor ? 0.55 : v === B.pisek ? 1.15 : 1;
  }
  // zdraví: zranění, smrt, návrat
  hurt(dmg, cause) {
    const pl = this.player; if (pl.dead || dmg <= 0) return;
    pl.hp -= dmg; this.hurtT = this.t; this.app.ui.hp && this.app.ui.hp(pl.hp);
    sfx(dmg > 40 ? 'player.hurt.big' : 'player.hurt', null, { vol: 0.7 });
    if (pl.hp <= 0) { pl.hp = 0; pl.dead = true; this.deathCause = cause; this.deadT = this.t; this.app.ui.death && this.app.ui.death(cause, this.game ? 'Klikni (nebo klepni) pro návrat na stanoviště · −300 bodů' : null); sfx('player.death', null, { vol: 0.8 }); }
  }
  respawn() { const W = WORLDS[this.type] || WORLDS.krajina; const [x, z] = dryNear(this.type, this.seed, W.spawn[0] + 0.3, W.spawn[1] + 0.3); this.respawnAt(x, z); }
  // oživení na místě (x, z): plné zdraví, žádné odhození, kamera zpět z polohy „ležím na zemi“, bez překryvu smrti
  respawnAt(x, z) {
    const pl = this.player;
    pl.dead = false; pl.hp = 100; pl.stun = 0; pl.roll = 0; pl.eyeDrop = 0; pl.v.set(0, 0, 0); pl.fly = false;
    pl.p.set(x, heightAt(this.type, this.seed, x, z) + 0.3, z); pl.spawnAt(x, z);
    this.hurtT = -9; this.app.ui.death && this.app.ui.death(null); this.app.ui.hp && this.app.ui.hp(100);
  }
  // úder do zvířete před kurzorem (má přednost před kopáním)
  hitAnimal() {
    const d = new THREE.Vector3(); this.camera.getWorldDirection(d);
    const a = this.animals.pick(this.camera.position, d, 4.5); if (!a) return false;
    const h = this.target(); if (h && h.dist != null && h.dist < Math.hypot(a.x - this.camera.position.x, a.z - this.camera.position.z) - 0.5) return false;
    this.animals.hit(a); return true;
  }
  // barvy úlomků: vzorek povrchu v okolí středu (před výbuchem)
  // barvy vyvrženého materiálu: sloupce kráteru od povrchu do hloubky D po 8 cm, bez trávy, květin a listí
  // (prach a hroudy jsou hlavně podloží, ne zelený povrch)
  craterColors(x, y, z, R, D = R * 0.55) {
    const out = [], skip = new Set([B.trava2, B.kvet_r, B.kvet_z]);
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * R * 0.8;
      const X = Math.floor((x + Math.cos(a) * r) / VS), Z = Math.floor((z + Math.sin(a) * r) / VS);
      for (let Y = Math.floor((y + 0.5) / VS); Y > Math.floor((y - D) / VS); Y -= 8) {
        const v = this.lod.sample(X, Y, Z);
        if (v > 0 && !skip.has(v) && pal.mat[v] !== M_LEAVES && pal.mat[v] !== M_WATER) out.push(hexOf(v === B.trava ? B.hlina : v));
      }
    }
    return out.length ? out : [0x6b5a44, 0x7a7a72];
  }
  stamp(h, m) {
    const k = Math.max(1, Math.round((m.vs || VS) / VS));
    const [rx, ry, rz] = rotatedSize(m, this.rot), sx = rx * k, sy = ry * k, sz = rz * k;
    const ox = h.x + h.nx - Math.floor(sx / 2), oy = h.y + (h.ny > 0 ? 1 : h.ny < 0 ? -sy : 0), oz = h.z + h.nz - Math.floor(sz / 2);
    const grid = new Uint16Array(rx * ry * rz);
    for (const [x, y, z, v] of modelVoxels(m, this.rot)) grid[x + y * rx + z * rx * ry] = v;
    const n = this.region(ox, oy, oz, ox + sx - 1, oy + sy - 1, oz + sz - 1, (x, y, z) => { const v = grid[Math.floor((x - ox) / k) + Math.floor((y - oy) / k) * rx + Math.floor((z - oz) / k) * rx * ry]; return v || undefined; });
    this.commit();
    sfx('ui.save', null, { vol: 0.6 });
    this.parts.burst((ox + sx / 2) * VS, (oy + sy / 2) * VS, (oz + sz / 2) * VS, 40, 0x9fe8ff, 4, 1.2, 0.06, 0.2);
    this.app.toast(`Postaveno: ${m.name} (${n} voxelů po ${Math.round(k * VS * 100)} cm³)`);
  }
  ghostBox(h, m) {
    const k = Math.max(1, Math.round((m.vs || VS) / VS));
    const [sx, sy, sz] = rotatedSize(m, this.rot).map((q) => q * k);
    return [h.x + h.nx - Math.floor(sx / 2), h.y + (h.ny > 0 ? 1 : h.ny < 0 ? -sy : 0), h.z + h.nz - Math.floor(sz / 2), sx, sy, sz];
  }

  // --- smyčka ---
  update(dt) {
    this.t += dt;
    const pl = this.player, ui = this.app.ui;
    if (!this.compiled && (!this.game || this.game.gfx) && !this.app.noPrecompile) this.precompile(this.app.renderer);
    // spawn až po načtení okolí
    if (!this.spawned) {
      pl.applyCamera(this.camera, dt);
      this.stream.loading = true; this.stream.update(this.camera, 12);
      if (this.stream.readyNear()) {
        this.stream.loading = false;
        if (!this.loadedPlayer) pl.spawnAt(pl.p.x, pl.p.z);
        this.spawned = true; if (!this.game) this.app.toast(document.body.dataset.touch === '1' ? 'Vítej ve světě. Joystick = chůze, tažení = rozhlížení, klepnutí = stavět, podržení = kopat.' : 'Vítej ve světě. Klikni do obrazu a hraj (H = nápověda).');
      }
      this.sky.update(dt, this.camera);
      SHARED.time.value = this.t;
      if (this.game) this.game.update(dt, true);
      return;
    }
    if (this.app.wantTour && !this.game) { this.app.wantTour = false; this.tour.enter(); }
    if (this.app.wantChain && !this.game) { this.app.wantChain = false; this.startChain(); }
    if (this.app.wantHunt && !this.game) { this.app.wantHunt = false; this.startHunt(this.app.wantHuntLevel || 1); }
    if (this.chain) { this.chain.update(dt); if (!this.tour.on && !document.querySelector('.panel.show')) { if (actHit('detonate')) this.chain.start(); if (actHit('chainNext') && this.chain.st === 'end') this.chain.next(1); if (actHit('chainRetry')) this.chain.next(0); } }
    if (actHit('tour') && !this.game && !document.querySelector('.panel.show')) this.tour.toggle();
    const touring = this.tour.on, locked = IN.locked && !touring, hunting = !!this.hunt && !touring;
    // pohled myší
    if (locked) {
      const sens = 0.0022 * (this.app.settings.sens || 1);
      pl.yaw -= IN.dx * sens; pl.pitch -= IN.dy * sens;
      pl.pitch = Math.max(-1.55, Math.min(1.55, pl.pitch));
    }
    // klávesy
    const inp = {
      keys: locked && !pl.dead ? {
        fwd: act('fwd'), back: act('back'), left: act('left'), right: act('right'),
        run: act('run'), crouch: act('crouch'), jump: act('jump'), jumpPressed: actHit('jump'), down: act('down') && pl.fly,
      } : {},
    };
    if (hunting && inp.keys.fwd !== undefined) this.hunt.keys(inp.keys);   // Hon: bez skoku, sprint 0,6×, prokletí
    if (locked && this.game) {
      if (actHit('fly') && this.app.settings.dev) { pl.fly = !pl.fly; pl.v.y = 0; }
    } else if (locked && !hunting) this.sandboxKeys(pl);
    if (touring) this.tour.update(dt);   // prohlídka: hráč stojí, kameru vede mapa
    else {
      pl.update(Math.min(dt, 0.05), inp);
      for (const [e, x] of pl.events) this.onPlayerEvent(e, x);
      pl.events.length = 0;
      if (hunting) this.hunt.applyCamera(dt);   // Hon: taktická kamera ze 3. osoby
      else { pl.applyCamera(this.camera, dt); this.guardCamera(dt); }
    }
    // otřes: obzor se kymácí (natočení kamery, plynulé součty sinů), k tomu drobné chvění polohy a smyknutí ve směru vlny
    if (this.shake > 0.001) {
      const s = this.shake, t = this.t, q = this.camera.quaternion;
      const rx = (Math.sin(t * 23.1) * 0.6 + Math.sin(t * 41.7 + 1.3) * 0.4) * s * 0.035, rz = (Math.sin(t * 19.3 + 2.1) * 0.6 + Math.sin(t * 37.9) * 0.4) * s * 0.045, ry = Math.sin(t * 29.7 + 0.7) * s * 0.02;
      _sq.setFromEuler(_se.set(rx, ry, rz, 'YXZ')); q.multiply(_sq);
      this.camera.position.x += (Math.random() - 0.5) * s * 0.08; this.camera.position.y += (Math.random() - 0.5) * s * 0.08;
      this.shake *= Math.pow(0.12, dt);
    }
    if (this.kick && this.kick.lengthSq() > 1e-6) { this.camera.position.add(this.kick); this.kick.multiplyScalar(Math.pow(0.004, dt)); }
    // cíl a akce
    const h = touring || hunting ? null : this.target();
    const it = this.slotItem();
    this.hl.visible = !!h && it.k !== 'model';
    this.ghost.visible = false;
    if (h) {
      if (it.k === 'block') {
        const c = this.cubeAt(h, it.v), b = c.b; this.hl.scale.setScalar(b); this.hl.position.set((c.x0 + b / 2) * VS, (c.y0 + b / 2) * VS, (c.z0 + b / 2) * VS);
        this.hl.material.color.setHex(!c.ok ? 0xff4a3a : c.mode === 'stack' ? 0xffffff : c.mode === 'row' ? 0xffe27a : 0x9dff8a); this.hl.material.opacity = 0.9;
      } else { this.hl.scale.setScalar(this.brush * 2 + 1); this.hl.position.set((h.x + 0.5) * VS, (h.y + 0.5) * VS, (h.z + 0.5) * VS); this.hl.material.color.setHex(0x101010); this.hl.material.opacity = 0.55; }
    }
    if (h && it.k === 'model') {
      const m = LIB.list.find((q) => q.id === it.id);
      if (m) {
        const [ox, oy, oz, sx, sy, sz] = this.ghostBox(h, m);
        this.ghost.visible = true; this.ghost.scale.set(sx * VS, sy * VS, sz * VS);
        this.ghost.position.set((ox + sx / 2) * VS, (oy + sy / 2) * VS, (oz + sz / 2) * VS);
      }
    }
    if (pl.dead && this.t - this.deadT > 2 && (IN.clicked[0] || IN.clicked[2] || actHit('jump'))) { if (this.game) this.game.respawn(); else if (this.hunt) this.hunt.respawn(); else this.respawn(); }
    if (hunting && locked && !pl.dead) this.hunt.input();
    if (this.game) { this.hl.visible = false; if (locked && !pl.dead) this.game.input(h, dt); else this.game.ringA.visible = this.game.ringB.visible = false; }
    else if (locked && h && !pl.dead) this.sandboxActions(h, it, ui, dt);
    this.environment(dt, pl);
    if (this.hunt) { this.hunt.update(dt); if (this.hunt.st !== 'run' && !document.querySelector('.panel.show')) { if (actHit('chainNext')) this.startHunt(this.hunt.level + 1, true); else if (actHit('chainRetry')) this.startHunt(this.hunt.level, true); } }
    this.stream.update(this.camera, this.tour.on ? 7 : 4);   // prohlídka: kamera letí rychle, víc nahrávání za snímek
    this.parts.update(dt); this.debris.update(dt);
    // vítr: směr a síla podle semínka, pomalé kolísání a nárazy (ve hře ho řídí mise)
    if (this.game) this.game.update(dt, anyPanel() && !this.app.benchOn);
    else { const a = this.windA + Math.sin(this.t * 0.013) * 0.5, sp = this.windS * (0.75 + 0.25 * Math.sin(this.t * 0.07) + 0.15 * Math.sin(this.t * 0.31)); WIND.x = Math.cos(a) * sp; WIND.z = Math.sin(a) * sp; }
    // zdraví se pomalu vrací
    if (!pl.dead && pl.hp < 100 && this.t - (this.hurtT || -99) > 6) { pl.hp = Math.min(100, pl.hp + dt * 2); this.app.ui.hp && this.app.ui.hp(pl.hp); }
    this.blasts.update(dt); this.smoke.update(dt, this.camera);
    this.animals.update(dt); this.tickStock(dt);
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]; r.userData.t += dt; const t = r.userData.t;
      if (r.userData.flash) { r.scale.setScalar(1 + t * 14); r.material.opacity = Math.max(0, 0.9 - t * 4); }
      else { r.scale.setScalar(1 + t * 30); r.material.opacity = Math.max(0, 0.7 - t * 1.4); }
      if (t > 0.6) { this.fxScene.remove(r); r.geometry.dispose(); r.material.dispose(); this.rings.splice(i, 1); }
    }
    // ukládání
    this.saveT += dt;
    if (this.dirtySave && this.saveT > 20) this.save();
  }
  // shadery Three.js (obloha, voda, kouř, plameny, chaty, zvířata, kompozice) přeložit předem a bez blokování
  // (KHR_parallel_shader_compile), ne až v prvním snímku mise; na Windows (ANGLE → D3D11) je překlad pomalý.
  // Výstup je lineární a bez tónování → programy pro plátno i pro cíl kreslení jsou tytéž.
  // Bez rozšíření (swiftshader, starší prohlížeče) synchronně – zastavení přijde v menu, ne v prvním snímku mise.
  precompile(r) {
    this.compiled = true;
    const P = this.post, cam = this.camera, S = [[this.scene, cam], [this.fxScene, cam], [P.scene, P.cam], [P.sceneD, P.cam]];
    try {
      if (r.compileAsync && r.extensions.has('KHR_parallel_shader_compile')) Promise.all(S.map(([s, c]) => r.compileAsync(s, c))).catch(() => {});
      else for (const [s, c] of S) r.compile(s, c);
    } catch (e) { /* překlad se pak stane při prvním kreslení */ }
  }
  // klávesy sandboxu (ve hře je obsluhuje Game.input)
  sandboxKeys(pl) {
    if (actHit('fly')) { pl.fly = !pl.fly; pl.v.y = 0; this.app.toast(pl.fly ? 'Létání zapnuto (Mezerník nahoru, C dolů)' : 'Létání vypnuto'); }
    if (actHit('jump') && this.lastSpace && this.t - this.lastSpace < 0.3 && !pl.inWater) { pl.fly = !pl.fly; pl.v.y = 0; }
    if (actHit('jump')) this.lastSpace = this.t;
    // číslo vybere slot; znovu stejné číslo = hodnota položky + (větší kostka, těžší TNT, otočení modelu)
    for (let i = 0; i < 9; i++) if (actHit('slot' + (i + 1))) { if (this.sel === i) this.itemStep(1); else this.sel = i; }
    if (actHit('tBlock')) this.pick((s) => s.k === 'block');
    if (actHit('tWand')) this.pick((s) => s.k === 'tool' && s.id === 'wand', { k: 'tool', id: 'wand' });
    if (actHit('tModel')) this.pick((s) => s.k === 'model', { k: 'model', id: null });
    if (actHit('tTnt')) this.pickTnt();
    // kolečko = slot; se Shiftem nebo Ctrl = hodnota položky (nahoru +, dolů −)
    if (IN.wheel) { if (IN.wheelMod) this.itemStep(-Math.sign(IN.wheel)); else this.sel = (this.sel + IN.wheel + 9) % 9; }
    if (actHit('rot')) { this.rot = (this.rot + 1) % 4; this.app.toast('Model otočen o ' + this.rot * 90 + '°'); }
    if (actHit('bigger')) this.itemStep(1);
    if (actHit('smaller')) this.itemStep(-1);
    if (actHit('time')) { this.sky.speed = this.sky.speed === 1 ? 60 : 1; this.app.toast(this.sky.speed > 1 ? 'Čas zrychlen 60×' : 'Čas normálně'); }
    if (actHit('noclip')) { pl.noclip = !pl.noclip; this.app.toast(pl.noclip ? 'Průchod zdmi zapnut' : 'Průchod zdmi vypnut'); }
  }
  // kopání, stavění, nálože a razítka modelů v sandboxu (h = cíl paprsku, it = položka ve slotu, dt = krok)
  sandboxActions(h, it, ui, dt) {
    this.digT -= dt; this.placeT -= dt;
    if (IN.clicked[0] && this.hitAnimal()) this.digT = 0.35;
    // dvojklik levým = vzít materiál, na který míříš, do vybraného slotu (touchpad nemá prostřední tlačítko)
    if (IN.clicked[0]) {
      if (this.t - this.lastL < 0.32 && this.lastLV > 0) { this.slots[this.sel] = { k: 'block', v: this.lastLV }; ui.hotbar(); this.app.toast('Materiál do slotu ' + (this.sel + 1) + ': ' + (pal.name[this.lastLV] || 'barva')); this.lastL = -9; this.digT = 0.3; }
      else { this.lastL = this.t; this.lastLV = h.v; }
    }
    if (IN.mouse[0] && this.digT <= 0) { this.dig(h); this.digT = IN.clicked[0] ? 0.25 : 0.2; }
    if (IN.mouse[2] && this.placeT <= 0) {
      this.placeT = IN.clicked[2] ? 0.25 : 0.2;
      if (it.k === 'block') this.place(h, it.v);
      else if (it.k === 'tool' && it.id === 'tnt' && IN.clicked[2]) {
        const kg = it.kg || 50, live = this.blasts.charges.filter((q) => q.st === 'fuse' || q.st === 'burn').length;
        if (this.chain && this.chain.placed((h.x + 0.5) * VS, (h.y + 1) * VS, (h.z + 0.5) * VS, kg)) { /* hlavolam: relé */ }
        else if (this.blasts.relight((h.x + 0.5) * VS, (h.y + 1) * VS, (h.z + 0.5) * VS)) this.app.toast('Nálož znovu zapálena.');
        else if (live >= 6) this.app.toast('Najednou můžou hořet nejvýš 6 náloží (zhaslé se nepočítají).');
        else if (this.stock[kg] <= 0) this.app.toast(`Došly nálože ${kg} kg. Další za ${Math.ceil(TNT[kg].regen - this.stockT[kg])} s, nebo je doplň v inventáři (Tab).`);
        else { this.stock[kg]--; this.app.ui.hotbar(); this.blasts.place((h.x + 0.5) * VS, (h.y + 1) * VS, (h.z + 0.5) * VS, kg, TNT[kg].fuse, this.player.yaw); this.app.toast(`TNT ${kg} kg položeno, šňůra hoří ${TNT[kg].fuse} s. Uteč!`); }
      }
      else if (it.k === 'tool' && it.id === 'bomb' && IN.clicked[2]) this.explode(h.x + h.nx, h.y + h.ny, h.z + h.nz, 70);
      else if (it.k === 'tool' && it.id === 'wand' && IN.clicked[2]) { const ob = this.block; this.block = this.blockUnit(); this.place(h, B.lampa); this.block = ob; this.parts.burst((h.x + h.nx + 0.5) * VS, (h.y + h.ny + 0.5) * VS, (h.z + h.nz + 0.5) * VS, 30, 0xffe39a, 2, 1, 0.08, -0.1); sfx('pickup.armor', null, { vol: 0.5 }); }
      else if (it.k === 'model' && IN.clicked[2]) {
        const m = LIB.list.find((q) => q.id === it.id);
        if (m) this.stamp(h, m); else this.app.toast('Ve slotu není model. Otevři inventář (E) a vyber model z Dílny.');
      }
    }
    if (IN.clicked[1]) { this.slots[this.sel] = { k: 'block', v: h.v }; ui.hotbar(); }
  }
  // kamera nesmí skončit ve zdi: bez průchodu zdmi se hráč vyprostí a oko se stáhne k tělu; s průchodem (N) obraz ztmavne a rozmaže
  guardCamera(dt) {
    const pl = this.player, cam = this.camera.position;
    let inside = solidAt(this.lod, cam.x, cam.y, cam.z);
    if (inside && !pl.noclip) {
      if (pl.unstick()) { pl.applyCamera(this.camera, 0); inside = solidAt(this.lod, cam.x, cam.y, cam.z); }
      if (inside) {   // oko ve hmotě, tělo volné (schod, krčení): posunout oko po svislici k bezpečí
        const base = pl.p.y + 0.15;
        for (let y = cam.y; y >= base; y -= 0.02) if (!solidAt(this.lod, cam.x, y, cam.z)) { cam.y = y - 0.03; inside = false; break; }
      }
    }
    this.inside = Math.max(0, Math.min(1, (this.inside || 0) + (inside ? dt * 6 : -dt * 4)));
    this.post.inside = this.inside;
  }
  onPlayerEvent(e, x) {
    const p = this.player.p;
    const under = Math.max(0, this.lod.sample(Math.floor(p.x / VS), Math.floor((p.y - 0.03) / VS), Math.floor(p.z / VS)));
    const m = under ? pal.mat[under] : 0;
    const stepName = this.player.inWater ? 'step.wet' : (under === B.prkna || under === B.kmen) ? 'step.wood' : (under === B.zlato) ? 'step.metal' : (under === B.cihla || under === B.mramor) ? 'step.tile' : 'step.stone';
    const pos = { x: p.x, y: p.y, z: p.z };
    if (e === 'step') sfx(stepName, pos, { vol: under === B.trava || under === B.trava2 || under === B.pisek || under === B.snih ? 0.35 : 0.55, rate: this.player.crouch ? 0.9 : 1 });
    else if (e === 'jump') sfx('jump', pos, { vol: 0.5 });
    else if (e === 'land') { sfx('land', pos, { vol: Math.min(1, x / 14) }); if (x > 15.5 && !this.player.inWater) this.hurt((x - 15.5) * 7, 'pád'); if (x > 9) this.parts.burst(p.x, p.y + 0.05, p.z, 10, under ? hexOf(under) : 0x888888, 2, 0.6, 0.08); }
    else if (e === 'splash') { sfx('hit.water', pos, { vol: 0.9 }); this.parts.burst(p.x, p.y + 0.5, p.z, 30, 0xbfe4ff, 4, 0.9, 0.08); }
    else if (e === 'swim') sfx('step.wet', pos, { vol: 0.35, rate: 0.7 });
    void m;
  }
  // --- ukládání změn (jen upravené chunky) ---
  async save() {
    if (this.game) return;
    this.saveT = 0; this.dirtySave = false;
    const edits = [];
    for (const [k, c] of this.world.edits) if (c.data) edits.push([k, rle(c.data)]);
    const p = this.player;
    await store.put('worlds', this.id, { v: 4, patch: this.lod.patchList(), pal: palCustomList(), type: this.type, seed: this.seed, edits, ops: this.lod.ops, t: this.sky.t, player: [p.p.x, p.p.y, p.p.z, p.yaw, p.pitch, p.fly ? 1 : 0], stock: this.stock, slots: this.slots, cubes: this.build.save(), eco: this.eco.save(), day: this.sky.day, at: Date.now() });
  }
  async load() {
    const s = await store.get('worlds', this.id);
    if (!s) return;
    const remap = s.v >= 2 ? palRemap(s.pal) : null;
    for (const [k, r] of s.edits || []) {
      const cx = ckeyX(k), cy = ckeyY(k), cz = ckeyZ(k);
      const c = this.world.ensure(cx, cy, cz); c.data = unrle(r, CS3);
      if (remap) for (let i = 0; i < c.data.length; i++) { const v = c.data[i]; if (v && v < remap.length) c.data[i] = remap[v]; }
      c.state = 2; c.edited = true; c.ver++;
      this.world.edits.set(c.key, c); this.world.chunks.delete(c.key);   // vrátí se při streamování
    }
    this.lod.patchLoad(s.patch, remap);
    this.build.load(s.cubes, remap);
    if (s.eco) this.eco.load(s.eco); if (s.day != null) this.sky.day = s.day;
    if (s.ops) { this.lod.ops = s.ops; for (const o of s.ops) this.lod.markRegen(o); this.stream.dirtySel = true; }
    if (s.player) { const [x, y, z, yaw, pitch, fly] = s.player; this.player.p.set(x, y, z); this.player.yaw = yaw; this.player.pitch = pitch; this.player.fly = !!fly; this.loadedPlayer = true; }
    if (s.t != null) this.sky.t = s.t;
    if (s.slots) {
      this.slots = s.slots;
      // od 0.9.0 jsou nálože na „1“: starý uložený svět je tam přesune (ostatní sloty o jeden doprava)
      const i = this.slots.findIndex((q) => q && q.k === 'tool' && q.id === 'tnt');
      if (i !== 0) { const t = i > 0 ? this.slots.splice(i, 1)[0] : { k: 'tool', id: 'tnt', kg: 50 }; this.slots.unshift(t); this.slots.length = 9; }
    }
    if (s.stock) Object.assign(this.stock, s.stock);
    this.app.ui && this.app.ui.hotbar();
  }
  resize(w, h) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  render(r) { this.post.render(r, this.scene, this.camera, this.stream.drawList); }
  // automatické ostření: paprsek ze středu obrazu po krocích rostoucích se vzdáleností (první pevný voxel nebo voda),
  // vyhlazené v dioptriích (jako objektiv: blízko rychle, do dálky klidně); nic = 600 m
  autofocus(dt) {
    if (!this.post.enabled || this.tour.on || this.hunt) return;   // v prohlídce ostří Tour na bod pod kamerou
    const c = this.camera, d = this._fd || (this._fd = new THREE.Vector3()); c.getWorldDirection(d);
    const o = c.position, L = this.lod; let dist = 600;
    for (let s = 0.35; s < 600; s += Math.max(0.12, s * 0.035)) {
      const v = L.sample(Math.floor((o.x + d.x * s) / VS), Math.floor((o.y + d.y * s) / VS), Math.floor((o.z + d.z * s) / VS));
      if (v > 0) { dist = s; break; }
    }
    const a = this.animals.pick ? this.animals.pick(o, d, Math.min(dist, 60)) : null;
    if (a) dist = Math.min(dist, Math.hypot(a.x - o.x, a.z - o.z));
    this.focusI += (1 / dist - this.focusI) * (1 - Math.exp(-dt * 4));
    this.post.focus = 1 / Math.max(1e-3, this.focusI);
  }
  // po obnovení kontextu WebGL: nový terénní renderer, chunky znovu do mega-bufferu, textury požáru se vytvoří samy
  restoreGL() {
    this.terrain = new Terrain(this.app.renderer); this.post.terrain = this.terrain; this.stream.terrain = this.terrain;
    for (const W of this.lod.levels) for (const c of W.chunks.values()) c.gpu = null;   // místa ve starém bufferu neplatí
    this.stream.remeshAll(); this.stream.dirtyVis = true;
    FIRE.tex = null; FIRE.ftex = null;    // FireGfx.upload je vytvoří znovu z aktuálního stavu požáru
  }
  // prostředí: obloha a mraky, ostrost, ekosystém, voda, mlha, vítr a zvuky přírody
  environment(dt, pl) {
    this.sky.update(dt, this.camera);
    { const cu = this.sky.u.cloudy, want = this.game && this.game.rainT >= 0 ? 0.9 : 0.3; cu.value += (want - cu.value) * Math.min(1, dt * 0.2); }   // déšť v misi: zatažená obloha (mraky i paprsky)
    this.autofocus(dt);
    if (this.sky.day !== this.ecoDay) { if (this.ecoDay != null) this.eco.step(); this.ecoDay = this.sky.day; }
    if (!this.game) this.water.update(dt);
    SHARED.time.value = this.t;
    SHARED.under.value = pl.headWater ? 1 : 0;
    const far = this.stream.range;
    SHARED.fogFar.value = far * 1.05; SHARED.fogNear.value = Math.min(90, far * 0.25);
    if (this.camera.far !== far * 1.3) { this.camera.far = far * 1.3; this.camera.updateProjectionMatrix(); }
    const sky = solidAt(this.lod, pl.p.x, pl.p.y + 4, pl.p.z) ? 1 : 0;
    ambience({ wind: Math.max(0, (pl.p.y - 22) / 60) * 0.12 + 0.015 + (pl.fly ? 0.03 : 0), under: pl.headWater, cave: sky });
    this.animals.season = Math.floor((this.eco.day % 24) / 6);
    if ((this.senvT += dt) > 1) { this.senvT = 0; this.senv = soundEnv(this.type, this.seed, pl.p.x, pl.p.z); }
    const G = this.game, sv = this.senv;
    this.nature.update(dt, { pos: pl.p, tod: this.sky.t, season: Math.floor((this.eco.day % 24) / 6), forest: sv.forest, water: sv.water, flow: sv.flow, wind: Math.hypot(WIND.x, WIND.z) / 12,
      rain: !!(G && G.rainT >= 0), under: pl.headWater, night: SHARED.night.value, mute: !!(G && G.st === 'brief') });
  }
  // Hon na Nafoukance (bomberman): znovu = konec; restart = nová aréna na úrovni level
  startHunt(level = 1, restart = false) {
    if (this.game) return false;
    if (this.hunt) { this.hunt.dispose(); this.hunt = null; if (!restart) { this.app.toast('Hon ukončen.'); return false; } }
    if (this.chain) { this.chain.dispose(); this.chain = null; }
    if (this.tour.on) this.tour.exit();
    this.hunt = new HuntGame(this, level); return true;
  }
  // Řetězová reakce: hlavolam na louce před hráčem (jen v sandboxu); znovu = konec
  startChain(level) {
    if (this.game) return false;
    if (this.chain) { this.chain.dispose(); this.chain = null; this.app.toast('Řetězová reakce ukončena.'); return false; }
    this.chain = new ChainGame(this, level || 1); const i = this.slots.findIndex((s) => s && s.k === 'tool' && s.id === 'tnt'); if (i >= 0) this.sel = i; this.app.ui.hotbar(); return true;
  }
  dispose() { if (this.app.ui && this.app.ui.death) this.app.ui.death(null); if (this.hunt) this.hunt.dispose(); if (this.chain) this.chain.dispose(); this.tour.dispose(); this.save(); this.debris.dispose(); this.animals.dispose(); this.blasts.dispose(); this.smoke.dispose(); this.stream.dispose(); this.post.dispose(); if (this.game) this.game.dispose(); this.terrain.dispose(); }
  stats() { return { ...this.stream.stats, path: this.post.path, gpuMB: this.terrain.stats.usedMB, brush: this.brush, hp: Math.round(this.player.hp), dead: this.player.dead, wind: +Math.hypot(WIND.x, WIND.z).toFixed(1), debris: this.debris.n, blast: this.lastBlast, craterMs: this.lastCraterMs, parts: this.parts.n, animals: this.animals.list.length, smoke: this.smoke.n, charges: this.blasts.charges.length, pos: this.player.p.toArray().map((v) => +v.toFixed(2)), fly: this.player.fly, ground: this.player.ground, water: this.player.inWater, clock: this.sky.clock }; }
}
export { BLOCKS };
