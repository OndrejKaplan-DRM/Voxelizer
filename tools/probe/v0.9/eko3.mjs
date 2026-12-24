import { Ecology, KINDS } from '../../../src/game/ecology.js';
for (const [name, rm] of [['bez lišek', ['liska']], ['vše', []]]) {
  const E = new Ecology(7, 64); const rows = [];
  for (let y = 0; y < 12; y++) { for (let d = 0; d < 24; d++) { for (const k of rm) { const q = E.P[k]; for (const c in q) q[c] = 0; } E.step(); if (y < 2 && d % 6 === 5) { const q = E.P.zajic; rows.push(`r${y} d${d} V${E.V.toFixed(2)} zajic j${Math.round(q.jf + q.jm)} a${Math.round(q.af + q.am)} o${Math.round(q.of + q.om)} kills${Math.round(E.kills.zajic)}`); } } if (y >= 2) rows.push(`r${y} zajic ${Math.round(E.N('zajic'))} liska ${Math.round(E.N('liska'))} kachna ${Math.round(E.N('kachna'))}`); }
  console.log(name + '\n' + rows.join('\n'));
}
