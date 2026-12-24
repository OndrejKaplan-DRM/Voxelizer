// Hráč: chůze, běh, skok, krčení, plavání, létání. AABB fyzika se substepy a automatickým vyšlápnutím o 1 voxel.
import * as THREE from 'three';
import { PS } from './physics.js';
import { moveAxis, boxHits, waterAt } from './physics.js';

export const P = {
  walk: 4.4, run: 11.0, crouch: 1.9, fly: 11, flyRun: 28, swim: 3.2,
  g: 26, jump: 11.3, accG: 50, accA: 14, fric: 14, hw: 0.29, h: 1.78, hc: 1.38, eye: 1.62, eyeC: 1.22,
  coyote: 0.1, buffer: 0.12, step: 0.32,
};

export class Player {
  constructor(world) {
    this.world = world;
    this.p = new THREE.Vector3(0, 60, 0);
    this.v = new THREE.Vector3();
    this.hp = 100; this.dead = false; this.stun = 0; this.roll = 0;
    this.yaw = 0; this.pitch = 0;
    this.hw = P.hw; this.h = P.h;
    this.ground = false; this.fly = false; this.crouch = false; this.inWater = false; this.headWater = false;
    this.eyeH = P.eye; this.lastGround = 0; this.jumpReq = -1; this.t = 0;
    this.keys = {}; this.events = []; this.stepAcc = 0; this.fallV = 0; this.bob = 0;
    this.noclip = false;
  }
  emit(e, x) { this.events.push([e, x]); }
  get eye() { return new THREE.Vector3(this.p.x, this.p.y + this.eyeH, this.p.z); }

  update(dt, inp) {
    this.t += dt;
    const W = this.world;
    const K = inp.keys;
    // stav vody
    this.inWater = waterAt(W, this.p.x, this.p.y + 0.4, this.p.z);
    this.headWater = waterAt(W, this.p.x, this.p.y + this.eyeH, this.p.z);
    // krčení (nelze vstát pod stropem)
    const wantC = !this.fly && K.crouch;
    if (wantC) { this.crouch = true; this.h = P.hc; }
    else if (this.crouch && !boxHits(W, this.p.x - this.hw, this.p.y, this.p.z - this.hw, this.p.x + this.hw, this.p.y + P.h, this.p.z + this.hw)) { this.crouch = false; this.h = P.h; }
    this.eyeH += ((this.crouch ? P.eyeC : P.eye) - this.eyeH) * Math.min(1, dt * 12);
    // směr pohybu
    const f = (K.fwd ? 1 : 0) - (K.back ? 1 : 0), s = (K.right ? 1 : 0) - (K.left ? 1 : 0);
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    let wx = -sin * f + cos * s, wz = -cos * f - sin * s;
    const wl = Math.hypot(wx, wz); if (wl > 0) { wx /= wl; wz /= wl; }
    this.running = !!K.run && f > 0;
    let speed;
    if (this.fly) speed = this.running ? P.flyRun : P.fly;
    else if (this.inWater) speed = P.swim * (this.running ? 1.4 : 1);
    else if (this.crouch) speed = P.crouch;
    else speed = (this.running ? P.run : P.walk) * (this.speedK || 1);   // speedK: Hon (sprint 0,6×, zpomalení, power-up)
    const acc = this.fly || this.ground || this.inWater ? P.accG : P.accA;
    // horizontální rychlost k cíli
    const tx = wx * speed, tz = wz * speed;
    const k = Math.min(1, acc * dt / Math.max(1, speed));
    if (this.stun > 0 || this.dead) {      // odhozený (výbuch) nebo mrtvý: bez řízení, jen tření o zem a odpor vzduchu
      this.stun = Math.max(0, (this.stun || 0) - dt);
      const fr = this.ground ? Math.exp(-4 * dt) : Math.exp(-0.15 * dt); this.v.x *= fr; this.v.z *= fr;
      if (this.fly) this.fly = false;
    } else {
      this.v.x += (tx - this.v.x) * Math.min(1, k * 2.2);
      this.v.z += (tz - this.v.z) * Math.min(1, k * 2.2);
    }
    // vertikála
    if (K.jumpPressed && !(this.stun > 0) && !this.dead) this.jumpReq = this.t;
    if (this.fly) {
      const up = (K.jump ? 1 : 0) - (K.crouch || K.down ? 1 : 0);
      this.v.y += (up * speed * 0.8 - this.v.y) * Math.min(1, dt * 10);
    } else if (this.inWater) {
      this.v.y -= P.g * 0.18 * dt;
      if (K.jump) this.v.y += (3.4 - this.v.y) * Math.min(1, dt * 5);
      this.v.y *= Math.pow(0.15, dt);
      if (K.jump && !this.headWater && this.wallAhead()) this.v.y = Math.max(this.v.y, 5.5);   // vylézt z vody na břeh
    } else {
      this.v.y -= P.g * dt;
      if (this.v.y < -55) this.v.y = -55;
      if (this.jumpReq >= 0 && this.t - this.jumpReq < P.buffer && this.t - this.lastGround < P.coyote) {
        this.v.y = P.jump * (this.crouch ? 0.8 : 1); this.jumpReq = -1; this.lastGround = -1; this.emit('jump');
      }
    }
    // pohyb se substepy
    const wasGround = this.ground;
    const dx = this.v.x * dt, dy = this.v.y * dt, dz = this.v.z * dt;
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) / (PS * 0.8)));
    this.ground = false;
    let hitX = false, hitZ = false;
    for (let i = 0; i < n; i++) {
      if (this.noclip) { this.p.x += dx / n; this.p.y += dy / n; this.p.z += dz / n; continue; }
      // svislá osa
      const hy = moveAxis(W, this, 1, dy / n);
      if (hy) { if (dy < 0) { this.ground = true; } this.v.y = dy < 0 ? Math.max(this.v.y, 0) : Math.min(this.v.y, 0); }
      // horizontálně s vyšlápnutím
      for (const [ax, d] of [[0, dx / n], [2, dz / n]]) {
        if (!d) continue;
        const ox = this.p.x, oz = this.p.z;
        // krčení: nespadnout z hrany
        if (this.crouch && wasGround && !this.fly) {
          const k2 = ax === 0 ? 'x' : 'z'; this.p[k2] += d;
          const sup = boxHits(W, this.p.x - this.hw, this.p.y - 0.12, this.p.z - this.hw, this.p.x + this.hw, this.p.y - 0.01, this.p.z + this.hw);
          this.p[k2] -= d; if (!sup) continue;
        }
        if (moveAxis(W, this, ax, d)) {
          const canStep = (wasGround || this.inWater) && !this.fly;
          if (canStep) {
            // zkusit o schod výš
            const sy = this.p.y; this.p.x = ox; this.p.z = oz;
            if (!boxHits(W, this.p.x - this.hw, sy + P.step, this.p.z - this.hw, this.p.x + this.hw, sy + P.step + this.h, this.p.z + this.hw)) {
              this.p.y = sy + P.step;
              if (moveAxis(W, this, ax, d)) { this.p.y = sy; this.p.x = ox; this.p.z = oz; moveAxis(W, this, ax, d); if (ax === 0) hitX = true; else hitZ = true; }
              else { moveAxis(W, this, 1, -P.step); this.camLag = (this.camLag || 0) + Math.max(0, this.p.y - sy); }
            } else { this.p.y = sy; moveAxis(W, this, ax, d); if (ax === 0) hitX = true; else hitZ = true; }
          } else { if (ax === 0) hitX = true; else hitZ = true; }
        }
      }
    }
    if (hitX) this.v.x = 0; if (hitZ) this.v.z = 0;
    if (this.ground) {
      this.lastGround = this.t;
      if (!wasGround && this.fallV < -6) this.emit('land', -this.fallV);
      if (this.fly && !K.jump) this.fly = false;
    }
    this.fallV = this.v.y;
    // kroky
    const hs = Math.hypot(this.v.x, this.v.z);
    if (this.ground && hs > 0.5) {
      this.stepAcc += hs * dt; this.bob += hs * dt * 2.2;
      const stride = this.running ? 0.95 : this.crouch ? 0.55 : 0.75;
      if (this.stepAcc > stride) { this.stepAcc = 0; this.emit('step'); }
    } else if (this.inWater && hs > 0.5) { this.stepAcc += hs * dt; if (this.stepAcc > 1.4) { this.stepAcc = 0; this.emit('swim'); } }
    if (this.inWater !== this.wasWater) { if (this.inWater && this.fallV < -3) this.emit('splash'); this.wasWater = this.inWater; }
    this.camLag = (this.camLag || 0) * Math.pow(0.0001, dt);
  }
  wallAhead() {
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const x = this.p.x - sin * 0.45, z = this.p.z - cos * 0.45;
    return boxHits(this.world, x - 0.05, this.p.y + 0.1, z - 0.05, x + 0.05, this.p.y + 0.6, z + 0.05);
  }
  applyCamera(cam, dt) {
    const bobY = this.ground && !this.fly ? Math.sin(this.bob * Math.PI) * 0.035 : 0;
    if (this.dead) { this.eyeDrop = Math.min(this.eyeH - 0.25, (this.eyeDrop || 0) + dt * 3); this.roll += ((0.9) - this.roll) * Math.min(1, dt * 2); } else { this.eyeDrop = 0; this.roll *= Math.exp(-dt * 3); }
    cam.position.set(this.p.x, this.p.y + this.eyeH - (this.camLag || 0) - (this.eyeDrop || 0) + bobY, this.p.z);
    cam.rotation.set(this.pitch, this.yaw, this.roll || 0, 'YXZ');
    const fov = 72 + (this.running ? 10 : 0) + (this.fly && this.running ? 10 : 0);
    cam.fov += (fov - cam.fov) * Math.min(1, dt * 6); cam.updateProjectionMatrix();
  }
  // uvíznutí v hmotě (výbuch, stavba do hráče, chyba): najít nejbližší volné místo – nahoru, pak do stran
  unstick() {
    const W = this.world, hw = this.hw, h = this.h, p = this.p;
    const free = (x, y, z) => !boxHits(W, x - hw, y, z - hw, x + hw, y + h, z + hw);
    if (free(p.x, p.y, p.z)) return false;
    for (let r = PS; r <= 3; r += PS) {
      if (free(p.x, p.y + r, p.z)) { p.y += r; return true; }
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (free(p.x + a * r, p.y, p.z + b * r)) { p.x += a * r; p.z += b * r; return true; }
    }
    return false;
  }
  // bezpečné umístění nad terén v daném sloupci
  spawnAt(x, z) {
    const W = this.world;
    // nejdřív hrubě po 0,5 m (jen sloupec pod středem), pak jemně po buňkách
    let y = 140;
    for (; y > -5; y -= 0.5) if (boxHits(W, x - 0.01, y - 0.5, z - 0.01, x + 0.01, y, z + 0.01)) break;
    y += 2.5;
    for (; y > -5; y -= PS) if (boxHits(W, x - this.hw, y - PS, z - this.hw, x + this.hw, y, z + this.hw)) break;
    this.p.set(x, y + 0.01, z); this.v.set(0, 0, 0);
  }
}
