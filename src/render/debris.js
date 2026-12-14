// Letící úlomky (hroudy zeminy, kameny, třísky): instancované kvádry s rotací, balistika s kvadratickým odporem vzduchu,
// odraz od země a dopad. Odpor: a = −k·|v|·v, k = ρ·Cd·A / (2m) ≈ 0,6 / (ρ_m · a) pro kostku hrany a (m) a hustoty ρ_m (kg/m³).
import * as THREE from 'three';
import { SHARED } from './voxmat.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _ax = new THREE.Vector3(), _c = new THREE.Color();

export class Debris {
  constructor(scene, ground, max = 1600) {
    this.ground = ground; this.max = max; this.n = 0;
    this.P = new Float32Array(max * 3); this.V = new Float32Array(max * 3); this.S = new Float32Array(max); this.K = new Float32Array(max);
    this.A = new Float32Array(max * 4); this.T = new Float32Array(max); this.rest = new Uint8Array(max); this.life = new Float32Array(max); this.Q = new Float32Array(max * 4);
    const g = new THREE.BoxGeometry(1, 1, 1), n = g.attributes.normal, c = new Float32Array(n.count * 3);
    for (let i = 0; i < n.count; i++) { const y = n.getY(i), x = n.getX(i), f = y > 0.5 ? 1 : y < -0.5 ? 0.55 : Math.abs(x) > 0.5 ? 0.82 : 0.7; c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = f; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ vertexColors: true }), max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.count = 0; this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, _c.setHex(0xffffff)); scene.add(this.mesh);
    this.cols = new Uint32Array(max);
  }
  // a = hrana (m), rho = hustota (kg/m³)
  spawn(x, y, z, vx, vy, vz, a, hex, rho = 1800, life = 30) {
    if (this.n >= this.max) return -1;
    const i = this.n++;
    this.P.set([x, y, z], i * 3); this.V.set([vx, vy, vz], i * 3); this.S[i] = a; this.K[i] = 0.6 / (rho * a);
    _ax.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    this.A.set([_ax.x, _ax.y, _ax.z, (Math.random() - 0.5) * 30], i * 4); this.T[i] = 0; this.rest[i] = 0; this.life[i] = life;
    _q.setFromAxisAngle(_ax, Math.random() * 6); this.Q.set([_q.x, _q.y, _q.z, _q.w], i * 4);
    this.cols[i] = hex; this.mesh.setColorAt(i, _c.setHex(hex)); this.mesh.instanceColor.needsUpdate = true;
    return i;
  }
  kill(i) {
    const j = --this.n; if (i === j) return;
    for (let k = 0; k < 3; k++) { this.P[i * 3 + k] = this.P[j * 3 + k]; this.V[i * 3 + k] = this.V[j * 3 + k]; }
    for (let k = 0; k < 4; k++) { this.A[i * 4 + k] = this.A[j * 4 + k]; this.Q[i * 4 + k] = this.Q[j * 4 + k]; }
    this.S[i] = this.S[j]; this.K[i] = this.K[j]; this.T[i] = this.T[j]; this.rest[i] = this.rest[j]; this.life[i] = this.life[j]; this.cols[i] = this.cols[j];
    this.mesh.setColorAt(i, _c.setHex(this.cols[i])); this.mesh.instanceColor.needsUpdate = true;
  }
  update(dt) {
    this.mesh.material.color.setScalar(SHARED.amb.value);
    const sub = dt > 0.02 ? 2 : 1, h = dt / sub;
    for (let i = 0; i < this.n; i++) {
      this.T[i] += dt;
      if (this.T[i] > this.life[i]) { this.kill(i); i--; continue; }
      if (!this.rest[i]) {
        for (let s = 0; s < sub; s++) {
          let vx = this.V[i * 3], vy = this.V[i * 3 + 1], vz = this.V[i * 3 + 2];
          const sp = Math.hypot(vx, vy, vz), k = this.K[i] * sp;
          vx -= k * vx * h; vy -= (9.81 + k * vy) * h; vz -= k * vz * h;
          this.V[i * 3] = vx; this.V[i * 3 + 1] = vy; this.V[i * 3 + 2] = vz;
          this.P[i * 3] += vx * h; this.P[i * 3 + 1] += vy * h; this.P[i * 3 + 2] += vz * h;
        }
        // dopad: kontrola jen při klesání
        if (this.V[i * 3 + 1] < 0 && (i + Math.floor(this.T[i] * 60)) % 2 === 0) {
          const x = this.P[i * 3], y = this.P[i * 3 + 1], z = this.P[i * 3 + 2], g = this.ground(x, z, y);
          if (g != null && y <= g + this.S[i] * 0.5) {
            this.P[i * 3 + 1] = g + this.S[i] * 0.5;
            const vy = -this.V[i * 3 + 1];
            if (vy > 3 && Math.random() < 0.7) { this.V[i * 3 + 1] = vy * 0.25; this.V[i * 3] *= 0.4; this.V[i * 3 + 2] *= 0.4; this.A[i * 4 + 3] *= 0.5; }
            else { this.rest[i] = 1; this.V.fill(0, i * 3, i * 3 + 3); }
          }
        }
        const ax = this.A[i * 4], ay = this.A[i * 4 + 1], az = this.A[i * 4 + 2], w = this.A[i * 4 + 3];
        _ax.set(ax, ay, az); const dq = new THREE.Quaternion().setFromAxisAngle(_ax, w * dt);
        _q.set(this.Q[i * 4], this.Q[i * 4 + 1], this.Q[i * 4 + 2], this.Q[i * 4 + 3]).premultiply(dq);
        this.Q[i * 4] = _q.x; this.Q[i * 4 + 1] = _q.y; this.Q[i * 4 + 2] = _q.z; this.Q[i * 4 + 3] = _q.w;
      }
      _q.set(this.Q[i * 4], this.Q[i * 4 + 1], this.Q[i * 4 + 2], this.Q[i * 4 + 3]);
      const left = this.life[i] - this.T[i], sc = this.S[i] * (left < 2 ? left / 2 : 1);
      _m.compose(_p.set(this.P[i * 3], this.P[i * 3 + 1], this.P[i * 3 + 2]), _q, _s.set(sc, sc * 0.8, sc * 1.1));
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.mesh.parent && this.mesh.parent.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
