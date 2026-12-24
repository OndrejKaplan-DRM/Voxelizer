// ASCII mapa vody kolem bodu: ~ řeka (wl > moře), = moře, . souš; čísla = hloubka
import { heightAt, waterAt, WORLDS } from '../../../src/world/gen.js';
const [cx, cz, R = 300, st = 10] = process.argv.slice(2).map(Number), sea = WORLDS.krajina.sea;
let out = '';
for (let z = cz - R; z <= cz + R; z += st) { let row = ''; for (let x = cx - R; x <= cx + R; x += st * 0.5) { const h = heightAt('krajina', 1234, x, z), wl = waterAt('krajina', 1234, x, z); row += wl - h > 0.05 ? (wl > sea + 0.01 ? '~' : '=') : (Math.abs(x - cx) < st && Math.abs(z - cz) < st ? 'X' : '.'); } out += row + '\n'; }
console.log('sea', sea); console.log(out);
