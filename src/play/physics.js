// Kolize AABB s voxelovou mřížkou (rozmítnutí po osách, kontrola jen vrstvy, do které se těleso posouvá) a paprsek DDA.
// Jednotky: metry; kolize v buňkách PS (úroveň PHYS_L). Svět W musí mít sampleP(x,y,z) → hodnota, nebo -1 (nenačteno = pevné).
import { VS, PHYS_L, setPhysL, lvlSize, M_WATER, isSolidType } from '../core/const.js';
export let PS = lvlSize(PHYS_L);   // kolizní buňka (4 cm v předvolbě T460, 2 cm v „kinu“) – živá vazba, mění ji setPhysLevel
export function setPhysLevel(L) { setPhysL(L); PS = lvlSize(L); }
import { pal } from '../core/palette.js';

const solidV = (v) => v < 0 || (v !== 0 && isSolidType(pal.mat[v]));
// pevné kvádry mimo voxely (chaty v Ohnivé linii): [x0, y0, z0, x1, y1, z1] v metrech
export const EXTRA = [];
// HOOK.solid(x0,y0,z0,x1,y1,z1): další pevná tělesa s vlastní mřížkou (překážky v Honu – stovky kvádrů, dotaz O(1) po buňkách)
export const HOOK = { solid: null };
const inExtra = (x0, y0, z0, x1, y1, z1) => { for (const b of EXTRA) if (x1 > b[0] && x0 < b[3] && y1 > b[1] && y0 < b[4] && z1 > b[2] && z0 < b[5]) return true; return !!(HOOK.solid && HOOK.solid(x0, y0, z0, x1, y1, z1)); };
export function solidAt(W, x, y, z) { return solidV(W.sampleP(Math.floor(x / PS), Math.floor(y / PS), Math.floor(z / PS))) || ((EXTRA.length > 0 || HOOK.solid) && inExtra(x, y, z, x, y, z)); }
export function waterAt(W, x, y, z) { const v = W.sampleP(Math.floor(x / PS), Math.floor(y / PS), Math.floor(z / PS)); return v > 0 && pal.mat[v] === M_WATER; }
export function boxHits(W, x0, y0, z0, x1, y1, z1) {
  const e = 1e-4;
  const ax = Math.floor((x0 + e) / PS), bx = Math.floor((x1 - e) / PS);
  const ay = Math.floor((y0 + e) / PS), by = Math.floor((y1 - e) / PS);
  const az = Math.floor((z0 + e) / PS), bz = Math.floor((z1 - e) / PS);
  for (let y = ay; y <= by; y++) for (let z = az; z <= bz; z++) for (let x = ax; x <= bx; x++) if (solidV(W.sampleP(x, y, z))) return true;
  return (EXTRA.length > 0 || !!HOOK.solid) && inExtra(x0, y0, z0, x1, y1, z1);
}
// posune těleso {p (střed paty), hw, h} o d po ose (|d| < PS); kontroluje jen nově zasaženou vrstvu
export function moveAxis(W, b, axis, d) {
  if (!d) return false;
  if (Math.abs(d) > PS * 0.9) { const n = Math.ceil(Math.abs(d) / (PS * 0.9)); for (let i = 0; i < n; i++) if (moveAxis(W, b, axis, d / n)) return true; return false; }
  const p = b.p, k = axis === 0 ? 'x' : axis === 1 ? 'y' : 'z';
  const lo = axis === 1 ? p.y : p[k] - b.hw, hi = axis === 1 ? p.y + b.h : p[k] + b.hw;
  // pás mezi starou a novou hranou
  let s0, s1;
  if (d > 0) { s0 = hi; s1 = hi + d; } else { s0 = lo + d; s1 = lo; }
  const box = [p.x - b.hw, p.y, p.z - b.hw, p.x + b.hw, p.y + b.h, p.z + b.hw];
  box[axis] = s0; box[axis + 3] = s1;
  if (!boxHits(W, ...box)) { p[k] += d; return false; }
  // zarazit těsně u hrany voxelu
  if (d > 0) { const lim = Math.floor((hi + d) / PS) * PS; p[k] += Math.max(0, lim - hi - 1e-4); }
  else { const lim = (Math.floor((lo + d) / PS) + 1) * PS; p[k] -= Math.max(0, lo - lim - 1e-4); }
  return true;
}

// DDA paprsek ve voxelech světa W (get(x,y,z)); vrací {x,y,z, nx,ny,nz, v, dist} nebo null. s = velikost voxelu
export function raycast(W, o, dir, maxDist, test, s = VS) {
  let x = Math.floor(o.x / s), y = Math.floor(o.y / s), z = Math.floor(o.z / s);
  const sx = Math.sign(dir.x), sy = Math.sign(dir.y), sz = Math.sign(dir.z);
  const ox = o.x / s, oy = o.y / s, oz = o.z / s;
  const tdx = sx ? Math.abs(1 / dir.x) : Infinity, tdy = sy ? Math.abs(1 / dir.y) : Infinity, tdz = sz ? Math.abs(1 / dir.z) : Infinity;
  let tx = sx ? ((sx > 0 ? x + 1 - ox : ox - x) * tdx) : Infinity;
  let ty = sy ? ((sy > 0 ? y + 1 - oy : oy - y) * tdy) : Infinity;
  let tz = sz ? ((sz > 0 ? z + 1 - oz : oz - z) * tdz) : Infinity;
  let nx = 0, ny = 0, nz = 0, t = 0;
  const max = maxDist / s;
  test = test || ((v) => v > 0 && pal.mat[v] !== M_WATER);
  for (let i = 0; i < 4096 && t <= max; i++) {
    const v = W.get(x, y, z);
    if (test(v)) return { x, y, z, nx, ny, nz, v, dist: t * s };
    if (tx < ty && tx < tz) { x += sx; t = tx; tx += tdx; nx = -sx; ny = 0; nz = 0; }
    else if (ty < tz) { y += sy; t = ty; ty += tdy; nx = 0; ny = -sy; nz = 0; }
    else { z += sz; t = tz; tz += tdz; nx = 0; ny = 0; nz = -sz; }
  }
  return null;
}
