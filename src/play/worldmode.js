// Rozhraní „Svět“: procházení, stavění, kopání, výbuchy, razítko modelů z Dílny, den a noc, ukládání.
import * as THREE from 'three';
import { VS, CS, M_WATER, M_GLASS, M_LEAVES, M_EMIT, ckey } from '../core/const.js';
import { VoxelWorld } from '../core/world.js';
import { B, pal, hexOf, cssOf, N_BUILTIN, palCustomList, palRemap } from '../core/palette.js';
import { WORLDS } from '../world/gen.js';
import { Streamer } from '../world/stream.js';
import { makeVoxMaterial, SHARED } from '../render/voxmat.js';
import { Sky } from '../render/sky.js';
import { Particles } from '../render/particles.js';
import { Player } from './player.js';
import { raycast, boxHits, solidAt } from './physics.js';
import { IN, key, hit } from '../ui/input.js';
import { sfx, ambience, setListener } from '../audio/audio.js';
import { LIB, modelVoxels, rotatedSize } from '../core/model.js';
import * as store from '../core/store.js';
import { rle, unrle } from '../core/store.js';
import { CS3 } from '../core/const.js';

const BLOCKS = ['trava', 'hlina', 'kamen', 'pisek', 'prkna', 'kmen', 'listi', 'cihla', 'sklo', 'voda', 'lampa', 'mramor', 'strecha', 'zlato', 'snih', 'led', 'lava', 'krystal', 'tmavykamen', 'bridlice', 'oblak', 'bila', 'cerna', 'jehlici', 'kvet_r', 'kvet_z'];
export const TOOLS = { bomb: { name: 'Výbuch (kouzlo)', icon: '💥' }, wand: { name: 'Hůlka světla', icon: '✨' } };

export class WorldMode {
  constructor(app, { type = 'krajina', seed = 1234, radius = 5 } = {}) {
    this.app = app; this.type = type; this.seed = seed;
    const W = WORLDS[type] || WORLDS.krajina;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 400);
    this.world = new VoxelWorld({ cyMin: W.cyMin, cyMax: W.cyMax, below: B.tmavykamen, mirrorMissing: true });
    this.matO = makeVoxMaterial(false); this.matT = makeVoxMaterial(true);
    this.sky = new Sky(this.scene);
    this.parts = new Particles(this.scene);
    this.stream = new Streamer({ world: this.world, pool: app.pool, scene: this.scene, matO: this.matO, matT: this.matT, worldType: type, seed, radius });
    this.player = new Player(this.world);
    this.player.p.set(W.spawn[0] + 0.25, 140, W.spawn[1] + 0.25);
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
      { k: 'block', v: B.trava }, { k: 'block', v: B.kamen }, { k: 'block', v: B.prkna }, { k: 'block', v: B.cihla },
      { k: 'block', v: B.sklo }, { k: 'block', v: B.lampa }, { k: 'block', v: B.voda }, { k: 'tool', id: 'bomb' }, { k: 'model', id: null },
    ];
    this.sel = 0; this.rot = 0; this.digT = 0; this.placeT = 0;
    this.shake = 0; this.saveT = 0; this.t = 0;
    this.lights = [];
    setListener(() => ({ pos: this.camera.position, right: new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion) }));
    this.load();
  }
  get id() { return `${this.type}:${this.seed}`; }
  setRadius(r) { this.stream.radius = r; }

  // --- úpravy světa ---
  edit(x, y, z, v, sync = true) {
    if (!this.world.set(x, y, z, v)) return false;
    if (sync) {
      const cx = Math.floor(x / CS), cy = Math.floor(y / CS), cz = Math.floor(z / CS);
      const lx = x - cx * CS, ly = y - cy * CS, lz = z - cz * CS;
      const list = [[cx, cy, cz]];
      if (lx === 0) list.push([cx - 1, cy, cz]); if (lx === CS - 1) list.push([cx + 1, cy, cz]);
      if (ly === 0) list.push([cx, cy - 1, cz]); if (ly === CS - 1) list.push([cx, cy + 1, cz]);
      if (lz === 0) list.push([cx, cy, cz - 1]); if (lz === CS - 1) list.push([cx, cy, cz + 1]);
      for (const [a, b, c] of list) this.stream.remeshNow(this.world.chunk(a, b, c));
    }
    this.dirtySave = true;
    return true;
  }
  target() {
    const dir = new THREE.Vector3(); this.camera.getWorldDirection(dir);
    return raycast(this.world, this.camera.position, dir, 7);
  }
  slotItem() { return this.slots[this.sel]; }
  dig(h) {
    const v = h.v;
    if (v === B.tmavykamen && h.y < 2) return;
    this.edit(h.x, h.y, h.z, 0);
    const c = (h.x + 0.5) * VS, cy = (h.y + 0.5) * VS, cz = (h.z + 0.5) * VS;
    this.parts.burst(c, cy, cz, 14, hexOf(v), 2.6, 0.7, 0.09);
    const m = pal.mat[v];
    sfx(m === M_GLASS ? 'glass.break' : (v === B.kmen || v === B.prkna) ? 'debris.wood' : m === M_LEAVES ? 'swipe' : 'debris.stone', { x: c, y: cy, z: cz }, { vol: 0.7 });
  }
  place(h, v) {
    const x = h.x + h.nx, y = h.y + h.ny, z = h.z + h.nz;
    // nepostavit do hráče
    const p = this.player.p, isSolid = pal.mat[v] !== M_WATER;
    if (isSolid) {
      const bx0 = x * VS, by0 = y * VS, bz0 = z * VS;
      if (bx0 < p.x + this.player.hw - 0.001 && bx0 + VS > p.x - this.player.hw + 0.001 && by0 < p.y + this.player.h && by0 + VS > p.y && bz0 < p.z + this.player.hw && bz0 + VS > p.z - this.player.hw) return;
    }
    if (this.world.get(x, y, z) && pal.mat[this.world.get(x, y, z)] !== M_WATER) return;
    if (this.edit(x, y, z, v)) sfx(pal.mat[v] === M_WATER ? 'hit.water' : 'crate.hit', { x: x * VS, y: y * VS, z: z * VS }, { vol: 0.45, rate: 1.3 });
  }
  explode(x, y, z, r = 5) {
    const R2 = r * r, cols = [];
    const touched = new Set();
    for (let dz = -r; dz <= r; dz++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const d = dx * dx + dy * dy * 1.1 + dz * dz; if (d > R2) continue;
      if (d > R2 * 0.7 && Math.random() < 0.35) continue;
      const X = x + dx, Y = y + dy, Z = z + dz;
      const v = this.world.get(X, Y, Z); if (!v || (v === B.tmavykamen && Y < 2)) continue;
      if (this.world.set(X, Y, Z, 0)) { touched.add(1); if (Math.random() < 0.08) cols.push([X, Y, Z, hexOf(v)]); }
    }
    this.dirtySave = true;
    const c = new THREE.Vector3((x + 0.5) * VS, (y + 0.5) * VS, (z + 0.5) * VS);
    for (const [X, Y, Z, hx] of cols) this.parts.burst((X + 0.5) * VS, (Y + 0.5) * VS, (Z + 0.5) * VS, 2, hx, 9, 1.6, 0.16);
    for (let i = 0; i < 120; i++) this.parts.spawn(c.x, c.y, c.z, (Math.random() - 0.5) * 16, Math.random() * 9, (Math.random() - 0.5) * 16, 1, 0.55 + Math.random() * 0.3, 0.15, 0.35 + Math.random() * 0.4, 0.22, 0.05);
    for (let i = 0; i < 70; i++) { const g = 0.25 + Math.random() * 0.2; this.parts.spawn(c.x + (Math.random() - 0.5) * 2, c.y, c.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 3, 1.5 + Math.random() * 2.5, (Math.random() - 0.5) * 3, g, g, g, 2.5 + Math.random() * 2, 0.6, -0.04); }
    // rázová vlna
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.0, 48), new THREE.MeshBasicMaterial({ color: 0xfff0d0, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
    ring.position.copy(c); ring.rotation.x = -Math.PI / 2; ring.userData.t = 0; this.scene.add(ring); this.rings.push(ring);
    const flash = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0.9, depthWrite: false }));
    flash.position.copy(c); flash.userData.t = 0; flash.userData.flash = true; this.scene.add(flash); this.rings.push(flash);
    // hráč: odhození a otřes
    const dp = this.player.p.clone().add(new THREE.Vector3(0, 0.9, 0)).sub(c); const dist = dp.length();
    if (dist < r * VS * 4) { const k = 14 / (1 + dist * dist * 0.15); dp.normalize().multiplyScalar(k); this.player.v.add(dp); this.player.v.y += k * 0.3; }
    this.shake = Math.max(this.shake, 1.2 / (1 + dist * 0.15));
    sfx(dist > 40 ? 'explo.far' : 'explo.near', c, { vol: 1 });
    if (dist < 30) sfx('explo.debris', c, { vol: 0.7, delay: 0.25 });
  }
  stamp(h, m) {
    const [sx, sy, sz] = rotatedSize(m, this.rot);
    const ox = h.x + h.nx - Math.floor(sx / 2), oy = h.y + (h.ny > 0 ? 1 : h.ny < 0 ? -sy : 0), oz = h.z + h.nz - Math.floor(sz / 2);
    let n = 0;
    for (const [x, y, z, v] of modelVoxels(m, this.rot)) if (this.world.set(ox + x, oy + y, oz + z, v)) n++;
    this.dirtySave = true;
    sfx('ui.save', null, { vol: 0.6 });
    this.parts.burst((ox + sx / 2) * VS, (oy + sy / 2) * VS, (oz + sz / 2) * VS, 40, 0x9fe8ff, 4, 1.2, 0.12, 0.2);
    this.app.toast(`Postaveno: ${m.name} (${n} voxelů)`);
  }

  // --- smyčka ---
  update(dt) {
    this.t += dt;
    const pl = this.player, ui = this.app.ui;
    // spawn až po načtení okolí
    if (!this.spawned) {
      this.stream.update(this.camera, 8);
      this.camera.position.set(pl.p.x, 60, pl.p.z);
      if (this.stream.readyAround(pl.p.x, 0, pl.p.z, 1)) {
        if (!this.loadedPlayer) pl.spawnAt(pl.p.x, pl.p.z);
        this.spawned = true; this.app.toast('Vítej ve světě. Klikni do obrazu a hraj (H = nápověda).');
      }
      this.sky.update(dt, this.camera);
      SHARED.time.value = this.t;
      return;
    }
    const locked = IN.locked;
    // pohled myší
    if (locked) {
      const sens = 0.0022 * (this.app.settings.sens || 1);
      pl.yaw -= IN.dx * sens; pl.pitch -= IN.dy * sens;
      pl.pitch = Math.max(-1.55, Math.min(1.55, pl.pitch));
    }
    // klávesy
    const inp = {
      keys: locked ? {
        fwd: key('KeyW') || key('ArrowUp'), back: key('KeyS') || key('ArrowDown'), left: key('KeyA'), right: key('KeyD'),
        run: key('ShiftLeft') || key('ShiftRight'), crouch: key('KeyC') || key('ControlLeft'), jump: key('Space'), jumpPressed: hit('Space'), down: key('KeyQ') && pl.fly,
      } : {},
    };
    if (locked) {
      if (hit('KeyF')) { pl.fly = !pl.fly; pl.v.y = 0; this.app.toast(pl.fly ? 'Létání zapnuto (Mezerník nahoru, C dolů)' : 'Létání vypnuto'); }
      if (hit('Space') && this.lastSpace && this.t - this.lastSpace < 0.3 && !pl.inWater) { pl.fly = !pl.fly; pl.v.y = 0; }
      if (hit('Space')) this.lastSpace = this.t;
      for (let i = 0; i < 9; i++) if (hit('Digit' + (i + 1))) this.sel = i;
      if (IN.wheel) this.sel = (this.sel + IN.wheel + 9) % 9;
      if (hit('KeyR')) { this.rot = (this.rot + 1) % 4; }
      if (hit('KeyT')) { this.sky.speed = this.sky.speed === 1 ? 60 : 1; this.app.toast(this.sky.speed > 1 ? 'Čas zrychlen 60×' : 'Čas normálně'); }
      if (hit('KeyN')) { pl.noclip = !pl.noclip; this.app.toast(pl.noclip ? 'Průchod zdmi zapnut' : 'Průchod zdmi vypnut'); }
    }
    pl.update(Math.min(dt, 0.05), inp);
    for (const [e, x] of pl.events) this.onPlayerEvent(e, x);
    pl.events.length = 0;
    pl.applyCamera(this.camera, dt);
    if (this.shake > 0.001) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake * 0.3; this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.3;
      this.shake *= Math.pow(0.02, dt);
    }
    // cíl a akce
    const h = this.target();
    const it = this.slotItem();
    this.hl.visible = !!h && it.k !== 'model';
    this.ghost.visible = false;
    if (h) this.hl.position.set((h.x + 0.5) * VS, (h.y + 0.5) * VS, (h.z + 0.5) * VS);
    if (h && it.k === 'model') {
      const m = LIB.list.find((q) => q.id === it.id);
      if (m) {
        const [sx, sy, sz] = rotatedSize(m, this.rot);
        const ox = h.x + h.nx - Math.floor(sx / 2), oy = h.y + (h.ny > 0 ? 1 : h.ny < 0 ? -sy : 0), oz = h.z + h.nz - Math.floor(sz / 2);
        this.ghost.visible = true; this.ghost.scale.set(sx * VS, sy * VS, sz * VS);
        this.ghost.position.set((ox + sx / 2) * VS, (oy + sy / 2) * VS, (oz + sz / 2) * VS);
      }
    }
    if (locked && h) {
      this.digT -= dt; this.placeT -= dt;
      if (IN.mouse[0] && this.digT <= 0) { this.dig(h); this.digT = IN.clicked[0] ? 0.25 : 0.2; }
      if (IN.mouse[2] && this.placeT <= 0) {
        this.placeT = IN.clicked[2] ? 0.25 : 0.2;
        if (it.k === 'block') this.place(h, it.v);
        else if (it.k === 'tool' && it.id === 'bomb' && IN.clicked[2]) this.explode(h.x + h.nx, h.y + h.ny, h.z + h.nz, 5);
        else if (it.k === 'tool' && it.id === 'wand' && IN.clicked[2]) { this.place(h, B.lampa); this.parts.burst((h.x + h.nx + 0.5) * VS, (h.y + h.ny + 0.5) * VS, (h.z + h.nz + 0.5) * VS, 30, 0xffe39a, 2, 1, 0.08, -0.1); sfx('pickup.armor', null, { vol: 0.5 }); }
        else if (it.k === 'model' && IN.clicked[2]) {
          const m = LIB.list.find((q) => q.id === it.id);
          if (m) this.stamp(h, m); else this.app.toast('Ve slotu není model. Otevři inventář (E) a vyber model z Dílny.');
        }
      }
      if (IN.clicked[1]) { this.slots[this.sel] = { k: 'block', v: h.v }; ui.hotbar(); }
    }
    // prostředí
    this.sky.update(dt, this.camera);
    SHARED.time.value = this.t;
    SHARED.under.value = pl.headWater ? 1 : 0;
    const far = this.stream.radius * CS * VS;
    SHARED.fogFar.value = far * 0.97; SHARED.fogNear.value = far * 0.62;
    this.camera.far = far * 1.6; this.camera.updateProjectionMatrix();
    const sky = solidAt(this.world, pl.p.x, pl.p.y + 6, pl.p.z) ? 1 : 0;
    ambience({ wind: Math.max(0, (pl.p.y - 22) / 60) * 0.12 + 0.015 + (pl.fly ? 0.03 : 0), under: pl.headWater, cave: sky });
    this.stream.update(this.camera, 3);
    this.parts.update(dt);
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]; r.userData.t += dt; const t = r.userData.t;
      if (r.userData.flash) { r.scale.setScalar(1 + t * 14); r.material.opacity = Math.max(0, 0.9 - t * 4); }
      else { r.scale.setScalar(1 + t * 30); r.material.opacity = Math.max(0, 0.7 - t * 1.4); }
      if (t > 0.6) { this.scene.remove(r); r.geometry.dispose(); r.material.dispose(); this.rings.splice(i, 1); }
    }
    // ukládání
    this.saveT += dt;
    if (this.dirtySave && this.saveT > 20) this.save();
  }
  onPlayerEvent(e, x) {
    const p = this.player.p;
    const under = this.world.get(Math.floor(p.x / VS), Math.floor((p.y - 0.1) / VS), Math.floor(p.z / VS));
    const m = under ? pal.mat[under] : 0;
    const stepName = this.player.inWater ? 'step.wet' : (under === B.prkna || under === B.kmen) ? 'step.wood' : (under === B.zlato) ? 'step.metal' : (under === B.cihla || under === B.mramor) ? 'step.tile' : 'step.stone';
    const pos = { x: p.x, y: p.y, z: p.z };
    if (e === 'step') sfx(stepName, pos, { vol: under === B.trava || under === B.trava2 || under === B.pisek || under === B.snih ? 0.35 : 0.55, rate: this.player.crouch ? 0.9 : 1 });
    else if (e === 'jump') sfx('jump', pos, { vol: 0.5 });
    else if (e === 'land') { sfx('land', pos, { vol: Math.min(1, x / 14) }); if (x > 9) this.parts.burst(p.x, p.y + 0.05, p.z, 10, under ? hexOf(under) : 0x888888, 2, 0.6, 0.08); }
    else if (e === 'splash') { sfx('hit.water', pos, { vol: 0.9 }); this.parts.burst(p.x, p.y + 0.5, p.z, 30, 0xbfe4ff, 4, 0.9, 0.08); }
    else if (e === 'swim') sfx('step.wet', pos, { vol: 0.35, rate: 0.7 });
    void m;
  }
  // --- ukládání změn (jen upravené chunky) ---
  async save() {
    this.saveT = 0; this.dirtySave = false;
    const edits = [];
    for (const [k, c] of this.world.edits) if (c.data) edits.push([k, rle(c.data)]);
    const p = this.player;
    await store.put('worlds', this.id, { v: 2, pal: palCustomList(), type: this.type, seed: this.seed, edits, t: this.sky.t, player: [p.p.x, p.p.y, p.p.z, p.yaw, p.pitch, p.fly ? 1 : 0], slots: this.slots, at: Date.now() });
  }
  async load() {
    const s = await store.get('worlds', this.id);
    if (!s) return;
    const remap = s.v >= 2 ? palRemap(s.pal) : null;
    for (const [k, r] of s.edits || []) {
      const cx = Math.floor(k / 1048576) - 512, cy = (Math.floor(k / 1024) % 1024) - 512, cz = (k % 1024) - 512;
      const c = this.world.ensure(cx, cy, cz); c.data = unrle(r, CS3);
      if (remap) for (let i = 0; i < c.data.length; i++) { const v = c.data[i]; if (v && v < remap.length) c.data[i] = remap[v]; }
      c.state = 2; c.edited = true; c.ver++;
      this.world.edits.set(c.key, c); this.world.chunks.delete(c.key);   // vrátí se při streamování
    }
    if (s.player) { const [x, y, z, yaw, pitch, fly] = s.player; this.player.p.set(x, y, z); this.player.yaw = yaw; this.player.pitch = pitch; this.player.fly = !!fly; this.loadedPlayer = true; }
    if (s.t != null) this.sky.t = s.t;
    if (s.slots) this.slots = s.slots;
    this.app.ui && this.app.ui.hotbar();
  }
  resize(w, h) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  render(r) { r.render(this.scene, this.camera); }
  dispose() { this.save(); this.stream.dispose(); }
  stats() { return { ...this.stream.stats, parts: this.parts.n, pos: this.player.p.toArray().map((v) => +v.toFixed(2)), fly: this.player.fly, ground: this.player.ground, water: this.player.inWater, clock: this.sky.clock }; }
}
export { BLOCKS };
