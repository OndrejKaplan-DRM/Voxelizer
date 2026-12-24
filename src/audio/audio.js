// Zvuk: banka CC0 klipů z Arény v2 + syntetický vítr a podvodní tlumení. Kontext až po gestu uživatele.
import { Bank } from './bank.js';

export const AU = { ctx: null, vol: 0.8, under: false };
let listenerFn = null;
export function setListener(fn) { listenerFn = fn; AU.listener = fn; }

export function initAudio() {
  if (AU.ctx) { if (AU.ctx.state === 'suspended') AU.ctx.resume(); return; }
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    AU.ctx = ctx;
    // skrytá karta: zvuk (vítr, prostředí) se uspí, po návratu probudí
    document.addEventListener('visibilitychange', () => { if (document.hidden) ctx.suspend(); else ctx.resume(); });
    AU.master = ctx.createGain(); AU.master.gain.value = AU.vol * 0.8;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5;
    AU.lp = ctx.createBiquadFilter(); AU.lp.type = 'lowpass'; AU.lp.frequency.value = 20000;
    AU.master.connect(AU.lp); AU.lp.connect(comp); comp.connect(ctx.destination);
    // dozvuk (krátký, pro jeskyně silnější)
    AU.bus = ctx.createGain(); AU.bus.gain.value = 0.25;
    const cv = ctx.createConvolver(); const len = ctx.sampleRate * 1.6, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    cv.buffer = ir; AU.bus.connect(cv); AU.wet = ctx.createGain(); AU.wet.gain.value = 0.18; cv.connect(AU.wet); AU.wet.connect(AU.master);
    // vítr (šum přes pásmovou propust s pomalým LFO)
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = nb; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.value = 420;
    AU.wind = ctx.createGain(); AU.wind.gain.value = 0.0;
    src.connect(bp); bp.connect(AU.wind); AU.wind.connect(AU.master); src.start();
    AU.windF = bp;
    AU.amb = ctx.createGain(); AU.amb.gain.value = 0.6; AU.amb.connect(AU.master);
    Bank.attach(ctx, AU.master, AU.amb, AU.bus, () => listenerFn && listenerFn(), null);
  } catch (e) { AU.ctx = null; console.warn('zvuk nejde', e); }
}
export function setVolume(v) { AU.vol = v; if (AU.master) AU.master.gain.value = v * 0.8; }
// prostředí: výška nad terénem → vítr, pod vodou → tlumení, uzavřenost → dozvuk
export function ambience({ wind = 0, under = false, cave = 0 }) {
  if (!AU.ctx) return;
  const t = AU.ctx.currentTime;
  AU.wind.gain.setTargetAtTime(Math.min(0.12, wind), t, 0.8);
  AU.windF.frequency.setTargetAtTime(300 + wind * 2500, t, 1.0);
  if (!(AU.deaf && t < AU.deaf.until)) AU.lp.frequency.setTargetAtTime(under ? 520 : 20000, t, 0.08);
  AU.wet.gain.setTargetAtTime(0.12 + cave * 0.5, t, 0.5);
  AU.under = under;
}
export function sfx(name, pos, opts) {
  if (!AU.ctx) return false;
  return Bank.play(name, pos, opts);
}
// pískání v uších po tlakové vlně: tón ~3,9 kHz a utlumení ostatních zvuků (dolní propust), návrat za `sec` sekund
export function tinnitus(sec, strength = 1) {
  const ctx = AU.ctx; if (!ctx) return;
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.value = 3700 + Math.random() * 500; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05 * strength, t + 0.05);
  g.gain.setTargetAtTime(0, t + sec * 0.3, sec * 0.25); o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + sec * 1.6);
  AU.deaf = { until: t + sec, f: 300 + 1200 * (1 - strength) };
  AU.lp.frequency.cancelScheduledValues(t); AU.lp.frequency.setValueAtTime(AU.deaf.f, t); AU.lp.frequency.setTargetAtTime(20000, t + sec * 0.4, sec * 0.35);
}
export function bankStats() { return Bank.stats(); }
