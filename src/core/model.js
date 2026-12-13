// Voxelový model (Dílna ↔ knihovna ↔ Svět). Barvy jsou uložené explicitně (hex + typ), ne jako index palety.
import { colorIndex, hexOf, pal } from './palette.js';
import { rle, unrle, put, all, del } from './store.js';

export function modelFromWorld(W, sx, sy, sz, name = 'model') {
  // ořez na skutečné hranice
  let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1, y1 = -1, z1 = -1;
  for (let z = 0; z < sz; z++) for (let y = 0; y < sy; y++) for (let x = 0; x < sx; x++) if (W.get(x, y, z)) {
    if (x < x0) x0 = x; if (y < y0) y0 = y; if (z < z0) z0 = z; if (x > x1) x1 = x; if (y > y1) y1 = y; if (z > z1) z1 = z;
  }
  if (x1 < 0) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1, d = z1 - z0 + 1;
  const cols = [], map = new Map(), data = new Uint16Array(w * h * d);
  let count = 0;
  for (let z = 0; z < d; z++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = W.get(x + x0, y + y0, z + z0); if (!v) continue;
    let li = map.get(v);
    if (!li) { cols.push([hexOf(v), pal.mat[v]]); li = cols.length; map.set(v, li); }
    data[x + y * w + z * w * h] = li; count++;
  }
  return { name, sx: w, sy: h, sz: d, cols, data, count, t: Date.now() };
}
export function modelToJSON(m) { return { name: m.name, sx: m.sx, sy: m.sy, sz: m.sz, cols: m.cols, rle: rle(m.data), count: m.count, t: m.t, id: m.id, vs: m.vs || 0.05 }; }
export function modelFromJSON(j) { return { ...j, data: unrle(j.rle, j.sx * j.sy * j.sz) }; }

// rot = 0..3 (po 90° kolem Y); vrací seznam [x,y,z,v] pro zápis
export function* modelVoxels(m, rot = 0) {
  const idx = m.cols.map(([hex, mat]) => colorIndex(hex, mat));
  for (let z = 0; z < m.sz; z++) for (let y = 0; y < m.sy; y++) for (let x = 0; x < m.sx; x++) {
    const li = m.data[x + y * m.sx + z * m.sx * m.sy]; if (!li) continue;
    let X = x, Z = z;
    if (rot === 1) { X = m.sz - 1 - z; Z = x; } else if (rot === 2) { X = m.sx - 1 - x; Z = m.sz - 1 - z; } else if (rot === 3) { X = z; Z = m.sx - 1 - x; }
    yield [X, y, Z, idx[li - 1]];
  }
}
export function rotatedSize(m, rot) { return rot % 2 ? [m.sz, m.sy, m.sx] : [m.sx, m.sy, m.sz]; }

// knihovna
export const LIB = { list: [], ver: 0 };
export async function libLoad() {
  const a = await all('models');
  LIB.list = a.map(([k, v]) => ({ ...modelFromJSON(v), id: k })).sort((p, q) => q.t - p.t);
  LIB.ver++;
  return LIB.list;
}
export async function libSave(m) {
  m.id = m.id || ('m' + Date.now().toString(36));
  await put('models', m.id, modelToJSON(m));
  await libLoad();
  return m.id;
}
export async function libDelete(id) { await del('models', id); await libLoad(); }
