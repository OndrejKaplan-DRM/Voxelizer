// Stromy a keře z genomu v METRECH – rastrují se v libovolném měřítku voxelu (svět každé úrovně detailu i Dílna).
// Strom = seznam primitiv (válce kmene a větví, koule a kužely koruny). raster() je zapíše do voxelů velikosti s.
import { B } from '../core/palette.js';
import { rng, hash3 } from '../core/noise.js';

export const SPECIES = {
  dub:    { trunk: [5, 7.5], r: 0.32, crown: [2.6, 3.6], shape: 'blob', leaf: 'listi', wood: 'kmen' },
  buk:    { trunk: [7, 9], r: 0.24, crown: [2.4, 3.0], shape: 'tall', leaf: 'listi_s', wood: 'jil' },
  topol:  { trunk: [8, 11], r: 0.2, crown: [1.4, 1.9], shape: 'column', leaf: 'listi_s', wood: 'kmen' },
  jablon: { trunk: [2.2, 3.2], r: 0.16, crown: [1.9, 2.5], shape: 'blob', leaf: 'listi', wood: 'kmen', fruit: 'kvet_r' },
  smrk:   { trunk: [9, 13], r: 0.22, crown: [2.4, 3.2], shape: 'cone', leaf: 'jehlici', wood: 'kmen' },
  borovice: { trunk: [8, 11], r: 0.2, crown: [1.8, 2.4], shape: 'pine', leaf: 'jehlici', wood: 'pisek_r' },
  baobab: { trunk: [5, 6.5], r: 1.1, crown: [3.0, 4.0], shape: 'flat', leaf: 'listi_s', wood: 'sedlo' },
  ker:    { trunk: [0.3, 0.6], r: 0.08, crown: [0.6, 1.0], shape: 'blob', leaf: 'listi', wood: 'kmen' },
  briza:  { trunk: [7, 10], r: 0.15, crown: [1.6, 2.2], shape: 'tall', leaf: 'listi_b', wood: 'briza' },
};

const lerp = (a, b, t) => a + (b - a) * t;
// strom jako primitiva; (x0,y0,z0) = pata kmene v metrech
export function treePrims(x0, y0, z0, species, seed, variety = 0.35) {
  const S = SPECIES[species] || SPECIES.dub, R = rng(seed >>> 0);
  const vr = (lo, hi) => lerp(lo, hi, Math.min(1, Math.max(0, 0.5 + (R() - 0.5) * 2 * variety)));
  const H = vr(S.trunk[0], S.trunk[1]), CR = vr(S.crown[0], S.crown[1]), tr = S.r * (0.85 + R() * 0.3);
  const wood = B[S.wood], leaf = B[S.leaf];
  const P = [];
  const lean = [(R() - 0.5) * variety * 0.25, (R() - 0.5) * variety * 0.25];
  const tx = x0 + lean[0] * H, tz = z0 + lean[1] * H, ty = y0 + H;
  const cyl = (ax, ay, az, bx, by, bz, r0, r1, v) => P.push({ t: 0, ax, ay, az, bx, by, bz, r0, r1, v });
  const ball = (x, y, z, r, v, holes = 0.18) => P.push({ t: 1, x, y, z, r, v, holes });
  const cone = (x, y, z, r, h, v) => P.push({ t: 2, x, y, z, r, h, v });
  if (species === 'baobab') cyl(x0, y0, z0, tx, ty, tz, tr * 1.25, tr * 0.7, wood);
  else cyl(x0, y0 - 0.3, z0, tx, ty + (S.shape === 'cone' || S.shape === 'pine' ? CR * 0.8 : 0), tz, tr, tr * 0.55, wood);
  if (S.shape === 'blob' || S.shape === 'tall') {
    ball(tx, ty, tz, CR, leaf);
    const n = 3 + Math.floor(R() * 3);
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, d = CR * (0.55 + R() * 0.35);
      const by = ty - 0.4 + (R() - 0.3) * CR * (S.shape === 'tall' ? 1.3 : 0.7);
      const bx = tx + Math.cos(a) * d, bz = tz + Math.sin(a) * d;
      cyl(tx, ty - CR * 0.6, tz, bx, by, bz, tr * 0.45, tr * 0.25, wood);
      ball(bx, by, bz, CR * (0.55 + R() * 0.25), leaf);
    }
    if (S.fruit) for (let i = 0; i < 9; i++) { const a = R() * Math.PI * 2, e = (R() - 0.5) * 1.2; ball(tx + Math.cos(a) * CR * 0.92, ty + e * CR * 0.6, tz + Math.sin(a) * CR * 0.92, 0.09, B[S.fruit], 0); }
  } else if (S.shape === 'column') {
    const n = 6;
    for (let i = 0; i < n; i++) { const t = i / (n - 1); ball(tx, y0 + H * 0.35 + t * (H * 0.75), tz, CR * Math.sin(0.25 + t * 2.6) * 0.95 + 0.25, leaf, 0.12); }
  } else if (S.shape === 'cone') {
    const base = y0 + H * 0.22, top = ty + CR * 0.9;
    const layers = 5;
    for (let i = 0; i < layers; i++) { const t = i / layers; const y = lerp(base, top, t * 0.85); cone(tx, y, tz, CR * (1 - t * 0.75), (top - base) * 0.45, leaf); }
  } else if (S.shape === 'pine') {
    const base = y0 + H * 0.62;
    ball(tx, base + CR * 0.4, tz, CR, leaf, 0.2); cone(tx, base + CR * 0.6, tz, CR * 0.8, CR * 1.4, leaf);
  } else if (S.shape === 'flat') {
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + R(), d = CR * 0.9;
      const bx = tx + Math.cos(a) * d, bz = tz + Math.sin(a) * d;
      cyl(tx, ty - 0.5, tz, bx, ty + 0.8, bz, tr * 0.35, tr * 0.2, wood);
      P.push({ t: 3, x: bx, y: ty + 1.2, z: bz, r: 1.6, h: 0.6, v: leaf });
    }
  }
  return { P, box: primBox(P), H: H + CR, tr, x0, y0, z0, top: ty };
}
export function primBox(P) {
  let x1 = 1e9, y1 = 1e9, z1 = 1e9, x2 = -1e9, y2 = -1e9, z2 = -1e9;
  for (const p of P) {
    let a, b;
    if (p.t === 0) { const r = Math.max(p.r0, p.r1); a = [Math.min(p.ax, p.bx) - r, Math.min(p.ay, p.by) - r, Math.min(p.az, p.bz) - r]; b = [Math.max(p.ax, p.bx) + r, Math.max(p.ay, p.by) + r, Math.max(p.az, p.bz) + r]; }
    else if (p.t === 1) { a = [p.x - p.r, p.y - p.r, p.z - p.r]; b = [p.x + p.r, p.y + p.r, p.z + p.r]; }
    else if (p.t === 2) { a = [p.x - p.r, p.y, p.z - p.r]; b = [p.x + p.r, p.y + p.h, p.z + p.r]; }
    else if (p.t === 4) { a = [p.x - p.rx, p.y - p.ry, p.z - p.rz]; b = [p.x + p.rx, p.y + p.ry, p.z + p.rz]; }
    else { a = [p.x - p.r, p.y - p.h, p.z - p.r]; b = [p.x + p.r, p.y + p.h, p.z + p.r]; }
    x1 = Math.min(x1, a[0]); y1 = Math.min(y1, a[1]); z1 = Math.min(z1, a[2]); x2 = Math.max(x2, b[0]); y2 = Math.max(y2, b[1]); z2 = Math.max(z2, b[2]);
  }
  return [x1, y1, z1, x2, y2, z2];
}

// rastr: voxely velikosti s, výřez [vx0..vx1) atd. ve voxelech; put(vx,vy,vz,v,onlyAir)
export function rasterTree(T, s, vx0, vy0, vz0, vx1, vy1, vz1, put, seed = 0) {
  const [bx1, by1, bz1, bx2, by2, bz2] = T.box;
  const ax = Math.max(vx0, Math.floor(bx1 / s)), bx = Math.min(vx1 - 1, Math.floor(bx2 / s));
  const ay = Math.max(vy0, Math.floor(by1 / s)), by = Math.min(vy1 - 1, Math.floor(by2 / s));
  const az = Math.max(vz0, Math.floor(bz1 / s)), bz = Math.min(vz1 - 1, Math.floor(bz2 / s));
  if (ax > bx || ay > by || az > bz) return;
  const hs = s * 0.5;
  const clump = Math.max(0.22, s * 1.01);   // díry v koruně po shlucích (ne po jednotlivých voxelech – šetří mesh)
  for (let vz = az; vz <= bz; vz++) for (let vy = ay; vy <= by; vy++) for (let vx = ax; vx <= bx; vx++) {
    const x = (vx + 0.5) * s, y = (vy + 0.5) * s, z = (vz + 0.5) * s;
    let hit = 0, onlyAir = true;
    for (const p of T.P) {
      if (p.t === 0) {
        const dx = p.bx - p.ax, dy = p.by - p.ay, dz = p.bz - p.az, L2 = dx * dx + dy * dy + dz * dz;
        let t = ((x - p.ax) * dx + (y - p.ay) * dy + (z - p.az) * dz) / L2; if (t < 0 || t > 1) continue;
        const qx = p.ax + dx * t - x, qy = p.ay + dy * t - y, qz = p.az + dz * t - z, r = Math.max(p.r0 + (p.r1 - p.r0) * t, hs * 0.9);
        if (qx * qx + qy * qy + qz * qz <= r * r) { hit = p.v; onlyAir = false; break; }
      } else if (p.t === 1) {
        const dx = x - p.x, dy = (y - p.y) * 1.12, dz = z - p.z, d2 = (dx * dx + dy * dy + dz * dz) / (p.r * p.r);
        if (d2 > 1) continue;
        if (d2 > 0.55 && p.holes && hash3(Math.floor(x / clump), Math.floor(y / clump), Math.floor(z / clump), seed) < p.holes) continue;
        hit = p.v;
      } else if (p.t === 2) {
        const t = (y - p.y) / p.h; if (t < 0 || t > 1) continue;
        const r = p.r * (1 - t) + hs, dx = x - p.x, dz = z - p.z;
        if (dx * dx + dz * dz <= r * r && hash3(Math.floor(x / clump), Math.floor(y / clump), Math.floor(z / clump), seed + 1) > 0.08) hit = p.v;
      } else if (p.t === 4) {
        // skála: superelipsoid (p > 2 = plošší stěny) se zubatým povrchem po buňkách 12 cm; mech na vršku
        const ax = Math.abs(x - p.x) / p.rx, ay = Math.abs(y - p.y) / p.ry, az = Math.abs(z - p.z) / p.rz;
        const f = Math.pow(ax, p.p) + Math.pow(ay, p.p) + Math.pow(az, p.p);
        const j = 1 - 0.22 * hash3(Math.floor(x / 0.12), Math.floor(y / 0.12), Math.floor(z / 0.12), seed + 3);
        if (f <= j) { hit = p.moss && y > p.y + p.ry * 0.45 && hash3(Math.floor(x / 0.2), 9, Math.floor(z / 0.2), seed) < p.moss ? B.mech : p.v; onlyAir = false; }
      } else {
        const dx = x - p.x, dz = z - p.z, dy = Math.abs(y - p.y);
        if (dy <= p.h && dx * dx + dz * dz <= p.r * p.r * (1 - dy / (p.h * 1.5))) hit = p.v;
      }
    }
    if (hit) put(vx, vy, vz, hit, onlyAir);
  }
}

// pohodlná funkce pro Dílnu: strom do voxelů velikosti s s patou ve voxelu (cx,cy,cz)
export function growTree(put, cx, cy, cz, species, seed, variety = 0.35, s = 0.01) {
  const T = treePrims((cx + 0.5) * s, cy * s, (cz + 0.5) * s, species, seed, variety);
  const [x1, y1, z1, x2, y2, z2] = T.box;
  rasterTree(T, s, Math.floor(x1 / s), Math.floor(y1 / s), Math.floor(z1 / s), Math.ceil(x2 / s) + 1, Math.ceil(y2 / s) + 1, Math.ceil(z2 / s) + 1, put, seed);
  return T;
}
