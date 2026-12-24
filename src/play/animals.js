// Zvířata Světa: srnec (stádo), jelen (rudel, samci s parožím), vlk (smečka, lovec), zajíc (samotář, kličkuje), havran (hejno, létá),
// liška (samotářka, loví zajíce a kachny za soumraku), divočák (tlupa, ryje, brání se útokem na hráče)
// a kachna (hejnko na vodě, plave, krátce přeletí). Dobře živení dospělí se množí (mládě dorůstá).
// Každé má biorytmus: hlad, žízeň, únava (spánek podle denní doby), strach, výdrž při běhu, věk (mláďata dorůstají).
// Interakce: útěk před hráčem (při krčení se dá připlížit blíž), vlci loví srnce a zajíce, mršina, výbuch zabíjí a plaší,
// hráč může zvíře udeřit (levé tlačítko na zvíře). Vzhled z kvádrů jako ostatní svět; jeden instancovaný mesh na druh
// (4 volání kreslení), klouby se počítají na CPU (desítky zvířat × ~10 dílů).
import * as THREE from 'three';
import { solidAt } from './physics.js';
import { heightAt, waterAt, WORLDS } from '../world/gen.js';
import { pal, B } from '../core/palette.js';
import { VS, M_WATER } from '../core/const.js';
import { sfx } from '../audio/audio.js';
import { natureCall } from '../audio/nature.js';
import { humanEffect, blastInfo } from '../fx/blast.js';

// díl: [kloub, velikost xyz, střed vůči kloubu, barva]; kloub: [pivot xyz]
const SP = {
  srnec: {
    name: 'Srnec', n: 8, herd: 4, len: 1.1, h: 0.85, walk: 1.5, run: 10.5, stam: 14, fear: 16, young: 0.55, food: 'trava', life: 'den',
    joints: { body: [0, 0, 0], neck: [0, 0.82, 0.36], fl: [0.1, 0.58, 0.32], fr: [-0.1, 0.58, 0.32], bl: [0.1, 0.6, -0.32], br: [-0.1, 0.6, -0.32], tail: [0, 0.8, -0.44] },
    parts: [
      ['body', [0.3, 0.34, 0.86], [0, 0.74, 0], 0x8a5a33], ['body', [0.24, 0.1, 0.7], [0, 0.56, 0], 0xb08a62],
      ['neck', [0.13, 0.34, 0.14], [0, 0.15, 0.04], 0x80532f], ['neck', [0.15, 0.14, 0.26], [0, 0.33, 0.13], 0x7a4e2c],
      ['neck', [0.07, 0.06, 0.06], [0, 0.31, 0.27], 0x2a1d14], ['neck', [0.035, 0.12, 0.03], [0.06, 0.45, 0.07], 0x6b4426], ['neck', [0.035, 0.12, 0.03], [-0.06, 0.45, 0.07], 0x6b4426],
      ['neck', [0.03, 0.2, 0.03], [0.05, 0.6, 0.1], 0xd8c8a0, 1], ['neck', [0.03, 0.2, 0.03], [-0.05, 0.6, 0.1], 0xd8c8a0, 1],
      ['fl', [0.065, 0.58, 0.065], [0, -0.29, 0], 0x6e4526], ['fr', [0.065, 0.58, 0.065], [0, -0.29, 0], 0x6e4526],
      ['bl', [0.075, 0.6, 0.075], [0, -0.3, 0], 0x6e4526], ['br', [0.075, 0.6, 0.075], [0, -0.3, 0], 0x6e4526],
      ['tail', [0.09, 0.1, 0.04], [0, -0.03, 0], 0xe8e0d0],
    ],
  },
  jelen: {
    name: 'Jelen', n: 5, herd: 5, len: 1.9, h: 1.35, walk: 1.7, run: 12, stam: 18, fear: 24, young: 0.55, food: 'trava', life: 'soumrak',
    joints: { body: [0, 0, 0], neck: [0, 1.3, 0.62], fl: [0.17, 0.92, 0.55], fr: [-0.17, 0.92, 0.55], bl: [0.17, 0.95, -0.55], br: [-0.17, 0.95, -0.55], tail: [0, 1.25, -0.78] },
    parts: [
      ['body', [0.52, 0.56, 1.5], [0, 1.16, 0], 0x7a4a2a], ['body', [0.42, 0.18, 1.2], [0, 0.88, 0], 0x9a7350], ['body', [0.5, 0.6, 0.4], [0, 1.22, 0.55], 0x6e4426],
      ['neck', [0.22, 0.56, 0.24], [0, 0.24, 0.07], 0x6a4024], ['neck', [0.24, 0.22, 0.42], [0, 0.53, 0.21], 0x6a4024], ['neck', [0.1, 0.09, 0.08], [0, 0.5, 0.43], 0x24170f],
      ['neck', [0.06, 0.2, 0.05], [0.1, 0.72, 0.1], 0x5a3a20], ['neck', [0.06, 0.2, 0.05], [-0.1, 0.72, 0.1], 0x5a3a20],
      ['neck', [0.05, 0.62, 0.05], [0.16, 1.0, 0.06], 0xcbb894, 1], ['neck', [0.05, 0.62, 0.05], [-0.16, 1.0, 0.06], 0xcbb894, 1],
      ['neck', [0.3, 0.05, 0.05], [0.28, 1.18, 0.1], 0xcbb894, 1], ['neck', [0.3, 0.05, 0.05], [-0.28, 1.18, 0.1], 0xcbb894, 1],
      ['neck', [0.05, 0.32, 0.05], [0.36, 1.3, 0.12], 0xcbb894, 1], ['neck', [0.05, 0.32, 0.05], [-0.36, 1.3, 0.12], 0xcbb894, 1],
      ['fl', [0.1, 0.92, 0.1], [0, -0.46, 0], 0x5e3a20], ['fr', [0.1, 0.92, 0.1], [0, -0.46, 0], 0x5e3a20],
      ['bl', [0.12, 0.95, 0.12], [0, -0.47, 0], 0x5e3a20], ['br', [0.12, 0.95, 0.12], [0, -0.47, 0], 0x5e3a20],
      ['tail', [0.16, 0.14, 0.06], [0, -0.04, 0], 0xe8dcc0],
    ],
  },
  vlk: {
    name: 'Vlk', pred: ['srnec', 'jelen', 'zajic', 'divocak'], n: 3, herd: 3, len: 1.1, h: 0.7, walk: 1.6, run: 11.5, stam: 30, fear: 9, young: 0.6, food: 'maso', life: 'noc',
    joints: { body: [0, 0, 0], neck: [0, 0.62, 0.36], fl: [0.09, 0.44, 0.3], fr: [-0.09, 0.44, 0.3], bl: [0.09, 0.46, -0.3], br: [-0.09, 0.46, -0.3], tail: [0, 0.6, -0.4] },
    parts: [
      ['body', [0.27, 0.3, 0.8], [0, 0.56, 0], 0x7b7570], ['body', [0.3, 0.32, 0.3], [0, 0.6, 0.24], 0x8a847e],
      ['neck', [0.2, 0.2, 0.24], [0, 0.08, 0.16], 0x857f79], ['neck', [0.11, 0.1, 0.18], [0, 0.03, 0.36], 0x9a948e], ['neck', [0.05, 0.05, 0.04], [0, 0.06, 0.45], 0x1b1a19],
      ['neck', [0.05, 0.09, 0.04], [0.06, 0.21, 0.12], 0x5e5954], ['neck', [0.05, 0.09, 0.04], [-0.06, 0.21, 0.12], 0x5e5954],
      ['fl', [0.07, 0.44, 0.07], [0, -0.22, 0], 0x6d6762], ['fr', [0.07, 0.44, 0.07], [0, -0.22, 0], 0x6d6762],
      ['bl', [0.08, 0.46, 0.08], [0, -0.23, 0], 0x6d6762], ['br', [0.08, 0.46, 0.08], [0, -0.23, 0], 0x6d6762],
      ['tail', [0.08, 0.08, 0.34], [0, -0.06, -0.16], 0x6a645f],
    ],
  },
  zajic: {
    name: 'Zajíc', n: 7, herd: 1, len: 0.45, h: 0.3, walk: 1.2, run: 13, stam: 5, fear: 9, young: 0.6, food: 'trava', life: 'soumrak',
    joints: { body: [0, 0, 0], neck: [0, 0.24, 0.14], fl: [0.05, 0.12, 0.12], fr: [-0.05, 0.12, 0.12], bl: [0.07, 0.15, -0.08], br: [-0.07, 0.15, -0.08], tail: [0, 0.2, -0.17] },
    parts: [
      ['body', [0.17, 0.18, 0.32], [0, 0.19, 0], 0x9a7b58], ['neck', [0.12, 0.12, 0.14], [0, 0.05, 0.06], 0x947452], ['neck', [0.04, 0.04, 0.03], [0, 0.04, 0.14], 0x3b2a1e],
      ['neck', [0.035, 0.17, 0.045], [0.032, 0.19, 0.02], 0x8c6c4a], ['neck', [0.035, 0.17, 0.045], [-0.032, 0.19, 0.02], 0x8c6c4a],
      ['fl', [0.04, 0.12, 0.04], [0, -0.06, 0], 0x8a6a48], ['fr', [0.04, 0.12, 0.04], [0, -0.06, 0], 0x8a6a48],
      ['bl', [0.06, 0.1, 0.18], [0, -0.1, 0.02], 0x8a6a48], ['br', [0.06, 0.1, 0.18], [0, -0.1, 0.02], 0x8a6a48],
      ['tail', [0.06, 0.06, 0.05], [0, 0, 0], 0xf0ebe0],
    ],
  },
  havran: {
    name: 'Havran', n: 12, herd: 12, len: 0.3, h: 0.2, walk: 0.6, run: 9, stam: 999, fear: 7, young: 0.8, food: 'trava', life: 'den', bird: true,
    joints: { body: [0, 0, 0], neck: [0, 0.12, 0.12], wl: [0.05, 0.12, 0.02], wr: [-0.05, 0.12, 0.02], fl: [0.03, 0.06, 0.02], fr: [-0.03, 0.06, 0.02], tail: [0, 0.1, -0.13] },
    parts: [
      ['body', [0.12, 0.11, 0.26], [0, 0.11, 0], 0x1f2126], ['neck', [0.09, 0.09, 0.1], [0, 0.03, 0.04], 0x24262b], ['neck', [0.03, 0.03, 0.07], [0, 0.02, 0.12], 0x3a3a3a],
      ['wl', [0.36, 0.02, 0.16], [0.18, 0, 0], 0x191b20], ['wr', [0.36, 0.02, 0.16], [-0.18, 0, 0], 0x191b20],
      ['fl', [0.015, 0.06, 0.015], [0, -0.03, 0], 0x3a3530], ['fr', [0.015, 0.06, 0.015], [0, -0.03, 0], 0x3a3530],
      ['tail', [0.1, 0.02, 0.14], [0, 0, -0.06], 0x1b1d22],
    ],
  },
  liska: {
    name: 'Liška', pred: ['zajic', 'kachna'], n: 2, herd: 1, len: 0.7, h: 0.4, walk: 1.3, run: 12, stam: 12, fear: 11, young: 0.6, food: 'maso', life: 'soumrak',
    joints: { body: [0, 0, 0], neck: [0, 0.36, 0.24], fl: [0.06, 0.26, 0.2], fr: [-0.06, 0.26, 0.2], bl: [0.06, 0.27, -0.2], br: [-0.06, 0.27, -0.2], tail: [0, 0.34, -0.27] },
    parts: [
      ['body', [0.17, 0.17, 0.5], [0, 0.33, 0], 0xc0642a], ['body', [0.12, 0.06, 0.4], [0, 0.24, 0.02], 0xe8dccb],
      ['neck', [0.13, 0.13, 0.14], [0, 0.03, 0.08], 0xc66a2e], ['neck', [0.06, 0.06, 0.12], [0, 0, 0.2], 0xe8dccb], ['neck', [0.03, 0.03, 0.03], [0, 0.01, 0.27], 0x1a1614],
      ['neck', [0.04, 0.08, 0.03], [0.04, 0.12, 0.06], 0x2a1d16], ['neck', [0.04, 0.08, 0.03], [-0.04, 0.12, 0.06], 0x2a1d16],
      ['fl', [0.04, 0.26, 0.04], [0, -0.13, 0], 0x2a1d16], ['fr', [0.04, 0.26, 0.04], [0, -0.13, 0], 0x2a1d16],
      ['bl', [0.045, 0.27, 0.045], [0, -0.135, 0], 0x3a2416], ['br', [0.045, 0.27, 0.045], [0, -0.135, 0], 0x3a2416],
      ['tail', [0.1, 0.1, 0.36], [0, -0.05, -0.17], 0xb65d27], ['tail', [0.07, 0.07, 0.07], [0, -0.06, -0.37], 0xf2ece2],
    ],
  },
  divocak: {
    name: 'Divočák', n: 5, herd: 4, len: 1.2, h: 0.8, walk: 1.2, run: 9.5, stam: 10, fear: 13, young: 0.4, food: 'vse', life: 'noc', brave: true,
    joints: { body: [0, 0, 0], neck: [0, 0.6, 0.42], fl: [0.13, 0.36, 0.34], fr: [-0.13, 0.36, 0.34], bl: [0.13, 0.38, -0.36], br: [-0.13, 0.38, -0.36], tail: [0, 0.62, -0.54] },
    parts: [
      ['body', [0.42, 0.46, 1.0], [0, 0.6, 0], 0x3b322b], ['body', [0.3, 0.12, 0.5], [0, 0.86, 0.14], 0x2a231e],
      ['neck', [0.3, 0.32, 0.3], [0, -0.04, 0.12], 0x332a24], ['neck', [0.18, 0.16, 0.24], [0, -0.14, 0.34], 0x3e342d], ['neck', [0.12, 0.1, 0.03], [0, -0.16, 0.47], 0x7c6a5e],
      ['neck', [0.025, 0.08, 0.025], [0.07, -0.13, 0.4], 0xe9e2d0], ['neck', [0.025, 0.08, 0.025], [-0.07, -0.13, 0.4], 0xe9e2d0],
      ['fl', [0.08, 0.36, 0.08], [0, -0.18, 0], 0x241e1a], ['fr', [0.08, 0.36, 0.08], [0, -0.18, 0], 0x241e1a],
      ['bl', [0.09, 0.38, 0.09], [0, -0.19, 0], 0x241e1a], ['br', [0.09, 0.38, 0.09], [0, -0.19, 0], 0x241e1a],
      ['tail', [0.03, 0.16, 0.03], [0, -0.08, 0], 0x241e1a],
    ],
  },
  kachna: {
    name: 'Kachna', n: 6, herd: 5, len: 0.4, h: 0.3, walk: 0.7, run: 11, stam: 999, fear: 9, young: 0.5, food: 'trava', life: 'den', bird: true, swim: true,
    joints: { body: [0, 0, 0], neck: [0, 0.16, 0.12], wl: [0.07, 0.15, 0], wr: [-0.07, 0.15, 0], fl: [0.04, 0.07, 0], fr: [-0.04, 0.07, 0], tail: [0, 0.14, -0.17] },
    parts: [
      ['body', [0.16, 0.13, 0.32], [0, 0.13, 0], 0x8a7b62], ['body', [0.13, 0.04, 0.05], [0, 0.15, 0.13], 0xe8e2d4],
      ['neck', [0.08, 0.14, 0.08], [0, 0.07, 0.02], 0x1f5a34], ['neck', [0.09, 0.08, 0.1], [0, 0.15, 0.04], 0x1f5a34], ['neck', [0.05, 0.025, 0.08], [0, 0.13, 0.12], 0xd7a62a],
      ['wl', [0.3, 0.02, 0.15], [0.15, 0, 0], 0x6e6250], ['wr', [0.3, 0.02, 0.15], [-0.15, 0, 0], 0x6e6250],
      ['fl', [0.02, 0.07, 0.04], [0, -0.035, 0.01], 0xd98a1e], ['fr', [0.02, 0.07, 0.04], [0, -0.035, 0.01], 0xd98a1e],
      ['tail', [0.1, 0.04, 0.08], [0, 0, -0.03], 0x2b2b2b],
    ],
  },
};
export const SPECIES = SP;

const _m = new THREE.Matrix4(), _w = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _t = new THREE.Matrix4(), _r = new THREE.Matrix4(), _o = new THREE.Matrix4(), _sc = new THREE.Matrix4(), _c = new THREE.Color();
const GRAY = new THREE.Color(0x9a9690), ZERO3 = [0, 0, 0];   // šedivění starých, nulový díl (paroží samic)
const rnd = Math.random, ang = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function boxGeo() {
  const g = new THREE.BoxGeometry(1, 1, 1), n = g.attributes.normal, c = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) { const y = n.getY(i), x = n.getX(i); const f = y > 0.5 ? 1 : y < -0.5 ? 0.55 : Math.abs(x) > 0.5 ? 0.82 : 0.72; c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = f; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

export class Animals {
  constructor(wm) {
    this.wm = wm; this.lod = wm.lod; this.list = []; this.meshes = {}; this.t = 0; this.blasts = []; this.nextId = 1;
    const W = WORLDS[wm.type] || {}; this.sea = W.sea != null ? W.sea : -1e9; this.hasWater = wm.type !== 'plocha';
    const g = boxGeo();
    for (const k in SP) {
      const s = SP[k], max = (s.n + 6) * s.parts.length;
      const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ vertexColors: true }), max);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false;
      const col = new THREE.Color(); for (let i = 0; i < max; i++) m.setColorAt(i, col.setHex(s.parts[i % s.parts.length][3]));
      wm.scene.add(m); this.meshes[k] = m;
    }
    this.spawnT = 0; this.wl = new Map();
    const dm = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ vertexColors: true }), 240); dm.count = 0; dm.frustumCulled = false; wm.scene.add(dm);
    this.drops = { mesh: dm, i: 0, max: 240 };
  }
  // --- populace kolem hráče ---
  // kolik jich kolem hráče má být: strop druhu × hustota v kraji vůči výchozí (přemnožení i úbytek je vidět)
  target(k) { const E = this.wm.eco; if (!E || !E.P[k]) return SP[k].n; return Math.round(SP[k].n * Math.max(0, Math.min(1.8, E.density(k) / E.base[k]))); }
  count(k) { let n = 0; for (const a of this.list) if (a.sp === k && !a.dead) n++; return n; }
  spawnGroup(k, near) {
    const s = SP[k], p = this.wm.player.p;
    for (let tries = 0; tries < 12; tries++) {
      const a0 = rnd() * Math.PI * 2, r0 = (k === 'vlk' || k === 'divocak' ? 55 : 28) + rnd() * 45;
      const cx = (near ? near.x : p.x) + Math.cos(a0) * r0, cz = (near ? near.z : p.z) + Math.sin(a0) * r0;
      if (s.swim) {   // kachny jen na vodě
        if (!this.onWater(cx, cz)) continue;
        const herd = this.nextId, n = Math.min(s.herd, this.target(k) - this.count(k)); if (n <= 0) return;
        for (let i = 0; i < n; i++) { const x = cx + (rnd() - 0.5) * 4, z = cz + (rnd() - 0.5) * 4; if (this.onWater(x, z)) this.add(k, x, this.lvl(x, z) - 0.03, z, herd, rnd() < 0.25 ? 0.3 : 1); }
        return;
      }
      const gy = this.groundAt(cx, cz); if (gy == null || gy < this.lvl(cx, cz) + 0.05) continue;
      const n = Math.min(s.herd, this.target(k) - this.count(k)); if (n <= 0) return;
      const herd = this.nextId;
      for (let i = 0; i < n; i++) {
        const x = cx + (rnd() - 0.5) * 6, z = cz + (rnd() - 0.5) * 6, y = this.groundAt(x, z); if (y == null || this.onWater(x, z)) continue;
        this.add(k, x, y, z, herd, rnd() < (this.wm.eco && this.wm.eco.P[k] ? this.wm.eco.mix(k).young : 0.2) ? 0.3 : 1);
      }
      return;
    }
  }
  add(k, x, y, z, herd, age = 1) {
    const a = { id: this.nextId++, sp: k, s: SP[k], x, y, z, yaw: rnd() * Math.PI * 2, v: 0, vy: 0, st: 'wander', tm: rnd() * 4, herd,
      hunger: 0.2 + rnd() * 0.4, thirst: rnd() * 0.4, tired: rnd() * 0.3, fear: 0, stam: SP[k].stam, age, hp: 2, ph: rnd() * 10, look: 0, lie: 0,
      tx: x, tz: z, threat: null, air: 0, vx: 0, vz: 0, bvy: 0, dead: false, deadT: 0, gy: y, breed: 120 + rnd() * 240, anger: 0 };
    // jedinec: pohlaví a stáří podle složení populace kraje, vlastní plachost, kulhání po zranění; trus po čase
    const mx = this.wm.eco && this.wm.eco.P[k] ? this.wm.eco.mix(k) : { female: 0.52, old: 0.1 };
    a.sex = rnd() < mx.female ? 'f' : 'm'; a.old = age >= 1 && rnd() < mx.old; a.shy = 0.75 + rnd() * 0.5; a.limp = 0; a.poop = 60 + rnd() * 240;
    if (a.old || age < 1) a.hp = 1;
    this.list.push(a); return a;
  }
  // povrch: nejvyšší pevná buňka (2 cm) kolem výšky y0; bez načtených dat výška z generátoru
  groundAt(x, z, y0) {
    const L = this.lod;
    if (y0 == null) { y0 = heightAt(this.wm.type, this.wm.seed, x, z); if (this.lod.sample(Math.floor(x / VS), Math.floor(y0 / VS), Math.floor(z / VS)) < 0) return y0; }
    const top = y0 + 0.75;
    if (solidAt(L, x, top, z)) { let y = top; for (let i = 0; i < 40 && solidAt(L, x, y, z); i++) y += 0.1; return y - 0.1 > y0 + 0.75 ? null : y; }
    for (let y = top; y > y0 - 6; y -= 0.1) if (solidAt(L, x, y, z)) { let yy = y; while (solidAt(L, x, yy + 0.02, z)) yy += 0.02; return (Math.floor(yy / 0.02) + 1) * 0.02; }
    return null;
  }
  // hladina v bodě (moře, jezero, řeka) – mezipaměť po 2 m
  lvl(x, z) { const k = Math.floor(x / 2) * 100003 + Math.floor(z / 2); let v = this.wl.get(k); if (v === undefined) { v = this.hasWater ? waterAt(this.wm.type, this.wm.seed, x, z) : -1e9; this.wl.set(k, v); if (this.wl.size > 20000) this.wl.clear(); } return v; }
  onWater(x, z) { return this.hasWater && heightAt(this.wm.type, this.wm.seed, x, z) < this.lvl(x, z) - 0.08; }
  // hladina pro plavce, jinak zem
  surf(a, x, z, y0) { return a.s.swim && this.onWater(x, z) ? this.lvl(x, z) - 0.03 : this.groundAt(x, z, y0); }
  // směr k nejbližšímu suchu (8 směrů po 1 m do 10 m)
  dryDir(a) { const wl = this.lvl(a.x, a.z); for (let r = 1; r <= 24; r += r < 6 ? 1 : 3) for (let i = 0; i < 12; i++) { const q = i * Math.PI / 6 + a.id, x = a.x + Math.sin(q) * r, z = a.z + Math.cos(q) * r; if (!this.onWater(x, z) && heightAt(this.wm.type, this.wm.seed, x, z) < wl + 1.1) return q; } return a.yaw + Math.PI * 0.5; }   // suchý a nízký břeh do 24 m
  // trus: shluk tmavých kuliček (instance, nejvýš 240, nejstarší mizí)
  dropping(a) {
    const D = this.drops, n = a.s.len > 1.5 ? 5 : a.s.len > 0.8 ? 4 : 2, col = a.s.food === 'maso' ? 0x5a4a3a : 0x3b2a1a;
    for (let i = 0; i < n; i++) {
      const j = D.i++ % D.max, r = a.s.len * 0.03 + 0.012, bx = a.x - Math.sin(a.yaw) * a.s.len * 0.45 + (rnd() - 0.5) * 0.12, bz = a.z - Math.cos(a.yaw) * a.s.len * 0.45 + (rnd() - 0.5) * 0.12;
      _w.compose(_p.set(bx, a.y + r * 0.5, bz), _q.identity(), _s.set(r, r * 0.8, r)); D.mesh.setMatrixAt(j, _w); D.mesh.setColorAt(j, _c.setHex(col));
    }
    D.mesh.count = Math.min(D.max, D.i); D.mesh.instanceMatrix.needsUpdate = true; if (D.mesh.instanceColor) D.mesh.instanceColor.needsUpdate = true; this.poops = (this.poops || 0) + 1;
  }
  wet(x, y, z) { const v = this.lod.sample(Math.floor(x / VS), Math.floor((y + 0.05) / VS), Math.floor(z / VS)); return v > 0 && pal.mat[v] === M_WATER; }
  onGrass(a) { const v = this.lod.sample(Math.floor(a.x / VS), Math.floor((a.y - 0.03) / VS), Math.floor(a.z / VS)); return v === B.trava || v === B.trava2 || v === B.listi; }
  // --- vnější podněty ---
  blast(x, y, z, R, kg) {
    const k = Math.cbrt(kg);
    for (const a of this.list) {
      if (a.dead) continue;
      const d = Math.hypot(a.x - x, a.y - y, a.z - z);
      if (d < R * 2.2) { this.kill(a, Math.atan2(a.x - x, a.z - z), 8 / (1 + d)); continue; }
      if (d < 35 * k) { a.fear = 1; a.threat = { x, z, t: 25 }; a.tired = 0; }
    }
  }
  // čelo rázové vlny dorazilo ke zvířeti: smrt podle přetlaku (plíce, menší tvor = citlivější), odhození, panika
  blastHit(a, x, y, z, d, kg) {
    if (!this.list.includes(a)) return;
    const k = Math.cbrt(kg), body = { srnec: [0.45, 30], jelen: [0.9, 130], vlk: [0.4, 40], zajic: [0.06, 3.5], havran: [0.03, 0.5], liska: [0.12, 7], divocak: [0.55, 90], kachna: [0.04, 1.2] }[a.sp];
    const h = humanEffect(d, kg, { CdA: body[0], m: body[1] }), dir = Math.atan2(a.x - x, a.z - z);
    const small = a.s.len < 0.8 ? 1.6 : 1;
    if (!a.dead && (h.lung * small > 0.5 + Math.random() * 0.8 || d < blastInfo(kg).fireball.R)) { this.kill(a, dir, Math.min(50, h.v)); return; }
    if (h.v > 0.8) { a.vx = Math.sin(dir) * h.v; a.vz = Math.cos(dir) * h.v; a.bvy = h.v * 0.3; a.flung = 1.5; if (h.v > 4 && Math.random() < 0.5) a.limp = 1; }
    if (!a.dead && d < 60 * k) { a.fear = 1; a.threat = { x, z, t: 25 + Math.random() * 15 }; a.tired = 0; if (a.s.bird) { a.air = 1; a.vy = 6; } }
  }
  kill(a, dir = 0, push = 0) {
    if (a.dead) return; a.dead = true; a.st = 'dead'; a.deadT = 0; a.v = 0; a.lie = 1;
    if (this.wm.eco) this.wm.eco.died(a.sp, a.age < 1 ? 'j' : a.old ? 'o' : 'a', a.sex);
    if (push) { a.vx = Math.sin(dir) * push; a.vz = Math.cos(dir) * push; a.bvy = push * 0.5; }
    if (a.s.bird) a.air = 0;
  }
  // úder hráče: paprsek proti kouli těla
  pick(o, d, maxD = 4.5) {
    let best = null, bt = maxD;
    for (const a of this.list) {
      const r = a.s.len * 0.45 * (0.5 + 0.5 * a.age), cx = a.x - o.x, cy = a.y + a.s.h * 0.6 * a.age - o.y, cz = a.z - o.z;
      const t = cx * d.x + cy * d.y + cz * d.z; if (t < 0 || t > bt) continue;
      const q = cx * cx + cy * cy + cz * cz - t * t; if (q < r * r) { best = a; bt = t; }
    }
    return best;
  }
  hit(a) {
    const p = this.wm.player.p;
    sfx('hit.flesh', { x: a.x, y: a.y, z: a.z }, { vol: 0.6 });
    if (a.dead) return;
    if (--a.hp <= 0) this.kill(a, Math.atan2(a.x - p.x, a.z - p.z), 3);
    else { a.limp = 1; if (a.s.brave) { a.anger = 1; a.st = 'charge'; a.tm = 6; } else { a.fear = 1; a.threat = { x: p.x, z: p.z, t: 15 }; if (a.s.pred) a.st = 'wander'; } }
    this.wm.parts.burst(a.x, a.y + a.s.h * 0.6, a.z, 6, 0x8a1c14, 2, 0.5, 0.03);
  }
  // --- simulace ---
  update(dt) {
    this.t += dt;
    const wm = this.wm, pl = wm.player, sky = wm.sky, g = dt * (sky.speed || 1);   // biologické hodiny běží s časem dne
    const tday = sky.t, night = tday < 0.22 || tday > 0.8, dusk = (tday > 0.18 && tday < 0.3) || (tday > 0.72 && tday < 0.84), noon = tday > 0.38 && tday < 0.62;
    // populace
    this.spawnT -= dt;
    if (this.spawnT <= 0 && wm.spawned && !this.noAuto) {
      this.spawnT = 3;
      const K = Object.keys(SP), i0 = (this.spawnI = ((this.spawnI || 0) + 1) % K.length);   // druhy na střídačku
      for (let j = 0; j < K.length; j++) { const k = K[(i0 + j) % K.length]; if (this.count(k) < this.target(k) - (SP[k].herd > 1 ? 1 : 0)) { this.spawnGroup(k); break; } }
    }
    this.birdLead = this.list.find((q) => q.sp === 'havran' && !q.dead);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const a = this.list[i];
      const dp = Math.hypot(a.x - pl.p.x, a.z - pl.p.z);
      if ((!this.noAuto && dp > 170) || (a.dead && a.deadT > 90 && !this.noAuto)) { this.list.splice(i, 1); continue; }
      this.think(a, dt, g, { night, dusk, noon, pl, dp });
      this.move(a, dt);
    }
    this.draw();
    if (night && rnd() < dt * 0.02) { const w = this.list.find((q) => q.sp === 'vlk' && !q.dead && q.st === 'wander'); if (w) { w.st = 'howl'; w.tm = 3; sfx('amb.howl', { x: w.x, y: w.y, z: w.z }, { vol: 0.7 }); } }
    this.voices(dt, { night, dusk });
  }
  // hlasy zvířat (zvuky přírody): jelen troubí v říji (podzim, soumrak a noc), divočáci chrochtají při hledání potravy,
  // kachny na vodě kvákají, liška v noci štěká; srnec na útěku štěká (poplach) – viz think()
  voices(dt, E) {
    if ((this.vT = (this.vT || 0) + dt) < 0.5) return; const T = this.vT; this.vT = 0;
    const season = this.season ?? 0, pl = this.wm.player.p;
    for (const a of this.list) {
      if (a.dead || a.st === 'sleep') continue; const d = Math.hypot(a.x - pl.x, a.z - pl.z); if (d > (a.sp === 'jelen' ? 140 : 60)) continue;
      let r = 0;
      if (a.sp === 'jelen' && a.sex === 'm') r = season === 2 && (E.dusk || E.night) ? 1 / 25 : 0;
      else if (a.sp === 'divocak') r = a.st === 'eat' || a.st === 'wander' ? 1 / 45 : 0;
      else if (a.sp === 'kachna') r = !a.air && this.onWater(a.x, a.z) ? 1 / 70 : 0;
      else if (a.sp === 'liska') r = E.night ? 1 / 45 : 0;
      if (r && rnd() < r * T) natureCall(a.sp, { x: a.x, y: a.y + 0.6, z: a.z }, a.sp === 'jelen' ? 0.7 : 0.45);
    }
  }
  // rozmnožování: dobře živený dospělý s partnerem svého druhu poblíž, populace pod stropem
  breedStep(a, s, g) {
    if (a.age >= 1 && a.hunger < 0.4 && a.thirst < 0.6 && a.st !== 'flee' && a.st !== 'sleep' && (a.breed -= g) <= 0) {
      a.breed = 600 + rnd() * 600;
      const mate = this.list.find((q) => q !== a && q.sp === a.sp && !q.dead && q.age >= 1 && Math.hypot(q.x - a.x, q.z - a.z) < 25);
      if (mate && this.count(a.sp) < s.n + 4) {
        const y = s.swim ? this.surf(a, a.x, a.z, a.y) : a.y, c = this.add(a.sp, a.x + (rnd() - 0.5) * 0.6, y ?? a.y, a.z + (rnd() - 0.5) * 0.6, a.herd, 0.15);
        c.mom = a.id; c.hunger = 0.1; c.breed = 1e9; a.hunger += 0.15; this.births = (this.births || 0) + 1;
      }
    }
    if (a.age >= 1 && a.breed > 1e8) a.breed = 600 + rnd() * 600;   // dospělé mládě
  }
  // neplavec ve vodě: plave k nejbližšímu nízkému břehu (nikdo nepase dno); vrací true, když se tím krok končí
  waterGuard(a, s, dt) {
    if (!s.swim && !s.bird && !a.flung && this.wet(a.x, a.y + 0.3, a.z)) {
      a.wetT = (a.wetT || 0) + dt;
      if (a.shore == null || a.tm < -5) { a.shore = this.dryDir(a); a.tm = 0; }
      a.st = 'wander'; a.want = a.shore; a.spd = s.walk * 1.6; a.look = 0; return true;
    }
    a.shore = null; a.wetT = 0; return false;
  }
  think(a, dt, g, E) {
    const s = a.s, pl = E.pl;
    if (a.dead) { a.deadT += dt; a.v = 0; return; }
    // biorytmus
    a.hunger = Math.min(1, a.hunger + g / (s.food === 'maso' ? 600 : s.food === 'vse' ? 420 : 300));
    a.thirst = this.hasWater ? Math.min(1, a.thirst + g / 420) : 0;
    const sleepTime = s.life === 'den' ? E.night : s.life === 'noc' ? E.noon : (E.noon || (E.night && !E.dusk));
    a.tired = Math.max(0, Math.min(1, a.tired + (a.st === 'sleep' ? -g / 200 : g / (sleepTime ? 120 : 900))));
    if (a.age < 1) a.age = Math.min(1, a.age + g / 2400);
    if (a.hunger >= 1) { a.starve = (a.starve || 0) + g; if (a.starve > 600) { this.kill(a); return; } } else a.starve = 0;
    a.tm -= dt;
    this.breedStep(a, s, g);
    if (this.waterGuard(a, s, dt)) return;
    // trus: po čase na suché zemi (pastva, chůze)
    if (!s.bird && (a.poop -= g) <= 0) { a.poop = (s.len > 1 ? 180 : 120) + rnd() * 360; if (!this.wet(a.x, a.y + 0.05, a.z)) this.dropping(a); }
    // přirozená smrt stářím (vzácná): mršina zůstane a přivolá mrchožrouty
    if (a.old && rnd() < g / 60000) { this.kill(a); a.natural = true; return; }
    if (a.threat) { a.threat.t -= dt; if (a.threat.t <= 0) a.threat = null; }
    // ohrožení: hráč (krčení = poloviční dosah), vlci pro kořist, výbuch
    let tx = null, tz = null, td = 1e9;
    const sneak = pl.crouch ? 0.45 : pl.fly ? 0.8 : 1, sleepK = a.st === 'sleep' ? 0.4 : 1;
    // divočák: blízko hráče se mláďaty nebo rozzuřený zaútočí, jinak uteče
    if (a.calm > 0) a.calm -= dt;
    if (s.brave && !pl.dead && a.age >= 1 && !(a.calm > 0) && a.st !== 'charge' && a.st !== 'sleep' && E.dp < 6 * sneak) {
      const kids = this.list.some((q) => q.herd === a.herd && q.age < 1 && !q.dead);
      if (kids || a.anger > 0) { a.st = 'charge'; a.tm = 6; sfx('hit.flesh', { x: a.x, y: a.y, z: a.z }, { vol: 0.2, rate: 0.5 }); }
    }
    if (a.st === 'charge') {
      // zblízka zpomalí: s plnou rychlostí a omezeným otáčením by hráče jen obíhal (poloměr zatáčky v/ω > dosah útoku)
      a.want = Math.atan2(pl.p.x - a.x, pl.p.z - a.z); a.spd = E.dp < 3 ? s.run * 0.6 : s.run; a.look = 0;
      if (E.dp < 1.2 && pl.p.y - a.y < 2.4 && a.y - pl.p.y < 1.2) {
        const d = Math.atan2(pl.p.x - a.x, pl.p.z - a.z); this.wm.hurt(18, 'divočák'); pl.v.x += Math.sin(d) * 7; pl.v.z += Math.cos(d) * 7; pl.v.y += 3; pl.ground = false;
        a.anger = 0; a.st = 'wander'; a.calm = 8; a.threat = { x: pl.p.x, z: pl.p.z, t: 5 }; this.charges = (this.charges || 0) + 1;
      } else if (a.tm <= 0 || pl.dead) { a.st = 'wander'; a.anger = 0; a.calm = 6; }
      if (a.st === 'charge') return;
    }
    if (!s.pred && E.dp < s.fear * a.shy * (a.age < 1 ? 1.2 : 1) * sneak * sleepK * (pl.vel && pl.vel > 4 ? 1.5 : 1)) { tx = pl.p.x; tz = pl.p.z; td = E.dp; }
    if (s.pred && E.dp < 7 * sneak) { tx = pl.p.x; tz = pl.p.z; td = E.dp; }   // šelma je plachá, ale ne panicky
    for (const w of this.list) if (w.s.pred && !w.dead && w.s.pred.includes(a.sp) && (w.st === 'hunt' || w.st === 'eat')) { const d = Math.hypot(w.x - a.x, w.z - a.z); if (d < (w.st === 'hunt' ? 30 : 12) * sleepK && d < td) { tx = w.x; tz = w.z; td = d; } }
    if (a.threat && td > 1e8) { tx = a.threat.x; tz = a.threat.z; td = 0; }
    if (tx != null) {
      if (a.st !== 'flee') { a.st = 'flee'; a.tm = 4 + rnd() * 3; if ((a.sp === 'srnec' || a.sp === 'kachna') && !(a.barkT > this.t) && rnd() < 0.7) { a.barkT = this.t + 10; natureCall(a.sp, { x: a.x, y: a.y + 0.6, z: a.z }, 0.6, null, 1); } if (s.bird) { a.air = 1; a.vy = 4; if (s.swim) a.ty = Math.max(this.lvl(a.x, a.z), a.gy) + 3.5; sfx('chrlic.wing', { x: a.x, y: a.y, z: a.z }, { vol: 0.35, rate: 1.6 }); } }
      const away = Math.atan2(a.x - tx, a.z - tz);
      a.want = a.sp === 'zajic' ? away + Math.sin(this.t * 3 + a.id) * 0.9 : away;
      a.spd = s.run * (a.stam > 0 ? 1 : 0.55) * (0.7 + 0.3 * a.age); a.stam -= dt; a.fear = 1;
      return;
    }
    a.stam = Math.min(s.stam, a.stam + dt * (a.st === 'hunt' ? 0 : 0.35)); a.fear = Math.max(0, a.fear - dt * 0.2);
    if (a.st === 'flee') { a.st = 'wander'; a.tm = 0; }
    // spánek
    if (s.swim && a.st === 'flee' && a.air) a.ty = Math.max(this.lvl(a.x, a.z), a.gy) + 3.5;
    if (a.st === 'sleep') { a.spd = 0; if (!sleepTime && a.tired < 0.1) { a.st = 'wander'; a.tm = 0; } return; }
    if (sleepTime && a.tired > 0.6 && a.st !== 'hunt' && a.st !== 'eat') { a.st = 'sleep'; a.spd = 0; if (s.bird) this.land(a); return; }
    if (a.st === 'howl') { a.spd = 0; if (a.tm <= 0) a.st = 'wander'; return; }
    // šelmy (vlk, liška): lov a žraní
    if (s.pred) {
      if (a.st === 'eat') { a.spd = 0; a.hunger = Math.max(0, a.hunger - g / 25); const c = a.prey; if (!c || a.hunger < 0.05 || a.tm < -30) { a.st = 'wander'; a.prey = null; } else a.want = Math.atan2(c.x - a.x, c.z - a.z); return; }
      const carc = this.list.find((q) => q.dead && s.pred.includes(q.sp) && q.deadT < 80 && Math.hypot(q.x - a.x, q.z - a.z) < 30);
      if (a.hunger > 0.35 && carc) { const d = Math.hypot(carc.x - a.x, carc.z - a.z); a.want = Math.atan2(carc.x - a.x, carc.z - a.z); a.spd = d > 1.2 ? s.walk * 2.5 : 0; if (d <= 1.2) { a.st = 'eat'; a.prey = carc; a.tm = 20; } return; }
      if (a.hunger > 0.55 && (a.stam > 3 || (a.st === 'hunt' && a.stam > 0))) {
        let pr = a.st === 'hunt' && a.prey && !a.prey.dead ? a.prey : null;
        if (!pr) { let bd = 60; for (const q of this.list) if (!q.dead && s.pred.includes(q.sp) && !q.air && !(q.s.swim && this.onWater(q.x, q.z)) && (q.sp !== 'divocak' || q.age < 1 || a.sp === 'vlk')) { const d = Math.hypot(q.x - a.x, q.z - a.z) * (q.limp ? 0.45 : q.old || q.age < 1 ? 0.6 : 1); if (d < bd) { bd = d; pr = q; } } }
        if (pr) {
          a.st = 'hunt'; a.prey = pr; const d = Math.hypot(pr.x - a.x, pr.z - a.z);
          // obklíčení: smečka se rozestoupí do stran
          const side = ((a.id % 3) - 1) * Math.min(1, d / 15) * 0.6;
          a.want = Math.atan2(pr.x + pr.v * Math.sin(pr.yaw) * 0.5 - a.x, pr.z + pr.v * Math.cos(pr.yaw) * 0.5 - a.z) + side;
          a.spd = d > 40 ? s.walk * 2.5 : s.run; if (d < 40) a.stam -= dt;
          if (d < 0.9 + pr.s.len * 0.4) { this.kill(pr, a.yaw, 1.5); sfx('hit.flesh', { x: pr.x, y: pr.y, z: pr.z }, { vol: 0.8 }); a.st = 'eat'; a.tm = 20; for (const w of this.list) if (w.herd === a.herd && w !== a && !w.dead) { w.st = 'wander'; w.tm = 0; } }
          return;
        }
      }
      if (a.st === 'hunt') a.st = 'wander';
    }
    // pití
    if (a.thirst > 0.7 && !s.bird && a.st !== 'drink') {
      if (!a.water) a.water = this.findWater(a);
      if (a.water) { const d = Math.hypot(a.water[0] - a.x, a.water[1] - a.z); a.want = Math.atan2(a.water[0] - a.x, a.water[1] - a.z); a.spd = s.walk * 1.6; if (d < 1.2 || a.blocked > 0.5) { a.st = 'drink'; a.tm = 8; } return; }
      a.thirst = 0.5;   // vodu v okolí nenašel, napije se z rosy
    }
    if (a.st === 'drink') { a.spd = 0; a.look = 1; a.thirst = Math.max(0, a.thirst - g / 8); if (a.tm <= 0 || a.thirst < 0.05) { a.st = 'wander'; a.water = null; } return; }
    // pastva
    if (!s.bird && a.hunger > 0.35 && a.st !== 'graze' && ((s.food === 'trava' && this.onGrass(a)) || s.food === 'vse')) { a.st = 'graze'; a.tm = 6 + rnd() * 8; }
    if (a.st === 'graze') { a.spd = rnd() < 0.01 ? s.walk * 0.5 : 0; a.look = 1; a.hunger = Math.max(0, a.hunger - g / 30); if (a.tm <= 0 || a.hunger < 0.05) { a.st = 'wander'; a.tm = 0; } return; }
    // potulka: stádo drží pohromadě kolem vůdce
    a.look = 0;
    if (s.swim) return this.duckWander(a, dt);
    if (s.bird) return this.birdWander(a, dt);
    if (a.tm <= 0) {
      const mom = a.mom && a.age < 1 ? this.list.find((q) => q.id === a.mom && !q.dead) : null;
      const lead = mom || this.list.find((q) => q.herd === a.herd && !q.dead);
      let cx = a.x, cz = a.z;
      if (lead && lead !== a) { cx = lead.x; cz = lead.z; }
      const r = lead === a ? 14 : mom ? 1.5 : 4;
      a.tx = cx + (rnd() - 0.5) * r * 2; a.tz = cz + (rnd() - 0.5) * r * 2; a.tm = 4 + rnd() * 8;
      a.pause = rnd() < 0.35 ? 2 + rnd() * 3 : 0;
    }
    if (a.pause > 0) { a.pause -= dt; a.spd = 0; return; }
    const d = Math.hypot(a.tx - a.x, a.tz - a.z);
    a.want = Math.atan2(a.tx - a.x, a.tz - a.z); a.spd = d > 0.6 ? s.walk * (d > 8 ? 1.8 : 1) : 0;
  }
  findWater(a) {
    if (!this.hasWater) return null;
    for (let r = 8; r <= 64; r *= 2) for (let i = 0; i < 12; i++) {
      const an = (i / 12) * Math.PI * 2, x = a.x + Math.sin(an) * r, z = a.z + Math.cos(an) * r;
      if (heightAt(this.wm.type, this.wm.seed, x, z) < this.lvl(x, z) - 0.05) {
        // břeh: postupovat k vodě, dokud je souš
        for (let t = 0; t <= 1; t += 0.05) { const bx = a.x + (x - a.x) * t, bz = a.z + (z - a.z) * t; if (heightAt(this.wm.type, this.wm.seed, bx, bz) < this.lvl(bx, bz) + 0.1) return [bx, bz]; }
      }
    }
    return null;
  }
  // ptáci: hejno krouží kolem středu, občas přistane a zobe, na noc sedne
  birdWander(a, dt) {
    const F = this.flock || (this.flock = { x: a.x, z: a.z, h: 14, t: 0, land: 0 });
    if (a === this.birdLead) {
      F.t += dt; F.x += Math.cos(F.t * 0.12) * 4 * dt; F.z += Math.sin(F.t * 0.12) * 4 * dt;
      F.land -= dt; if (F.land <= -25) F.land = 12 + rnd() * 10;   // střídání: 25 s let, pak 12–22 s na zemi
    }
    if (F.land > 0) { if (a.air) this.land(a, F); else { a.st = 'peck'; a.look = rnd() < 0.5 ? 1 : 0; a.spd = rnd() < 0.02 ? 0.6 : 0; if (rnd() < 0.01) a.want = rnd() * 7; } return; }
    if (!a.air) { a.air = 1; a.vy = 3.5; sfx('chrlic.wing', { x: a.x, y: a.y, z: a.z }, { vol: 0.25, rate: 1.7 }); }
    a.st = 'fly';
    const gy = this.groundAt(a.x, a.z, a.y - 6) ?? a.gy;
    const cx = F.x + Math.sin(a.id * 1.7 + this.t * 0.3) * 6, cz = F.z + Math.cos(a.id * 2.3 + this.t * 0.3) * 6;
    a.want = Math.atan2(cx - a.x, cz - a.z); a.spd = 8 + Math.sin(a.id) * 1.5;
    a.ty = Math.max(gy + 8, (this.groundAt(F.x, F.z) ?? gy) + F.h + Math.sin(a.id + this.t) * 2);
  }
  // kachny: plavou po hladině, zobou pod vodou (hlava dolů), na souši se vrací k vodě, po útěku doletí zpět na vodu
  duckWander(a, dt) {
    const wet = this.onWater(a.x, a.z);
    if (wet) { a.hx = a.x; a.hz = a.z; }
    if (a.air) {
      a.flyT = (a.flyT || 0) + dt;
      if (wet && a.flyT > 2.5) { a.ty = this.lvl(a.x, a.z) - 0.03; a.spd = 3; if (a.y - a.ty < 0.25) { a.air = 0; a.st = 'swim'; a.flyT = 0; } return; }
      a.st = 'fly'; a.ty = Math.max(this.lvl(a.x, a.z), a.gy) + 3.5; a.spd = 9;
      if (a.hx != null) a.want = Math.atan2(a.hx - a.x, a.hz - a.z); return;
    }
    if (!wet && a.hx != null) { a.st = 'wander'; a.want = Math.atan2(a.hx - a.x, a.hz - a.z); a.spd = a.s.walk; return; }
    if (a.tm <= 0) {
      const lead = this.list.find((q) => q.herd === a.herd && !q.dead);
      for (let i = 0; i < 6; i++) { const r = lead === a ? 6 : 2, x = (lead || a).x + (rnd() - 0.5) * r * 2, z = (lead || a).z + (rnd() - 0.5) * r * 2; if (this.onWater(x, z)) { a.tx = x; a.tz = z; break; } }
      a.tm = 3 + rnd() * 6; a.dab = rnd() < 0.4 ? 2 + rnd() * 2 : 0;
    }
    a.st = 'swim';
    if (a.dab > 0) { a.dab -= dt; a.look = 1; a.spd = 0; a.hunger = Math.max(0, a.hunger - dt / 20); return; }
    a.look = 0; const d = Math.hypot(a.tx - a.x, a.tz - a.z);
    a.want = Math.atan2(a.tx - a.x, a.tz - a.z); a.spd = d > 0.3 ? a.s.walk : 0;
  }
  land(a, F) {
    if (!a.s.bird) return;
    if (F) { a.want = Math.atan2(F.x - a.x, F.z - a.z); a.spd = 5; a.ty = (this.groundAt(a.x, a.z, a.y - 10) ?? a.gy); if (a.y - a.ty < 0.3) { a.air = 0; a.st = 'peck'; } }
    else { a.ty = this.surf(a, a.x, a.z, a.y - 10) ?? a.gy; a.spd = 0; if (a.y - a.ty < 0.3) a.air = 0; }
  }
  move(a, dt) {
    const s = a.s;
    if (a.dead) {   // odhozené tělo
      if (a.vx || a.vz || a.bvy) { a.x += a.vx * dt; a.z += a.vz * dt; a.y += a.bvy * dt; a.bvy -= 18 * dt; a.vx *= Math.exp(-2 * dt); a.vz *= Math.exp(-2 * dt); const gy = this.groundAt(a.x, a.z, a.y); if (gy != null && a.y <= gy) { a.y = gy; a.bvy = 0; if (Math.abs(a.vx) + Math.abs(a.vz) < 0.2) a.vx = a.vz = 0; } }
      else if (a.air || a.y > a.gy + 0.05) { a.y -= 6 * dt; const gy = this.groundAt(a.x, a.z, a.y); if (gy != null && a.y <= gy) { a.y = gy; a.gy = gy; a.air = 0; } }
      return;
    }
    if (a.flung > 0) { a.flung -= dt; a.x += a.vx * dt; a.z += a.vz * dt; a.y += a.bvy * dt; a.bvy -= 18 * dt; a.vx *= Math.exp(-1.5 * dt); a.vz *= Math.exp(-1.5 * dt); const gy = this.groundAt(a.x, a.z, a.y); if (gy != null && a.y <= gy) { a.y = gy; a.bvy = 0; a.vx *= 0.5; a.vz *= 0.5; } return; }
    // objížďka (0.10.0): po vyhnutí se překážce drží zvíře chvíli směr podél ní (algoritmus „brouk“) – bez toho
    // se u balvanů a skalisek točí na místě (cíl ho stáčí zpět do překážky)
    if (a.det > 0) { a.det -= dt; const da = ang(a.detYaw - a.yaw); a.yaw += Math.max(-6 * dt, Math.min(6 * dt, da)); }
    else if (a.want != null) { const da = ang(a.want - a.yaw), tr = (a.st === 'flee' || a.st === 'hunt' || a.st === 'charge' ? 5 : 2.2) * dt; a.yaw += Math.max(-tr, Math.min(tr, da)); }
    const target = (a.spd || 0) * (a.old ? 0.82 : 1) * (a.limp ? 0.55 : 1); a.v += (target - a.v) * Math.min(1, dt * (target > a.v ? 2.5 : 4));
    a.ph += dt * (a.v * (s.bird ? 1 : 3.2 / s.len) + (a.air ? 14 : 0));
    const sc = 0.5 + 0.5 * a.age;
    a.lie += ((a.st === 'sleep' ? 1 : 0) - a.lie) * Math.min(1, dt * 1.5);
    if (s.bird && a.air) {   // let
      a.x += Math.sin(a.yaw) * a.v * dt; a.z += Math.cos(a.yaw) * a.v * dt;
      const ty = a.ty != null ? a.ty : a.y; a.vy += ((ty - a.y) * 1.2 - a.vy) * Math.min(1, dt * 2); a.y += a.vy * dt;
      const gy = this.surf(a, a.x, a.z, a.y - 4); if (gy != null && a.y < gy + 0.05) { a.y = gy; if (a.st !== 'fly' && a.st !== 'flee') a.air = 0; } else if (gy != null) a.gy = gy;
      return;
    }
    if (a.v < 0.01) { a.blocked = 0; this.settle(a); return; }
    const reach = s.len * 0.5 * sc + 0.15, rise = (s.len < 0.5 ? 0.45 : a.sp === 'srnec' ? 1.1 : 0.9) * sc;
    const avoidWater = a.st !== 'drink' && !s.swim && a.shore == null;   // kdo je ve vodě, smí jí jít ven
    // hrubý detail (0.10.0): dál od hráče je načtená jen hrubá úroveň (buňky 0,32–1,28 m) a mírný svah v ní vypadá jako
    // schody vysoké 1–2 buňky. Schod, který leží na skutečném terénu (generátor) a ten stoupá mírně, není překážka –
    // jinak zvířata v dálce přešlapují u „schodů“ LOD. Balvan nebo koruna stromu nad terénem překážkou zůstává.
    const lv = this.lod.levelAt ? this.lod.levelAt(Math.floor(a.x / VS), Math.floor((a.y + 0.05) / VS), Math.floor(a.z / VS)) : 0;
    const cs = VS * (1 << Math.max(0, lv)), coarse = cs > 0.1, T = this.wm.type, SD = this.wm.seed;
    let h0 = null;
    const terr = (x, z, g, lim) => { if (!coarse) return false; if (h0 == null) h0 = heightAt(T, SD, a.x, a.z); const h = heightAt(T, SD, x, z); return Math.abs(g - h) < cs * 1.5 + 0.1 && h - h0 < lim; };
    const gnd = (x, z) => { const g = this.groundAt(x, z, a.y); return g != null || !coarse ? g : this.groundAt(x, z, a.y + cs * 2); };
    // volný směr: krok i sonda před čenichem bez zdi, srázu a (mimo útěk a pití) vody
    const free = (yaw) => {
      const nx = a.x + Math.sin(yaw) * a.v * dt, nz = a.z + Math.cos(yaw) * a.v * dt;
      if (s.swim && this.onWater(nx, nz)) return [nx, nz, this.lvl(nx, nz) - 0.03];
      // neplavec ve vodě: plave u hladiny (hlava nad vodou), ne po dně; z vody vyleze i na vyšší břeh
      if (a.shore != null) { const wl = this.lvl(nx, nz), gb = this.groundAt(nx, nz, wl); if (gb == null || gb < wl - s.h * 0.5) return [nx, nz, wl - s.h * 0.5]; if (gb - a.y > rise * 1.6 + 0.1) return null; return [nx, nz, gb]; }
      const fx = a.x + Math.sin(yaw) * reach, fz = a.z + Math.cos(yaw) * reach;
      const gy = gnd(nx, nz); if (gy == null || (gy - a.y > rise * 0.5 + 0.05 && !terr(nx, nz, gy, rise * 0.5 + 0.05))) return null;
      const gf = gnd(fx, fz); if (gf == null || a.y - gf > 3 || (gf - a.y > rise && !terr(fx, fz, gf, rise))) return null;
      if (avoidWater && this.wet(fx, gf, fz)) return null;
      return [nx, nz, gy];
    };
    let r = free(a.yaw);
    if (!r) {
      // strana objížďky se drží (jinak by zvíře střídalo strany); po 4 s marného obcházení zkusí druhou
      if (a.detSide == null || (a.blocked || 0) > 4) { a.detSide = a.detSide == null ? (a.id % 2 ? 1 : -1) : -a.detSide; a.blocked = 0; }
      for (const d of [0.6, 1.2, 1.9, 2.6, -0.6, -1.2]) { const y = a.yaw + d * a.detSide; r = free(y); if (r) { a.yaw = y; a.detYaw = y; a.det = a.st === 'hunt' || a.st === 'flee' ? 0.45 : 0.8; break; } }
    } else if (a.det <= 0 && a.detSide != null && (a.detT = (a.detT || 0) + dt) > 3) { a.detSide = null; a.detT = 0; }
    if (!r) { a.blocked = (a.blocked || 0) + dt; a.v *= 0.3; a.tm = Math.min(a.tm, 0.3); return; }
    a.blocked = 0; const [nx, nz, gy] = r; a.x = nx; a.z = nz;
    if (gy < a.y - 0.6) { a.vy -= 20 * dt; a.y = Math.max(gy, a.y + a.vy * dt); } else { a.y = gy; a.vy = 0; }
    a.gy = gy;
  }
  settle(a) { const gy = this.surf(a, a.x, a.z, a.y); if (gy != null && Math.abs(gy - a.y) > 0.01) a.y = gy < a.y ? Math.max(gy, a.y - 0.1) : gy; }
  // --- kreslení: klouby → matice instancí ---
  draw() {
    const night = this.wm.sky ? (this.wm.sky.t < 0.22 || this.wm.sky.t > 0.8) : false;
    const sun = Math.max(0.18, 1 - (this.wm.sky ? (THREE.MathUtils.clamp((Math.abs(this.wm.sky.t - 0.5) - 0.22) * 8, 0, 1)) : 0) * 0.8);
    void night;
    const cnt = {};
    for (const k in this.meshes) { cnt[k] = 0; this.meshes[k].material.color.setScalar(sun); }
    const cam = this.wm.camera.position;
    for (const a of this.list) {
      const m = this.meshes[a.sp], s = a.s, K = s.parts.length;
      if ((cnt[a.sp] + 1) * K > m.instanceMatrix.count) continue;
      if (Math.hypot(a.x - cam.x, a.z - cam.z) > 150) continue;
      const sc = 0.5 + 0.5 * a.age, ph = a.ph, gait = Math.min(1, a.v / Math.max(1, s.walk * 2)), lie = a.dead ? 1 : a.lie;
      const J = {};
      // klouby
      const sw = Math.sin(ph) * 0.55 * gait * (1 - lie), sw2 = Math.sin(ph + Math.PI) * 0.55 * gait * (1 - lie);
      let neck = a.look ? 1.25 : (a.st === 'howl' ? -0.9 : a.st === 'flee' || a.st === 'hunt' ? 0.25 : -0.15 + Math.sin(this.t * 0.7 + a.id) * 0.08);
      if (a.st === 'eat') neck = 1.1 + Math.sin(this.t * 6) * 0.15;
      if (a.sp === 'zajic' && a.st === 'flee') neck = 0.4;
      if (a.st === 'charge') neck = 0.45;
      if (s.swim && a.look && a.st === 'swim') neck = 1.5;
      J.neck = neck * (1 - lie * 0.6) + lie * 0.5;
      const fold = lie * 1.5;
      J.fl = sw - fold; J.fr = sw2 - fold; J.bl = sw2 + fold; J.br = sw + fold;
      if (a.limp && !a.dead) J.fr = -0.35;                                  // kulhá: pravou přední nohu drží nahoře
      if (a.sp === 'zajic') { const hop = gait > 0.05 ? Math.sin(ph * 0.5) : 0; J.bl = J.br = hop * 0.8 + fold; J.fl = J.fr = -hop * 0.6 - fold; }
      J.tail = a.sp === 'vlk' || a.sp === 'liska' ? (a.st === 'hunt' ? -0.1 : 0.35 + Math.sin(this.t * 2 + a.id) * 0.1) : Math.sin(this.t * 3 + a.id) * 0.1;
      let flap = 0; if (s.bird) { flap = a.air ? (a.vy > 0.5 || a.st === 'flee' ? Math.sin(this.t * 22 + a.id) * 0.9 : Math.sin(this.t * 9 + a.id) * 0.35) : 1.35; }
      J.wl = flap; J.wr = -flap;
      // tělo: poloha, natočení, poskoky, ležení
      let by = 0; if (a.sp === 'zajic' && gait > 0.05) by = Math.abs(Math.sin(ph * 0.5)) * 0.18 * gait;
      if (!s.bird || !a.air) by -= lie * (s.h * (a.dead ? 0.62 : 0.55));
      if (s.swim && !a.air && a.st === 'swim') by -= 0.07;
      if (a.st === 'charge') by += Math.abs(Math.sin(ph * 0.5)) * 0.05;
      const roll = a.dead ? 1.45 : 0, pitch = s.bird && a.air ? -a.vy * 0.06 : 0;
      _e.set(pitch, a.yaw, roll, 'YXZ'); _q.setFromEuler(_e);
      _w.compose(_p.set(a.x, a.y + by * sc, a.z), _q, _s.set(sc, sc, sc));
      const base = cnt[a.sp] * K, gray = a.old ? 0.38 : 0;
      for (let i = 0; i < K; i++) {
        const [jn, size0, off, col, male] = s.parts[i], jp = s.joints[jn], an = J[jn] || 0;
        const size = male && a.sex !== 'm' ? ZERO3 : size0;                 // paroží jen samci
        m.setColorAt(base + i, gray ? _c.setHex(col).lerp(GRAY, gray) : _c.setHex(col));
        _t.makeTranslation(jp[0], jp[1], jp[2]);
        if (jn === 'wl' || jn === 'wr') { if (s.bird && !a.air && !a.dead) _r.makeRotationY(jn === 'wl' ? -1.35 : 1.35).multiply(_sc.makeTranslation(jn === 'wl' ? -0.06 : 0.06, 0.01, 0)); else _r.makeRotationZ(an); } else if (jn === 'body') _r.identity(); else _r.makeRotationX(an);
        _o.makeTranslation(off[0], off[1], off[2]); _sc.makeScale(size[0], size[1], size[2]);
        _m.multiplyMatrices(_t, _r).multiply(_o).multiply(_sc);
        _m.premultiply(_w);
        m.setMatrixAt(base + i, _m);
      }
      cnt[a.sp]++;
    }
    for (const k in this.meshes) { const m = this.meshes[k]; m.count = cnt[k] * SP[k].parts.length; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
  stats() {
    const o = {}; for (const a of this.list) { const k = a.sp + ':' + a.st; o[k] = (o[k] || 0) + 1; } return o;
  }
  dispose() { for (const k in this.meshes) { const m = this.meshes[k]; this.wm.scene.remove(m); m.material.dispose(); } }
}
