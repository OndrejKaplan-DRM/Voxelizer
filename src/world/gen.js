// Deterministický generátor světů v METRECH pro libovolnou úroveň detailu (běží ve workeru).
// Úroveň L má voxel s = VS·2^L. Stejná funkce výšky pro všechny úrovně → úrovně na sebe navazují.
import { CS, CS2, CS3, lvlSize } from '../core/const.js';
import { B } from '../core/palette.js';
import { makeNoise, hash3 } from '../core/noise.js';
import { treePrims, rasterTree } from './trees.js';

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
  const r = genBase(world, seed, L, cx, cy, cz);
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
// obálka operace (pro výběr chunků): [x0,y0,z0,x1,y1,z1]
export function opBox(o) { const R = o.R; return [o.x - R * 3.2, o.y - R * 0.8, o.z - R * 3.2, o.x + R * 3.2, o.y + R * 2.5 + 30, o.z + R * 3.2]; }
// kráter z povrchového výbuchu: mísa hloubky ~0,45 R s nepravidelným okrajem, val do 1,4 R, smetené stromy do 1,7 R,
// ohořelý povrch a listí do ~3 R. Hrubé a náhodné: tvar je ze šumu v metrech, takže sedí ve všech úrovních stejně.
export function applyOps(data, world, seed, s, ox, oy, oz, ops) {
  let n = 0;
  const fine = s <= 0.08;
  for (const o of ops) {
    if (o.t !== 'crater') continue;
    const b = opBox(o); if (ox > b[3] || ox + CS * s < b[0] || oy > b[4] || oy + CS * s < b[1] || oz > b[5] || oz + CS * s < b[2]) continue;
    const R = o.R, D = R * 0.45, N = ctx(o.seed >>> 0 || 1);
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const wx = ox + (x + 0.5) * s, wz = oz + (z + 0.5) * s, dx = wx - o.x, dz = wz - o.z;
      const ang = Math.atan2(dz, dx);
      const jag = 1 + 0.16 * N.a.n2(Math.cos(ang) * 1.7 + 3, Math.sin(ang) * 1.7) + 0.06 * N.b.n2(dx / (R * 0.3), dz / (R * 0.3));
      const r = Math.sqrt(dx * dx + dz * dz) / (R * jag);
      if (r > 3.2) continue;
      const h = Math.min(o.y, heightAt(world, seed, wx, wz, fine)), h0 = o.y;
      // nová výška povrchu v tomto sloupci
      let floor = Infinity, rim = 0;
      if (r < 1) floor = h0 - D * (1 - r * r) * (0.85 + 0.3 * N.c.n2(dx / (R * 0.4), dz / (R * 0.4)) * 0.5);
      else if (r < 1.4) rim = R * 0.11 * (1 - ((r - 1) / 0.4) ** 2) * (0.7 + 0.6 * hash3(Math.floor(wx / 0.5), 3, Math.floor(wz / 0.5), o.seed));
      const sweep = r < 1.7;                      // vše nad terénem (stromy, stavby) smeteno
      const charP = r < 1 ? 0.9 : Math.max(0, 1 - (r - 1) / 2.2);   // pravděpodobnost ohoření povrchu
      for (let y = 0; y < CS; y++) {
        const wy = oy + (y + 0.5) * s, i = x + y * CS + z * CS2, v = data[i];
        if (r < 1) {
          if (wy > floor && v) { data[i] = 0; n++; continue; }
          if (wy > floor - Math.max(s, 0.25) && v && wy <= floor) { data[i] = hash3(Math.floor(wx / 0.2), Math.floor(wy / 0.2), Math.floor(wz / 0.2), o.seed) < 0.6 ? B.cerna : B.tmavykamen; n++; }
          continue;
        }
        if (sweep && wy > h + rim + s && v) { data[i] = 0; n++; continue; }
        if (rim > 0 && wy > h && wy <= h + rim && !v) { data[i] = hash3(Math.floor(wx / 0.15), Math.floor(wy / 0.15), Math.floor(wz / 0.15), o.seed) < 0.35 ? B.cerna : B.hlina; n++; continue; }
        // ohořelé okolí: povrchová vrstva a listí
        if (v && charP > 0) {
          const top = wy > h + rim - Math.max(s, 0.12) && wy <= h + rim + s;
          const leaf = v === B.listi || v === B.listi_p || v === B.listi_s || v === B.jehlici;
          if ((top || leaf) && hash3(Math.floor(wx / 0.1), Math.floor(wy / 0.1), Math.floor(wz / 0.1), o.seed + 7) < charP) {
            data[i] = leaf ? (hash3(Math.floor(wx / 0.3), 1, Math.floor(wz / 0.3), o.seed) < 0.5 && r < 2.2 ? 0 : B.cerna) : (hash3(Math.floor(wx / 0.08), 2, Math.floor(wz / 0.08), o.seed) < 0.5 ? B.cerna : B.bridlice); n++;
          }
        }
      }
    }
  }
  return n;
}

function genBase(world, seed, L, cx, cy, cz) {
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
    const CELL = 3.5, M = 6.5;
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
      if (h + 16 < oy || h - 1 > oy + size) continue;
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
      if (s >= 2.5 && T.H < 10) continue;   // v dálce drobné stromy nekreslit
      rasterTree(T, s, vx0, vy0, vz0, vx0 + CS, vy0 + CS, vz0 + CS, put, tseed);
    }
  }
  if (!filled) return { uni: 0 };
  return { data };
}
