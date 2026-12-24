// Zvuky přírody bez prohlížeče: každý hlas z src/audio/voices.js vyrenderovaný offline (node-web-audio-api).
// Metriky: délka, špička < 1, NaN, dominantní kmitočet (DFT nejhlasitějšího okna) v pásmu skutečného druhu.
import { OfflineAudioContext } from 'node-web-audio-api';
import { VOICES } from '../src/audio/voices.js';
import fs from 'fs';
const SR = 48000, OUT = 'test/out/zvuky'; fs.mkdirSync(OUT, { recursive: true });
// pásma (Hz) podle nahrávek druhů (kos 1,5–3 kHz, pěnkava 2–6 kHz, koňadra 3–5 kHz, kukačka ~0,5–0,8 kHz, puštík ~0,4–0,6 kHz (samice ~1,5 kHz),
// cvrček polní 4–5 kHz, troubení jelena formanty 0,2–1,5 kHz, štěkání srnce ~0,5–1,5 kHz, kachna 1–2,5 kHz)
const BAND = { kos: [1300, 3200], penkava: [2000, 6200], sykora: [2700, 5200], kukacka: [450, 820], datel: [700, 1700], vrana: [700, 3000], pustik: [350, 2000],
  cvrcek: [4000, 5300], zaba: [300, 2900], bzz: [150, 1600], jelen: [150, 1600], srnec: [400, 1700], divocak: [100, 1000], liska: [500, 2700], kachna: [700, 2700],
  // Hon: řeč přes megafon (pásmo 450–3 400 Hz), hvizd splasknutí, lusk prasknutí, jásot (formant „á“)
  recnik: [400, 3500], recnice: [400, 3500], boss: [300, 3500], pisk: [240, 1000], prask: [60, 8000], jasot: [500, 3000] };
const bad = [], R = {};
function seeded(s) { return () => { s = (Math.imul(s ^ (s >>> 15), 1 | s) + 0x6d2b79f5) >>> 0; return ((s ^ (s >>> 14)) >>> 0) / 4294967296; }; }
function domFreq(x, i0, N) {   // DFT s Hannovým oknem, krok 10 Hz do 8 kHz
  let best = 0, bf = 0;
  for (let f = 60; f < 8000; f += 10) { let re = 0, im = 0; const w = 2 * Math.PI * f / SR; for (let i = 0; i < N; i += 2) { const v = x[i0 + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); re += v * Math.cos(w * i); im += v * Math.sin(w * i); } const p = re * re + im * im; if (p > best) { best = p; bf = f; } }
  return bf;
}
function wav(path, x) {
  const b = Buffer.alloc(44 + x.length * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(x[i] * 32767))), 44 + i * 2); fs.writeFileSync(path, b);
}
for (const k of Object.keys(VOICES)) {
  for (const seed of [7, 1234]) {
    const ctx = new OfflineAudioContext(1, SR * 9, SR), g = ctx.createGain(); g.connect(ctx.destination);
    const dur = VOICES[k](ctx, g, 0.1, 0.5, seeded(seed)), buf = await ctx.startRendering(), x = buf.getChannelData(0);
    let peak = 0, nan = 0; for (let i = 0; i < x.length; i++) { const v = x[i]; if (v !== v) nan++; else if (Math.abs(v) > peak) peak = Math.abs(v); }
    // aktivní délka: okna 10 ms nad −40 dB vůči špičce; nejhlasitější okno 85 ms pro kmitočet
    const W = 480; let first = -1, last = -1, bi = 0, be = 0;
    for (let i = 0; i + W < x.length; i += W) { let e = 0; for (let j = 0; j < W; j++) e += x[i + j] * x[i + j]; e = Math.sqrt(e / W); if (e > peak * 0.01) { if (first < 0) first = i; last = i + W; } if (e > be) { be = e; bi = i; } }
    const N = 4096, i0 = Math.max(0, Math.min(x.length - N, bi - N / 2)), f = domFreq(x, i0, N), act = (last - first) / SR;
    const r = { dur: +dur.toFixed(2), act: +act.toFixed(2), peak: +peak.toFixed(3), f };
    R[k + '#' + seed] = r;
    if (seed === 7) wav(`${OUT}/${k}.wav`, x.subarray(0, Math.min(x.length, Math.ceil((dur + 0.4) * SR))));
    if (nan) bad.push(k + ': NaN ' + nan);
    if (!(peak > 0.02)) bad.push(k + ': ticho ' + peak);
    if (peak >= 1) bad.push(k + ': ořez ' + peak);
    if (!(act > 0.08) || act > dur + 0.6) bad.push(k + ': délka ' + JSON.stringify(r));
    const [lo, hi] = BAND[k] || [0, 1e9]; if (f < lo || f > hi) bad.push(`${k}: kmitočet ${f} Hz mimo ${lo}–${hi}`);
  }
}
// ve hře: režie za svítání v lese zpívá, po výbuchu les ztichne a ozvou se vrány, zvířata mají hlas, bez chyb stránky
if (!process.env.NOBROWSER) {
  const { serve, open } = await import('./h.mjs');
  const srv = await serve(); const { browser, page, errs } = await open();
  await page.mouse.click(8, 8);
  await page.evaluate(() => { window.__vox.app.hold = true; window.__vox.app.startWorld('krajina', 1234); });
  for (let i = 0; i < 400; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.spawned && v.app.world.stats().pending === 0; }); if (ok) break; await page.waitForTimeout(100); }
  R.game = await page.evaluate(async () => {
    const v = window.__vox, w = v.app.world, ctx = v.AU.ctx; if (ctx && ctx.state !== 'running') await ctx.resume();
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    w.sky.t = 0.27; w.eco.day = 0;                       // jarní svítání: ranní sbor
    // režie: počítá se, co chtěla zahrát (req); kolik skutečně hrálo, omezuje počet souběžných hlasů v reálném čase
    const bird = (o) => ['kos', 'penkava', 'sykora', 'kukacka', 'datel', 'vrana', 'pustik'].reduce((s, k) => s + (o[k] || 0), 0);
    const p0 = { ...v.nature().reqBy }; for (let i = 0; i < 40; i++) { v.step(1 / 10, 10); await wait(20); }
    const by0 = { ...v.nature().reqBy }, dawn = bird(by0) - bird(p0), al0 = v.nature().alarm;
    w.nature.scare(1, w.player.p); for (let i = 0; i < 40; i++) { v.step(1 / 10, 10); await wait(20); }
    const by1 = { ...v.nature().reqBy }, crows = (by1.vrana || 0) - (by0.vrana || 0), alarms = v.nature().alarm - al0, after = bird(by1) - bird(by0) - alarms;
    w.sky.t = 0.5; w.nature.quiet = 0; const pn = { ...v.nature().reqBy }; for (let i = 0; i < 40; i++) { v.step(1 / 10, 10); await wait(20); }
    const noon = bird(v.nature().reqBy) - bird(pn);
    return { state: ctx && ctx.state, dawn, after, crows, alarms, noon, by1, st: v.nature(), senv: w.senv };
  });
  if (R.game.state !== 'running') bad.push('zvuk neběží: ' + R.game.state);
  else {
    if (!(R.game.dawn >= 4)) bad.push('za svítání málo ptáků ' + JSON.stringify(R.game));
    if (!(R.game.dawn > R.game.noon)) bad.push('ranní sbor není silnější než poledne ' + R.game.dawn + ' vs ' + R.game.noon);
    if (!(R.game.crows >= 1)) bad.push('po výbuchu se neozvaly vrány ' + R.game.crows);
    if (!(R.game.after <= Math.max(2, R.game.dawn * 0.4))) bad.push('les po výbuchu neztichl ' + JSON.stringify(R.game));
    if (!(R.game.st.played > 0)) bad.push('nic nehrálo');
  }
  const pe = errs.filter((e) => /PAGEERROR/.test(e)); if (pe.length) bad.push(pe[0]);
  await browser.close(); srv.close();
}
console.log(JSON.stringify(R));
if (bad.length) { console.log('FAIL ' + bad.join('; ')); process.exit(1); } else console.log('OK');
