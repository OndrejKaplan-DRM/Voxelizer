// Deterministický generátor světů v METRECH pro libovolnou úroveň detailu (běží ve workeru).
// Úroveň L má voxel s = VS·2^L. Stejná funkce výšky pro všechny úrovně → úrovně na sebe navazují.
import { CS, CS2, CS3, lvlSize } from '../core/const.js';
import { B } from '../core/palette.js';
import { makeNoise, hash3 } from '../core/noise.js';
import { treePrims, rasterTree, primBox } from './trees.js';
import { blastInfo, overpressure, rng, rangeAt } from '../fx/blast.js';

export const WORLDS = {
  krajina: { name: 'Krajina', yMin: -8, yMax: 140, sea: 20.48, spawn: [0, 0] },
  plocha:  { name: 'Plochá stavební plocha', yMin: -4, yMax: 40, sea: -100, spawn: [0, 0] },
};

const cache = new Map();
function ctx(seed) {
  let c = cache.get(seed);
  if (!c) { c = { a: makeNoise(seed), b: makeNoise(seed * 7 + 13), c: makeNoise(seed * 31 + 5), d: makeNoise(seed * 3 + 101) }; cache.set(seed, c); }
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
  return Math.max(1.5, Math.min(115, h));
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

function genBase(world, seed, L, cx, cy, cz, ops) {
  const W = WORLDS[world] || WORLDS.krajina;
  const s = lvlSize(L), size = CS * s;
  const ox = cx * size, oy = cy * size, oz = cz * size;
  const N = ctx(seed), sea = W.sea, fine = s <= 0.08;
  const H = new Float32Array(CS2); let hmax = -1e9, hmin = 1e9;
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const h = heightAt(world, seed, ox + (x + 0.5) * s, oz + (z + 0.5) * s, fine); H[x + z * CS] = h; if (h > hmax) hmax = h; if (h < hmin) hmin = h;
  }
  const treeTop = hmax + 16;
  if (oy > treeTop && oy > sea) return { uni: 0 };
  // celý pod povrchem a bez jeskyní → jednolitý kámen
  const caves = world !== 'plocha' && s <= 0.33;
  if (oy + size < hmin - 1.2 && !caves) return { uni: oy + size < 2 ? B.tmavykamen : B.kamen };
  const data = new Uint16Array(CS3);
  let filled = 0;
  const grassT = Math.max(s, 0.1), dirtT = 0.9;
  const e = Math.max(0.5, s);
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const h = H[x + z * CS], wx = ox + (x + 0.5) * s, wz = oz + (z + 0.5) * s;
    const slope = (Math.abs(heightAt(world, seed, wx + e, wz, false) - heightAt(world, seed, wx - e, wz, false)) + Math.abs(heightAt(world, seed, wx, wz + e, false) - heightAt(world, seed, wx, wz - e, false))) / (2 * e);
    const m = moist(seed, wx, wz);
    let top, sub;
    if (world === 'plocha') { top = B.trava; sub = B.hlina; }
    else if (h <= sea + 0.6) { top = B.pisek; sub = B.pisek; }
    else if (h > 76) { top = B.snih; sub = B.kamen; }
    else if (slope > 1.1 || h > 62) { top = B.kamen; sub = B.kamen; }
    else { top = m > 0.25 ? B.trava2 : B.trava; sub = B.hlina; }
    const vtop = Math.round(h / s) - 1;                   // nejvyšší plný voxel (střed pod povrchem) → stejná výška ve všech úrovních
    const ys = Math.max(0, Math.floor((Math.max(h, sea) - oy) / s));
    const y1 = Math.min(CS - 1, ys);
    for (let y = 0; y <= y1; y++) {
      const vy = Math.round(oy / s) + y, wy = (vy + 0.5) * s;
      let v;
      if (vy > vtop) v = wy <= sea ? B.voda : 0;
      else if (wy > h - grassT) v = top;
      else if (wy > h - dirtT) v = sub;
      else if (wy < 2) v = B.tmavykamen;
      else {
        v = B.kamen;
        if (caves && wy < h - 3) {
          const c = N.a.n3(wx / 21, wy / 13, wz / 21) + N.b.n3(wx / 8.5, wy / 8.5, wz / 8.5) * 0.3;
          if (c > 0.62) v = 0;
          else if (c < -0.8 && hash3(Math.floor(wx / 0.5), Math.floor(wy / 0.5), Math.floor(wz / 0.5), seed) < 0.08) v = B.krystal;
        }
      }
      if (v) { data[x + y * CS + z * CS2] = v; filled++; }
    }
    // tráva a květiny jen v nejjemnějších úrovních
    if (s <= 0.04 && (top === B.trava || top === B.trava2)) {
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
      const r = hash3(gx, 0, gz, seed);
      const forest = N.b.fbm2(gx * CELL / 130, gz * CELL / 130, 2);
      const dens = 0.10 + Math.max(0, forest) * 0.9;
      if (r > dens) continue;
      const tx = (gx + hash3(gx, 1, gz, seed)) * CELL, tz = (gz + hash3(gx, 2, gz, seed)) * CELL;
      const h = heightAt(world, seed, tx, tz, true);
      if (h <= sea + 0.6 || h > 70) continue;
      if (h + 26 < oy || h - 1 > oy + size) continue;
      const slope = (Math.abs(heightAt(world, seed, tx + 1, tz, false) - h) + Math.abs(heightAt(world, seed, tx, tz + 1, false) - h));
      if (slope > 1.3) continue;
      const m = moist(seed, tx, tz), sp0 = hash3(gx, 4, gz, seed);
      let sp;
      if (h > 52) sp = sp0 < 0.7 ? 'smrk' : 'borovice';
      else if (m < -0.25) sp = sp0 < 0.08 ? 'baobab' : (sp0 < 0.5 ? 'ker' : 'borovice');
      else if (forest > 0.3) sp = sp0 < 0.45 ? 'buk' : (sp0 < 0.8 ? 'dub' : 'smrk');
      else sp = sp0 < 0.25 ? 'dub' : sp0 < 0.45 ? 'jablon' : sp0 < 0.65 ? 'topol' : sp0 < 0.85 ? 'ker' : 'buk';
      if (s >= 1.2 && sp === 'ker') continue;
      const tseed = ((gx * 73856093) ^ (gz * 19349663) ^ seed) >>> 0;
      const T = treePrims(tx, h - 0.05, tz, sp, tseed, 0.35);
      if (ops && ops.length && !blastTree(T, ops, tx, h - 0.05, tz, tseed, sea)) continue;
      if (s >= 2.5 && T.H < 10) continue;   // v dálce drobné stromy nekreslit
      rasterTree(T, s, vx0, vy0, vz0, vx0 + CS, vy0 + CS, vz0 + CS, put, tseed);
    }
  }
  if (!filled) return { uni: 0 };
  return { data };
}
