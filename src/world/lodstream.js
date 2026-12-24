// Streamování světa s úrovněmi detailu: výběr uzlů jako oktalový strom podle vzdálenosti (každá úroveň 2× hrubší a 2× dál),
// generování → data → meshing ve workerech → mega-buffer terénu (src/render/terrain.js), zobrazení bez překryvů se zálohou
// na hrubší úroveň, dokud jemná není hotová.
// 0.8.0: žádné slučování skupin na hlavním vlákně (každý chunk má vlastní rozsah v jednom VBO, kreslí se jedním voláním),
// nejjemnější kreslená úroveň minL (předvolba T460 = L2 = 4 cm), fronty generování a meshování se třídí jen při změně
// výběru, statistiky po 250 ms, výběr až po posunu o čtvrtinu nejjemnějšího uzlu.
import * as THREE from 'three';
import { CS, PN3, LEVELS, lvlSize } from '../core/const.js';
import { meshChunk } from '../core/mesher.js';

const TOP = LEVELS - 1;
const NB = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _p = new THREE.Vector3();

export class LodStreamer {
  constructor({ lod, pool, terrain, worldType, seed, q = 1, range = 600, minL = 2 }) {
    Object.assign(this, { lod, pool, terrain, worldType, seed, q, range, minL });
    this.ahead = 0.5; this.remeshNb = false;
    this.needed = new Set(); this.visible = new Set(); this.meshQ = new Set(); this.uploads = []; this.padBufs = [];
    this.drawList = [];
    this.lastSel = -1e9; this.selPos = new THREE.Vector3(1e9, 0, 0); this.dirtySel = true;
    this.genList = []; this.genI = 0; this.meshList = []; this.meshI = 0; this.meshQv = 0; this.meshQb = -1; this.lastMeshSort = 0;
    this.planes = new Float32Array(24);
    this.stats = { needed: 0, visible: 0, quads: 0, drawn: 0, genQ: 0, meshQ: 0, perL: [], pending: 0 };
    this.lastStats = 0;
    for (const W of lod.levels) W.onDirty = (c) => { if (c.state === 2) this.qMesh(c); };
  }
  qMesh(c) { if (!this.meshQ.has(c)) { this.meshQ.add(c); this.meshQv++; } }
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
  inView(c) {
    const s = this.size(c.L), x0 = c.cx * s, y0 = c.cy * s, z0 = c.cz * s, P = this.planes;
    for (let i = 0; i < 24; i += 4) {
      const x = P[i] > 0 ? x0 + s : x0, y = P[i + 1] > 0 ? y0 + s : y0, z = P[i + 2] > 0 ? z0 + s : z0;
      if (P[i] * x + P[i + 1] * y + P[i + 2] * z + P[i + 3] < 0) return false;
    }
    return true;
  }
  // pořadí práce: nejdřív okolí hráče (pod nohama, kolize), pak hrubé úrovně v záběru, pak zbytek
  prio(c, p) {
    const d = this.dist(c, p);
    if (c.L <= this.minL + 1 && d < 4) return -20 + d;
    // jemné úrovně mají přednost: hrubý rodič už je vidět jako záloha, takže díra nevznikne
    return d / this.size(c.L) + c.L * 0.15 - (this.inView(c) ? 1 : 0);
  }
  select(p, cur = p) {
    const needed = new Set(), q = this.q, minL = this.minL;
    const visit = (L, cx, cy, cz) => {
      const W = this.W(L); if (cy < W.cyMin || cy > W.cyMax) return null;
      const c = W.ensure(cx, cy, cz); needed.add(c);
      if (c.state === 2 && c.meshVer !== c.ver && !c.meshing && (c.data || c.uni)) this.qMesh(c);
      else if (c.state === 2 && !c.data && !c.uni) c.meshVer = c.ver;
      const d = Math.min(this.dist(c, p), this.dist(c, cur)), s = this.size(L);
      let split = L > minL && d < q * s * (c.split ? 1.12 : 1);
      if (split && c.state === 2 && !c.data && !c.edited) {
        if (c.uni === 0) split = false;                 // vzduch se nedělí
        else if (d > s * 0.5) split = false;            // jednolitá hornina jen těsně u kamery
      }
      c.split = split;
      if (split) {
        c.kids = []; c.hold = null;
        for (let k = 0; k < 2; k++) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const ch = visit(L - 1, cx * 2 + i, cy * 2 + j, cz * 2 + k); if (ch) c.kids.push(ch); }
      } else {
        // zhrubnutí (kamera se vzdálila): dokud uzel není hotový, kreslí se dál jeho dosavadní jemnější potomci –
        // jinak by na chvíli vyskočila ještě hrubší úroveň (krabice z 10–20m voxelů, hlavně při oddálení v prohlídce)
        const prev = c.kids || c.hold;
        if (prev && prev.length && !this.shown(c)) { c.hold = prev; for (const k of prev) hold(k); } else c.hold = null;
        c.kids = null;
      }
      return c;
    };
    const hold = (k) => { if (k.dead || needed.has(k)) return; needed.add(k); for (const g of (k.split && k.kids) || k.hold || []) hold(g); };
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
      this.drop(c); c.quads = 0; this.meshQ.delete(c);
      if (!c.edited) { c.data = null; }
      c.meshVer = -1; if (c.state === 1) c.state = 0;
      W.chunks.delete(k); c.dead = true;
    }
    this.needed = needed; this.stats.needed = needed.size;
    this.genList.length = 0; this.genI = 0;     // kandidáti se přepočítají v update
    this.dirtyVis = true;                       // zahozené chunky ze seznamu kreslení hned ven (jinak až 200 ms díry, 0.9.0)
  }
  // zobrazená množina: jemné uzly, kde jsou hotové všechny sourozence, jinak hrubší rodič
  computeVisible() {
    const vis = [];
    const rec = (c) => {
      if (!c.split || !c.kids) {
        if (this.shown(c)) return [c];
        if (!c.hold) return null;
        const out = []; for (const k of c.hold) { const r = k.dead ? null : rec(k); if (!r) return null; for (const x of r) out.push(x); }
        return out;
      }
      const out = [];
      for (const k of c.kids) { const r = rec(k); if (!r) return this.shown(c) ? [c] : null; for (const x of r) out.push(x); }
      return out;
    };
    for (const r of this.roots || []) { const l = rec(r); if (l) for (const x of l) vis.push(x); }
    const dl = [];
    for (const c of vis) if (c.quads && c.gpu) dl.push(c);
    this.drawList = dl;
    this.visible = new Set(vis);
  }
  drop(c) { this.terrain.remove(c); }
  apply(c, r) {
    this.terrain.upload(c, r);
    c.quads = r ? r.quads : 0;
    this.dirtyVis = true;
  }
  remeshNow(c) {
    if (!c || c.state !== 2) return;
    const W = this.W(c.L);
    const P = W.padded(c, this.padBufs.pop());
    const r = meshChunk(P, this.pool.MAT, this.pool.RGB, true);
    this.padBufs.push(P);
    c.meshVer = c.ver; this.meshQ.delete(c);
    this.apply(c, r); this.urgent = true;
  }
  // po ztrátě kontextu WebGL: všechno znovu vymeshovat (data chunků zůstala v paměti)
  remeshAll() {
    for (const c of this.needed) if (c.state === 2) { c.gpu = null; c.meshVer = -1; if (c.data || c.uni) this.qMesh(c); }
    this.dirtyVis = true;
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
    const step = 0.25 * this.size(this.minL);
    if (this.dirtySel || now - this.lastSel > 250 || look.distanceToSquared(this.selPos) > step * step) {
      this.select(look, p); this.selPos.copy(look); this.lastSel = now; this.dirtySel = false;
    }
    tick('sel');
    camera.updateMatrixWorld();
    _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.terrain.frustum.call({ planes: this.planes }, _m);
    // 1) generování: seřazený seznam kandidátů se staví jen po změně výběru (nebo když dojde), ne v každém snímku
    // fronta v každém workeru (výsledky chodí jednou za snímek); před spawnem hlubší, ať pomalé snímky nebrzdí načítání
    const deep = this.loading ? 20 : 8, maxGen = pool.size * deep, maxMesh = pool.size * deep;
    this.gi = this.gi || 0; this.mi = this.mi || 0;
    if (this.gi < maxGen) {
      if (this.genI >= this.genList.length) {
        const cand = [];
        for (const c of this.needed) if (c.state === 0 || (c.regen && c.state === 2)) cand.push([this.prio(c, p) - (c.regen ? 2 : 0), c]);
        cand.sort((a, b) => a[0] - b[0]);
        this.genList = cand.map((x) => x[1]); this.genI = 0;
      }
      while (this.genI < this.genList.length && this.gi < maxGen) {
        const c = this.genList[this.genI++];
        if (c.dead || !(c.state === 0 || (c.regen && c.state === 2)) || c.busy) continue;
        if (c.regen) c.regen = false; else c.state = 1; this.gi++; c.busy = true;
        const gv = c.gver = (c.gver || 0) + 1;
        pool.run({ t: 'gen', key: c.key, L: c.L, world: this.worldType, seed: this.seed, cx: c.cx, cy: c.cy, cz: c.cz, ops: this.lod.opsFor(c), aff: ((c.cx * 73856093) ^ (c.cz * 19349663) ^ (c.L * 83492791)) >>> 0 }, null, (d) => {
          this.gi--; c.busy = false;
          const W = this.W(c.L);
          if (W.chunks.get(c.key) !== c || c.gver !== gv) { if (c.state === 1) c.state = 0; return; }
          if (!c.edited) { c.data = d.data; c.uni = d.uni || 0; }
          c.state = 2; c.ver++;
          this.lod.overlay(c);
          if (!c.data && c.uni === 0) { c.meshVer = c.ver; if (c.gpu) { this.terrain.remove(c); c.quads = 0; this.dirtyVis = true; } }   // vzduch: bez meshe
          else this.qMesh(c);
          if (this.remeshNb) for (const [a, b, e] of NB) { const n = W.chunk(c.cx + a, c.cy + b, c.cz + e); if (n && n.state === 2 && (n.data || n.uni)) this.qMesh(n); }
          this.dirtyVis = true;
        });
      }
    }
    tick('gen');
    // 2) meshing: řazení jen když přibyly položky nebo po 150 ms
    if (this.meshQ.size && this.mi < maxMesh) {
      if (this.meshQb !== this.meshQv || this.meshI >= this.meshList.length || now - this.lastMeshSort > 150) {
        const ready = [];
        for (const c of this.meshQ) {
          if (!this.needed.has(c)) { this.meshQ.delete(c); continue; }
          if (c.meshing || c.state !== 2) continue;
          ready.push([this.prio(c, p), c]);
        }
        ready.sort((a, b) => a[0] - b[0]);
        this.meshList = ready.map((x) => x[1]); this.meshI = 0; this.meshQb = this.meshQv; this.lastMeshSort = now;
      }
      while (this.meshI < this.meshList.length && this.mi < maxMesh) {
        const c = this.meshList[this.meshI++];
        if (!this.meshQ.has(c) || c.meshing || c.state !== 2 || c.dead) continue;
        this.meshQ.delete(c); c.meshing = true; this.mi++;
        const P = this.W(c.L).padded(c, this.padBufs.pop() || new Uint16Array(PN3), false);
        const ver = c.ver, D = c.data ? c.data.slice() : null;
        pool.run({ t: 'mesh', key: c.key, ver, P, inner: true, D, uni: c.uni, inter: true }, D ? [P.buffer, D.buffer] : [P.buffer], (d) => {
          c.meshing = false; this.mi--;
          if (d.P && d.P.byteLength && this.padBufs.length < 16) this.padBufs.push(d.P);
          if (!this.needed.has(c)) return;
          if (c.ver !== ver) { this.qMesh(c); return; }
          this.uploads.push([c, d.r, ver]);
        });
      }
    }
    pool.pump(this.loading ? 14 : 6);   // bez vláken: při načítání víc času na stavbu (obraz stejně čeká)
    tick('mesh');
    // 3) nahrání do mega-bufferu (samotné bufferSubData proběhne při kreslení terénu)
    let n = 0, bytes = 0, changed = false; const tEnd = performance.now() + budget;
    while (this.uploads.length && (n < 2 || (performance.now() < tEnd && bytes < (4 << 20)))) {
      const [c, r, ver] = this.uploads.shift();
      if (c.ver !== ver || !this.needed.has(c)) continue;
      this.apply(c, r); c.meshVer = ver; n++; changed = true; bytes += r ? r.I.byteLength : 0;
    }
    tick('up');
    if (changed || this.dirtyVis || this.urgent || now - (this.lastVis || 0) > 200) { this.computeVisible(); this.lastVis = now; this.dirtyVis = false; this.urgent = false; }
    tick('vis');
    // statistiky (po 250 ms)
    if (now - this.lastStats > 250) {
      this.lastStats = now;
      let qd = 0; const perL = new Array(LEVELS).fill(0);
      for (const c of this.visible) { qd += c.quads || 0; perL[c.L]++; }
      this.stats.quads = qd; this.stats.perL = perL; this.stats.visible = this.visible.size;
      this.stats.genQ = pool.inflight(); this.stats.meshQ = this.meshQ.size;
      let pend = 0; for (const c of this.needed) if (!this.ready(c) || c.regen || c.busy) pend++;
      this.stats.pending = pend;
    }
    this.stats.drawn = this.terrain.stats.draws; this.stats.calls = this.terrain.stats.calls; this.stats.tris = this.terrain.stats.tris;
    tick('st');
  }
  // je okolí (nejjemnější kreslené úrovně do 3 m) hotové a stojí aspoň hrubá kulisa (všechny kořeny)?
  readyNear() {
    for (const c of this.needed) if (c.L <= this.minL + 1 && !this.ready(c) && this.dist(c, this.selPos) < 3) return false;
    for (const c of this.roots || []) if (!this.ready(c)) return false;
    return this.visible.size > 0;
  }
  // čerstvý počet čekajících (testy, spawn)
  pendingNow() { let pend = 0; for (const c of this.needed) if (!this.ready(c) || c.regen || c.busy) pend++; return pend; }
  dispose() { for (const W of this.lod.levels) for (const c of W.chunks.values()) this.drop(c); }
}
