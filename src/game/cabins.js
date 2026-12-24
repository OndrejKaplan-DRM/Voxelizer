// Chaty (Ohnivá linie): roubenky z „voxelových“ kvádrů, jeden mesh na chatu, barvy ve vrcholech se zapečeným stínováním
// stěn (scéna nemá světla Three.js – stejně jako zvířata a úlomky). Hoří, když v požáru vzplanou buňky pod nimi
// (palivo F_HOUSE), tmavnou podle ohoření a po dohoření se zřítí; přetlak z výbuchu vyrazí okna, nad 140 kPa chatu rozmetá.
import * as THREE from 'three';
import { EXTRA } from '../play/physics.js';
import { F_HOUSE, S_BURN, S_BURNT } from './fire.js';
import { SHARED } from '../render/voxmat.js';

const SHADE = (n) => (n[1] > 0.5 ? 1 : n[1] < -0.5 ? 0.55 : Math.abs(n[0]) > 0.5 ? 0.82 : 0.7);
function box(P, C, x0, y0, z0, x1, y1, z1, col, j = 0) {
  const f = [[[1, 0, 0], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [[-1, 0, 0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]],
    [[0, 1, 0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [[0, -1, 0], [x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]],
    [[0, 0, 1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, z1]], [[0, 0, -1], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]]];
  for (const [n, a, b, c, d] of f) {
    const s = SHADE(n) * (1 + j);
    for (const v of [a, b, c, a, c, d]) { P.push(v[0], v[1], v[2]); C.push(col[0] * s, col[1] * s, col[2] * s); }
  }
}
// roubenka w × d m, stěny 2,6 m, sedlová střecha (schodovitě z trámů po 0,25 m – voxelový vzhled)
export function cabinGeometry(w, d, seed = 1) {
  const P = [], C = [], R = mulberry(seed), hw = w / 2, hd = d / 2, H = 2.6;
  const logA = [0.42, 0.27, 0.15], logB = [0.36, 0.22, 0.12], roof = [0.36, 0.13, 0.1], roof2 = [0.3, 0.1, 0.08], stone = [0.45, 0.44, 0.42], win = [0.55, 0.75, 0.9], door = [0.25, 0.15, 0.08];
  box(P, C, -hw - 0.1, -0.4, -hd - 0.1, hw + 0.1, 0.25, hd + 0.1, stone);                                  // podezdívka
  for (let y = 0.25, k = 0; y < H; y += 0.3, k++) {
    const col = k % 2 ? logA : logB, jt = (R() - 0.5) * 0.08;
    box(P, C, -hw, y, -hd, hw, y + 0.3, -hd + 0.28, col, jt); box(P, C, -hw, y, hd - 0.28, hw, y + 0.3, hd, col, jt);
    box(P, C, -hw, y, -hd + 0.28, -hw + 0.28, y + 0.3, hd - 0.28, col, jt); box(P, C, hw - 0.28, y, -hd + 0.28, hw, y + 0.3, hd - 0.28, col, jt);
    if (k % 2) { box(P, C, -hw - 0.25, y + 0.05, -hd - 0.25, -hw + 0.05, y + 0.25, -hd + 0.05, logA); box(P, C, hw - 0.05, y + 0.05, hd - 0.05, hw + 0.25, y + 0.25, hd + 0.25, logA); }
  }
  box(P, C, -0.45, 0.25, -hd - 0.04, 0.45, 2.0, -hd + 0.02, door);                                          // dveře
  for (const sx of [-1, 1]) box(P, C, sx * hw * 0.55 - 0.4, 1.1, -hd - 0.04, sx * hw * 0.55 + 0.4, 1.8, -hd + 0.02, win);
  box(P, C, -hw - 0.04, 1.1, -0.4, -hw + 0.02, 1.8, 0.4, win); box(P, C, hw - 0.02, 1.1, -0.4, hw + 0.04, 1.8, 0.4, win);
  // střecha: vrstvy trámů od okapu ke hřebeni (osa x = hřeben)
  const rh = 1.9, steps = 8;
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps, z0 = hd + 0.45 - (hd + 0.45) * t0, y = H + rh * t0, col = i % 2 ? roof : roof2;
    box(P, C, -hw - 0.45, y, -z0, hw + 0.45, y + rh / steps + 0.05, z0, col);
  }
  for (let i = 0; i < steps; i++) { const t0 = i / steps, z0 = hd - (hd) * t0, y = H + rh * t0; box(P, C, -hw, y - 0.05, -z0, -hw + 0.28, y + rh / steps, z0, logB); box(P, C, hw - 0.28, y - 0.05, -z0, hw, y + rh / steps, z0, logB); }
  box(P, C, hw * 0.45, H + rh * 0.5, -0.4, hw * 0.45 + 0.6, H + rh + 0.7, 0.2, stone);                      // komín
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(C), 3));
  g.computeBoundingSphere();
  return g;
}

export class Cabins {
  constructor(wm, fire) {
    this.wm = wm; this.fire = fire; this.list = [];
  }
  // přidá chatu se středem (x, z), natočení (0 nebo π/2), y = výška podlahy
  add(x, z, y, w = 6, d = 5, rot = 0, name = '') {
    const g = cabinGeometry(w, d, this.list.length + 3);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, color: 0xffffff }));
    m.position.set(x, y, z); m.rotation.y = rot; this.wm.scene.add(m);
    const ex = rot ? d : w, ez = rot ? w : d;
    const bb = [x - ex / 2 - 0.1, y - 0.4, z - ez / 2 - 0.1, x + ex / 2 + 0.1, y + 4.6, z + ez / 2 + 0.1];
    EXTRA.push(bb);
    const cells = []; const f = this.fire;
    f.forCells(x, z, Math.hypot(ex, ez) / 2, (c) => { const cx = f.cx(c), cz = f.cz(c); if (Math.abs(cx - x) <= ex / 2 + 0.5 && Math.abs(cz - z) <= ez / 2 + 0.5) { f.fuel[c] = F_HOUSE; f.load[c] = 1; cells.push(c); } });
    const C = { x, z, y, w: ex, d: ez, mesh: m, bb, cells, st: 'ok', burn: 0, name: name || 'Chata ' + (this.list.length + 1), hit: 0 };
    this.list.push(C); return C;
  }
  get saved() { return this.list.filter((c) => c.st !== 'lost').length; }
  update(dt, T) {
    const f = this.fire; let events = [];
    const am = SHARED.amb.value;
    for (const c of this.list) {
      if (c.st === 'lost') { c.mesh.material.color.setRGB(0.06 * am, 0.055 * am, 0.05 * am); continue; }
      if (c.st === 'ok') c.mesh.material.color.setScalar(am);
      let b = 0, done = 0; for (const q of c.cells) { if (f.state[q] === S_BURN) b++; else if (f.state[q] === S_BURNT) done++; }
      if (b && c.st === 'ok') { c.st = 'fire'; events.push(['fire', c]); }
      if (c.st === 'fire') {
        c.burn = Math.min(1, c.burn + dt / 90);
        const k = (1 - c.burn * 0.92) * am + 0.25 * c.burn * (1 - am); c.mesh.material.color.setRGB(k * 1.1, k * 0.9, k * 0.8);
        if ((done > c.cells.length * 0.6 && !b) || c.burn >= 1) this.collapse(c, events);
        else if (!b && done === 0) { c.st = 'ok'; events.push(['saved', c]); }   // uhašeno (voda)
      }
    }
    return events;
  }
  collapse(c, events) {
    c.st = 'lost'; c.mesh.scale.y = 0.28; c.mesh.position.y -= 0.2; c.mesh.material.color.setRGB(0.06, 0.055, 0.05);
    const i = EXTRA.indexOf(c.bb); if (i >= 0) EXTRA.splice(i, 1);
    c.bb = [c.bb[0], c.bb[1], c.bb[2], c.bb[3], c.bb[1] + 1.1, c.bb[5]]; EXTRA.push(c.bb);
    events && events.push(['lost', c]);
  }
  // přetlak výbuchu v kPa u chaty: okna (5), střecha (35), zřícení (140)
  blast(c, P, events) {
    if (c.st === 'lost') return;
    c.hit = Math.max(c.hit, P);
    if (P > 140) { this.collapse(c, events); for (const q of c.cells) { this.fire.fuel[q] = 2; } }
  }
  dispose() { for (const c of this.list) { this.wm.scene.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh.material.dispose(); const i = EXTRA.indexOf(c.bb); if (i >= 0) EXTRA.splice(i, 1); } this.list = []; }
}
function mulberry(a) { return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
