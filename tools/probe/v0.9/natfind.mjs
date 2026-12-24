// najdi poblíž startu řeku, skalní město a vzorek objektů (Node, přímo generátor)
import { heightAt, waterAt, WORLDS } from '../../../src/world/gen.js';
import { featuresIn } from '../../../src/world/nature.js';
const seed = +(process.argv[2] || 1234), sea = WORLDS.krajina.sea;
let river = null, t0 = Date.now();
for (let r = 20; r < 3000 && !river; r += 20) for (let a = 0; a < 6.28; a += 20 / r) { const x = Math.cos(a) * r, z = Math.sin(a) * r; const w = waterAt('krajina', seed, x, z); if (w > sea + 0.5 && w > heightAt('krajina', seed, x, z) + 0.3) { river = [Math.round(x), Math.round(z), +w.toFixed(1), +heightAt('krajina', seed, x, z).toFixed(1)]; break; } }
console.log('řeka', river, (Date.now() - t0) + ' ms');
// objekty v okolí startu 200 × 200 m (prostředí jako v generátoru – zjednodušené: jen z gen.js přes featuresIn nelze bez env) – stačí kontrola řeky
const H = []; for (let i = -5; i <= 5; i++) H.push(+heightAt('krajina', seed, river[0] + i * 4, river[1]).toFixed(1)); console.log('profil přes řeku (po 4 m)', H.join(' '));
