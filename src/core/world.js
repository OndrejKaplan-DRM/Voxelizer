// Úložiště voxelů jedné úrovně detailu, rozdělené do chunků 32³. Jediný zdroj pravdy; mesh, kolize i fyzika jen čtou.
import { CS, CS2, CS3, PN, PN2, PN3, ckey } from './const.js';

export class Chunk {
  constructor(cx, cy, cz, L = 0) {
    this.cx = cx; this.cy = cy; this.cz = cz; this.L = L; this.key = ckey(cx, cy, cz);
    this.data = null;        // Uint16Array(CS3), nebo null = celý chunk má hodnotu uni (0 = vzduch)
    this.uni = 0;
    this.state = 0;          // 0 nic, 1 generuje se, 2 data hotová
    this.ver = 0;            // verze dat (pro zahození zastaralých meshů)
    this.meshVer = -1;       // verze, ze které je aktuální mesh
    this.meshing = false;
    this.edited = false;
    this.mesh = null; this.water = null;
    this.quads = 0;
  }
  get trivial() { return !this.data; }   // celý stejný → žádný mesh (kromě okrajů)
}

export class VoxelWorld {
  constructor(opts = {}) {
    this.chunks = new Map();
    this.L = opts.L ?? 0;
    this.cyMin = opts.cyMin ?? -1e9; this.cyMax = opts.cyMax ?? 1e9;
    this.below = opts.below ?? 0;              // hodnota voxelů pod spodním chunkem (podloží)
    this.sideAir = !!opts.sideAir;             // nenačtený vodorovný soused = vzduch (sukně mezi úrovněmi)
    this.onDirty = null;                       // (chunk) => void
    this.fallback = null;                      // (x,y,z) v souřadnicích této úrovně → hodnota z hrubší úrovně, -1 = nic
    this.edits = new Map();                    // klíč → upravený chunk (drží data i po uvolnění)
    this._lk = -1; this._lc = null;
  }
  chunk(cx, cy, cz) { return this.chunks.get(ckey(cx, cy, cz)); }
  ensure(cx, cy, cz) {
    const k = ckey(cx, cy, cz); let c = this.chunks.get(k);
    if (!c) { c = this.edits.get(k) || new Chunk(cx, cy, cz, this.L); c.dead = false; this.chunks.set(k, c); }
    return c;
  }
  get(x, y, z) {
    const cx = Math.floor(x / CS), cy = Math.floor(y / CS), cz = Math.floor(z / CS);
    if (cy < this.cyMin) return this.below;
    const k = ckey(cx, cy, cz);
    let c = this._lk === k ? this._lc : (this._lc = this.chunks.get(k), this._lk = k, this._lc);
    if (!c) return 0;
    if (!c.data) return c.uni;
    return c.data[(x - cx * CS) + (y - cy * CS) * CS + (z - cz * CS) * CS2];
  }
  // je chunk načtený (pro fyziku)
  loadedAt(x, y, z) {
    const cy = Math.floor(y / CS);
    if (cy < this.cyMin || cy > this.cyMax) return true;
    const c = this.chunks.get(ckey(Math.floor(x / CS), cy, Math.floor(z / CS)));
    return !!c && c.state === 2;
  }
  set(x, y, z, v, mark = true) {
    const cx = Math.floor(x / CS), cy = Math.floor(y / CS), cz = Math.floor(z / CS);
    if (cy < this.cyMin || cy > this.cyMax) return false;
    const c = this.ensure(cx, cy, cz);
    if (c.state !== 2 && c.state !== 0) return false;
    if (c.state === 0) c.state = 2;
    const lx = x - cx * CS, ly = y - cy * CS, lz = z - cz * CS;
    if (!c.data) { if (v === c.uni) return false; c.data = new Uint16Array(CS3); if (c.uni) c.data.fill(c.uni); }
    const i = lx + ly * CS + lz * CS2;
    if (c.data[i] === v) return false;
    c.data[i] = v; c.ver++;
    if (mark) {
      c.edited = true; this.edits.set(c.key, c);
      this.dirty(c);
      if (lx === 0) this.dirtyAt(cx - 1, cy, cz); if (lx === CS - 1) this.dirtyAt(cx + 1, cy, cz);
      if (ly === 0) this.dirtyAt(cx, cy - 1, cz); if (ly === CS - 1) this.dirtyAt(cx, cy + 1, cz);
      if (lz === 0) this.dirtyAt(cx, cy, cz - 1); if (lz === CS - 1) this.dirtyAt(cx, cy, cz + 1);
    }
    return true;
  }
  dirtyAt(cx, cy, cz) { const c = this.chunk(cx, cy, cz); if (c) { c.ver++; this.dirty(c); } }
  dirty(c) { if (this.onDirty) this.onDirty(c); }

  // vycpaný objem 34³ pro mesher (okraj ze sousedů); out = Uint16Array(PN3)
  // vycpaný blok 34³ pro meshování: vnitřek + jedna vrstva od 26 sousedů (každý soused se hledá jednou, kopíruje se přímo z pole)
  // interior = false: vnitřek se nevyplní (doplní ho worker z kopie dat → méně práce na hlavním vlákně)
  padded(c, out, interior = true) {
    out = out || new Uint16Array(PN3);
    const d = c.data;
    if (!interior) { /* jen okraj */ } else if (d) {
      for (let z = 0; z < CS; z++) for (let y = 0; y < CS; y++) {
        const s = y * CS + z * CS2, t = 1 + (y + 1) * PN + (z + 1) * PN2;
        out.set(d.subarray(s, s + CS), t);
      }
    } else out.fill(c.uni);
    const own = (x, y, z) => (d ? d[x + y * CS + z * CS2] : c.uni);
    // jednolitá hornina (podzemí): nenačtený soused = taky hornina – sukně ani víko by z ní za letu udělaly „krabici“ (0.9.0)
    const solidUni = !d && c.uni && !(this.isWater && this.isWater(c.uni));
    const ox = c.cx * CS, oy = c.cy * CS, oz = c.cz * CS;
    for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy && !dz) continue;
      // rozsah v souřadnicích chunku (−1 nebo 0..31 nebo 32)
      const x0 = dx < 0 ? -1 : dx > 0 ? CS : 0, x1 = dx < 0 ? -1 : dx > 0 ? CS : CS - 1;
      const y0 = dy < 0 ? -1 : dy > 0 ? CS : 0, y1 = dy < 0 ? -1 : dy > 0 ? CS : CS - 1;
      const z0 = dz < 0 ? -1 : dz > 0 ? CS : 0, z1 = dz < 0 ? -1 : dz > 0 ? CS : CS - 1;
      const ncy = c.cy + dy;
      let mode, n = null, fill = 0;
      if (ncy < this.cyMin) { mode = 0; fill = this.below; }
      else if (ncy > this.cyMax) { mode = 0; fill = 0; }
      else {
        n = this.chunks.get(ckey(c.cx + dx, ncy, c.cz + dz));
        if (n && n.state === 2) { mode = n.data ? 1 : 0; fill = n.uni; }
        else if ((dx || dz) && this.sideAir && !solidUni) mode = 2;   // sukně; voda na okraji bez stěny
        else if (this.fallback && !solidUni) mode = 3;              // svisle: hrubší úroveň
        else mode = 4;                                            // kopie vlastního okraje
      }
      const nd = mode === 1 ? n.data : null;
      for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) {
        const row = (y + 1) * PN + (z + 1) * PN2 + 1;
        for (let x = x0; x <= x1; x++) {
          let v;
          if (mode === 0) v = fill;
          else if (mode === 1) v = nd[(x - dx * CS) + (y - dy * CS) * CS + (z - dz * CS) * CS2];
          else {
            const lx = x < 0 ? 0 : x >= CS ? CS - 1 : x, ly = y < 0 ? 0 : y >= CS ? CS - 1 : y, lz = z < 0 ? 0 : z >= CS ? CS - 1 : z;
            if (mode === 2) { const o = own(lx, ly, lz); v = o && this.isWater && this.isWater(o) ? o : 0; }
            else if (mode === 3) { const f = this.fallback(ox + x, oy + y, oz + z); v = f >= 0 ? f : own(lx, ly, lz); }
            else v = own(lx, ly, lz);
          }
          out[row + x] = v;
        }
      }
    }
    return out;
  }
  neighborsReady(c, vertOnly = false) {
    const n = vertOnly ? [[0, 1, 0], [0, -1, 0]] : [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (const [a, b, e] of n) {
      const cy = c.cy + b; if (cy < this.cyMin || cy > this.cyMax) continue;
      const k = this.chunk(c.cx + a, cy, c.cz + e); if (!k || k.state !== 2) return false;
    }
    return true;
  }
}
