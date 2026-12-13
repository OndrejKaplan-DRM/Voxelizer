// Deterministický generátor světů (běží ve workeru). Výška ve voxelech, Y nahoru.
import { CS, CS2, CS3 } from '../core/const.js';
import { B } from '../core/palette.js';
import { makeNoise, hash3 } from '../core/noise.js';
import { growTree } from './trees.js';

export const WORLDS = {
  krajina: { name: 'Krajina', cyMin: 0, cyMax: 6, sea: 40, spawn: [0, 0] },
  plocha:  { name: 'Plochá dílna', cyMin: 0, cyMax: 3, sea: -1, spawn: [0, 0] },
};

const cache = new Map();
function ctx(seed) {
  let c = cache.get(seed);
  if (!c) { c = { a: makeNoise(seed), b: makeNoise(seed * 7 + 13), c: makeNoise(seed * 31 + 5) }; cache.set(seed, c); }
  return c;
}

export function heightAt(world, seed, x, z) {
  if (world === 'plocha') return 20;
  const N = ctx(seed);
  const cont = N.a.fbm2(x / 1800, z / 1800, 3);
  const hills = N.b.fbm2(x / 380, z / 380, 5);
  const rr = 1 - Math.abs(N.c.n2(x / 760, z / 760));
  const mount = Math.max(0, cont + 0.15) * rr * rr * 115;
  const h = 42 + cont * 30 + hills * 16 + mount;
  return Math.floor(Math.max(3, Math.min(210, h)));
}

// biom podle výšky a vlhkosti
function moist(seed, x, z) { return ctx(seed).c.fbm2(x / 900 + 50, z / 900 - 50, 2); }

export function genChunk(world, seed, cx, cy, cz) {
  const W = WORLDS[world] || WORLDS.krajina;
  const ox = cx * CS, oy = cy * CS, oz = cz * CS;
  const N = ctx(seed);
  const H = new Int16Array(CS2); let hmax = -1e9, hmin = 1e9;
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const h = heightAt(world, seed, ox + x, oz + z); H[x + z * CS] = h; if (h > hmax) hmax = h; if (h < hmin) hmin = h;
  }
  const sea = W.sea;
  const treeTop = hmax + 30;
  if (oy > treeTop && oy > sea) return null;          // čistý vzduch
  const data = new Uint16Array(CS3);
  let filled = 0;
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const h = H[x + z * CS], wx = ox + x, wz = oz + z;
    // sklon ze sousedů (levně: rozdíl s odhadem o 2 dál)
    const slope = Math.abs(heightAt(world, seed, wx + 2, wz) - h) + Math.abs(heightAt(world, seed, wx, wz + 2) - h);
    const m = moist(seed, wx, wz);
    let top, sub;
    if (world === 'plocha') { top = B.trava; sub = B.hlina; }
    else if (h <= sea + 1) { top = B.pisek; sub = B.pisek; }
    else if (h > 150) { top = B.snih; sub = B.kamen; }
    else if (slope > 7 || h > 122) { top = B.kamen; sub = B.kamen; }
    else { top = m > 0.25 ? B.trava2 : B.trava; sub = B.hlina; }
    const y0 = Math.max(0, oy), y1 = Math.min(oy + CS - 1, Math.max(h, sea));
    for (let y = y0; y <= y1; y++) {
      let v;
      if (y > h) v = y <= sea ? B.voda : 0;
      else if (y === h) v = top;
      else if (y > h - 4) v = sub;
      else if (y < 3) v = B.tmavykamen;
      else {
        v = B.kamen;
        // jeskyně (jen v hloubce)
        if (world !== 'plocha' && y < h - 6) {
          const c = N.a.n3(wx / 42, y / 26, wz / 42) + N.b.n3(wx / 17, y / 17, wz / 17) * 0.3;
          if (c > 0.62) v = 0;
          else if (c < -0.8 && hash3(wx, y, wz, seed) < 0.08) v = B.krystal;
        }
      }
      if (v) { data[x + (y - oy) * CS + z * CS2] = v; filled++; }
    }
  }
  // stromy, keře a květiny: buňky 7×7 sloupců, jeden kandidát na buňku
  if (world !== 'plocha') {
    const put = (x, y, z, v, onlyAir) => {
      const lx = x - ox, ly = y - oy, lz = z - oz;
      if (lx < 0 || ly < 0 || lz < 0 || lx >= CS || ly >= CS || lz >= CS) return;
      const i = lx + ly * CS + lz * CS2;
      if (onlyAir && data[i]) return;
      if (!data[i]) filled++;
      data[i] = v;
    };
    const CELL = 7, M = 12;
    const c0x = Math.floor((ox - M) / CELL), c1x = Math.floor((ox + CS + M) / CELL);
    const c0z = Math.floor((oz - M) / CELL), c1z = Math.floor((oz + CS + M) / CELL);
    for (let gz = c0z; gz <= c1z; gz++) for (let gx = c0x; gx <= c1x; gx++) {
      const r = hash3(gx, 0, gz, seed);
      const tx = gx * CELL + Math.floor(hash3(gx, 1, gz, seed) * CELL), tz = gz * CELL + Math.floor(hash3(gx, 2, gz, seed) * CELL);
      const h = heightAt(world, seed, tx, tz);
      if (h <= sea + 1 || h > 140) continue;
      if (h + 34 < oy || h - 2 > oy + CS) continue;
      const m = moist(seed, tx, tz);
      const forest = ctx(seed).b.fbm2(tx / 260, tz / 260, 2);
      const dens = 0.10 + Math.max(0, forest) * 0.9;
      if (r > dens) {
        if (r < dens + 0.1 && h + 1 >= oy && h + 1 < oy + CS) put(tx, h + 1, tz, hash3(tx, 3, tz, seed) < 0.5 ? B.kvet_r : B.kvet_z, true);
        continue;
      }
      const slope = Math.abs(heightAt(world, seed, tx + 2, tz) - h) + Math.abs(heightAt(world, seed, tx, tz + 2) - h);
      if (slope > 5) continue;
      const s = hash3(gx, 4, gz, seed);
      let sp;
      if (h > 105) sp = s < 0.7 ? 'smrk' : 'borovice';
      else if (m < -0.25) sp = s < 0.08 ? 'baobab' : (s < 0.5 ? 'ker' : 'borovice');
      else if (forest > 0.3) sp = s < 0.45 ? 'buk' : (s < 0.8 ? 'dub' : 'smrk');
      else sp = s < 0.25 ? 'dub' : s < 0.45 ? 'jablon' : s < 0.65 ? 'topol' : s < 0.85 ? 'ker' : 'buk';
      growTree(put, tx, h + 1, tz, sp, (gx * 73856093) ^ (gz * 19349663) ^ seed);
    }
  }
  if (!filled) return null;
  return data;
}
