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
  padded(c, out) {
    out = out || new Uint16Array(PN3);
    const d = c.data;
    if (d) {
      for (let z = 0; z < CS; z++) for (let y = 0; y < CS; y++) {
        const s = y * CS + z * CS2, t = 1 + (y + 1) * PN + (z + 1) * PN2;
        out.set(d.subarray(s, s + CS), t);
      }
    } else out.fill(c.uni);
    const ox = c.cx * CS, oy = c.cy * CS, oz = c.cz * CS;
    const g = (x, y, z) => {
      const X = ox + x, Y = oy + y, Z = oz + z, cy = Math.floor(Y / CS);
      if (cy < this.cyMin) return this.below;
      if (cy > this.cyMax) return 0;
      const ncx = Math.floor(X / CS), ncz = Math.floor(Z / CS);
      const n = this.chunks.get(ckey(ncx, cy, ncz));
      if (n && n.state === 2) return n.data ? n.data[(X - ncx * CS) + (Y - cy * CS) * CS + (Z - ncz * CS) * CS2] : n.uni;
      // nenačtený soused: vodorovně vzduch (sukně), svisle hrubší úroveň (fallback), jinak kopie vlastního okraje
      const side = ncx !== c.cx || ncz !== c.cz;
      if (side && this.sideAir) {
        // voda na okraji: bez svislé stěny (jinak je přes průhlednou hladinu vidět „sukně“)
        const lx = Math.min(CS - 1, Math.max(0, x)), ly = Math.min(CS - 1, Math.max(0, y)), lz = Math.min(CS - 1, Math.max(0, z));
        const own = d ? d[lx + ly * CS + lz * CS2] : c.uni;
        return own && this.isWater && this.isWater(own) ? own : 0;
      }
      if (this.fallback) { const f = this.fallback(X, Y, Z); if (f >= 0) return f; }
      const lx = Math.min(CS - 1, Math.max(0, x)), ly = Math.min(CS - 1, Math.max(0, y)), lz = Math.min(CS - 1, Math.max(0, z));
      return d ? d[lx + ly * CS + lz * CS2] : c.uni;
    };
    for (let z = -1; z <= CS; z++) for (let y = -1; y <= CS; y++) {
      const inYZ = z >= 0 && z < CS && y >= 0 && y < CS;
      const row = (y + 1) * PN + (z + 1) * PN2;
      if (inYZ) { out[row] = g(-1, y, z); out[row + PN - 1] = g(CS, y, z); }
      else for (let x = -1; x <= CS; x++) out[row + x + 1] = g(x, y, z);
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
