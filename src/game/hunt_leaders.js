// Hon (0.10.0): Nafoukanci – smyšlené nafukovací loutky narcistních populistických vůdců (žádná skutečná osoba).
// Velká hlava, megafon, hesla v bublinách; plánují kampaně (billboardy, falešné sliby, megafonové vlny, polopravdivé
// návnady). Před bombami utíkají chytře: mapa nebezpečí z bomb (přetlak nad mezí prasknutí, se stíněním) a BFS
// s časem – cestou nesmí vstoupit do buňky, která vybuchne dřív, než ji projdou. Prasknou nad 50 kPa: konfety, letáky.
import * as THREE from 'three';
import { SHARED } from '../render/voxmat.js';
import { natureCall } from '../audio/nature.js';
import { overpressure } from '../fx/blast.js';

const SHADE = (n) => (n[1] > 0.5 ? 1 : n[1] < -0.5 ? 0.55 : Math.abs(n[0]) > 0.5 ? 0.82 : 0.7);
const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
// skládání kvádrů do jedné geometrie s barvami ve vrcholech (jako chaty a zvířata)
class Geo {
  constructor() { this.P = []; this.C = []; }
  box(x0, y0, z0, x1, y1, z1, h) {
    const col = hex(h), f = [[[1, 0, 0], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [[-1, 0, 0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]],
      [[0, 1, 0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [[0, -1, 0], [x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]],
      [[0, 0, 1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, z1]], [[0, 0, -1], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]]];
    for (const [n, a, b, c, d] of f) { const s = SHADE(n); for (const v of [a, b, c, a, c, d]) { this.P.push(v[0], v[1], v[2]); this.C.push(col[0] * s, col[1] * s, col[2] * s); } }
    return this;
  }
  mesh() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3)); g.computeBoundingSphere();
    return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true }));
  }
}
// archetypy (smyšlené jméno, oblek, kravata, účes) a schopnost kampaně
export const TYPES = {
  slibon: { name: 'Sliboň Velkohubý', suit: 0x2a4a8a, tie: 0xd02a2a, hair: 'pesinka', hc: 0x4a3220, skin: 0xeec3a0, sp: 3.4, act: 'slib', voice: 'recnik' },
  ego: { name: 'Ego Zrcadlový', suit: 0x22252c, tie: 0xd8a020, hair: 'dozadu', hc: 0x1e1a18, skin: 0xe8bc98, sp: 3.2, act: 'billboard', voice: 'recnik' },
  kriklan: { name: 'Křiklan Megafonský', suit: 0x6a2a24, tie: 0x1e1e1e, hair: 'venec', hc: 0x9a9a98, skin: 0xf2c8a8, sp: 3.0, act: 'megafon', voice: 'recnik' },
  polopravda: { name: 'Paní Polopravdová', suit: 0x7a2a66, tie: 0xe8e0f0, hair: 'drdol', hc: 0x5a2e16, skin: 0xf0cab0, sp: 3.6, act: 'navnada', voice: 'recnice' },
  boss: { name: 'Vůdce Maximus Ego', suit: 0xe8e6e0, tie: 0xd4a017, hair: 'kstice', hc: 0x3a3a3a, skin: 0xe8c0a0, sp: 2.7, act: 'vse', voice: 'boss', hp: 3, big: 1.35 },
};
// hesla: vymyšlená, posbíraná z populistické rétoriky napříč spektrem (sliby, viníci, „já jsem lid“, útoky na fakta)
export const SLOGANS = [
  'Jen já vím, co chce lid!', 'Všechno je vina těch druhých!', 'Slibuju všechno všem, hned zítra!', 'Novináři lžou, věřte jen mně!',
  'Kdo není s námi, je proti nám!', 'Zdarma! Pro všechny! Nikdo to neplatí!', 'Fakta? To je jen názor elit!', 'Já jsem lid!',
  'Zakážeme problémy!', 'Moje čísla jsou ta správná čísla!', 'Experti nemají odvahu, já mám!', 'Kdo kritizuje, ten škodí!',
  'Dřív bylo líp – a se mnou bude jak dřív!', 'Pravda je to, co řeknu já!', 'Oni vám berou, já vám dám!', 'Mám jednoduché řešení na všechno!',
  'Volte mě, nebo přijde katastrofa!', 'Tleskejte! Hlasitěji!', 'Kompromis je pro slabochy!', 'Já jsem nejlepší, to ví každý!',
  'Ověřování faktů zakážeme!', 'Moje kampaň je pravda, jejich je propaganda!', 'Elity se třesou!', 'Nevěřte očím, věřte mně!',
  'Strach je dobrý poradce!', 'Daně dolů, výdaje nahoru, matematika počká!', 'Kdo se ptá, je placený!', 'Celý svět se mi klaní!',
];
const POP = ['To jsou fake news!', 'Já se vrátím!', 'Tohle byla kampaň proti mně!', 'Pfffff…', 'Spiknutí!', 'Žádám přepočítání!'];
const _v = new THREE.Vector3();

export class Leaders {
  constructor(hunt) {
    this.h = hunt; this.wm = hunt.wm; this.list = []; this.t = 0; this.say = 0; this.box = document.querySelector('#huntBubbles');
  }
  add(type, i, j) {
    const T = TYPES[type], A = this.h.arena, [x, z] = A.center(i, j), y = A.ground(x, z), k = T.big || 1;
    const g = new THREE.Group(), suitD = (T.suit & 0xfefefe) >> 1;
    const legs = [], arms = [];
    for (const s of [-1, 1]) {   // nohy s pivotem v kyčli
      const L = new Geo().box(-0.13, -0.85, -0.13, 0.13, 0, 0.13, suitD).box(-0.14, -0.88, -0.17, 0.14, -0.76, 0.18, 0x15120f).mesh(); L.position.set(0.16 * s, 0.88, 0); g.add(L); legs.push(L);
    }
    const torso = new Geo().box(-0.36, 0.86, -0.2, 0.36, 1.58, 0.2, T.suit).box(-0.1, 1.18, 0.2, 0.1, 1.58, 0.215, 0xf4f2ee).box(-0.045, 1.0, 0.215, 0.045, 1.52, 0.23, T.tie)
      .box(-0.4, 1.5, -0.22, 0.4, 1.62, 0.22, T.suit).box(-0.22, 1.18, 0.21, -0.12, 1.24, 0.225, 0xd4a017).mesh();   // odznak
    g.add(torso);
    for (const s of [-1, 1]) {   // ruce s pivotem v rameni; pravá drží megafon
      const G = new Geo().box(-0.09, -0.62, -0.09, 0.09, 0, 0.09, T.suit).box(-0.08, -0.74, -0.08, 0.08, -0.62, 0.08, T.skin);
      if (s > 0) G.box(-0.07, -0.86, -0.07, 0.07, -0.7, 0.1, 0x2a2a2a).box(-0.13, -0.92, 0.1, 0.13, -0.66, 0.44, 0xe03a2a).box(-0.17, -0.96, 0.44, 0.17, -0.62, 0.5, 0xf0f0f0);
      const a = G.mesh(); a.position.set(0.46 * s, 1.56, 0); g.add(a); arms.push(a);
    }
    // hlava: velká (karikatura), obočí zvednuté, nos vzhůru, ústa jako zvlášť díl (otevírá je při křiku)
    const H = new Geo().box(-0.32, 0, -0.3, 0.32, 0.62, 0.3, T.skin).box(-0.36, 0.22, -0.06, -0.32, 0.36, 0.06, T.skin).box(0.32, 0.22, -0.06, 0.36, 0.36, 0.06, T.skin)
      .box(-0.21, 0.36, 0.3, -0.07, 0.44, 0.31, 0xffffff).box(0.07, 0.36, 0.3, 0.21, 0.44, 0.31, 0xffffff).box(-0.16, 0.37, 0.31, -0.1, 0.43, 0.315, 0x1a1a1a).box(0.1, 0.37, 0.31, 0.16, 0.43, 0.315, 0x1a1a1a)
      .box(-0.24, 0.5, 0.3, -0.06, 0.53, 0.312, T.hc).box(0.06, 0.5, 0.3, 0.24, 0.53, 0.312, T.hc).box(-0.05, 0.26, 0.3, 0.05, 0.38, 0.38, 0xd8a888);
    const hairs = { pesinka: [[-0.34, 0.56, -0.32, 0.34, 0.72, 0.32], [-0.34, 0.3, -0.32, -0.3, 0.6, 0.2], [0.3, 0.3, -0.32, 0.34, 0.6, 0.2], [0.05, 0.6, 0.28, 0.34, 0.76, 0.33]],
      dozadu: [[-0.34, 0.58, -0.36, 0.34, 0.74, 0.3], [-0.34, 0.2, -0.36, 0.34, 0.62, -0.28]], venec: [[-0.35, 0.28, -0.33, -0.31, 0.5, 0.18], [0.31, 0.28, -0.33, 0.35, 0.5, 0.18], [-0.35, 0.28, -0.34, 0.35, 0.5, -0.29]],
      drdol: [[-0.34, 0.55, -0.32, 0.34, 0.72, 0.32], [-0.13, 0.62, -0.5, 0.13, 0.88, -0.24], [-0.36, 0.2, -0.32, -0.31, 0.6, 0.22], [0.31, 0.2, -0.32, 0.36, 0.6, 0.22]],
      kstice: [[-0.36, 0.56, -0.34, 0.36, 0.8, 0.34], [-0.3, 0.76, -0.1, 0.3, 0.98, 0.46], [-0.36, 0.25, -0.34, -0.31, 0.6, 0.1], [0.31, 0.25, -0.34, 0.36, 0.6, 0.1]] };
    for (const b of hairs[T.hair]) H.box(...b, T.hc);
    const head = H.mesh(); head.position.y = 1.62; head.scale.setScalar(1.35); g.add(head);
    const mouth = new Geo().box(-0.12, -0.05, 0, 0.12, 0.05, 0.02, 0x5a1010).mesh(); mouth.position.set(0, 0.16, 0.31); head.add(mouth);
    g.scale.setScalar(k); g.position.set(x, y, z); this.wm.scene.add(g);
    const L = { type, T, g, legs, arms, head, mouth, torso, i, j, x, z, y, yaw: 0, path: [], st: 'wander', tm: 1 + Math.random() * 2, act: 4 + Math.random() * 6, shout: 2 + Math.random() * 5,
      hp: T.hp || 1, inv: 0, walk: 0, rally: 0, pop: 0, dead: false, shove: 0, id: this.list.length, bubble: null, k };
    this.list.push(L); return L;
  }
  alive() { return this.list.filter((L) => !L.dead && !L.pop); }
  // BFS po buňkách s časem: do buňky smí jen, pokud vybuchne až po průchodu (+0,6 s rezerva); cíl podle skóre
  plan(L, score, maxD = 10) {
    const A = this.h.arena, N = A.N, D = this.h.dangerT, sp = L.T.sp * (L.st === 'dodge' ? 1.3 : 1), prev = new Int32Array(N * N).fill(-2), dist = new Int16Array(N * N).fill(-1);
    const s0 = A.idx(L.i, L.j), q = [s0]; prev[s0] = -1; dist[s0] = 0; let best = s0, bs = score(L.i, L.j, 0);
    for (let qi = 0; qi < q.length; qi++) {
      const c = q[qi], ci = c % N, cj = (c / N) | 0, dd = dist[c]; if (dd >= maxD) continue;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = ci + di, nj = cj + dj; if (!A.inside(ni, nj)) continue; const n = A.idx(ni, nj);
        if (prev[n] !== -2 || A.G[n] || this.h.bombAt(ni, nj)) continue;
        if (D[n] < ((dd + 1) * 2.0) / sp + 0.6) continue;
        prev[n] = c; dist[n] = dd + 1; q.push(n);
        const sc = score(ni, nj, dd + 1); if (sc > bs) { bs = sc; best = n; }
      }
    }
    const path = []; for (let c = best; c !== s0 && c >= 0; c = prev[c]) path.push(c); path.reverse(); L.path = path; return path.length;
  }
  think(L) {
    const h = this.h, A = h.arena, pl = this.wm.player.p, D = h.dangerT, k0 = A.idx(L.i, L.j);
    const [px, pz] = [pl.x, pl.z], dp = Math.hypot(px - L.x, pz - L.z), seen = dp < 8 && !A.shielded(L.x, L.z, px, pz);
    const safe = (i, j) => D[A.idx(i, j)] === Infinity;
    const cover = (i, j) => { const [x, z] = A.center(i, j); return A.shielded(x, z, px, pz) ? 1 : 0; };
    // v nebezpečí: nejbližší bezpečná buňka (kryt navíc); když žádná není dosažitelná, aspoň nejmenší přetlak
    if (D[k0] < Infinity) { L.st = 'dodge'; this.plan(L, (i, j, d) => (safe(i, j) ? 100 - d * 2 + cover(i, j) * 3 : -h.dangerP[A.idx(i, j)] / 40 - d * 0.1), 12); return; }
    if (seen) { L.st = 'flee'; this.plan(L, (i, j, d) => { const [x, z] = A.center(i, j); return Math.hypot(x - px, z - pz) + cover(i, j) * 6 - d * 0.3 + (safe(i, j) ? 0 : -50); }, 8); return; }
    if (L.act <= 0 && dp > 9) { this.campaign(L); return; }
    if (!L.path.length || Math.random() < 0.2) { L.st = 'wander'; const r = Math.random(); this.plan(L, (i, j, d) => (safe(i, j) ? Math.sin(i * 12.9898 + j * 78.233 + r * 43758) * 2 + d * 0.15 + cover(i, j) : -99), 6); }
  }
  // kampaň podle archetypu (boss střídá všechno)
  campaign(L) {
    const h = this.h, A = h.arena, kind = L.T.act === 'vse' ? ['slib', 'billboard', 'megafon', 'navnada'][(Math.random() * 4) | 0] : L.T.act;
    L.act = 9 + Math.random() * 7;
    if (kind === 'slib') { if (h.fakePromise(L.i, L.j)) this.bubble(L, 'Dárek pro vás! Zadarmo!'); }
    else if (kind === 'billboard') {
      const opts = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [L.i + a, L.j + b]).filter(([i, j]) => A.free(i, j) && !h.bombAt(i, j) && !h.playerIn(i, j));
      if (opts.length) { const [i, j] = opts[(Math.random() * opts.length) | 0]; L.st = 'build'; L.tm = 1.6; L.buildAt = [i, j]; this.bubble(L, 'Postavím vám svoji tvář!'); }
    } else if (kind === 'megafon') { L.st = 'rally'; L.tm = 5; L.wave = 0.8; this.bubble(L, SLOGANS[(Math.random() * SLOGANS.length) | 0]); }
    else if (kind === 'navnada') { if (h.decoy(L.i, L.j, Math.random() < 0.4)) { this.bubble(L, 'To je jen malý dárek…'); L.act = 6; L.st = 'flee'; this.plan(L, (i, j, d) => d, 5); } }
  }
  update(dt) {
    const h = this.h, A = h.arena, am = SHARED.amb.value; this.t += dt;
    for (const L of this.list) {
      if (L.dead) continue;
      if (L.pop) { this.popStep(L, dt); continue; }
      L.inv = Math.max(0, L.inv - dt); L.act -= dt; L.shout -= dt; L.shove = Math.max(0, L.shove - dt);
      // stavba billboardu / rally stojí na místě
      if (L.st === 'build') { L.tm -= dt; if (h.dangerT[A.idx(L.i, L.j)] < Infinity) L.st = 'dodge'; else if (L.tm <= 0) { const [i, j] = L.buildAt; if (A.free(i, j) && !h.bombAt(i, j) && !h.playerIn(i, j)) { A.addBoard(i, j, h.portrait(L)); h.meterAdd(1); } L.st = 'wander'; } }
      else if (L.st === 'rally') {
        L.tm -= dt; L.rally += dt; h.meterAdd(dt * h.cfg.rally * (L.T.big ? 1.6 : 1));
        if ((L.wave -= dt) <= 0) { L.wave = 1.6; h.wave(L); }
        if (L.tm <= 0 || h.dangerT[A.idx(L.i, L.j)] < Infinity || Math.hypot(this.wm.player.p.x - L.x, this.wm.player.p.z - L.z) < 7) { L.st = 'wander'; L.rally = 0; }
      } else if ((L.tm -= dt) <= 0) { L.tm = 0.25 + Math.random() * 0.15; this.think(L); }
      // chůze po buňkách
      if (L.st !== 'build' && L.st !== 'rally' && L.path.length) {
        const c = L.path[0], [tx, tz] = A.center(c % A.N, (c / A.N) | 0);
        if (A.G[c] || h.bombAt(c % A.N, (c / A.N) | 0)) { L.path.length = 0; }
        else {
          const dx = tx - L.x, dz = tz - L.z, d = Math.hypot(dx, dz), sp = L.T.sp * (L.st === 'dodge' || L.st === 'flee' ? 1.3 : 1) * h.cfg.speed;
          if (d < 0.08) { L.path.shift(); }
          else { const s = Math.min(d, sp * dt); L.x += dx / d * s; L.z += dz / d * s; L.yaw = Math.atan2(dx, dz); L.walk += s * 3.2; }
        }
        const [ci, cj] = A.cell(L.x, L.z); L.i = ci; L.j = cj;
      }
      L.y += (A.ground(L.x, L.z) - L.y) * Math.min(1, dt * 12);
      // dotyk s hráčem: ochranka strčí
      const pl = this.wm.player, dp = Math.hypot(pl.p.x - L.x, pl.p.z - L.z);
      if (dp < 0.95 * L.k && !L.shove && !pl.dead) { L.shove = 2; _v.set(pl.p.x - L.x, 0, pl.p.z - L.z).normalize(); pl.v.addScaledVector(_v, 7); pl.v.y += 2.5; this.wm.hurt(8, 'strčila tě ochranka'); this.bubble(L, 'Ochranko!'); }
      // hlasy a hesla
      if (L.shout <= 0) { L.shout = 6 + Math.random() * 7; if (dp < 55) { this.bubble(L, SLOGANS[(Math.random() * SLOGANS.length) | 0]); natureCall(L.T.voice, { x: L.x, y: L.y + 2, z: L.z }, 0.55); if (L.st !== 'flee' && L.st !== 'dodge') h.meterAdd(0.4); } }
      this.pose(L, dt, am);
    }
    this.bubbles();
  }
  pose(L, dt, am) {
    const g = L.g, sw = Math.sin(L.walk), shouting = L.bubble && L.bubble.t < 2.2, rally = L.st === 'rally';
    g.position.set(L.x, L.y, L.z); g.rotation.y += (Math.atan2(Math.sin(L.yaw - g.rotation.y), Math.cos(L.yaw - g.rotation.y))) * Math.min(1, dt * 8);
    L.legs[0].rotation.x = sw * 0.6; L.legs[1].rotation.x = -sw * 0.6;
    L.arms[0].rotation.x = rally ? -2.6 : -sw * 0.5; L.arms[1].rotation.x = shouting || rally ? -1.45 : sw * 0.5;
    L.head.rotation.x = shouting ? -0.22 : 0; L.head.position.y = 1.62 + Math.abs(Math.sin(L.walk * 0.5)) * 0.04;
    L.mouth.scale.y = shouting ? 1.5 + Math.sin(this.t * 22) * 1.2 : 1;
    const ego = L.T.big ? 1.35 * (1 + this.h.meter / 160) : 1.35; L.head.scale.setScalar(ego);   // vůdci roste ego s kampaní
    const blink = L.inv > 0 && Math.sin(this.t * 40) > 0;
    g.traverse((o) => { if (o.material) o.material.color.setScalar(blink ? 2 : am); });
  }
  // výbuch: přetlak se stíněním; nad 30 kPa nebo v ohnivé kouli praskne (boss má tři životy)
  blast(x, y, z, I) {
    const A = this.h.arena, hits = [];
    for (const L of this.list) {
      if (L.dead || L.pop || L.inv > 0) continue;
      const d = Math.max(0.4, Math.hypot(L.x - x, L.y + 1.2 - y, L.z - z)); let P = overpressure(d / I.k);
      if (A.shielded(x, z, L.x, L.z)) P *= 0.25;
      // mez prasknutí 50 kPa (= POP_P v hunt.js)
      if (P > 50 || d < I.fireball.R * 0.9) { L.hp--; if (L.hp <= 0) { this.pop(L, x, z); hits.push(L); } else { L.inv = 2.5; L.st = 'dodge'; this.bubble(L, 'Au! To byla kampaň proti mně!'); this.h.meterAdd(-6); } }
    }
    return hits;
  }
  pop(L, bx, bz) {
    L.pop = 0.001; L.hv = new THREE.Vector3((L.x - bx) * 0.6 + (Math.random() - 0.5) * 2, 7 + Math.random() * 3, (L.z - bz) * 0.6 + (Math.random() - 0.5) * 2);
    this.bubble(L, POP[(Math.random() * POP.length) | 0], true);
    natureCall('pisk', { x: L.x, y: L.y + 2, z: L.z }, 0.6, null, 1);
    const w = this.wm; for (let n = 0; n < 8; n++) w.smoke.smoke.spawn(L.x + (Math.random() - 0.5), L.y + 1 + Math.random(), L.z + (Math.random() - 0.5), (Math.random() - 0.5) * 2, 1, (Math.random() - 0.5) * 2, 0.6, 1.2, 3 + Math.random() * 2, [1, 0.55, 0.75, 0.6], [1, 0.8, 0.9, 0], 0.9, 0.2);
    this.h.onPop(L);
  }
  // prasknutí: hlava uletí jako balonek, tělo splaskne, konfety a letáky
  popStep(L, dt) {
    L.pop += dt; const w = this.wm, k = L.k, hd = L.head;
    if (L.pop < 1.0) {
      const wp = hd.getWorldPosition(_v); if (hd.parent !== w.scene) { w.scene.attach(hd); }
      L.hv.y -= 4 * dt; hd.position.addScaledVector(L.hv, dt); hd.rotation.x += dt * 9; hd.rotation.z += dt * 6; hd.scale.multiplyScalar(1 + dt * 0.6);
      L.g.scale.set(k * (1 + L.pop * 0.35), k * Math.max(0.12, 1 - L.pop * 1.1), k * (1 + L.pop * 0.35));
    } else if (!L.burst) {
      L.burst = true; const p = hd.position; w.scene.remove(hd);
      natureCall('prask', { x: p.x, y: p.y, z: p.z }, 0.8, null, 1);
      const cols = [0xff3355, 0x33ccff, 0xffdd33, 0x55ee66, 0xcc55ff, 0xffffff];
      for (let n = 0; n < 90; n++) { const c = cols[n % cols.length]; w.parts.spawn(p.x, p.y, p.z, (Math.random() - 0.5) * 12, Math.random() * 9 - 2, (Math.random() - 0.5) * 12, ((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255, 2 + Math.random() * 2.5, 0.07 + Math.random() * 0.06, 0.25); }
      for (let n = 0; n < 24; n++) w.debris.spawn(p.x + (Math.random() - 0.5), p.y, p.z + (Math.random() - 0.5), (Math.random() - 0.5) * 6, 1 + Math.random() * 4, (Math.random() - 0.5) * 6, 0.12 + Math.random() * 0.06, n % 3 ? 0xf4f2ea : 0xd03030, 120, 25);
    } else if (L.pop > 6) { this.remove(L); }
    if (L.bubble) L.bubble.t += 0;
  }
  remove(L) { L.dead = true; this.wm.scene.remove(L.g); L.g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); L.head.geometry.dispose(); L.head.material.dispose(); if (L.bubble) { L.bubble.el.remove(); L.bubble = null; } }
  // bubliny s hesly: DOM nad hlavou (promítnutí), nejvýš 3 najednou, mizí po 2,8 s
  bubble(L, text, force) {
    if (!this.box) return; const live = this.list.filter((q) => q.bubble).length; if (live >= 3 && !force) return;
    if (!L.bubble) { const el = document.createElement('div'); el.className = 'hb'; this.box.appendChild(el); L.bubble = { el, t: 0 }; }
    L.bubble.el.textContent = text; L.bubble.t = 0; L.bubble.el.style.opacity = '1';
  }
  bubbles() {
    const cam = this.wm.camera, W = innerWidth, H = innerHeight;
    for (const L of this.list) {
      const b = L.bubble; if (!b) continue; b.t += 1 / 60;
      if (b.t > 2.8 || L.dead) { b.el.remove(); L.bubble = null; continue; }
      _v.set(L.x, L.y + 2.95 * L.k, L.z); if (L.pop) _v.copy(L.head.position).y += 0.9;
      _v.project(cam); const vis = _v.z < 1 && Math.abs(_v.x) < 1.1 && Math.abs(_v.y) < 1.1;
      b.el.style.display = vis ? 'block' : 'none'; if (!vis) continue;
      b.el.style.transform = `translate(${((_v.x + 1) / 2 * W) | 0}px, ${((1 - _v.y) / 2 * H) | 0}px) translate(-50%, -100%)`; b.el.style.opacity = String(Math.min(1, (2.8 - b.t) * 2));
    }
  }
  dispose() { for (const L of this.list) if (!L.dead) this.remove(L); if (this.box) this.box.textContent = ''; }
}
