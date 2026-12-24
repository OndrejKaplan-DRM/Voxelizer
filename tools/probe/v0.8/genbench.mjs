// Mikrobenchmark generátoru v Node: chunky kolem spawnu po úrovních
import { genChunk, heightAt } from '../../../src/world/gen.js';
import { lvlSize, CS } from '../../../src/core/const.js';
const seed = 1234; const res = {};
for (const L of [2, 3, 4, 5, 6, 7, 8, 9]) {
  const s = lvlSize(L), size = CS * s; let n = 0, ms = 0, uni = 0, colMs = 0;
  const R = L <= 4 ? 3 : 2;
  for (let cz = -R; cz < R; cz++) for (let cx = -R; cx < R; cx++) {
    const h = heightAt('krajina', seed, (cx + 0.5) * size, (cz + 0.5) * size);
    const cy0 = Math.floor((h - size) / size), cy1 = Math.floor((h + 20) / size);
    for (let cy = cy0 - 1; cy <= cy1; cy++) { const t = performance.now(); const r = genChunk('krajina', seed, L, cx, cy, cz, null); ms += performance.now() - t; n++; if (!r.data) uni++; }
  }
  res['L' + L] = { n, uni, avg: +(ms / n).toFixed(3) };
}
console.log(JSON.stringify(res));
