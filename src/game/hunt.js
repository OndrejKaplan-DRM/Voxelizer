// Hon na Nafoukance (0.10.0): bomberman ve 3D na volném prostranství. Taktická kamera ze 3. osoby, bomby s rozbuškou
// (skutečný výbuch z tnt.js: kráter, ohnivá koule, rázová vlna), překážky s odolností (hunt_arena.js), Nafoukanci
// (hunt_leaders.js) a měřič manipulace: když kampaně dojdou na 100 %, Nafoukanci „vyhráli volby“. Vyhraješ, když
// všechny propícháš. Power-upy z trosek, falešné sliby a megafonové vlny = prokletí (obrácené ovládání, zpomalení, panika).
import * as THREE from 'three';
import { Arena, S } from './hunt_arena.js';
import { Leaders } from './hunt_leaders.js';
import { Avatar } from '../play/avatar.js';
import { rangeAt, overpressure, rng } from '../fx/blast.js';
import { BOOST } from '../play/tnt.js';
import { IN } from '../ui/input.js';
import { act, actHit } from '../ui/keymap.js';
import { sfx } from '../audio/audio.js';
import { natureCall } from '../audio/nature.js';
import { SHARED } from '../render/voxmat.js';

const $ = (s) => document.querySelector(s);
export const POP_P = 50;   // Nafoukanec praskne nad 50 kPa (hráčovy plíce: 70 kPa)
const LEVELS = [null, { n: 17, who: ['slibon', 'kriklan'] }, { n: 19, who: ['slibon', 'ego', 'polopravda'] }, { n: 21, who: ['ego', 'kriklan', 'polopravda', 'boss'] }];
export const ITEMS = {
  bomba: { t: '+1 bomba', c: '#2a2a2a' }, sila: { t: 'Síla výbuchu', c: '#ff7a20' }, rychlost: { t: 'Rychlost', c: '#2a9df4' },
  dalkova: { t: 'Dálková rozbuška (pravé tlačítko)', c: '#d03030' }, kopnuti: { t: 'Kopnutí bomb', c: '#30b050' },
  zdravi: { t: 'Zdraví', c: '#e02060' }, overovac: { t: 'Ověřovač faktů: 25 s odolnost proti manipulaci', c: '#20c0c0' },
  slib: { t: 'Slib', c: '#f0c020' },
};
const CURSE = { obracene: 'obrácené ovládání', pomalu: 'zpomalení (bažina slibů)', panika: 'panika – bomby padají samy' };
// ikony power-upů kreslené na plátno (bez emoji – v každém prohlížeči stejné)
function icon(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), col = ITEMS[kind].c;
  g.fillStyle = kind === 'slib' ? '#7a5a00' : '#101418'; g.beginPath(); g.arc(32, 32, 30, 0, 7); g.fill(); g.lineWidth = 4; g.strokeStyle = col; g.stroke();
  g.fillStyle = col; g.strokeStyle = col; g.lineWidth = 5; g.lineCap = 'round';
  const P = (pts) => { g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.closePath(); g.fill(); };
  if (kind === 'bomba') { g.fillStyle = '#e8e8e8'; g.beginPath(); g.arc(30, 36, 13, 0, 7); g.fill(); g.strokeStyle = '#e8e8e8'; g.beginPath(); g.moveTo(38, 24); g.lineTo(46, 14); g.stroke(); g.fillStyle = '#ffb030'; g.beginPath(); g.arc(48, 12, 4, 0, 7); g.fill(); }
  else if (kind === 'sila') { P([32, 10, 46, 34, 40, 52, 24, 52, 18, 34]); g.fillStyle = '#ffd040'; P([32, 26, 39, 40, 35, 50, 29, 50, 25, 40]); }
  else if (kind === 'rychlost') { P([14, 20, 32, 32, 14, 44]); P([32, 20, 50, 32, 32, 44]); }
  else if (kind === 'dalkova') { g.fillRect(24, 30, 16, 22); g.beginPath(); g.moveTo(32, 30); g.lineTo(32, 12); g.stroke(); g.beginPath(); g.arc(32, 12, 8, 3.6, 5.8); g.stroke(); }
  else if (kind === 'kopnuti') { P([18, 14, 30, 14, 30, 38, 48, 40, 48, 50, 18, 50]); }
  else if (kind === 'zdravi') { g.beginPath(); g.moveTo(32, 50); g.bezierCurveTo(8, 34, 14, 12, 32, 24); g.bezierCurveTo(50, 12, 56, 34, 32, 50); g.fill(); }
  else if (kind === 'overovac') { g.lineWidth = 4; g.beginPath(); g.arc(22, 34, 9, 0, 7); g.stroke(); g.beginPath(); g.arc(42, 34, 9, 0, 7); g.stroke(); g.beginPath(); g.moveTo(31, 33); g.lineTo(33, 33); g.stroke(); g.font = 'bold 13px sans-serif'; g.fillText('✓', 27, 20); }
  else if (kind === 'slib') { const s = []; for (let i = 0; i < 10; i++) { const r = i % 2 ? 10 : 24, a = -Math.PI / 2 + i * Math.PI / 5; s.push(32 + Math.cos(a) * r, 33 + Math.sin(a) * r); } g.fillStyle = '#ffe060'; P(s); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
}

export class HuntGame {
  constructor(wm, level = 1) {
    this.wm = wm; this.level = level; this.R = rng((wm.seed * 7919 + level * 104729) >>> 0);
    const L = LEVELS[Math.min(level, 3)], extra = Math.max(0, level - 3);
    this.cfg = { speed: 1 + 0.07 * (level - 1), rally: 0.4, base: 0.08, board: 0.08 };   // nečinný hráč prohraje 1. úroveň asi za 5 min
    this.arena = new Arena(wm, L.n + (extra ? 2 : 0), level, this.R);
    this.arena.onDrop = (i, j, t) => this.drop(i, j, t);
    this.arena.onBreak = (i, j, t) => { this.score += [0, 0, 10, 25, 50, 60][t]; if (t === 5) this.meterAdd(-4); };
    this.dangerT = new Float32Array(this.arena.N * this.arena.N).fill(Infinity); this.dangerP = new Float32Array(this.arena.N * this.arena.N);
    this.bombs = []; this.items = []; this.waves = []; this.meter = 0; this.lives = 3; this.score = 0; this.t = 0; this.st = 'run'; this.dT = 0;
    this.stats = { bombs: 1, kg: 1, speed: 1, remote: false, kick: false }; this.curse = null; this.check = 0; this.zoom = 13; this.camD = 13;
    this.tex = {}; this.geo = { bomb: new THREE.SphereGeometry(0.34, 16, 12), cap: new THREE.CylinderGeometry(0.1, 0.12, 0.14, 10), fuse: new THREE.CylinderGeometry(0.025, 0.025, 0.24, 5), spark: new THREE.SphereGeometry(0.07, 8, 6), ring: new THREE.RingGeometry(0.92, 1, 48) };
    this.leaders = new Leaders(this);
    const who = L.who.slice(); for (let e = 0; e < extra; e++) who.push(['slibon', 'ego', 'kriklan', 'polopravda'][(this.R() * 4) | 0]);
    who.forEach((w, n) => { const [i, j] = this.arena.spawns[n % this.arena.spawns.length]; this.leaders.add(w, i, j); });
    this.total = this.leaders.list.length;
    // hráč na start, pohled k aréně, postavička, háčky výbuchu
    const pl = wm.player, [sx, sz] = this.arena.center(1, 1);
    pl.spawnAt(sx, sz); pl.v.set(0, 0, 0); pl.yaw = Math.atan2(-(this.arena.cx - sx), -(this.arena.cz - sz)); pl.pitch = -0.15; pl.fly = false;
    this.avatar = new Avatar(wm.scene); this.avatar.g.visible = true;
    wm.blasts.onDetonate = (e) => this.onBlast(e);
    document.body.classList.add('hunt'); this.fov0 = wm.camera.fov;
    this.hud(); wm.app.toast(`Hon na Nafoukance – úroveň ${level}: propíchej ${this.total} Nafoukanců dřív, než manipulace dojde na 100 %. Levé tlačítko (E) = bomba, pak utíkej za zeď!`);
  }
  // ---- dotazy pro Nafoukance ----
  bombAt(i, j) { return this.bombs.some((b) => b.i === i && b.j === j); }
  playerIn(i, j) { const [a, b] = this.arena.cell(this.wm.player.p.x, this.wm.player.p.z); return a === i && b === j; }
  meterAdd(v) { if (this.st !== 'run') return; this.meter = Math.max(0, Math.min(100, this.meter + v)); }
  portrait(L) {
    if (this.tex[L.type]) return this.tex[L.type];
    const c = document.createElement('canvas'); c.width = 256; c.height = 172; const g = c.getContext('2d'), T = L.T, hx = (h) => '#' + h.toString(16).padStart(6, '0');
    g.fillStyle = hx(T.suit); g.fillRect(0, 0, 256, 172); g.fillStyle = '#f4f0e6'; g.fillRect(8, 8, 240, 156);
    g.fillStyle = hx(T.skin); g.fillRect(24, 26, 84, 92); g.fillStyle = hx(T.hc); g.fillRect(20, 18, 92, 22);
    g.fillStyle = '#fff'; g.fillRect(40, 58, 18, 10); g.fillRect(74, 58, 18, 10); g.fillStyle = '#111'; g.fillRect(46, 60, 8, 7); g.fillRect(80, 60, 8, 7);
    g.fillStyle = '#7a1414'; g.fillRect(50, 92, 32, 10); g.fillStyle = hx(T.suit); g.fillRect(20, 118, 92, 40); g.fillStyle = hx(T.tie); g.fillRect(60, 118, 12, 40);
    g.fillStyle = '#111'; g.font = 'bold 19px sans-serif'; g.fillText(T.name.split(' ')[0].toUpperCase(), 122, 44);
    g.font = 'bold 15px sans-serif'; const s = ['JEN JÁ!', 'VOLTE MĚ!', 'PRO LID!', 'ZDARMA!', 'PRAVDA JSEM JÁ'][(this.R() * 5) | 0]; g.fillStyle = '#c02020'; g.fillText(s, 122, 80);
    g.font = '12px sans-serif'; g.fillStyle = '#333'; g.fillText('placená kampaň', 122, 150);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; this.tex[L.type] = t; return t;
  }
  // ---- bomby ----
  bombMesh(kind) {
    const g = new THREE.Group(), body = new THREE.MeshBasicMaterial({ color: kind === 'decoy' ? 0xe0509a : 0x1c1c22 });
    const b = new THREE.Mesh(this.geo.bomb, body); b.position.y = 0.34; g.add(b);
    const cap = new THREE.Mesh(this.geo.cap, new THREE.MeshBasicMaterial({ color: 0x8a8a90 })); cap.position.y = 0.7; g.add(cap);
    const f = new THREE.Mesh(this.geo.fuse, new THREE.MeshBasicMaterial({ color: 0xd8c8a0 })); f.position.set(0.05, 0.86, 0); f.rotation.z = -0.4; g.add(f);
    const sp = new THREE.Mesh(this.geo.spark, new THREE.MeshBasicMaterial({ color: 0xffc040, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); sp.position.set(0.1, 0.98, 0); g.add(sp);
    const ring = new THREE.Mesh(this.geo.ring, new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; g.add(ring);
    g.userData = { body, sp, ring }; this.wm.scene.add(g); return g;
  }
  place(i, j, kg, fuse, own, kind = 'bomb', real = true) {
    const A = this.arena; if (!A.inside(i, j) || A.G[A.idx(i, j)] || this.bombAt(i, j)) return null;
    const [x, z] = A.center(i, j), y = A.ground(x, z), m = this.bombMesh(kind); m.position.set(x, y, z);
    const b = { i, j, x, y, z, kg, fuse, t: 0, own, kind, real, mesh: m, vx: 0, vz: 0 };
    const fb = 3.86 * Math.pow(kg * BOOST, 0.32) / 2; m.userData.ring.scale.setScalar(fb);
    this.bombs.push(b); sfx('bomb.place', { x, y, z }, { vol: 0.5 }); sfx('amb.hiss', { x, y, z }, { vol: 0.25, rate: 1.4 }); return b;
  }
  dropBomb() {
    const pl = this.wm.player; if (pl.dead) return;
    if (this.bombs.filter((b) => b.own).length >= this.stats.bombs) { sfx('beep', null, { vol: 0.3 }); return; }
    const [i, j] = this.arena.cell(pl.p.x, pl.p.z); this.place(i, j, this.stats.kg, this.stats.remote ? 15 : 2.8, true);
  }
  decoy(i, j, real) { return !!this.place(i, j, 1, 3.2, false, 'decoy', real); }
  explode(b) {
    const k = this.bombs.indexOf(b); if (k < 0) return; this.bombs.splice(k, 1);
    this.wm.scene.remove(b.mesh); b.mesh.traverse((o) => { if (o.material) o.material.dispose(); });
    if (b.kind === 'decoy' && !b.real) {   // polopravda: jen konfety
      for (let n = 0; n < 60; n++) this.wm.parts.spawn(b.x, b.y + 0.5, b.z, (Math.random() - 0.5) * 8, Math.random() * 7, (Math.random() - 0.5) * 8, 1, 0.4 + Math.random() * 0.5, 0.7, 1.5 + Math.random(), 0.07, 0.3);
      natureCall('prask', { x: b.x, y: b.y, z: b.z }, 0.6, null, 1); const L = this.leaders.alive().find((q) => q.T.act === 'navnada'); if (L) this.leaders.bubble(L, 'Haha! Polopravda!', true); return;
    }
    this.wm.blasts.detonate({ x: b.x, y: b.y + 0.3, z: b.z, kg: b.kg, mesh: new THREE.Object3D() });
  }
  // výbuch (náš i jiný): překážky, Nafoukanci, power-upy v kouli, řetězení bomb (koule nebo přetlak nad 150 kPa bez stínění)
  onBlast(e) {
    const { x, y, z, I } = e;
    this.arena.blast(x, y, z, I);
    for (const L of this.leaders.blast(x, y, z, I)) L.score = 1;
    for (const b of this.bombs) {
      const d = Math.hypot(b.x - x, b.z - z), P = overpressure(Math.max(0.3, d) / I.k) * (this.arena.shielded(x, z, b.x, b.z) ? 0.25 : 1);
      if (d < I.fireball.R * 1.05 || P > 150) b.t = Math.max(b.t, b.fuse - (0.06 + d / 500));
    }
    for (const it of this.items) if (!it.gone && Math.hypot(it.x - x, it.z - z) < I.fireball.R * 0.8 && !this.arena.shielded(x, z, it.x, it.z)) this.take(it, false);
  }
  onPop(L) {
    this.score += L.T.big ? 1500 : 500; this.meterAdd(-12);
    const left = this.leaders.alive().length; this.wm.app.toast(left ? `${L.T.name} splaskl! Zbývá ${left}.` : `${L.T.name} splaskl! To byl poslední.`);
  }
  // ---- power-upy, sliby ----
  drop(i, j, t) {
    const R = this.R(), pool = t === 4 ? ['dalkova', 'kopnuti', 'sila', 'bomba', 'overovac'] : t === 3 ? ['sila', 'bomba', 'rychlost', 'zdravi', 'overovac'] : ['bomba', 'sila', 'rychlost', 'zdravi', 'kopnuti'];
    this.item(i, j, pool[(R * pool.length) | 0]);
  }
  item(i, j, kind) {
    const A = this.arena, [x, z] = A.center(i, j), y = A.ground(x, z);
    if (!this.tex['i_' + kind]) this.tex['i_' + kind] = icon(kind);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex['i_' + kind], depthWrite: false })); s.scale.setScalar(0.9); s.position.set(x, y + 0.8, z); this.wm.scene.add(s);
    const it = { i, j, x, y, z, kind, s, t: 0, gone: false }; this.items.push(it); return it;
  }
  fakePromise(i, j) { if (this.items.some((q) => !q.gone && q.i === i && q.j === j)) return false; this.item(i, j, 'slib'); return true; }
  take(it, byPlayer) {
    it.gone = true; this.wm.scene.remove(it.s); it.s.material.dispose();
    if (!byPlayer) { for (let n = 0; n < 16; n++) this.wm.parts.spawn(it.x, it.y + 0.8, it.z, (Math.random() - 0.5) * 4, Math.random() * 4, (Math.random() - 0.5) * 4, 1, 0.85, 0.3, 0.8, 0.06, 0.4); return; }
    const S2 = this.stats, k = it.kind, pl = this.wm.player;
    if (k === 'slib') {
      if (this.check > 0) { this.toast('Ověřovač faktů: tenhle slib je prázdný. Nenaletěl jsi.'); sfx('ui.select', null, { vol: 0.4 }); return; }
      this.setCurse('obracene', 6); this.meterAdd(3); return;
    }
    if (k === 'bomba') S2.bombs = Math.min(7, S2.bombs + 1);
    else if (k === 'sila') S2.kg = Math.min(6.5, +(S2.kg * 1.6).toFixed(2));
    else if (k === 'rychlost') S2.speed = Math.min(1.5, S2.speed + 0.12);
    else if (k === 'dalkova') S2.remote = true;
    else if (k === 'kopnuti') S2.kick = true;
    else if (k === 'zdravi') { pl.hp = Math.min(100, pl.hp + 35); this.wm.app.ui.hp && this.wm.app.ui.hp(pl.hp); }
    else if (k === 'overovac') { this.check = 25; this.curse = null; }
    this.score += 20; sfx(k === 'zdravi' ? 'pickup.health' : 'pickup.armor', null, { vol: 0.5 }); this.toast(ITEMS[k].t + (k === 'sila' ? ` (${S2.kg.toString().replace('.', ',')} kg)` : ''));
  }
  setCurse(kind, dur) {
    if (this.check > 0) return false;
    this.curse = { kind, t: dur }; this.toast(`Zmanipulován: ${CURSE[kind]} (${dur} s)`); sfx('ui.wave', null, { vol: 0.5, rate: 0.7 }); return true;
  }
  // megafonová vlna (Křiklan, vůdce): kruh 10 m; zasáhne hráče bez krytu
  wave(L) {
    const m = new THREE.Mesh(this.geo.ring, new THREE.MeshBasicMaterial({ color: 0xd040ff, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(L.x, L.y + 0.2, L.z); this.wm.scene.add(m); this.waves.push({ m, t: 0 });
    natureCall('jasot', { x: L.x, y: L.y + 1, z: L.z }, 0.35);
    const pl = this.wm.player.p, d = Math.hypot(pl.x - L.x, pl.z - L.z);
    if (d < 10 && !this.arena.shielded(L.x, L.z, pl.x, pl.z)) this.setCurse(L.T.big ? ['obracene', 'pomalu', 'panika'][(Math.random() * 3) | 0] : 'pomalu', L.T.big ? 5 : 4);
  }
  // ---- mapa nebezpečí pro Nafoukance (každých 0,1 s): čas do výbuchu v buňkách nad mezí prasknutí, řetězení ----
  danger() {
    const A = this.arena, N = A.N, D = this.dangerT, DP = this.dangerP; D.fill(Infinity); DP.fill(0);
    const B = this.bombs.map((b) => ({ b, rem: b.fuse >= 10 ? 1.2 : Math.max(0, b.fuse - b.t), W: b.kg * BOOST }));
    for (let pass = 0; pass < 2; pass++) for (const q of B) for (const o of B) if (o !== q && o.rem > q.rem && Math.hypot(o.b.x - q.b.x, o.b.z - q.b.z) < 3.86 * Math.pow(q.W, 0.32) / 2 * 1.05) o.rem = q.rem;
    for (const q of B) {
      if (q.b.kind === 'decoy' && !q.b.real && this.leaders.alive().some((L) => L.T.act === 'navnada')) { /* jen autorka ví, že je falešná – ostatní se bojí */ }
      const r30 = rangeAt(POP_P, q.W), r120 = rangeAt(POP_P * 4, q.W), rc = Math.ceil(r30 / S);   // mez prasknutí, za krytem ¼
      for (let j = q.b.j - rc; j <= q.b.j + rc; j++) for (let i = q.b.i - rc; i <= q.b.i + rc; i++) {
        if (!A.inside(i, j)) continue; const k = A.idx(i, j), [x, z] = A.center(i, j), d = Math.hypot(x - q.b.x, z - q.b.z);
        if (d > r30) continue; const sh = A.shielded(q.b.x, q.b.z, x, z); if (d > r120 && sh) continue;
        if (q.rem < D[k]) D[k] = q.rem;
        const P = overpressure(Math.max(0.4, d) / Math.cbrt(q.W)) * (sh ? 0.25 : 1); if (P > DP[k]) DP[k] = P;
      }
    }
  }
  // ---- vstup, kamera, smyčka ----
  keys(K) {   // úprava kláves pro hráče (volá worldmode před pl.update)
    K.jump = false; K.jumpPressed = false; K.crouch = false;
    const c = this.curse && this.curse.kind;
    if (c === 'obracene') { [K.fwd, K.back] = [K.back, K.fwd]; [K.left, K.right] = [K.right, K.left]; }
    this.wm.player.speedK = (K.run ? 0.6 : 1) * this.stats.speed * (c === 'pomalu' ? 0.55 : 1);
  }
  input() {
    if (this.st !== 'run') return;
    // dotyk: ťuknutí (= pravé tlačítko) je bomba, podržení (= levé) dálkové odpálení
    const touch = document.body.dataset.touch === '1', bb = touch ? 2 : 0, rb = touch ? 0 : 2;
    if (IN.clicked[bb] || actHit('inv')) this.dropBomb();
    if ((IN.clicked[rb] || actHit('down')) && this.stats.remote) { const own = this.bombs.filter((b) => b.own && b.fuse >= 10); if (own.length) own[0].t = own[0].fuse; }
    if (IN.wheel) this.zoom = Math.max(7, Math.min(26, this.zoom * Math.pow(1.12, IN.wheel)));
  }
  applyCamera(dt) {
    const w = this.wm, pl = w.player, cam = w.camera;
    pl.pitch = Math.max(-0.55, Math.min(0.5, pl.pitch));
    this.camD += (this.zoom - this.camD) * Math.min(1, dt * 6);
    const pitch = 0.95 - pl.pitch * 0.9, yaw = pl.yaw, D = this.camD, tx = pl.p.x, ty = pl.p.y + 1.1, tz = pl.p.z;
    let cx = tx + Math.sin(yaw) * Math.cos(pitch) * D, cy = ty + Math.sin(pitch) * D, cz = tz + Math.cos(yaw) * Math.cos(pitch) * D;
    const g = this.arena.ground(cx, cz) + 1.2; if (cy < g) cy = g;
    cam.position.set(cx, cy, cz); cam.up.set(0, 1, 0); cam.lookAt(tx - Math.sin(yaw) * 2.5, ty, tz - Math.cos(yaw) * 2.5);
    if (cam.fov !== 55) { cam.fov = 55; cam.updateProjectionMatrix(); }
    w.post.focus = Math.hypot(cx - tx, cy - ty, cz - tz); w.post.tilt = 0.12;
  }
  update(dt) {
    const w = this.wm, A = this.arena, pl = w.player; this.t += dt;
    A.update(dt);
    if ((this.dT -= dt) <= 0) { this.dT = 0.1; this.danger(); }
    this.leaders.update(dt);
    this.avatar.update(dt, pl.p, pl.v, pl.yaw, pl.dead);
    // bomby: rozbuška, blikání, kopnutí
    for (const b of [...this.bombs]) {
      b.t += dt; const u = b.mesh.userData, left = b.fuse - b.t, f = b.fuse >= 10 ? 0.5 : 1 - left / b.fuse;
      b.mesh.scale.setScalar(1 + Math.sin(b.t * (6 + f * 18)) * 0.05 * (0.5 + f)); u.sp.material.opacity = 0.6 + Math.random() * 0.4; u.ring.material.opacity = 0.15 + f * 0.35 + (left < 0.6 ? Math.sin(b.t * 40) * 0.2 : 0);
      if (b.vx || b.vz) this.slide(b, dt);
      else if (this.stats.kick && b.own && !pl.dead) { const dx = b.x - pl.p.x, dz = b.z - pl.p.z, d = Math.hypot(dx, dz), v = Math.hypot(pl.v.x, pl.v.z); if (d < 0.75 && v > 2 && (dx * pl.v.x + dz * pl.v.z) > 0.6 * d * v) { if (Math.abs(dx) > Math.abs(dz)) b.vx = Math.sign(dx) * 9; else b.vz = Math.sign(dz) * 9; sfx('hit.metal', b, { vol: 0.5 }); } }
      if (b.t >= b.fuse) this.explode(b);
    }
    // power-upy: vznáší se, hráč je sebere; sliby po 30 s zmizí
    for (const it of this.items) {
      if (it.gone) continue; it.t += dt; it.s.position.y = it.y + 0.8 + Math.sin(it.t * 3) * 0.12; it.s.material.rotation = it.kind === 'slib' ? Math.sin(it.t * 2) * 0.3 : 0;
      it.s.material.color.setScalar(Math.max(0.5, SHARED.amb.value));
      if (Math.hypot(it.x - pl.p.x, it.z - pl.p.z) < 0.9 && !pl.dead) this.take(it, true);
      else if (it.kind === 'slib' && it.t > 30) this.take(it, false);
    }
    this.items = this.items.filter((q) => !q.gone);
    for (let n = this.waves.length - 1; n >= 0; n--) { const q = this.waves[n]; q.t += dt; q.m.scale.setScalar(1 + q.t * 12); q.m.material.opacity = Math.max(0, 0.6 - q.t * 0.75); if (q.t > 0.8) { w.scene.remove(q.m); q.m.material.dispose(); this.waves.splice(n, 1); } }
    // prokletí a ověřovač
    if (this.curse && (this.curse.t -= dt) <= 0) { this.curse = null; this.toast('Prokletí vyprchalo.'); }
    if (this.curse && this.curse.kind === 'panika' && (this.panT = (this.panT || 0) - dt) <= 0) { this.panT = 1.4; this.dropBomb(); }
    this.check = Math.max(0, this.check - dt);
    $('#huntCurse').className = this.curse ? 'on ' + this.curse.kind : this.check > 0 ? 'on check' : '';
    // kampaň: každý Nafoukanec a billboard přidává
    if (this.st === 'run') {
      this.meterAdd(dt * (this.cfg.base * Math.min(2.5, this.leaders.alive().length) + this.cfg.board * A.count(5)));   // víc Nafoukanců = víc rally, ale základ jen do 2,5×
      if (!this.leaders.alive().length && !this.leaders.list.some((L) => L.pop && !L.dead && L.pop < 1.2)) this.finish(true);
      else if (this.meter >= 100) this.finish(false);
    }
    if ((this.hT = (this.hT || 0) - dt) <= 0) { this.hT = 0.2; this.hud(); }
  }
  slide(b, dt) {
    const A = this.arena, nx = b.x + b.vx * dt, nz = b.z + b.vz * dt, [ni, nj] = A.cell(nx + Math.sign(b.vx) * 0.4, nz + Math.sign(b.vz) * 0.4);
    const blocked = !A.inside(ni, nj) || A.G[A.idx(ni, nj)] || this.bombs.some((o) => o !== b && o.i === ni && o.j === nj) || this.leaders.alive().some((L) => L.i === ni && L.j === nj);
    if (blocked && (ni !== b.i || nj !== b.j)) { const [x, z] = A.center(b.i, b.j); b.x = x; b.z = z; b.vx = b.vz = 0; }
    else { b.x = nx; b.z = nz; const [ci, cj] = A.cell(b.x, b.z); b.i = ci; b.j = cj; }
    b.y = A.ground(b.x, b.z); b.mesh.position.set(b.x, b.y, b.z);
  }
  respawn() {
    const w = this.wm; if (this.st !== 'run') return;
    this.lives--; if (this.lives <= 0) { w.respawnAt(...this.arena.center(1, 1)); this.finish(false, 'Došly životy.'); return; }
    const [x, z] = this.arena.center(1, 1); w.respawnAt(x, z); this.curse = null; this.toast(`Zpátky na startu. Životy: ${this.lives}.`);
  }
  finish(win, why) {
    if (this.st !== 'run') return; this.st = win ? 'win' : 'lose';
    const stars = win ? (this.meter < 35 && this.lives === 3 ? 3 : this.meter < 65 ? 2 : 1) : 0;
    if (win) this.score += Math.round((100 - this.meter) * 20 + this.lives * 300);
    const best = this.wm.app.settings.huntBest || {}; const rec = this.score > (best[this.level] || 0); if (rec) { best[this.level] = this.score; this.wm.app.settings.huntBest = best; this.wm.app.saveSettings && this.wm.app.saveSettings(); }
    this.result = { win, stars, score: this.score, meter: Math.round(this.meter), lives: this.lives, rec };
    const msg = win ? `${'★'.repeat(stars)}${'☆'.repeat(3 - stars)} Pravda vyhrála! Všichni Nafoukanci splaskli. Manipulace ${Math.round(this.meter)} %, body ${this.score}${rec ? ' (rekord)' : ''}. Enter = další úroveň, Backspace = znovu.`
      : `${why || 'Zmanipulováno: Nafoukanci „vyhráli volby“.'} Body ${this.score}. Backspace = znovu, Enter = zkusit další úroveň.`;
    $('#huntEnd').textContent = msg; $('#huntEnd').classList.add('show');
    if (win) natureCall('jasot', { x: this.wm.player.p.x, y: this.wm.player.p.y + 2, z: this.wm.player.p.z }, 0.7, null, 1);
  }
  toast(t) { this.wm.app.toast(t); }
  hud() {
    const e = $('#huntHud'); if (!e) return; const S2 = this.stats, al = this.leaders.alive().length;
    $('#hhTitle').textContent = `Hon na Nafoukance · úroveň ${this.level}`;
    $('#hhBar').style.width = this.meter.toFixed(1) + '%'; $('#hhMeter').textContent = `Manipulace ${Math.round(this.meter)} %`;
    $('#hhInfo').textContent = `Nafoukanci ${al} / ${this.total} · životy ${'♥'.repeat(Math.max(0, this.lives))} · bomby ${S2.bombs} · síla ${S2.kg.toString().replace('.', ',')} kg · rychlost ${Math.round(S2.speed * 100)} %` + (S2.remote ? ' · dálková' : '') + (S2.kick ? ' · kopnutí' : '') + ` · body ${this.score}`;
    $('#hhCurse').textContent = this.curse ? `Zmanipulován: ${CURSE[this.curse.kind]} ${Math.ceil(this.curse.t)} s` : this.check > 0 ? `Ověřovač faktů ${Math.ceil(this.check)} s` : '';
  }
  dispose() {
    const w = this.wm; this.arena.dispose(); this.leaders.dispose(); this.avatar.dispose();
    for (const b of this.bombs) { w.scene.remove(b.mesh); b.mesh.traverse((o) => { if (o.material) o.material.dispose(); }); }
    for (const it of this.items) if (!it.gone) { w.scene.remove(it.s); it.s.material.dispose(); }
    for (const q of this.waves) { w.scene.remove(q.m); q.m.material.dispose(); }
    for (const g of Object.values(this.geo)) g.dispose(); for (const t of Object.values(this.tex)) t.dispose();
    if (w.blasts.onDetonate) w.blasts.onDetonate = null; w.player.speedK = 1;
    document.body.classList.remove('hunt'); $('#huntEnd').classList.remove('show'); $('#huntCurse').className = '';
    w.camera.fov = this.fov0 || w.camera.fov; w.camera.updateProjectionMatrix(); w.post.tilt = 0;
  }
}
