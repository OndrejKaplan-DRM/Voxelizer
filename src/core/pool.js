import { fillInterior } from './padfill.js';
// Fond workerů. Zdroj workeru je vložený do bundlu jako text (__WORKER_SRC__) → Blob URL.
// Když Worker nejde vytvořit (CSP), úlohy běží na hlavním vlákně po malých dávkách.
import { genChunk, fuelMap } from '../world/gen.js';
import { meshChunk } from './mesher.js';
import { palSnapshot, pal } from './palette.js';

/* global __WORKER_SRC__ */
export class Pool {
  constructor(n) {
    this.workers = []; this.busy = []; this.queue = []; this.cb = new Map(); this.id = 1; this.palVer = -1;
    this.fallback = false; this.stats = { gen: 0, mesh: 0, genMs: 0, meshMs: 0 };
    try {
      const url = URL.createObjectURL(new Blob([__WORKER_SRC__], { type: 'text/javascript' }));
      for (let i = 0; i < n; i++) {
        const w = new Worker(url);
        w.onmessage = (e) => this.done(i, e.data);
        w.onerror = (e) => { console.warn('worker chyba', e.message); };
        this.workers.push(w); this.busy.push(0);
      }
    } catch (e) {
      console.warn('Workery nejdou, jedu na hlavním vlákně:', e.message);
      this.fallback = true;
    }
    this.syncPal();
  }
  get size() { return this.fallback ? 1 : this.workers.length; }
  syncPal() {
    if (this.palVer === pal.ver && this.palN === pal.n) return;
    this.palVer = pal.ver; this.palN = pal.n;
    const s = palSnapshot();
    const mat = new Uint8Array(65536); mat.set(s.mat); const rgb = new Uint8Array(65536 * 3); rgb.set(s.rgb);
    this.MAT = mat; this.RGB = rgb;
    for (const w of this.workers) w.postMessage({ t: 'pal', mat, rgb });
  }
  inflight() { let s = 0; for (const b of this.busy) s += b; return s + (this.fallback ? this.queue.length : 0); }
  run(msg, transfer, cb) {
    this.syncPal();
    msg.id = this.id++; this.cb.set(msg.id, cb);
    if (this.fallback) { this.queue.push(msg); return; }
    // nejméně vytížený worker; úloha s afinitou (svislý stoh chunků) jde do „svého“ workeru, ať sdílí mezipaměť sloupců
    let bi = 0; for (let i = 1; i < this.busy.length; i++) if (this.busy[i] < this.busy[bi]) bi = i;
    if (msg.aff != null) { const a = msg.aff % this.busy.length; if (this.busy[a] <= this.busy[bi] + 3) bi = a; }
    this.busy[bi]++;
    this.workers[bi].postMessage(msg, transfer || []);
  }
  // fallback: zpracovat úlohy na hlavním vlákně v rozpočtu ms
  pump(budgetMs = 6) {
    if (!this.fallback) return;
    const t0 = performance.now();
    while (this.queue.length && performance.now() - t0 < budgetMs) {
      const m = this.queue.shift(); const t1 = performance.now();
      let r;
      if (m.t === 'gen') { const g = genChunk(m.world, m.seed, m.L, m.cx, m.cy, m.cz, m.ops); r = { t: 'gen', id: m.id, key: m.key, data: g.data || null, uni: g.uni || 0 }; }
      else if (m.t === 'fuel') r = { t: 'fuel', id: m.id, r: fuelMap(m.world, m.seed, m.x0, m.z0, m.n, m.cell) };
      else { if (m.inner) fillInterior(m.P, m.D, m.uni); r = { t: 'mesh', id: m.id, key: m.key, ver: m.ver, r: meshChunk(m.P, this.MAT, this.RGB, !!m.inter), P: m.P }; }
      r.ms = performance.now() - t1;
      this.done(-1, r);
    }
  }
  done(i, d) {
    if (i >= 0) this.busy[i]--;
    if (d.t === 'gen') { this.stats.gen++; this.stats.genMs += d.ms || 0; } else if (d.t === 'mesh') { this.stats.mesh++; this.stats.meshMs += d.ms || 0; }
    const cb = this.cb.get(d.id); this.cb.delete(d.id);
    if (cb) cb(d);
  }
}
