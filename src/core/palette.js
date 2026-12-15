// Paleta: hodnota voxelu = index do palety (1..65535). Položka = barva RGB + typ materiálu.
// Pevné materiály světa mají pevné indexy (deterministický generátor), ostatní barvy se přidávají za běhu.
import { M_SOLID, M_WATER, M_GLASS, M_LEAVES, M_EMIT } from './const.js';

export const MAXPAL = 65536;
export const B = {};                          // jméno → index
export const pal = {
  n: 1,
  rgb: new Uint8Array(MAXPAL * 3),
  mat: new Uint8Array(MAXPAL),
  name: new Array(MAXPAL),
  ver: 0,
  map: new Map(),                             // (rgb<<3|mat) → index
};

function put(name, hex, mat) {
  const i = pal.n++;
  pal.rgb[i * 3] = (hex >> 16) & 255; pal.rgb[i * 3 + 1] = (hex >> 8) & 255; pal.rgb[i * 3 + 2] = hex & 255;
  pal.mat[i] = mat; pal.name[i] = name;
  const k = hex * 8 + mat; if (!pal.map.has(k)) pal.map.set(k, i);
  if (name) B[name] = i;
  return i;
}

// --- materiály světa (pořadí NEMĚNIT: indexy jsou v uložených světech) ---
put('trava', 0x5f9e3a, M_SOLID);
put('hlina', 0x7a5536, M_SOLID);
put('kamen', 0x80838a, M_SOLID);
put("pisek", 0xdccb8e, M_SOLID);
put('voda', 0x1f5f94, M_WATER);
put('kmen', 0x6b4a2e, M_SOLID);
put('listi', 0x3e7d2c, M_LEAVES);
put('snih', 0xf2f5f8, M_SOLID);
put('led', 0xa9d3ee, M_GLASS);
put('sklo', 0xd8eef5, M_GLASS);
put('lava', 0xff6a1a, M_EMIT);
put('lampa', 0xffe3a0, M_EMIT);
put('cihla', 0xa4483a, M_SOLID);
put('prkna', 0xb98c55, M_SOLID);
put('tmavykamen', 0x4c4f56, M_SOLID);
put('zlato', 0xe8b931, M_SOLID);
put('jehlici', 0x2c5a2e, M_LEAVES);
put('kvet_r', 0xe0457b, M_SOLID);
put('kvet_z', 0xf3d34a, M_SOLID);
put('trava2', 0x7cb342, M_SOLID);
put('mramor', 0xeae6df, M_SOLID);
put('strecha', 0x3d5a80, M_SOLID);
put('oblak', 0xfbfdff, M_SOLID);
put('krystal', 0x9b6bff, M_EMIT);
put('bridlice', 0x5d6470, M_SOLID);
put('jil', 0x9aa4ad, M_SOLID);
put('cerna', 0x1e1f24, M_SOLID);
put('bila', 0xf4f4f4, M_SOLID);
put('pisek_r', 0xc98d5a, M_SOLID);
put('sedlo', 0xc9a66b, M_SOLID);
put('listi_p', 0xd98c2b, M_LEAVES);
put('listi_s', 0x8dbf4a, M_LEAVES);
put('spalenina', 0x3b2a1f, M_SOLID);   // ohořelá zem po výbuchu
put('popel', 0x77726b, M_SOLID);       // popel a saze na povrchu
// 0.9.0: příroda (jen na konec bloku – indexy výše se nesmí posunout)
put('zula', 0x9a958f, M_SOLID); put('piskovec', 0xcfae7f, M_SOLID); put('piskovec2', 0xa9784f, M_SOLID); put('briza', 0xe9e6dc, M_SOLID);
put('muchomurka', 0xd9312b, M_SOLID); put('houba_b', 0xf1ece0, M_SOLID); put('slunecnice', 0xf5c518, M_SOLID); put('semena', 0x5a3b1a, M_SOLID);
put('kopretina', 0xf7f7f2, M_SOLID); put('leknin', 0x3f8a3a, M_SOLID); put('rakos', 0xb9a66a, M_SOLID); put('boruvky', 0x3a4f8c, M_SOLID);
put('kapradi', 0x4f8f3c, M_LEAVES); put('obla', 0x8f8c86, M_SOLID); put('vrba', 0x9fb86a, M_LEAVES); put('levandule', 0x8f72c8, M_SOLID);
put('mak', 0xd8251f, M_SOLID); put('mech', 0x5b7d34, M_SOLID); put('listi_b', 0xa9c95a, M_LEAVES);
export const N_BUILTIN = pal.n;

// --- 216 barev editoru (6×6×6) + 24 šedí ---
for (let r = 0; r < 6; r++) for (let g = 0; g < 6; g++) for (let b = 0; b < 6; b++) put(null, (r * 51) << 16 | (g * 51) << 8 | (b * 51), M_SOLID);
for (let i = 0; i < 24; i++) { const v = Math.round(8 + i * 10.5); put(null, v << 16 | v << 8 | v, M_SOLID); }

// najde nebo přidá barvu; vrací index (při plné paletě nejbližší existující)
export function colorIndex(hex, mat = M_SOLID) {
  const k = hex * 8 + mat;
  const f = pal.map.get(k); if (f) return f;
  if (pal.n < MAXPAL) { const i = put(null, hex, mat); pal.ver++; return i; }
  let best = 1, bd = 1e9; const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
  for (let i = 1; i < pal.n; i++) {
    if (pal.mat[i] !== mat) continue;
    const d = (pal.rgb[i * 3] - r) ** 2 + (pal.rgb[i * 3 + 1] - g) ** 2 + (pal.rgb[i * 3 + 2] - b) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}
export const hexOf = (i) => (pal.rgb[i * 3] << 16) | (pal.rgb[i * 3 + 1] << 8) | pal.rgb[i * 3 + 2];
export const cssOf = (i) => '#' + hexOf(i).toString(16).padStart(6, '0');
export const matOf = (i) => pal.mat[i];

// stav palety pro workery (kopie polí)
export function palSnapshot() { return { n: pal.n, ver: pal.ver, rgb: pal.rgb.slice(0, pal.n * 3), mat: pal.mat.slice(0, pal.n) }; }
// obnovení palety z uložených dat (pořadí indexů musí sedět)
export function palRestore(list) {
  for (const [hex, mat] of list) colorIndex(hex, mat);
}
export function palCustomList() {
  const out = []; for (let i = N_BUILTIN + 240; i < pal.n; i++) out.push([i, hexOf(i), pal.mat[i]]); return out;
}
// přemapování uložených indexů na indexy této relace (vlastní barvy se přidávají v různém pořadí)
export function palRemap(list) {
  if (!list || !list.length) return null;
  let max = 0; for (const [i] of list) if (i > max) max = i;
  const m = new Uint16Array(Math.max(max + 1, N_BUILTIN + 240)); for (let i = 0; i < m.length; i++) m[i] = i;
  let same = true;
  for (const [i, hex, mat] of list) { m[i] = colorIndex(hex, mat); if (m[i] !== i) same = false; }
  return same ? null : m;
}
