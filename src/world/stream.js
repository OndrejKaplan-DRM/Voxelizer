// Streamování světa kolem hráče: generování → data → meshing → GPU. Priority podle vzdálenosti a pohledu.
import * as THREE from 'three';
import { CS, PN3, VS, ckey } from '../core/const.js';
import { meshChunk } from '../core/mesher.js';
import { buildGeometry } from '../render/voxmat.js';

const _v = new THREE.Vector3();
export class Streamer {
  constructor({ world, pool, scene, matO, matT, worldType, seed, radius = 5 }) {
    Object.assign(this, { world, pool, scene, matO, matT, worldType, seed, radius });
    this.group = new THREE.Group(); this.group.name = 'chunky'; scene.add(this.group);
    this.meshQ = new Set();      // chunky čekající na mesh
    this.uploads = [];           // hotové meshe k nahrání na GPU
    this.padBufs = [];
    this.center = [1e9, 0, 1e9];
    this.stats = { loaded: 0, meshed: 0, quads: 0, tris: 0, drawn: 0, genQ: 0, meshQ: 0 };
    world.onDirty = (c) => { if (c.state === 2) this.meshQ.add(c); };
    this.syncMesh = new Set();   // úpravy hráče: přemeshovat hned na hlavním vlákně
  }
  // okamžitý přemesh (kopání/stavění) – žádné zpoždění workeru
  remeshNow(c) {
    if (!c || c.state !== 2) return;
    const P = this.world.padded(c, this.padBufs.pop());
    const r = meshChunk(P, this.pool.MAT, this.pool.RGB);
    this.padBufs.push(P);
    c.meshVer = c.ver; this.meshQ.delete(c);
    this.apply(c, r);
  }
  apply(c, r) {
    for (const k of ['mesh', 'water']) if (c[k]) { this.group.remove(c[k]); c[k].geometry.dispose(); c[k] = null; }
    c.quads = 0;
    if (!r) return;
    const mk = (s, mat, order) => {
      const m = new THREE.Mesh(buildGeometry(s), mat);
      m.position.set(c.cx * CS * VS, c.cy * CS * VS, c.cz * CS * VS); m.scale.setScalar(VS);
      m.matrixAutoUpdate = false; m.updateMatrix(); m.renderOrder = order; m.userData.c = c;
      this.group.add(m); c.quads += s.quads; return m;
    };
    if (r.o) c.mesh = mk(r.o, this.matO, 0);
    if (r.t) c.water = mk(r.t, this.matT, 10);
  }
  dist2(c, px, py, pz) { const dx = c.cx - px, dy = (c.cy - py) * 1.5, dz = c.cz - pz; return dx * dx + dy * dy + dz * dz; }

  update(camera, budget = 3) {
    const W = this.world, pool = this.pool;
    const px = Math.floor(camera.position.x / VS / CS), py = Math.floor(camera.position.y / VS / CS), pz = Math.floor(camera.position.z / VS / CS);
    const R = this.radius;
    camera.getWorldDirection(_v);
    // 1) generování: chybějící chunky v kruhu, nejbližší první (a ve směru pohledu)
    const maxGen = pool.size * 3;
    if (pool.inflight() < maxGen) {
      const cand = [];
      for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
        if (dx * dx + dz * dz > R * R + 1) continue;
        for (let cy = W.cyMin; cy <= W.cyMax; cy++) {
          const k = ckey(px + dx, cy, pz + dz), c = W.chunks.get(k);
          if (c && c.state) continue;
          const dot = (dx * _v.x + dz * _v.z) / (Math.hypot(dx, dz) + 0.01);
          const dy = (cy - py);
          cand.push([dx * dx + dz * dz + dy * dy * 0.6 - dot * 2.5, px + dx, cy, pz + dz]);
        }
      }
      cand.sort((a, b) => a[0] - b[0]);
      for (let i = 0; i < cand.length && pool.inflight() < maxGen; i++) {
        const [, cx, cy, cz] = cand[i];
        const c = W.ensure(cx, cy, cz); c.state = 1;
        pool.run({ t: 'gen', key: c.key, world: this.worldType, seed: this.seed, cx, cy, cz }, null, (d) => {
          if (W.chunks.get(c.key) !== c) return;     // mezitím uvolněn
          if (!c.edited) c.data = d.data;
          c.state = 2; c.ver++; this.stats.loaded++;
          this.meshQ.add(c);
          for (const [a, b, e] of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]) { const n = W.chunk(cx + a, cy + b, cz + e); if (n && n.state === 2 && n.data) this.meshQ.add(n); }
        });
      }
    }
    // 2) meshing: připravené chunky (sousedé načtení), nejbližší první
    if (this.meshQ.size) {
      const ready = [];
      for (const c of this.meshQ) {
        if (!W.chunks.has(c.key)) { this.meshQ.delete(c); continue; }
        if (c.meshing) continue;
        if (!c.data) { this.meshQ.delete(c); this.apply(c, null); c.meshVer = c.ver; continue; }
        if (!W.neighborsReady(c)) continue;
        ready.push(c);
      }
      ready.sort((a, b) => this.dist2(a, px, py, pz) - this.dist2(b, px, py, pz));
      for (const c of ready) {
        if (pool.inflight() >= pool.size * 4) break;
        this.meshQ.delete(c); c.meshing = true;
        const P = W.padded(c, this.padBufs.pop() || new Uint16Array(PN3));
        const ver = c.ver;
        pool.run({ t: 'mesh', key: c.key, ver, P }, [P.buffer], (d) => {
          c.meshing = false;
          if (d.P && d.P.byteLength) this.padBufs.length < 16 && this.padBufs.push(d.P);
          if (!W.chunks.has(c.key)) return;
          if (c.ver !== ver) { this.meshQ.add(c); return; }   // mezitím změněn
          this.uploads.push([c, d.r, ver]);
        });
      }
    }
    pool.pump(6);
    // 3) nahrání na GPU – omezený počet za snímek (bez záškubů)
    let n = 0;
    while (this.uploads.length && n < budget) {
      const [c, r, ver] = this.uploads.shift();
      if (c.ver !== ver || !W.chunks.has(c.key)) continue;
      this.apply(c, r); c.meshVer = ver; this.stats.meshed++; n++;
    }
    // 4) uvolnění vzdálených
    if (px !== this.center[0] || pz !== this.center[2]) {
      this.center = [px, py, pz];
      const R2 = (R + 2) * (R + 2);
      for (const [k, c] of W.chunks) {
        const dx = c.cx - px, dz = c.cz - pz;
        if (dx * dx + dz * dz > R2) {
          this.apply(c, null); this.meshQ.delete(c); c.meshVer = -1;
          if (!c.edited) c.data = null;
          W.chunks.delete(k);
          if (c.state === 1) c.state = 0;
        }
      }
    }
    let q = 0; for (const c of W.chunks.values()) q += c.quads;
    this.stats.quads = q; this.stats.tris = q * 2; this.stats.chunks = W.chunks.size;
    this.stats.genQ = pool.inflight(); this.stats.meshQ = this.meshQ.size;
  }
  // je okolí hráče hotové (pro spawn a testy)
  readyAround(x, y, z, r = 1) {
    const cx = Math.floor(x / VS / CS), cz = Math.floor(z / VS / CS);
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) for (let cy = this.world.cyMin; cy <= this.world.cyMax; cy++) {
      const c = this.world.chunk(cx + dx, cy, cz + dz); if (!c || c.state !== 2) return false;
      if (c.data && c.meshVer !== c.ver) return false;
    }
    return true;
  }
  dispose() {
    for (const c of this.world.chunks.values()) this.apply(c, null);
    this.scene.remove(this.group);
  }
}
