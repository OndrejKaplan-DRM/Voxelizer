// Nálože TNT: soudek/bedna se zápalnou šňůrou, odpočet, výbuch (záblesk, ohnivá koule, hřib, prstenec prachu, tlaková vlna,
// úlomky, střepiny, saze), kráter jako tvarová operace generátoru (LodWorld.addOp) a účinek na hráče.
// Měřítka podle hmotnosti W (kg): k = W^(1/3); poloměr kráteru R ≈ 0,8·k m, ohnivá koule ~1,9·k m, výška hřibu ~12·k m.
import * as THREE from 'three';
import { SHARED } from '../render/voxmat.js';
import { sfx } from '../audio/audio.js';

const C = (r, g, b, a) => [r, g, b, a];
const FIRE0 = C(1.0, 0.82, 0.42, 1), FIRE1 = C(0.8, 0.22, 0.03, 0.0), SMK = C(0.32, 0.29, 0.27, 0.85), SMK1 = C(0.42, 0.40, 0.38, 0);
const DUST0 = C(0.55, 0.48, 0.38, 0.6), DUST1 = C(0.6, 0.56, 0.5, 0);

function chargeMesh(kg) {
  const g = new THREE.Group();
  const red = new THREE.MeshBasicMaterial({ color: 0xb3261e }), dark = new THREE.MeshBasicMaterial({ color: 0x5a1410 }), band = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
  const lab = new THREE.MeshBasicMaterial({ color: 0xe8d9a8 });
  if (kg <= 50) {          // soudek ~ 0,55 × 0,8 m
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.8, 18), red); b.position.y = 0.4; g.add(b);
    for (const y of [0.12, 0.68]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.05, 18), band); r.position.y = y; g.add(r); }
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.02, 18), dark); t.position.y = 0.81; g.add(t);
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 0.02), lab); l.position.set(0, 0.42, 0.27); g.add(l);
    g.userData.top = 0.82;
  } else {                 // bedny na paletě: 400 kg = 1 × 1 × 0,8 m, 3 200 kg = 2 × 2 × 1,6 m
    const s = kg <= 400 ? 1 : 2;
    const pal = new THREE.Mesh(new THREE.BoxGeometry(s * 1.1, 0.12, s * 1.1), new THREE.MeshBasicMaterial({ color: 0x8a6a3e })); pal.position.y = 0.06; g.add(pal);
    const n = kg <= 400 ? 1 : 2;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
      const q = s / n, b = new THREE.Mesh(new THREE.BoxGeometry(q * 0.96, q * 0.78, q * 0.96), (i + j + k) % 2 ? red : dark);
      b.position.set((i - (n - 1) / 2) * q, 0.12 + q * 0.4 + k * q * 0.8, (j - (n - 1) / 2) * q); g.add(b);
      const l = new THREE.Mesh(new THREE.BoxGeometry(q * 0.5, q * 0.2, 0.02), lab); l.position.set(b.position.x, b.position.y, b.position.z + q * 0.49); g.add(l);
    }
    g.userData.top = 0.12 + s * 0.8;
  }
  return g;
}

export class Blasts {
  constructor(wm) {
    this.wm = wm; this.charges = []; this.fx = []; this.flash = 0;
    const lm = new THREE.LineBasicMaterial({ color: 0x3a2a18 });
    this.fuseMat = lm;
  }
  // položit nálož na místo (metry, povrch pod ní)
  place(x, y, z, kg, fuse, yaw = 0) {
    const m = chargeMesh(kg); m.position.set(x, y, z); m.rotation.y = yaw; this.wm.scene.add(m);
    // šňůra: z vršku po zemi 1,6 m do strany, s lehkým prohnutím
    const pts = [], top = m.userData.top, dir = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
    for (let i = 0; i <= 24; i++) {
      const t = i / 24, p = new THREE.Vector3(x, y, z);
      if (t < 0.25) p.y += top * (1 - t / 0.25) + 0.02; else p.y += 0.02 + Math.sin(t * 9) * 0.01;
      p.addScaledVector(dir, 0.1 + t * 1.6); p.x += Math.sin(t * 7) * 0.08 * t; pts.push(p);
    }
    const g = new THREE.BufferGeometry().setFromPoints(pts); const line = new THREE.Line(g, this.fuseMat); this.wm.scene.add(line);
    const c = { x, y, z, kg, fuse, t: 0, mesh: m, line, pts, beep: 0, hiss: 0 };
    this.charges.push(c);
    sfx('bomb.place', { x, y, z }, { vol: 0.8 });
    return c;
  }
  update(dt) {
    const P = this.wm.parts, S = this.wm.smoke;
    for (let i = this.charges.length - 1; i >= 0; i--) {
      const c = this.charges[i]; c.t += dt;
      const k = Math.min(1, c.t / c.fuse), n = c.pts.length - 1;
      // hořící bod se blíží k náloži (od konce šňůry)
      const f = (1 - k) * n, a = c.pts[Math.floor(f)], b = c.pts[Math.min(n, Math.floor(f) + 1)], sp = a.clone().lerp(b, f - Math.floor(f));
      c.line.geometry.setDrawRange(0, Math.max(2, Math.ceil(f) + 1));
      for (let j = 0; j < 3; j++) P.spawn(sp.x, sp.y + 0.02, sp.z, (Math.random() - 0.5) * 1.6, Math.random() * 2.2, (Math.random() - 0.5) * 1.6, 1, 0.75 + Math.random() * 0.25, 0.3, 0.25 + Math.random() * 0.3, 0.012, 0.6);
      if (Math.random() < dt * 8) S.smoke.spawn(sp.x, sp.y + 0.05, sp.z, 0, 0.3, 0, 0.04, 0.12, 1.6, C(0.75, 0.74, 0.72, 0.35), C(0.8, 0.8, 0.8, 0), 0.5, 0.3);
      c.hiss -= dt; if (c.hiss <= 0) { c.hiss = 0.45; sfx('amb.hiss', sp, { vol: 0.35, rate: 1.4 }); }
      const left = c.fuse - c.t;
      if (left < 3.05) { c.beep -= dt; if (c.beep <= 0) { c.beep = left < 1 ? 0.25 : 0.5; sfx('beep', c, { vol: 0.5 }); } }
      if (c.t >= c.fuse) { this.charges.splice(i, 1); this.detonate(c); }
    }
    for (let i = this.fx.length - 1; i >= 0; i--) { const e = this.fx[i]; e.t += dt; if (e.update(dt) === false) this.fx.splice(i, 1); }
    // záblesk osvětlí terén
    this.flash = Math.max(0, this.flash - dt * 2.2);
    SHARED.flashI.value = this.flash * this.flash;
  }
  detonate(c) {
    const wm = this.wm, { x, y, z, kg } = c, k = Math.cbrt(kg);
    wm.scene.remove(c.mesh); wm.scene.remove(c.line); c.line.geometry.dispose();
    c.mesh.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    const R = 0.8 * k, Rf = 1.9 * k, Hmax = 12 * k;
    // kráter (generátor) + okamžitý přepočet upravených chunků u hráče
    wm.addCrater(x, y, z, R);
    if (wm.animals) wm.animals.blast(x, y, z, R, kg);
    // záblesk
    this.flash = Math.min(1.6, 0.8 + k * 0.06);
    SHARED.flashP.value.set(x, y + Rf * 0.5, z); SHARED.flashR.value = Rf * 6;
    const P = wm.parts, S = wm.smoke, rnd = Math.random;
    // ohnivá koule
    const nf = Math.round(40 + k * 8);
    for (let i = 0; i < nf; i++) {
      const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, q = Math.sqrt(1 - u * u), sp = Rf * (2.5 + rnd() * 2.5);
      S.fire.spawn(x, y + 0.5, z, Math.cos(a) * q * sp, Math.abs(u) * sp * 0.8 + 2, Math.sin(a) * q * sp, Rf * (0.25 + rnd() * 0.2), Rf * 0.25, 0.9 + rnd() * 1.1, FIRE0, FIRE1, 4.5, 6);
    }
    // hřib: čepice (prstenec, který se valí) a sloupec
    const t0 = performance.now(), tau = 2 + 0.4 * k;
    const capH = (t) => Hmax * (1 - Math.exp(-t / tau));
    const capR = (t) => Rf * (0.5 + 0.9 * (1 - Math.exp(-t / (tau * 1.3))));
    const nc = Math.round(60 + k * 6), life = 25 + k * 3;
    for (let i = 0; i < nc; i++) {
      const j = S.smoke.spawn(x, y, z, 0, 0, 0, Rf * (0.35 + rnd() * 0.25), Rf * 0.03, life * (0.7 + rnd() * 0.5), C(0.45, 0.33, 0.25, 0.9), SMK1, 0, 0, (L, i2, dt, t) => {
        const T = L.T[i2], th = L.u[i2 * 4], ph = (L.u[i2 * 4 + 1] += dt * (1.3 / (1 + T * 0.15))), rr = L.u[i2 * 4 + 2];
        const R0 = capR(T), rt = Rf * 0.45 * rr * (0.6 + Math.min(1, T / tau) * 0.6), H = capH(T) + y;
        const drift = T * 0.6;   // vítr
        L.P[i2 * 3] = x + Math.cos(th) * (R0 + Math.cos(ph) * rt) + drift; L.P[i2 * 3 + 1] = H + Math.sin(ph) * rt; L.P[i2 * 3 + 2] = z + Math.sin(th) * (R0 + Math.cos(ph) * rt);
        // první chvíle žhne zevnitř
        if (T < 1.2) { L.c0[i2 * 4] = 0.95; L.c0[i2 * 4 + 1] = 0.55; L.c0[i2 * 4 + 2] = 0.2; } else { L.c0[i2 * 4] = 0.36; L.c0[i2 * 4 + 1] = 0.32; L.c0[i2 * 4 + 2] = 0.29; }
      });
      if (j >= 0) { S.smoke.u[j * 4] = rnd() * Math.PI * 2; S.smoke.u[j * 4 + 1] = rnd() * Math.PI * 2; S.smoke.u[j * 4 + 2] = 0.4 + rnd() * 0.6; }
    }
    // sloupec: obláčky drží svou poměrnou výšku f mezi zemí a čepicí, čepice je táhne nahoru
    let stemT = 0;
    const tB = { t: 0 };
    this.fx.push({ t: 0, update: (dt) => { tB.t += dt; return tB.t < life; } });
    const stemCb = (L, i2, dt) => {
      const f = L.u[i2 * 4], a = L.u[i2 * 4 + 1], r = L.u[i2 * 4 + 2] * Rf * (0.22 + 0.25 * f * f);
      L.P[i2 * 3] = x + Math.cos(a) * r + tB.t * 0.6 * f; L.P[i2 * 3 + 1] = y + f * capH(tB.t) * 0.92; L.P[i2 * 3 + 2] = z + Math.sin(a) * r;
    };
    this.fx.push({ t: 0, update: (dt) => {
      stemT += dt; if (stemT > tau * 2.5) return false;
      for (let i = 0; i < 1 + k * 0.25; i++) {
        const j = S.smoke.spawn(x, y, z, 0, 0, 0, Rf * (0.14 + rnd() * 0.1), Rf * 0.015, life * (0.4 + rnd() * 0.3), C(0.42, 0.37, 0.33, 0.55), C(0.5, 0.48, 0.46, 0), 0, 0, stemCb);
        if (j >= 0) { S.smoke.u[j * 4] = Math.pow(rnd(), 0.8); S.smoke.u[j * 4 + 1] = rnd() * Math.PI * 2; S.smoke.u[j * 4 + 2] = rnd(); }
      }
      return true;
    } });
    // prstenec prachu po zemi (base surge)
    const nd = Math.round(40 + k * 6);
    for (let i = 0; i < nd; i++) {
      const a = (i / nd) * Math.PI * 2 + rnd() * 0.2, sp = 8 * k * (0.7 + rnd() * 0.6);
      S.smoke.spawn(x, y + 0.4, z, Math.cos(a) * sp, 0.6 + rnd(), Math.sin(a) * sp, Rf * 0.22, Rf * 0.12, 7 + rnd() * 8, DUST0, DUST1, 0.9, 0.05);
    }
    // úlomky (barevné kostky z materiálu kráteru) a střepiny
    const cols = wm.craterColors(x, y, z, R);
    const nb = Math.round(120 + k * 40);
    for (let i = 0; i < nb; i++) {
      const hx = cols[i % cols.length], a = rnd() * Math.PI * 2, u = 0.3 + rnd() * 0.7, sp = (6 + rnd() * 14) * Math.sqrt(k), q = Math.sqrt(1 - u * u);
      P.spawn(x + (rnd() - 0.5) * R, y + 0.2, z + (rnd() - 0.5) * R, Math.cos(a) * q * sp, u * sp * 1.3, Math.sin(a) * q * sp, ((hx >> 16) & 255) / 255, ((hx >> 8) & 255) / 255, (hx & 255) / 255, 2.5 + rnd() * 3, 0.03 + rnd() * 0.12 * Math.sqrt(k), 1);
    }
    for (let i = 0; i < 80 + k * 10; i++) { const a = rnd() * Math.PI * 2, u = rnd() * 0.6, sp = 40 + rnd() * 50, q = Math.sqrt(1 - u * u); P.spawn(x, y + 0.5, z, Math.cos(a) * q * sp, u * sp, Math.sin(a) * q * sp, 1, 0.8, 0.4, 0.15 + rnd() * 0.3, 0.02, 0.1); }
    // saze padající z mraku
    let sootT = 0;
    this.fx.push({ t: 0, update: (dt) => {
      sootT += dt; if (sootT < 4) return true; if (sootT > 20 + k) return false;
      for (let i = 0; i < 3; i++) { const a = rnd() * Math.PI * 2, r = rnd() * Rf * 1.5; P.spawn(x + Math.cos(a) * r + sootT * 0.6, y + capH(sootT) * (0.4 + rnd() * 0.5), z + Math.sin(a) * r, (rnd() - 0.5) * 0.5, -0.4, (rnd() - 0.5) * 0.5, 0.08, 0.075, 0.07, 9, 0.02 + rnd() * 0.03, 0.02); }
      return true;
    } });
    // tlaková vlna: rozpínající se slupka + prstenec u země
    const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
    shell.position.set(x, y, z); wm.scene.add(shell);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 64), new THREE.MeshBasicMaterial({ color: 0xfff0d0, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(x, y + 0.1, z); wm.scene.add(ring);
    let rad = 0; const maxR = 40 * k;
    this.fx.push({ t: 0, update: (dt) => {
      rad += dt * (343 + 1500 * Math.exp(-rad / (3 * k)));
      shell.scale.setScalar(rad); ring.scale.setScalar(rad);
      const f = 1 - rad / maxR; shell.material.opacity = 0.22 * f * f; ring.material.opacity = 0.5 * f;
      if (rad > maxR) { for (const m of [shell, ring]) { wm.scene.remove(m); m.geometry.dispose(); m.material.dispose(); } return false; }
      return true;
    } });
    // hráč: odhození a otřes podle škálované vzdálenosti Z = d / k
    const pl = wm.player, dp = pl.p.clone().add(new THREE.Vector3(0, 0.9, 0)).sub(new THREE.Vector3(x, y, z)), d = dp.length(), Z = d / k;
    if (Z < 12) { const imp = Math.min(45, 160 / (Z * Z + 2)); dp.normalize(); pl.v.addScaledVector(dp, imp); pl.v.y += imp * 0.35; }
    wm.shake = Math.max(wm.shake, Math.min(2.5, 6 / (1 + Z * 0.6)));
    if (Z < 1.6) wm.app.toast('Byl jsi příliš blízko. Kdyby tu byla smrt, byl bys mrtvý.');
    // zvuk se zpožděním podle vzdálenosti (343 m/s)
    const del = d / 343, big = kg >= 400;
    sfx(d > 60 * k ? 'explo.far' : big ? 'explo.mega' : 'explo.near', { x, y, z }, { vol: 1, delay: del, rate: big ? 0.75 : 1 });
    if (big) sfx('explo.near', { x, y, z }, { vol: 0.9, delay: del + 0.05, rate: 0.6 });
    sfx('explo.debris', { x, y, z }, { vol: 0.8, delay: del + 0.4 });
    if (d < 40 * k) sfx('glass.tinkle', null, { vol: 0.4, delay: del + 0.3 });
    void t0;
  }
  dispose() { for (const c of this.charges) { this.wm.scene.remove(c.mesh); this.wm.scene.remove(c.line); } this.charges = []; }
}
