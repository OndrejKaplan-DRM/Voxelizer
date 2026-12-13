// Kamera Dílny: volná rotace ve všech směrech kolem cíle (bez zámku u pólů, i náklon), přiblížení kolečkem k místu pod kurzorem,
// posun prostředním tlačítkem. Klávesy: šipky a WASD otáčejí, Q/E naklánějí, PageUp/PageDown (+/−) přibližují, Home vrátí pohled.
// Pravé tlačítko: tažení = otáčení, krátké klepnutí = vedlejší akce nástroje (řeší editor přes onRightClick).
import * as THREE from 'three';

const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _ax = new THREE.Vector3();

export class CamCtl {
  constructor(camera, el) {
    this.camera = camera; this.el = el;
    this.target = new THREE.Vector3(); this.dist = 10; this.rot = new THREE.Quaternion();
    this.enabled = false; this.drag = null; this.onRightClick = null;
    this.vel = { yaw: 0, pitch: 0 };   // setrvačnost po puštění myši
    // dotyk: 1 prst kreslí (v režimu ruky otáčí), 2 prsty otáčí + roztažením přibližují + kroucením naklánějí, 3 prsty posouvají
    this.touches = new Map(); this.hand = false; this.onMulti = null;
    const tdown = (e) => {
      if (e.pointerType !== 'touch' || !this.enabled) return;
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.touches.size === 2 && this.onMulti) this.onMulti();
    };
    const tmove = (e) => {
      const T = this.touches, p = T.get(e.pointerId); if (!p || !this.enabled) return;
      const pts = [...T.values()], n = pts.length;
      if (n === 1 && !this.hand) { p.x = e.clientX; p.y = e.clientY; return; }
      const mid = (a) => a.reduce((s, q) => [s[0] + q.x / a.length, s[1] + q.y / a.length], [0, 0]);
      const m0 = mid(pts), q0 = n >= 2 ? [pts[0].x - pts[1].x, pts[0].y - pts[1].y] : null;
      p.x = e.clientX; p.y = e.clientY;
      const m1 = mid(pts), q1 = n >= 2 ? [pts[0].x - pts[1].x, pts[0].y - pts[1].y] : null;
      const dx = m1[0] - m0[0], dy = m1[1] - m0[1], k = 0.006;
      if (n >= 3) { this.pan(dx, dy); return; }
      this.turn(-dx * k, -dy * k);
      if (n === 2) {
        const d0 = Math.hypot(q0[0], q0[1]), d1 = Math.hypot(q1[0], q1[1]);
        if (d0 > 10 && d1 > 10) this.zoomAt(d0 / d1, { clientX: m1[0], clientY: m1[1] });
        let da = Math.atan2(q1[1], q1[0]) - Math.atan2(q0[1], q0[0]); if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
        if (Math.abs(da) < 0.3) this.turn(0, 0, -da);
      }
    };
    const tup = (e) => { this.touches.delete(e.pointerId); };
    el.addEventListener('pointerdown', tdown); el.addEventListener('pointermove', tmove);
    addEventListener('pointerup', tup); addEventListener('pointercancel', tup);
    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled || (e.button !== 1 && e.button !== 2)) return;
      this.drag = { b: e.button, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: 0, t: performance.now() };
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* */ }
    });
    el.addEventListener('pointermove', (e) => {
      const d = this.drag; if (!d) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y; d.x = e.clientX; d.y = e.clientY; d.lm = performance.now();
      d.moved = Math.max(d.moved, Math.hypot(e.clientX - d.x0, e.clientY - d.y0));
      if (d.moved < 4) return;   // malý pohyb = klepnutí
      if (d.b === 2) { const k = 0.006; this.turn(-dx * k, -dy * k); this.vel.yaw = -dx * k; this.vel.pitch = -dy * k; }
      else this.pan(dx, dy);
    });
    const up = (e) => {
      const d = this.drag; if (!d || e.button !== d.b) return;
      this.drag = null;
      if (performance.now() - (d.lm || 0) > 80) { this.vel.yaw = 0; this.vel.pitch = 0; }
      if (d.b === 2 && d.moved < 4 && this.onRightClick) this.onRightClick(e);
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', () => { this.drag = null; });
    el.addEventListener('wheel', (e) => { if (!this.enabled) return; e.preventDefault(); this.zoomAt(e.deltaY > 0 ? 1.15 : 1 / 1.15, e); }, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  set(target, dist, yaw = 0.7, pitch = -0.45) {
    this.target.copy(target); this.dist = dist;
    this.rot.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
    this.home = { t: target.clone(), d: dist, r: this.rot.clone() };
    this.apply();
  }
  reset() { if (!this.home) return; this.target.copy(this.home.t); this.dist = this.home.d; this.rot.copy(this.home.r); this.apply(); }
  // otočení kolem os kamery: yaw kolem svislé osy obrazovky, pitch kolem vodorovné, roll kolem osy pohledu – bez omezení
  turn(yaw, pitch, roll = 0) {
    if (yaw) { _ax.set(0, 1, 0).applyQuaternion(this.rot); _q.setFromAxisAngle(_ax, yaw); this.rot.premultiply(_q); }
    if (pitch) { _ax.set(1, 0, 0).applyQuaternion(this.rot); _q.setFromAxisAngle(_ax, pitch); this.rot.premultiply(_q); }
    if (roll) { _ax.set(0, 0, 1).applyQuaternion(this.rot); _q.setFromAxisAngle(_ax, roll); this.rot.premultiply(_q); }
    this.rot.normalize(); this.apply();
  }
  pan(dx, dy) {
    const k = this.dist * 0.0016;
    _v.set(-dx * k, dy * k, 0).applyQuaternion(this.rot); this.target.add(_v); this.apply();
  }
  // přiblížení k bodu pod kurzorem
  zoomAt(f, e) {
    const nd = Math.min(400, Math.max(0.15, this.dist * f));
    if (e && this.el) {
      const r = this.el.getBoundingClientRect();
      const m = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      const ray = new THREE.Raycaster(); ray.setFromCamera(m, this.camera);
      const p = ray.ray.at(this.dist, new THREE.Vector3());   // bod v rovině cíle
      this.target.lerp(p, 1 - nd / this.dist);
    }
    this.dist = nd; this.apply();
  }
  focus(p, dist) { this.target.copy(p); if (dist) this.dist = dist; this.apply(); }
  apply() {
    _v.set(0, 0, this.dist).applyQuaternion(this.rot);
    this.camera.position.copy(this.target).add(_v);
    this.camera.quaternion.copy(this.rot);
    this.camera.near = Math.max(0.01, this.dist * 0.01); this.camera.far = Math.max(200, this.dist * 20); this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }
  // klávesy (volá editor každý snímek); key(akce) → je akce držená (viz ui/keymap.js)
  update(dt, key, blocked) {
    if (!this.enabled) return;
    const sp = 1.8 * dt;
    if (!blocked) {
      let y = 0, p = 0, r = 0, z = 0;
      if (key('cLeft')) y += sp; if (key('cRight')) y -= sp;
      if (key('cUp')) p += sp; if (key('cDown')) p -= sp;
      if (key('cRollL')) r += sp; if (key('cRollR')) r -= sp;
      if (key('cIn')) z -= 1; if (key('cOut')) z += 1;
      if (y || p || r) this.turn(y, p, r);
      if (z) this.zoomAt(Math.pow(1.9, z * dt));
    }
    if (!this.drag && (Math.abs(this.vel.yaw) + Math.abs(this.vel.pitch) > 1e-4)) {
      this.turn(this.vel.yaw * 0.5, this.vel.pitch * 0.5); const k = Math.pow(0.001, dt); this.vel.yaw *= k; this.vel.pitch *= k;
    }
  }
}
