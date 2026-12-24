// Ekosystém kraje (0.9.0): populace v třídách věk × pohlaví, krok = 1 herní den, rok = 24 dní (4 roční doby po 6 dnech).
// Čistý modul bez prohlížeče – běží ve hře (určuje hustoty a složení zvířat kolem hráče) i v testu 1000× a víc zrychleně.
//  • Tráva V (0..1) roste logisticky, spásají ji býložravci (Hollingova odezva II) → hustotní závislost a nosná kapacita.
//  • Porody jen na jaře (dny 0–5 roku), plodnost a přežití mláďat podle nasycení; samci umírají o 30 % častěji.
//  • Úmrtnost podle věku (mláďata > dospělí < staří, „vanová“ křivka), stáří = třída od věku `old`, max. věk `max`.
//  • Predace: vlci odezva Holling II, lišky III (všežravec: při málu kořisti loví hraboše – kořist má útočiště); kořist se loví úměrně zranitelnosti
//    (mláďata a staří 3×) → šelmy berou slabé. Hladová šelma méně rodí a víc umírá → cykly s posunem fáze.
//  • Myslivost: odstřel spárkaté zvěře nad normovaný stav na podzim a v zimě (vypínatelné – bez ní přemnožení a krach).
//  • Stanoviště (cap, ks/km²): úkryty, nory, voda, teritoria – nad ním roste úmrtnost; druhy na sdílené trávě tak koexistují.
//  • Malá populace: demografický šum (Poissonův) – může vymřít; z okolí se občas přistěhuje pár (imigrace).
const Y = 24;
export const SPEC = {
  // fec = mláďat na samici za rok, js = přežití mláďat do 1 roku, am = úmrtnost dospělých/rok, om = staří, old/max = roky
  // eat = spotřeba trávy (býložravci) nebo potřeba masa (šelmy, v biomase kořisti/rok), w = hmotnost (kg)
  srnec: { fec: 1.7, js: 0.62, am: 0.12, om: 0.45, old: 8, max: 13, eat: 1.0, w: 22, herb: true, hunt: 8, cap: 22 },
  jelen: { fec: 0.85, js: 0.7, am: 0.08, om: 0.35, old: 12, max: 18, eat: 3.2, w: 120, herb: true, hunt: 2, cap: 6 },
  zajic: { fec: 8.0, js: 0.3, am: 0.45, om: 0.85, old: 3, max: 6, eat: 0.25, w: 4, herb: true, cap: 30 },
  divocak: { fec: 4.2, js: 0.42, am: 0.22, om: 0.5, old: 7, max: 11, eat: 1.4, w: 70, herb: true, omni: 0.3, hunt: 2.5, cap: 7 },
  kachna: { fec: 7.0, js: 0.25, am: 0.42, om: 0.7, old: 4, max: 8, eat: 0.08, w: 1.1, herb: true, cap: 8 },
  vlk: { fec: 4.5, js: 0.55, am: 0.16, om: 0.45, old: 9, max: 13, need: 1700, bh: 250, w: 40, pred: { srnec: 1, jelen: 0.7, divocak: 0.5, zajic: 0.15 }, breedFrac: 0.35 },
  liska: { fec: 4.5, js: 0.4, am: 0.33, om: 0.6, old: 5, max: 9, need: 130, bh: 45, w: 7, pred: { zajic: 1, kachna: 0.8 }, alt: 0.85, altQ: 0.95, cap: 1.2, t3: true },
};
export const KINDS = Object.keys(SPEC);
const C = ['jf', 'jm', 'af', 'am', 'of', 'om'];   // mláďata, dospělí, staří × samice/samec
export class Ecology {
  // area = km² kraje; init = počty dospělých na km²
  constructor(seed = 1, area = 100) {
    this.area = area; this.V = 0.85; this.day = 0; this.s = seed >>> 0 || 1; this.hist = []; this.kills = {}; this.culled = {}; this.hunting = true;
    const D0 = { srnec: 9, jelen: 2.5, zajic: 18, divocak: 3, kachna: 6, vlk: 0.06, liska: 0.5 };
    this.P = {}; this.base = D0;
    for (const k of KINDS) { const n = D0[k] * area; this.P[k] = { jf: n * 0.15, jm: n * 0.15, af: n * 0.38, am: n * 0.32, of: n * 0.06, om: n * 0.04 }; this.kills[k] = 0; }
  }
  rnd() { this.s = (Math.imul(this.s ^ (this.s >>> 15), 1 | this.s) + 0x6d2b79f5) >>> 0; return ((this.s ^ (this.s >>> 14)) >>> 0) / 4294967296; }
  // Poissonův vzorek se střední hodnotou m (malá čísla přesně, velká normálně)
  pois(m) { if (m <= 0) return 0; if (m > 40) return Math.max(0, m + Math.sqrt(m) * this.gauss()); let L = Math.exp(-m), k = 0, p = 1; do { k++; p *= this.rnd(); } while (p > L); return k - 1; }
  gauss() { return Math.sqrt(-2 * Math.log(this.rnd() + 1e-12)) * Math.cos(6.2832 * this.rnd()); }
  N(k) { const q = this.P[k]; return q.jf + q.jm + q.af + q.am + q.of + q.om; }
  bio(k) { const q = this.P[k], s = SPEC[k]; return (q.jf + q.jm) * s.w * 0.35 + (q.af + q.am + q.of + q.om) * s.w; }
  // jeden den
  step() {
    const d = this.day % Y, spring = d < 6, A = this.area, P = this.P;
    // tráva: logistický růst (zima pomalá), spásání s nasycením
    const grow = [1.0, 1.3, 0.8, 0.25][Math.floor(d / 6)] * 6.0 / Y;   // tráva rychle obrůstá (r ≈ 6/rok v sezóně)
    let demand = 0; for (const k of KINDS) if (SPEC[k].herb) demand += SPEC[k].eat * this.N(k) / A;
    const Vg = Math.max(0, this.V - 0.12);                                            // kořeny a nespasitelný zbytek (refugium)
    const graze = demand * 0.0032 * Vg / (Vg + 0.25);                                 // Holling II na trávu
    const sat = Math.min(1, Vg / (Vg + 0.25) * 1.28);                                // nasycení býložravců 0..1
    this.V = Math.max(0.02, Math.min(1, this.V + grow * this.V * (1 - this.V) - graze));
    // šelmy: odezva Holling II na zranitelnou biomasu kořisti, rozdělení úlovků podle druhu a zranitelnosti
    const food = {};
    for (const pk of ['vlk', 'liska']) {
      const S = SPEC[pk], n = this.N(pk); if (n < 0.01) { food[pk] = 1; continue; }
      let avail = 0; const vul = {};
      for (const k in S.pred) { const q = P[k], w = SPEC[k].w, v = ((q.jf + q.jm) * 3 * w * 0.35 + (q.of + q.om) * 3 * w + (q.af + q.am) * w) * S.pred[k] / A; vul[k] = v; avail += v; }
      // příjem na šelmu: potřeba × B/(B + Bh) (Holling II, Bh = poloviční nasycení v kg/km²); lišky mají i hraboše (alt)
      // vlk: odezva II; liška (všežravec s hraboši): odezva III – při málu kořisti přejde na jinou potravu (kořist má útočiště)
      const want = n * S.need / Y, alt = S.alt || 0, sh = S.t3 ? avail * avail / (avail * avail + S.bh * S.bh) : avail / (avail + S.bh);
      const got = want * sh * (1 - alt);
      food[pk] = Math.min(1, sh * (1 - alt) + alt * (S.altQ || 0.85));
      // úlovky: biomasa got rozdělená podle vul, v rámci druhu slabí (mláďata a staří) 3× častěji
      for (const k in vul) {
        if (avail <= 0) break; let kg = got * vul[k] / avail; const q = P[k], w = SPEC[k].w;
        const vj = (q.jf + q.jm) * 3 * w * 0.35, vo = (q.of + q.om) * 3 * w, va = (q.af + q.am) * w, V = vj + vo + va; if (V <= 0) continue;
        const kj = kg * vj / V / (w * 0.35), ko = kg * vo / V / w, ka = kg * va / V / w;
        const cut = (a1, a2, n0) => { const t = P[k][a1] + P[k][a2]; if (t <= 0) return 0; const r = Math.min(1, n0 / t); P[k][a1] *= 1 - r; P[k][a2] *= 1 - r; return Math.min(n0, t); };
        this.kills[k] += cut('jf', 'jm', kj) + cut('of', 'om', ko) + cut('af', 'am', ka);
      }
    }
    // demografie: úmrtnost (denní z roční), stárnutí, porody na jaře
    for (const k of KINDS) {
      const S = SPEC[k], q = P[k], f = S.herb ? sat : food[k], crowd = S.cap ? 1 + 0.8 * Math.max(0, this.N(k) / (A * S.cap) - 1) : 1;   // stanoviště: hustota nad kapacitu (voda, nory, teritoria)
      const hungerM = (S.herb ? 1 + 2.2 * Math.max(0, 0.7 - f) : 1 + 4 * Math.max(0, 0.75 - f)) * crowd;
      const dm = (r) => 1 - Math.pow(1 - Math.min(0.99, r * hungerM), 1 / Y);
      const jm = 1 - S.js;
      q.jf -= this.pois(q.jf * dm(jm)); q.jm -= this.pois(q.jm * dm(jm * 1.15));
      q.af -= this.pois(q.af * dm(S.am)); q.am -= this.pois(q.am * dm(S.am * 1.3));
      q.of -= this.pois(q.of * dm(S.om)); q.om -= this.pois(q.om * dm(S.om * 1.25));
      // myslivost (regulace lovem jako u nás): na podzim a v zimě odstřel nad normovaný stav (hunt = ks/km²)
      if (this.hunting && S.hunt && d >= 12) { const over = this.N(k) / (A * S.hunt) - 1; if (over > 0) { const r = 1 - Math.pow(1 - Math.min(0.7, over * 0.8), 1 / 12); for (const c of C) { const n0 = this.pois(q[c] * r); q[c] -= n0; this.culled[k] = (this.culled[k] || 0) + n0; } } }
      for (const c of C) q[c] = Math.max(0, q[c]);
      // dospívání: letošní mláďata jsou na konci roku (zima → jaro) dospělá; stárnutí (podíl dospělých za rok 1/(old − 1))
      if (d === Y - 1) { q.af += q.jf; q.am += q.jm; q.jf = 0; q.jm = 0; }
      const ag = 1 / Math.max(1, S.old - 1) / Y; const tf = q.af * ag, tm = q.am * ag; q.af -= tf; q.of += tf; q.am -= tm; q.om += tm;
      // porody: jaro, samice dospělé (a staré s polovinou), samec v dosahu (aspoň 1 na 20 samic), nasycení
      if (spring && q.am + q.om > 0.5) {
        const mates = Math.min(1, (q.am + q.om) * 20 / Math.max(1, q.af + q.of)), br = S.breedFrac || 1;
        const born = this.pois((q.af + q.of * 0.5) * br * S.fec * Math.min(1, f * 1.15) * mates / 6);
        q.jf += born * 0.5; q.jm += born * 0.5;
      }
      // imigrace: vymřelý nebo skoro vymřelý druh se občas vrátí (pár z okolí)
      if (this.N(k) < 0.5 && this.rnd() < 0.004) { q.af += 1; q.am += 1; }
    }
    this.day++;
    if (this.day % 2 === 0) { const r = { day: this.day, V: +this.V.toFixed(3) }; for (const k of KINDS) r[k] = +this.N(k).toFixed(1); this.hist.push(r); if (this.hist.length > 4000) this.hist.shift(); }
  }
  run(days) { for (let i = 0; i < days; i++) this.step(); }
  // hustota na km² a složení – pro spawn kolem hráče
  density(k) { return this.N(k) / this.area; }
  mix(k) { const q = this.P[k], n = this.N(k) || 1; return { young: (q.jf + q.jm) / n, old: (q.of + q.om) / n, female: (q.jf + q.af + q.of) / n }; }
  // zvíře zabité ve světě (hráč, výbuch, oheň) ubere z kraje
  died(k, stage = 'a', sex = 'f') { const q = this.P[k]; if (!q) return; const c = (stage === 'j' ? 'j' : stage === 'o' ? 'o' : 'a') + (sex === 'm' ? 'm' : 'f'); q[c] = Math.max(0, q[c] - 1); }
  save() { return { V: this.V, day: this.day, P: this.P, s: this.s }; }
  load(o) { if (!o || !o.P) return; this.V = o.V; this.day = o.day; this.s = o.s || 1; for (const k of KINDS) if (o.P[k]) this.P[k] = { ...this.P[k], ...o.P[k] }; }
}
