// Tekoucí voda v sandboxu (0.9.0): buňkový automat na mřížce stavební jednotky u (T460 8 cm).
//  • Voda „pozná“, kde je níž: buňka nejdřív padá dolů; když nemůže, hledá v okolí 4 buněk místo se spádem (prázdno
//    pod sousedem do 4 buněk) a teče jen tam, bez ztráty síly – stéká po svahu, korytem a do děr; teprve na rovině se
//    rozlévá do stran a slábne (síla 7 → 1), takže tvoří kaluže a tůně, ne nekonečnou vrstvu.
//  • Moře, jezera a řeky jsou nevyčerpatelné (vykopaný kanál z řeky se naplní celý); položená voda má sílu 7, steče
//    po svahu (bez ztráty) a na rovině se rozlije do kaluže.
//  • Rozpočet: nejvýš 48 přesunů na krok (12,5 kroku/s) a 6 000 tekoucích buněk na svět – úpravy jdou do světa
//    v dávce s jedním commit() na krok.
import { B } from '../core/palette.js';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
export class WaterFlow {
  constructor(wm) { this.wm = wm; this.q = []; this.inq = new Set(); this.lvl = new Map(); this.done = new Set(); this.t = 0; this.cells = 0; this.moves = 0; this.MAXC = 6000; }
  get u() { return this.wm.blockUnit(); }
  key(x, y, z) { return x + ',' + y + ',' + z; }
  // hodnota buňky (střed buňky ve voxelech L0): 0 prázdno, voda, jinak pevné; −1 nenačteno
  at(x, y, z) { const u = this.u, h = u >> 1; return this.wm.lod.sample(x * u + h, y * u + h, z * u + h); }
  wet(v) { return v === B.voda; }
  // buňka (x, y, z) a její sousedé k přezkoumání
  wake(x, y, z) {
    for (const [a, b, c] of [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const k = this.key(x + a, y + b, z + c); if (this.inq.has(k)) continue;
      this.inq.add(k); this.q.push([x + a, y + b, z + c]);
    }
  }
  // oblast ve voxelech L0 (po kopání, po položení vody): probudit všechny vodní buňky na jejím okraji
  wakeBox(x0, y0, z0, x1, y1, z1) {
    const u = this.u, a = Math.floor(x0 / u) - 1, b = Math.floor(y0 / u) - 1, c = Math.floor(z0 / u) - 1, A = Math.floor(x1 / u) + 1, Bq = Math.floor(y1 / u) + 1, C = Math.floor(z1 / u) + 1;
    if ((A - a) * (Bq - b) * (C - c) > 4000) return;
    for (let z = c; z <= C; z++) for (let y = b; y <= Bq; y++) for (let x = a; x <= A; x++) if (this.wet(this.at(x, y, z))) this.wake(x, y, z);
  }
  // položená voda: konečná (síla 7) – steče a rozlije se, ale nezaplaví celý svah jako pramen
  placed(x0, y0, z0, x1, y1, z1) {
    const u = this.u;
    for (let z = Math.floor(z0 / u); z <= Math.floor(z1 / u); z++) for (let y = Math.floor(y0 / u); y <= Math.floor(y1 / u); y++) for (let x = Math.floor(x0 / u); x <= Math.floor(x1 / u); x++) { this.lvl.set(this.key(x, y, z), 7); this.wake(x, y, z); }
  }
  put(x, y, z, L) {
    const u = this.u, w = this.wm;
    w.region(x * u, y * u, z * u, x * u + u - 1, y * u + u - 1, z * u + u - 1, (X, Y, Z, v) => (!v ? B.voda : undefined));
    const k = this.key(x, y, z); this.lvl.set(k, L); this.done.delete(k); this.cells++; this.moves++; this.wake(x, y, z);
  }
  level(x, y, z) { const L = this.lvl.get(this.key(x, y, z)); return L == null ? 8 : L; }   // nezaznamenaná voda = zdroj (moře, řeka, položená)
  // spád u souseda: kolik buněk pod ním je prázdno (0 = rovina)
  drop(x, y, z) { let d = 0; while (d < 4 && this.at(x, y - d - 1, z) === 0) d++; return d; }
  update(dt) {
    this.t += dt; if (this.t < 0.08 || !this.q.length) return; this.t = 0;
    let budget = 48, n = this.q.length;
    while (n-- > 0 && budget > 0 && this.q.length) {
      const [x, y, z] = this.q.shift(), k = this.key(x, y, z); this.inq.delete(k);
      if (this.done.has(k) || !this.wet(this.at(x, y, z))) continue;      // každá buňka vytéká jen jednou → potok, ne rozlitá plachta
      if (this.cells >= this.MAXC) { this.q.length = 0; this.inq.clear(); break; }
      const L = this.level(x, y, z);
      const below = this.at(x, y - 1, z);
      if (below === 0) { this.done.add(k); this.put(x, y - 1, z, L); budget--; continue; }          // padá (síla zůstává)
      if (below < 0) continue;                                                     // nenačteno: počkat
      // spád v okolí → téct jen tam (po svahu dolů, plnou silou)
      let best = null, bd = 0;
      for (const [a, c] of DIRS) { if (this.at(x + a, y, z + c) !== 0) continue; const d = this.drop(x + a, y, z + c); if (d > bd) { bd = d; best = [x + a, z + c]; } }
      if (best) { this.done.add(k); this.put(best[0], y, best[1], L); budget--; continue; }
      // rovina: rozlít do stran, slábne
      if (L > 1 && this.wet(below) === false) { this.done.add(k); for (const [a, c] of DIRS) if (this.at(x + a, y, z + c) === 0) { this.put(x + a, y, z + c, L - 1); budget--; } }
    }
    if (this.moves) { this.wm.commit(); this.moves = 0; }
  }
  get active() { return this.q.length; }
}
