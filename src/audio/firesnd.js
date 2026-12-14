// Procedurální zvuk Ohnivé linie: praskání a hukot ohně (šum přes filtry + náhodné „lupnutí“), déšť a generativní hudba,
// jejíž napětí sleduje nebezpečí (předpověď u chat, hořící chaty): pomalé akordy d moll – B – F – C, tep basy,
// arpeggio při ohrožení; na konci rozhodnutí v dur nebo pád v moll. Plánování not dopředu podle hodin AudioContextu
// (lookahead 0,3 s), takže nezávisí na snímkové frekvenci.
import { AU } from './audio.js';

const CH = [[38, 41, 45], [34, 38, 41], [41, 45, 48], [36, 40, 43]];   // MIDI: Dm, B♭, F, C
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class FireAudio {
  constructor() { this.on = false; this.lv = { near: 0, danger: 0, burning: 0 }; this.next = 0; this.beat = 0; this.bar = 0; }
  start() {
    const ctx = AU.ctx; if (!ctx || this.on) return;
    this.on = true; this.ctx = ctx;
    const out = this.out = ctx.createGain(); out.gain.value = 1; out.connect(AU.master);
    const noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate), d = noise.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; }
    const src = (lp, hp) => { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.loopStart = Math.random(); let n = s; if (hp) { const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; n.connect(f); n = f; } if (lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; n.connect(f); n = f; } s.start(); return [s, n]; };
    // hukot ohně
    const [s1, n1] = src(700, 60); this.roar = ctx.createGain(); this.roar.gain.value = 0; n1.connect(this.roar); this.roar.connect(out);
    // praskání: vysoký šum, hlasitost dávají krátké obálky
    const [s2, n2] = src(9000, 1800); this.crk = ctx.createGain(); this.crk.gain.value = 0; n2.connect(this.crk); this.crk.connect(out);
    // déšť
    const [s3, n3] = src(7000, 900); this.rainG = ctx.createGain(); this.rainG.gain.value = 0; n3.connect(this.rainG); this.rainG.connect(out);
    this.srcs = [s1, s2, s3];
    // hudba: pad přes dolní propust (otevírá se s napětím)
    this.mus = ctx.createGain(); this.mus.gain.value = 0.0; this.mus.connect(out);
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 500; this.lp.Q.value = 0.7; this.lp.connect(this.mus);
    this.mus.gain.setTargetAtTime(0.16, ctx.currentTime, 2);
    this.next = ctx.currentTime + 0.2;
  }
  rain(on) { if (this.on) this.rainG.gain.setTargetAtTime(on ? 0.22 : 0, this.ctx.currentTime, 2); }
  note(t, m, dur, type, vol, dest) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = mtof(m); o.detune.value = (Math.random() - 0.5) * 12;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(0.6, dur * 0.3)); g.gain.setTargetAtTime(0, t + dur * 0.7, dur * 0.25);
    o.connect(g); g.connect(dest || this.lp); o.start(t); o.stop(t + dur * 1.6);
  }
  kick(t, vol) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o.connect(g); g.connect(this.mus); o.start(t); o.stop(t + 0.4);
  }
  crackle(t, vol) {
    const g = this.crk.gain; g.setValueAtTime(vol, t); g.exponentialRampToValueAtTime(0.0008, t + 0.02 + Math.random() * 0.05);
  }
  update(dt, L) {
    if (!this.on) return;
    const c = this.ctx, now = c.currentTime;
    this.lv = L;
    this.roar.gain.setTargetAtTime(Math.min(0.5, L.near * 0.55 + Math.min(0.06, L.burning / 40000)), now, 0.4);
    // praskání: Poissonův proces, hustota podle blízkosti ohně
    const rate = L.near * 18 + Math.min(3, L.burning / 2000);
    let k = 0; while (Math.random() < rate * dt && k++ < 4) this.crackle(now + Math.random() * dt, 0.05 + Math.random() * 0.25 * Math.min(1, L.near * 1.5));
    // hudba: plánovač dopředu
    const ten = Math.min(1, Math.max(L.danger, L.burning > 0 ? 0.25 : 0));
    this.lp.frequency.setTargetAtTime(350 + ten * 2600, now, 1.5);
    const bpm = 62 + ten * 50, spb = 60 / bpm;
    while (this.next < now + 0.3 && L.playing) {
      const t = this.next, ch = CH[this.bar % 4];
      if (this.beat % 8 === 0) for (const m of ch) { this.note(t, m, spb * 8, 'sawtooth', 0.035); this.note(t, m + 12, spb * 8, 'triangle', 0.02); }
      if (ten > 0.3 && this.beat % 2 === 0) this.kick(t, 0.25 + ten * 0.35);
      if (ten > 0.55) this.note(t, ch[this.beat % 3] + 24 + (this.beat % 4 === 3 ? 12 : 0), spb * 0.9, 'triangle', 0.03 * ten);
      this.beat++; if (this.beat % 8 === 0) this.bar++;
      this.next += spb;
    }
  }
  end(win) {
    if (!this.on) return;
    const t = this.ctx.currentTime + 0.1;
    const ch = win ? [50, 54, 57, 62] : [50, 53, 57, 50 - 12];
    for (const m of ch) { this.note(t, m, 6, 'sawtooth', 0.04); this.note(t, m + 12, 6, 'triangle', 0.025); }
    this.lp.frequency.setTargetAtTime(win ? 2200 : 600, t, 1);
    this.mus.gain.setTargetAtTime(0, t + 5, 2); this.roar.gain.setTargetAtTime(0, t, 3);
  }
  stop() { if (!this.on) return; this.on = false; try { for (const s of this.srcs) s.stop(); this.out.disconnect(); } catch (e) { /* */ } }
}
