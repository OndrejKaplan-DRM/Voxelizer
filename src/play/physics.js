// Kolize AABB s voxelovou mřížkou (rozmítnutí po osách) a paprsek DDA. Jednotky: metry; voxel = VS.
import { VS, M_WATER, isSolidType } from '../core/const.js';
import { pal } from '../core/palette.js';

export function solidAt(world, x, y, z) {
  const ix = Math.floor(x / VS), iy = Math.floor(y / VS), iz = Math.floor(z / VS);
  if (!world.loadedAt(ix, iy, iz)) return true;
  const v = world.get(ix, iy, iz);
  return v !== 0 && isSolidType(pal.mat[v]);
}
export function waterAt(world, x, y, z) {
  const v = world.get(Math.floor(x / VS), Math.floor(y / VS), Math.floor(z / VS));
  return v !== 0 && pal.mat[v] === M_WATER;
}
// překrývá box [min,max] nějaký pevný voxel?
export function boxHits(world, x0, y0, z0, x1, y1, z1) {
  const e = 1e-4;
  const ax = Math.floor((x0 + e) / VS), bx = Math.floor((x1 - e) / VS);
  const ay = Math.floor((y0 + e) / VS), by = Math.floor((y1 - e) / VS);
  const az = Math.floor((z0 + e) / VS), bz = Math.floor((z1 - e) / VS);
  for (let y = ay; y <= by; y++) for (let z = az; z <= bz; z++) for (let x = ax; x <= bx; x++) {
    if (!world.loadedAt(x, y, z)) return true;
    const v = world.get(x, y, z);
    if (v && isSolidType(pal.mat[v])) return true;
  }
  return false;
}

// posune těleso {p (střed paty), hw, h} o d po ose; vrátí skutečný posun a příznak kolize
export function moveAxis(world, b, axis, d) {
  if (!d) return false;
  const p = b.p;
  const box = () => [p.x - b.hw, p.y, p.z - b.hw, p.x + b.hw, p.y + b.h, p.z + b.hw];
  const k = axis === 0 ? 'x' : axis === 1 ? 'y' : 'z';
  p[k] += d;
  const bb = box();
  if (!boxHits(world, ...bb)) return false;
  // vrátit těsně k hraně voxelu
  if (d > 0) {
    const edge = axis === 1 ? p.y + b.h : p[k] + b.hw;
    const lim = Math.floor(edge / VS) * VS;
    p[k] -= edge - lim + 1e-4;
  } else {
    const edge = axis === 1 ? p.y : p[k] - b.hw;
    const lim = (Math.floor(edge / VS) + 1) * VS;
    p[k] += lim - edge + 1e-4;
  }
  if (boxHits(world, ...box())) p[k] -= d > 0 ? 0 : 0; // necháme; další krok rozřeší
  return true;
}

// DDA paprsek ve voxelech; vrací {x,y,z, nx,ny,nz, v, dist} nebo null
export function raycast(world, o, dir, maxDist, test) {
  let x = Math.floor(o.x / VS), y = Math.floor(o.y / VS), z = Math.floor(o.z / VS);
  const sx = Math.sign(dir.x), sy = Math.sign(dir.y), sz = Math.sign(dir.z);
  const ox = o.x / VS, oy = o.y / VS, oz = o.z / VS;
  const tdx = sx ? Math.abs(1 / dir.x) : Infinity, tdy = sy ? Math.abs(1 / dir.y) : Infinity, tdz = sz ? Math.abs(1 / dir.z) : Infinity;
  let tx = sx ? ((sx > 0 ? x + 1 - ox : ox - x) * tdx) : Infinity;
  let ty = sy ? ((sy > 0 ? y + 1 - oy : oy - y) * tdy) : Infinity;
  let tz = sz ? ((sz > 0 ? z + 1 - oz : oz - z) * tdz) : Infinity;
  let nx = 0, ny = 0, nz = 0, t = 0;
  const max = maxDist / VS;
  test = test || ((v) => v !== 0 && pal.mat[v] !== M_WATER);
  for (let i = 0; i < 512 && t <= max; i++) {
    const v = world.get(x, y, z);
    if (test(v)) return { x, y, z, nx, ny, nz, v, dist: t * VS };
    if (tx < ty && tx < tz) { x += sx; t = tx; tx += tdx; nx = -sx; ny = 0; nz = 0; }
    else if (ty < tz) { y += sy; t = ty; ty += tdy; nx = 0; ny = -sy; nz = 0; }
    else { z += sz; t = tz; tz += tdz; nx = 0; ny = 0; nz = -sz; }
  }
  return null;
}
