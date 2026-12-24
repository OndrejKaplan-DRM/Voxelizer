// Deterministický generátor světů v METRECH pro libovolnou úroveň detailu (běží ve workeru).
// Úroveň L má voxel s = VS·2^L. Stejná funkce výšky pro všechny úrovně → úrovně na sebe navazují.
import { CS, CS2, CS3, lvlSize } from '../core/const.js';
import { B } from '../core/palette.js';
import { makeNoise, hash3 } from '../core/noise.js';
import { treePrims, rasterTree, primBox } from './trees.js';
import { river, carve, riverLevel, strata, rockTown, featureCell, FEAT_CELL } from './nature.js';
import { blastInfo, overpressure, rng, rangeAt } from '../fx/blast.js';

// jemná tráva ze stébel 2 × 2 cm (do 0.8.0): vypnutá – na T460 se v 8 cm stejně nevytváří a „rostla“ kolem hráče
const GRASS_BLADES = false;
export const WORLDS = {
  krajina: { name: 'Krajina', yMin: -8, yMax: 140, sea: 20.48, spawn: [0, 0] },
  plocha:  { name: 'Plochá stavební plocha', yMin: -4, yMax: 40, sea: -100, spawn: [0, 0] },
};

const cache = new Map();
function ctx(seed) {
  let c = cache.get(seed);
  if (!c) { c = { a: makeNoise(seed), b: makeNoise(seed * 7 + 13), c: makeNoise(seed * 31 + 5), d: makeNoise(seed * 3 + 101), e: makeNoise(seed * 11 + 7), f: makeNoise(seed * 17 + 3) }; cache.set(seed, c); }
  return c;
}

// výška terénu v metrech; detail = jemné nerovnosti (jen pro jemné úrovně)
export function heightAt(world, seed, x, z, fine = true) {
  if (world === 'plocha') return 10.24;      // násobek 5,12 m: rovina sedí na mřížce všech úrovní
  const N = ctx(seed);
  const cont = N.a.fbm2(x / 900, z / 900, 3);
  const hills = N.b.fbm2(x / 190, z / 190, 5);
  const rr = 1 - Math.abs(N.c.n2(x / 380, z / 380));
  const mount = Math.max(0, cont + 0.15) * rr * rr * 57;
  let h = 21 + cont * 15 + hills * 8 + mount;
  if (fine) h += N.d.n2(x / 3.1, z / 3.1) * 0.12 + N.d.n2(x / 0.9 + 40, z / 0.9) * 0.035;
  h = carve(h, river(N, x, z, cont));                    // řeka: koryto v rovině, kaňon v horách
  return Math.max(1.5, Math.min(115, h));
}
// nejbližší suché místo (spirála po 3 m do 90 m): start hráče nesmí padnout do řeky
export function dryNear(world, seed, x, z) {
  for (let r = 0; r < 90; r += 3) for (let a = 0, n = Math.max(1, Math.round(r * 2)); a < n; a++) {
    const q = a / n * Math.PI * 2, px = x + Math.cos(q) * r, pz = z + Math.sin(q) * r;
    if (heightAt(world, seed, px, pz) > waterAt(world, seed, px, pz) + 0.4) return [px, pz];
  }
  return [x, z];
}
// hladina vody v bodě: moře nebo řeka (dno + 1,15 m)
export function waterAt(world, seed, x, z) {
  const W = WORLDS[world] || WORLDS.krajina; if (world === 'plocha') return W.sea;
  const N = ctx(seed), cont = N.a.fbm2(x / 900, z / 900, 3);
  return Math.max(W.sea, riverLevel(river(N, x, z, cont)));
}
// hustota lesa 0..1 (stejný šum jako rozmístění stromů a zvuky)
export function forestAt(world, seed, x, z) { return Math.max(0, Math.min(1, ctx(seed).b.fbm2(x / 130, z / 130, 2) * 2.5)); }
// okolí posluchače pro zvuky přírody: les 0..1 (hustota stromů), blízkost vody 0..1 a zda teče (řeka) – kruhy bodů do 34 m
export function soundEnv(world, seed, x, z) {
  if (world === 'plocha') return { forest: 0, water: 0, flow: 0 };
  const W = WORLDS[world] || WORLDS.krajina, N = ctx(seed); let best = 99, flow = 0;
  for (const r of [0, 8, 18, 34]) {
    for (let i = 0, n = r ? 8 : 1; i < n; i++) { const a = i / n * 6.283, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, h = heightAt(world, seed, px, pz, false), wl = waterAt(world, seed, px, pz); if (wl - h > 0.05 && r < best) { best = r; flow = wl > W.sea + 0.01 ? 1 : 0; } }
    if (best < 99) break;
  }
  return { forest: Math.max(0, Math.min(1, N.b.fbm2(x / 130, z / 130, 2) * 2.5)), water: best < 99 ? 1 - best / 45 : 0, flow };
}
// prostředí bodu pro výběr přírodního objektu (výška, sklon, les, vlhkost, skalní město, břeh, hloubka vody)
const ENVS = new Map();
function envFn(world, seed) {
  const k = world + seed; let f = ENVS.get(k); if (f) return f;
  const W = WORLDS[world] || WORLDS.krajina, sea = W.sea, N = ctx(seed);
  f = (x, z) => {
    if (world === 'plocha') return null;
    const h = heightAt(world, seed, x, z, true), wl = waterAt(world, seed, x, z);
    if (wl - h > 0.05) return { h, sea: wl, water: wl - h };
    const slope = Math.abs(heightAt(world, seed, x + 1, z, false) - h) + Math.abs(heightAt(world, seed, x, z + 1, false) - h);
    return { h, sea: wl, slope, forest: N.b.fbm2(x / 130, z / 130, 2), m: moist(seed, x, z), town: rockTown(N, x, z) && h > sea + 3 && h < 58, shore: h < wl + 0.7 && (wl > sea + 0.01 || h < sea + 0.9) ? 1 : 0 };
  };
  ENVS.set(k, f); return f;
}
function moist(seed, x, z) { return ctx(seed).c.fbm2(x / 450 + 50, z / 450 - 50, 2); }

// výsledek: { data } nebo { uni } (celý chunk stejný; 0 = vzduch)
// vstupní bod: základní generování + tvarové operace (krátery) – ops = [{t:'crater', x,y,z, R, seed}] v metrech
export function genChunk(world, seed, L, cx, cy, cz, ops) {
  const r = genBase(world, seed, L, cx, cy, cz, ops);
  if (!ops || !ops.length) return r;
  const s = lvlSize(L), size = CS * s;
  let data = r.data;
  if (!data) { data = new Uint16Array(CS3); if (r.uni) data.fill(r.uni); }
  const n = applyOps(data, world, seed, s, cx * size, cy * size, cz * size, ops);
  if (!n) return r;
  let any = 0, first = data[0], same = true;
  for (let i = 0; i < CS3; i++) { const v = data[i]; if (v) any = 1; if (v !== first) same = false; }
  if (same) return { uni: first };
  return any ? { data } : { uni: 0 };
}
// --- výbuchy: tvarové operace (ops) ---
// Operace výbuchu {t:'crater', x,y,z (střed nálože na zemi, m), W (kg TNT), soil, seed}. Fyzika viz src/fx/blast.js.
// Jedna operace se uplatní ve všech úrovních detailu: terén (kráter, val, výhoz, ohoření) v applyOps po sloupcích,
// stromy v genBase přímo na primitivech (vyvrácení, zlomení s padlým kmenem, otrhání listí, ohoření) – nic se nepočítá po voxelech
// celé koule, takže i 3 200 kg (účinek na stromy do ~200 m) stojí jen přegenerování dotčených chunků.
const OPI = new Map();
export function opInfo(o) {
  if (o._i) return o._i;
  const key = o.seed + ':' + o.W + ':' + o.x + ':' + o.z; let I = OPI.get(key); if (I) { Object.defineProperty(o, '_i', { value: I, enumerable: false, configurable: true }); return I; }
  const W = o.W || Math.pow((o.R || 2.9) / 0.8, 3), b = blastInfo(W, o.soil || 1), R = rng((o.seed >>> 0) || 1);
  // asymetrie: harmonické okraje, protažení a mírný posun dna
  const harm = []; for (let i = 2; i <= 5; i++) harm.push([i, (R() - 0.5) * 0.22 / (i - 1), R() * Math.PI * 2]);
  I = { W, b, Rc: b.crater.R, D: b.crater.depth, lip: b.crater.lip, ej: b.crater.ejecta, fb: b.fireball.R,
    harm, el: 1 + R() * 0.12, ea: R() * Math.PI, sx: (R() - 0.5) * 0.15 * b.crater.R, sz: (R() - 0.5) * 0.15 * b.crater.R,
    nRay: 22 + Math.floor(R() * 12),
    rTree: b.ranges.leaves, terr: Math.max(b.crater.ejecta * 4, b.fireball.R * 1.5) };
  if (OPI.size > 200) OPI.clear();
  OPI.set(key, I); Object.defineProperty(o, '_i', { value: I, enumerable: false, configurable: true }); return I;
}
// obálka operace (pro výběr chunků): [x0,y0,z0,x1,y1,z1] – stromy sahají nejdál
// obálka účinku: vodorovně dosah na stromy (10 kPa), svisle i terén níž a výš ve svahu (sklon do ~1 : 2)
export function opBox(o) { const I = opInfo(o), r = Math.max(I.terr, I.rTree), v = 0.5 * r; return [o.x - r, o.y - I.D - 1.5 - v, o.z - r, o.x + r, o.y + 45 + v, o.z + r]; }
// má se chunk (krychle x0..x0+sz) po výbuchu přegenerovat? Plný podzemní mimo kráter a výhoz ne, vzduch jen nad povrchem
// (spadlý kmen, výhoz) – rozhoduje volající podle sousedů; tady jen vodorovná vzdálenost od středu
export function opNear(o, x0, z0, sz) { const I = opInfo(o), dx = Math.max(0, x0 - o.x, o.x - x0 - sz), dz = Math.max(0, z0 - o.z, o.z - z0 - sz); return Math.hypot(dx, dz) <= I.terr; }
function craterR(I, dx, dz) {
  const ang = Math.atan2(dz, dx); let f = 1;
  for (const [n, a, ph] of I.harm) f += a * Math.cos(n * ang + ph);
  const c = Math.cos(ang - I.ea); f *= 1 + (I.el - 1) * c * c;
  return f;
}
// přetlak [kPa] ve vzdálenosti d od operace
export const opP = (o, d) => { const I = opInfo(o); return overpressure(Math.max(0.05, d) / I.b.k); };
export function applyOps(data, world, seed, s, ox, oy, oz, ops) {
  let n = 0;
  const fine = s <= 0.08;
  for (const o of ops) {
    if (o.t !== 'crater') continue;
    const I = opInfo(o), T = I.terr;
    if (ox > o.x + T || ox + CS * s < o.x - T || oz > o.z + T || oz + CS * s < o.z - T || oy > o.y + 45 + 0.5 * T || oy + CS * s < o.y - I.D - 1.5 - 0.5 * T) continue;
    const N = ctx((o.seed >>> 0) || 1), Rc = I.Rc;
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const wx = ox + (x + 0.5) * s, wz = oz + (z + 0.5) * s, dx = wx - o.x, dz = wz - o.z, d = Math.sqrt(dx * dx + dz * dz);
      if (d > T) continue;
      const f = craterR(I, dx, dz) * (1 + 0.06 * N.b.n2(dx / (Rc * 0.35), dz / (Rc * 0.35)));
      const r = d / (Rc * f);                               // poměrná vzdálenost od středu kráteru
      const h = Math.min(o.y + 0.5, heightAt(world, seed, wx, wz, fine));
      // dno: miska (profil ~ 1 − r²·⁵), střed mírně posunutý, hrubé hroudy po 15–25 cm
      let floor = Infinity;
      if (r < 1) {
        const qx = dx - I.sx * (1 - r), qz = dz - I.sz * (1 - r), rr = Math.sqrt(qx * qx + qz * qz) / (Rc * f);
        const clod = (hash3(Math.floor(wx / 0.2), 5, Math.floor(wz / 0.2), o.seed) - 0.5) * Math.min(0.25, I.D * 0.12);
        floor = o.y - I.D * Math.max(0, 1 - Math.pow(Math.min(1, rr), 2.5)) * (0.9 + 0.2 * N.c.n2(dx / (Rc * 0.5), dz / (Rc * 0.5))) + clod;
      }
      // val a výhoz: výška lip na okraji, dál ∝ (r)^-3, za souvislým výhozem jen roztroušené hroudy
      let add = 0;
      if (r >= 1) {
        const re = d / I.ej;
        add = I.lip * Math.pow(r, -3) * (0.6 + 0.8 * hash3(Math.floor(wx / 0.3), 3, Math.floor(wz / 0.3), o.seed));
        // za souvislým výhozem vytržené kusy země (buňky 0,5 m, výška 15–55 cm), řidší s (vzdálenost)²
        if (r > 1 && re > 1) add = hash3(Math.floor(wx / 0.5), 9, Math.floor(wz / 0.5), o.seed) < 0.12 / (re * re) ? 0.15 + 0.4 * hash3(Math.floor(wx / 0.5), 4, Math.floor(wz / 0.5), o.seed) : 0;
        if (add < s * 0.5) add = 0;
      }
      // paprsky od kráteru: ~28 úzkých pruhů různé délky (výhoz letí v proudech) – černé šmouhy a rýhy vyorané úlomky
      let gouge = 0, streak = 0;
      if (r >= 1) {
        const a = (Math.atan2(dz, dx) / 6.2832 + 0.5) * I.nRay, ri = Math.floor(a), hr = hash3(ri, 7, 0, o.seed), hw = hash3(ri, 8, 0, o.seed);
        if (hr > 0.3) {
          const Lr = I.ej * (1.3 + 2.7 * hash3(ri, 10, 0, o.seed)), u = d / Lr, w = 0.08 + 0.22 * hw, fr = (a - ri - 0.5) / w;
          const ray = Math.exp(-fr * fr) * Math.max(0, 1 - u) * (0.75 + 0.5 * N.c.n2(d / 1.5, ri * 3.1));
          streak = Math.min(1, ray * 1.6);
          if (ray > 0.55 && u < 0.75) gouge = Math.min(0.35, (0.05 + 0.25 * (1 - u)) * (ray - 0.4) * 2) * Math.min(1, I.D);
        }
      }
      // ohoření: ohnivá koule spálí trávu a povrch, okraj náhodně; v paprscích saze dál
      const burn = Math.max(d < I.fb * 0.9 ? 1 : Math.max(0, 1 - (d - I.fb * 0.9) / (I.fb * 0.6)), streak * 0.9);
      const P = r < 1 ? 1e4 : opP(o, d);
      for (let y = 0; y < CS; y++) {
        const wy = oy + (y + 0.5) * s, i = x + y * CS + z * CS2, v = data[i];
        if (r < 1) {
          if (wy > floor && v && v !== B.voda) { data[i] = wy <= (WORLDS[world] || {}).sea ? B.voda : 0; n++; continue; }
          if (v && wy <= floor && wy > floor - Math.max(s, 0.3)) { const q = hash3(Math.floor(wx / 0.15), Math.floor(wy / 0.15), Math.floor(wz / 0.15), o.seed); data[i] = q < 0.45 ? B.cerna : q < 0.75 ? B.tmavykamen : B.hlina; n++; }
          continue;
        }
        if (gouge > 0 && v && wy > h - gouge && wy < h + 0.25) { data[i] = 0; n++; continue; }   // rýha
        // nad terénem: tráva a drobnosti smetené do ~P 20 kPa, spálené v ohnivé kouli
        if (v && wy > h + s * 0.5 && wy < h + 0.2 && (v === B.trava2 || v === B.kvet_r || v === B.kvet_z) && (P > 20 || hash3(Math.floor(wx / 0.04), 1, Math.floor(wz / 0.04), o.seed) < burn)) { data[i] = 0; n++; continue; }
        if (add > 0 && !v && wy > h && wy <= h + add) { const q = hash3(Math.floor(wx / 0.12), Math.floor(wy / 0.12), Math.floor(wz / 0.12), o.seed); data[i] = q < 0.25 * burn ? B.spalenina : q < 0.33 ? B.kamen : B.hlina; n++; continue; }
        if (v && burn > 0 && wy <= h + add - gouge && wy > h + add - gouge - Math.max(s, 0.1)) {
          // ohoření v souvislých skvrnách (šum ~0,7 m + jemná zrnitost), uvnitř koule saze, ke kraji ohořelá zem a popel
          const q = 0.5 + 0.5 * N.b.n2(wx / 0.7, wz / 0.7) * 0.8 + (hash3(Math.floor(wx / 0.06), 2, Math.floor(wz / 0.06), o.seed) - 0.5) * 0.3;
          if (q < burn * 1.05) { const c = hash3(Math.floor(wx / 0.25), 6, Math.floor(wz / 0.25), o.seed); data[i] = d < I.fb * 0.45 ? (c < 0.55 ? B.cerna : B.spalenina) : (c < 0.7 ? B.spalenina : c < 0.85 ? B.popel : B.cerna); n++; }
        }
      }
    }
  }
  return n;
}
// stavby hráče (jen v upravených chuncích, na hlavním vlákně): voxel nad terénem se uvolní, když místní přetlak překročí
// pevnost materiálu (kPa, ±35 % náhodně po 5 cm buňkách). Vrací počet změn; seznam uvolněných vzorků pro úlomky do out.
export function blastStructures(data, world, seed, s, ox, oy, oz, o, strengthOf, out) {
  const I = opInfo(o); let n = 0;
  const reach = rangeAt(5, I.W);   // za 5 kPa nepovolí ani sklo
  if (ox > o.x + reach || ox + CS * s < o.x - reach || oz > o.z + reach || oz + CS * s < o.z - reach) return 0;
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const wx = ox + (x + 0.5) * s, wz = oz + (z + 0.5) * s, h = heightAt(world, seed, wx, wz, true);
    for (let y = 0; y < CS; y++) {
      const i = x + y * CS + z * CS2, v = data[i]; if (!v) continue;
      const wy = oy + (y + 0.5) * s; if (wy < h + 0.02) continue;
      const d = Math.hypot(wx - o.x, wy - o.y, wz - o.z), P = opP(o, d);
      const k = 0.65 + 0.7 * hash3(Math.floor(wx / 0.05), Math.floor(wy / 0.05), Math.floor(wz / 0.05), o.seed);
      if (P > strengthOf(v) * k) { data[i] = 0; n++; if (out && out.length < 400 && hash3(x, y, z, o.seed + n) < 0.02) out.push([wx, wy, wz, v, d]); }
      else if (d < I.fb && hash3(Math.floor(wx / 0.04), Math.floor(wy / 0.04), Math.floor(wz / 0.04), o.seed + 3) < 0.5 * (1 - d / I.fb)) { data[i] = B.cerna; n++; }
    }
  }
  return n;
}
// stromy v dosahu výbuchů: P > 140 kPa rozmetán (pahýl), > 50 zlomen (padlý kmen od středu), > 20 bez listí, > 10 otrhaný,
// v ohnivé kouli ohořelý. Vrací false = strom nekreslit.
function blastTree(T, ops, tx, ty, tz, seed, sea) {
  let P = 0, best = null, fbHit = 0;
  for (const o of ops) { if (o.t !== 'crater') continue; const I = opInfo(o), d = Math.hypot(tx - o.x, tz - o.z); if (d > I.rTree) continue; const p = opP(o, d); if (p > P) { P = p; best = o; } if (d < I.fb * 1.2) fbHit = Math.max(fbHit, 1 - d / (I.fb * 1.2)); if (d < I.Rc * 1.1) return false; }
  if (!best || P < 9) return true;
  const R = rng(seed ^ 0x5bd1e995), away = Math.atan2(tx - best.x, tz - best.z) + (R() - 0.5) * 0.5;
  const wood = T.P[0].v, burnt = B.cerna, leaf = (T.P.find((p) => p.t !== 0) || {}).v || B.listi;
  if (P > 140 * (0.8 + R() * 0.4)) {                 // rozmetán: zbude roztříštěný pahýl
    const h = 0.2 + R() * 0.7; const c = T.P[0];
    T.P = [{ t: 0, ax: c.ax, ay: c.ay, az: c.az, bx: c.ax, by: ty + h, bz: c.az, r0: c.r0, r1: c.r0 * 0.7, v: fbHit > 0.2 ? burnt : wood }];
  } else if (P > 50 * (0.75 + R() * 0.5)) {          // zlomen: pahýl 1–3 m a kmen ležící od výbuchu
    const c = T.P[0], hs = Math.min(T.H * 0.4, 0.8 + R() * 2.2), L = Math.max(1, T.top - ty - hs + 1);
    const ex = tx + Math.sin(away) * L, ez = tz + Math.cos(away) * L;
    const r0 = c.r0 * 0.85, r1 = c.r1;
    T.P = [{ t: 0, ax: c.ax, ay: c.ay, az: c.az, bx: tx, by: ty + hs, bz: tz, r0: c.r0, r1: c.r0 * 0.8, v: wood },
      { t: 0, ax: tx + Math.sin(away) * 0.4, ay: ty + r0, az: tz + Math.cos(away) * 0.4, bx: ex, by: ty + r1 + 0.1, bz: ez, r0, r1, v: fbHit > 0.3 ? burnt : wood }];
    if (P < 90 && R() < 0.6) T.P.push({ t: 1, x: ex, y: ty + 0.9, z: ez, r: 1.2 + R(), v: fbHit > 0.2 ? burnt : leaf, holes: 0.6 });
  } else {                                             // stojí: větve zůstanou, listí ubude
    const strip = P > 20 ? 1 : (P - 9) / 11;
    T.P = T.P.filter((p) => !(p.t !== 0 && p.r < 0.15));   // plody
    for (const p of T.P) if (p.t !== 0) {
      p.holes = 1 - (1 - (p.holes || 0.1)) * (1 - strip * 0.95);
      if (strip >= 1) p.r *= 0.35;
      if (fbHit > 0) p.v = burnt;
    }
    if (strip >= 1) T.P = T.P.filter((p) => p.t === 0 || R() < 0.3);
    if (fbHit > 0.3) for (const p of T.P) if (p.t === 0) p.v = burnt;
  }
  T.box = primBox(T.P);
  return true;
}

// --- 0.8.0: rychlejší generátor ---
// Sloupec (L, cx, cz) = výšky, typ povrchu a podloží pro 32 × 32 sloupců chunku; sdílí ho celý svislý stoh chunků,
// proto se drží v LRU mezipaměti workeru (a fond posílá stoh do stejného workeru). Sklon a vlhkost jsou hladké
// funkce (měřítka 0,5 m a 450 m) – počítají se na hrubé mřížce a bilineárně interpolují; pro s ≥ 0,5 m se sklon bere
// přímo z výšek sousedních sloupců (rozšířená mřížka 34 × 34), takže je přesně stejný jako v 0.7.0.
const COLS = new Map(), COLMAX = 640;
function lerp2(G, n, fx, fz) {
  const ix = Math.min(n - 2, Math.max(0, Math.floor(fx))), iz = Math.min(n - 2, Math.max(0, Math.floor(fz))), tx = fx - ix, tz = fz - iz;
  const a = G[ix + iz * n], b = G[ix + 1 + iz * n], c = G[ix + (iz + 1) * n], d = G[ix + 1 + (iz + 1) * n];
  return (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * tz;
}
function column(world, seed, L, cx, cz) {
  const key = world + ':' + seed + ':' + L + ':' + cx + ':' + cz;
  let C = COLS.get(key);
  if (C) { COLS.delete(key); COLS.set(key, C); return C; }
  const W = WORLDS[world] || WORLDS.krajina, s = lvlSize(L), size = CS * s, ox = cx * size, oz = cz * size, fine = s <= 0.08, sea = W.sea;
  const H = new Float32Array(CS2), top = new Uint16Array(CS2), sub = new Uint16Array(CS2), WL = new Float32Array(CS2), TOWN = new Uint8Array(CS2);
  let hmax = -1e9, hmin = 1e9, wlmax = sea;
  const NN = ctx(seed);
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const wx = ox + (x + 0.5) * s, wz = oz + (z + 0.5) * s;
    const h = heightAt(world, seed, wx, wz, fine); H[x + z * CS] = h; if (h > hmax) hmax = h; if (h < hmin) hmin = h;
    const wl = world === 'plocha' ? sea : waterAt(world, seed, wx, wz); WL[x + z * CS] = wl; if (wl > wlmax) wlmax = wl;
    if (world !== 'plocha') TOWN[x + z * CS] = rockTown(NN, wx, wz) ? 1 : 0;
  }
  if (world === 'plocha') { top.fill(B.trava); sub.fill(B.hlina); }
  else {
    const e = Math.max(0.5, s);
    // sklon: s ≥ 0,5 m z rozšířené mřížky výšek (přesně), jinak mřížka po 0,5 m + bilineárně
    let slopeAt;
    if (s >= 0.5) {
      const E = new Float32Array((CS + 2) * (CS + 2));
      for (let z = -1; z <= CS; z++) for (let x = -1; x <= CS; x++) E[(x + 1) + (z + 1) * (CS + 2)] = (x >= 0 && z >= 0 && x < CS && z < CS) ? H[x + z * CS] : heightAt(world, seed, ox + (x + 0.5) * s, oz + (z + 0.5) * s, false);
      slopeAt = (x, z) => { const i = (x + 1) + (z + 1) * (CS + 2); return (Math.abs(E[i + 1] - E[i - 1]) + Math.abs(E[i + CS + 2] - E[i - CS - 2])) / (2 * e); };
    } else {
      const g = 0.5, n = Math.max(2, Math.ceil(size / g) + 1), G = new Float32Array(n * n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const wx = ox + i * g, wz = oz + j * g;
        G[i + j * n] = (Math.abs(heightAt(world, seed, wx + e, wz, false) - heightAt(world, seed, wx - e, wz, false)) + Math.abs(heightAt(world, seed, wx, wz + e, false) - heightAt(world, seed, wx, wz - e, false))) / (2 * e);
      }
      slopeAt = (x, z) => lerp2(G, n, ((x + 0.5) * s) / g, ((z + 0.5) * s) / g);
    }
    // vlhkost (měřítko 450 m): mřížka po max(s, 4 m)
    const gm = Math.max(s, 4), nm = Math.max(2, Math.ceil(size / gm) + 1), M = new Float32Array(nm * nm);
    for (let j = 0; j < nm; j++) for (let i = 0; i < nm; i++) M[i + j * nm] = moist(seed, ox + i * gm, oz + j * gm);
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const h = H[x + z * CS], slope = slopeAt(x, z), m = lerp2(M, nm, ((x + 0.5) * s) / gm, ((z + 0.5) * s) / gm);
      let t, u; const wl = WL[x + z * CS];
      if (wl > sea && h < wl - 0.05) { t = hash3(x + cx * CS, 3, z + cz * CS, seed) < 0.6 ? B.obla : B.pisek; u = B.pisek; }    // dno řeky: štěrk a písek
      else if (wl > sea && h < wl + 0.5) { t = B.pisek; u = B.hlina; }                                                          // písčitý břeh
      else if (h <= sea + 0.6) { t = B.pisek; u = B.pisek; }
      else if (h > 76) { t = B.snih; u = B.kamen; }
      else if (slope > 1.1 || h > 62) { const wx = ox + (x + 0.5) * s, wz = oz + (z + 0.5) * s; t = strata(NN, wx, h, wz, TOWN[x + z * CS]); u = t; }   // srázy v pásech hornin (vrstevnice)
      else { t = m > 0.25 ? B.trava2 : B.trava; u = B.hlina; }
      top[x + z * CS] = t; sub[x + z * CS] = u;
    }
  }
  C = { H, top, sub, hmin, hmax, WL, TOWN, wlmax };
  COLS.set(key, C); if (COLS.size > COLMAX) COLS.delete(COLS.keys().next().value);
  return C;
}
// stromy po buňkách 3,5 m: kandidát buňky (poloha, druh, primitiva) je deterministický → mezipaměť (sousední chunky
// a všechny úrovně detailu sdílí tytéž buňky)
const TREES = new Map(), TREEMAX = 24000;
function treeCell(world, seed, gx, gz, sea) {
  const key = seed * 1e8 + (gx + 50000) * 1e4 + (gz + 5000);   // stačí pro |g| < 5 000 (17 km)
  let T = TREES.get(key);
  if (T !== undefined) return T;
  T = null;
  const N = ctx(seed), CELL = 3.5;
  const r = hash3(gx, 0, gz, seed);
  const forest = N.b.fbm2(gx * CELL / 130, gz * CELL / 130, 2);
  const dens = 0.10 + Math.max(0, forest) * 0.9;
  if (r <= dens) {
    const tx = (gx + hash3(gx, 1, gz, seed)) * CELL, tz = (gz + hash3(gx, 2, gz, seed)) * CELL;
    const h = heightAt(world, seed, tx, tz, true);
    if (!(h <= sea + 0.6 || h > 70 || h < waterAt(world, seed, tx, tz) + 0.3)) {
      const slope = (Math.abs(heightAt(world, seed, tx + 1, tz, false) - h) + Math.abs(heightAt(world, seed, tx, tz + 1, false) - h));
      if (slope <= 1.3) {
        const m = moist(seed, tx, tz), sp0 = hash3(gx, 4, gz, seed);
        let sp;
        if (h > 52) sp = sp0 < 0.7 ? 'smrk' : 'borovice';
        else if (m < -0.25) sp = sp0 < 0.08 ? 'baobab' : (sp0 < 0.5 ? 'ker' : 'borovice');
        else if (forest > 0.3) sp = sp0 < 0.4 ? 'buk' : sp0 < 0.7 ? 'dub' : sp0 < 0.8 ? 'briza' : 'smrk';
        else sp = sp0 < 0.2 ? 'dub' : sp0 < 0.35 ? 'jablon' : sp0 < 0.5 ? 'topol' : sp0 < 0.65 ? 'briza' : sp0 < 0.85 ? 'ker' : 'buk';
        const tseed = ((gx * 73856093) ^ (gz * 19349663) ^ seed) >>> 0;
        T = { tx, tz, h, sp, tseed, T: treePrims(tx, h - 0.05, tz, sp, tseed, 0.35) };
      }
    }
  }
  TREES.set(key, T); if (TREES.size > TREEMAX) TREES.delete(TREES.keys().next().value);
  return T;
}
const cloneTree = (T) => ({ ...T, P: T.P.map((p) => ({ ...p })), box: T.box.slice() });
// seznam stromů v obdélníku (m) – pro požár (palivo) a testy; stejná pravidla jako generátor
export function treesIn(world, seed, x0, z0, x1, z1) {
  const W = WORLDS[world] || WORLDS.krajina, CELL = 3.5, out = [];
  if (world === 'plocha') return out;
  for (let gz = Math.floor(z0 / CELL); gz <= Math.floor(z1 / CELL); gz++) for (let gx = Math.floor(x0 / CELL); gx <= Math.floor(x1 / CELL); gx++) {
    const t = treeCell(world, seed, gx, gz, W.sea); if (t && t.tx >= x0 && t.tx < x1 && t.tz >= z0 && t.tz < z1) out.push(t);
  }
  return out;
}
// palivová mapa pro požár (src/game/fire.js): výšky, typ paliva a stromy na mřížce n × n buněk po `cell` m od (x0, z0).
// Stejná pravidla povrchu jako generátor (pláž, sníh, skála podle sklonu) → tráva hoří, písek, skála, voda ne;
// keře jsou palivo „křoviny“, stromy jdou jako koruny (poloměr z primitiv listí).
const CON = { smrk: 1, borovice: 1 };
export function fuelMap(world, seed, x0, z0, n, cell = 1) {
  const W = WORLDS[world] || WORLDS.krajina, sea = W.sea, N = n * n;
  const elev = new Float32Array(N), fuel = new Uint8Array(N);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) elev[i + j * n] = heightAt(world, seed, x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell, false);
  const gm = 4, nm = Math.ceil(n * cell / gm) + 2, M = new Float32Array(nm * nm);
  for (let j = 0; j < nm; j++) for (let i = 0; i < nm; i++) M[i + j * nm] = moist(seed, x0 + i * gm, z0 + j * gm);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const c = i + j * n, h = elev[c];
    const hx = elev[Math.min(n - 1, i + 1) + j * n] - elev[Math.max(0, i - 1) + j * n], hz = elev[i + Math.min(n - 1, j + 1) * n] - elev[i + Math.max(0, j - 1) * n];
    const slope = (Math.abs(hx) + Math.abs(hz)) / (2 * cell * 2) * 2;
    let f = 1;
    if (world === 'plocha') f = 1;
    else if (h <= sea + 0.6) f = 0;
    else if (h < waterAt(world, seed, x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell) + 0.05) f = 0;
    else if (h > 76 || h > 62 || slope > 1.1) f = 0;
    fuel[c] = f;
  }
  if (world !== 'plocha') {
    const env = envFn(world, seed), SH = { liska: 3, sipek: 3, jalovec: 3, boruvci: 3, kapradi: 3, levandule: 1, kopretiny: 1, maky: 1 }, ROCK = { balvan: 1, skalisko: 1, vez: 1, brana: 1, mech: 1 };
    for (let gz = Math.floor(z0 / FEAT_CELL); gz <= Math.floor((z0 + n * cell) / FEAT_CELL); gz++) for (let gx = Math.floor(x0 / FEAT_CELL); gx <= Math.floor((x0 + n * cell) / FEAT_CELL); gx++) {
      const F = featureCell(seed, gx, gz, env); if (!F) continue;
      const c = Math.floor((F.x - x0) / cell) + Math.floor((F.z - z0) / cell) * n; if (c < 0 || c >= N) continue;
      if (SH[F.kind] && fuel[c]) fuel[c] = SH[F.kind]; else if (ROCK[F.kind]) fuel[c] = 0;
    }
  }
  const trees = [];
  for (const t of treesIn(world, seed, x0, z0, x0 + n * cell, z0 + n * cell)) {
    if (t.sp === 'ker') { const c = Math.floor((t.tx - x0) / cell) + Math.floor((t.tz - z0) / cell) * n; for (const d of [0, 1, -1, n, -n]) if (fuel[c + d]) fuel[c + d] = 3; continue; }
    const b = t.T.box, CR = Math.max(1, Math.min(4.5, Math.max(b[3] - b[0], b[5] - b[2]) / 2 - 0.2));
    trees.push({ x: +t.tx.toFixed(2), z: +t.tz.toFixed(2), CR: +CR.toFixed(2), H: +t.T.H.toFixed(1), y: +t.h.toFixed(2), top: +(b[4]).toFixed(1), con: !!CON[t.sp], sp: t.sp });
  }
  return { elev, fuel, trees, n, cell, x0, z0 };
}
// jeskyně: hladké pole (měřítka 8,5–21 m) → šum v uzlech mřížky po 4 voxelech a trilineárně (64× méně šumu)
const CAVEG = new Float32Array(9 * 9 * 9);
function caveGrid(N, ox, oy, oz, s) {
  const g = 4 * s;
  for (let k = 0; k < 9; k++) for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) {
    const wx = ox + i * g, wy = oy + j * g, wz = oz + k * g;
    CAVEG[i + j * 9 + k * 81] = N.a.n3(wx / 21, wy / 13, wz / 21) + N.b.n3(wx / 8.5, wy / 8.5, wz / 8.5) * 0.3;
  }
}
function caveAt(x, y, z) {   // souřadnice ve voxelech chunku (střed voxelu)
  const fx = (x + 0.5) / 4, fy = (y + 0.5) / 4, fz = (z + 0.5) / 4;
  const i = Math.min(7, fx | 0), j = Math.min(7, fy | 0), k = Math.min(7, fz | 0), tx = fx - i, ty = fy - j, tz = fz - k, b = i + j * 9 + k * 81, G = CAVEG;
  const c00 = G[b] + (G[b + 1] - G[b]) * tx, c10 = G[b + 9] + (G[b + 10] - G[b + 9]) * tx;
  const c01 = G[b + 81] + (G[b + 82] - G[b + 81]) * tx, c11 = G[b + 90] + (G[b + 91] - G[b + 90]) * tx;
  const c0 = c00 + (c10 - c00) * ty, c1 = c01 + (c11 - c01) * ty;
  return c0 + (c1 - c0) * tz;
}
function genBase(world, seed, L, cx, cy, cz, ops) {
  const W = WORLDS[world] || WORLDS.krajina;
  const s = lvlSize(L), size = CS * s;
  const ox = cx * size, oy = cy * size, oz = cz * size;
  const N = ctx(seed), sea = W.sea;
  const COL = column(world, seed, L, cx, cz), H = COL.H, hmax = COL.hmax, hmin = COL.hmin;
  const treeTop = hmax + 16, wlmax = COL.wlmax;
  if (oy > treeTop && oy > wlmax) return { uni: 0 };
  // celý pod povrchem a bez jeskyní → jednolitý kámen
  const caves = world !== 'plocha' && s <= 0.33;
  if (oy + size < hmin - 1.2 && !caves) return { uni: oy + size < 2 ? B.tmavykamen : B.kamen };
  const data = new Uint16Array(CS3);
  let filled = 0;
  const grassT = Math.max(s, 0.1), dirtT = 0.9;
  if (caves && oy < hmax) caveGrid(N, ox, oy, oz, s);
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const h = H[x + z * CS], wx = ox + (x + 0.5) * s, wz = oz + (z + 0.5) * s;
    const top = COL.top[x + z * CS], sub = COL.sub[x + z * CS];
    const vtop = Math.round(h / s) - 1;                   // nejvyšší plný voxel (střed pod povrchem) → stejná výška ve všech úrovních
    const wl = COL.WL[x + z * CS], town = COL.TOWN[x + z * CS];
    const ys = Math.max(0, Math.floor((Math.max(h, wl) - oy) / s));
    const y1 = Math.min(CS - 1, ys);
    for (let y = 0; y <= y1; y++) {
      const vy = Math.round(oy / s) + y, wy = (vy + 0.5) * s;
      let v;
      if (vy > vtop) v = wy <= wl ? B.voda : 0;
      else if (wy > h - grassT) v = top;
      else if (wy > h - dirtT) v = sub;
      else if (wy < 2) v = B.tmavykamen;
      else {
        v = world === 'plocha' ? B.kamen : strata(N, wx, wy, wz, town);
        if (caves && wy < h - 3) {
          const c = caveAt(x, y, z);
          if (c > 0.62) v = 0;
          else if (c < -0.8 && hash3(Math.floor(wx / 0.5), Math.floor(wy / 0.5), Math.floor(wz / 0.5), seed) < 0.08) v = B.krystal;
        }
      }
      if (v) { data[x + y * CS + z * CS2] = v; filled++; }
    }
    // tráva a květiny jen v nejjemnějších úrovních
    if (GRASS_BLADES && s <= 0.04 && (top === B.trava || top === B.trava2)) {
      // stébla 2 × 2 cm, výška 3–12 cm; v úrovni 4 cm už jen hrubší náznak, dál nic (drobnosti < 10 cm v dálce mizí)
      const r = hash3(Math.floor(wx / 0.02), 7, Math.floor(wz / 0.02), seed);
      if (r < 0.14 && h > sea + 0.6) {
        const hm = 0.03 + hash3(Math.floor(wx / 0.02), 8, Math.floor(wz / 0.02), seed) * 0.09;
        const hh = Math.max(1, Math.round(hm / s)), fl = r < 0.005;
        for (let k = 1; k <= hh; k++) { const y = vtop + k - Math.round(oy / s); if (y >= 0 && y < CS) { data[x + y * CS + z * CS2] = fl && k === hh ? (r < 0.0025 ? B.kvet_r : B.kvet_z) : B.trava2; filled++; } }
      }
    }
  }
  // stromy: buňky 3,5 × 3,5 m, jeden kandidát na buňku; malé stromy se v hrubých úrovních vynechají
  if (world !== 'plocha' && s < 5) {
    const vx0 = Math.round(ox / s), vy0 = Math.round(oy / s), vz0 = Math.round(oz / s);
    const put = (vx, vy, vz, v, onlyAir) => {
      const lx = vx - vx0, ly = vy - vy0, lz = vz - vz0;
      if (lx < 0 || ly < 0 || lz < 0 || lx >= CS || ly >= CS || lz >= CS) return;
      const i = lx + ly * CS + lz * CS2;
      if (onlyAir && data[i]) return;
      if (!data[i]) filled++;
      data[i] = v;
    };
    const CELL = 3.5, M = ops && ops.length ? 26 : 6.5;   // padlé kmeny sahají dál
    const c0x = Math.floor((ox - M) / CELL), c1x = Math.floor((ox + size + M) / CELL);
    const c0z = Math.floor((oz - M) / CELL), c1z = Math.floor((oz + size + M) / CELL);
    for (let gz = c0z; gz <= c1z; gz++) for (let gx = c0x; gx <= c1x; gx++) {
      const tc = treeCell(world, seed, gx, gz, sea); if (!tc) continue;
      const { tx, tz, h, sp, tseed } = tc;
      if (h + 26 < oy || h - 1 > oy + size) continue;
      if (s >= 1.2 && sp === 'ker') continue;
      let T = tc.T;
      if (ops && ops.length) { T = cloneTree(T); if (!blastTree(T, ops, tx, h - 0.05, tz, tseed, sea)) continue; }
      if (s >= 2.5 && T.H < 10) continue;   // v dálce drobné stromy nekreslit
      rasterTree(T, s, vx0, vy0, vz0, vx0 + CS, vy0 + CS, vz0 + CS, put, tseed);
    }
    // přírodní objekty (0.9.0): buňky 2,2 m; v hrubých úrovních jen velké (skály, věže, vrby); rozmetané výbuchem chybí
    if (s <= 1.28) {
      const FM = 7, env = envFn(world, seed);
      const f0x = Math.floor((ox - FM) / FEAT_CELL), f1x = Math.floor((ox + size + FM) / FEAT_CELL);
      const f0z = Math.floor((oz - FM) / FEAT_CELL), f1z = Math.floor((oz + size + FM) / FEAT_CELL);
      for (let gz = f0z; gz <= f1z; gz++) for (let gx = f0x; gx <= f1x; gx++) {
        const F = featureCell(seed, gx, gz, env); if (!F || s > F.maxS) continue;
        const b = F.box; if (b[4] < oy || b[1] > oy + size) continue;
        if (ops && ops.length && ops.some((o) => { const I = opInfo(o); return Math.hypot(o.x - F.x, o.z - F.z) < Math.max(I.terr, I.rTree * 0.6); })) continue;
        rasterTree(F, s, vx0, vy0, vz0, vx0 + CS, vy0 + CS, vz0 + CS, put, ((gx * 31 + gz * 17) ^ seed) >>> 0);
      }
    }
  }
  if (!filled) return { uni: 0 };
  return { data };
}
