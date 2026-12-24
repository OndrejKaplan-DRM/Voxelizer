import { Ecology, KINDS } from '../../../src/game/ecology.js';
for (const hunt of [true, false]) {
  const E = new Ecology(7, 100); E.hunting = hunt; const rows = [];
  for (let y = 0; y < 80; y++) { E.run(24); if (y % 8 === 7) rows.push([y + 1, E.V.toFixed(2), ...KINDS.map((k) => Math.round(E.N(k)))].join(' ')); }
  console.log((hunt ? 'S MYSLIVCI' : 'BEZ MYSLIVCŮ') + '\nrok V ' + KINDS.join(' ') + '\n' + rows.join('\n'));
}
