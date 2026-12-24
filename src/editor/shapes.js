import { VS } from '../core/const.js';
// Generátory tvarů pro Dílnu. put(x,y,z,v) – souřadnice ve voxelech modelu, (cx,cy,cz) = střed/pata.
import { B, colorIndex } from '../core/palette.js';
import { M_GLASS } from '../core/const.js';
import { growTree, treePrims } from '../world/trees.js';
import { rng } from '../core/noise.js';

export const GENS = {
  krychle: { name: 'Krychle / kvádr', params: { a: 12, b: 12, c: 12, dute: 0 } },
  koule: { name: 'Koule', params: { r: 10, dute: 0 } },
  valec: { name: 'Válec', params: { r: 8, h: 16, dute: 0 } },
  kuzel: { name: 'Kužel', params: { r: 9, h: 18 } },
  torus: { name: 'Torus', params: { R: 12, r: 4 } },
  pyramida: { name: 'Pyramida', params: { a: 20 } },
  strom: { name: 'Strom', params: { druh: 'dub', seme: 1, variabilita: 35 } },
  saturn: { name: 'Saturn (malý)', params: { r: 10, sklon: 20 } },
  kasna: { name: 'Kašna', params: { r: 10 } },
  domek: { name: 'Domek', params: { a: 14, b: 12, patra: 1 } },
};

export function runGen(name, p, put, cx, cy, cz, col) {
  const R = rng((p.seme || 7) * 9973);
  if (name === 'krychle') {
    const a = p.a | 0, b = p.b | 0, c = p.c | 0, x0 = cx - (a >> 1), z0 = cz - (c >> 1);
    for (let y = 0; y < b; y++) for (let z = 0; z < c; z++) for (let x = 0; x < a; x++) {
      if (p.dute && x > 0 && y > 0 && z > 0 && x < a - 1 && y < b - 1 && z < c - 1) continue;
      put(x0 + x, cy + y, z0 + z, col);
    }
  } else if (name === 'koule') {
    const r = +p.r, ri = Math.ceil(r);
    for (let y = -ri; y <= ri; y++) for (let z = -ri; z <= ri; z++) for (let x = -ri; x <= ri; x++) {
      const d = Math.sqrt(x * x + y * y + z * z);
      if (d <= r && (!p.dute || d > r - 1.5)) put(cx + x, cy + ri + y, cz + z, col);
    }
  } else if (name === 'valec') {
    const r = +p.r, ri = Math.ceil(r);
    for (let y = 0; y < p.h; y++) for (let z = -ri; z <= ri; z++) for (let x = -ri; x <= ri; x++) {
      const d = Math.sqrt(x * x + z * z);
      if (d <= r && (!p.dute || d > r - 1.5 || y === 0 || y === p.h - 1)) put(cx + x, cy + y, cz + z, col);
    }
  } else if (name === 'kuzel') {
    for (let y = 0; y < p.h; y++) { const r = p.r * (1 - y / p.h) + 0.3, ri = Math.ceil(r); for (let z = -ri; z <= ri; z++) for (let x = -ri; x <= ri; x++) if (x * x + z * z <= r * r) put(cx + x, cy + y, cz + z, col); }
  } else if (name === 'torus') {
    const Rr = +p.R, r = +p.r, e = Math.ceil(Rr + r);
    for (let y = -Math.ceil(r); y <= Math.ceil(r); y++) for (let z = -e; z <= e; z++) for (let x = -e; x <= e; x++) {
      const q = Math.sqrt(x * x + z * z) - Rr; if (q * q + y * y <= r * r) put(cx + x, cy + Math.ceil(r) + y, cz + z, col);
    }
  } else if (name === 'pyramida') {
    const a = p.a | 0;
    for (let y = 0; y < a / 2; y++) { const h = (a >> 1) - y; for (let z = -h; z < h; z++) for (let x = -h; x < h; x++) put(cx + x, cy + y, cz + z, col); }
  } else if (name === 'strom') {
    // měřítko voxelu tak, aby se strom vešel do mřížky (násobky 5 cm); vrací velikost voxelu modelu
    const N = p._N || 128, vr = (p.variabilita ?? 35) / 100;
    const H = treePrims(0, 0, 0, p.druh, p.seme | 0, vr).H;
    const vs = Math.max(VS, Math.ceil(H / (N * 0.85) / VS) * VS);
    growTree((x, y, z, v, onlyAir) => put(x, y, z, v, onlyAir), cx, cy, cz, p.druh, p.seme | 0, vr, vs);
    return { vs };
  } else if (name === 'saturn') {
    const r = +p.r, ri = Math.ceil(r), tilt = (p.sklon || 0) * Math.PI / 180, ct = Math.cos(tilt), st = Math.sin(tilt);
    const bands = [0xe3c58f, 0xd9b27a, 0xc99b62, 0xeed7a6, 0xb9894f].map((h) => colorIndex(h));
    const oy = cy + Math.ceil(r * 2.3);
    for (let y = -ri; y <= ri; y++) for (let z = -ri; z <= ri; z++) for (let x = -ri; x <= ri; x++) {
      if (x * x + y * y + z * z > r * r) continue;
      const band = bands[Math.abs(Math.floor((y + Math.sin(x * 0.3) * 0.6) / 2.2)) % bands.length];
      put(cx + x, oy + y, cz + z, band);
    }
    const ringC = [0xd8c7a0, 0xbfae8a, 0xe8dcc0, 0x9c8f75].map((h) => colorIndex(h)), e = Math.ceil(r * 2.25);
    for (let z = -e; z <= e; z++) for (let x = -e; x <= e; x++) {
      const d = Math.sqrt(x * x + z * z) / r; if (d < 1.35 || d > 2.25 || (d > 1.85 && d < 1.93)) continue;
      // naklonění prstence kolem osy X
      const y = Math.round(z * st), zz = Math.round(z * ct);
      put(cx + x, oy + y, cz + zz, ringC[Math.floor(d * 6) % ringC.length]);
    }
  } else if (name === 'kasna') {
    const r = +p.r, ri = Math.ceil(r), stone = B.mramor, water = B.voda;
    for (let z = -ri; z <= ri; z++) for (let x = -ri; x <= ri; x++) {
      const d = Math.sqrt(x * x + z * z); if (d > r) continue;
      put(cx + x, cy, cz + z, stone);
      if (d > r - 1.5) { put(cx + x, cy + 1, cz + z, stone); put(cx + x, cy + 2, cz + z, stone); }
      else put(cx + x, cy + 1, cz + z, water);
    }
    for (let y = 1; y < 7; y++) for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) if (Math.abs(x) + Math.abs(z) < 2) put(cx + x, cy + y, cz + z, stone);
    for (let z = -3; z <= 3; z++) for (let x = -3; x <= 3; x++) { const d = Math.sqrt(x * x + z * z); if (d <= 3.2) { put(cx + x, cy + 7, cz + z, stone); if (d > 2.2) put(cx + x, cy + 8, cz + z, stone); else put(cx + x, cy + 8, cz + z, water); } }
    for (let y = 9; y < 12; y++) put(cx, cy + y, cz, water);
  } else if (name === 'domek') {
    const a = p.a | 0, b = p.b | 0, H = 6 * (p.patra | 0 || 1), x0 = cx - (a >> 1), z0 = cz - (b >> 1);
    const wall = B.bila, wood = B.kmen, roof = B.strecha, glass = colorIndex(0xbfe6f5, M_GLASS);
    for (let y = 0; y < H; y++) for (let z = 0; z < b; z++) for (let x = 0; x < a; x++) {
      const edge = x === 0 || z === 0 || x === a - 1 || z === b - 1; if (!edge && y > 0) continue;
      const corner = (x === 0 || x === a - 1) && (z === 0 || z === b - 1);
      let v = y === 0 ? B.prkna : corner ? wood : wall;
      if (!corner && y % 6 >= 2 && y % 6 <= 3 && ((x % 4 === 2 && (z === 0 || z === b - 1)) || (z % 4 === 2 && (x === 0 || x === a - 1)))) v = glass;
      if (z === 0 && x >= (a >> 1) - 1 && x <= (a >> 1) && y >= 1 && y <= 3) continue;   // dveře
      put(x0 + x, cy + y, z0 + z, v);
    }
    for (let k = 0; k <= (b >> 1) + 1; k++) for (let x = -1; x <= a; x++) {
      put(x0 + x, cy + H + k, z0 - 1 + k, roof); put(x0 + x, cy + H + k, z0 + b - k, roof);
      if (x === -1 || x === a) continue;
    }
    for (let k = 0; k <= (b >> 1); k++) for (let z = k; z < b - k; z++) { put(x0, cy + H + k, z0 + z, wall); put(x0 + a - 1, cy + H + k, z0 + z, wall); }
    void R;
  }
}
