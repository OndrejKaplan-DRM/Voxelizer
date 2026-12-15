// Prohlídka krajiny (0.9.0, ve stylu Planetky 8): kamera nad krajinou jako nad mapou.
//   myš: táhnout = posun, pravé tlačítko (nebo Ctrl) = otočit a naklonit, kolečko = přiblížit, dvojklik = přeletět na místo
//   klávesy: WASD / šipky = posun, Q E = otočit, R F = výš / níž, mezerník = vyhlídkový let, Enter = hráč sem, P = zpět
//   dotyk: jeden prst = posun, dva prsty = přiblížit a otočit
// Kamera = bod na zemi + vzdálenost + azimut + sklon (sférické souřadnice) s exponenciálním dojezdem, nikdy pod terénem.
// Ostrost na bod (tilt-shift: krajina jako model), detail terénu se streamuje podle kamery.
import * as THREE from 'three';
import { heightAt, waterAt, dryNear } from '../world/gen.js';
import { act } from '../ui/keymap.js';
import { IN } from '../ui/input.js';
import { NAV } from '../ui/menu.js';

const $ = (s) => document.querySelector(s);
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export class Tour {
  constructor(wm) {
    this.wm = wm; this.on = false; this.auto = false; this.tilt = 0.35;
    this.T = new THREE.Vector3(); this.cT = new THREE.Vector3(); this.D = 120; this.cD = 30; this.yaw = 0; this.cYaw = 0; this.pitch = 0.7; this.cPitch = 0.4;
    this.ptr = new Map(); this.head = 0; this.lastTap = 0;
    // špendlík: kde stojí hráč
    const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: 0xff5a2a, depthTest: false, transparent: true });
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.9, 2.6, 12), m); c.rotation.x = Math.PI; c.position.y = 1.3; g.add(c);
    const s = new THREE.Mesh(new THREE.SphereGeometry(1.1, 14, 10), m); s.position.y = 3.2; g.add(s);
    g.renderOrder = 10; g.visible = false; this.pin = g; wm.scene.add(g);
  }
  ground(x, z) { const w = this.wm; return Math.max(heightAt(w.type, w.seed, x, z), waterAt(w.type, w.seed, x, z)); }
  toggle() { if (this.on) this.exit(); else this.enter(); }
  enter() {
    const w = this.wm, pl = w.player; if (this.on || !w.spawned || w.game) return false;
    this.on = true; this.auto = false;
    this.T.set(pl.p.x, this.ground(pl.p.x, pl.p.z), pl.p.z); this.cT.copy(this.T);
    this.yaw = this.cYaw = pl.yaw; this.cD = 6; this.D = 140; this.cPitch = Math.max(0.15, -pl.pitch * 0.5 + 0.2); this.pitch = 0.75;   // odjezd od hráče vzhůru
    this.fov0 = w.camera.fov; w.camera.fov = 55; w.camera.updateProjectionMatrix();
    if (document.pointerLockElement) { NAV.own = true; document.exitPointerLock(); }
    document.body.classList.add('tour'); this.pin.visible = true; this.pin.position.copy(pl.p);
    const cv = w.app.renderer.domElement; this.cv = cv;
    this.h = {
      down: (e) => { if (!this.on) return; cv.setPointerCapture && cv.setPointerCapture(e.pointerId); this.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button, c: e.ctrlKey });
        if (e.pointerType === 'touch') { const t = e.timeStamp; if (t - this.lastTap < 320 && this.ptr.size === 1) this.flyTo(e.clientX, e.clientY); this.lastTap = t; } },
      move: (e) => { const p = this.ptr.get(e.pointerId); if (!this.on || !p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y;
        if (this.ptr.size >= 2) this.pinch(e.pointerId, e.clientX, e.clientY);
        else if (p.b === 2 || p.c) { this.yaw -= dx * 0.005; this.pitch = Math.max(0.08, Math.min(1.45, this.pitch + dy * 0.004)); }
        else this.pan(dx, dy);
        p.x = e.clientX; p.y = e.clientY; if (Math.abs(dx) + Math.abs(dy) > 2) this.auto = false; },
      up: (e) => { this.ptr.delete(e.pointerId); this.pd = null; },
      wheel: (e) => { if (!this.on) return; e.preventDefault(); this.D = Math.max(6, Math.min(this.maxD(), this.D * Math.exp(e.deltaY * 0.0012))); },
      dbl: (e) => { if (this.on) this.flyTo(e.clientX, e.clientY); },
      ctx: (e) => { if (this.on) e.preventDefault(); },
      key: (e) => { if (!this.on || e.repeat) return; if (e.code === 'Space') { this.auto = !this.auto; e.preventDefault(); } else if (e.code === 'Enter') { this.here(); e.preventDefault(); } else if (e.code === 'KeyT') this.tilt = this.tilt > 0.9 ? 0 : this.tilt > 0.2 ? 1 : 0.35; },
    };
    cv.addEventListener('pointerdown', this.h.down); cv.addEventListener('pointermove', this.h.move); cv.addEventListener('pointerup', this.h.up); cv.addEventListener('pointercancel', this.h.up);
    cv.addEventListener('wheel', this.h.wheel, { passive: false }); cv.addEventListener('dblclick', this.h.dbl); cv.addEventListener('contextmenu', this.h.ctx); addEventListener('keydown', this.h.key);
    w.app.toast('Prohlídka krajiny: táhni = posun, kolečko = přiblížit, pravé tlačítko = otočit, dvojklik = přeletět, mezerník = vyhlídkový let, Enter = hráč sem, P = zpět.');
    return true;
  }
  exit() {
    if (!this.on) return; const w = this.wm, cv = this.cv; this.on = false; this.auto = false; this.ptr.clear();
    cv.removeEventListener('pointerdown', this.h.down); cv.removeEventListener('pointermove', this.h.move); cv.removeEventListener('pointerup', this.h.up); cv.removeEventListener('pointercancel', this.h.up);
    cv.removeEventListener('wheel', this.h.wheel); cv.removeEventListener('dblclick', this.h.dbl); cv.removeEventListener('contextmenu', this.h.ctx); removeEventListener('keydown', this.h.key);
    document.body.classList.remove('tour'); this.pin.visible = false; w.post.tilt = 0;
    w.camera.fov = this.fov0 || w.camera.fov; w.camera.updateProjectionMatrix();
  }
  maxD() { return Math.max(150, this.wm.stream.range * 0.75); }
  // posun po zemi: střed obrazu se táhne s kurzorem (rychlost úměrná vzdálenosti kamery)
  pan(dx, dy) {
    const k = this.cD * 0.0019 / Math.max(0.35, Math.sin(this.cPitch) + 0.2), cy = Math.cos(this.cYaw), sy = Math.sin(this.cYaw);
    this.T.x += (-dx * cy - dy * sy) * k; this.T.z += (dx * sy - dy * cy) * k;
  }
  pinch(id, x, y) {
    const P = [...this.ptr.entries()], a = P[0][1], b = P[1][1], ax = P[0][0] === id ? x : a.x, ay = P[0][0] === id ? y : a.y, bx = P[1][0] === id ? x : b.x, by = P[1][0] === id ? y : b.y;
    const d = Math.hypot(bx - ax, by - ay), ang = Math.atan2(by - ay, bx - ax), mx = (ax + bx) / 2, my = (ay + by) / 2;
    if (this.pd) { this.D = Math.max(6, Math.min(this.maxD(), this.D * this.pd.d / Math.max(20, d))); this.yaw += wrapA(ang - this.pd.a); this.pan(mx - this.pd.mx, my - this.pd.my); }
    this.pd = { d, a: ang, mx, my };
  }
  // dvojklik: paprsek z kamery na terén (krokování s rostoucím krokem) → plynulý přelet a přiblížení
  flyTo(cx, cy) {
    const w = this.wm, cam = w.camera, r = w.app.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector3(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1, 0.5).unproject(cam).sub(cam.position).normalize();
    const p = cam.position.clone();
    for (let s = 0, st = 1; s < 3000; s += st, st = Math.min(12, st * 1.08)) { p.addScaledVector(v, st); if (p.y <= this.ground(p.x, p.z)) { this.T.set(p.x, 0, p.z); this.D = Math.max(18, this.D * 0.55); this.auto = false; return true; } }
    return false;
  }
  // hráč sem: nejbližší suché místo, konec prohlídky
  here() {
    const w = this.wm, [x, z] = dryNear(w.type, w.seed, this.T.x, this.T.z);
    w.player.spawnAt(x, z); w.player.yaw = this.cYaw; this.exit(); w.app.toast('Jsi tady.');
  }
  update(dt) {
    const w = this.wm; if (!this.on) return;
    // klávesy (přemapovatelné akce Světa)
    const sp = this.cD * (act('run') ? 2.4 : 0.8) * dt, f = (act('fwd') ? 1 : 0) - (act('back') ? 1 : 0), s = (act('right') ? 1 : 0) - (act('left') ? 1 : 0);
    if (f || s) { this.auto = false; const cy = Math.cos(this.cYaw), sy = Math.sin(this.cYaw); this.T.x += (-sy * f + cy * s) * sp; this.T.z += (-cy * f - sy * s) * sp; }
    const K = IN.down; if (K.has('KeyQ')) this.yaw += 1.2 * dt; if (K.has('KeyE')) this.yaw -= 1.2 * dt;
    if (K.has('KeyR') || K.has('PageUp')) this.D = Math.min(this.maxD(), this.D * Math.exp(dt * 1.3));
    if (K.has('KeyF') || K.has('PageDown')) this.D = Math.max(6, this.D * Math.exp(-dt * 1.3));
    // vyhlídkový let: plynule zatáčí (součet sinů), kamera za letem, nízko nad krajinou
    if (this.auto) {
      this.head += (Math.sin(w.t * 0.11) * 0.35 + Math.sin(w.t * 0.043 + 1.7) * 0.25) * dt;
      const v = 16 * dt; this.T.x += Math.sin(this.head) * v; this.T.z += Math.cos(this.head) * v;
      this.yaw = this.head + Math.PI; this.D += (70 - this.D) * Math.min(1, dt * 0.5); this.pitch += (0.33 - this.pitch) * Math.min(1, dt * 0.5);
    }
    this.T.y = this.ground(this.T.x, this.T.z);
    const k = 1 - Math.exp(-dt * (this.auto ? 2.5 : 6));
    // výška se mění plynuleji (nejvýš ×2,2 za s): streamování detailu stíhá a nevyskakují hrubé úrovně
    const kd = 1 - Math.exp(-dt * 3), mx = Math.max(this.cD * (Math.pow(2.2, dt) - 1), 35 * dt), nd = this.cD + (this.D - this.cD) * kd;
    this.cT.lerp(this.T, k); this.cD = Math.max(this.cD - mx, Math.min(this.cD + mx, nd)); this.cYaw += wrapA(this.yaw - this.cYaw) * k; this.cPitch += (this.pitch - this.cPitch) * k;
    const cam = w.camera, cp = Math.cos(this.cPitch);
    cam.position.set(this.cT.x + Math.sin(this.cYaw) * cp * this.cD, this.cT.y + Math.sin(this.cPitch) * this.cD, this.cT.z + Math.cos(this.cYaw) * cp * this.cD);
    const g = this.ground(cam.position.x, cam.position.z) + 2.5; if (cam.position.y < g) cam.position.y = g;
    cam.up.set(0, 1, 0); cam.lookAt(this.cT.x, this.cT.y + 1, this.cT.z);
    if (this.auto) cam.rotateZ(Math.sin(w.t * 0.11) * 0.06);   // náklon v zatáčce
    // ostrost na bod pod kamerou + tilt-shift (miniatura)
    w.post.focus = cam.position.distanceTo(this.cT); w.post.tilt = this.tilt;
    this.pin.position.copy(w.player.p); this.pin.scale.setScalar(Math.max(1, this.cD / 60));
    const hud = $('#tourInfo'); if (hud && ((this.hT = (this.hT || 0) + dt) > 0.25)) { this.hT = 0; hud.textContent = `${Math.round(cam.position.y - this.ground(cam.position.x, cam.position.z))} m nad zemí · ${Math.round(this.cT.x)}, ${Math.round(this.cT.z)} · ${this.auto ? 'vyhlídkový let' : 'mapa'}${this.tilt ? ' · miniatura' : ''}`; }
  }
  dispose() { this.exit(); this.wm.scene.remove(this.pin); }
}
