// Streamování světa s úrovněmi detailu: výběr uzlů jako oktalový strom podle vzdálenosti (každá úroveň 2× hrubší a 2× dál),
// generování → data → meshing ve workerech → GPU, zobrazení bez překryvů se zálohou na hrubší úroveň, dokud jemná není hotová.
import * as THREE from 'three';
import { CS, PN3, LEVELS, lvlSize } from '../core/const.js';
import { meshChunk } from '../core/mesher.js';
import { buildGeometry } from '../render/voxmat.js';

const TOP = LEVELS - 1;
const GSL = (L) => (L <= 2 ? 4 : 2);   // skupina 4³ (jemné úrovně) / 2³ (hrubé, lepší ořez) chunků = 1 volání kreslení
const NB = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const _fr = new THREE.Frustum(), _m = new THREE.Matrix4(), _b = new THREE.Box3(), _v = new THREE.Vector3(), _p = new THREE.Vector3();

export class LodStreamer {
  constructor({ lod, pool, scene, matO, matT, worldType, seed, q = 2, range = 1100 }) {
    Object.assign(this, { lod, pool, scene, matO, matT, worldType, seed, q, range });
    this.ahead = 0.5; this.remeshNb = false;
    this.group = new THREE.Group(); this.group.name = 'lod'; scene.add(this.group);
    this.groups = new Map(); this.visTick = 1; this.needed = new Set(); this.visible = new Set(); this.meshQ = new Set(); this.uploads = []; this.padBufs = [];
    this.lastSel = -1e9; this.selPos = new THREE.Vector3(1e9, 0, 0); this.dirtySel = true;
    this.stats = { needed: 0, visible: 0, quads: 0, drawn: 0, genQ: 0, meshQ: 0, perL: [] };
    for (const W of lod.levels) W.onDirty = (c) => { if (c.state === 2) this.meshQ.add(c); };
  }
  W(L) { return this.lod.levels[L]; }
  size(L) { return CS * lvlSize(L); }
  ready(c) { return c.state === 2 && c.meshVer === c.ver; }
  // lze zobrazit: má aspoň jeden hotový mesh (po přegenerování zůstává starý, dokud nedorazí nový)
  shown(c) { return c.state === 2 && c.meshVer >= 0; }
  // vzdálenost kamery od AABB uzlu (m)
  dist(c, p) {
    const s = this.size(c.L), x0 = c.cx * s, y0 = c.cy * s, z0 = c.cz * s;
    const dx = Math.max(x0 - p.x, 0, p.x - (x0 + s)), dy = Math.max(y0 - p.y, 0, p.y - (y0 + s)), dz = Math.max(z0 - p.z, 0, p.z - (z0 + s));
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  // pořadí práce: nejdřív okolí hráče (pod nohama, kolize), pak hrubé úrovně v záběru, pak zbytek
  prio(c, p, inView) {
    const d = this.dist(c, p);
    if (c.L <= 1 && d < 4) return -20 + d;
    // jemné úrovně mají přednost: hrubý rodič už je vidět jako záloha, takže díra nevznikne
    return d / this.size(c.L) + c.L * 0.15 - (inView(c) ? 1 : 0);
  }
  select(p, cur = p) {
    const needed = new Set(), q = this.q;
    const visit = (L, cx, cy, cz) => {
      const W = this.W(L); if (cy < W.cyMin || cy > W.cyMax) return null;
      const c = W.ensure(cx, cy, cz); needed.add(c);
      if (c.state === 2 && c.meshVer !== c.ver && !c.meshing && (c.data || c.uni)) this.meshQ.add(c);
      else if (c.state === 2 && !c.data && !c.uni) c.meshVer = c.ver;
      const d = Math.min(this.dist(c, p), this.dist(c, cur)), s = this.size(L);
      let split = L > 0 && d < q * s * (c.split ? 1.12 : 1);
      if (split && c.state === 2 && !c.data && !c.edited) {
        if (c.uni === 0) split = false;                 // vzduch se nedělí
        else if (d > s * 0.5) split = false;            // jednolitá hornina jen těsně u kamery
      }
      c.split = split;
      if (split) {
        c.kids = [];
        for (let k = 0; k < 2; k++) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const ch = visit(L - 1, cx * 2 + i, cy * 2 + j, cz * 2 + k); if (ch) c.kids.push(ch); }
      } else c.kids = null;
      return c;
    };
    const sT = this.size(TOP), r = this.range;
    const roots = [];
    const WT = this.W(TOP);
    for (let cz = Math.floor((p.z - r) / sT); cz <= Math.floor((p.z + r) / sT); cz++) for (let cx = Math.floor((p.x - r) / sT); cx <= Math.floor((p.x + r) / sT); cx++) {
      const dx = Math.max(cx * sT - p.x, 0, p.x - (cx + 1) * sT), dz = Math.max(cz * sT - p.z, 0, p.z - (cz + 1) * sT);
      if (dx * dx + dz * dz > r * r) continue;
      for (let cy = WT.cyMin; cy <= WT.cyMax; cy++) { const c = visit(TOP, cx, cy, cz); if (c) roots.push(c); }
    }
    this.roots = roots;
    // uvolnit nepotřebné
    for (const W of this.lod.levels) for (const [k, c] of W.chunks) {
      if (needed.has(c)) continue;
      this.drop(c); c.r = null; c.quads = 0; this.meshQ.delete(c);
      if (!c.edited) { c.data = null; }
      c.meshVer = -1; if (c.state === 1) c.state = 0;
      W.chunks.delete(k); c.dead = true;
    }
    this.needed = needed; this.stats.needed = needed.size;
  }
  // zobrazená množina: jemné uzly, kde jsou hotové všechny sourozence, jinak hrubší rodič
  computeVisible() {
    const vis = [];
    const rec = (c) => {
      if (!c.split || !c.kids) return this.shown(c) ? [c] : null;
      const out = [];
      for (const k of c.kids) { const r = rec(k); if (!r) return this.shown(c) ? [c] : null; out.push(...r); }
      return out;
    };
    for (const r of this.roots || []) { const l = rec(r); if (l) vis.push(...l); }
    const nv = new Set(vis);
    // skupiny
    const groups = new Map();
    for (const c of vis) {
      if (!c.quads) continue;
      const GS = GSL(c.L), gx = Math.floor(c.cx / GS), gy = Math.floor(c.cy / GS), gz = Math.floor(c.cz / GS), k = `${c.L}:${gx}:${gy}:${gz}`;
      let g = groups.get(k); if (!g) groups.set(k, g = { k, L: c.L, gx, gy, gz, list: [] }); g.list.push(c);
    }
    const shown = new Set(), tEnd = performance.now() + (this.urgent ? 1e9 : 3);
    this.urgent = false;
    const order = [...groups.values()].sort((a, b) => a.L - b.L);
    for (const g of order) {
      const sig = g.list.map((c) => c.key + ':' + c.meshVer).join(',');
      let G = this.groups.get(g.k);
      if (!G) { G = { sig: '', mesh: null, water: null }; this.groups.set(g.k, G); }
      G.seen = this.visTick;
      if (G.sig !== sig && (performance.now() < tEnd || g.L === 0)) {
        this.dropGroup(G);
        const GS = GSL(g.L), s = lvlSize(g.L), sz = CS * s * GS, x = g.gx * sz, y = g.gy * sz, z = g.gz * sz;
        const o = this.merge(g.list, 'o', g.gx, g.gy, g.gz), t = this.merge(g.list, 't', g.gx, g.gy, g.gz);
        if (o) G.mesh = this.mkMesh(o, this.matO, 0, x, y, z, s, CS * GS);
        if (t) G.water = this.mkMesh(t, this.matT, 10, x, y, z, s, CS * GS);
        G.sig = sig; G.quads = (o ? o.quads : 0) + (t ? t.quads : 0);
      }
      if (G.sig === sig) { if (G.mesh) G.mesh.visible = true; if (G.water) G.water.visible = true; G.on = true; }
      else { if (G.mesh) G.mesh.visible = false; if (G.water) G.water.visible = false; G.on = false; for (const c of g.list) shown.add(c); }
    }
    for (const [k, G] of this.groups) if (G.seen !== this.visTick) { this.dropGroup(G); this.groups.delete(k); }
    this.visTick++;
    // samostatné meshe jen pro chunky, jejichž skupina ještě není postavená
    for (const c of this.shownSingle || []) if (!shown.has(c)) this.drop(c);
    for (const c of shown) { this.ensureMesh(c); if (c.mesh) c.mesh.visible = true; if (c.water) c.water.visible = true; }
    this.shownSingle = shown;
    this.visible = nv;
  }
  drop(c) { for (const k of ['mesh', 'water']) if (c[k]) { this.group.remove(c[k]); c[k].geometry.dispose(); c[k] = null; } }
  // výsledek meshování se drží v c.r; samostatný mesh se staví jen když chunk není ve sloučené skupině
  apply(c, r) {
    this.drop(c); c.r = r || null;
    c.quads = r ? ((r.o && r.o.quads) || 0) + ((r.t && r.t.quads) || 0) : 0;
    this.dirtyVis = true;
  }
  mkMesh(g, mat, order, x, y, z, s, bbox) {
    const m = new THREE.Mesh(buildGeometry(g), mat);
    if (bbox) { m.geometry.boundingBox.max.setScalar(bbox); m.geometry.boundingSphere.center.setScalar(bbox / 2); m.geometry.boundingSphere.radius = bbox * 0.87; }
    m.position.set(x, y, z); m.scale.setScalar(s);
    m.matrixAutoUpdate = false; m.updateMatrix(); m.renderOrder = order;
    this.group.add(m); return m;
  }
  ensureMesh(c) {
    if (c.mesh || c.water || !c.r) return;
    const s = lvlSize(c.L), sz = CS * s;
    if (c.r.o) c.mesh = this.mkMesh(c.r.o, this.matO, 0, c.cx * sz, c.cy * sz, c.cz * sz, s);
    if (c.r.t) c.water = this.mkMesh(c.r.t, this.matT, 10, c.cx * sz, c.cy * sz, c.cz * sz, s);
  }
  // sloučení až GS³ chunků stejné úrovně do jednoho meshe (souřadnice se vejdou do Uint8: GS·32 ≤ 128)
  merge(list, part, gx, gy, gz) {
    const GS = GSL(list[0].L);
    let Q = 0; for (const c of list) if (c.r && c.r[part]) Q += c.r[part].quads;
    if (!Q) return null;
    const pos = new Uint8Array(Q * 16), col = new Uint8Array(Q * 16), idx = new Uint32Array(Q * 6);
    let q0 = 0;
    for (const c of list) {
      const g = c.r && c.r[part]; if (!g) continue;
      const ox = (c.cx - gx * GS) * CS, oy = (c.cy - gy * GS) * CS, oz = (c.cz - gz * GS) * CS, b = q0 * 16, n = g.quads * 16;
      col.set(g.col, b);
      for (let i = 0; i < n; i += 4) { pos[b + i] = g.pos[i] + ox; pos[b + i + 1] = g.pos[i + 1] + oy; pos[b + i + 2] = g.pos[i + 2] + oz; pos[b + i + 3] = g.pos[i + 3]; }
      const vb = q0 * 4, ib = q0 * 6, m = g.quads * 6;
      for (let i = 0; i < m; i++) idx[ib + i] = g.idx[i] + vb;
      q0 += g.quads;
    }
    return { pos, col, idx, quads: Q };
  }
  dropGroup(G) { for (const k of ['mesh', 'water']) if (G[k]) { this.group.remove(G[k]); G[k].geometry.dispose(); G[k] = null; } }
  remeshNow(c) {
    if (!c || c.state !== 2) return;
    const W = this.W(c.L);
    const P = W.padded(c, this.padBufs.pop());
    const r = meshChunk(P, this.pool.MAT, this.pool.RGB);
    this.padBufs.push(P);
    c.meshVer = c.ver; this.meshQ.delete(c);
    this.apply(c, r); this.urgent = true;
  }
  update(camera, budget = 4) {
    const T = this.prof || (this.prof = { sel: 0, gen: 0, mesh: 0, up: 0, vis: 0, st: 0 }); let _t = performance.now(); const tick = (k) => { const n = performance.now(); T[k] += n - _t; _t = n; };
    const p = camera.position, pool = this.pool, now = performance.now();
    // předvídání: rychlost kamery (vyhlazená) → výběr detailu kolem bodu, kde bude za ~0,5 s (jemné úrovně se počítají s předstihem)
    const dtm = Math.max(1e-3, (now - (this.lastT || now)) / 1000); this.lastT = now;
    if (!this.lastP) this.lastP = p.clone();
    this.vel = this.vel || new THREE.Vector3();
    const iv = _v.copy(p).sub(this.lastP).divideScalar(dtm); if (iv.lengthSq() > 2500) iv.set(0, 0, 0);
    this.vel.lerp(iv, Math.min(1, dtm * 6)); this.lastP.copy(p);
    const look = this.vel.length() > 0.5 ? _p.copy(p).addScaledVector(this.vel, this.ahead) : _p.copy(p);
    if (this.dirtySel || now - this.lastSel > 150 || look.distanceToSquared(this.selPos) > 0.04) {
      this.select(look, p); this.selPos.copy(look); this.lastSel = now; this.dirtySel = false;
    }
    tick('sel');
    _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); _fr.setFromProjectionMatrix(_m);
    const inView = (c) => { const s = this.size(c.L); _b.min.set(c.cx * s, c.cy * s, c.cz * s); _b.max.set(_b.min.x + s, _b.min.y + s, _b.min.z + s); return _fr.intersectsBox(_b); };
    // 1) generování
    const maxGen = pool.size * 8, maxMesh = pool.size * 8;   // fronta v každém workeru (výsledky chodí jednou za snímek)
    this.gi = this.gi || 0; this.mi = this.mi || 0;
    if (this.gi < maxGen) {
      const cand = [];
      for (const c of this.needed) if (c.state === 0 || (c.regen && c.state === 2)) cand.push([this.prio(c, p, inView) - (c.regen ? 2 : 0), c]);
      cand.sort((a, b) => a[0] - b[0]);
      for (let i = 0; i < cand.length && this.gi < maxGen; i++) {
        const c = cand[i][1]; if (c.regen) c.regen = false; else c.state = 1; this.gi++; c.busy = true;
        const gv = c.gver = (c.gver || 0) + 1;
        pool.run({ t: 'gen', key: c.key, L: c.L, world: this.worldType, seed: this.seed, cx: c.cx, cy: c.cy, cz: c.cz, ops: this.lod.opsFor(c) }, null, (d) => {
          this.gi--; c.busy = false;
          const W = this.W(c.L);
          if (W.chunks.get(c.key) !== c || c.gver !== gv) { if (c.state === 1) c.state = 0; return; }
          if (!c.edited) { c.data = d.data; c.uni = d.uni || 0; }
          c.state = 2; c.ver++;
          this.lod.overlay(c);
          if (!c.data && c.uni === 0) c.meshVer = c.ver;        // vzduch: bez meshe
          else this.meshQ.add(c);
          // svislí sousedé a v L0 i vodorovní: přemeshovat (lepší okraje)
          // sousedé se nepřemeshovávají: vodorovně je sukně (skrytá stěna zakryje škvíru), svisle záloha z hrubší úrovně
          if (this.remeshNb) for (const [a, b, e] of NB) { const n = W.chunk(c.cx + a, c.cy + b, c.cz + e); if (n && n.state === 2 && (n.data || n.uni)) this.meshQ.add(n); }
          this.dirtySel = true;
        });
      }
    }
    tick('gen');
    // 2) meshing
    if (this.meshQ.size && this.mi < maxMesh) {
      const ready = [];
      for (const c of this.meshQ) {
        if (!this.needed.has(c)) { this.meshQ.delete(c); continue; }
        if (c.meshing || c.state !== 2) continue;
        ready.push([this.prio(c, p, inView), c]);
      }
      ready.sort((a, b) => a[0] - b[0]);
      for (const [, c] of ready) {
        if (this.mi >= maxMesh) break;
        this.meshQ.delete(c); c.meshing = true; this.mi++;
        const P = this.W(c.L).padded(c, this.padBufs.pop() || new Uint16Array(PN3), false);
        const ver = c.ver, D = c.data ? c.data.slice() : null;
        pool.run({ t: 'mesh', key: c.key, ver, P, inner: true, D, uni: c.uni }, D ? [P.buffer, D.buffer] : [P.buffer], (d) => {
          c.meshing = false; this.mi--;
          if (d.P && d.P.byteLength && this.padBufs.length < 16) this.padBufs.push(d.P);
          if (!this.needed.has(c)) return;
          if (c.ver !== ver) { this.meshQ.add(c); return; }
          this.uploads.push([c, d.r, ver]);
        });
      }
    }
    pool.pump(6);
    tick('mesh');
    // 3) nahrání na GPU
    // rozpočet v ms (geometrie se staví na hlavním vlákně), alespoň 2 nahrání za snímek
    let n = 0, changed = false; const tEnd = performance.now() + budget;
    while (this.uploads.length && (n < 2 || performance.now() < tEnd)) {
      const [c, r, ver] = this.uploads.shift();
      if (c.ver !== ver || !this.needed.has(c)) continue;
      this.apply(c, r); c.meshVer = ver; n++; changed = true;
    }
    tick('up');
    if (changed || this.dirtyVis || now - (this.lastVis || 0) > 100) { this.computeVisible(); this.lastVis = now; this.dirtyVis = false; }
    tick('vis');
    // statistiky
    let qd = 0, dr = 0; const perL = new Array(LEVELS).fill(0);
    for (const c of this.visible) { qd += c.quads; perL[c.L]++; }
    for (const G of this.groups.values()) if (G.on) { if (G.mesh) dr++; if (G.water) dr++; }
    for (const c of this.shownSingle || []) { if (c.mesh) dr++; if (c.water) dr++; }
    this.stats.quads = qd; this.stats.drawn = dr; this.stats.perL = perL; this.stats.visible = this.visible.size;
    this.stats.genQ = pool.inflight(); this.stats.meshQ = this.meshQ.size;
    this.stats.pending = 0; for (const c of this.needed) if (!this.ready(c) || c.regen || c.busy) this.stats.pending++;
    tick("st");
  }
  // je okolí (L0 a L1 v dosahu) hotové?
  // je okolí (L0 a L1 do 3 m) hotové a stojí aspoň hrubá kulisa (všechny kořeny)?
  readyNear() {
    for (const c of this.needed) if (c.L <= 1 && !this.ready(c) && this.dist(c, this.selPos) < 3) return false;
    for (const c of this.roots || []) if (!this.ready(c)) return false;
    return this.visible.size > 0;
  }
  dispose() { for (const W of this.lod.levels) for (const c of W.chunks.values()) this.drop(c); for (const G of this.groups.values()) this.dropGroup(G); this.scene.remove(this.group); }
}
