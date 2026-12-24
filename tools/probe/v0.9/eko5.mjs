// ověření vzorců (300 let = 7 200 herních dní; herní den = 20 min → ~2 400 h skutečného času za desítky ms)
import { Ecology, KINDS } from '../../../src/game/ecology.js';
const run = (opt) => { const E = new Ecology(opt.seed || 7, 100); E.hunting = opt.hunt !== false; const Y = []; const t0 = performance.now();
  for (let y = 0; y < 300; y++) { for (let d = 0; d < 24; d++) { if (opt.noWolf) { const q = E.P.vlk; for (const c in q) q[c] = 0; } E.step(); if (d === 18) { const r = { V: E.V }; for (const k of KINDS) { r[k] = E.N(k); r[k + '_mix'] = E.mix(k); } Y.push(r); } } }
  return { E, Y, ms: performance.now() - t0 }; };
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length, sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
const xcorr = (a, b, L) => { const ma = mean(a), mb = mean(b), sa = sd(a), sb = sd(b); const r = []; for (let l = -L; l <= L; l++) { let s = 0, n = 0; for (let i = 0; i < a.length; i++) { const j = i + l; if (j < 0 || j >= b.length) continue; s += (a[i] - ma) * (b[j] - mb); n++; } r.push([l, s / n / (sa * sb + 1e-9)]); } return r; };
const out = {};
for (const [name, opt] of [['myslivci', {}], ['bez_myslivcu', { hunt: false }], ['bez_vlku', { noWolf: true }]]) {
  const { Y, ms } = run(opt), B = Y.slice(50);   // bez náběhu
  const st = {}; for (const k of ['V', ...KINDS]) { const a = B.map((r) => r[k]); st[k] = { m: +mean(a).toFixed(k === 'V' ? 2 : 0), cv: +(sd(a) / (mean(a) + 1e-9)).toFixed(2) }; }
  const lag = (prey, pred) => { const r = xcorr(B.map((x) => x[prey]), B.map((x) => x[pred]), 12); r.sort((p, q) => q[1] - p[1]); return r[0][0]; };
  out[name] = { ms: Math.round(ms), st, lag_srnec_vlk: lag('srnec', 'vlk'), lag_zajic_liska: lag('zajic', 'liska'),
    mix_srnec: Object.fromEntries(Object.entries(B[B.length - 1].srnec_mix).map(([k, v]) => [k, +v.toFixed(2)])), ext: KINDS.filter((k) => B.slice(-50).every((r) => r[k] < 1)) };
}
console.log(JSON.stringify(out, null, 1));
