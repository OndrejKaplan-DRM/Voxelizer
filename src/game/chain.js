// Řetězová reakce (0.9.0): hlavolam z výbuchů na skutečné fyzice náloží (tnt.js).
// Na louce leží nálože, zelená je startovní. Máš pár náloží „relé“ (pravé tlačítko s TNT v ruce) – polož je tak,
// aby se řetěz dostal ke všem. Pravidla jsou fyzika, ne skript:
//   • přenos detonace do 0,6·W^⅓ (plný kruh) – jistý,
//   • v ohnivé kouli (čárkovaný kruh) nálož chytne a hoří; v detonaci přejde jen někdy (30–50 %, TNT hoří i bez výbuchu),
//   • tlaková vlna nad 20 kPa nálož odhodí – špatně položené relé řetěz rozmetá dřív, než k němu dojde.
// Odpal: G (rozbuška) – jen z bezpečné vzdálenosti. Hodnocení: hvězdy za podíl odpálených, bonus za ušetřená relé.
import * as THREE from 'three';
import { blastInfo, rng } from '../fx/blast.js';
import { heightAt, waterAt } from '../world/gen.js';
import { BOOST } from '../play/tnt.js';

const $ = (s) => document.querySelector(s);
const COL = { start: 0x3cff6a, target: 0xffa030, relay: 0x46d8ff };
export class ChainGame {
  constructor(wm, level = 1) {
    this.wm = wm; this.level = level; this.items = []; this.rings = []; this.st = 'lay'; this.t = 0; this.quietT = 0;
    this.best = (wm.app.settings.chainBest || {});
    this.layout();
  }
  ground(x, z) { const a = this.wm.animals; const g = a ? a.groundAt(x, z, 200) : null; return g != null ? g : heightAt(this.wm.type, this.wm.seed, x, z); }
  dry(x, z) { const w = this.wm; return heightAt(w.type, w.seed, x, z) > waterAt(w.type, w.seed, x, z) + 0.3; }
  // rozložení úrovně ze semínka: náhodná procházka od startu, kroky v dosahu přenosu i mezery na relé, od 2. úrovně větve a bedny 400 kg
  layout() {
    const w = this.wm, pl = w.player, R = rng((w.seed * 31 + this.level * 977) >>> 0), r = () => R();
    const kg0 = 50, rs = blastInfo(kg0 * BOOST, 1).sympathetic;
    // louka: nejbližší místo před hráčem, kde je suchý kruh 30 m (spirála do 400 m)
    let ox = pl.p.x - Math.sin(pl.yaw) * 14, oz = pl.p.z - Math.cos(pl.yaw) * 14;
    const okSite = (x, z) => { if (!this.dry(x, z)) return false; for (let k = 0; k < 8; k++) { const q = k / 8 * 6.283; if (!this.dry(x + Math.cos(q) * 30, z + Math.sin(q) * 30)) return false; } return true; };
    search: for (let rr = 0; rr < 400; rr += 12) for (let q = 0, m = Math.max(1, Math.round(rr / 6)); q < m; q++) { const qa = q / m * 6.283, x = ox + Math.cos(qa) * rr, z = oz + Math.sin(qa) * rr; if (okSite(x, z)) { ox = x; oz = z; break search; } }
    if (Math.hypot(ox - pl.p.x, oz - pl.p.z) > 40) { const a0 = Math.atan2(pl.p.x - ox, pl.p.z - oz); pl.spawnAt(ox + Math.sin(a0) * 16, oz + Math.cos(a0) * 16); }   // hráč k louce
    const n = Math.min(18, 5 + this.level * 2), gaps = Math.min(6, 1 + Math.floor(this.level * 0.8)), pts = [{ x: ox, z: oz, kg: kg0, kind: 'start' }];
    let a = pl.yaw + Math.PI + (r() - 0.5), gapLeft = gaps, x = ox, z = oz;
    const gapAt = new Set(); while (gapAt.size < gaps) gapAt.add(1 + Math.floor(r() * (n - 1)));
    for (let i = 1; i <= n; i++) {
      const big = this.level >= 2 && r() < 0.18, kg = big ? 400 : 50;
      const gap = gapAt.has(i);
      const d = gap ? rs * (1.55 + r() * 0.35) : rs * (0.55 + r() * 0.3);   // mezera: relé doprostřed stačí (0,78–0,95 přenosu)
      a += (r() - 0.5) * 1.1; if (this.level >= 3 && r() < 0.2) a += (r() < 0.5 ? -1 : 1) * 1.4;   // větev
      let nx = x + Math.sin(a) * d, nz = z + Math.cos(a) * d;
      for (let k = 0; k < 8 && !this.dry(nx, nz); k++) { a += 0.6; nx = x + Math.sin(a) * d; nz = z + Math.cos(a) * d; }
      if (!this.dry(nx, nz)) continue;
      x = nx; z = nz; pts.push({ x, z, kg, kind: 'target', gap }); if (gap) gapLeft--;
    }
    this.relays = gaps + (this.level === 1 ? 1 : 0); this.relays0 = this.relays;
    for (const q of pts) this.add(q.x, q.z, q.kg, q.kind);
    this.total = this.items.filter((c) => c.kind === 'target').length;
    this.hud(`Řetězová reakce – úroveň ${this.level}. Odpal všech ${this.total} náloží. Relé (pravé tlačítko s TNT): ${this.relays}. Plný kruh = jistý přenos, čárkovaný = ohnivá koule (chytne, vybuchne jen někdy), mezi nimi vlna nálož odhodí. P = plán z výšky. Ustup aspoň 40 m a stiskni G.`);
    w.app.toast(`Řetězová reakce: úroveň ${this.level} – ${this.total} náloží, ${this.relays} relé.`);
  }
  add(x, z, kg, kind) {
    const w = this.wm, y = this.ground(x, z), c = w.blasts.place(x, y, z, kg, 1e9, Math.random() * 6.28, true);
    c.st = 'dud'; c.locked = true; c.puz = kind; if (c.led) { c.led.visible = kind === 'start'; c.led.material.color.setHex(0x30ff60); }
    c.kind = kind; this.items.push(c); this.ring(c); return c;
  }
  ring(c) {
    const I = blastInfo((c.kg) * BOOST, 1), g = new THREE.Group();
    // kruhy jako značení na zemi (vidět i přes trávu a terén – plánovací pomůcka) + maják nad náloží
    const mat = (op) => new THREE.MeshBasicMaterial({ color: COL[c.kind], transparent: true, opacity: op, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(I.sympathetic - 0.25, I.sympathetic, 72), mat(0.8)); ring.rotation.x = -Math.PI / 2; g.add(ring);
    const fr = I.fireball.R; for (let i = 0; i < 28; i++) { const s = new THREE.Mesh(new THREE.RingGeometry(fr - 0.16, fr, 4, 1, (i / 28) * Math.PI * 2, Math.PI / 36), mat(0.5)); s.rotation.x = -Math.PI / 2; g.add(s); }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 5), mat(0.9)); pole.position.y = 1.1; g.add(pole);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 8), mat(1)); head.position.y = 2.4; g.add(head);
    g.traverse((o) => { o.renderOrder = 6; });
    g.position.set(c.x, c.y + 0.06, c.z); this.wm.scene.add(g); this.rings.push([c, g]);
  }
  // hráč položil TNT: v hlavolamu z ní je relé (bez šňůry, vybuchne jen řetězem)
  placed(x, y, z, kg) {
    if (this.st !== 'lay') { this.wm.app.toast('Řetěz už běží.'); return true; }
    if (this.relays <= 0) { this.wm.app.toast('Došla relé. Odpal (G), nebo začni znovu (Backspace).'); return true; }
    this.relays--; this.add(x, z, kg, 'relay'); this.hud(`Relé položeno (${kg} kg). Zbývá ${this.relays}. Ustup aspoň 40 m a stiskni G.`); return true;
  }
  start() {
    const w = this.wm, pl = w.player.p; if (this.st !== 'lay') return;
    const s = this.items.find((c) => c.kind === 'start');
    const near = Math.min(...this.items.filter((c) => w.blasts.charges.includes(c)).map((c) => Math.hypot(c.x - pl.x, c.z - pl.z)));
    const safe = 9 * Math.cbrt(50 * BOOST);   // ~70 m od soudku: přetlak pod ~10 kPa (bubínky v pořádku)
    if (near < 40) { w.app.toast(`Moc blízko (${Math.round(near)} m)! Ustup aspoň 40 m – bezpečně ${Math.round(safe)} m.`); return; }
    this.st = 'run'; this.t = 0; w.blasts.charges.splice(w.blasts.charges.indexOf(s), 1); w.blasts.detonate(s);
    this.hud('Řetěz běží…');
  }
  update(dt) {
    const w = this.wm, B = w.blasts; this.t += dt;
    for (const [c, g] of this.rings) { const alive = B.charges.includes(c); g.visible = alive && c.st !== 'fly'; if (alive) g.position.set(c.x, c.y + 0.06, c.z); }
    if (this.st !== 'run') return;
    // konec: žádná nálož nehoří ani neletí a 3 s nic nevybuchlo (kouř a krátery doznívají dál)
    const nb = this.items.filter((c) => c.boomed).length; if (nb !== this.nb) { this.nb = nb; this.quietT = 0; }
    const busy = B.charges.some((c) => c.puz && (c.st === 'burn' || c.st === 'fly' || c.st === 'queued'));
    this.quietT = busy ? 0 : this.quietT + dt;
    if (this.quietT > 3 || this.t > 90) this.finish();
  }
  finish() {
    const w = this.wm, B = w.blasts; this.st = 'end';
    const T = this.items.filter((c) => c.kind === 'target'), boom = T.filter((c) => c.boomed).length, thrown = T.filter((c) => c.thrown && !c.boomed).length, burnt = T.filter((c) => c.burnt && !c.boomed).length;
    const f = boom / Math.max(1, T.length), stars = f >= 0.999 ? 3 : f >= 0.7 ? 2 : f >= 0.4 ? 1 : 0, spare = this.relays;
    const score = Math.round(1000 * f + (stars === 3 ? 150 * spare : 0));
    const b = this.best[this.level] || 0; if (score > b) { this.best[this.level] = score; w.app.settings.chainBest = this.best; w.app.saveSettings && w.app.saveSettings(); }
    this.result = { boom, total: T.length, thrown, burnt, stars, spare, score };
    this.hud(`${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}  Odpáleno ${boom} z ${T.length}` + (thrown ? `, ${thrown} odhodila vlna` : '') + (burnt ? `, ${burnt} jen vyhořelo` : '') + `. Body ${score}${score > b ? ' (nový rekord)' : ''}. Enter = další úroveň, Backspace = znovu, P = prohlédnout krátery z výšky.`);
  }
  clear() {
    const w = this.wm, B = w.blasts;
    for (const c of this.items) { const i = B.charges.indexOf(c); if (i >= 0) { B.charges.splice(i, 1); w.scene.remove(c.mesh); if (c.line) w.scene.remove(c.line); } }
    for (const [, g] of this.rings) { w.scene.remove(g); g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
    this.items = []; this.rings = [];
  }
  next(d = 1) {
    const w = this.wm, lv = Math.max(1, this.level + d); this.clear();
    if (d) { const pl = w.player; pl.p.x -= Math.sin(pl.yaw) * 90; pl.p.z -= Math.cos(pl.yaw) * 90; pl.spawnAt(pl.p.x, pl.p.z); }   // nová louka (staré krátery zůstanou za tebou)
    this.level = lv; this.st = 'lay'; this.t = 0; this.quietT = 0; this.layout();
  }
  hud(t) { const e = $('#chainHud'); if (e) { e.textContent = t; e.classList.add('show'); } }
  dispose() { this.clear(); const e = $('#chainHud'); if (e) e.classList.remove('show'); }
}
