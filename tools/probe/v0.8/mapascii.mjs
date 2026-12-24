// ASCII mapa území mise: . tráva, T les, ~ voda, ^ skála, C chata (zadaná), F zapálení, S start; 1 znak = 8 m
import { fuelMap } from '../../../src/world/gen.js';
import { MISSIONS } from '../../../src/game/missions.js';
const M = MISSIONS.find((m) => m.id === process.argv[2]);
const n = 320, R = fuelMap('krajina', 1234, M.cx - 160, M.cz - 160, n, 1);
const canopy = new Uint8Array(n * n); for (const t of R.trees) { const i = Math.floor(t.x - (M.cx - 160)), j = Math.floor(t.z - (M.cz - 160)); for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const q = (i + di) + (j + dj) * n; if (q >= 0 && q < n * n) canopy[q] = 1; } }
const marks = {}; const mk = (dx, dz, ch) => { const i = Math.floor((dx + 160) / 8), j = Math.floor((dz + 160) / 8); marks[i + ',' + j] = ch; };
for (const [dx, dz] of M.cabins) mk(dx, dz, 'C'); for (const [dx, dz] of M.ignite) mk(dx, dz, 'F'); mk(M.spawn[0], M.spawn[1], 'S');
let out = '   ' + Array.from({ length: 40 }, (_, i) => (i % 5 === 0 ? String((i * 8 - 160) / 10 | 0).padStart(1) : ' ')).join('') + '\n';
for (let j = 0; j < 40; j++) { let row = String(j * 8 - 160).padStart(4) + ' '; for (let i = 0; i < 40; i++) { if (marks[i + ',' + j]) { row += marks[i + ',' + j]; continue; } let g = 0, t = 0, w = 0, r = 0; for (let b = 0; b < 8; b++) for (let a = 0; a < 8; a++) { const q = (i * 8 + a) + (j * 8 + b) * n; if (R.fuel[q]) { if (canopy[q]) t++; else g++; } else if (R.elev[q] < 21.1) w++; else r++; } const m = Math.max(g, t, w, r); row += m === w ? '~' : m === r ? '^' : t > 20 ? 'T' : '.'; } out += row + '\n'; }
console.log(M.name, 'vítr', JSON.stringify(M.wind)); console.log(out);
