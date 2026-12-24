// Hlasy přírody (0.9.0): procedurální syntéza jako čisté funkce fn(ctx, out, t, v, R) → délka v s, bez importů.
// Stejný kód hraje ve hře (nature.js) i v testu v Node (node-web-audio-api, OfflineAudioContext – test/t18_zvuky.mjs).
// Ptáci: sinusové noty s klouzáním a vibratem (pěvci), savci a vrány: pila/šum přes formanty (hrdlo a dutiny).

const NB = new WeakMap();
export function noise(ctx) {
  let b = NB.get(ctx); if (b) return b;
  b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = b.getChannelData(0);
  let s = 22222; for (let i = 0; i < d.length; i++) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; d[i] = s / 2147483648 - 1; }
  NB.set(ctx, b); return b;
}
const nsrc = (ctx, t0, t1, R) => { const s = ctx.createBufferSource(); s.buffer = noise(ctx); s.loop = true; s.start(t0, R() * 1.5); s.stop(t1 + 0.05); return s; };
export const tone = (ctx, type, t0, t1, f) => { const o = ctx.createOscillator(); o.type = type; if (f) o.frequency.setValueAtTime(f, t0); o.start(t0); o.stop(t1 + 0.05); return o; };
export const filt = (ctx, type, f, q = 1) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
// obálka: body [čas, hodnota] (lineárně), začíná nulou
export function env(ctx, out, pts) { const g = ctx.createGain(); g.gain.setValueAtTime(0, pts[0][0]); for (const [t, v] of pts) g.gain.linearRampToValueAtTime(v, t); g.connect(out); return g; }
const ar = (t0, a, s, r, v) => [[t0, 0], [t0 + a, v], [t0 + a + s, v * 0.85], [t0 + a + s + r, 0]];
// vibrato / chvění: sinus do frekvence
function vib(ctx, o, t0, t1, f, depth) { const m = tone(ctx, 'sine', t0, t1, f), g = ctx.createGain(); g.gain.value = depth; m.connect(g); g.connect(o.frequency); }
// pěvecká nota: sinus s klouzáním přes body [podíl délky, Hz] a slabou 2. harmonickou
function note(ctx, out, t0, d, glide, v, R, vibF = 0, vibD = 0) {
  const o = tone(ctx, 'sine', t0, t0 + d), o2 = tone(ctx, 'sine', t0, t0 + d);
  o.frequency.setValueAtTime(glide[0][1], t0); o2.frequency.setValueAtTime(glide[0][1] * 2, t0);
  for (const [p, f] of glide.slice(1)) { o.frequency.linearRampToValueAtTime(f, t0 + p * d); o2.frequency.linearRampToValueAtTime(f * 2, t0 + p * d); }
  if (vibF) { vib(ctx, o, t0, t0 + d, vibF, vibD); vib(ctx, o2, t0, t0 + d, vibF, vibD * 2); }
  const a = Math.min(0.02, d * 0.25), g = env(ctx, out, ar(t0, a, d - a - Math.min(0.03, d * 0.3), Math.min(0.03, d * 0.3), v));
  const g2 = ctx.createGain(); g2.gain.value = 0.12; o.connect(g); o2.connect(g2); g2.connect(g);
}
// hlas se zdrojem a formanty (savci, vrány, kachny): pila + šum přes pásmové propusti
// am: šum (chrapot) pulzuje s hlasivkami → vrčení místo syčení; lp: tlumení výšek (velká zvířata)
function formant(ctx, out, t0, d, f0s, forms, v, R, { rasp = 0.3, shape, wave = 'sawtooth', jit = 0, am = false, lp = 0 } = {}) {
  const o = tone(ctx, wave, t0, t0 + d); o.frequency.setValueAtTime(f0s[0][1], t0);
  for (const [p, f] of f0s.slice(1)) o.frequency.linearRampToValueAtTime(f, t0 + p * d);
  if (jit) vib(ctx, o, t0, t0 + d, 23 + R() * 9, jit);
  const n = nsrc(ctx, t0, t0 + d, R), mix = ctx.createGain(); mix.gain.value = 1;
  if (lp) { const f = filt(ctx, 'lowpass', lp, 0.7); f.connect(out); out = f; }
  const g = env(ctx, out, shape || ar(t0, Math.min(0.03, d * 0.2), d * 0.55, d * 0.35, v));
  const ng = ctx.createGain(); ng.gain.value = am ? rasp * 0.5 : rasp; n.connect(ng);
  if (am) { const ag = ctx.createGain(); ag.gain.value = rasp * 0.5; o.connect(ag); ag.connect(ng.gain); }
  for (const [f, q, a] of forms) { const b = filt(ctx, 'bandpass', f, q), bg = ctx.createGain(); bg.gain.value = a; o.connect(b); ng.connect(b); b.connect(bg); bg.connect(mix); }
  mix.connect(g);
}

export const VOICES = {
  // kos: flétnové fráze 1,5–2,6 kHz s klouzáním, na konci tiché švitoření
  kos(ctx, out, t, v, R) {
    let x = t; const n = 4 + Math.floor(R() * 4);
    for (let i = 0; i < n; i++) { const d = 0.09 + R() * 0.17, f = 1500 + R() * 900; note(ctx, out, x, d, [[0, f], [0.35, f * (1.1 + R() * 0.25)], [1, f * (0.85 + R() * 0.2)]], v * (0.7 + R() * 0.3), R, 24 + R() * 8, 35); x += d + 0.03 + R() * 0.07; }
    for (let i = 0, m = 3 + Math.floor(R() * 5); i < m; i++) { const d = 0.035 + R() * 0.03, f = 3200 + R() * 2200; note(ctx, out, x, d, [[0, f], [1, f * 0.8]], v * 0.35, R); x += d + 0.015; }
    return x - t;
  },
  // pěnkava: zrychlující se klesající trylek a závěrečná ozdoba
  penkava(ctx, out, t, v, R) {
    let x = t, gap = 0.075; const n = 9 + Math.floor(R() * 6);
    for (let i = 0; i < n; i++) { const f = 5600 - i * (2300 / n) + R() * 200; note(ctx, out, x, 0.04, [[0, f], [1, f * 0.82]], v * 0.8, R); x += 0.04 + gap; gap *= 0.9; }
    for (let i = 0; i < 2; i++) { note(ctx, out, x, 0.09, [[0, 4600], [0.5, 3800], [1, 2400]], v, R); x += 0.11; }
    return x - t;
  },
  // sýkora koňadra: „ti-ta ti-ta ti-ta“
  sykora(ctx, out, t, v, R) {
    let x = t; const n = 3 + Math.floor(R() * 4), hi = 4100 + R() * 500, lo = hi * (0.7 + R() * 0.06);
    for (let i = 0; i < n; i++) { note(ctx, out, x, 0.085, [[0, hi], [1, hi * 0.95]], v, R); x += 0.13; note(ctx, out, x, 0.1, [[0, lo * 1.03], [1, lo]], v * 0.9, R); x += 0.17; }
    return x - t;
  },
  // kukačka: „ku-kuk“ (sestupná malá tercie ~ 680 → 570 Hz), 4–9×
  kukacka(ctx, out, t, v, R) {
    let x = t; const n = 4 + Math.floor(R() * 6), f = 640 + R() * 80;
    for (let i = 0; i < n; i++) { note(ctx, out, x, 0.17, [[0, f * 1.02], [1, f]], v, R); note(ctx, out, x + 0.27, 0.3, [[0, f * 0.85], [1, f * 0.83]], v * 0.9, R); x += 0.75 + R() * 0.08; }
    return x - t;
  },
  // datel: bubnování 0,6 s, ~18 úderů/s, rezonance kmene ~1 kHz
  datel(ctx, out, t, v, R) {
    const n = 11 + Math.floor(R() * 7), rate = 17 + R() * 4, fr = 900 + R() * 500;
    const s = nsrc(ctx, t, t + n / rate + 0.1, R), b = filt(ctx, 'bandpass', fr, 6), g = ctx.createGain(); g.gain.setValueAtTime(0, t);
    for (let i = 0; i < n; i++) { const ti = t + i / rate, a = v * 2.2 * (1 - 0.5 * i / n); g.gain.setValueAtTime(0, ti); g.gain.linearRampToValueAtTime(a, ti + 0.002); g.gain.linearRampToValueAtTime(0, ti + 0.022); }
    s.connect(b); b.connect(g); g.connect(out); return n / rate + 0.1;
  },
  // vrána / havran: 2–4 chraplavá „kráá“
  vrana(ctx, out, t, v, R) {
    let x = t; const n = 2 + Math.floor(R() * 3), f = 380 + R() * 120;
    for (let i = 0; i < n; i++) { const d = 0.28 + R() * 0.12; formant(ctx, out, x, d, [[0, f * 1.1], [0.3, f * 1.15], [1, f * 0.9]], [[1150, 5, 1.4], [1750, 6, 1.0], [2600, 7, 0.6]], v, R, { rasp: 0.5, jit: 25, am: true, lp: 4500 }); x += d + 0.18 + R() * 0.15; }
    return x - t;
  },
  // puštík: samec „húú … hu, hu-hu-húúú“ (~ 450 Hz), samice „kvi-vit“
  pustik(ctx, out, t, v, R) {
    const f = 430 + R() * 70;
    if (R() < 0.35) { formant(ctx, out, t, 0.35, [[0, 1250], [0.6, 1600], [1, 1400]], [[1500, 3, 1.4], [3000, 4, 0.5]], v * 0.8, R, { rasp: 0.25 }); return 0.4; }
    note(ctx, out, t, 0.75, [[0, f], [0.2, f * 1.04], [1, f * 0.96]], v, R, 5, 4);
    note(ctx, out, t + 2.6, 0.14, [[0, f * 0.95], [1, f * 0.93]], v * 0.7, R);
    let x = t + 3.1; for (let i = 0; i < 3; i++) { note(ctx, out, x, 0.1, [[0, f * 0.96], [1, f * 0.98]], v * 0.6, R); x += 0.15; }
    note(ctx, out, x, 1.1, [[0, f], [0.3, f * 1.05], [1, f * 0.9]], v, R, 6, 9);
    return x + 1.15 - t;
  },
  // cvrček polní: série cvrknutí (3–4 pulzy 4,5 kHz po 18 ms), ~3 cvrknutí/s
  cvrcek(ctx, out, t, v, R) {
    const f = 4300 + R() * 500, n = 8 + Math.floor(R() * 10), per = 0.28 + R() * 0.12, P = 3 + (R() < 0.5 ? 1 : 0), d = n * per;
    const o = tone(ctx, 'sine', t, t + d, f), g = ctx.createGain(); g.gain.setValueAtTime(0, t);
    for (let i = 0; i < n; i++) for (let j = 0; j < P; j++) { const ti = t + i * per + j * 0.034; g.gain.setValueAtTime(0, ti); g.gain.linearRampToValueAtTime(v, ti + 0.004); g.gain.setValueAtTime(v, ti + 0.014); g.gain.linearRampToValueAtTime(0, ti + 0.019); }
    o.connect(g); g.connect(out); return d;
  },
  // skokan / rosnička: série kvákání (pulzní zdroj ~ 180 Hz přes formanty), u vody na jaře v noci
  zaba(ctx, out, t, v, R) {
    let x = t; const n = 5 + Math.floor(R() * 8), f = 150 + R() * 90, per = 0.22 + R() * 0.12;
    for (let i = 0; i < n; i++) { const d = 0.09 + R() * 0.04; formant(ctx, out, x, d, [[0, f], [1, f * 0.92]], [[700, 4, 1.6], [1600, 5, 1.0], [2600, 6, 0.4]], v, R, { wave: 'square', rasp: 0.15, shape: [[x, 0], [x + 0.008, v], [x + d * 0.7, v * 0.7], [x + d, 0]] }); x += per; }
    return x - t;
  },
  // včela / čmelák: bzučení s kolísáním (přelet)
  bzz(ctx, out, t, v, R) {
    const d = 1.2 + R() * 1.5, f = 190 + R() * 60, o = tone(ctx, 'sawtooth', t, t + d, f); vib(ctx, o, t, t + d, 3 + R() * 3, 14);
    const lp = filt(ctx, 'lowpass', 1400, 0.8), g = env(ctx, out, [[t, 0], [t + d * 0.3, v], [t + d * 0.7, v], [t + d, 0]]); o.connect(lp); lp.connect(g); return d;
  },
  // jelen v říji: troubení 1,5–3 s (hrdelní zdroj 100–150 Hz s chvěním) a pár zachrochtání
  jelen(ctx, out, t, v, R) {
    const d = 1.6 + R() * 1.4, f = 105 + R() * 35;
    formant(ctx, out, t, d, [[0, f * 0.8], [0.25, f * 1.3], [0.7, f * 1.2], [1, f * 0.7]], [[350, 3, 1.6], [850, 4, 1.4], [1900, 5, 0.8], [3000, 6, 0.3]], v * 1.1, R, { rasp: 0.7, jit: 9, am: true, lp: 2400, shape: [[t, 0], [t + d * 0.3, v * 1.1], [t + d * 0.75, v * 0.95], [t + d, 0]] });
    let x = t + d + 0.25; for (let i = 0, n = 1 + Math.floor(R() * 3); i < n; i++) { formant(ctx, out, x, 0.22, [[0, f * 1.1], [1, f * 0.8]], [[400, 3, 1.4], [900, 4, 1.0]], v, R, { rasp: 0.8, am: true, lp: 1800 }); x += 0.45; }
    return x - t;
  },
  // srnec: poplašné „bö … bö … bö“ (štěkání)
  srnec(ctx, out, t, v, R) {
    let x = t; const n = 3 + Math.floor(R() * 4), f = 340 + R() * 90;
    for (let i = 0; i < n; i++) { formant(ctx, out, x, 0.17, [[0, f * 1.2], [1, f * 0.8]], [[650, 3, 1.6], [1300, 4, 1.0], [2500, 5, 0.4]], v, R, { rasp: 0.9, am: true, lp: 3000, shape: [[x, 0], [x + 0.01, v], [x + 0.08, v * 0.6], [x + 0.17, 0]] }); x += 0.8 + R() * 0.6; }
    return x - t;
  },
  // divočák: krátké chrochtání
  divocak(ctx, out, t, v, R) {
    let x = t; const n = 2 + Math.floor(R() * 5);
    for (let i = 0; i < n; i++) { const d = 0.1 + R() * 0.14, f = 75 + R() * 40; formant(ctx, out, x, d, [[0, f], [1, f * 0.85]], [[300, 2, 1.8], [700, 3, 1.0], [1400, 4, 0.4]], v, R, { rasp: 1.0, jit: 6, am: true, lp: 1500 }); x += d + 0.08 + R() * 0.25; }
    return x - t;
  },
  // liška: noční štěkot „hau-hau-hau“, občas pronikavý výkřik lišky
  liska(ctx, out, t, v, R) {
    if (R() < 0.35) { const d = 0.7 + R() * 0.4; formant(ctx, out, t, d, [[0, 900], [0.3, 1300], [1, 700]], [[1200, 3, 1.5], [2400, 4, 0.9], [3600, 5, 0.4]], v, R, { rasp: 0.8, jit: 40 }); return d; }
    let x = t; const n = 3 + Math.floor(R() * 3);
    for (let i = 0; i < n; i++) { formant(ctx, out, x, 0.13, [[0, 520], [0.4, 640], [1, 480]], [[900, 4, 1.5], [1800, 5, 0.9]], v, R, { rasp: 0.6 }); x += 0.28 + R() * 0.08; }
    return x - t;
  },
  // kačena: sestupná série „kvák-kvák-kvák“ s ubývající silou
  kachna(ctx, out, t, v, R) {
    let x = t; const n = 3 + Math.floor(R() * 5), f = 260 + R() * 50;
    for (let i = 0; i < n; i++) { const a = v * (1 - 0.6 * i / n); formant(ctx, out, x, 0.15, [[0, f * 1.08], [0.3, f * 1.1], [1, f * 0.85]], [[1000, 3, 1.5], [2300, 4, 1.0], [3300, 6, 0.3]], a, R, { rasp: 0.35 }); x += 0.21 - i * 0.008; }
    return x - t;
  },
};


// ── Hon (0.10.0): řečníci s megafonem, splasknutí a prasknutí loutky, jásot davu ──
// řeč bez slov: slabiky ~5,5 za s (zdroj pila s melodií důrazu), dva formanty přeskakují mezi samohláskami
// a/e/i/o/u, souhlásky = krátký šum; megafon = pásmo 450–3 400 Hz, tvrdé zkreslení (tanh) a rezonance trychtýře
const VOW = [[800, 1250], [520, 1850], [320, 2300], [520, 900], [360, 760]];
let SHAPE = null;
function megaphone(ctx, out, level) {
  if (!SHAPE) { SHAPE = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = (i / 511.5) - 1; SHAPE[i] = Math.tanh(x * 3.2) / Math.tanh(3.2); } }
  const ws = ctx.createWaveShaper(); ws.curve = SHAPE;
  const hp = filt(ctx, 'highpass', 450, 0.7), lp = filt(ctx, 'lowpass', 3400, 0.9), horn = filt(ctx, 'peaking', 1650, 2.5); horn.gain.value = 7;
  const og = ctx.createGain(); og.gain.value = level;   // za zkreslením: hlasitost podle v (tanh výstup srovná na ±1)
  ws.connect(hp); hp.connect(horn); horn.connect(lp); lp.connect(og); og.connect(out); return ws;
}
function speech(ctx, out, t, v, R, f0, dur, k = 1) {
  const n = Math.max(4, Math.round(dur * 5.5)), d = dur / n, end = t + dur;
  const src = tone(ctx, 'sawtooth', t, end, f0), F1 = filt(ctx, 'bandpass', 700, 3.2), F2 = filt(ctx, 'bandpass', 1500, 4), g = ctx.createGain(), ns = nsrc(ctx, t, end, R), nb = filt(ctx, 'bandpass', 4200, 1.2), ng = ctx.createGain();
  const mg = megaphone(ctx, out, Math.min(0.6, v * 0.75)), drive = ctx.createGain(); drive.gain.value = 2.2 * k; g.connect(drive); ng.connect(drive); drive.connect(mg);
  src.connect(F1); src.connect(F2); const f1g = ctx.createGain(), f2g = ctx.createGain(); f1g.gain.value = 1; f2g.gain.value = 0.6; F1.connect(f1g); F2.connect(f2g); f1g.connect(g); f2g.connect(g);
  ns.connect(nb); nb.connect(ng);
  g.gain.setValueAtTime(0, t); ng.gain.setValueAtTime(0, t);
  for (let i = 0; i < n; i++) {
    const ts = t + i * d, w = VOW[(R() * VOW.length) | 0], stress = i % 3 === 0 || i === n - 2 ? 1.35 : 1, fe = f0 * (1 + 0.25 * Math.sin(i * 1.7 + R()) + (i === n - 2 ? 0.35 : 0)) * (R() < 0.15 ? 1.3 : 1);
    src.frequency.linearRampToValueAtTime(fe, ts + d * 0.3);
    F1.frequency.linearRampToValueAtTime(w[0], ts + d * 0.25); F2.frequency.linearRampToValueAtTime(w[1], ts + d * 0.25);
    if (R() < 0.6) { ng.gain.setValueAtTime(0, ts); ng.gain.linearRampToValueAtTime(v * 0.5, ts + 0.008); ng.gain.linearRampToValueAtTime(0, ts + 0.05 + R() * 0.04); }
    g.gain.setValueAtTime(0.0001, ts + 0.03); g.gain.linearRampToValueAtTime(v * stress, ts + 0.06); g.gain.linearRampToValueAtTime(v * 0.6 * stress, ts + d * 0.8); g.gain.linearRampToValueAtTime(0.0001, ts + d * 0.98);
  }
  src.frequency.linearRampToValueAtTime(f0 * 0.7, end);
  return dur + 0.05;
}
Object.assign(VOICES, {
  recnik(ctx, out, t, v, R) { return speech(ctx, out, t, v * 0.8, R, 135 + R() * 40, 1.3 + R() * 1.1); },
  recnice(ctx, out, t, v, R) { return speech(ctx, out, t, v * 0.8, R, 230 + R() * 50, 1.2 + R() * 1.0); },
  boss(ctx, out, t, v, R) { const d = speech(ctx, out, t, v * 0.6, R, 98 + R() * 20, 1.8 + R() * 1.2, 1.6); speech(ctx, out, t + 0.03, v * 0.25, R, 196 + R() * 30, d - 0.1, 1.2); return d; },
  // splasknutí: hvizd unikajícího vzduchu (sinus klesá 950 → 260 Hz s rychlým vibratem) a syčení
  pisk(ctx, out, t, v, R) {
    const d = 0.8 + R() * 0.5, o = tone(ctx, 'sine', t, t + d, 950); o.frequency.exponentialRampToValueAtTime(260, t + d); vib(ctx, o, t, t + d, 13 + R() * 6, 40);
    const g = env(ctx, out, [[t, 0], [t + 0.03, v * 0.7], [t + d * 0.7, v * 0.5], [t + d, 0]]); o.connect(g);
    const n = nsrc(ctx, t, t + d, R), b = filt(ctx, 'bandpass', 3200, 1.5), ng = env(ctx, out, [[t, 0], [t + 0.02, v * 0.6], [t + d, 0]]); b.frequency.exponentialRampToValueAtTime(900, t + d); n.connect(b); b.connect(ng);
    return d;
  },
  // prasknutí balonku: ostrý širokopásmový lusk 12 ms a krátké dunění
  prask(ctx, out, t, v, R) {
    const n = nsrc(ctx, t, t + 0.12, R), hp = filt(ctx, 'highpass', 900, 0.7), g = env(ctx, out, [[t, 0], [t + 0.002, v * 1.05], [t + 0.012, v * 0.35], [t + 0.09, 0]]); n.connect(hp); hp.connect(g);
    const o = tone(ctx, 'sine', t, t + 0.15, 150); o.frequency.exponentialRampToValueAtTime(55, t + 0.14); const og = env(ctx, out, [[t, 0], [t + 0.004, v], [t + 0.14, 0]]); o.connect(og);
    return 0.16;
  },
  // jásot davu na mítinku: šum přes „áá“ formanty s vlnami a potlesk (krátké lusky)
  jasot(ctx, out, t, v, R) {
    const d = 1.6 + R() * 1.2, n = nsrc(ctx, t, t + d, R), mix = env(ctx, out, [[t, 0], [t + 0.25, v * 0.8], [t + d * 0.6, v * 0.7], [t + d, 0]]);
    for (const [f, q, a] of [[750, 2.5, 1], [1250, 3, 0.6], [2600, 4, 0.25]]) { const b = filt(ctx, 'bandpass', f, q), bg = ctx.createGain(); bg.gain.value = a; n.connect(b); b.connect(bg); bg.connect(mix); }
    const c = nsrc(ctx, t, t + d, R), cb = filt(ctx, 'bandpass', 2400, 0.8), cg = ctx.createGain(); cg.gain.setValueAtTime(0, t);
    for (let x = t + 0.05; x < t + d - 0.05; x += 0.025 + R() * 0.05) { const a = v * (0.25 + R() * 0.35); cg.gain.setValueAtTime(0, x); cg.gain.linearRampToValueAtTime(a, x + 0.002); cg.gain.linearRampToValueAtTime(0, x + 0.018); }
    c.connect(cb); cb.connect(cg); cg.connect(out);
    return d;
  },
});
