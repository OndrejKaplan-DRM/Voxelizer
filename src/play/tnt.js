// Nálože TNT a průběh výbuchu ve Světě. Fyzika (přetlak, impuls, příchod čela, ohnivá koule, kráter, dosahy) je v src/fx/blast.js,
// tady je jen časová osa a napojení na svět:
//  t = 0      záblesk (osvětlení terénu + přesvícení obrazu podle vzdálenosti, výhledu a směru pohledu), ohnivá koule se rozepne
//             za ~0,01·W^(1/3) s, kráter (operace generátoru), výhoz a úlomky (balistika s odporem vzduchu)
//  t = ta(r)  čelo rázové vlny dorazí do vzdálenosti r: lom světla na slupce, zvířený prach a listí po zemi, otřes, zvuk, odhození
//             a zranění hráče i zvířat, řetězení náloží (Z < 0,6 → detonace; v ohnivé kouli → hoří; jinak odhozena, šňůra utržená)
//  t > tGlow  žhavé zplodiny zčernají sazemi, oblak se svine do prstence a stoupá (výška ~18·W^(1/3) m), vítr ho unáší,
//             u velkých náloží vtáhne prach do sloupce; malé ohně a doutnání v ohnivé kouli; saze padají po větru.
import * as THREE from 'three';
const _orange = new THREE.Color(1, 0.62, 0.3);
// zesílení výbuchů: náloži 50 / 400 / 3 200 kg se přiřadí účinek 10× větší hmoty TNT (fyzika v blast.js beze změny)
export const BOOST = 10;
import { SHARED } from '../render/voxmat.js';
import { sfx, tinnitus } from '../audio/audio.js';
import { blastInfo, overpressure, arrival, shockRadius, humanEffect, rng, rangeAt } from '../fx/blast.js';
import { WIND } from '../render/smoke.js';
import { solidAt } from './physics.js';

const C = (r, g, b, a) => [r, g, b, a];
const FIRE0 = C(1.0, 0.82, 0.42, 1), FIRE1 = C(0.8, 0.22, 0.03, 0.0), SMK = C(0.32, 0.29, 0.27, 0.85), SMK1 = C(0.42, 0.40, 0.38, 0);
const DUST0 = C(0.55, 0.48, 0.38, 0.6), DUST1 = C(0.6, 0.56, 0.5, 0);
import { B } from '../core/palette.js';
const B_LEAF = { a: B.listi, b: B.listi_p, c: B.listi_s, d: B.jehlici };

function chargeMesh(kg) {
  const g = new THREE.Group();
  const red = new THREE.MeshBasicMaterial({ color: 0xb3261e }), dark = new THREE.MeshBasicMaterial({ color: 0x5a1410 }), band = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
  const lab = new THREE.MeshBasicMaterial({ color: 0xe8d9a8 });
  if (kg === 'water') {     // vodní vak: modrý pytel ~1 m³ s náložkou uprostřed
    const blue = new THREE.MeshBasicMaterial({ color: 0x2a6fb0 }), lb = new THREE.MeshBasicMaterial({ color: 0x6fb2e8 });
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.62, 14, 10), blue); b.scale.y = 0.72; b.position.y = 0.45; g.add(b);
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.18, 10), lb); t.position.y = 0.93; g.add(t);
    g.userData.top = 1.0; return g;
  }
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
    this.wm = wm; this.charges = []; this.fx = []; this.events = []; this.flash = 0; this.white = 0; this.blind = 0; this.blindMax = 1;
    this.fuseMat = new THREE.LineBasicMaterial({ color: 0x3a2a18 });
  }
  // položit nálož na místo (metry, povrch pod ní)
  // remote = bez šňůry, čeká na rozbušku (Ohnivá linie): na vršku bliká červená dioda
  place(x, y, z, kg, fuse, yaw = 0, remote = false) {
    const m = chargeMesh(kg); m.position.set(x, y, z); m.rotation.y = yaw; this.wm.scene.add(m);
    const c = { x, y, z, kg, fuse, t: 0, mesh: m, line: null, pts: null, beep: 0, hiss: 0, st: 'fuse', yaw, v: null, remote };
    if (remote) {
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshBasicMaterial({ color: 0xff2010 }));
      led.position.y = m.userData.top + 0.06; m.add(led); c.led = led;
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.45, 4), new THREE.MeshBasicMaterial({ color: 0x222222 })); ant.position.set(0.12, m.userData.top + 0.22, 0); m.add(ant);
    } else this.layFuse(c);
    this.charges.push(c);
    sfx('bomb.place', { x, y, z }, { vol: 0.8 });
    return c;
  }
  // šňůra: z vršku po zemi 1,6 m do strany, s lehkým prohnutím
  layFuse(c) {
    if (c.line) { this.wm.scene.remove(c.line); c.line.geometry.dispose(); }
    const pts = [], top = c.mesh.userData.top, dir = new THREE.Vector3(Math.cos(c.yaw), 0, Math.sin(c.yaw));
    for (let i = 0; i <= 24; i++) {
      const t = i / 24, p = new THREE.Vector3(c.x, c.y, c.z);
      if (t < 0.25) p.y += top * (1 - t / 0.25) + 0.02; else p.y += 0.02 + Math.sin(t * 9) * 0.01;
      p.addScaledVector(dir, 0.1 + t * 1.6); p.x += Math.sin(t * 7) * 0.08 * t; pts.push(p);
    }
    c.pts = pts; c.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), this.fuseMat); this.wm.scene.add(c.line);
  }
  // rozbuška: všechny dálkové nálože v rychlém sledu (35 ms po sobě, jako elektronické zpožďovače); vrací počet
  fireRemote() {
    const L = this.charges.filter((c) => c.remote && c.st === 'fuse');
    L.forEach((c, i) => { c.st = 'queued'; c.t = 0; c.detAt = 0.12 + i * 0.035; if (c.led) c.led.visible = true; });
    if (L.length) sfx('bomb.detonator', null, { vol: 0.8 });
    return L.length;
  }
  // nevybuchlou nálož (utržená šňůra) jde znovu zapálit
  relight(x, y, z) {
    const c = this.charges.find((q) => q.st === 'dud' && !q.locked && Math.hypot(q.x - x, q.y - y, q.z - z) < 1.6 + Math.cbrt(q.kg) * 0.3);
    if (!c) return null;
    c.st = 'fuse'; c.t = 0; this.layFuse(c); sfx('bomb.place', c, { vol: 0.6 });
    return c;
  }
  ground(x, z, y) { return this.wm.animals ? this.wm.animals.groundAt(x, z, y) : null; }
  update(dt) {
    const wm = this.wm, P = wm.parts, S = wm.smoke;
    for (let i = this.charges.length - 1; i >= 0; i--) {
      const c = this.charges[i];
      if (c.st === 'fly') {      // odhozená nálož
        c.v.y -= 9.81 * dt; c.x += c.v.x * dt; c.y += c.v.y * dt; c.z += c.v.z * dt;
        c.mesh.position.set(c.x, c.y, c.z); c.mesh.rotation.x += c.spin * dt; c.mesh.rotation.z += c.spin * 0.7 * dt;
        const g = this.ground(c.x, c.z, c.y);
        if (g != null && c.y <= g) { c.y = g; c.mesh.position.y = g; c.mesh.rotation.x = Math.round(c.mesh.rotation.x / (Math.PI / 2)) * Math.PI / 2; c.mesh.rotation.z = 0; c.st = c.next || 'dud'; sfx('barrel.hit', c, { vol: 0.6 }); if (c.st === 'fuse') this.layFuse(c); }
        continue;
      }
      if (c.st === 'dud') continue;
      if (c.remote && c.st === 'fuse') { c.t += dt; if (c.led) c.led.visible = (c.t % 1) < 0.15; continue; }      // čeká na rozbušku
      if (c.st === 'queued') { c.t += dt; if (c.t >= c.detAt) { this.charges.splice(i, 1); if (c.kg === 'water' && this.onWater) this.onWater(c); else this.detonate(c); } continue; }
      if (c.st === 'burn') {     // TNT v ohni hoří (deflagrace); větší množství může přejít v detonaci
        c.t += dt;
        if (rnd() < dt * 30) S.fire.spawn(c.x + (rnd() - 0.5) * 0.4, c.y + 0.3, c.z + (rnd() - 0.5) * 0.4, 0, 1.5 + rnd(), 0, 0.25, 0.3, 0.7, FIRE0, FIRE1, 1, 1);
        if (rnd() < dt * 12) S.smoke.spawn(c.x, c.y + 0.6, c.z, 0, 1.2, 0, 0.3, 0.5, 6, C(0.07, 0.06, 0.05, 0.8), C(0.3, 0.29, 0.28, 0), 0.4, 0.6);
        if (c.t >= c.burnT) { this.charges.splice(i, 1); if (c.ddt) this.detonate(c); else { c.burnt = true; wm.scene.remove(c.mesh); if (c.line) wm.scene.remove(c.line); } }
        continue;
      }
      c.t += dt;
      const k = Math.min(1, c.t / c.fuse), n = c.pts.length - 1;
      const f = (1 - k) * n, a = c.pts[Math.floor(f)], b = c.pts[Math.min(n, Math.floor(f) + 1)], sp = a.clone().lerp(b, f - Math.floor(f));
      c.line.geometry.setDrawRange(0, Math.max(2, Math.ceil(f) + 1));
      for (let j = 0; j < 3; j++) P.spawn(sp.x, sp.y + 0.02, sp.z, (rnd() - 0.5) * 1.6, rnd() * 2.2, (rnd() - 0.5) * 1.6, 1, 0.75 + rnd() * 0.25, 0.3, 0.25 + rnd() * 0.3, 0.012, 0.6);
      if (rnd() < dt * 8) S.smoke.spawn(sp.x, sp.y + 0.05, sp.z, 0, 0.3, 0, 0.04, 0.12, 1.6, C(0.75, 0.74, 0.72, 0.35), C(0.8, 0.8, 0.8, 0), 0.5, 0.3);
      c.hiss -= dt; if (c.hiss <= 0) { c.hiss = 0.45; sfx('amb.hiss', sp, { vol: 0.35, rate: 1.4 }); }
      const left = c.fuse - c.t;
      if (left < 3.05) { c.beep -= dt; if (c.beep <= 0) { c.beep = left < 1 ? 0.25 : 0.5; sfx('beep', c, { vol: 0.5 }); } }
      if (c.t >= c.fuse) { this.charges.splice(i, 1); this.detonate(c); }
    }
    for (let i = this.fx.length - 1; i >= 0; i--) { const e = this.fx[i]; e.t += dt; if (e.update(dt) === false) this.fx.splice(i, 1); }
    // záblesk, přesvícení a rázová vlna (nejsilnější probíhající výbuch)
    let light = 0, white = 0, shock = null;
    const cam = wm.camera.position, look = new THREE.Vector3(); wm.camera.getWorldDirection(look);
    for (let i = this.events.length - 1; i >= 0; i--) {
      const e = this.events[i]; e.t += dt;
      const g = e.t < e.I.fireball.tGlow ? Math.pow(1 - e.t / e.I.fireball.tGlow, 1.5) : 0;
      if (g > 0) {
        light = Math.max(light, g * 3);
        const to = new THREE.Vector3(e.x, e.y + e.I.fireball.R * 0.5, e.z).sub(cam), d = to.length(); to.divideScalar(d);
        if (e.vis == null || e.t - (e.visT || 0) > 0.1) { e.visT = e.t; e.vis = this.fireVis(cam, e, d); }
        const view = 0.35 + 0.65 * Math.max(0, look.dot(to));
        white = Math.max(white, g * e.vis * view * Math.min(1, Math.pow(e.I.fireball.R * 9 / d, 2)));
      }
      const Rs = shockRadius(e.t, e.W), Ps = overpressure(Rs / e.I.k);
      if (Ps > 0.4 && (!shock || Ps > shock.P)) shock = { c: e.c, r: Rs, w: 0.35 + Rs * 0.03, a: Math.min(1, Math.log10(Ps / 0.4) / 2.5), P: Ps };
      if (Ps > 3) this.skirt(e, Rs, Ps, dt);
      for (let j = e.due.length - 1; j >= 0; j--) if (e.t >= e.due[j][0]) { const f = e.due[j][1]; e.due.splice(j, 1); f(); }
      if (e.t > 120) this.events.splice(i, 1);
    }
    this.flash = Math.max(light, this.flash - dt * 3);
    SHARED.flashI.value = this.flash;
    if (wm.hunt) white *= 0.4;   // Hon: bomby padají často a z taktické kamery – záblesk ano, oslepení ne (pod mezí 0,75)
    // oslnění: silný záblesk (white > 0,75) oslepí na 0,4–1,2 s – bílá, pak přechod do ruda (přesvícená sítnice),
    // potom dosvit do oranžova, pod ním už je vidět ohnivá koule
    if (white > 0.75) { const h = 0.4 + 0.8 * (white - 0.75) / 0.25; if (h > this.blind) { this.blind = h; this.blindMax = h; } }
    const wc = wm.post.whiteCol || (wm.post.whiteCol = new THREE.Color(1, 0.97, 0.9));
    if (this.blind > 0) {
      this.blind -= dt; const p = 1 - Math.max(0, this.blind) / this.blindMax, q = Math.min(1, Math.max(0, (p - 0.35) / 0.55));
      wc.setRGB(1, 0.97 - 0.72 * q, 0.9 - 0.82 * q); this.white = 1 - 0.35 * q;
    } else {
      this.white = Math.max(white, this.white - dt * 0.9);
      wc.lerp(_orange, Math.min(1, dt * 3));
    }
    wm.post.white = this.white;
    wm.post.shock = shock;
  }
  // je z oka vidět na ohnivou kouli? (paprsek po 0,5 m nejjemnější načtenou úrovní)
  lineOfSight(o, dir, maxD) {
    const L = this.wm.lod;
    for (let t = 0.6; t < Math.min(maxD, 400); t += 0.5 + t * 0.01) if (solidAt(L, o.x + dir.x * t, o.y + dir.y * t, o.z + dir.z * t)) return false;
    return true;
  }
  // kolik ohnivé koule je z oka vidět: 5 paprsků (střed, vršek, boky, spodek) k jejímu povrchu; i zakrytá koule
  // rozsvítí oblohu a okolí, takže spodní mez 0,3 (rozptýlené světlo)
  fireVis(cam, e, d) {
    const R = e.I.fireball.R, c = new THREE.Vector3(e.x, e.y + R * 0.5, e.z), side = new THREE.Vector3().subVectors(c, cam).cross(new THREE.Vector3(0, 1, 0)).normalize();
    const pts = [[0, 0, 0], [0, 0.7, 0], [0.7, 0, 0], [-0.7, 0, 0], [0, -0.4, 0]];
    let n = 0;
    for (const [a, b] of pts) {
      const p = c.clone().addScaledVector(side, a * R); p.y += b * R;
      const dir = p.sub(cam), L = dir.length(); dir.divideScalar(L);
      if (this.lineOfSight(cam, dir, L - R * 0.6)) n++;
    }
    return 0.3 + 0.7 * n / pts.length;
  }
  // čelo vlny po zemi: zvíří prach a otrhá listí tam, kde je
  skirt(e, Rs, Ps, dt) {
    const S = this.wm.smoke, n = Math.min(14, Math.ceil(Rs * 0.6 * dt * 60));
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, x = e.x + Math.cos(a) * Rs, z = e.z + Math.sin(a) * Rs;
      const g = this.ground(x, z, e.y + (rnd() - 0.5) * 2); if (g == null) continue;
      const out = Math.min(25, Math.sqrt(Ps) * 2.2);
      if (rnd() < Math.min(1, Ps / 20)) S.smoke.spawn(x, g + 0.3, z, Math.cos(a) * out, 0.5 + rnd(), Math.sin(a) * out, 0.6 + Ps * 0.02, 0.8, 4 + rnd() * 6, e.dust0, e.dust1, 1.2, 0.08);
      // listí a třísky ze stromů, kterými vlna prochází
      if (Ps > 8 && rnd() < 0.35) {
        const hy = g + 2 + rnd() * 8, v = this.wm.lod.sample(Math.floor(x / 0.01), Math.floor(hy / 0.01), Math.floor(z / 0.01));
        if (v > 0) { const leaf = v === B_LEAF.a || v === B_LEAF.b || v === B_LEAF.c || v === B_LEAF.d; for (let j = 0; j < 6; j++) this.wm.parts.spawn(x, hy, z, Math.cos(a) * out * (0.5 + rnd()), rnd() * 3, Math.sin(a) * out * (0.5 + rnd()), leaf ? 0.25 : 0.45, leaf ? 0.4 : 0.3, leaf ? 0.12 : 0.18, 3 + rnd() * 3, 0.03 + rnd() * 0.03, 0.15); }
      }
    }
  }
  detonate(c) {
    c.boomed = true;
    const wm = this.wm, { x, y, z } = c, kg = c.kg * BOOST;   // účinná hmota (Ondrova volba 2026-12-14: všude ×10)
    wm.scene.remove(c.mesh); if (c.line) { wm.scene.remove(c.line); c.line.geometry.dispose(); }
    c.mesh.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    const soil = wm.soilAt ? wm.soilAt(x, y, z) : 1;
    const I = blastInfo(kg, soil), k = I.k, R = rng((Math.random() * 2 ** 31) >>> 0), rr = () => R();
    const e = { x, y, z, W: kg, I, t: 0, c: new THREE.Vector3(x, y + 0.3, z), due: [] };
    const cols = wm.craterColors(x, y, z, I.crater.R, I.crater.depth);
    const dc = cols.map((h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255]);
    const avg = dc.reduce((s, q) => [s[0] + q[0] / dc.length, s[1] + q[1] / dc.length, s[2] + q[2] / dc.length], [0, 0, 0]);
    e.dust0 = C(avg[0] * 0.9 + 0.08, avg[1] * 0.85 + 0.07, avg[2] * 0.8 + 0.06, 0.55); e.dust1 = C(avg[0] * 0.7 + 0.25, avg[1] * 0.7 + 0.23, avg[2] * 0.7 + 0.2, 0);
    this.events.push(e);
    if (wm.nature) wm.nature.scare(Math.min(1, kg / 400), { x, y, z });   // les ztichne, poplašné hlasy
    // kráter, stromy a stavby (generátor + upravené chunky); zvířata a hráč až s příchodem čela
    wm.addCrater(x, y, z, kg, soil);
    this.flash = 3; SHARED.flashP.value.set(x, y + I.fireball.R * 0.5, z); SHARED.flashR.value = I.fireball.R * 5;
    this.fireball(e, rr);
    this.ejecta(e, rr, cols);
    // účinky s příchodem čela
    const pl = wm.player, eye = pl.p.clone().add(new THREE.Vector3(0, 0.9, 0)), dP = eye.distanceTo(e.c);
    e.due.push([arrival(dP, kg), () => this.hitPlayer(e, dP)]);
    if (wm.animals) for (const a of wm.animals.list) { const d = Math.hypot(a.x - x, a.y - y, a.z - z); e.due.push([arrival(d, kg), () => wm.animals.blastHit(a, x, y, z, d, kg)]); }
    for (const o of this.charges) {
      const d = Math.hypot(o.x - x, o.y - y, o.z - z);
      e.due.push([arrival(d, kg), () => this.hitCharge(o, e, d)]);
    }
    // zvuk: dorazí s čelem (blízko nadzvukově), hlasitost podle přetlaku
    const Pp = overpressure(dP / k), big = kg >= 400, vol = Math.min(1, 0.25 + Math.log10(Pp + 1) * 0.35);
    const ta = arrival(dP, kg);
    sfx(Pp < 0.6 ? 'explo.far' : big ? 'explo.mega' : 'explo.near', { x, y, z }, { vol, delay: ta, rate: big ? 0.7 : 0.95 });
    if (big || Pp > 5) sfx('explo.near', { x, y, z }, { vol: vol * 0.9, delay: ta + 0.04, rate: 0.55 });
    if (Pp > 0.6) sfx('explo.debris', { x, y, z }, { vol: vol * 0.8, delay: ta + 0.5 + k * 0.05 });
    if (Pp > 2) sfx('glass.tinkle', null, { vol: 0.4, delay: ta + 0.3 });
    if (this.onDetonate) this.onDetonate(e, c);
    return e;
  }
  // ohnivá koule → saze → stoupající prstenec (hřib) se sloupcem; nepravidelnost: laloky, náklon, náhodné obláčky, vítr
  fireball(e, R) {
    const S = this.wm.smoke, { x, y, z, I } = e, k = I.k, Rf = I.fireball.R, tg = I.fireball.tGrow, tGlow = I.fireball.tGlow;
    const H = I.cloud.H * (0.8 + R() * 0.4), tau = I.cloud.tau * (0.85 + R() * 0.3), Rc = I.cloud.R;
    const lobes = []; for (let i = 0; i < 5; i++) lobes.push([1 + Math.floor(R() * 5), (R() - 0.5) * 0.35, R() * 6.28, (R() - 0.5) * 0.3]);
    const tilt = [(R() - 0.5) * 0.18, (R() - 0.5) * 0.18];
    const drift = { x: 0, z: 0 };
    // oblouk: oblak si razí cestu nahoru a zároveň stranou (náhodný směr), stranový posun se postupně zastaví
    const arcA = R() * 6.283, arcL = H * (0.12 + R() * 0.14), arc = (t) => arcL * (1 - Math.exp(-t / (tau * 0.8)));
    const tB = tGlow * 2.0;     // hoření „odpařeného paliva“: koule žhne zhruba dvakrát déle než samotný záblesk TNT
    const lobe = (th, ph) => { let f = 1; for (const [n, a, p0, b] of lobes) f += a * Math.cos(n * th + p0) * Math.cos(ph * (1 + b)); return f; };
    const radius = (t) => 1.12 * Rf * (1 - Math.exp(-t / tg)) * (t > tGlow ? 1 - 0.12 * Math.min(1, (t - tGlow) / tau) : 1);   // rozepne se, pak se lehce sbalí
    const rise = (t) => t < tGlow * 0.35 ? 0 : H * (1 - Math.exp(-(t - tGlow * 0.35) / tau));
    const ringR = (t) => Rc * (0.5 + 0.9 * (1 - Math.exp(-t / (tau * 1.4)))) + rise(t) * 0.12;
    const morph = (t) => Math.min(1, Math.max(0, (t - tGlow) / (tau * 0.6)));
    this.fx.push({ t: 0, update: (dt) => { const w = Math.min(1, rise(e.t) / 25); drift.x += WIND.x * w * dt; drift.z += WIND.z * w * dt; return e.t < 200; } });
    // poloha obláčku: koule kolem středu, postupně prstenec, který se valí (poloidní úhel u[1] roste)
    const place = (L, i2, dt) => {
      const T = e.t, th = L.u[i2 * 4], fr = L.u[i2 * 4 + 2], m = morph(T);
      // valení prstence: zpočátku prudké, pak se zpomaluje a „utichá“
      const ph = (L.u[i2 * 4 + 1] += dt * m * (1.7 * Math.exp(-T / (tau * 0.9)) + 0.1));
      const hc = rise(T), ao = arc(T), cx = x + drift.x + tilt[0] * hc + Math.cos(arcA) * ao, cz = z + drift.z + tilt[1] * hc + Math.sin(arcA) * ao, cy = y + Math.max(radius(T) * 0.55, hc);
      const lb = lobe(th, ph);
      // koule (začátek): směr (th, ph) na kouli; prstenec: hlavní poloměr ringR, vedlejší 0,5·ringR
      const ballR = radius(T) * fr * lb, sx = Math.cos(th) * Math.cos(ph) * ballR, sy = Math.sin(ph) * ballR * 0.9, sz = Math.sin(th) * Math.cos(ph) * ballR;
      const Rt = ringR(T) * lb, rt = Rt * 0.5 * fr, tx = Math.cos(th) * (Rt + Math.cos(ph) * rt), ty = Math.sin(ph) * rt * 0.85, tz = Math.sin(th) * (Rt + Math.cos(ph) * rt);
      L.P[i2 * 3] = cx + sx + (tx - sx) * m; L.P[i2 * 3 + 1] = cy + sy + (ty - sy) * m; L.P[i2 * 3 + 2] = cz + sz + (tz - sz) * m;
    };
    // žhavé jádro: aditivní plameny s kadeřemi (šum zkroucený vírem), bílé → žluté → oranžové → tmavě rudé;
    // méně, ale větších obláčků než dřív (detail dělá šum, ne počet) – koule je masivnější a levnější na překreslení
    // ve třech vlnách (0, ¼ a ½ hoření): pozdější plameny se kreslí přes saze → koule hoří „zevnitř“, ne pod černou slupkou
    const nf = Math.round(70 + k * 10);
    const core = (wave) => {
      const life = tB * (0.45 + R() * 0.55) * (1 - wave * 0.25);
      const j = S.fire.flame(S.fire.spawn(x, y, z, 0, 0, 0, Rf * (0.34 + R() * 0.28), Rf * 0.06, life, C(1, 0.8, 0.42, 0.8), C(0.5, 0.07, 0, 0), 0, 0, place), 0.95, 1.6);
      if (j >= 0) { S.fire.u[j * 4] = R() * 6.283; S.fire.u[j * 4 + 1] = Math.asin(R() * 1.6 - 0.6); S.fire.u[j * 4 + 2] = 0.25 + Math.sqrt(R()) * 0.8; }
    };
    for (let i = 0; i < nf; i++) { const w = i < nf * 0.55 ? 0 : i < nf * 0.8 ? 1 : 2; if (!w) core(0); else e.due.push([tB * 0.25 * w * (0.85 + R() * 0.3), () => core(w)]); }
    // plamenná ohniska: malé, velmi jasné jazyky, které se v kouli míhají, blikají a zhasínají (víc v první půlce hoření)
    const nfo = Math.round(18 + k * 3.5);
    for (let i = 0; i < nfo; i++) {
      const t0 = tB * 0.75 * Math.pow(R(), 1.4), wob = R() * 6.283, wf = 3 + R() * 4;
      const foc = (L, i2, dt) => { place(L, i2, dt); const T = e.t * wf + wob, A = Rf * 0.07; L.P[i2 * 3] += Math.sin(T) * A; L.P[i2 * 3 + 1] += Math.sin(T * 1.3 + 1) * A; L.P[i2 * 3 + 2] += Math.cos(T * 0.9) * A; L.size[i2] *= 0.985 + 0.03 * Math.sin(T * 2.1); };
      e.due.push([t0, () => { const j = S.fire.flame(S.fire.spawn(x, y, z, 0, 0, 0, Rf * (0.1 + R() * 0.12), Rf * 0.02, 0.35 + R() * 0.65, C(1, 0.98, 0.82, 1), C(1, 0.42, 0.04, 0), 0, 0, foc), 1, 1.2); if (j >= 0) { S.fire.u[j * 4] = R() * 6.283; S.fire.u[j * 4 + 1] = Math.asin(R() * 1.8 - 0.9); S.fire.u[j * 4 + 2] = 0.2 + R() * 0.75; } }]);
    }
    // saze a zplodiny: vznikají v kouli během žhnutí, nejdřív černé, ředěním šednou, oblak drží 40–90 s
    const ns = Math.round(70 + k * 9), life0 = 40 + k * 3.5;
    for (let i = 0; i < ns; i++) {
      const t0 = tB * (0.25 + R() * 0.75);
      e.due.push([t0, () => {
        const j = S.smoke.flame(S.smoke.spawn(x, y, z, 0, 0, 0, Rf * (0.3 + R() * 0.25), Rf * 0.012, life0 * (0.6 + R() * 0.6), C(0.06, 0.05, 0.045, 0.92), C(0.36, 0.34, 0.32, 0), 0, 0, place), 0.5, 1);
        if (j >= 0) { S.smoke.u[j * 4] = R() * 6.283; S.smoke.u[j * 4 + 1] = Math.asin(R() * 1.7 - 0.7); S.smoke.u[j * 4 + 2] = 0.35 + R() * 0.75; S.smoke.wind[j] = 0; }
      }]);
    }
    // saze uvnitř ohnivé koule: tmavé obláčky ve stejné vrstvě jako oheň (premultiplikované „přes“), takže se
    // s ohněm promíchají v pořadí vzniku – nejdřív pár šmouh, ke konci žhnutí převládnou
    const nsf = Math.round(40 + k * 10);
    for (let i = 0; i < nsf; i++) {
      const t0 = tB * (0.22 + 0.7 * Math.pow(R(), 0.7));
      e.due.push([t0, () => { const j = S.fire.flame(S.fire.spawn(x, y, z, 0, 0, 0, Rf * (0.22 + R() * 0.2), Rf * 0.03, tB * (0.9 + R() * 1.1), C(0.05, 0.04, 0.035, 0.55 + 0.4 * t0 / tGlow), C(0.18, 0.17, 0.16, 0), 0, 0, place), 0.95, 1); if (j >= 0) { S.fire.u[j * 4] = R() * 6.283; S.fire.u[j * 4 + 1] = Math.asin(R() * 1.5 - 0.3); S.fire.u[j * 4 + 2] = 0.62 + R() * 0.4; } }]);
    }
    // dohořívání zplodin (TNT má málo kyslíku, zbytek dohoří se vzduchem): oranžové prosvítání ve stoupajícím valu
    for (let i = 0; i < Math.round(16 + k * 5); i++) e.due.push([tGlow * (0.5 + R() * 2.8), () => { const j = S.fire.flame(S.fire.spawn(x, y, z, 0, 0, 0, Rf * 0.25, 0, tGlow * (1 + R() * 1.5) + 0.5, C(1, 0.45, 0.08, 0.7), C(0.3, 0.05, 0, 0), 0, 0, place), 0.85, 1.4); if (j >= 0) { S.fire.u[j * 4] = R() * 6.283; S.fire.u[j * 4 + 1] = R() * 6.283; S.fire.u[j * 4 + 2] = 0.3 + R() * 0.4; } }]);
    // výhozový kužel prachu z kráteru
    for (let i = 0; i < 40 + k * 6; i++) { const a = R() * 6.283, u = 0.55 + R() * 0.45, sp = (12 + R() * 22) * Math.sqrt(k) * 0.6; S.smoke.spawn(x + (R() - 0.5) * I.crater.R, y, z + (R() - 0.5) * I.crater.R, Math.cos(a) * sp * (1 - u), sp * u, Math.sin(a) * sp * (1 - u), I.crater.R * (0.3 + R() * 0.3), I.crater.R * 0.25, 8 + R() * 10, e.dust0, e.dust1, 1.1, -0.4); }
    // sloupec: prach vtažený pod oblak (od ~100 kg), nepravidelně se kroutí a zaostává za čepicí
    if (e.W >= 100) {
      let st = 0;
      const col = (L, i2) => {
        const T = e.t, f = L.u[i2 * 4], a = L.u[i2 * 4 + 1], q = L.u[i2 * 4 + 2], hc = rise(T) * 0.9;
        const wob = Math.sin(f * 5 + T * 0.4 + q * 3) * (0.6 + f * 2) + Math.sin(f * 11 - T * 0.7) * 0.4;
        const rr = ringR(T) * (0.18 + 0.32 * f * f) * (0.5 + q);
        L.P[i2 * 3] = x + (drift.x + tilt[0] * hc) * f * f + Math.cos(a) * rr + wob; L.P[i2 * 3 + 1] = y + f * hc; L.P[i2 * 3 + 2] = z + (drift.z + tilt[1] * hc) * f * f + Math.sin(a) * rr + wob * 0.6;
      };
      this.fx.push({ t: 0, update: (dt) => {
        st += dt; if (st > tau * 2.2) return false; if (st < tGlow) return true;
        for (let i = 0; i < 1 + k * 0.2; i++) { const j = S.smoke.spawn(x, y, z, 0, 0, 0, Rc * (0.12 + R() * 0.12), Rc * 0.01, life0 * (0.35 + R() * 0.3), C(e.dust0[0] * 0.8, e.dust0[1] * 0.8, e.dust0[2] * 0.8, 0.5), C(0.5, 0.48, 0.45, 0), 0, 0, col); if (j >= 0) { S.smoke.u[j * 4] = Math.pow(R(), 0.7); S.smoke.u[j * 4 + 1] = R() * 6.283; S.smoke.u[j * 4 + 2] = R(); } }
        return true;
      } });
    }
    // saze padající z oblaku po větru, ohníčky a doutnání v ohnivé kouli
    let sootT = 0;
    this.fx.push({ t: 0, update: (dt) => {
      sootT += dt; if (sootT < tau * 0.8) return true; if (sootT > 25 + k * 2) return false;
      for (let i = 0; i < 2 + k * 0.2; i++) { const a = R() * 6.283, r = R() * ringR(e.t) * 1.3, hc = rise(e.t); this.wm.parts.spawn(x + drift.x + tilt[0] * hc + Math.cos(a) * r, y + hc * (0.5 + R() * 0.4), z + drift.z + tilt[1] * hc + Math.sin(a) * r, WIND.x, -0.6, WIND.z, 0.05, 0.045, 0.04, 14, 0.015 + R() * 0.025, 0.03); }
      return true;
    } });
    this.afterFires(e, I, R, Rf, tGlow, k);
  }
  // dohořívání po výbuchu: hořící pahýly, kmeny a keře a ohníčky na zemi kolem kráteru
  afterFires(e, I, R, Rf, tGlow, k) {
    const { x, y, z } = e, S = this.wm.smoke;
    // hořící pahýly, kmeny a keře v ohnivé kouli a kolem ní: oheň tam, kde nad zemí zůstalo dřevo (0,4–8 m)
    for (let i = 0, made = 0; i < 40 + k * 3 && made < 6 + k * 0.6; i++) {
      const a = R() * 6.283, r = I.crater.R * 1.15 + R() * Rf * 1.4, fx = x + Math.cos(a) * r, fz = z + Math.sin(a) * r, dur = 20 + R() * 50;
      made++;
      e.due.push([tGlow * 1.5 + R() * 3, () => {
        const g = this.ground(fx, fz, y); if (g == null) return; let hy = -1;
        for (let h = 8; h >= 0.4; h -= 0.2) if (this.wm.lod.sample(Math.floor(fx / 0.01), Math.floor((g + h) / 0.01), Math.floor(fz / 0.01)) > 0) { hy = g + h; break; }
        if (hy < 0) return; let ft = 0;
        this.fx.push({ t: 0, update: (dt) => { ft += dt; if (ft > dur) return false; const w = Math.min(1, ft / 2) * (1 - ft / dur);
          if (R() < dt * 30 * w) S.fire.spawn(fx + (R() - 0.5) * 0.7, hy - R() * (hy - g) * 0.8, fz + (R() - 0.5) * 0.7, 0, 1.5 + R() * 1.5, 0, 0.3 + R() * 0.3, 0.35, 0.8, FIRE0, FIRE1, 1, 1.5);
          if (R() < dt * 5 * w) S.smoke.spawn(fx, hy + 0.5, fz, 0, 1.5, 0, 0.5, 0.9, 12, C(0.09, 0.08, 0.07, 0.65), C(0.42, 0.41, 0.4, 0), 0.4, 0.6);
          return true; } });
      }]);
    }
    const nfires = Math.round(2 + k * 0.8);
    for (let i = 0; i < nfires; i++) {
      const a = R() * 6.283, r = I.crater.R * 1.2 + R() * Rf * 0.7, fx = x + Math.cos(a) * r, fz = z + Math.sin(a) * r, dur = 5 + R() * 25;
      e.due.push([tGlow + R(), () => { const g = this.ground(fx, fz, y); if (g == null) return; let ft = 0; this.fx.push({ t: 0, update: (dt) => { ft += dt; if (ft > dur) return false; const w = 1 - ft / dur; if (R() < dt * 25 * w) S.fire.spawn(fx + (R() - 0.5) * 0.6, g + 0.15, fz + (R() - 0.5) * 0.6, 0, 1 + R(), 0, 0.2 + R() * 0.2, 0.25, 0.6, FIRE0, FIRE1, 1, 1.5); if (R() < dt * 6) S.smoke.spawn(fx, g + 0.5, fz, 0, 1, 0, 0.3, 0.6, 7, C(0.1, 0.09, 0.08, 0.6), C(0.4, 0.39, 0.38, 0), 0.4, 0.5); return true; } }); }]);
    }
  }
  // výhoz: hroudy a kameny z kráteru (balistika s odporem), jiskry
  ejecta(e, R, cols) {
    const D = this.wm.debris, { x, y, z, I } = e, k = I.k, n = Math.round(160 + k * 55);
    const vmax = Math.sqrt(9.81 * I.debrisMax) * 1.25;
    for (let i = 0; i < n; i++) {
      const a = R() * 6.283, th = (25 + R() * 50) * Math.PI / 180, v = vmax * Math.pow(R(), 1.6) + 3, r0 = Math.sqrt(R()) * I.crater.R;
      const size = (0.03 + Math.pow(R(), 2.5) * 0.3) * Math.max(0.6, Math.pow(k, 0.3));
      D.spawn(x + Math.cos(a) * r0, y + 0.1, z + Math.sin(a) * r0, Math.cos(a) * Math.cos(th) * v, Math.sin(th) * v, Math.sin(a) * Math.cos(th) * v, size, cols[i % cols.length], 1600 + R() * 1000, 25 + R() * 20);
    }
    const P = this.wm.parts;
    for (let i = 0; i < 80 + k * 10; i++) { const a = R() * 6.283, u = R() * 0.6, sp = 40 + R() * 60, q = Math.sqrt(1 - u * u); P.spawn(x, y + 0.5, z, Math.cos(a) * q * sp, u * sp, Math.sin(a) * q * sp, 1, 0.85, 0.5, 0.1 + R() * 0.25, 0.02, 0.1); }
  }
  // čelo dorazilo k hráči: otřes, odhození, zranění (přetlak, úlomky, žár), pískání v uších
  hitPlayer(e, d) {
    const wm = this.wm, pl = wm.player, I = e.I;
    // Hon: za překážkou ~¼ přetlaku (vlna se ohne a zeslábne) → účinky jako ve vzdálenosti, kde je přetlak čtvrtinový
    const sh = wm.hunt && wm.hunt.arena.shielded(e.x, e.z, pl.p.x, pl.p.z);
    if (sh) d = Math.max(d, rangeAt(overpressure(d / I.k) * 0.25, e.W));
    const h = humanEffect(d, e.W);
    const dir = pl.p.clone().add(new THREE.Vector3(0, 0.9, 0)).sub(e.c).normalize();
    const s = Math.max(0, Math.log10(h.P / 0.3));
    wm.shake = Math.max(wm.shake, Math.min(7, s * s * 0.45));
    // smyknutí: kamera poskočí ve směru vlny (až ~1,2 m), otočí se od výbuchu
    if (!wm.kick) wm.kick = new THREE.Vector3();
    wm.kick.addScaledVector(dir, Math.min(1.2, s * s * 0.1)); pl.yaw += (Math.random() - 0.5) * Math.min(0.9, s * 0.18);
    pl.roll += (Math.random() - 0.5) * Math.min(0.8, s * 0.15);
    pl.pitch += (Math.random() - 0.3) * Math.min(0.5, s * 0.08);
    if (h.v > 0.8) { const v = Math.min(70, h.v); pl.v.addScaledVector(dir, v); pl.v.y += v * 0.3 + 1; pl.stun = Math.max(pl.stun || 0, Math.min(4, 0.4 + v / 6)); pl.ground = false; }
    let dmg = 0, cause = null;
    if (h.lung > 0) { dmg += h.lung * 100; cause = 'tlaková vlna (plíce)'; }
    if (d < I.fireball.R * 1.05 && !sh) { dmg += 120 * (1 - d / (I.fireball.R * 1.05)) + 40; cause = 'ohnivá koule'; }
    // úlomky: hustota zásahů ~ 1 na 56 m² na mezi dosahu, roste s (dosah / d)²
    const lam = (0.7 / 56) * Math.pow(I.debrisMax / Math.max(1, d), 2) * (d < I.debrisMax ? 1 : 0) * (sh ? 0.15 : 1);   // za krytem úlomky skoro nedoletí
    let hits = 0; { let L = Math.exp(-Math.min(lam, 30)), p = 1; do { hits++; p *= Math.random(); } while (p > L); hits--; }
    if (hits) { dmg += hits * (15 + Math.random() * 25); cause = cause || 'úlomky'; }
    if (dmg > 0) wm.hurt(dmg, cause);
    if (h.P > 12) tinnitus(Math.min(25, 2 + h.P * 0.15), Math.min(1, h.P / 60));
    if (h.ear >= 0.5 && !pl.dead) wm.app.toast('Prasklé ušní bubínky. Přetlak ' + Math.round(h.P) + ' kPa.');
    wm.lastBlast = { d: +d.toFixed(1), P: +h.P.toFixed(1), v: +h.v.toFixed(2), dmg: +dmg.toFixed(0), hits, t: +h.t.toFixed(3) };
  }
  // čelo dorazilo k jiné náloži
  hitCharge(o, e, d) {
    if (!this.charges.includes(o) || o.st === 'gone' || o.st === 'queued') return;     // rozbuška: všechny naráz, vlna je nerozhází
    const I = e.I, P = overpressure(d / I.k);
    if (o.kg === 'water') {      // vodní vak: silná vlna ho roztrhne (voda se rozstřikne), slabší odhodí
      if (P > 60 && this.onWater) { this.charges.splice(this.charges.indexOf(o), 1); this.onWater(o); return; }
      if (P < 20) return;
    }
    if (d < I.sympathetic && o.kg !== 'water') { this.charges.splice(this.charges.indexOf(o), 1); this.detonate(o); return; }   // přenos detonace
    if (d < I.fireball.R && (o.st === 'fuse' || o.st === 'dud') && o.kg !== 'water') { o.st = 'burn'; o.t = 0; o.burnT = 3 + Math.random() * 10; o.ddt = Math.random() < (o.kg >= 400 ? 0.5 : 0.3); if (o.line) { this.wm.scene.remove(o.line); o.line = null; } return; }
    if (P > 20) {
      const kgv = o.kg === 'water' ? 700 : o.kg, m = kgv * 1.15 + 5, size = kgv <= 50 ? 0.5 : kgv <= 700 ? 1 : 2;
      const h = humanEffect(d, e.W, { CdA: size * size * 1.0, m });
      const dir = new THREE.Vector3(o.x - e.x, 0, o.z - e.z).normalize();
      o.v = new THREE.Vector3(dir.x * h.v, h.v * 0.35 + 1, dir.z * h.v); o.spin = (Math.random() - 0.5) * 12; o.thrown = true;
      const torn = Math.random() < Math.min(0.95, 0.3 + (P - 20) / 60);
      if (o.st === 'fuse' && torn && !o.remote) { this.wm.app.toast('Nálož ' + o.kg + ' kg odhozena, zápalná šňůra utržená.'); }
      o.next = o.st === 'fuse' && (!torn || o.remote) ? 'fuse' : 'dud';      // dálková nálož přijímač má, jen odletí
      if (o.line) { this.wm.scene.remove(o.line); o.line.geometry.dispose(); o.line = null; }
      o.st = 'fly';
      if (o.next === 'fuse') o.t = Math.min(o.t, o.fuse - 0.5);
    }
  }
  dispose() { for (const c of this.charges) { this.wm.scene.remove(c.mesh); if (c.line) this.wm.scene.remove(c.line); } this.charges = []; }
}
const rnd = Math.random;
