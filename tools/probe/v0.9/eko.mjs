// 1000× a víc zrychlená simulace kraje: 300 let (7 200 dní), CSV pro grafy + kontrola vzorců
import { Ecology, KINDS } from '../../../src/game/ecology.js';
import fs from 'fs';
const runs = {};
for (const [name, opt] of [['plny', {}], ['bezvlku', { noWolf: true }], ['vlci_pryc', { cut: 150 }]]) {
  const E = new Ecology(7, 64); const t0 = performance.now();
  for (let d = 0; d < 300 * 24; d++) { if (opt.noWolf || (opt.cut && d >= opt.cut * 24)) { const q = E.P.vlk; for (const c in q) q[c] = 0; } E.step(); }
  runs[name] = { E, ms: performance.now() - t0 };
  fs.writeFileSync(`test/out/probe/eko_${name}.csv`, ['day,V,' + KINDS.join(',')].concat(E.hist.map((r) => [r.day, r.V, ...KINDS.map((k) => r[k])].join(','))).join('\n'));
}
console.log(Object.fromEntries(Object.entries(runs).map(([k, v]) => [k, { ms: Math.round(v.ms), end: Object.fromEntries(KINDS.map((s) => [s, Math.round(v.E.N(s))])), V: +v.E.V.toFixed(2) }])));
const E = new Ecology(7, 64); const rows = [];
for (let y = 0; y < 60; y++) { E.run(24); if (y % 5 === 4) rows.push([y + 1, E.V.toFixed(2), ...KINDS.map((k) => Math.round(E.N(k)))].join(' ')); }
console.log('rok V ' + KINDS.join(' ')); console.log(rows.join('\n'));
