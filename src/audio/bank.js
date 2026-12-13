// Zvuková banka: ~275 klipů CC0 (Ogg Opus, base64 v bundlu) → události s variantami a mixem.
// Data: assets/sfx/bank.json (události, klipy) + bank.b64 (spojené Ogg soubory); vyrábí je assets/sfx/build_sfx.py.
// Pravidla (Doom 2016 / Quake Champions styl):
//   - varianta z „pytle“ (shuffle bag) bez okamžitého opakování, výška ±pj, hlasitost ±vj dB
//   - útlum vzdáleností (inverzní od ref) + dolní propust podle vzdálenosti (vzduch), vzdálená verze (far/farD)
//   - limit hlasů na událost (max), kategorii (CAT.max) a celkem (MAXV); krade se nejnižší priorita → nejtišší → nejstarší
//   - cooldown cd (s) s povolenou dávkou burst; nepočuje-li se (< −48 dB), nehraje vůbec
//   - ducking ambience při výbuchu (duck dB)
// Dekóduje se až po odemčení AudioContextu (gesto), líně a po skupinách – start hry nečeká.
// Převzato z Arény v2 (OndrejKaplan-DRM/Arena, větev arena2) – klipy CC0, viz assets/sfx/CREDITS.md.
import BANK from '../../assets/sfx/bank.json';
import B64 from '../../assets/sfx/bank.b64';

// kategorie: max hlasů, priorita, poslání do dozvuku, ref. vzdálenost (m), strmost útlumu, dosah (m; za 70 % dosahu dozní do nuly)
export const CAT = {
  weapon:    { max: 10, pri: 7, send: 0.35, ref: 3, roll: 1, maxD: 60 },
  impact:    { max: 12, pri: 4, send: 0.9, ref: 3, roll: 1, maxD: 60 },
  explosion: { max: 6, pri: 9, send: 1.0, ref: 8, roll: 0.6, maxD: 500 },
  prop:      { max: 10, pri: 4, send: 0.9, ref: 3, roll: 1, maxD: 60 },
  player:    { max: 4, pri: 8, send: 0.4, ref: 3, roll: 1, maxD: 40 },
  step:      { max: 6, pri: 2, send: 0.6, ref: 2, roll: 1.2, maxD: 30 },
  pickup:    { max: 3, pri: 6, send: 0.3, ref: 3, roll: 1, maxD: 30 },
  ui:        { max: 4, pri: 10, send: 0, ref: 3, roll: 1, maxD: 1e9 },
  creature:  { max: 12, pri: 5, send: 0.9, ref: 4, roll: 0.9, maxD: 80 },
  amb:       { max: 4, pri: 1, send: 1.0, ref: 6, roll: 0.7, maxD: 45 },
};
const MAXV = 40;                 // celkem hlasů banky
const CULL = 0.004;              // −48 dB: neslyšitelné nehrát
const ORDER = ['weapon', 'player', 'step', 'impact', 'ui', 'pickup', 'explosion', 'prop', 'creature', 'amb'];
const db = (x) => Math.pow(10, x / 20);

export const Bank = {
  events: BANK.events, clips: BANK.clips, bytes: BANK.bytes,
  ctx: null, out: null, ambOut: null, bus: null, listener: null,
  ready: false, decoding: false, decoded: 0, failed: 0, total: Object.keys(BANK.clips).length,
  voices: [], st: Object.create(null), played: 0, stolen: 0, culled: 0, limited: 0, log: [], lastClip: null,
  // připojení na graf audio.js (volá initAudio); listener() vrací {pos, right} posluchače
  attach(ctx, out, ambOut, bus, listener, duck) {
    this.ctx = ctx; this.out = out; this.ambOut = ambOut; this.bus = bus; this.listener = listener; this.duckFn = duck;
    // dekódovat až běžící kontext (odemčený gestem); zamčený nic nepřehraje a dekódování by jen bralo CPU
    const go = () => { if (!this.decoding && ctx.state === 'running') { this.decoding = true; setTimeout(() => this.decodeAll(), 0); } };
    go(); if (!this.decoding) ctx.addEventListener('statechange', go);
  },
  // bajty jednoho klipu přímo z base64 (bez převodu celé banky naráz → žádný záškub)
  clipBytes(c) {
    const a = Math.floor(c.o / 3) * 4, b = Math.ceil((c.o + c.n) / 3) * 4, s = atob(B64.slice(a, b)), k = c.o % 3;
    const u = new Uint8Array(c.n); for (let i = 0; i < c.n; i++) u[i] = s.charCodeAt(i + k);
    return u.buffer;
  },
  // líné dekódování: klipy po kategoriích (zbraně a hráč první), 4 současně
  async decodeAll() {
    const t0 = performance.now();
    const ids = [];
    for (const c of ORDER) for (const n in this.events) if (this.events[n].c === c) ids.push(...this.events[n].clips);
    let i = 0;
    const worker = async () => {
      while (i < ids.length) {
        const id = ids[i++], c = this.clips[id];
        if (c.buf || c.bad) continue;
        try { c.buf = await this.ctx.decodeAudioData(this.clipBytes(c)); this.decoded++; }
        catch (e) { c.bad = true; this.failed++; }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    this.ready = true; this.decodeMs = Math.round(performance.now() - t0);
  },
  has(name) { return !!this.events[name]; },
  // varianta z pytle: zamíchat, první ≠ poslední zahraná; přeskočí nedekódované
  pick(name, e) {
    const s = this.st[name] || (this.st[name] = { bag: [], last: -1, t: -1e9, n: 0 });
    for (let tries = 0; tries < e.clips.length * 2; tries++) {
      if (!s.bag.length) {
        const b = e.clips.map((_, k) => k);
        for (let k = b.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [b[k], b[j]] = [b[j], b[k]]; }
        if (b.length > 1 && b[b.length - 1] === s.last) [b[0], b[b.length - 1]] = [b[b.length - 1], b[0]];
        s.bag = b;
      }
      const k = s.bag.pop(), c = this.clips[e.clips[k]];
      if (c && c.buf) { s.last = k; this.lastClip = e.clips[k]; return c; }
    }
    return null;
  },
  // hlasy v rozsahu (událost / kategorie / vše) nad limitem → ukrást, nebo nový zahodit
  makeRoom(filter, limit, pri, L) {
    let n = 0, victim = null;
    for (const v of this.voices) {
      if (!filter(v)) continue; n++;
      if (!victim || v.pri < victim.pri || (v.pri === victim.pri && (v.L < victim.L * 0.9 || (Math.abs(v.L - victim.L) <= victim.L * 0.1 && v.t0 < victim.t0)))) victim = v;
    }
    if (n < limit) return true;
    if (victim.pri > pri || (victim.pri === pri && victim.L > L * 1.5)) return false;   // nový je méně důležitý
    this.stop(victim, 0.02); this.stolen++;
    return true;
  },
  stop(v, fade = 0.03) {
    const i = this.voices.indexOf(v); if (i >= 0) this.voices.splice(i, 1);
    try { const t = this.ctx.currentTime; v.g.gain.cancelScheduledValues(t); v.g.gain.setValueAtTime(v.g.gain.value, t); v.g.gain.linearRampToValueAtTime(0, t + fade); v.src.stop(t + fade + 0.01); } catch (e) { /* už skončil */ }
  },
  // hlavní vstup: true = obslouženo (zahráno nebo vědomě potlačeno), false = nehraje → fallback
  // opts: vol (násobek), rate (násobek výšky), delay (s), pri, far:false
  play(name, pos, opts) {
    const ctx = this.ctx; if (!ctx) return false;
    let e = this.events[name]; if (!e) return false;
    const o = opts || {};
    let d = 0;
    const L0 = this.listener && this.listener();
    if (pos && L0) d = Math.hypot(pos.x - L0.pos.x, pos.y - L0.pos.y, pos.z - L0.pos.z);
    if (e.far && d > e.farD && o.far !== false && this.events[e.far]) { name = e.far; e = this.events[name]; }
    const C = CAT[e.c] || CAT.impact;
    // cooldown s dávkou
    const now = ctx.currentTime, s = this.st[name] || (this.st[name] = { bag: [], last: -1, t: -1e9, n: 0 });
    if (e.cd) { if (now - s.t < e.cd) { if (s.n >= (e.burst || 1)) { this.limited++; return true; } s.n++; } else { s.t = now; s.n = 1; } }
    const clip = this.pick(name, e); if (!clip) return false;
    // hlasitost: událost + náhoda + vzdálenost
    let g = db((e.v || 0) + (Math.random() * 2 - 1) * (e.vj || 0)) * (o.vol ?? 1);
    let att = 1;
    const pri = o.pri ?? e.pri ?? C.pri;
    if (pos && L0) {
      const ref = e.ref || C.ref, roll = e.roll || C.roll, mx = (e.maxD || C.maxD) * (pri >= 8 ? 1.6 : 1);
      att = d > ref ? ref / (ref + roll * (d - ref)) : 1;
      if (d > mx * 0.7) att *= Math.max(0, 1 - (d - mx * 0.7) / (mx * 0.3));
    }
    const L = g * att;
    if (L < CULL) { this.culled++; return true; }
    if (!this.makeRoom((v) => v.name === name, e.max || 4, pri, L)) { this.limited++; return true; }
    if (!this.makeRoom((v) => v.c === e.c, C.max, pri, L)) { this.limited++; return true; }
    if (!this.makeRoom(() => true, MAXV, pri, L)) { this.limited++; return true; }
    // graf hlasu: zdroj → zisk → [dolní propust] → panoráma → výstup (+ dozvuk)
    const t = now + (o.delay || 0);
    const src = ctx.createBufferSource(); src.buffer = clip.buf;
    src.playbackRate.value = (o.rate || 1) * (1 + (Math.random() * 2 - 1) * (e.pj || 0));
    const gn = ctx.createGain(); gn.gain.value = L;
    src.connect(gn);
    let tail = gn;
    if (pos && L0) {
      const cut = Math.max(900, 20000 * Math.exp(-d / 45));
      if (cut < 16000) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; f.Q.value = 0.5; tail.connect(f); tail = f; }
      if (ctx.createStereoPanner && d > 0.01) {
        const p = ctx.createStereoPanner();
        const rx = (pos.x - L0.pos.x) * L0.right.x + (pos.y - L0.pos.y) * L0.right.y + (pos.z - L0.pos.z) * L0.right.z;
        p.pan.value = Math.max(-1, Math.min(1, rx / d)) * 0.8 * Math.min(1, d / 1.5); tail.connect(p); tail = p;
      }
    }
    tail.connect(e.c === 'amb' ? this.ambOut : this.out);
    const send = e.send ?? C.send;
    if (send > 0 && this.bus) { const sg = ctx.createGain(); sg.gain.value = send * 0.9; tail.connect(sg); sg.connect(this.bus); }
    const v = { name, c: e.c, pri, L, t0: t, src, g: gn };
    src.onended = () => { const i = this.voices.indexOf(v); if (i >= 0) this.voices.splice(i, 1); try { gn.disconnect(); } catch (er) { /* */ } };
    this.voices.push(v);
    src.start(t);
    this.played++; this.log.push(name); if (this.log.length > 64) this.log.shift();   // záznam pro test a konzoli
    if (e.duck && this.duckFn) this.duckFn(e.duck * Math.min(1, L / db(e.v || 0)));
    return true;
  },
  stats() {
    const byEv = {};
    for (const v of this.voices) byEv[v.name] = (byEv[v.name] || 0) + 1;
    return { clips: this.total, events: Object.keys(this.events).length, decoded: this.decoded, failed: this.failed, ready: this.ready, decodeMs: this.decodeMs,
      bytes: this.bytes, voices: this.voices.length, played: this.played, stolen: this.stolen, culled: this.culled, limited: this.limited, byEv };
  },
};
