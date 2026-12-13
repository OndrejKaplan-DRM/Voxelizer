// Zvířata Světa: srnec (stádo), vlk (smečka, lovec), zajíc (samotář, kličkuje) a havran (hejno, létá).
// Každé má biorytmus: hlad, žízeň, únava (spánek podle denní doby), strach, výdrž při běhu, věk (mláďata dorůstají).
// Interakce: útěk před hráčem (při krčení se dá připlížit blíž), vlci loví srnce a zajíce, mršina, výbuch zabíjí a plaší,
// hráč může zvíře udeřit (levé tlačítko na zvíře). Vzhled z kvádrů jako ostatní svět; jeden instancovaný mesh na druh
// (4 volání kreslení), klouby se počítají na CPU (desítky zvířat × ~10 dílů).
import * as THREE from 'three';
import { solidAt } from './physics.js';
import { heightAt, WORLDS } from '../world/gen.js';
import { pal, B } from '../core/palette.js';
import { VS, M_WATER } from '../core/const.js';
import { sfx } from '../audio/audio.js';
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
      ['fl', [0.065, 0.58, 0.065], [0, -0.29, 0], 0x6e4526], ['fr', [0.065, 0.58, 0.065], [0, -0.29, 0], 0x6e4526],
      ['bl', [0.075, 0.6, 0.075], [0, -0.3, 0], 0x6e4526], ['br', [0.075, 0.6, 0.075], [0, -0.3, 0], 0x6e4526],
      ['tail', [0.09, 0.1, 0.04], [0, -0.03, 0], 0xe8e0d0],
    ],
  },
  vlk: {
    name: 'Vlk', n: 3, herd: 3, len: 1.1, h: 0.7, walk: 1.6, run: 11.5, stam: 30, fear: 9, young: 0.6, food: 'maso', life: 'noc',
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
};
export const SPECIES = SP;

const _m = new THREE.Matrix4(), _w = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _t = new THREE.Matrix4(), _r = new THREE.Matrix4(), _o = new THREE.Matrix4(), _sc = new THREE.Matrix4();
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
      const s = SP[k], max = (s.n + 4) * s.parts.length;
      const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ vertexColors: true }), max);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false;
      const col = new THREE.Color(); for (let i = 0; i < max; i++) m.setColorAt(i, col.setHex(s.parts[i % s.parts.length][3]));
      wm.scene.add(m); this.meshes[k] = m;
    }
    this.spawnT = 0;
  }
  // --- populace kolem hráče ---
  count(k) { let n = 0; for (const a of this.list) if (a.sp === k && !a.dead) n++; return n; }
  spawnGroup(k, near) {
    const s = SP[k], p = this.wm.player.p;
    for (let tries = 0; tries < 12; tries++) {
      const a0 = rnd() * Math.PI * 2, r0 = (k === 'vlk' ? 55 : 28) + rnd() * 45;
      const cx = (near ? near.x : p.x) + Math.cos(a0) * r0, cz = (near ? near.z : p.z) + Math.sin(a0) * r0;
      const gy = this.groundAt(cx, cz); if (gy == null || gy < this.sea + 0.05) continue;
      const n = Math.min(s.herd, s.n - this.count(k)); if (n <= 0) return;
      const herd = this.nextId;
      for (let i = 0; i < n; i++) {
        const x = cx + (rnd() - 0.5) * 6, z = cz + (rnd() - 0.5) * 6, y = this.groundAt(x, z); if (y == null) continue;
        this.add(k, x, y, z, herd, rnd() < 0.2 ? 0.3 : 1);
      }
      return;
    }
  }
  add(k, x, y, z, herd, age = 1) {
    const a = { id: this.nextId++, sp: k, s: SP[k], x, y, z, yaw: rnd() * Math.PI * 2, v: 0, vy: 0, st: 'wander', tm: rnd() * 4, herd,
      hunger: 0.2 + rnd() * 0.4, thirst: rnd() * 0.4, tired: rnd() * 0.3, fear: 0, stam: SP[k].stam, age, hp: 2, ph: rnd() * 10, look: 0, lie: 0,
      tx: x, tz: z, threat: null, air: 0, vx: 0, vz: 0, bvy: 0, dead: false, deadT: 0, gy: y };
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
    const k = Math.cbrt(kg), body = { srnec: [0.45, 30], vlk: [0.4, 40], zajic: [0.06, 3.5], havran: [0.03, 0.5] }[a.sp];
    const h = humanEffect(d, kg, { CdA: body[0], m: body[1] }), dir = Math.atan2(a.x - x, a.z - z);
    const small = a.sp === 'zajic' || a.sp === 'havran' ? 1.6 : 1;
    if (!a.dead && (h.lung * small > 0.5 + Math.random() * 0.8 || d < blastInfo(kg).fireball.R)) { this.kill(a, dir, Math.min(50, h.v)); return; }
    if (h.v > 0.8) { a.vx = Math.sin(dir) * h.v; a.vz = Math.cos(dir) * h.v; a.bvy = h.v * 0.3; a.flung = 1.5; }
    if (!a.dead && d < 60 * k) { a.fear = 1; a.threat = { x, z, t: 25 + Math.random() * 15 }; a.tired = 0; if (a.s.bird) { a.air = 1; a.vy = 6; } }
  }
  kill(a, dir = 0, push = 0) {
    if (a.dead) return; a.dead = true; a.st = 'dead'; a.deadT = 0; a.v = 0; a.lie = 1;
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
    else { a.fear = 1; a.threat = { x: p.x, z: p.z, t: 15 }; if (a.sp === 'vlk') { a.st = 'wander'; } }
    this.wm.parts.burst(a.x, a.y + a.s.h * 0.6, a.z, 6, 0x8a1c14, 2, 0.5, 0.03);
  }
  // --- simulace ---
  update(dt) {
    this.t += dt;
    const wm = this.wm, pl = wm.player, sky = wm.sky, g = dt * (sky.speed || 1);   // biologické hodiny běží s časem dne
    const tday = sky.t, night = tday < 0.22 || tday > 0.8, dusk = (tday > 0.18 && tday < 0.3) || (tday > 0.72 && tday < 0.84), noon = tday > 0.38 && tday < 0.62;
    // populace
    this.spawnT -= dt;
    if (this.spawnT <= 0 && wm.spawned) {
      this.spawnT = 3;
      for (const k in SP) if (this.count(k) < SP[k].n) { this.spawnGroup(k); break; }
    }
    this.birdLead = this.list.find((q) => q.sp === 'havran' && !q.dead);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const a = this.list[i];
      const dp = Math.hypot(a.x - pl.p.x, a.z - pl.p.z);
      if (dp > 170 || (a.dead && a.deadT > 90)) { this.list.splice(i, 1); continue; }
      this.think(a, dt, g, { night, dusk, noon, pl, dp });
      this.move(a, dt);
    }
    this.draw();
    if (night && rnd() < dt * 0.02) { const w = this.list.find((q) => q.sp === 'vlk' && !q.dead && q.st === 'wander'); if (w) { w.st = 'howl'; w.tm = 3; sfx('amb.howl', { x: w.x, y: w.y, z: w.z }, { vol: 0.7 }); } }
  }
  think(a, dt, g, E) {
    const s = a.s, pl = E.pl;
    if (a.dead) { a.deadT += dt; a.v = 0; return; }
    // biorytmus
    a.hunger = Math.min(1, a.hunger + g / (s.food === 'maso' ? 600 : 300));
    a.thirst = this.hasWater ? Math.min(1, a.thirst + g / 420) : 0;
    const sleepTime = s.life === 'den' ? E.night : s.life === 'noc' ? E.noon : (E.noon || (E.night && !E.dusk));
    a.tired = Math.max(0, Math.min(1, a.tired + (a.st === 'sleep' ? -g / 200 : g / (sleepTime ? 120 : 900))));
    if (a.age < 1) a.age = Math.min(1, a.age + g / 2400);
    if (a.hunger >= 1) { a.starve = (a.starve || 0) + g; if (a.starve > 600) { this.kill(a); return; } } else a.starve = 0;
    a.tm -= dt;
    if (a.threat) { a.threat.t -= dt; if (a.threat.t <= 0) a.threat = null; }
    // ohrožení: hráč (krčení = poloviční dosah), vlci pro kořist, výbuch
    let tx = null, tz = null, td = 1e9;
    const sneak = pl.crouch ? 0.45 : pl.fly ? 0.8 : 1, sleepK = a.st === 'sleep' ? 0.4 : 1;
    if (a.sp !== 'vlk' && E.dp < s.fear * sneak * sleepK * (pl.vel && pl.vel > 4 ? 1.5 : 1)) { tx = pl.p.x; tz = pl.p.z; td = E.dp; }
    if (a.sp === 'vlk' && E.dp < 7 * sneak) { tx = pl.p.x; tz = pl.p.z; td = E.dp; }   // vlk je plachý, ale ne panicky
    if (s.food === 'trava') for (const w of this.list) if (w.sp === 'vlk' && !w.dead && (w.st === 'hunt' || w.st === 'eat')) { const d = Math.hypot(w.x - a.x, w.z - a.z); if (d < (w.st === 'hunt' ? 30 : 12) * sleepK && d < td) { tx = w.x; tz = w.z; td = d; } }
    if (a.threat && td > 1e8) { tx = a.threat.x; tz = a.threat.z; td = 0; }
    if (tx != null) {
      if (a.st !== 'flee') { a.st = 'flee'; a.tm = 4 + rnd() * 3; if (s.bird) { a.air = 1; a.vy = 4; sfx('chrlic.wing', { x: a.x, y: a.y, z: a.z }, { vol: 0.35, rate: 1.6 }); } }
      const away = Math.atan2(a.x - tx, a.z - tz);
      a.want = a.sp === 'zajic' ? away + Math.sin(this.t * 3 + a.id) * 0.9 : away;
      a.spd = s.run * (a.stam > 0 ? 1 : 0.55) * (0.7 + 0.3 * a.age); a.stam -= dt; a.fear = 1;
      return;
    }
    a.stam = Math.min(s.stam, a.stam + dt * (a.st === 'hunt' ? 0 : 0.35)); a.fear = Math.max(0, a.fear - dt * 0.2);
    if (a.st === 'flee') { a.st = 'wander'; a.tm = 0; }
    // spánek
    if (a.st === 'sleep') { a.spd = 0; if (!sleepTime && a.tired < 0.1) { a.st = 'wander'; a.tm = 0; } return; }
    if (sleepTime && a.tired > 0.6 && a.st !== 'hunt' && a.st !== 'eat') { a.st = 'sleep'; a.spd = 0; if (s.bird) this.land(a); return; }
    if (a.st === 'howl') { a.spd = 0; if (a.tm <= 0) a.st = 'wander'; return; }
    // vlk: lov a žraní
    if (a.sp === 'vlk') {
      if (a.st === 'eat') { a.spd = 0; a.hunger = Math.max(0, a.hunger - g / 25); const c = a.prey; if (!c || a.hunger < 0.05 || a.tm < -30) { a.st = 'wander'; a.prey = null; } else a.want = Math.atan2(c.x - a.x, c.z - a.z); return; }
      const carc = this.list.find((q) => q.dead && q.s.food === 'trava' && q.deadT < 80 && Math.hypot(q.x - a.x, q.z - a.z) < 30);
      if (a.hunger > 0.35 && carc) { const d = Math.hypot(carc.x - a.x, carc.z - a.z); a.want = Math.atan2(carc.x - a.x, carc.z - a.z); a.spd = d > 1.2 ? s.walk * 2.5 : 0; if (d <= 1.2) { a.st = 'eat'; a.prey = carc; a.tm = 20; } return; }
      if (a.hunger > 0.55 && (a.stam > 3 || (a.st === 'hunt' && a.stam > 0))) {
        let pr = a.st === 'hunt' && a.prey && !a.prey.dead ? a.prey : null;
        if (!pr) { let bd = 60; for (const q of this.list) if (!q.dead && (q.sp === 'srnec' || q.sp === 'zajic') && !q.air) { const d = Math.hypot(q.x - a.x, q.z - a.z); if (d < bd) { bd = d; pr = q; } } }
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
    if (s.food === 'trava' && !s.bird && a.hunger > 0.35 && a.st !== 'graze' && this.onGrass(a)) { a.st = 'graze'; a.tm = 6 + rnd() * 8; }
    if (a.st === 'graze') { a.spd = rnd() < 0.01 ? s.walk * 0.5 : 0; a.look = 1; a.hunger = Math.max(0, a.hunger - g / 30); if (a.tm <= 0 || a.hunger < 0.05) { a.st = 'wander'; a.tm = 0; } return; }
    // potulka: stádo drží pohromadě kolem vůdce
    a.look = 0;
    if (s.bird) return this.birdWander(a, dt);
    if (a.tm <= 0) {
      const lead = this.list.find((q) => q.herd === a.herd && !q.dead);
      let cx = a.x, cz = a.z;
      if (lead && lead !== a) { cx = lead.x; cz = lead.z; }
      const r = lead === a ? 14 : 4;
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
      if (heightAt(this.wm.type, this.wm.seed, x, z) < this.sea - 0.05) {
        // břeh: postupovat k vodě, dokud je souš
        for (let t = 0; t <= 1; t += 0.05) { const bx = a.x + (x - a.x) * t, bz = a.z + (z - a.z) * t; if (heightAt(this.wm.type, this.wm.seed, bx, bz) < this.sea + 0.1) return [bx, bz]; }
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
  land(a, F) {
    if (!a.s.bird) return;
    if (F) { a.want = Math.atan2(F.x - a.x, F.z - a.z); a.spd = 5; a.ty = (this.groundAt(a.x, a.z, a.y - 10) ?? a.gy); if (a.y - a.ty < 0.3) { a.air = 0; a.st = 'peck'; } }
    else { a.ty = this.groundAt(a.x, a.z, a.y - 10) ?? a.gy; a.spd = 0; if (a.y - a.ty < 0.3) a.air = 0; }
  }
  move(a, dt) {
    const s = a.s;
    if (a.dead) {   // odhozené tělo
      if (a.vx || a.vz || a.bvy) { a.x += a.vx * dt; a.z += a.vz * dt; a.y += a.bvy * dt; a.bvy -= 18 * dt; a.vx *= Math.exp(-2 * dt); a.vz *= Math.exp(-2 * dt); const gy = this.groundAt(a.x, a.z, a.y); if (gy != null && a.y <= gy) { a.y = gy; a.bvy = 0; if (Math.abs(a.vx) + Math.abs(a.vz) < 0.2) a.vx = a.vz = 0; } }
      else if (a.air || a.y > a.gy + 0.05) { a.y -= 6 * dt; const gy = this.groundAt(a.x, a.z, a.y); if (gy != null && a.y <= gy) { a.y = gy; a.gy = gy; a.air = 0; } }
      return;
    }
    if (a.flung > 0) { a.flung -= dt; a.x += a.vx * dt; a.z += a.vz * dt; a.y += a.bvy * dt; a.bvy -= 18 * dt; a.vx *= Math.exp(-1.5 * dt); a.vz *= Math.exp(-1.5 * dt); const gy = this.groundAt(a.x, a.z, a.y); if (gy != null && a.y <= gy) { a.y = gy; a.bvy = 0; a.vx *= 0.5; a.vz *= 0.5; } return; }
    if (a.want != null) { const da = ang(a.want - a.yaw), tr = (a.st === 'flee' || a.st === 'hunt' ? 5 : 2.2) * dt; a.yaw += Math.max(-tr, Math.min(tr, da)); }
    const target = a.spd || 0; a.v += (target - a.v) * Math.min(1, dt * (target > a.v ? 2.5 : 4));
    a.ph += dt * (a.v * (s.bird ? 1 : 3.2 / s.len) + (a.air ? 14 : 0));
    const sc = 0.5 + 0.5 * a.age;
    a.lie += ((a.st === 'sleep' ? 1 : 0) - a.lie) * Math.min(1, dt * 1.5);
    if (s.bird && a.air) {   // let
      a.x += Math.sin(a.yaw) * a.v * dt; a.z += Math.cos(a.yaw) * a.v * dt;
      const ty = a.ty != null ? a.ty : a.y; a.vy += ((ty - a.y) * 1.2 - a.vy) * Math.min(1, dt * 2); a.y += a.vy * dt;
      const gy = this.groundAt(a.x, a.z, a.y - 4); if (gy != null && a.y < gy + 0.05) { a.y = gy; if (a.st !== 'fly' && a.st !== 'flee') a.air = 0; } else if (gy != null) a.gy = gy;
      return;
    }
    if (a.v < 0.01) { a.blocked = 0; this.settle(a); return; }
    const reach = s.len * 0.5 * sc + 0.15, rise = (a.sp === 'zajic' ? 0.45 : a.sp === 'srnec' ? 1.1 : 0.9) * sc;
    const avoidWater = a.st !== 'drink';
    // volný směr: krok i sonda před čenichem bez zdi, srázu a (mimo útěk a pití) vody
    const free = (yaw) => {
      const nx = a.x + Math.sin(yaw) * a.v * dt, nz = a.z + Math.cos(yaw) * a.v * dt;
      const fx = a.x + Math.sin(yaw) * reach, fz = a.z + Math.cos(yaw) * reach;
      const gy = this.groundAt(nx, nz, a.y); if (gy == null || gy - a.y > rise * 0.5 + 0.05) return null;
      const gf = this.groundAt(fx, fz, a.y); if (gf == null || gf - a.y > rise || a.y - gf > 3) return null;
      if (avoidWater && this.wet(fx, gf, fz)) return null;
      return [nx, nz, gy];
    };
    let r = free(a.yaw);
    if (!r) for (const d of [0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6, -2.6]) { const y = a.yaw + d * (a.id % 2 ? 1 : -1); r = free(y); if (r) { a.yaw = y; break; } }
    if (!r) { a.blocked = (a.blocked || 0) + dt; a.v *= 0.3; a.tm = Math.min(a.tm, 0.3); return; }
    a.blocked = 0; const [nx, nz, gy] = r; a.x = nx; a.z = nz;
    if (gy < a.y - 0.6) { a.vy -= 20 * dt; a.y = Math.max(gy, a.y + a.vy * dt); } else { a.y = gy; a.vy = 0; }
    a.gy = gy;
  }
  settle(a) { const gy = this.groundAt(a.x, a.z, a.y); if (gy != null && Math.abs(gy - a.y) > 0.01) a.y = gy < a.y ? Math.max(gy, a.y - 0.1) : gy; }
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
      J.neck = neck * (1 - lie * 0.6) + lie * 0.5;
      const fold = lie * 1.5;
      J.fl = sw - fold; J.fr = sw2 - fold; J.bl = sw2 + fold; J.br = sw + fold;
      if (a.sp === 'zajic') { const hop = gait > 0.05 ? Math.sin(ph * 0.5) : 0; J.bl = J.br = hop * 0.8 + fold; J.fl = J.fr = -hop * 0.6 - fold; }
      J.tail = a.sp === 'vlk' ? (a.st === 'hunt' ? -0.1 : 0.35 + Math.sin(this.t * 2 + a.id) * 0.1) : Math.sin(this.t * 3 + a.id) * 0.1;
      let flap = 0; if (s.bird) { flap = a.air ? (a.vy > 0.5 || a.st === 'flee' ? Math.sin(this.t * 22 + a.id) * 0.9 : Math.sin(this.t * 9 + a.id) * 0.35) : 1.35; }
      J.wl = flap; J.wr = -flap;
      // tělo: poloha, natočení, poskoky, ležení
      let by = 0; if (a.sp === 'zajic' && gait > 0.05) by = Math.abs(Math.sin(ph * 0.5)) * 0.18 * gait;
      if (!s.bird || !a.air) by -= lie * (s.h * (a.dead ? 0.62 : 0.55));
      const roll = a.dead ? 1.45 : 0, pitch = s.bird && a.air ? -a.vy * 0.06 : 0;
      _e.set(pitch, a.yaw, roll, 'YXZ'); _q.setFromEuler(_e);
      _w.compose(_p.set(a.x, a.y + by * sc, a.z), _q, _s.set(sc, sc, sc));
      const base = cnt[a.sp] * K;
      for (let i = 0; i < K; i++) {
        const [jn, size, off] = s.parts[i], jp = s.joints[jn], an = J[jn] || 0;
        _t.makeTranslation(jp[0], jp[1], jp[2]);
        if (jn === 'wl' || jn === 'wr') { if (s.bird && !a.air && !a.dead) _r.makeRotationY(jn === 'wl' ? -1.35 : 1.35).multiply(_sc.makeTranslation(jn === 'wl' ? -0.06 : 0.06, 0.01, 0)); else _r.makeRotationZ(an); } else if (jn === 'body') _r.identity(); else _r.makeRotationX(an);
        _o.makeTranslation(off[0], off[1], off[2]); _sc.makeScale(size[0], size[1], size[2]);
        _m.multiplyMatrices(_t, _r).multiply(_o).multiply(_sc);
        _m.premultiply(_w);
        m.setMatrixAt(base + i, _m);
      }
      cnt[a.sp]++;
    }
    for (const k in this.meshes) { const m = this.meshes[k]; m.count = cnt[k] * SP[k].parts.length; m.instanceMatrix.needsUpdate = true; }
  }
  stats() {
    const o = {}; for (const a of this.list) { const k = a.sp + ':' + a.st; o[k] = (o[k] || 0) + 1; } return o;
  }
  dispose() { for (const k in this.meshes) { const m = this.meshes[k]; this.wm.scene.remove(m); m.material.dispose(); } }
}
