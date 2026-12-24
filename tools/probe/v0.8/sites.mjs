// Hledání míst pro mise (seed 1234): podíl trávy, lesa, vody, skály a rovinky pro chaty v okně 320 m
import { fuelMap, heightAt, WORLDS } from '../../../src/world/gen.js';
const seed = 1234, n = 96, cell = 320 / n, out = [];
for (let gz = -6; gz <= 6; gz++) for (let gx = -6; gx <= 6; gx++) {
  const cx = gx * 220, cz = gz * 220, x0 = cx - 160, z0 = cz - 160;
  const F = fuelMap('krajina', seed, x0, z0, n, cell);
  let g = 0, w = 0, r = 0, s = 0, h = 0, hmin = 1e9, hmax = -1e9; for (let i = 0; i < n * n; i++) { if (F.fuel[i] === 1) g++; else if (F.fuel[i] === 3) s++; else if (F.elev[i] <= WORLDS.krajina.sea + 0.6) w++; else r++; h += F.elev[i]; hmin = Math.min(hmin, F.elev[i]); hmax = Math.max(hmax, F.elev[i]); }
  const N = n * n; out.push({ cx, cz, grass: +(g / N).toFixed(2), water: +(w / N).toFixed(2), rock: +(r / N).toFixed(2), trees: F.trees.length, relief: +(hmax - hmin).toFixed(0), hmean: +(h / N).toFixed(0) });
}
out.sort((a, b) => b.trees - a.trees);
for (const o of out.filter((o) => o.water < 0.25 && o.rock < 0.2)) console.log(JSON.stringify(o));
