// Stromy a keře z genomu – sdílí generátor světa (worker) i Dílna.
// put(x, y, z, v, onlyAir) zapisuje voxel; souřadnice ve voxelech, (x0,y0,z0) = pata kmene.
import { B } from '../core/palette.js';
import { rng } from '../core/noise.js';

export const SPECIES = {
  dub:    { trunk: [9, 14], thick: 2, crown: [5, 7], shape: 'blob', leaf: 'listi', wood: 'kmen' },
  buk:    { trunk: [12, 17], thick: 1, crown: [5, 6], shape: 'tall', leaf: 'listi_s', wood: 'jil' },
  topol:  { trunk: [14, 20], thick: 1, crown: [3, 4], shape: 'column', leaf: 'listi_s', wood: 'kmen' },
  jablon: { trunk: [5, 7], thick: 1, crown: [4, 5], shape: 'blob', leaf: 'listi', wood: 'kmen', fruit: 'kvet_r' },
  smrk:   { trunk: [16, 24], thick: 1, crown: [5, 7], shape: 'cone', leaf: 'jehlici', wood: 'kmen' },
  borovice: { trunk: [14, 20], thick: 1, crown: [4, 5], shape: 'pine', leaf: 'jehlici', wood: 'pisek_r' },
  baobab: { trunk: [10, 13], thick: 4, crown: [6, 8], shape: 'flat', leaf: 'listi_s', wood: 'sedlo' },
  ker:    { trunk: [1, 2], thick: 1, crown: [2, 3], shape: 'blob', leaf: 'listi', wood: 'kmen' },
};

const lerp = (a, b, t) => a + (b - a) * t;
function ball(put, cx, cy, cz, r, v, R, holes = 0.12) {
  const ri = Math.ceil(r);
  for (let y = -ri; y <= ri; y++) for (let z = -ri; z <= ri; z++) for (let x = -ri; x <= ri; x++) {
    const d = (x * x + y * y * 1.25 + z * z) / (r * r);
    if (d > 1) continue;
    if (d > 0.6 && R() < holes) continue;
    put(cx + x, cy + y, cz + z, v, true);
  }
}

// var = 0..1 variabilita (sourozenci); seed určuje konkrétního jedince
export function growTree(put, x0, y0, z0, species, seed, variety = 0.35) {
  const S = SPECIES[species] || SPECIES.dub, R = rng(seed);
  const vr = (lo, hi) => Math.round(lerp(lo, hi, 0.5 + (R() - 0.5) * 2 * variety));
  const H = vr(S.trunk[0], S.trunk[1]), CR = vr(S.crown[0], S.crown[1]);
  const wood = B[S.wood], leaf = B[S.leaf];
  const th = S.thick;
  const lean = [(R() - 0.5) * variety * 0.5, (R() - 0.5) * variety * 0.5];
  // kmen
  for (let y = 0; y < H; y++) {
    const ox = Math.round(lean[0] * y), oz = Math.round(lean[1] * y);
    const t = species === 'baobab' ? Math.max(1, Math.round(th * (1 - 0.35 * Math.sin(y / H * Math.PI)))) : th;
    for (let a = 0; a < t; a++) for (let b = 0; b < t; b++) put(x0 + ox + a - (t >> 1), y0 + y, z0 + oz + b - (t >> 1), wood, false);
  }
  const tx = x0 + Math.round(lean[0] * H), tz = z0 + Math.round(lean[1] * H), ty = y0 + H;
  if (S.shape === 'blob' || S.shape === 'tall') {
    const n = 3 + Math.floor(R() * 3);
    ball(put, tx, ty, tz, CR, leaf, R);
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, d = CR * (0.5 + R() * 0.4);
      const by = ty - 1 + Math.round((R() - 0.3) * CR * (S.shape === 'tall' ? 1.6 : 0.8));
      const bx = tx + Math.round(Math.cos(a) * d), bz = tz + Math.round(Math.sin(a) * d);
      // větev
      const steps = Math.ceil(d);
      for (let s = 1; s <= steps; s++) put(Math.round(lerp(tx, bx, s / steps)), Math.round(lerp(ty - 2, by, s / steps)), Math.round(lerp(tz, bz, s / steps)), wood, false);
      ball(put, bx, by, bz, CR * (0.55 + R() * 0.25), leaf, R);
    }
    if (S.fruit) for (let i = 0; i < 6; i++) {
      const a = R() * Math.PI * 2;
      put(tx + Math.round(Math.cos(a) * CR * 0.9), ty - 1 + Math.round(R() * 2), tz + Math.round(Math.sin(a) * CR * 0.9), B[S.fruit], false);
    }
  } else if (S.shape === 'column') {
    for (let y = -Math.round(H * 0.55); y <= CR + 1; y++) {
      const t = (y + H * 0.55) / (H * 0.55 + CR + 1);
      const r = CR * Math.sin(Math.min(1, t * 1.1) * Math.PI) * 0.9 + 0.6;
      ball(put, tx, ty + y, tz, Math.max(1, r), leaf, R, 0.05);
      y += 1;
    }
  } else if (S.shape === 'cone' || S.shape === 'pine') {
    const top = S.shape === 'cone' ? H + 3 : H + 2;
    const start = S.shape === 'cone' ? Math.round(H * 0.25) : Math.round(H * 0.6);
    for (let y = start; y <= top; y++) {
      const t = (y - start) / (top - start);
      let r = CR * (1 - t) + 0.5;
      if (S.shape === 'cone' && (y % 3) === 0) r *= 0.75;
      const ri = Math.ceil(r);
      for (let z = -ri; z <= ri; z++) for (let x = -ri; x <= ri; x++) if (x * x + z * z <= r * r && R() > 0.06) put(x0 + x, y0 + y, z0 + z, leaf, true);
    }
    put(x0, y0 + top + 1, z0, leaf, true);
  } else if (S.shape === 'flat') {
    // baobab: krátké silné větve a plochá koruna
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + R(), d = CR * 0.9;
      const bx = tx + Math.round(Math.cos(a) * d), bz = tz + Math.round(Math.sin(a) * d);
      for (let s = 0; s <= 4; s++) put(Math.round(lerp(tx, bx, s / 4)), ty + Math.round(s * 0.6), Math.round(lerp(tz, bz, s / 4)), wood, false);
      for (let z = -3; z <= 3; z++) for (let x = -3; x <= 3; x++) if (x * x + z * z < 10 && R() > 0.1) { put(bx + x, ty + 3, bz + z, leaf, true); if (x * x + z * z < 5) put(bx + x, ty + 4, bz + z, leaf, true); }
    }
  }
  return { H, CR };
}
