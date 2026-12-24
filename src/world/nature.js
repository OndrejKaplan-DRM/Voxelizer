// Příroda krajiny (0.9.0): řeky s korytem a údolím, vrstvy hornin, skalní město a 20 druhů přírodních objektů.
//  • Řeka = nulová čára nízkofrekvenčního šumu |n| (meandry). Dno leží 3,2 m pod „kontinentální“ výškou (bez kopců), takže
//    v rovině je to koryto, v horách kaňon. Hladina = dno + 1,15 m, voda sahá, kam terén nedosáhne hladiny → přirozený
//    břeh bez vodních stěn; hladina klesá se spádem dna po krocích voxelů → kaskády (tekou po vrstevnicích dolů).
//  • Vrstvy: hornina pod povrchem v pásech 0,5–1,3 m podle výšky (mírně ukloněné), ve skalním městě pískovec.
//  • Objekty na mřížce 2,2 m (jeden kandidát na buňku, mezipaměť jako u stromů); každý má nejhrubší voxel, ve kterém se
//    ještě kreslí (kytky jen zblízka, skály a věže i zdálky).
import { B } from '../core/palette.js';
import { hash3, rng } from '../core/noise.js';
import { primBox } from './trees.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const RIVER = { w0: 0.014, wv: 0.075, depth: 3.2, level: 1.15 };
// řeka v bodě: rv = vzdálenost od osy ve „šumu“, bed = dno; null = mimo údolí
export function river(N, x, z, cont) {
  const rv = Math.abs(N.e.fbm2(x / 700 + 3.3, z / 700 - 1.7, 2));
  if (rv >= RIVER.wv) return null;
  return { rv, bed: 21 + cont * 15 - RIVER.depth };
}
// výška terénu po vymletí údolí (h = původní výška)
export function carve(h, R) {
  if (!R) return h;
  const bed = Math.min(R.bed, h - 0.4), k = smooth(RIVER.w0, RIVER.wv, R.rv);
  return bed + (h - bed) * Math.pow(k, 0.8);
}
// hladina řeky v bodě (−∞ mimo údolí)
export function riverLevel(R) { return R ? R.bed + RIVER.level : -1e9; }
// hornina ve výšce wy: pásy podle výšky, ve skalním městě pískovce
export function strata(N, wx, wy, wz, town) {
  const y = wy + wx * 0.035 - wz * 0.02 + N.d.n2(wx / 40, wz / 40) * 1.5;
  const b = Math.floor(y / 0.9), q = hash3(b, 5, 3, 77);
  if (town) return q < 0.45 ? B.piskovec : q < 0.8 ? B.piskovec2 : B.pisek_r;
  return q < 0.55 ? B.kamen : q < 0.75 ? B.bridlice : q < 0.9 ? B.zula : B.tmavykamen;
}
export function rockTown(N, x, z) { return N.f.fbm2(x / 520 - 9, z / 520 + 4, 2) > 0.32; }

// --- objekty ---
const FC = 2.2, FEAT = new Map(), FEATMAX = 30000;
// rasterizační primitiva (viz trees.js): 0 válec, 1 koule (díry), 2 kužel, 3 disk; 4 zaoblený kvádr (skály, superelipsoid)
const P0 = (ax, ay, az, bx, by, bz, r0, r1, v) => ({ t: 0, ax, ay, az, bx, by, bz, r0, r1, v });
const P1 = (x, y, z, r, v, holes = 0) => ({ t: 1, x, y, z, r, v, holes });
const P2 = (x, y, z, r, h, v) => ({ t: 2, x, y, z, r, h, v });
const P3 = (x, y, z, r, h, v) => ({ t: 3, x, y, z, r, h, v });
const P4 = (x, y, z, rx, ry, rz, v, moss = 0, p = 3) => ({ t: 4, x, y, z, rx, ry, rz, v, moss, p });

// jeden objekt v buňce (gx, gz): { kind, P, box, maxS } nebo null; env = funkce prostředí (výška, sklon, les, vlhkost…)
export function featureCell(seed, gx, gz, env) {
  const key = seed * 1e8 + (gx + 50000) * 1e4 + (gz + 5000);
  let F = FEAT.get(key);
  if (F !== undefined) return F;
  F = null;
  const r = hash3(gx, 11, gz, seed + 7), x = (gx + 0.15 + hash3(gx, 12, gz, seed) * 0.7) * FC, z = (gz + 0.15 + hash3(gx, 13, gz, seed) * 0.7) * FC;
  const E = r < 0.6 ? env(x, z) : null;      // nad 0,6 nemá žádné prostředí objekt → prostředí se ani nepočítá
  if (E) {
    const R = rng(((gx * 92837111) ^ (gz * 689287499) ^ seed) >>> 0), k = pick(E, r, hash3(gx, 14, gz, seed));
    if (k) { const P = build(k, x, E.h, z, R, E); if (P && P.length) F = { kind: k, P, box: primBox(P), maxS: MAXS[k] || 0.32, x, z, h: E.h }; }
  }
  FEAT.set(key, F); if (FEAT.size > FEATMAX) FEAT.delete(FEAT.keys().next().value);
  return F;
}
export const FEAT_CELL = FC;
// nejhrubší voxel (m), ve kterém se objekt ještě kreslí
const MAXS = { balvan: 0.64, skalisko: 1.28, vez: 1.28, brana: 1.28, liska: 0.32, sipek: 0.32, jalovec: 0.64, boruvci: 0.16, kapradi: 0.16,
  slunecnice: 0.32, kopretiny: 0.16, maky: 0.16, levandule: 0.16, muchomurka: 0.16, obri_houba: 0.64, kmen: 0.32, parez: 0.16,
  rakos: 0.16, lekniny: 0.16, mraveniste: 0.16, obla: 0.08, mech: 0.16, vrba: 1.28 };
// výběr druhu podle prostředí E = { h, sea, slope, forest, m (vlhkost), town, shore (0..1 blízko vody), water (pod hladinou) }
function pick(E, r, q) {
  if (E.water) return E.water < 1.6 && r < 0.18 ? 'lekniny' : null;
  if (E.shore > 0.5) return r < 0.32 ? 'rakos' : r < 0.42 ? 'obla' : r < 0.47 ? 'vrba' : null;
  if (E.h <= E.sea + 0.7) return r < 0.12 ? 'obla' : null;
  if (E.town) return r < 0.3 ? 'vez' : r < 0.315 ? 'brana' : r < 0.42 ? 'balvan' : r < 0.5 ? 'jalovec' : r < 0.6 ? 'kapradi' : null;
  if (E.slope > 0.85 || E.h > 52) return r < 0.2 ? 'skalisko' : r < 0.32 ? 'balvan' : r < 0.4 ? 'jalovec' : r < 0.44 ? 'mech' : null;
  if (E.forest > 0.3) {
    if (r < 0.2) return 'kapradi'; if (r < 0.3) return 'boruvci'; if (r < 0.345) return 'kmen'; if (r < 0.39) return 'parez';
    if (r < 0.44) return q < 0.08 ? 'obri_houba' : 'muchomurka'; if (r < 0.465) return 'mraveniste'; if (r < 0.5) return 'mech'; return null;
  }
  // louka
  if (r < 0.1) return E.m > 0.15 ? 'kopretiny' : E.m < -0.15 ? 'levandule' : 'maky';
  if (r < 0.13) return 'kopretiny'; if (r < 0.155) return 'maky';
  if (r < 0.17) return 'slunecnice'; if (r < 0.215) return q < 0.5 ? 'liska' : 'sipek'; if (r < 0.24) return 'balvan'; if (r < 0.25) return 'jalovec';
  return null;
}
function build(k, x, h, z, R, E) {
  const P = [], y = h - 0.05, ra = (a, b) => a + (b - a) * R();
  switch (k) {
    case 'balvan': { const s = ra(0.5, 1.4); P.push(P4(x, y + s * 0.25, z, s * ra(0.8, 1.2), s * ra(0.55, 0.8), s * ra(0.8, 1.2), R() < 0.5 ? B.zula : B.kamen, R() < 0.6 ? 0.4 : 0, ra(2.6, 3.6))); break; }
    case 'mech': { const s = ra(0.35, 0.7); P.push(P4(x, y + s * 0.2, z, s, s * 0.6, s * 0.9, B.kamen, 0.9, 2.4)); break; }
    case 'skalisko': { const n = 3 + Math.floor(R() * 4); for (let i = 0; i < n; i++) { const a = R() * 6.28, d = ra(0, 1.6), s = ra(0.6, 1.9); P.push(P4(x + Math.cos(a) * d, y + s * ra(0.1, 0.6), z + Math.sin(a) * d, s * ra(0.6, 1.1), s * ra(0.7, 1.5), s * ra(0.6, 1.1), R() < 0.5 ? B.bridlice : B.kamen, 0.15, ra(3, 5))); } break; }
    case 'vez': { const H = ra(5, 14), w = ra(1.4, 2.6); for (let i = 0; i < 3; i++) { const t = i / 3; P.push(P4(x + ra(-0.3, 0.3), y + H * (t + 0.17), z + ra(-0.3, 0.3), w * (1 - t * 0.18) * ra(0.9, 1.1), H * 0.19, w * (1 - t * 0.18) * ra(0.9, 1.1), i % 2 ? B.piskovec2 : B.piskovec, 0, 4)); } P.push(P3(x, y + H + 0.1, z, w * 0.7, 0.25, B.jehlici)); break; }
    case 'brana': { const H = ra(5, 8), a = R() * 3.14, dx = Math.cos(a) * ra(2.4, 3.4), dz = Math.sin(a) * ra(2.4, 3.4);
      P.push(P4(x - dx, y + H / 2, z - dz, 0.9, H / 2, 0.9, B.piskovec, 0, 4), P4(x + dx, y + H / 2, z + dz, 0.9, H / 2, 0.9, B.piskovec, 0, 4));
      for (let i = 0; i <= 6; i++) { const t = i / 6, ax = x - dx + 2 * dx * t, az = z - dz + 2 * dz * t; P.push(P4(ax, y + H + Math.sin(t * Math.PI) * 1.2, az, 0.85, 0.6, 0.85, B.piskovec2, 0, 3)); } break; }
    case 'liska': { const s = ra(0.9, 1.6); P.push(P1(x, y + s * 0.7, z, s, B.listi, 0.2), P1(x + s * 0.5, y + s * 0.5, z - s * 0.3, s * 0.7, B.listi_s, 0.2)); break; }
    case 'sipek': { const s = ra(0.6, 1.1); P.push(P1(x, y + s * 0.6, z, s, B.listi, 0.25)); for (let i = 0; i < 7; i++) { const a = R() * 6.28; P.push(P1(x + Math.cos(a) * s * 0.92, y + s * ra(0.3, 1.1), z + Math.sin(a) * s * 0.92, 0.07, B.mak)); } break; }
    case 'jalovec': { const H = ra(1.4, 3.2); P.push(P2(x, y, z, ra(0.35, 0.6), H, B.jehlici)); break; }
    case 'boruvci': { const s = ra(0.6, 1.3); P.push(P3(x, y + 0.18, z, s, 0.18, B.kapradi)); for (let i = 0; i < 6; i++) { const a = R() * 6.28, d = ra(0, s * 0.8); P.push(P1(x + Math.cos(a) * d, y + 0.34, z + Math.sin(a) * d, 0.06, B.boruvky)); } break; }
    case 'kapradi': { const n = 4 + Math.floor(R() * 4); for (let i = 0; i < n; i++) { const a = i / n * 6.28 + R(), L = ra(0.5, 0.9); P.push(P0(x, y, z, x + Math.cos(a) * L, y + ra(0.35, 0.6), z + Math.sin(a) * L, 0.07, 0.04, B.kapradi)); } break; }
    case 'slunecnice': { const H = ra(1.8, 2.8), a = R() * 6.28, fx = x + Math.cos(a) * 0.25, fz = z + Math.sin(a) * 0.25;
      P.push(P0(x, y, z, fx, y + H, fz, 0.06, 0.05, B.listi_s), P3(fx, y + H, fz, 0.55, 0.06, B.slunecnice), P3(fx, y + H + 0.05, fz, 0.27, 0.06, B.semena), P1(x, y + H * 0.5, z + 0.2, 0.2, B.listi_s)); break; }
    case 'kopretiny': case 'maky': case 'levandule': {
      const col = k === 'kopretiny' ? B.kopretina : k === 'maky' ? B.mak : B.levandule, n = 5 + Math.floor(R() * 6);
      for (let i = 0; i < n; i++) { const a = R() * 6.28, d = ra(0, 1.0), hx = x + Math.cos(a) * d, hz = z + Math.sin(a) * d, H = ra(0.35, 0.7);
        P.push(P0(hx, y, hz, hx, y + H, hz, 0.025, 0.02, B.listi_s), P3(hx, y + H, hz, k === 'levandule' ? 0.06 : 0.12, 0.05, col)); if (k === 'kopretiny') P.push(P3(hx, y + H + 0.03, hz, 0.05, 0.04, B.kvet_z)); }
      break; }
    case 'muchomurka': case 'obri_houba': { const g = k === 'obri_houba' ? ra(4, 6) : 1, H = 0.28 * g, r = 0.2 * g;
      P.push(P0(x, y, z, x, y + H, z, 0.05 * g, 0.04 * g, B.houba_b), P3(x, y + H, z, r, 0.08 * g, B.muchomurka));
      for (let i = 0; i < 5; i++) { const a = R() * 6.28, d = ra(0.1, 0.75) * r; P.push(P1(x + Math.cos(a) * d, y + H + 0.08 * g, z + Math.sin(a) * d, 0.035 * g, B.houba_b)); } break; }
    case 'kmen': { const a = R() * 6.28, L = ra(3, 6), r = ra(0.18, 0.32), dx = Math.cos(a) * L / 2, dz = Math.sin(a) * L / 2;
      P.push(P0(x - dx, y + r * 0.8, z - dz, x + dx, y + r * 0.8, z + dz, r, r * 0.8, B.kmen)); for (let i = 0; i < 3; i++) { const t = R() - 0.5; P.push(P1(x + dx * t * 2, y + r * 1.6, z + dz * t * 2, r * 0.55, B.mech)); } break; }
    case 'parez': { const r = ra(0.22, 0.4); P.push(P0(x, y - 0.1, z, x, y + ra(0.25, 0.5), z, r, r * 0.92, B.kmen), P1(x + r * 0.5, y + 0.1, z, r * 0.5, B.mech)); break; }
    case 'rakos': { const n = 6 + Math.floor(R() * 7); for (let i = 0; i < n; i++) { const a = R() * 6.28, d = ra(0, 0.9), hx = x + Math.cos(a) * d, hz = z + Math.sin(a) * d, H = ra(1.2, 2.0);
      P.push(P0(hx, y - 0.5, hz, hx + ra(-0.1, 0.1), y + H, hz, 0.03, 0.02, B.rakos)); if (R() < 0.5) P.push(P0(hx, y + H - 0.35, hz, hx, y + H - 0.1, hz, 0.05, 0.05, B.semena)); } break; }
    case 'lekniny': { const n = 2 + Math.floor(R() * 4); for (let i = 0; i < n; i++) { const a = R() * 6.28, d = ra(0, 1.2); P.push(P3(x + Math.cos(a) * d, E.sea + 0.02, z + Math.sin(a) * d, ra(0.25, 0.45), 0.03, B.leknin)); if (R() < 0.35) P.push(P1(x + Math.cos(a) * d, E.sea + 0.12, z + Math.sin(a) * d, 0.08, B.kopretina)); } break; }
    case 'mraveniste': { const r = ra(0.45, 0.8); P.push(P2(x, y, z, r, r * 1.2, B.pisek_r)); break; }
    case 'obla': { const n = 3 + Math.floor(R() * 6); for (let i = 0; i < n; i++) { const a = R() * 6.28, d = ra(0, 1.0), s = ra(0.1, 0.28); P.push(P4(x + Math.cos(a) * d, y + s * 0.2, z + Math.sin(a) * d, s, s * 0.55, s * ra(0.7, 1.1), R() < 0.5 ? B.obla : B.zula, 0, 2.2)); } break; }
    case 'vrba': { const H = ra(4, 6.5), CR = ra(2.2, 3.2); P.push(P0(x, y - 0.3, z, x + ra(-0.5, 0.5), y + H, z + ra(-0.5, 0.5), 0.32, 0.22, B.kmen), P1(x, y + H, z, CR, B.vrba, 0.25));
      for (let i = 0; i < 14; i++) { const a = i / 14 * 6.28, d = CR * ra(0.75, 0.95), hx = x + Math.cos(a) * d, hz = z + Math.sin(a) * d; P.push(P0(hx, y + H - 0.2, hz, hx * 1 + Math.cos(a) * 0.2, y + H - ra(2.2, 3.6), hz + Math.sin(a) * 0.2, 0.12, 0.06, B.vrba)); }
      break; }
  }
  return P;
}
// kandidáti objektů v obdélníku (m) – pro požár (keře a kytky hoří) a testy
export function featuresIn(seed, x0, z0, x1, z1, env) {
  const out = [];
  for (let gz = Math.floor(z0 / FC); gz <= Math.floor(z1 / FC); gz++) for (let gx = Math.floor(x0 / FC); gx <= Math.floor(x1 / FC); gx++) { const F = featureCell(seed, gx, gz, env); if (F) out.push(F); }
  return out;
}
