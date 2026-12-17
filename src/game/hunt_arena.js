// Hon (0.10.0): aréna na volném prostranství – mřížka 2 m položená na terén (kostky sedí na svahu jako cukr),
// žulové pomníky (nezničitelné), dřevěné bedny, cihlové zídky, betonové bloky a billboardy Nafoukanců.
// Odolnost je fyzika: překážka povolí, když ji přetlak (Kingery–Bulmash) přetíží: dmg += P / pevnost; zničeno při dmg ≥ 1.
// Stínění: co stojí za jinou překážkou, dostane jen ~¼ přetlaku (vlna se za zdí ohne a zeslábne) – proto se v Honu
// schováváš za zdí a výbuch „končí“ na první překážce jako v Bombermanovi. Kolize přes HOOK fyziky: dotaz O(1) v buňkách.
import * as THREE from 'three';
import { HOOK } from '../play/physics.js';
import { heightAt, waterAt, forestAt } from '../world/gen.js';
import { overpressure } from '../fx/blast.js';
import { SHARED } from '../render/voxmat.js';
import { sfx } from '../audio/audio.js';
import { pal } from '../core/palette.js';
import { M_WATER } from '../core/const.js';

export const S = 2.0, GAP = 0.08;
// t: 1 žula, 2 bedna, 3 cihla, 4 beton, 5 billboard, 6 příroda (strom, balvan – blokuje, nekreslí se tady)
export const KIND = [null,
  { id: 'zula', name: 'žulový pomník', P: Infinity, h: 3.0, drop: 0, deb: [0x77736e, 0x5f5b57] },
  { id: 'bedna', name: 'dřevěná bedna', P: 100, h: 1.7, drop: 0.32, deb: [0x8a5a2b, 0xa8743a, 0x6e4520], snd: 'crate.break' },
  { id: 'cihla', name: 'cihlová zídka', P: 300, h: 2.3, drop: 0.38, deb: [0x9a3a22, 0xb4553a, 0xc9b8a0], snd: 'debris.stone' },
  { id: 'beton', name: 'betonový blok', P: 900, h: 2.0, drop: 0.6, deb: [0x9a9a96, 0x7a7a76, 0xc8b030], snd: 'debris.stone' },
  { id: 'billboard', name: 'billboard', P: 60, h: 3.4, drop: 0, deb: [0xe8e0d0, 0x3050a0, 0xd03030], snd: 'crate.break' },
];
const SHADE = (nx, ny) => (ny > 0.5 ? 1 : ny < -0.5 ? 0.55 : Math.abs(nx) > 0.5 ? 0.82 : 0.7);

// procedurální textury (plátno 128², bez souborů)
function tex(draw) { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); draw(g); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.magFilter = THREE.NearestFilter; t.generateMipmaps = true; return t; }
const R0 = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 1 | s) + 0x6d2b79f5) >>> 0) / 4294967296);
const TEX = {
  zula: () => tex((g) => { const r = R0(7); g.fillStyle = '#7c7873'; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 900; i++) { const v = 90 + r() * 90 | 0; g.fillStyle = `rgb(${v},${v - 4},${v - 9})`; g.fillRect(r() * 128, r() * 128, 2, 2); } g.fillStyle = '#5e5a55'; g.fillRect(0, 0, 128, 10); g.fillRect(0, 118, 128, 10); }),
  bedna: () => tex((g) => { g.fillStyle = '#9a6a35'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#6b4520'; g.lineWidth = 3; for (let y = 0; y < 128; y += 21) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke(); } g.fillStyle = '#7a5028'; g.fillRect(0, 0, 128, 14); g.fillRect(0, 114, 128, 14); g.fillRect(0, 0, 14, 128); g.fillRect(114, 0, 14, 128); g.lineWidth = 12; g.strokeStyle = '#7a5028'; g.beginPath(); g.moveTo(10, 10); g.lineTo(118, 118); g.stroke(); g.fillStyle = '#2a2a2a'; for (const [x, y] of [[7, 7], [121, 7], [7, 121], [121, 121]]) g.fillRect(x - 2, y - 2, 4, 4); }),
  cihla: () => tex((g) => { g.fillStyle = '#cfc3ad'; g.fillRect(0, 0, 128, 128); const r = R0(3); for (let row = 0; row < 8; row++) for (let k = -1; k < 4; k++) { const x = k * 32 + (row % 2 ? 16 : 0) + 1, y = row * 16 + 1, v = r(); g.fillStyle = `rgb(${150 + v * 40 | 0},${55 + v * 25 | 0},${35 + v * 15 | 0})`; g.fillRect(x, y, 30, 14); } }),
  beton: () => tex((g) => { const r = R0(11); g.fillStyle = '#9d9d98'; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 500; i++) { const v = 130 + r() * 50 | 0; g.fillStyle = `rgba(${v},${v},${v - 3},0.5)`; g.fillRect(r() * 128, r() * 128, 3, 3); } g.fillStyle = '#6d6d68'; for (const [x, y] of [[32, 40], [96, 40], [32, 88], [96, 88]]) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); } for (let x = -16; x < 144; x += 24) { g.fillStyle = '#d8b820'; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 12, 0); g.lineTo(x + 2, 14); g.lineTo(x - 10, 14); g.fill(); g.fillStyle = '#222'; g.beginPath(); g.moveTo(x + 12, 0); g.lineTo(x + 24, 0); g.lineTo(x + 14, 14); g.lineTo(x + 2, 14); g.fill(); } }),
};
// krychle 1 m se stínováním stěn ve vrcholech (scéna nemá světla; jas noci řídí material.color)
function shadedBox() {
  const g = new THREE.BoxGeometry(1, 1, 1), n = g.attributes.normal, c = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) { const s = SHADE(n.getX(i), n.getY(i)); c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = s; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.translate(0, 0.5, 0); return g;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), _e = new THREE.Euler();

export class Arena {
  constructor(wm, N, level, R) {
    this.wm = wm; this.N = N; this.R = R; this.t = 0;
    this.G = new Uint8Array(N * N); this.D = new Float32Array(N * N); this.base = new Float32Array(N * N); this.top = new Float32Array(N * N);
    this.inst = new Int32Array(N * N).fill(-1); this.fall = new Float32Array(N * N); this.boards = new Map(); this.onDrop = null; this.onBreak = null; this.recheck = [];
    this.site(level);
    this.layout(level);
    this.meshes();
    HOOK.solid = (x0, y0, z0, x1, y1, z1) => this.solid(x0, y0, z0, x1, y1, z1);
  }
  // louka: suchý, mírný čtverec N·S kolem místa před hráčem (spirála do 500 m), počátek zarovnaný na kolizní mřížku
  site() {
    const w = this.wm, pl = w.player.p, L = this.N * S, h = (x, z) => heightAt(w.type, w.seed, x, z);
    const ok = (cx, cz) => { let lo = 1e9, hi = -1e9; for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) { const x = cx - L / 2 + a * L / 4, z = cz - L / 2 + b * L / 4, y = h(x, z); if (waterAt(w.type, w.seed, x, z) > y - 0.4 || forestAt(w.type, w.seed, x, z) > 0.1) return false; lo = Math.min(lo, y); hi = Math.max(hi, y); } return hi - lo < L * 0.14; };   // louka: bez vody a lesa, mírný sklon
    let cx = pl.x, cz = pl.z;
    search: for (let r = 0; r < 500; r += 16) for (let q = 0, m = Math.max(1, Math.round(r / 8)); q < m; q++) { const a = q / m * 6.283, x = pl.x + Math.cos(a) * r, z = pl.z + Math.sin(a) * r; if (ok(x, z)) { cx = x; cz = z; break search; } }
    this.X0 = Math.round((cx - L / 2) / 0.08) * 0.08; this.Z0 = Math.round((cz - L / 2) / 0.08) * 0.08; this.cx = cx; this.cz = cz;
  }
  idx(i, j) { return i + j * this.N; }
  inside(i, j) { return i >= 0 && j >= 0 && i < this.N && j < this.N; }
  cell(x, z) { return [Math.floor((x - this.X0) / S), Math.floor((z - this.Z0) / S)]; }
  center(i, j) { return [this.X0 + (i + 0.5) * S, this.Z0 + (j + 0.5) * S]; }
  ground(x, z) { const w = this.wm, a = w.animals && w.animals.groundAt(x, z, 400); return a != null ? a : heightAt(w.type, w.seed, x, z); }
  free(i, j) { return this.inside(i, j) && this.G[this.idx(i, j)] === 0; }
  // rozložení: pomníky na lichých buňkách (část chybí – volné prostranství, ne bludiště), zbytek bedny/cihly/beton,
  // volné zóny pro hráče (roh) a Nafoukance; příroda (stromy, balvany) blokuje buňky, ve kterých stojí
  layout(level) {
    const N = this.N, R = this.R, w = this.wm;
    const safe = new Set(); const keep = (ci, cj, r) => { for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) if (this.inside(i, j)) safe.add(this.idx(i, j)); };
    this.start = [1, 1]; keep(1, 1, 2);
    this.spawns = [[N - 2, N - 2], [N - 2, 1], [1, N - 2], [N >> 1, N >> 1], [N >> 1, N - 2], [N - 2, N >> 1]]; for (const [i, j] of this.spawns) keep(i, j, 1);
    const pB = Math.min(0.5, 0.18 + level * 0.07), pC = Math.min(0.3, 0.06 + level * 0.05), fill = 0.44;   // volné prostranství: víc než polovina buněk zůstane volná
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = this.idx(i, j); if (safe.has(k)) continue;
      if (i % 2 === 1 && j % 2 === 1 && i > 0 && j > 0 && i < N - 1 && j < N - 1) { if (R() < 0.75) this.G[k] = 1; continue; }
      if (R() < fill) { const r = R(); this.G[k] = r < pC ? 4 : r < pC + pB ? 3 : 2; }
    }
    // příroda: pevný voxel v buňce 0,5–1,6 m nad zemí (kmen, balvan) = blokovaná buňka
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = this.idx(i, j); if (this.G[k] === 0 && this.natural(i, j)) this.G[k] = 6; }
    for (let k = 0; k < N * N; k++) this.place(k);
  }
  natural(i, j) {
    const [x, z] = this.center(i, j), g = this.ground(x, z), lod = this.wm.lod;
    for (const dy of [0.5, 1.0, 1.6]) { const v = lod.sample(Math.floor(x / 0.01), Math.floor((g + dy) / 0.01), Math.floor(z / 0.01)); if (v > 0 && pal.mat[v] !== M_WATER) return true; }
    return false;
  }
  // výška překážky: spodek pod nejnižším rohem (zapuštění 0,25 m), vršek nad nejvyšším rohem
  place(k) {
    const t = this.G[k]; if (!t || t === 6) { this.base[k] = this.top[k] = 0; return; }
    const i = k % this.N, j = (k / this.N) | 0, x0 = this.X0 + i * S + GAP, z0 = this.Z0 + j * S + GAP, x1 = x0 + S - 2 * GAP, z1 = z0 + S - 2 * GAP;
    let lo = 1e9, hi = -1e9; for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [(x0 + x1) / 2, (z0 + z1) / 2]]) { const y = this.ground(x, z); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    this.base[k] = lo - 0.25; this.top[k] = hi + KIND[t].h;
  }
  meshes() {
    const w = this.wm; this.mesh = [];
    const geo = shadedBox(); this.geo = geo;
    for (let t = 1; t <= 4; t++) {
      const n = this.G.reduce((s, v) => s + (v === t ? 1 : 0), 0) + 4;
      const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map: TEX[KIND[t].id](), vertexColors: true }), n);
      m.count = 0; m.frustumCulled = false; this.mesh[t] = m; w.scene.add(m);
    }
    for (let k = 0; k < this.N * this.N; k++) if (this.G[k] >= 1 && this.G[k] <= 4) this.instance(k);
    for (let t = 1; t <= 4; t++) { this.mesh[t].instanceMatrix.needsUpdate = true; if (this.mesh[t].instanceColor) this.mesh[t].instanceColor.needsUpdate = true; }
  }
  instance(k) {
    const t = this.G[k], m = this.mesh[t], n = m.count++; this.inst[k] = n; m.userData[n] = k; this.matrix(k); m.setColorAt(n, _c.setScalar(1));
  }
  matrix(k, wob = 0) {
    const t = this.G[k], m = this.mesh[t]; if (!m || this.inst[k] < 0) return;
    const i = k % this.N, j = (k / this.N) | 0, [x, z] = this.center(i, j), sz = S - 2 * GAP;
    _q.setFromEuler(_e.set(wob * Math.sin(k * 7.1), 0, wob * Math.cos(k * 3.3)));
    _m.compose(_p.set(x, this.base[k], z), _q, _s.set(sz, this.top[k] - this.base[k], sz)); m.setMatrixAt(this.inst[k], _m); m.instanceMatrix.needsUpdate = true;
  }
  // kolize: pevné buňky v dosahu AABB (s mezerou mezi kvádry)
  solid(x0, y0, z0, x1, y1, z1) {
    const N = this.N, i0 = Math.floor((x0 - this.X0) / S), i1 = Math.floor((x1 - this.X0 - 1e-6) / S), j0 = Math.floor((z0 - this.Z0) / S), j1 = Math.floor((z1 - this.Z0 - 1e-6) / S);
    if (i1 < 0 || j1 < 0 || i0 >= N || j0 >= N) return false;
    for (let j = Math.max(0, j0); j <= Math.min(N - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(N - 1, i1); i++) {
      const k = i + j * N, t = this.G[k]; if (!t || t === 6) continue;
      const bx0 = this.X0 + i * S + GAP, bz0 = this.Z0 + j * S + GAP;
      if (x1 > bx0 && x0 < bx0 + S - 2 * GAP && z1 > bz0 && z0 < bz0 + S - 2 * GAP && y1 > this.base[k] && y0 < this.top[k]) return true;
    }
    return false;
  }
  // stínění: leží na úsečce A→B (ve 2D) jiná pevná buňka než koncové? (DDA po buňkách)
  shielded(ax, az, bx, bz) {
    const N = this.N; let [i, j] = this.cell(ax, az); const [ti, tj] = this.cell(bx, bz);
    const dx = bx - ax, dz = bz - az, sx = Math.sign(dx), sz = Math.sign(dz), L = Math.hypot(dx, dz) || 1e-6;
    const tdx = sx ? Math.abs(S / dx) : Infinity, tdz = sz ? Math.abs(S / dz) : Infinity;
    let tx = sx ? ((sx > 0 ? this.X0 + (i + 1) * S - ax : ax - (this.X0 + i * S)) / Math.abs(dx)) : Infinity, tz = sz ? ((sz > 0 ? this.Z0 + (j + 1) * S - az : az - (this.Z0 + j * S)) / Math.abs(dz)) : Infinity;
    for (let n = 0; n < 4 * N && L > 0.5; n++) {
      if (tx < tz) { if (tx > 1) break; i += sx; tx += tdx; } else { if (tz > 1) break; j += sz; tz += tdz; }
      if (i === ti && j === tj) break;
      if (!this.inside(i, j)) continue;
      const t = this.G[i + j * N]; if (t && t !== 5) return true;   // billboard je plachta: vlnu nezastaví
    }
    return false;
  }
  // výbuch: poškození překážek přetlakem (stínění ¼), zničené → úlomky, prach, možná power-up; sesednutí nad krátery
  blast(x, y, z, I) {
    const N = this.N, reach = I.k * 7.5, [ci, cj] = this.cell(x, z), r = Math.ceil(reach / S) + 1, broken = [];
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      if (!this.inside(i, j)) continue; const k = this.idx(i, j), t = this.G[k]; if (!t || t === 6 || t === 1) continue;
      const [px, pz] = this.center(i, j), hx = Math.max(0, Math.abs(px - x) - (S / 2 - GAP)), hz = Math.max(0, Math.abs(pz - z) - (S / 2 - GAP)), d = Math.max(0.3, Math.hypot(hx, hz, Math.max(0, this.base[k] - y)));
      if (d > reach) continue;
      let P = overpressure(d / I.k); if (this.shielded(x, z, px, pz) && !(i === ci && j === cj)) P *= 0.25;
      if (d < I.fireball.R && t === 2) P *= 1.5;   // bedna v ohnivé kouli i chytne
      this.D[k] += P / KIND[t].P;
      if (this.D[k] >= 1) broken.push([k, t, px, pz]);
      else this.tint(k);
    }
    for (const [k, t, px, pz] of broken) this.destroy(k, t, px, pz, x, z);
    // kráter pod překážkou (profil dna 1 − (r/R)^2,5, jako generátor): když pod ní zem klesne, překážka sesedne;
    // stromy a balvany v buňkách se přepočítají, až worker přestaví terén (za 3 s)
    const CR = I.crater.R, CD = I.crater.depth;
    for (let j = cj - 3; j <= cj + 3; j++) for (let i = ci - 3; i <= ci + 3; i++) {
      if (!this.inside(i, j)) continue; const k = this.idx(i, j), [px, pz] = this.center(i, j);
      const r = Math.hypot(Math.max(0, Math.abs(px - x) - S / 2), Math.max(0, Math.abs(pz - z) - S / 2));
      if (this.G[k] === 6) { if (r < CR * 2 + 4) this.recheck.push([k, this.t + 3]); continue; }
      if (!this.G[k] || r >= CR) continue;
      const dd = CD * (1 - Math.pow(r / CR, 2.5)); if (dd > 0.12) this.fall[k] = this.base[k] - dd;
    }
    return broken.length;
  }
  tint(k) { const t = this.G[k], m = this.mesh[t]; if (!m || this.inst[k] < 0) return; const d = Math.min(0.95, this.D[k]); m.setColorAt(this.inst[k], _c.setRGB(1 - d * 0.55, 1 - d * 0.62, 1 - d * 0.66)); m.instanceColor.needsUpdate = true; this.matrix(k, d * 0.04); }
  destroy(k, t, px, pz, bx, bz) {
    const w = this.wm, kd = KIND[t], R = this.R, y0 = this.base[k], y1 = this.top[k];
    if (t === 5) this.removeBoard(k); else this.hide(k);
    this.G[k] = 0; this.D[k] = 0; this.fall[k] = 0;
    // úlomky letí od výbuchu
    const ax = px - bx, az = pz - bz, L = Math.hypot(ax, az) || 1;
    for (let n = 0; n < (t === 4 ? 26 : 20); n++) {
      const sp = 4 + R() * 9, a = (R() - 0.5) * 1.6, ca = Math.cos(a), sa = Math.sin(a), dx = (ax / L) * ca - (az / L) * sa, dz = (ax / L) * sa + (az / L) * ca;
      w.debris.spawn(px + (R() - 0.5) * 1.6, y0 + 0.3 + R() * (y1 - y0 - 0.3), pz + (R() - 0.5) * 1.6, dx * sp, 2 + R() * 6, dz * sp, 0.08 + R() * (t === 2 ? 0.2 : 0.16), kd.deb[(R() * kd.deb.length) | 0], t === 2 ? 600 : 2200, 20 + R() * 20);
    }
    const dust = t === 2 ? [0.45, 0.36, 0.25] : t === 3 ? [0.62, 0.45, 0.38] : [0.7, 0.7, 0.68];
    for (let n = 0; n < 10; n++) w.smoke.smoke.spawn(px + (R() - 0.5) * 1.8, y0 + 0.5 + R() * 1.4, pz + (R() - 0.5) * 1.8, (R() - 0.5) * 1.5, 0.4 + R(), (R() - 0.5) * 1.5, 0.8 + R() * 0.6, 0.9, 4 + R() * 4, [dust[0], dust[1], dust[2], 0.55], [dust[0] + 0.1, dust[1] + 0.1, dust[2] + 0.1, 0], 0.8, 0.15);
    if (kd.snd) sfx(kd.snd, { x: px, y: y0 + 1, z: pz }, { vol: 0.7 });
    const i = k % this.N, j = (k / this.N) | 0;
    if (this.onBreak) this.onBreak(i, j, t);
    if (this.onDrop && R() < kd.drop) this.onDrop(i, j, t);
  }
  hide(k) {
    const t = this.G[k], m = this.mesh[t], n = this.inst[k]; if (!m || n < 0) return;
    const last = m.count - 1, kl = m.userData[last];
    if (n !== last) { m.getMatrixAt(last, _m); m.setMatrixAt(n, _m); m.getColorAt(last, _c); m.setColorAt(n, _c); m.userData[n] = kl; this.inst[kl] = n; }
    m.count = last; this.inst[k] = -1; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
  // billboard Nafoukance (staví ho za 2 s): dvě nohy, plachta s portrétem a heslem z obou stran
  addBoard(i, j, texture) {
    const k = this.idx(i, j); if (this.G[k] !== 0) return false;
    const [x, z] = this.center(i, j), g = new THREE.Group(), y = this.ground(x, z);
    const post = new THREE.MeshBasicMaterial({ color: 0x3a3a40 }), legG = new THREE.BoxGeometry(0.12, 2.0, 0.12);
    for (const s of [-0.75, 0.75]) { const l = new THREE.Mesh(legG, post); l.position.set(s, 1.0, 0); g.add(l); }
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.86, 1.25, 0.1), [post, post, post, post, new THREE.MeshBasicMaterial({ map: texture }), new THREE.MeshBasicMaterial({ map: texture })]);
    board.position.y = 2.55; g.add(board);
    g.position.set(x, y - 3.2, z); g.rotation.y = this.R() < 0.5 ? 0 : Math.PI / 2; this.wm.scene.add(g);
    this.G[k] = 5; this.D[k] = 0; this.base[k] = y - 0.2; this.top[k] = y + 3.2;
    this.boards.set(k, { g, y, t: 0, legG, mats: [post, board.material[4], board.material[5]], board });
    return true;
  }
  removeBoard(k) { const b = this.boards.get(k); if (!b) return; this.wm.scene.remove(b.g); b.legG.dispose(); b.board.geometry.dispose(); for (const m of b.mats) m.dispose(); this.boards.delete(k); }
  update(dt) {
    this.t += dt; const am = SHARED.amb.value;
    for (let t = 1; t <= 4; t++) this.mesh[t].material.color.setScalar(am);
    for (const b of this.boards.values()) { b.t += dt; b.g.position.y = b.y - 3.2 * Math.max(0, 1 - b.t / 2); for (const m of b.mats) m.color.setScalar(am); }
    for (let n = this.recheck.length - 1; n >= 0; n--) { const [k, at] = this.recheck[n]; if (this.t < at) continue; this.recheck.splice(n, 1); if (this.G[k] === 6 && !this.natural(k % this.N, (k / this.N) | 0)) this.G[k] = 0; }
    // sesedání po kráteru
    for (let k = 0; k < this.fall.length; k++) if (this.fall[k] && this.G[k]) {
      const tgt = this.fall[k], dy = Math.min(this.base[k] - tgt, dt * 6); this.base[k] -= dy; this.top[k] -= dy; this.matrix(k, Math.min(0.95, this.D[k]) * 0.04);
      if (this.base[k] <= tgt + 1e-3) { this.fall[k] = 0; sfx('debris.stone', { x: this.center(k % this.N, (k / this.N) | 0)[0], y: tgt, z: this.center(k % this.N, (k / this.N) | 0)[1] }, { vol: 0.35, rate: 0.8 }); }
    }
  }
  count(t) { let n = 0; for (const v of this.G) if (v === t) n++; return n; }
  dispose() {
    if (HOOK.solid) HOOK.solid = null;
    for (let t = 1; t <= 4; t++) { const m = this.mesh[t]; this.wm.scene.remove(m); m.material.map.dispose(); m.material.dispose(); }
    this.geo.dispose(); for (const k of [...this.boards.keys()]) this.removeBoard(k);
  }
}
