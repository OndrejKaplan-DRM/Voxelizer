// Doplnění vnitřku vycpaného bloku 34³ z dat chunku 32³ (nebo jednolitou hodnotou) – běží ve workeru.
import { CS, CS2, PN, PN2 } from './const.js';
export function fillInterior(P, D, uni) {
  for (let z = 0; z < CS; z++) for (let y = 0; y < CS; y++) {
    const t = 1 + (y + 1) * PN + (z + 1) * PN2;
    if (D) { const s = y * CS + z * CS2; P.set(D.subarray(s, s + CS), t); } else P.fill(uni, t, t + CS);
  }
}
