// Svět s úrovněmi detailu: levels[L] = VoxelWorld s voxelem VS·2^L. Úpravy se dělají v L0 a postupně podvzorkují do všech
// hrubších úrovní (L z L−1, většina z 8 buněk). Změněné buňky hrubších úrovní se drží jako „záplaty“, aby se po
// přegenerování vzdáleného chunku vrátily (a ukládají se se světem).
import { CS, CS2, CS3, LEVELS, PHYS_L, lvlSize, ckey, ckeyX, ckeyY, ckeyZ, M_WATER, isSolidType } from './const.js';
import { VoxelWorld } from './world.js';
import { pal } from './palette.js';
import { opBox, opNear, applyOps, blastStructures } from '../world/gen.js';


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
    this.patch = []; for (let L = 0; L < LEVELS; L++) this.patch.push(new Map());   // L → ckey → Map(index → hodnota)
    this._cc = new Array(LEVELS).fill(null);
    this.ops = [];   // tvarové operace (krátery) – generátor je aplikuje ve všech úrovních
    this.box = null;   // obálka neprojevených úprav v L0 [x0,y0,z0,x1,y1,z1]
  }
  get edits() { return this.L0.edits; }
  // operace zasahující do chunku (obálka v metrech)
  opsFor(c) {
    if (!this.ops.length) return null;
    const sz = CS * lvlSize(c.L), x0 = c.cx * sz, y0 = c.cy * sz, z0 = c.cz * sz, out = [];
    for (const o of this.ops) { const b = opBox(o); if (x0 > b[3] || x0 + sz < b[0] || y0 > b[4] || y0 + sz < b[1] || z0 > b[5] || z0 + sz < b[2]) continue; out.push(o); }
    return out.length ? out : null;
  }
  // nová operace: upravené chunky L0 se přepočítají hned, záplaty v dosahu zahodit, ostatní chunky všech úrovní přegenerovat
  // po načtení uložených operací: už vygenerované chunky (ne upravené) se vygenerují znovu
  // chunk v obálce výbuchu: podzemní plné mimo kráter a vzduch bez země pod sebou se nepřegenerovávají (ušetří ~60 % práce)
  needsRegen(W, c, o, sz) {
    if (c.data) return true;
    if (c.uni !== 0) return opNear(o, c.cx * sz, c.cz * sz, sz);
    const n = W.chunks.get(ckey(c.cx, c.cy - 1, c.cz));
    return !!(n && (n.data || n.uni !== 0));
  }
  markRegen(o) {
    const b = opBox(o);
    for (let L = 0; L < LEVELS; L++) {
      const W = this.levels[L], sz = CS * lvlSize(L);
      for (const c of W.chunks.values()) if (c.state === 2 && !c.edited && (c.cx + 1) * sz > b[0] && c.cx * sz < b[3] && (c.cy + 1) * sz > b[1] && c.cy * sz < b[4] && (c.cz + 1) * sz > b[2] && c.cz * sz < b[5] && this.needsRegen(W, c, o, sz)) c.regen = true;
    }
  }
  // nový výbuch: chunky všech úrovní v obálce se přegenerují (staré zůstanou vidět, dokud nedorazí nová), záplaty v dosahu
  // se zahodí, upravené chunky L0 se přepočítají hned (kráter + stavby podle pevnosti). Prochází jen existující chunky.
  addOp(o, world, seed, strengthOf, debris) {
    this.ops.push(o);
    const b = opBox(o), touched = [];
    const hit = (cx, cy, cz, sz) => (cx + 1) * sz > b[0] && cx * sz < b[3] && (cy + 1) * sz > b[1] && cy * sz < b[4] && (cz + 1) * sz > b[2] && cz * sz < b[5];
    for (let L = 0; L < LEVELS; L++) {
      const W = this.levels[L], sz = CS * lvlSize(L);
      if (L > 0) for (const k of [...this.patch[L].keys()]) if (hit(ckeyX(k), ckeyY(k), ckeyZ(k), sz)) this.patch[L].delete(k);
      for (const c of W.chunks.values()) if (c.state === 2 && !c.edited && hit(c.cx, c.cy, c.cz, sz) && this.needsRegen(W, c, o, sz)) c.regen = true;
      if (L === 0) for (const e of W.edits.values()) {
        if (!hit(e.cx, e.cy, e.cz, sz)) continue;
        if (!e.data) { e.data = new Uint16Array(CS3); if (e.uni) e.data.fill(e.uni); }
        const ox = e.cx * sz, oy = e.cy * sz, oz = e.cz * sz;
        let n = applyOps(e.data, world, seed, lvlSize(0), ox, oy, oz, [o]);
        if (strengthOf) n += blastStructures(e.data, world, seed, lvlSize(0), ox, oy, oz, o, strengthOf, debris);
        if (n) { e.ver++; W.dirty(e); touched.push(e); }
      }
    }
    return touched;
  }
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
  // úroveň, ze které by sample() vzal hodnotu (nejjemnější načtená v místě); -1 = nic načteno
  levelAt(x, y, z) {
    for (let L = 0; L < LEVELS; L++) {
      const W = this.levels[L], cy = Math.floor((y >> L) / CS);
      if (cy < W.cyMin || cy > W.cyMax) return L;
      const c = W.chunks.get(ckey(Math.floor((x >> L) / CS), cy, Math.floor((z >> L) / CS)));
      if (c && c.state === 2) return L;
    }
    return -1;
  }
  // kolizní vzorek v souřadnicích úrovně PHYS_L
  // (když jemná úroveň v místě není načtená, ale je tam upravený chunk L0, vezme se z něj – úpravy pak platí i daleko od kamery)
  sampleP(x, y, z) {
    const v = this.cell(PHYS_L, x, y, z); if (v >= 0) return v;
    if (this.L0.edits.size) {
      const s = 1 << PHYS_L, X = x * s, Y = y * s, Z = z * s;
      const e = this.L0.edits.get(ckey(Math.floor(X / CS), Math.floor(Y / CS), Math.floor(Z / CS)));
      if (e && e.data) {
        const bx = X - e.cx * CS, by = Y - e.cy * CS, bz = Z - e.cz * CS; let best = 0, n = 0;
        for (let k = 0; k < s; k++) for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) { const q = e.data[(bx + i) + (by + j) * CS + (bz + k) * CS2]; if (q && pal.mat[q] !== M_WATER) { n++; best = q; } else if (q && !best) best = q; }
        return n * 2 >= s * s * s ? best : (best && pal.mat[best] === M_WATER ? best : 0);
      }
    }
    return this.sampleFrom(PHYS_L + 1, x >> 1, y >> 1, z >> 1);
  }
  // hodnota z úrovně L (souřadnice úrovně L) nebo hrubší; -1 = nic
  sampleFrom(L, x, y, z) {
    for (; L < LEVELS; L++) {
      const v = this.cell(L, x, y, z); if (v >= 0) return v;
      x >>= 1; y >>= 1; z >>= 1;
    }
    return -1;
  }
  // chunk L0 připravený k zápisu (nenačtený se vygeneruje synchronně, jinak by úprava vznikla ve „vzduchu“)
  chunk0(cx, cy, cz) {
    const W = this.L0; if (cy < W.cyMin || cy > W.cyMax) return null;
    const c = W.ensure(cx, cy, cz);
    if (c.state !== 2) {
      if (!this.gen) return null;
      const g = this.gen(0, cx, cy, cz); c.data = g.data || null; c.uni = g.uni || 0; c.state = 2; c.ver++;
    }
    return c;
  }
  grow(x0, y0, z0, x1, y1, z1) {
    const b = this.box;
    if (!b) this.box = [x0, y0, z0, x1, y1, z1];
    else { b[0] = Math.min(b[0], x0); b[1] = Math.min(b[1], y0); b[2] = Math.min(b[2], z0); b[3] = Math.max(b[3], x1); b[4] = Math.max(b[4], y1); b[5] = Math.max(b[5], z1); }
  }
  // hromadná úprava kvádru L0 [x0..x1] (včetně): fn(x,y,z,stará) → nová hodnota, nebo undefined = beze změny.
  // Zapisuje přímo do polí chunků; vrací { n, touched:Set chunků L0 }.
  region(x0, y0, z0, x1, y1, z1, fn) {
    const W = this.L0, touched = new Set(); let n = 0;
    const c0x = Math.floor(x0 / CS), c1x = Math.floor(x1 / CS), c0y = Math.floor(y0 / CS), c1y = Math.floor(y1 / CS), c0z = Math.floor(z0 / CS), c1z = Math.floor(z1 / CS);
    for (let cz = c0z; cz <= c1z; cz++) for (let cy = c0y; cy <= c1y; cy++) for (let cx = c0x; cx <= c1x; cx++) {
      const c = this.chunk0(cx, cy, cz); if (!c) continue;
      const bx = cx * CS, by = cy * CS, bz = cz * CS;
      const ax = Math.max(x0, bx) - bx, ex = Math.min(x1, bx + CS - 1) - bx, ay = Math.max(y0, by) - by, ey = Math.min(y1, by + CS - 1) - by, az = Math.max(z0, bz) - bz, ez = Math.min(z1, bz + CS - 1) - bz;
      let d = c.data, m = 0;
      for (let z = az; z <= ez; z++) for (let y = ay; y <= ey; y++) for (let x = ax; x <= ex; x++) {
        const i = x + y * CS + z * CS2, old = d ? d[i] : c.uni;
        const v = fn(bx + x, by + y, bz + z, old);
        if (v === undefined || v === old) continue;
        if (!d) { d = c.data = new Uint16Array(CS3); if (c.uni) d.fill(c.uni); }
        d[i] = v; m++;
      }
      if (!m) continue;
      n += m; c.ver++; c.edited = true; W.edits.set(c.key, c); touched.add(c); W.dirty(c);
      // sousedé na hranách
      if (ax === 0) W.dirtyAt(cx - 1, cy, cz); if (ex === CS - 1) W.dirtyAt(cx + 1, cy, cz);
      if (ay === 0) W.dirtyAt(cx, cy - 1, cz); if (ey === CS - 1) W.dirtyAt(cx, cy + 1, cz);
      if (az === 0) W.dirtyAt(cx, cy, cz - 1); if (ez === CS - 1) W.dirtyAt(cx, cy, cz + 1);
    }
    if (n) this.grow(x0, y0, z0, x1, y1, z1);
    return { n, touched };
  }
  set0(x, y, z, v) { return this.region(x, y, z, x, y, z, () => v).n > 0; }
  // hodnota buňky úrovně L (souřadnice L) z načtených dat úrovně L; -1 = nenačteno
  cell(L, X, Y, Z) {
    const W = this.levels[L], cy = Math.floor(Y / CS);
    if (cy < W.cyMin) return W.below; if (cy > W.cyMax) return 0;
    const cx = Math.floor(X / CS), cz = Math.floor(Z / CS);
    let c = this._cc[L];
    if (!c || c.cx !== cx || c.cy !== cy || c.cz !== cz || c.dead) { c = W.chunks.get(ckey(cx, cy, cz)); this._cc[L] = c; }
    if (!c || c.state !== 2) return -1;
    return c.data ? c.data[(X - cx * CS) + (Y - cy * CS) * CS + (Z - cz * CS) * CS2] : c.uni;
  }
  // po dávce úprav: přepočítat obálku úprav postupně ve všech hrubších úrovních (L z L−1)
  flush() {
    const b = this.box; if (!b) return; this.box = null;
    let [x0, y0, z0, x1, y1, z1] = b;
    // hodnoty předchozí úrovně v obálce drží husté pole (−1 = neznámá): děti uvnitř obálky se čtou z něj (bez Map),
    // děti na okraji z načteného chunku nebo dopočtem (cellF); chunk a jeho záplata se drží pro běh buněk v jednom chunku
    let prev = null;
    for (let L = 1; L < LEVELS; L++) {
      const qx = x0, qy = y0, qz = z0, qnx = x1 - x0 + 1, qny = y1 - y0 + 1, qnz = z1 - z0 + 1;
      x0 >>= 1; y0 >>= 1; z0 >>= 1; x1 >>= 1; y1 >>= 1; z1 >>= 1;
      const W = this.levels[L], P = this.patch[L], nx = x1 - x0 + 1, ny = y1 - y0 + 1, nz = z1 - z0 + 1;
      const pv = prev, cur = nx * ny * nz <= 1 << 22 ? new Int32Array(nx * ny * nz) : null;   // obří úprava: bez pole (paměť)
      const get = (X, Y, Z) => {
        if (pv) { const ix = X - qx, iy = Y - qy, iz = Z - qz; if (ix >= 0 && iy >= 0 && iz >= 0 && ix < qnx && iy < qny && iz < qnz) { const v = pv[ix + (iy + iz * qny) * qnx]; if (v >= 0) return v; } }
        return this.cellF(L - 1, X, Y, Z);
      };
      let lk = null, lc = null, lm = null;
      for (let Z = z0, n = 0; Z <= z1; Z++) for (let Y = y0; Y <= y1; Y++) for (let X = x0; X <= x1; X++, n++) {
        const v = this.down(L, X, Y, Z, get); if (cur) cur[n] = v; if (v < 0) continue;
        const cx = Math.floor(X / CS), cy = Math.floor(Y / CS), cz = Math.floor(Z / CS), k = ckey(cx, cy, cz);
        if (k !== lk) { lk = k; lc = W.chunks.get(k); lm = null; }
        const i = (X - cx * CS) + (Y - cy * CS) * CS + (Z - cz * CS) * CS2;
        if (lc && lc.state === 2) { const old = lc.data ? lc.data[i] : lc.uni; if (old === v) continue; W.set(X, Y, Z, v, true); lc.edited = false; W.edits.delete(lc.key); }
        if (!lm) { lm = P.get(k); if (!lm) P.set(k, lm = new Map()); }
        lm.set(i, v);
      }
      prev = cur;
    }
  }
  // hodnota buňky úrovně L pro přepočet úprav: načtený chunk; jinak záplata z tohoto přepočtu; jinak z 8 buněk úrovně L−1,
  // a na L0 z upraveného nebo nově vygenerovaného chunku. Od 0.9.0 se kreslí nejjemněji L2/L3 a L1 se nenačítá – úprava
  // se dřív zastavila na L1 a kreslená úroveň ji neviděla: postavené kostky po přepočtu streamování zmizely (oprava 0.10.0)
  cellF(L, X, Y, Z) {
    const v = this.cell(L, X, Y, Z); if (v >= 0) return v;
    const cx = Math.floor(X / CS), cy = Math.floor(Y / CS), cz = Math.floor(Z / CS), i = (X - cx * CS) + (Y - cy * CS) * CS + (Z - cz * CS) * CS2;
    if (L === 0) { const c = this.chunk0(cx, cy, cz); return !c ? -1 : c.data ? c.data[i] : c.uni; }
    const m = this.patch[L].get(ckey(cx, cy, cz)); if (m && m.has(i)) return m.get(i);
    // L1–L2: dopočet z 8 / 64 buněk L0 je levnější než generovat celý chunk (malé kopání u hráče); od L3 výš naopak
    if (L >= 3) { const c = this.chunkL(L, cx, cy, cz); if (c) return c.data ? c.data[i] : c.uni; }
    return this.down(L, X, Y, Z);
  }
  // chunk úrovně L ≥ 3 pro okraj přepočtu, když ho streamování nemá: vygenerovat hned (se záplatami) – levnější než
  // dopočet z L0 (u úpravy 25 m od hráče 2× rychlejší); chunk, který se právě generuje ve workeru, se nechá být
  chunkL(L, cx, cy, cz) {
    const W = this.levels[L]; if (cy < W.cyMin || cy > W.cyMax || !this.gen) return null;
    let c = W.chunks.get(ckey(cx, cy, cz)); if (c) return c.state === 2 ? c : null;
    c = W.ensure(cx, cy, cz); const g = this.gen(L, cx, cy, cz); c.data = g.data || null; c.uni = g.uni || 0; c.state = 2; c.ver++; this.overlay(c);
    return c;
  }
  // zástupná hodnota buňky úrovně L z 8 buněk úrovně L−1 (většina pevných / voda / vzduch); -1 = data nejsou
  down(L, X, Y, Z, get) {
    let solid = 0, water = 0, best = 0, bn = 0; const seen = [];
    for (let k = 0; k < 2; k++) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const v = get ? get(X * 2 + i, Y * 2 + j, Z * 2 + k) : this.cellF(L - 1, X * 2 + i, Y * 2 + j, Z * 2 + k);
      if (v < 0) return -1;
      if (!v) continue;
      if (pal.mat[v] === M_WATER) { water++; continue; }
      solid++; let f = 0; for (const s of seen) if (s[0] === v) { s[1]++; f = s[1]; break; } if (!f) { seen.push([v, 1]); f = 1; }
      if (f > bn) { bn = f; best = v; }
    }
    if (solid >= 4) return best;
    if (solid + water >= 4 && water) return waterOf();
    return 0;
  }
  // po vygenerování chunku úrovně L ≥ 1: vrátit do něj záplaty úprav
  overlay(c) {
    if (c.L === 0) return;
    const m = this.patch[c.L].get(c.key); if (!m) return;
    if (!c.data) { c.data = new Uint16Array(CS3); if (c.uni) c.data.fill(c.uni); }
    for (const [i, v] of m) c.data[i] = v;
  }
  // uložení / obnova záplat: [[L, key, [index*65536+hodnota, …]], …]
  patchList() { const out = []; for (let L = 1; L < LEVELS; L++) for (const [k, m] of this.patch[L]) { const a = []; for (const [i, v] of m) a.push(i * 65536 + v); out.push([L, k, a]); } return out; }
  patchLoad(list, remap) {
    for (const [L, k, a] of list || []) { if (!this.patch[L]) continue; const m = new Map(); for (const q of a) { let v = q % 65536; if (remap && v < remap.length) v = remap[v]; m.set(Math.floor(q / 65536), v); } this.patch[L].set(k, m); }
  }
}
let _w = 0;
function waterOf() { if (_w) return _w; for (let i = 1; i < pal.n; i++) if (pal.mat[i] === M_WATER) { _w = i; break; } return _w; }
void isSolidType; void CS3;
