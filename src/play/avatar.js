// Postavička hráče pro pohled ze 3. osoby (Hon, 0.10.0): pyrotechnik v oranžové kombinéze s helmou a batohem.
// Kvádry s barvami ve vrcholech (bez světel, jas podle denní doby), nohy a ruce s pivotem; chůze podle rychlosti.
import * as THREE from 'three';
import { SHARED } from '../render/voxmat.js';

const SHADE = (n) => (n[1] > 0.5 ? 1 : n[1] < -0.5 ? 0.55 : Math.abs(n[0]) > 0.5 ? 0.82 : 0.7);
function part(list) {
  const P = [], C = [];
  for (const [x0, y0, z0, x1, y1, z1, h] of list) {
    const col = [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
    const f = [[[1, 0, 0], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [[-1, 0, 0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]],
      [[0, 1, 0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [[0, -1, 0], [x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]],
      [[0, 0, 1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, z1]], [[0, 0, -1], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]]];
    for (const [n, a, b, c, d] of f) { const s = SHADE(n); for (const v of [a, b, c, a, c, d]) { P.push(v[0], v[1], v[2]); C.push(col[0] * s, col[1] * s, col[2] * s); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeBoundingSphere();
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true }));
}
export class Avatar {
  constructor(scene) {
    const g = new THREE.Group(), O = 0xf07a1e, Od = 0xc65a10, gray = 0x3a3d42;
    this.legs = [-1, 1].map((s) => { const m = part([[-0.11, -0.84, -0.11, 0.11, 0, 0.11, Od], [-0.12, -0.9, -0.15, 0.12, -0.78, 0.16, 0x1d1d1f]]); m.position.set(0.13 * s, 0.9, 0); g.add(m); return m; });
    g.add(part([[-0.27, 0.86, -0.16, 0.27, 1.5, 0.16, O], [-0.28, 1.06, -0.165, 0.28, 1.12, 0.165, 0xe8e85a], [-0.21, 0.98, -0.34, 0.21, 1.46, -0.16, 0x4a5a3a], [-0.08, 1.3, 0.16, 0.08, 1.42, 0.18, 0xffffff]]));   // trup, reflexní pruh, batoh, jmenovka
    this.arms = [-1, 1].map((s) => { const m = part([[-0.075, -0.58, -0.075, 0.075, 0, 0.075, O], [-0.07, -0.68, -0.07, 0.07, -0.58, 0.07, gray]]); m.position.set(0.35 * s, 1.47, 0); g.add(m); return m; });
    this.head = part([[-0.17, 0, -0.17, 0.17, 0.3, 0.17, 0xeec3a0], [-0.2, 0.18, -0.21, 0.2, 0.42, 0.21, 0xf4f4f0], [-0.16, 0.1, 0.17, 0.16, 0.2, 0.215, 0x2a4a6a], [-0.22, 0.17, -0.23, 0.22, 0.2, 0.25, 0xd8d8d0]]);   // obličej, helma, hledí, kšilt
    this.head.position.y = 1.5; g.add(this.head);
    g.visible = false; scene.add(g); this.g = g; this.walk = 0; this.yaw = 0; this.scene = scene;
  }
  update(dt, p, v, yawCam, dead) {
    const g = this.g, sp = Math.hypot(v.x, v.z);
    if (sp > 0.3) this.yaw = Math.atan2(v.x, v.z); else if (!dead) this.yaw = this.yaw;
    g.position.set(p.x, p.y, p.z);
    g.rotation.y += Math.atan2(Math.sin(this.yaw - g.rotation.y), Math.cos(this.yaw - g.rotation.y)) * Math.min(1, dt * 12);
    this.walk += sp * dt * 2.6; const s = Math.sin(this.walk) * Math.min(1, sp / 3);
    this.legs[0].rotation.x = s * 0.7; this.legs[1].rotation.x = -s * 0.7; this.arms[0].rotation.x = -s * 0.6; this.arms[1].rotation.x = s * 0.6;
    g.rotation.z = dead ? Math.PI / 2 : 0; g.position.y = p.y + (dead ? 0.25 : 0);
    const am = SHARED.amb.value; g.traverse((o) => { if (o.material) o.material.color.setScalar(am); });
  }
  dispose() { this.scene.remove(this.g); this.g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
}
