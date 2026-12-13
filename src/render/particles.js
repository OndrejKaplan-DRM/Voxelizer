// Jednoduché částice (prach, úlomky, kouř, jiskry) – jeden THREE.Points, CPU simulace, bez alokací.
import * as THREE from 'three';

const MAX = 4000;
export class Particles {
  constructor(scene) {
    this.n = 0;
    this.pos = new Float32Array(MAX * 3); this.vel = new Float32Array(MAX * 3); this.col = new Float32Array(MAX * 3);
    this.life = new Float32Array(MAX); this.max = new Float32Array(MAX); this.size = new Float32Array(MAX); this.grav = new Float32Array(MAX);
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3); this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 3); this.aCol.setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(new Float32Array(MAX), 1); this.aSize.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('color', this.aCol); g.setAttribute('size', this.aSize);
    const m = new THREE.ShaderMaterial({
      uniforms: { scale: { value: 600 } },
      vertexShader: `attribute float size; varying vec3 vC; void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * 600.0 / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vC; void main(){ vec2 d = gl_PointCoord - 0.5; if (max(abs(d.x), abs(d.y)) > 0.5) discard; gl_FragColor = vec4(vC, 1.0); }`,
      vertexColors: true,
    });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.points.renderOrder = 5;
    scene.add(this.points);
  }
  spawn(x, y, z, vx, vy, vz, r, g, b, life, size, grav = 1) {
    if (this.n >= MAX) return;
    const i = this.n++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
    this.life[i] = life; this.max[i] = life; this.size[i] = size; this.grav[i] = grav;
  }
  burst(x, y, z, n, hex, speed = 3, life = 0.9, size = 0.12, grav = 1) {
    const r = ((hex >> 16) & 255) / 255, g = ((hex >> 8) & 255) / 255, b = (hex & 255) / 255;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, s = speed * (0.3 + Math.random() * 0.7), q = Math.sqrt(1 - u * u);
      const k = 0.8 + Math.random() * 0.4;
      this.spawn(x, y, z, Math.cos(a) * q * s, Math.abs(u) * s + speed * 0.3, Math.sin(a) * q * s, r * k, g * k, b * k, life * (0.6 + Math.random() * 0.8), size * (0.6 + Math.random() * 0.8), grav);
    }
  }
  update(dt) {
    const S = this.aSize.array;
    for (let i = 0; i < this.n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        const j = --this.n;
        if (i !== j) {
          for (let k = 0; k < 3; k++) { this.pos[i * 3 + k] = this.pos[j * 3 + k]; this.vel[i * 3 + k] = this.vel[j * 3 + k]; this.col[i * 3 + k] = this.col[j * 3 + k]; }
          this.life[i] = this.life[j]; this.max[i] = this.max[j]; this.size[i] = this.size[j]; this.grav[i] = this.grav[j];
        }
        i--; continue;
      }
      this.vel[i * 3 + 1] -= 18 * this.grav[i] * dt;
      const drag = Math.pow(0.4, dt);
      this.vel[i * 3] *= drag; this.vel[i * 3 + 2] *= drag; if (this.grav[i] < 0.2) this.vel[i * 3 + 1] *= drag;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      S[i] = this.size[i] * Math.min(1, this.life[i] / this.max[i] * 3);
    }
    this.points.geometry.setDrawRange(0, this.n);
    this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.aSize.needsUpdate = true;
  }
}
