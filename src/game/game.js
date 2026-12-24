// Ohnivá linie – lesní požár, proti kterému se bojuje výbuchy. Řídí misi nad Světem (WorldMode):
// palivová mapa z generátoru (worker) → FireSim → grafika požáru, chaty, počasí podle misí (vítr, vlhkost, blesky, déšť),
// nástroje (dálkové nálože 50 / 400 kg, vodní vak, zápalník protiohně, rozbuška), předpověď, teplo na hráče a zvířata,
// skóre a hvězdy. Fyzika výbuchu zůstává z src/fx/blast.js: pás bez paliva = kráter + souvislý výhoz,
// sfouknutí plamenů nad 35 kPa, rozmetání paliva nad 70 kPa, koruny pryč nad 50 kPa.
import * as THREE from 'three';
import { FireSim, S_BURN, S_BURNT, F_NONE } from './fire.js';
import { FireGfx } from './firegfx.js';
import { Cabins } from './cabins.js';
import { blastInfo, rangeAt, overpressure } from '../fx/blast.js';
import { BOOST } from '../play/tnt.js';
import { WIND } from '../render/smoke.js';
import { SHARED } from '../render/voxmat.js';
import { VS } from '../core/const.js';
import { heightAt, waterAt, WORLDS } from '../world/gen.js';
const SEA = WORLDS.krajina.sea;
import { IN } from '../ui/input.js';
import { act, actHit } from '../ui/keymap.js';
import { sfx } from '../audio/audio.js';
import { FireAudio } from '../audio/firesnd.js';

export const GTOOLS = {
  tnt50: { icon: '🧨', name: 'TNT 50 kg (dálková)', kg: 50 },
  tnt400: { icon: '📦', name: 'TNT 400 kg (dálková)', kg: 400 },
  water: { icon: '💧', name: 'Vodní vak (1 m³ + náložka)', kg: 'water' },
  torch: { icon: '🔥', name: 'Zápalník – protioheň (podrž pravé)' },
  det: { icon: '📡', name: 'Rozbuška (G) – odpálí všechny dálkové nálože' },
};
const N = 320;

export class Game {
  constructor(wm, M) {
    this.wm = wm; this.M = M; this.st = 'load'; this.T = 0; this.showFc = true; this.fcT = 0; this.hudT = 0; this.mapT = 0;
    const x0 = M.cx - N / 2, z0 = M.cz - N / 2;
    this.fire = new FireSim({ n: N, cell: 1, x0, z0, seed: hashStr(M.id + ':' + (M.salt || 0)) });
    this.rnd = this.fire.rand;
    this.stock = { 50: M.stock[50], 400: M.stock[400], water: M.stock.water };
    this.used = { 50: 0, 400: 0, water: 0 };
    this.cabins = new Cabins(wm, this.fire);
    this.ignQ = (M.ignite || []).map(([dx, dz, t, r]) => ({ x: M.cx + dx, z: M.cz + dz, t, r }));
    this.lightT = M.lightning ? M.lightning.first : 1e9;
    this.windI = -1; this.deaths = 0; this.msgs = []; this.result = null; this.torchT = 0; this.detArm = 0;
    this.animals0 = 0; this.rainT = -1; this.calm = 0;
    wm.slots = [{ k: 'game', id: 'tnt50' }, { k: 'game', id: 'tnt400' }, { k: 'game', id: 'water' }, { k: 'game', id: 'torch' }, { k: 'game', id: 'det' }];
    wm.sel = 0;
    wm.blasts.onDetonate = (e, c) => this.onBlast(e, c);
    wm.blasts.onWater = (c) => this.onWaterBag(c);
    wm.sky.t = M.time; wm.sky.speed = 1;
    // kruh bezpečí kolem místa, kam míříš (smrtelný přetlak 300 kPa a zranění plic 70 kPa)
    const ring = (col) => { const g = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 65 }, (_, i) => new THREE.Vector3(Math.cos(i / 64 * 6.2832), 0, Math.sin(i / 64 * 6.2832)))); return new THREE.Line(g, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.85, depthTest: false })); };
    this.ringA = ring(0xff3020); this.ringB = ring(0xffc040); this.ringA.renderOrder = this.ringB.renderOrder = 20;
    this.ringA.visible = this.ringB.visible = false; wm.scene.add(this.ringA, this.ringB);
    wm.app.pool.run({ t: 'fuel', world: wm.type, seed: wm.seed, x0, z0, n: N, cell: 1 }, null, (d) => this.onFuel(d.r));
    this.audio = new FireAudio();
  }
  onFuel(r) {
    const f = this.fire, M = this.M, wm = this.wm;
    f.setTerrain(r.elev, r.fuel); f.setTrees(r.trees);
    // chaty: nejrovnější místo bez stromů do 14 m od zadaného bodu
    for (const [dx, dz] of M.cabins) {
      let best = null;
      for (let k = 0; k < 900; k++) {
        if (k === 120 && best && best.s < 1.2) break;
        const a = k * 2.399, rr = Math.sqrt(k) * 1.3, x = M.cx + dx + Math.cos(a) * rr, z = M.cz + dz + Math.sin(a) * rr;
        let lo = 1e9, hi = -1e9, ok = true;
        for (let j = -3; j <= 3 && ok; j++) for (let i = -4; i <= 4; i++) { const c = f.idx(x + i, z + j); if (c < 0 || !f.fuel[c]) { ok = false; break; } const h = f.elev[c]; lo = Math.min(lo, h); hi = Math.max(hi, h); }
        if (!ok || this.cabins.list.some((q) => Math.hypot(q.x - x, q.z - z) < 11)) continue;
        if (f.treesNear(x, z, 6.5, []).length) continue;
        const s = hi - lo; if (!best || s < best.s) best = { x, z, y: (lo + hi) / 2 + 0.05, s };
        if (s < 0.35) break;
      }
      if (best) this.cabins.add(+best.x.toFixed(2), +best.z.toFixed(2), best.y, 6, 5, (this.cabins.list.length % 2) * Math.PI / 2);
    }
    this.gfx = new FireGfx(wm, f);
    this.applyWeather(0, true);
    // zvířata v území: stáda srnců, zajíci, divočáci, lišky
    const A = wm.animals; A.noAuto = true; A.list.length = 0;
    const spots = [['srnec', 4], ['srnec', 4], ['zajic', 1], ['zajic', 1], ['zajic', 1], ['divocak', 3], ['liska', 1], ['srnec', 3], ['zajic', 1]];
    for (const [k, n] of spots) {
      for (let tries = 0; tries < 20; tries++) {
        const x = M.cx + (this.rnd() - 0.5) * N * 0.8, z = M.cz + (this.rnd() - 0.5) * N * 0.8, c = f.idx(x, z);
        if (c < 0 || !f.fuel[c] || this.cabins.list.some((q) => Math.hypot(q.x - x, q.z - z) < 15)) continue;
        for (let i = 0; i < n; i++) { const ax = x + (this.rnd() - 0.5) * 6, az = z + (this.rnd() - 0.5) * 6, ci = f.idx(ax, az); if (ci >= 0) A.add(k, ax, f.elev[ci] + 0.02, az, 1000 + tries, 1); }
        break;
      }
    }
    for (const a of A.list) a.init = true;
    this.animals0 = A.list.filter((a) => !a.s.bird && !a.dead).length;
    this.st = 'brief';
    if (!wm.prewarm) this.activate();
  }
  // svět mise je aktivní (po předehřátí nebo hned): brífink
  activate() { if (this.st === 'brief' && this.wm.app.ui.fireBrief) this.wm.app.ui.fireBrief(this); else if (this.st === 'load') this.wantBrief = true; }
  get ready() { return this.st !== 'load' && this.wm.spawned; }
  start() {
    if (this.st !== 'brief') return;
    this.st = 'play'; this.T = 0; this.say('Mise začala. Vítr ' + this.windText(), 4);
    this.audio.start();
  }
  // --- počasí ---
  windAt(T) { const W = this.M.wind; let k = 0; for (let i = 0; i < W.length; i++) if (T >= W[i][0]) k = i; return k; }
  moistNow() {
    const night = SHARED.night.value;
    return this.M.M + night * 3 + (this.rainT >= 0 ? Math.min(40, (this.T - this.rainT) * 6) : 0);
  }
  applyWeather(T, force) {
    const k = this.windAt(T), [, dir, U] = this.M.wind[k];
    if (k !== this.windI || force) {
      const first = this.windI < 0; this.windI = k;
      this.fire.setWeather(dir / 57.2958, U, this.moistNow());
      if (!first) { this.say('Pozor: vítr se stáčí – ' + this.windText() + '. Předpověď se přepočítává.', 5); sfx('amb.gust', null, { vol: 0.8 }); }
    }
    // vlhkost se mění pozvolna (noc, déšť): přeplánovat po ~1 % změny
    const m = this.moistNow(); if (Math.abs(m - this.fire.baseM) > 1) this.fire.setWeather(Math.atan2(this.fire.windZ, this.fire.windX), this.fire.U, m);
  }
  windText() { const f = this.fire, a = (Math.atan2(f.windZ, f.windX) * 57.3 + 360) % 360; const D = ['východ', 'jihovýchod', 'jih', 'jihozápad', 'západ', 'severozápad', 'sever', 'severovýchod']; return `${f.U.toFixed(1)} m/s na ${D[Math.round(a / 45) % 8]}`; }
  // --- hlavní krok (volá WorldMode.update) ---
  update(dt, paused) {
    const wm = this.wm, f = this.fire;
    if (this.st === 'load' || !this.gfx) return;
    const playing = (this.st === 'play' || this.st === 'rain') && !paused;
    if (playing) this.T += dt;
    const T = this.T;
    // vítr pro kouř a obláčky: průměr mise + nárazy
    const g = 1 + 0.25 * Math.sin(wm.t * 0.4) + 0.12 * Math.sin(wm.t * 1.7 + 1);
    WIND.x = f.windX * f.U * g; WIND.z = f.windZ * f.U * g;
    if (playing) {
      this.applyWeather(T);
      for (const q of this.ignQ) if (!q.done && T >= q.t) {
        q.done = true;
        // zapálení na nejbližším palivu do 40 m (bod mise může padnout do vody nebo na skálu)
        let x = q.x, z = q.z, c0 = f.idx(x, z);
        if (c0 < 0 || !f.fuel[c0]) { let bd = 1e9; f.forCells(q.x, q.z, 40, (c, d) => { if (d < bd && f.fuel[c] && f.state[c] === 0) { bd = d; x = f.cx(c); z = f.cz(c); } }); }
        f.ignite(x, z, T, q.r); this.strike(x, z, q.t === 0);
      }
      if (this.M.lightning && T >= this.lightT && this.st === 'play') {
        this.lightT = T + this.M.lightning.every * (0.6 + this.rnd() * 0.8);
        // blesk do lesa daleko od hráče a chat
        for (let k = 0; k < 30; k++) {
          const t = f.trees[Math.floor(this.rnd() * f.trees.length)]; if (!t || t.st) continue;
          if (Math.hypot(t.x - wm.player.p.x, t.z - wm.player.p.z) < 60 || this.cabins.list.some((c) => Math.hypot(c.x - t.x, c.z - t.z) < 40)) continue;
          f.ignite(t.x, t.z, T, 1.5); f.scheduleTree(f.trees.indexOf(t), T + 0.5); this.strike(t.x, t.z, false); break;
        }
      }
      f.step(T);
      for (const [e, k] of f.events) if (e === 'torch' && this.rnd() < 0.3) { const t = f.trees[k]; sfx('amb.creak', { x: t.x, y: t.y + 5, z: t.z }, { vol: 0.5, rate: 0.6 }); }
      f.events.length = 0;
      for (const [e, c] of this.cabins.update(dt, T)) {
        if (e === 'fire') { this.say(`${c.name} hoří!`, 4, true); sfx('amb.creak', { x: c.x, y: c.y, z: c.z }, { vol: 0.9 }); }
        else if (e === 'lost') this.say(`${c.name} shořela.`, 4, true);
        else if (e === 'saved') this.say(`${c.name} uhašena.`, 3);
      }
      this.heat(dt);
      this.animalsFire(dt);
      // konec: déšť, prohra, uhašeno
      if (this.st === 'play' && T >= this.M.rain) { this.st = 'rain'; this.rainT = T; f.rain(45); this.say('Přichází déšť. Požár slábne.', 5); this.audio.rain(true); }
      if (this.st === 'rain' && T - this.rainT > 9) this.finish(true);
      if (this.st === 'play' && this.cabins.list.length && this.cabins.saved === 0) this.finish(false, 'Všechny chaty shořely.');
      if (wm.player.dead && !this.wasDead) { this.deaths++; this.say('Zahynul jsi. Klikni pro návrat na stanoviště (−300 bodů).', 6, true); }
      this.wasDead = wm.player.dead;
      // uhašeno: nic nehoří, nic nedoutná, žádné žhavé částice ve vzduchu – 12 s v kuse (budoucí vznícení přicházejí jen z nich)
      const quiet = T > 20 && f.stats.burning === 0 && f.stats.torching === 0 && f.embers.length === 0 && !this.ignQ.some((q) => !q.done) && !this.M.lightning;
      this.calm = quiet ? this.calm + dt : 0;
      if (this.st === 'play' && this.calm > 12) this.finish(true, 'Požár je pod kontrolou – uhašeno před deštěm.');
    }
    this.gfx.update(dt, wm.camera.position);
    // předpověď: po 3 s nebo po změně (dávky 1,5 ms)
    this.fcT -= dt;
    if (f.fc && !f.fc.done) { if (f.forecastStep(1.5)) this.gfx.setForecast(f.fc); }
    else if (this.fcT <= 0 || (f.fc && f.fc.stale)) { this.fcT = 3; f.forecastStart(240); }
    this.audio.update(dt, this.soundLevels());
    // rozhraní
    this.hudT -= dt; if (this.hudT <= 0) { this.hudT = 0.2; wm.app.ui.fireHud && wm.app.ui.fireHud(this); }
    this.mapT -= dt; if (this.mapT <= 0) { this.mapT = 0.5; wm.app.ui.fireMap && wm.app.ui.fireMap(this); }
  }
  strike(x, z, quiet) {
    const wm = this.wm, c = this.fire.idx(x, z), y = c >= 0 ? this.fire.elev[c] : 30;
    if (!quiet) { wm.blasts.flash = Math.max(wm.blasts.flash, 2.2); SHARED.flashP.value.set(x, y + 40, z); SHARED.flashR.value = 220; }
    const d = Math.hypot(x - wm.player.p.x, z - wm.player.p.z);
    sfx(d < 120 ? 'explo.near' : 'explo.far', { x, y: y + 20, z }, { vol: quiet ? 0.3 : 0.8, delay: d / 343, rate: 0.45 });
  }
  // teplo: nad ~0,6 zranění; ve spáleništi a ve vodě nic
  // návrat po smrti: start mise nebo bezpečnější místo poblíž (nehoří, nejmíň žáru, spáleniště = „černá je bezpečná“, ne voda)
  respawn() {
    const wm = this.wm, f = this.fire, p = wm.player.p, M = this.M;
    const C = [[M.cx + M.spawn[0], M.cz + M.spawn[1]]];
    for (let k = 0; k < 24; k++) { const a = k * Math.PI / 12, r = 25 + (k % 3) * 20; C.push([p.x + Math.sin(a) * r, p.z + Math.cos(a) * r]); }
    let best = C[0], bs = -1e9;
    C.forEach(([x, z], i) => {
      const c = f.idx(x, z); if (c < 0) return;
      const y = heightAt(wm.type, wm.seed, x, z); if (y < Math.max(SEA, waterAt(wm.type, wm.seed, x, z)) + 0.3) return;
      const s = -f.heatAt(x, z, 12) * 10 - (f.state[c] === S_BURN ? 20 : 0) + (f.state[c] === S_BURNT || !f.fuel[c] ? 3 : 0) + (i === 0 ? 2 : 0);
      if (s > bs) { bs = s; best = [x, z]; }
    });
    wm.respawnAt(best[0], best[1]); this.safeT = wm.t + 4;
    this.say('Zpátky na stanovišti. Pozor na žár – 4 s jsi chráněný.', 4);
  }
  heat(dt) {
    const wm = this.wm, p = wm.player.p, f = this.fire;
    if (wm.player.dead || wm.t < (this.safeT || 0)) { this.hot = 0; return; }
    const c = f.idx(p.x, p.z), above = c >= 0 ? p.y - f.elev[c] : 99;
    if (wm.player.inWater || above > 6) { this.hot = 0; return; }
    const h = f.heatAt(p.x, p.z, 7) * Math.max(0, 1 - above / 6); this.hot = h;
    if (h > 0.6) wm.hurt((h - 0.6) * 22 * dt, 'oheň');
    if (h > 0.45 && (!this.hotT || wm.t - this.hotT > 6)) { this.hotT = wm.t; this.say('Horko! Ustup do spáleniště nebo od plamenů.', 3, true); }
  }
  // zvířata: utíkají od ohně (podnět strachu s polohou nejbližšího žáru), v plamenech hynou
  animalsFire(dt) {
    const f = this.fire;
    for (const a of this.wm.animals.list) {
      if (a.dead || a.s.bird) continue;
      const c = f.idx(a.x, a.z); if (c < 0) continue;
      if (f.state[c] === S_BURN && f.intensity(c) > 0.35 && this.rnd() < dt * 1.5) { this.wm.animals.kill(a, 0, 0); a.burnt = true; continue; }
      if ((a._fireT = (a._fireT || 0) - dt) > 0) continue;
      a._fireT = 0.5 + this.rnd() * 0.3;
      // nejbližší hořící buňka do 30 m (řídké vzorkování)
      let best = 1e9, bx = 0, bz = 0;
      f.forCells(a.x, a.z, 30, (q, d) => { if (d < best && (q & 3) === 0 && f.state[q] === S_BURN) { best = d; bx = f.cx(q); bz = f.cz(q); } });
      if (best < 30) { a.fear = 1; a.threat = { x: bx, z: bz, t: 6 }; a.tired = 0; }
    }
  }
  soundLevels() {
    const f = this.fire, p = this.wm.player.p;
    let near = 0; if (this.st !== 'load') near = f.heatAt(p.x, p.z, 22);
    const danger = this.cabins.list.reduce((m, c) => { if (c.st !== 'ok') return Math.max(m, c.st === 'fire' ? 1 : 0); const q = f.idx(c.x, c.z); const A = f.fc && f.fc.done ? f.fc.A[q] - f.fc.T0 : 1e9; return Math.max(m, A < 120 ? 1 - A / 120 : 0); }, 0);
    return { near: Math.min(1, near * 0.7), burning: f.stats.burning, danger, rain: this.st === 'rain', playing: this.st === 'play' || this.st === 'rain' };
  }
  say(t, sec = 3, warn = false) { this.wm.app.toast((warn ? '⚠ ' : '') + t); }
  // --- vstup (WorldMode.update, když je hra zamčená a hráč žije); h = cíl paprsku ve voxelech L0 ---
  input(h, dt) {
    const wm = this.wm, it = wm.slots[wm.sel] || {}, id = it.id;
    if (wm.player.dead) return;
    if (actHit('forecast')) { this.showFc = !this.showFc; this.say(this.showFc ? 'Předpověď požáru zapnuta (čáry po 30 s)' : 'Předpověď vypnuta'); }
    if (actHit('detonate')) this.detonate();
    for (let i = 0; i < 5; i++) if (actHit('slot' + (i + 1))) wm.sel = i;
    if (actHit('tTnt')) wm.sel = (wm.sel + 1) % wm.slots.length;     // dotyk (🧨) a X: další nástroj
    if (IN.wheel && !IN.wheelMod) wm.sel = (wm.sel + IN.wheel + wm.slots.length) % wm.slots.length;
    const pt = h ? new THREE.Vector3((h.x + 0.5) * VS, (h.y + 1) * VS, (h.z + 0.5) * VS) : null;
    // kruh bezpečí
    const kg = id === 'tnt50' ? 50 : id === 'tnt400' ? 400 : 0;
    if (pt && kg) { const W = kg * BOOST, rA = rangeAt(300, W), rB = rangeAt(70, W); this.ringA.visible = this.ringB.visible = true; this.ringA.position.copy(pt).y += 0.15; this.ringB.position.copy(pt).y += 0.15; this.ringA.scale.setScalar(rA); this.ringB.scale.setScalar(rB); }
    else this.ringA.visible = this.ringB.visible = false;
    if (this.st !== 'play' && this.st !== 'brief') return;
    if (IN.clicked[2] && pt) {
      if (kg || id === 'water') {
        const key = kg || 'water';
        if (this.stock[key] <= 0) this.say('Došly ' + (key === 'water' ? 'vodní vaky' : `nálože ${kg} kg`) + '.', 2, true);
        else {
          this.stock[key]--; this.used[key]++; wm.blasts.place(pt.x, pt.y, pt.z, key, 1e9, wm.player.yaw, true);
          const rH = kg ? rangeAt(140, kg * BOOST) : 0, nearC = kg ? this.cabins.list.find((c) => c.st !== 'lost' && Math.hypot(c.x - pt.x, c.z - pt.z) < rH) : null;
          if (nearC) this.say(`Pozor: ${nearC.name} je ${Math.round(Math.hypot(nearC.x - pt.x, nearC.z - pt.z))} m od nálože – výbuch ji do ~${Math.round(rH)} m rozmetá.`, 4, true);
          else this.say(key === 'water' ? 'Vodní vak položen. Odpal rozbuškou (G).' : `Nálož ${kg} kg připravena (${wm.blasts.charges.filter((c) => c.remote && c.st === 'fuse').length} čeká). Odejdi a odpal (G).`, 2);
        }
      } else if (id === 'det') this.detonate();
    }
    if (id === 'torch' && IN.mouse[2] && pt && this.st === 'play') {
      this.torchT -= dt;
      if (this.torchT <= 0 && pt.distanceTo(wm.player.p) < 6) { this.torchT = 0.12; if (this.fire.ignite(pt.x, pt.z, this.T, 0.7)) wm.parts.burst(pt.x, pt.y + 0.1, pt.z, 6, 0xffa040, 1.5, 0.5, 0.03, -0.2); }
    }
  }
  // rozbuška: když je hráč ve smrtelném dosahu některé nálože, napřed varovat (druhý stisk do 2 s odpálí)
  detonate() {
    const wm = this.wm, p = wm.player.p, L = wm.blasts.charges.filter((c) => c.remote && c.st === 'fuse');
    if (!L.length) { this.say('Žádná dálková nálož nečeká.'); return; }
    const close = L.find((c) => c.kg !== 'water' && Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z) < rangeAt(70, c.kg * BOOST));
    if (close && wm.t - this.detArm > 2) { this.detArm = wm.t; this.say(`Jsi ${Math.round(Math.hypot(close.x - p.x, close.z - p.z))} m od nálože – smrtelný dosah je ~${Math.round(rangeAt(70, close.kg * BOOST))} m. Znovu G = odpálit i tak.`, 3, true); return; }
    const n = wm.blasts.fireRemote(); this.detArm = 0;
    this.say(`Odpaluji ${n} ${n === 1 ? 'nálož' : n < 5 ? 'nálože' : 'náloží'}!`, 2);
  }
  // výbuch nálože → požár: pás bez paliva, sfouknutí, rozmetání, koruny, chaty
  onBlast(e) {
    const f = this.fire, I = e.I, W = e.W;
    const Rc = Math.min(I.crater.R * 1.5, I.crater.ejecta * 0.5);
    const out = f.blast(e.x, e.z, { Rc, rOut: rangeAt(35, W), rScat: rangeAt(70, W), rTree: rangeAt(50, W) * 0.85, rIgn: I.fireball.R * 0.6 });
    // kráter v terénu požáru (pro plameny a teplo)
    f.forCells(e.x, e.z, I.crater.R, (c, d) => { f.elev[c] -= I.crater.depth * (1 - (d / I.crater.R) ** 2.5); });
    for (const c of this.cabins.list) { const d = Math.hypot(c.x - e.x, c.z - e.z); this.cabins.blast(c, overpressure(d / I.k), null); }
    if (out.out > 20) this.say(`Rázová vlna sfoukla plameny na ${out.out} m². Doutnající místa se můžou znovu rozhořet.`, 3);
  }
  onWaterBag(c) {
    const wm = this.wm, f = this.fire, r = 12;
    const n = f.soak(c.x, c.z, r, 85);
    wm.scene.remove(c.mesh);
    // mlha a kapky
    const S = wm.smoke.smoke;
    for (let i = 0; i < 70; i++) { const a = this.rnd() * 6.283, v = 4 + this.rnd() * 9; S.spawn(c.x, c.y + 0.6, c.z, Math.cos(a) * v, 1 + this.rnd() * 4, Math.sin(a) * v, 0.6, 1.8, 3 + this.rnd() * 3, [0.85, 0.9, 0.95, 0.55], [0.9, 0.93, 0.96, 0], 1.2, 0.2); }
    for (let i = 0; i < 160; i++) { const a = this.rnd() * 6.283, v = 3 + this.rnd() * 11; wm.parts.spawn(c.x, c.y + 0.6, c.z, Math.cos(a) * v, 3 + this.rnd() * 7, Math.sin(a) * v, 0.6, 0.75, 0.95, 1 + this.rnd(), 0.05, 1); }
    sfx('hit.water', c, { vol: 1 }); sfx('explo.near', c, { vol: 0.35, rate: 1.6 });
    for (const q of this.cabins.list) if (Math.hypot(q.x - c.x, q.z - c.z) < r + 3 && q.st === 'fire') q.burn = Math.max(0, q.burn - 0.3);
    if (n) this.say(`Voda uhasila ${n} m² a navlhčila okolí.`, 2);
  }
  // --- konec a skóre ---
  score() {
    const f = this.fire, A = this.wm.animals.list.filter((a) => !a.s.bird && a.init), alive = A.filter((a) => !a.dead).length;
    const cab = this.cabins.saved, cabN = this.cabins.list.length;
    const forest = f.stats.forest0 ? 1 - f.stats.forestBurnt / f.stats.forest0 : 1;
    const land = f.stats.fuel0 ? 1 - f.stats.burnt / f.stats.fuel0 : 1;
    const left = this.stock[50] * 20 + this.stock[400] * 60 + this.stock.water * 30;
    const parts = [['Zachráněné chaty', cab + ' / ' + cabN, cab * 1000], ['Les nezasažený', Math.round(forest * 100) + ' %', Math.round(forest * 2500)],
      ['Nespálená plocha', Math.round(land * 100) + ' %', Math.round(land * 1500)], ['Zvířata naživu', alive + ' / ' + this.animals0, alive * 40], ['Ušetřené nálože', '', left]];
    if (this.deaths) parts.push(['Smrti', String(this.deaths), -300 * this.deaths]);
    const total = parts.reduce((s, p) => s + p[2], 0);
    const win = this.result ? this.result.win : cab > 0;
    const stars = !win || !cab ? 0 : total >= this.M.stars[1] ? 3 : total >= this.M.stars[0] ? 2 : 1;
    return { parts, total, stars };
  }
  finish(win, why = '') {
    if (this.st === 'end') return;
    this.st = 'end'; this.audio.end(win);
    if (this.wm.player.dead) this.wm.respawnAt(this.wm.player.p.x, this.wm.player.p.z);   // výsledky nikdy přes „Zemřel jsi“
    this.result = { win }; const s = this.score(); this.result = { win, why, ...s, T: this.T };
    if (win && this.M.id !== 'volna') {
      try { const P = JSON.parse(localStorage.getItem('vox-fire') || '{}'); const o = P[this.M.id] || {}; P[this.M.id] = { best: Math.max(o.best || 0, s.total), stars: Math.max(o.stars || 0, s.stars) }; localStorage.setItem('vox-fire', JSON.stringify(P)); } catch (e) { /* */ }
    }
    this.wm.app.ui.fireEnd && this.wm.app.ui.fireEnd(this);
  }
  dispose() {
    this.wm.blasts.onDetonate = null; this.wm.blasts.onWater = null;
    if (this.gfx) { this.gfx.dispose(); this.gfx.disposeGL(this.wm.app.renderer.getContext()); }
    this.cabins.dispose(); this.wm.scene.remove(this.ringA, this.ringB); this.audio.stop();
  }
}
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
