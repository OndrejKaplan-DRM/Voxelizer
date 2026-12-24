import { Ecology, KINDS } from '../../../src/game/ecology.js';
const E = new Ecology(7, 64); const keep = ['zajic'];
for (const k of KINDS) if (!keep.includes(k)) { const q = E.P[k]; for (const c in q) q[c] = 0; }
const rows = [];
for (let y = 0; y < 10; y++) { for (let d = 0; d < 24; d++) { for (const k of KINDS) if (!keep.includes(k)) { const q = E.P[k]; for (const c in q) q[c] = 0; } E.step(); if (y < 2 && d % 3 === 2) { const q = E.P.zajic; rows.push(`r${y} d${d} V${E.V.toFixed(2)} j${Math.round(q.jf + q.jm)} af${Math.round(q.af)} am${Math.round(q.am)} o${Math.round(q.of + q.om)}`); } } rows.push(`rok ${y + 1}: ${Math.round(E.N('zajic'))}`); }
console.log(rows.join('\n'));
