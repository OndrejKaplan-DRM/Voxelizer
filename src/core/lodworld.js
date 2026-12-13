// Svět s úrovněmi detailu: levels[L] = VoxelWorld s voxelem VS·2^L. Úpravy se dělají v L0 a podvzorkují se do L1..L5.
import { CS, CS2, CS3, LEVELS, lvlSize, ckey, M_WATER, isSolidType } from './const.js';
import { VoxelWorld } from './world.js';
import { pal } from './palette.js';

export const OVERLAY_MAX = 5;   // nad touto úrovní pokrývá buňka víc chunků L0 → úpravy se do ní nepromítají

export class LodWorld {
  constructor({ yMin, yMax, below }) {
    this.levels = [];
    for (let L = 0; L < LEVELS; L++) {
      const size = CS * lvlSize(L);
      this.levels.push(new VoxelWorld({ L, cyMin: Math.floor(yMin / size), cyMax: Math.floor(yMax / size), below, sideAir: true }));
    }
    this.L0 = this.levels[0];
    for (let L = 0; L < LEVELS - 1; L++) {
      const up = L + 1;
      this.levels[L].fallback = (x, y, z) => this.sampleFrom(up, x >> 1, y >> 1, z >> 1);
      this.levels[L].isWater = (v) => pal.mat[v] === M_WATER;
    }
    this.levels[LEVELS - 1].isWater = (v) => pal.mat[v] === M_WATER;
    this.yMin = yMin; this.yMax = yMax;
  }
  get edits() { return this.L0.edits; }
  // adaptér pro paprsek: hodnota v L0 souřadnicích z nejjemnější načtené úrovně
  get ray() { return this._ray || (this._ray = { get: (x, y, z) => Math.max(0, this.sample(x, y, z)) }); }
  // hodnota v L0 souřadnicích s návratem k hrubší úrovni, když jemná není načtená; -1 = nic načteno
  sample(x, y, z) {
    for (let L = 0; L < LEVELS; L++) {
      const W = this.levels[L], X = x >> L, Y = y >> L, Z = z >> L;
      const cy = Math.floor(Y / CS);
      if (cy < W.cyMin) return W.below;
      if (cy > W.cyMax) return 0;
      const c = W.chunks.get(ckey(Math.floor(X / CS), cy, Math.floor(Z / CS)));
      if (c && c.state === 2) return c.data ? c.data[(X - c.cx * CS) + (Y - cy * CS) * CS + (Z - c.cz * CS) * CS2] : c.uni;
    }
    return -1;
  }
  // hodnota z úrovně L (souřadnice úrovně L) nebo hrubší; -1 = nic
  sampleFrom(L, x, y, z) {
    for (; L < LEVELS; L++) {
      const W = this.levels[L], cy = Math.floor(y / CS);
      if (cy < W.cyMin) return W.below;
      if (cy > W.cyMax) return 0;
      const c = W.chunks.get(ckey(Math.floor(x / CS), cy, Math.floor(z / CS)));
      if (c && c.state === 2) return c.data ? c.data[(x - c.cx * CS) + (y - cy * CS) * CS + (z - c.cz * CS) * CS2] : c.uni;
      x >>= 1; y >>= 1; z >>= 1;
    }
    return -1;
  }
  // úprava v L0 + promítnutí do hrubších úrovní (jen do načtených chunků)
  set0(x, y, z, v) {
    // nenačtený chunk L0 se nejdřív vygeneruje synchronně (jinak by úprava vznikla ve „vzduchu“)
    if (this.gen) {
      const cx = Math.floor(x / CS), cy = Math.floor(y / CS), cz = Math.floor(z / CS);
      if (cy >= this.L0.cyMin && cy <= this.L0.cyMax) {
        const c = this.L0.ensure(cx, cy, cz);
        if (c.state !== 2) { const g = this.gen(0, cx, cy, cz); c.data = g.data || null; c.uni = g.uni || 0; c.state = 2; c.ver++; c.edited = true; this.L0.edits.set(c.key, c); }
      }
    }
    if (!this.L0.set(x, y, z, v)) return false;
    (this._pend || (this._pend = new Set())).add(`${x >> 1},${y >> 1},${z >> 1}`);
    return true;
  }
  // po dávce úprav: přepočítat dotčené buňky L1..L5
  flush() {
    if (!this._pend || !this._pend.size) return;
    let cells = this._pend; this._pend = null;
    for (let L = 1; L <= OVERLAY_MAX; L++) {
      const next = new Set(), W = this.levels[L];
      for (const k of cells) {
        const [X, Y, Z] = k.split(',').map(Number);
        const v = this.down(L, X, Y, Z);
        if (v >= 0) {
          const c = W.chunk(Math.floor(X / CS), Math.floor(Y / CS), Math.floor(Z / CS));
          if (c && c.state === 2) W.set(X, Y, Z, v);
        }
        next.add(`${X >> 1},${Y >> 1},${Z >> 1}`);
      }
      cells = next;
    }
  }
  // zástupná hodnota buňky úrovně L z dat L0 (většina pevných / voda / vzduch); -1 = L0 data nejsou
  down(L, X, Y, Z) {
    const n = 1 << L, x0 = X << L, y0 = Y << L, z0 = Z << L;
    const W = this.L0, c = W.chunk(Math.floor(x0 / CS), Math.floor(y0 / CS), Math.floor(z0 / CS));
    if (!c || c.state !== 2) return -1;
    if (!c.data) return c.uni;
    const st = Math.max(1, n >> 3);             // u velkých buněk vzorkovat po krocích
    let solid = 0, water = 0, tot = 0; const hist = new Map();
    const bx = x0 - c.cx * CS, by = y0 - c.cy * CS, bz = z0 - c.cz * CS;
    for (let k = 0; k < n; k += st) for (let j = 0; j < n; j += st) for (let i = 0; i < n; i += st) {
      const v = c.data[(bx + i) + (by + j) * CS + (bz + k) * CS2]; tot++;
      if (!v) continue;
      if (pal.mat[v] === M_WATER) { water++; continue; }
      solid++; hist.set(v, (hist.get(v) || 0) + 1);
    }
    if (solid * 2 >= tot) { let best = 0, bn = -1; for (const [v, m] of hist) if (m > bn) { bn = m; best = v; } return best; }
    if ((solid + water) * 2 >= tot && water) return waterOf();
    return 0;
  }
  // po vygenerování hrubého chunku: promítnout do něj úpravy z L0
  overlay(c) {
    const L = c.L; if (L === 0 || L > OVERLAY_MAX || !this.L0.edits.size) return;
    const W = this.levels[L], s = 1 << L;
    const x0 = c.cx * CS * s, x1 = x0 + CS * s, y0 = c.cy * CS * s, y1 = y0 + CS * s, z0 = c.cz * CS * s, z1 = z0 + CS * s;
    for (const e of this.L0.edits.values()) {
      const ex = e.cx * CS, ey = e.cy * CS, ez = e.cz * CS;
      if (ex >= x1 || ex + CS <= x0 || ey >= y1 || ey + CS <= y0 || ez >= z1 || ez + CS <= z0) continue;
      const m = CS >> L;   // buněk na osu z jednoho chunku L0
      for (let k = 0; k < m; k++) for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
        const X = (ex >> L) + i, Y = (ey >> L) + j, Z = (ez >> L) + k;
        const v = this.down(L, X, Y, Z); if (v >= 0) W.set(X, Y, Z, v, false);
      }
    }
  }
}
let _w = 0;
function waterOf() { if (_w) return _w; for (let i = 1; i < pal.n; i++) if (pal.mat[i] === M_WATER) { _w = i; break; } return _w; }
void isSolidType; void CS3;
