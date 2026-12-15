// Zvuky přírody (0.9.0): režie hlasů z voices.js podle denní a roční doby, lesa, vody, větru a deště;
// po výbuchu les ztichne a ozvou se poplašné hlasy. Hlasy zvířat (jelen v říji, štěkající srnec, chrochtající divočák,
// kachny, liška) spouští animals.js od skutečných zvířat (natureCall).
import { AU } from './audio.js';
import { VOICES, noise, tone, filt, env } from './voices.js';
export { VOICES };

// prostorové umístění: hlasitost podle vzdálenosti, stereo, útlum výšek vzduchem
function spatial(ctx, out, pos, L, v) {
  const g = ctx.createGain(); let d = 12, pan = 0;
  if (pos && L) { const dx = pos.x - L.pos.x, dy = pos.y - L.pos.y, dz = pos.z - L.pos.z; d = Math.hypot(dx, dy, dz) + 0.5; pan = Math.max(-1, Math.min(1, (dx * L.right.x + dz * L.right.z) / d)); }
  g.gain.value = v * Math.min(1.5, 10 / (6 + d));
  const lp = filt(ctx, 'lowpass', Math.max(1800, 18000 - d * 160), 0.7);
  let node = g; if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan * 0.85; g.connect(p); node = p; }
  node.connect(lp); lp.connect(out); if (AU.bus && out !== AU.bus) lp.connect(AU.bus);
  return { node: g, d };
}
let SEED = 99;
const rnd = () => { SEED = (Math.imul(SEED ^ (SEED >>> 15), 1 | SEED) + 0x6d2b79f5) >>> 0; return ((SEED ^ (SEED >>> 14)) >>> 0) / 4294967296; };
// spustit hlas ve hře (z animals.js nebo režie); vrací false, když není zvuk nebo je moc hlasů
let LIVE = 0; const STAT = { played: 0, byKind: {}, req: 0, reqBy: {}, dropped: 0, alarm: 0 };   // req = co režie chtěla (test), played = co hrálo
export function natureCall(kind, pos, vol = 0.5, L, pri = 0) {
  const ctx = AU.ctx, fn = VOICES[kind]; if (!ctx || !fn || ctx.state !== 'running') return false;
  STAT.req++; STAT.reqBy[kind] = (STAT.reqBy[kind] || 0) + 1; if (LIVE >= (pri ? 11 : 7)) { STAT.dropped++; return false; }   // poplach a zvířata před hráčem mají přednost
  L = L || (AU.listener && AU.listener());
  const sp = spatial(ctx, AU.amb || AU.master, pos, L, vol); if (sp.d > 160) return false;
  const dur = fn(ctx, sp.node, ctx.currentTime + 0.05 + sp.d / 343, 0.5, rnd);
  LIVE++; STAT.played++; STAT.byKind[kind] = (STAT.byKind[kind] || 0) + 1; setTimeout(() => LIVE--, (dur + 0.6 + sp.d / 343) * 1000);
  return true;
}
export function natureStats() { return { ...STAT, live: LIVE }; }

// Režie: vrstvy (šum listí, potok) a náhodné hlasy podle prostředí. env = { pos, tod, season, forest, water, flow, wind, rain, under, night }
export class Nature {
  constructor() { this.quiet = 0; this.t = 0; this.alarm = []; this.lay = null; }
  layers(ctx) {
    if (this.lay || !ctx) return this.lay;
    const out = AU.amb || AU.master, mk = (type, f, q) => { const s = ctx.createBufferSource(); s.buffer = noise(ctx); s.loop = true; const b = filt(ctx, type, f, q), g = ctx.createGain(); g.gain.value = 0; s.connect(b); b.connect(g); g.connect(out); s.start(0, Math.random()); return { g, b }; };
    this.lay = { leaf: mk('bandpass', 3800, 0.5), rush: mk('lowpass', 650, 0.7), hiss: mk('bandpass', 2300, 1.1), surf: mk('lowpass', 420, 0.6) };
    return this.lay;
  }
  // výbuch: les ztichne (20–50 s) a za 1–3 s se ozvou poplašné hlasy
  scare(strength = 1, pos) {
    const now = this.t; this.quiet = Math.max(this.quiet, now + 20 + 30 * Math.min(1, strength));
    for (let i = 0, n = 2 + Math.floor(strength * 3); i < n; i++) this.alarm.push([now + 1 + Math.random() * 2.5 + i * 0.7, pos]);
  }
  update(dt, e) {
    this.t += dt; const ctx = AU.ctx; if (!ctx || ctx.state !== 'running') return;
    const L = this.layers(ctx), T = ctx.currentTime, mute = e.under ? 0.15 : e.mute ? 0.3 : 1, q = this.t < this.quiet ? 0.15 : 1;
    this.lt = (this.lt || 0) + dt; const lay = this.lt >= 0.2; if (lay) this.lt = 0;
    // vrstvy: listí podle lesa a větru (nárazy), potok podle blízkosti tekoucí vody, příboj u stojaté
    this.gust = (this.gust || 0) + ((Math.random() - 0.5) * 0.9 - (this.gust || 0) * 0.3) * dt;
    const leaf = Math.min(0.09, (0.012 + 0.05 * e.wind) * (0.2 + e.forest) * (1 + this.gust * 1.5)) * mute;
    const fl = e.water * e.flow, st = e.water * (1 - e.flow);
    if (lay) {   // automatizace 5× za s (ne každý snímek – seznam událostí by rostl)
      L.leaf.g.gain.setTargetAtTime(leaf * (e.rain ? 1.6 : 1), T, 0.4); L.leaf.b.frequency.setTargetAtTime(3200 + 1500 * Math.max(0, this.gust), T, 0.5);
      L.rush.g.gain.setTargetAtTime(0.11 * fl * mute, T, 0.6); L.hiss.g.gain.setTargetAtTime(0.035 * fl * mute, T, 0.6);
      L.surf.g.gain.setTargetAtTime(0.06 * st * (0.6 + 0.4 * Math.sin(this.t * 0.7)) * mute, T, 0.8);
    }
    // bublání potoka: krátké stoupající tóny
    if (fl > 0.05 && Math.random() < dt * 14 * fl) { const t0 = T + 0.02, f = 450 + Math.random() * 1300, o = tone(ctx, 'sine', t0, t0 + 0.04, f); o.frequency.linearRampToValueAtTime(f * 1.6, t0 + 0.035); const g = env(ctx, AU.amb || AU.master, [[t0, 0], [t0 + 0.006, 0.012 * fl * mute], [t0 + 0.04, 0]]); o.connect(g); }
    for (let i = this.alarm.length - 1; i >= 0; i--) if (this.t >= this.alarm[i][0]) { const p = e.pos; STAT.alarm++; natureCall(Math.random() < 0.7 ? 'vrana' : 'kos', { x: p.x + (Math.random() - 0.5) * 60, y: p.y + 6, z: p.z + (Math.random() - 0.5) * 60 }, 0.55, null, 1); this.alarm.splice(i, 1); }
    if (e.under || e.mute) return;
    // hlasy: četnost za minutu podle doby (tod 0,25 = východ, 0,75 = západ), roční doby (0 jaro … 3 zima), lesa a vody
    const tod = e.tod, s = e.season, dawn = Math.exp(-(((tod - 0.27) / 0.04) ** 2)), dusk = Math.exp(-(((tod - 0.75) / 0.035) ** 2));
    const day = tod > 0.25 && tod < 0.76 ? 1 : 0, night = e.night, sing = [1, 0.8, 0.15, 0.05][s], rainK = e.rain ? 0.25 : 1;
    const R = {
      kos: (1.2 + 9 * dawn + 3 * dusk) * (day || dawn > 0.3 ? 1 : 0) * sing * (0.4 + 0.8 * e.forest),
      penkava: (1 + 6 * dawn) * day * sing * (0.3 + e.forest),
      sykora: (1 + 4 * dawn) * day * Math.max(sing, 0.3) * (0.4 + e.forest),
      kukacka: s === 0 ? 0.7 * day : 0,
      datel: (s === 0 ? 0.9 : 0.15) * day * Math.max(0, e.forest - 0.1) * 2,
      vrana: (0.5 + 0.6 * dusk) * day * (s === 3 ? 2 : 1) * (1.2 - e.forest),
      pustik: night * (s === 2 || s === 3 ? 1.2 : 0.5) * (0.3 + e.forest),
      cvrcek: (s === 1 ? 7 : s === 0 ? 2 : s === 2 ? 1.5 : 0) * Math.max(night, dusk) * (1.2 - e.forest),
      zaba: (s === 0 ? 6 : s === 1 ? 2.5 : 0) * Math.max(night, dusk * 0.6) * Math.min(1, e.water * 2) * (e.rain ? 2 : 1),
      bzz: s === 1 && day ? 0.8 * (1 - e.forest) : 0,
    };
    for (const k in R) {
      const r = R[k] * q * (k === 'zaba' ? 1 : rainK) / 60; if (!(r > 0) || Math.random() >= r * dt) continue;
      const a = Math.random() * 6.283, dd = k === 'bzz' ? 3 + Math.random() * 4 : k === 'cvrcek' ? 6 + Math.random() * 25 : 15 + Math.random() * 45;
      const up = k === 'cvrcek' || k === 'zaba' || k === 'bzz' ? 0 : 4 + Math.random() * 8;
      natureCall(k, { x: e.pos.x + Math.cos(a) * dd, y: e.pos.y + up, z: e.pos.z + Math.sin(a) * dd }, k === 'cvrcek' ? 0.12 : k === 'bzz' ? 0.18 : 0.42);
    }
  }
}
