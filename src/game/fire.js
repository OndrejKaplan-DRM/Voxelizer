// Požár na mřížce (výchozí buňka 1 m) – čistý modul bez Three.js a DOM (testy v Node: test/u_fire.mjs).
//
// Šíření = událostní Dijkstra („minimum travel time“, Finney 2002) s líným mazáním v binární haldě na typovaných polích:
// buňka má předběžný čas vznícení tIg; když simulační čas dojde k nejmenšímu, buňka vzplane a „relaxuje“ 16 sousedů
// (8 přímých + 8 jezdcových skoků → izotropnější fronta než 8-okolí) časem t + d / R(směr).
// Směrová rychlost R:
//   - vítr: Huygensova elipsa s ohniskem v místě vznícení, R(θ) = R_hlava · (1 − e) / (1 − e·cos θ),
//     poměr délky a šířky LB = 0,936·e^(0,2566·U) + 0,461·e^(−0,1548·U) − 0,397 (Anderson 1983, U = vítr v úrovni plamenů, m/s);
//   - svah: McArthurovo pravidlo – každých +10° do kopce dvojnásobná rychlost, z kopce poloviční;
//   - vlhkost paliva: lineárně k vlhkosti uhasnutí (tráva 25 %, hrabanka 30 %).
// Koruny stromů jsou samostatné entity: rozhoří se od přízemního ohně (smrky snáz), šíří se korunami po větru a házejí
// žhavé částice (spotting) desítky metrů před frontu. Změna podmínek (vítr, voda, výbuch) = „přeplánování“: předběžné
// časy v dotčené oblasti se zahodí a hořící buňky relaxují sousedy znovu s novými rychlostmi.
// Předpověď je tatáž relaxace nad kopií polí bez náhody (izochrony 30 s) – po každém zásahu se přepočte po dávkách.
export const FUELS = [
  { name: 'nic', R0: 0, burnT: 0, I: 0, mx: 1 },
  { name: 'tráva', R0: 0.10, burnT: 10, I: 0.8, mx: 25 },
  { name: 'hrabanka', R0: 0.028, burnT: 40, I: 0.55, mx: 30 },    // lesní opad pod korunami
  { name: 'křoviny', R0: 0.05, burnT: 30, I: 0.9, mx: 28 },
  { name: 'chata', R0: 0.012, burnT: 140, I: 1.0, mx: 45 },
];
export const F_NONE = 0, F_GRASS = 1, F_LITTER = 2, F_SHRUB = 3, F_HOUSE = 4;
export const S_FRESH = 0, S_BURN = 1, S_BURNT = 2, S_SMOLDER = 3;
const INF = 1e30;
// McArthur: R ×= 2^(sklon° / 10), sklon = atan(Δh / d); tabulka pro tg ∈ [−4, 4] po 1/128 (bez atan a pow v nejteplejší smyčce)
const SLOPE_LUT = new Float32Array(1025);
for (let i = 0; i <= 1024; i++) { const t = (i - 512) / 128; SLOPE_LUT[i] = Math.min(5, Math.max(0.3, Math.pow(2, Math.atan(t) * 5.72958))); }
// 16 směrů: dx, dz, d
const DIRS = [];
for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [1, -2], [-1, 2], [-1, -2]]) DIRS.push([dx, dz, Math.hypot(dx, dz)]);

// binární halda na typovaných polích (čas, položka); zastaralé položky se přeskakují při výběru
class Heap {
  constructor(cap = 1 << 16) { this.t = new Float64Array(cap); this.v = new Int32Array(cap); this.n = 0; }
  push(t, v) {
    if (this.n >= this.t.length) { const T = new Float64Array(this.t.length * 2); T.set(this.t); this.t = T; const V = new Int32Array(this.v.length * 2); V.set(this.v); this.v = V; }
    let i = this.n++; const A = this.t, B = this.v;
    while (i > 0) { const p = (i - 1) >> 1; if (A[p] <= t) break; A[i] = A[p]; B[i] = B[p]; i = p; }
    A[i] = t; B[i] = v;
  }
  get top() { return this.n ? this.t[0] : INF; }
  pop() {
    const A = this.t, B = this.v, v = B[0], n = --this.n;
    if (n > 0) {
      const t = A[n], w = B[n]; let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && A[c + 1] < A[c]) c++; if (A[c] >= t) break; A[i] = A[c]; B[i] = B[c]; i = c; }
      A[i] = t; B[i] = w;
    }
    return v;
  }
  clear() { this.n = 0; }
}

export class FireSim {
  constructor({ n = 384, cell = 1, x0 = 0, z0 = 0, seed = 1 } = {}) {
    this.n = n; this.cell = cell; this.x0 = x0; this.z0 = z0; const N = n * n; this.N = N;
    this.elev = new Float32Array(N); this.fuel = new Uint8Array(N); this.load = new Float32Array(N).fill(1);
    this.state = new Uint8Array(N); this.tIg = new Float64Array(N).fill(INF); this.tEnd = new Float32Array(N);
    this.wet = new Float32Array(N);        // vlhkost navíc z vody (%), vysychá
    this.wetT = new Float32Array(N);
    this.tree = new Int32Array(N).fill(-1);   // index stromu, jehož koruna buňku kryje (nejbližší)
    this.char = new Uint8Array(N);          // ohoření 0..255 (zůstává)
    this.heap = new Heap(); this.T = 0;
    this.burnList = []; this.burnPos = new Int32Array(N).fill(-1);
    this.front = [];                        // buňky s konečným tIg (pro globální přeplánování)
    this.inFront = new Uint8Array(N);
    this.trees = []; this.treeGrid = null;
    this.windX = 1; this.windZ = 0; this.U = 3; this.baseM = 8;   // vítr (směr, kam fouká; rychlost v 10 m) a vlhkost paliva (%)
    this.rand = mulberry(seed >>> 0 || 1);
    this.prep();
    this.embers = [];                       // [x0, z0, x1, z1, t0, t1] pro grafiku
    this.events = [];                       // ['torch', i] … pro zvuk a grafiku
    this.stats = { burning: 0, burnt: 0, forest0: 0, forestBurnt: 0, fuel0: 0, torching: 0, ignitions: 0 };
    this.vis = new Uint8Array(N * 4);       // textura RGBA: žár, ohoření, popel, spálená koruna
    this.active = []; this.activeF = new Uint8Array(N);
    this.dirty = null;
    this.fc = null;                         // předpověď
  }
  idx(x, z) { const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell); return i < 0 || j < 0 || i >= this.n || j >= this.n ? -1 : i + j * this.n; }
  cx(c) { return this.x0 + ((c % this.n) + 0.5) * this.cell; }
  cz(c) { return this.z0 + (Math.floor(c / this.n) + 0.5) * this.cell; }
  // terén: výšky a paliva (z generátoru), stromy: [{x, z, CR, H, con}] (con = jehličnan)
  setTerrain(elev, fuel) {
    this.elev.set(elev); this.fuel.set(fuel);
    let f0 = 0; for (let i = 0; i < this.N; i++) if (fuel[i]) f0++;
    this.stats.fuel0 = f0;
  }
  setTrees(list) {
    const n = this.n, c = this.cell;
    this.trees = list.map((t) => ({ ...t, st: 0, tT: INF, tE: 0, cells: [] }));
    const best = new Float32Array(this.N).fill(INF);
    this.trees.forEach((t, k) => {
      const r = t.CR, i0 = Math.floor((t.x - r - this.x0) / c), i1 = Math.floor((t.x + r - this.x0) / c), j0 = Math.floor((t.z - r - this.z0) / c), j1 = Math.floor((t.z + r - this.z0) / c);
      for (let j = Math.max(0, j0); j <= Math.min(n - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(n - 1, i1); i++) {
        const q = i + j * n, d = Math.hypot(this.x0 + (i + 0.5) * c - t.x, this.z0 + (j + 0.5) * c - t.z);
        if (d > r) continue;
        t.cells.push(q);
        if (d < best[q]) { best[q] = d; this.tree[q] = k; }
        if (this.fuel[q] === F_GRASS) this.fuel[q] = F_LITTER;        // pod korunou opad
      }
    });
    // mřížka stromů po 8 m pro hledání sousedních korun
    const G = 8, gn = Math.ceil(n * c / G); this.treeGrid = { G, gn, cells: new Map() };
    this.trees.forEach((t, k) => { const key = Math.floor((t.x - this.x0) / G) + Math.floor((t.z - this.z0) / G) * gn; let a = this.treeGrid.cells.get(key); if (!a) this.treeGrid.cells.set(key, a = []); a.push(k); });
    let f0 = 0; for (let i = 0; i < this.N; i++) if (this.fuel[i]) f0++;
    this.stats.fuel0 = f0; this.stats.forest0 = this.trees.length;
  }
  treesNear(x, z, r, out = []) {
    const g = this.treeGrid; if (!g) return out; out.length = 0;
    const a0 = Math.floor((x - r - this.x0) / g.G), a1 = Math.floor((x + r - this.x0) / g.G), b0 = Math.floor((z - r - this.z0) / g.G), b1 = Math.floor((z + r - this.z0) / g.G);
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) { const L = g.cells.get(a + b * g.gn); if (L) for (const k of L) { const t = this.trees[k]; if (Math.hypot(t.x - x, t.z - z) <= r) out.push(k); } }
    return out;
  }
  // počasí: směr větru (úhel kam fouká, rad), rychlost v 10 m (m/s), vlhkost jemného paliva (%)
  setWeather(dir, U, M, replan = true) {
    const ch = Math.abs(Math.cos(dir) - this.windX) + Math.abs(Math.sin(dir) - this.windZ) > 0.02 || Math.abs(U - this.U) > 0.05 || Math.abs(M - this.baseM) > 0.2;
    this.windX = Math.cos(dir); this.windZ = Math.sin(dir); this.U = U; this.baseM = M;
    this.prep();
    if (ch && replan) this.replanAll();
    if (this.fc) this.fc.stale = true;
  }
  // faktory, které závisí jen na počasí: vítr (otevřeno / pod korunami) a vlhkost paliv při základní vlhkosti
  prep() {
    const W = (Um) => { const LB = Math.min(8, Math.max(1, 0.936 * Math.exp(0.2566 * Um) + 0.461 * Math.exp(-0.1548 * Um) - 0.397)); return { k: 1 + 1.7 * Math.pow(Um, 1.4), e: Math.sqrt(LB * LB - 1) / LB }; };
    this.wO = W(this.U * 0.55); this.wC = W(this.U * 0.3);
    this.fmB = FUELS.map((F) => (this.baseM >= F.mx ? 0 : Math.pow((F.mx - this.baseM) / (F.mx - 4), 1.3)));
  }
  moisture(c) {
    let m = this.baseM;
    const w = this.wet[c]; if (w > 0.01) m += w * Math.exp(-(this.T - this.wetT[c]) / 110);
    return m;
  }
  // rychlost šíření z buňky a do sousední b ve směru (ux, uz), vzdálenost d (m) → m/s
  ros(a, b, ux, uz, d) {
    const f = this.fuel[b]; if (!f) return 0;
    const F = FUELS[f];
    let fm;
    if (this.wet[b] > 0.01) { const M = this.moisture(b); if (M >= F.mx) return 0; fm = Math.pow((F.mx - M) / (F.mx - 4), 1.3); }
    else { fm = this.fmB[f]; if (!fm) return 0; }
    // vítr v úrovni plamenů (pod korunami slabší); hlava R0·(1 + 1,7·Um^1,4) → suchá tráva při 5 m/s ≈ 0,6 m/s,
    // 8 m/s ≈ 1,1 m/s (řádově jako model CSIRO pro travní požáry, jen pomaleji kvůli hratelnosti)
    const w = this.tree[b] >= 0 ? this.wC : this.wO, e = w.e;
    const Rh = F.R0 * w.k * fm * Math.min(1.4, 0.6 + 0.4 * this.load[b]);
    const cos = ux * this.windX + uz * this.windZ;
    const t = (this.elev[b] - this.elev[a]) / d, li = (t * 128 + 512) | 0;
    return Rh * (1 - e) / (1 - e * cos) * SLOPE_LUT[li < 0 ? 0 : li > 1024 ? 1024 : li];
  }
  schedule(c, t) {
    if (t >= this.tIg[c] || this.state[c] !== S_FRESH || !this.fuel[c]) return;
    this.tIg[c] = t; this.heap.push(t, c);
    if (!this.inFront[c]) { this.inFront[c] = 1; this.front.push(c); }
  }
  relax(c, t0, minT = 0) {
    const n = this.n, i = c % n, j = (c - i) / n, cs = this.cell;
    for (let k = 0; k < 16; k++) {
      const D = DIRS[k], ii = i + D[0], jj = j + D[1];
      if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
      const b = ii + jj * n; if (this.state[b] !== S_FRESH || !this.fuel[b]) continue;
      const d = D[2] * cs, R = this.ros(c, b, D[0] / D[2], D[1] / D[2], d);
      if (R < 1e-5) continue;
      this.schedule(b, Math.max(minT, t0 + d / R));
    }
  }
  // zapálení v bodě (m) v čase t (výchozí teď), poloměr r (m)
  ignite(x, z, t = this.T, r = 0) {
    const c0 = this.idx(x, z); if (c0 < 0) return 0;
    let k = 0;
    if (r <= 0) { if (this.fuel[c0] && this.state[c0] === S_FRESH) { this.schedule(c0, t); k++; } return k; }
    this.forCells(x, z, r, (c) => { if (this.fuel[c] && this.state[c] === S_FRESH) { this.schedule(c, t + this.rand() * 0.5); k++; } });
    return k;
  }
  forCells(x, z, r, fn) {
    const n = this.n, cs = this.cell, i0 = Math.max(0, Math.floor((x - r - this.x0) / cs)), i1 = Math.min(n - 1, Math.floor((x + r - this.x0) / cs));
    const j0 = Math.max(0, Math.floor((z - r - this.z0) / cs)), j1 = Math.min(n - 1, Math.floor((z + r - this.z0) / cs));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(this.x0 + (i + 0.5) * cs - x, this.z0 + (j + 0.5) * cs - z); if (d <= r) fn(i + j * n, d); }
  }
  addBurn(c) { if (this.burnPos[c] >= 0) return; this.burnPos[c] = this.burnList.length; this.burnList.push(c); }
  delBurn(c) { const p = this.burnPos[c]; if (p < 0) return; const last = this.burnList.pop(); if (last !== c) { this.burnList[p] = last; this.burnPos[last] = p; } this.burnPos[c] = -1; }
  touch(c) { if (!this.activeF[c]) { this.activeF[c] = 1; this.active.push(c); } }
  burnCell(c, t) {
    this.state[c] = S_BURN; this.stats.ignitions++;
    const F = FUELS[this.fuel[c]];
    this.tEnd[c] = t + F.burnT * (0.75 + 0.5 * this.rand()) * Math.sqrt(Math.max(0.2, this.load[c]));
    this.addBurn(c); this.touch(c);
    this.relax(c, t);
    // koruna nad buňkou: šance na rozhoření (jehličnany snáz, sucho a vítr víc)
    const k = this.tree[c];
    if (k >= 0) { const tr = this.trees[k]; if (tr.st === 0 && tr.tT >= INF) { const dry = Math.max(0, 1 - this.moisture(c) / 25); const p = (tr.con ? 0.8 : 0.35) * (0.4 + 0.6 * dry) * (0.7 + 0.06 * this.U); if (this.rand() < p) this.scheduleTree(k, t + 3 + this.rand() * 6); } }
  }
  scheduleTree(k, t) { const tr = this.trees[k]; if (tr.st !== 0 || t >= tr.tT) return; tr.tT = t; this.heap.push(t, this.N + k); }
  torch(k, t) {
    const tr = this.trees[k]; if (tr.st !== 0) return;
    tr.st = 1; tr.tE = t + 18 + this.rand() * 22 * (tr.con ? 1 : 0.7); this.stats.torching++;
    this.events.push(['torch', k]);
    for (const c of tr.cells) { this.touch(c); if (this.state[c] === S_FRESH && this.fuel[c]) this.schedule(c, t + this.rand() * 2); }
    // sousední koruny po větru: rychlost korunového požáru (≈ 0,06 · (1 + 1,2·U^1,2) m/s v hlavě), elipsa s LB 2–5
    const U = this.U, Rh = 0.06 * (1 + 1.2 * Math.pow(U, 1.2)), LB = Math.min(5, 1 + 0.35 * U), e = Math.sqrt(LB * LB - 1) / LB;
    const near = this.treesNear(tr.x, tr.z, tr.CR + 7 + U * 1.2, this._tn || (this._tn = []));
    for (const q of near) {
      if (q === k) continue; const o = this.trees[q]; if (o.st !== 0) continue;
      const dx = o.x - tr.x, dz = o.z - tr.z, d = Math.max(0.5, Math.hypot(dx, dz) - tr.CR - o.CR);
      const cos = (dx * this.windX + dz * this.windZ) / Math.max(1e-6, Math.hypot(dx, dz));
      const wetO = this.moisture(this.idx(o.x, o.z) < 0 ? 0 : this.idx(o.x, o.z));
      if (wetO > 25) continue;
      const R = Rh * (1 - e) / (1 - e * cos) * (o.con ? 1.3 : 0.8);
      this.scheduleTree(q, t + d / R + this.rand() * 2);
    }
  }
  // posun simulace do času T (s)
  step(T) {
    const H = this.heap; this._dt = Math.max(0, Math.min(0.25, T - this.T));
    // rozpočet ~2 ms: hromadné vzplanutí (desítky korun naráz) se rozloží do několika snímků, časy událostí zůstávají
    let guard = 0; const t0 = performance.now();
    while (H.top <= T && guard++ < 200000) {
      if ((guard & 63) === 0 && performance.now() - t0 > 2) break;
      const t = H.top, v = H.pop();
      if (v >= this.N) { const k = v - this.N, tr = this.trees[k]; if (tr.st === 0 && tr.tT === t) this.torch(k, t); continue; }
      if (this.state[v] !== S_FRESH || this.tIg[v] !== t) continue;
      this.burnCell(v, t);
    }
    this.T = T;
    // dohořívání, doutnání
    for (let p = this.burnList.length - 1; p >= 0; p--) {
      const c = this.burnList[p];
      if (this.state[c] === S_BURN && T >= this.tEnd[c]) { this.state[c] = S_BURNT; this.delBurn(c); this.fuel[c] = F_NONE; this.stats.burnt++; this.touch(c); }
      else if (this.state[c] === S_SMOLDER && T >= this.tEnd[c]) {
        this.delBurn(c);
        const M = this.moisture(c);
        if (M < FUELS[this.fuel[c]].mx * 0.7 && this.rand() < 0.45 * this.load[c]) { this.state[c] = S_FRESH; this.tIg[c] = INF; this.schedule(c, T); }   // znovu vzplane
        else { this.state[c] = S_FRESH; this.tIg[c] = INF; this.touch(c); }
      }
    }
    // koruny dohořely, spotting
    let torching = 0;
    for (let k = 0; k < this.trees.length; k++) {
      const tr = this.trees[k]; if (tr.st !== 1) continue;
      if (T >= tr.tE) { tr.st = 2; this.stats.forestBurnt++; for (const c of tr.cells) this.touch(c); continue; }
      torching++;
      if (this.rand() < (this._dt || 0.05) * (0.5 + this.U * 0.12)) this.ember(tr, T);
    }
    this.stats.torching = torching; this.stats.burning = this.burnList.length;
  }
  ember(tr, T) {
    const U = Math.max(0.5, this.U), r = this.rand(), d = (5 + 26 * r * r) * (0.45 + U / 7);
    const a = Math.atan2(this.windZ, this.windX) + (this.rand() + this.rand() - 1) * 0.45;
    const x1 = tr.x + Math.cos(a) * d, z1 = tr.z + Math.sin(a) * d, ft = d / (U + 2) + 0.8;
    this.embers.push([tr.x, tr.z, x1, z1, T, T + ft, tr.H]);
    const c = this.idx(x1, z1); if (c < 0 || !this.fuel[c] || this.state[c] !== S_FRESH) return;
    const F = FUELS[this.fuel[c]], M = this.moisture(c); if (M >= F.mx * 0.8) return;
    const p = (this.fuel[c] === F_GRASS ? 0.32 : this.fuel[c] === F_HOUSE ? 0.15 : 0.18) * (1 - M / F.mx);
    if (this.rand() < p) this.schedule(c, T + ft);
  }
  // přeplánování oblasti (výbuch, voda): předběžné časy zahodit, hořící buňky v okolí relaxují znovu
  replanArea(x, z, r) {
    this.forCells(x, z, r, (c) => { if (this.state[c] === S_FRESH) this.tIg[c] = INF; });
    this.forCells(x, z, r + 3 * this.cell, (c) => { if (this.state[c] === S_BURN) this.relax(c, this.tIg[c], this.T); });
    for (const k of this.treesNear(x, z, r + 8, [])) { const t = this.trees[k]; if (t.st === 1) this.torchRelax(k); }
    if (this.fc) this.fc.stale = true;
  }
  torchRelax(k) { const tr = this.trees[k]; for (const c of tr.cells) if (this.state[c] === S_FRESH && this.fuel[c]) this.schedule(c, this.T + 1 + this.rand() * 2); }
  replanAll() {
    for (const c of this.front) { if (this.state[c] === S_FRESH) this.tIg[c] = INF; this.inFront[c] = 0; }
    this.front.length = 0;
    for (const c of this.burnList) if (this.state[c] === S_BURN) this.relax(c, this.tIg[c], this.T);
    for (let k = 0; k < this.trees.length; k++) if (this.trees[k].st === 1) this.torchRelax(k);
    if (this.fc) this.fc.stale = true;
  }
  // výbuch: I = { Rc (poloměr pásu bez paliva: kráter + výhoz), rOut (sfouknutí plamenů, P > 35 kPa), rScat (rozmetání paliva, P > 70 kPa), rTree (koruny pryč, P > 50 kPa), rIgn (ohnivá koule) }
  blast(x, z, I) {
    let out = 0, cleared = 0;
    this.forCells(x, z, I.rOut, (c, d) => {
      if (d <= I.Rc) {                               // protipožární pás: zemina, žádné palivo
        if (this.state[c] === S_BURN || this.state[c] === S_SMOLDER) this.delBurn(c);
        this.state[c] = S_BURNT; this.fuel[c] = F_NONE; this.tIg[c] = INF; this.char[c] = Math.max(this.char[c], 90); this.touch(c); cleared++;
        return;
      }
      if (d <= I.rScat && this.fuel[c] && this.state[c] !== S_BURNT) this.load[c] *= 0.45;
      if (this.state[c] === S_BURN && d <= I.rOut) {          // plameny sfouknuté → doutná, může znovu vzplanout
        this.state[c] = S_SMOLDER; this.tEnd[c] = this.T + 4 + this.rand() * 9; this.load[c] *= 0.6; this.touch(c); out++;
      }
    });
    // koruny: zlomené a vyvrácené stromy (padlé kmeny ponecháme jako palivo na zemi, koruny pryč)
    for (const k of this.treesNear(x, z, I.rTree, [])) {
      const t = this.trees[k]; if (t.st === 2 && !t.gone) continue;
      if (t.st === 1) { this.stats.torching--; }
      t.st = 2; t.gone = true; t.tT = INF;
      for (const c of t.cells) if (this.tree[c] === k) this.tree[c] = -1;
    }
    // ohnivá koule zapálí okraj (jen mimo kráter)
    if (I.rIgn > I.Rc) this.forCells(x, z, I.rIgn, (c, d) => { if (d > I.Rc && this.state[c] === S_FRESH && this.fuel[c] && this.rand() < 0.08) this.schedule(c, this.T + 0.5 + this.rand()); });
    this.replanArea(x, z, I.rOut + 2);
    return { out, cleared };
  }
  // voda (vodní vak): vlhkost +amount % v kruhu, hořící buňky uhasnou
  soak(x, z, r, amount = 70) {
    let out = 0;
    this.forCells(x, z, r, (c, d) => {
      const k = 1 - 0.5 * (d / r) ** 2;
      this.wet[c] = Math.max(this.wet[c] * Math.exp(-(this.T - this.wetT[c]) / 110), 0) + amount * k; this.wetT[c] = this.T;
      if (this.state[c] === S_BURN || this.state[c] === S_SMOLDER) { this.delBurn(c); this.state[c] = S_FRESH; this.tIg[c] = INF; this.load[c] *= 0.7; out++; }
      this.touch(c);
    });
    for (const k of this.treesNear(x, z, r, [])) { const t = this.trees[k]; if (t.st === 1) { t.st = 2; t.half = true; this.stats.torching--; } }
    this.replanArea(x, z, r + 2);
    return out;
  }
  // déšť: vlhkost všude, hoření rychle končí
  rain(M) { this.setWeather(Math.atan2(this.windZ, this.windX), this.U, M); for (const c of this.burnList) this.tEnd[c] = Math.min(this.tEnd[c], this.T + 3 + this.rand() * 8); }
  // intenzita hoření buňky 0..1 v čase T (pro grafiku, teplo, zvuk)
  intensity(c) {
    const s = this.state[c]; if (s !== S_BURN) return s === S_SMOLDER ? 0.12 : 0;
    const F = FUELS[this.fuel[c]] || FUELS[1], t = this.T - this.tIg[c], L = this.tEnd[c] - this.tIg[c];
    const up = Math.min(1, t / 1.5), down = Math.min(1, Math.max(0, (this.tEnd[c] - this.T) / (0.45 * L)));
    let I = F.I * up * (0.35 + 0.65 * down);
    const k = this.tree[c]; if (k >= 0 && this.trees[k].st === 1) I = Math.min(1, I + 0.35);
    return I;
  }
  // teplo v bodě (pro hráče, zvířata): součet intenzit / vzdálenost², do r metrů
  heatAt(x, z, r = 7) {
    let h = 0; this.forCells(x, z, r, (c, d) => { if (this.state[c] === S_BURN) h += this.intensity(c) / (0.6 + d * d); });
    for (const k of this.treesNear(x, z, r + 4, this._hn || (this._hn = []))) { const t = this.trees[k]; if (t.st === 1) { const d = Math.hypot(t.x - x, t.z - z); h += 2.5 / (1 + d * d * 0.5); } }
    return h;
  }
  // grafika: RGBA textura (žár, ohoření, popel, spálená koruna) jen pro aktivní buňky; vrací obdélník změn
  writeTexture() {
    const V = this.vis, A = this.active, n = this.n; let x0 = n, z0 = n, x1 = -1, z1 = -1;
    let w = 0;
    for (let p = 0; p < A.length; p++) {
      const c = A[p], s = this.state[c], o = c * 4;
      const I = this.intensity(c);
      if (s === S_BURN || s === S_SMOLDER) this.char[c] = Math.min(255, this.char[c] + 9);
      const ash = s === S_BURNT ? Math.min(255, Math.max(0, (this.T - this.tEnd[c] - 2) * 9)) : 0;
      const k = this.tree[c]; let cn = V[o + 3];
      if (k >= 0) { const t = this.trees[k]; if (t.st === 1) cn = Math.min(255, 255 * (this.T - t.tT) / Math.max(4, (t.tE - t.tT) * 0.8)); else if (t.st === 2 && !t.half) cn = 255; }
      const wet = this.wet[c] > 1 ? Math.min(1, this.wet[c] * Math.exp(-(this.T - this.wetT[c]) / 110) / 40) : 0;
      V[o] = Math.round(I * 255); V[o + 1] = this.char[c]; V[o + 2] = Math.max(ash, Math.round(wet * 120)); V[o + 3] = cn;
      const i = c % n, j = (c - i) / n; if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < z0) z0 = j; if (j > z1) z1 = j;
      // zůstává aktivní: hoří, doutná, chladne (popel), koruna dohořívá, vysychá
      const keep = s === S_BURN || s === S_SMOLDER || (s === S_BURNT && ash < 255) || (k >= 0 && this.trees[k].st === 1) || wet > 0.02;
      if (keep) A[w++] = c; else this.activeF[c] = 0;
    }
    A.length = w;
    return x1 < 0 ? null : [x0, z0, x1 - x0 + 1, z1 - z0 + 1];
  }
  // --- předpověď (minimum travel time bez náhody), po dávkách v rozpočtu ms ---
  forecastStart(horizon = 240) {
    const N = this.N;
    const fc = this.fc && this.fc.A.length === N ? this.fc : { A: new Float64Array(N), heap: new Heap(1 << 15) };   // Float64: časy z haldy se porovnávají přesně
    fc.A.fill(INF); fc.heap.clear(); fc.T0 = this.T; fc.H = horizon; fc.done = false; fc.stale = false; fc.pops = 0; fc.prev = fc.list || []; fc.list = [];
    for (const c of this.burnList) if (this.state[c] === S_BURN) { fc.A[c] = this.T; fc.heap.push(this.T, c); }
    for (const c of this.front) if (this.state[c] === S_FRESH && this.tIg[c] < INF) { const t = Math.max(this.T, this.tIg[c]); if (t < fc.A[c]) { fc.A[c] = t; fc.heap.push(t, c); } }
    for (const tr of this.trees) if (tr.st === 1) for (const c of tr.cells) if (this.state[c] === S_FRESH && fc.A[c] > this.T + 1) { fc.A[c] = this.T + 1; fc.heap.push(this.T + 1, c); }
    this.fc = fc; return fc;
  }
  forecastStep(budgetMs = 2) {
    const fc = this.fc; if (!fc || fc.done) return true;
    const H = fc.heap, A = fc.A, n = this.n, cs = this.cell, lim = fc.T0 + fc.H, t0 = performance.now();
    let k = 0;
    while (H.n) {
      if ((++k & 255) === 0 && performance.now() - t0 > budgetMs) return false;
      const t = H.top, c = H.pop();
      if (t !== A[c]) continue;
      if (t > lim) { fc.done = true; break; }
      fc.pops++; fc.list.push(c);
      const i = c % n, j = (c - i) / n;
      for (let q = 0; q < 16; q++) {
        const D = DIRS[q], ii = i + D[0], jj = j + D[1];
        if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
        const b = ii + jj * n; if (this.state[b] !== S_FRESH || !this.fuel[b]) continue;
        const d = D[2] * cs; let R = this.ros(c, b, D[0] / D[2], D[1] / D[2], d);
        if (this.tree[b] >= 0 && this.trees[this.tree[b]].st === 0) R *= 1.6;   // korunový požár zrychlí frontu (střední hodnota)
        if (R < 1e-5) continue;
        const tb = t + d / R; if (tb < A[b]) { A[b] = tb; H.push(tb, b); }
      }
    }
    fc.done = true; return true;
  }
  // pomocné: stav pro uložení výsledku a testy
  burntArea() { return this.stats.burnt * this.cell * this.cell; }
}
function mulberry(a) { return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
