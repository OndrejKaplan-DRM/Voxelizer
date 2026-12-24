// Fyzika povrchového výbuchu nálože TNT – samostatný modul bez závislostí (znovupoužitelný v dalších projektech).
// Vše v SI (m, kg, s, Pa) pokud není řečeno jinak. W = ekvivalent TNT v kg, Z = R / W^(1/3) (m/kg^(1/3)).
//
// Zdroje:
//  - Vzdušná rázová vlna, polokulový výbuch na zemi: Kingery & Bulmash (1984), zjednodušené fity Swisdak (1994),
//    „Simplified Kingery Airblast Calculations“, NSWC (koeficienty převzaty z balíčku kingery-bulmash, MIT).
//    ln(y) = Σ c_i (ln Z)^i ; přetlak [kPa], impuls [kPa·ms]/W^(1/3), trvání a příchod [ms]/W^(1/3), rychlost čela [km/s].
//  - Dynamický tlak (vítr za čelem): q = 5/2 · P² / (7·P0 + P) (Rankine–Hugoniot pro vzduch, γ = 1,4).
//  - Kráter kontaktní nálože na zemině: průměr D ≈ 0,8 · W^(1/3) m (Ambrosini a kol. 2002; souhlasí s Oklahoma City 1995:
//    ~1 800 kg ANFO ≈ 1 500 kg TNT → 9 m × 2,4 m), hloubka ≈ 0,27 D, val ≈ 0,1 D, výhoz do ~3 poloměrů, tloušťka ∝ (r/R)^-3.
//  - Ohnivá koule: průměr ≈ 3,86 · W^0,32 m (empirie pro rychlé uvolnění energie, NASA / Gayle & Bransford);
//    svítí ~0,1·W^(1/3) s, pak se mění v saze (TNT má záporný kyslíkový bilanc → hodně černého kouře).
//  - Úlomky a výhoz: dolet nejvzdálenějších ≈ 25 · W^(1/3) m (řád DDESB TP-21; pro >~45 kg mez 1 250 ft = 381 m).
//  - Poškození (krátké HE impulzy): bubínek 35 kPa práh / 100 kPa 50 %; plíce 70 kPa práh, 1 % smrtnost ~200 kPa,
//    50 % ~ 300 kPa (Bowen; FM 8-9); okna 1–7 kPa; stromy: listí 10–20 kPa, zlomení kmene ~50 kPa, vyvrácení/rozmetání >140 kPa.
//  - Přenos výbuchu na jinou nálož vzduchem: až při Z < ~0,6 (rozestupy proti přenosu v řádu 1,1–2 ft/lb^(1/3)).
//  - Výstup oblaku: výška ~18·W^(1/3) m, časová konstanta ~3,5·W^(1/6) s (odhad podle ~3 km oblaku Minor Scale 4 800 t
//    a fotografií malých náloží; nejistota ±50 %).

const P0 = 101.325;   // kPa

function kb(Z, c) { const L = Math.log(Z); let s = 0, p = 1; for (let i = 0; i < c.length; i++) { s += c[i] * p; p *= L; } return Math.exp(s); }
const clampZ = (Z, a, b) => Math.min(b, Math.max(a, Z));

// přetlak čela [kPa]
export function overpressure(Z) {
  if (Z < 0.2) return kb(0.2, [7.2106, -2.1069, -0.3229, 0.1117, 0.0685]) * Math.pow(0.2 / Z, 1.5);
  if (Z <= 2.9) return kb(Z, [7.2106, -2.1069, -0.3229, 0.1117, 0.0685]);
  if (Z <= 23.8) return kb(Z, [7.5938, -3.0523, 0.40977, 0.0261, -0.01267]);
  return kb(Math.min(Z, 1e4), [6.0536, -1.4066]);
}
// kladný impuls [kPa·ms] (už vynásobený W^(1/3))
export function impulse(Z, W) {
  const k = Math.cbrt(W); Z = Math.max(Z, 0.2);
  if (Z <= 0.96) return kb(Z, [5.522, 1.117, 0.6, -0.292, -0.087]) * k;
  if (Z <= 2.38) return kb(Z, [5.465, -0.308, -1.464, 1.362, -0.432]) * k;
  if (Z <= 33.7) return kb(Z, [5.2749, -0.4677, -0.2499, 0.0588, -0.00554]) * k;
  return kb(Math.min(Z, 1e4), [5.9825, -1.062]) * k;
}
// trvání kladné fáze [ms]
export function duration(Z, W) {
  const k = Math.cbrt(W); Z = clampZ(Z, 0.2, 40);
  if (Z <= 1.02) return kb(Z, [0.5426, 3.2299, -1.5931, -5.9667, -4.0815, -0.9149]) * k;
  if (Z <= 2.8) return kb(Z, [0.5440, 2.7082, -9.7354, 14.3425, -9.7791, 2.8535]) * k;
  return kb(Z, [-2.4608, 7.1639, -5.6215, 2.2711, -0.44994, 0.03486]) * k;
}
// čas příchodu čela [s]; za Z > 40 dál zvukem
export function arrival(R, W) {
  const k = Math.cbrt(W), Z = R / k;
  if (Z < 0.06) return 0;
  if (Z <= 1.5) return kb(Z, [-0.7604, 1.8058, 0.1257, -0.0437, -0.0310, -0.00669]) * k / 1000;
  if (Z <= 40) return kb(Z, [-0.7137, 1.5732, 0.5561, -0.4213, 0.1054, -0.00929]) * k / 1000;
  return kb(40, [-0.7137, 1.5732, 0.5561, -0.4213, 0.1054, -0.00929]) * k / 1000 + (R - 40 * k) / 343;   // dál zvukem (bez rekurze: 40·k/k může být > 40)
}
// poloměr čela v čase t (inverze příchodu bisekcí)
export function shockRadius(t, W) {
  if (t <= 0) return 0;
  let a = 0, b = 50 * Math.cbrt(W) + 400 * t + 10;
  for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (arrival(m, W) < t) a = m; else b = m; }
  return (a + b) / 2;
}
export const dynamicPressure = (P) => 2.5 * P * P / (7 * P0 + P);   // kPa

// vzdálenost, kde přetlak klesne na P [kPa] (bisekce, přetlak monotónně klesá)
export function rangeAt(P, W) {
  const k = Math.cbrt(W); let a = 0.05, b = 5000;
  for (let i = 0; i < 60; i++) { const m = Math.sqrt(a * b); if (overpressure(m) > P) a = m; else b = m; }
  return Math.sqrt(a * b) * k;
}

// úplný popis jednoho výbuchu; soil: 1 zemina, 0,55 skála, 1,15 písek
export function blastInfo(W, soil = 1) {
  const k = Math.cbrt(W);
  const D = 0.8 * k * Math.cbrt(soil);
  const fb = 3.86 * Math.pow(W, 0.32) / 2;
  return {
    W, k,
    crater: { R: D / 2, depth: 0.27 * D * soil, lip: 0.1 * D, ejecta: 1.5 * D },          // poloměr, hloubka, výška valu, dosah souvislého výhozu
    fireball: { R: fb, tGrow: 0.012 * k + 0.02, tGlow: 0.1 * k + 0.15 },
    cloud: { H: 18 * k, tau: 3.5 * Math.pow(W, 1 / 6), R: 0.55 * fb },
    debrisMax: 25 * k,
    sympathetic: 0.6 * k,
    ranges: {   // vzdálenosti [m] pro meze přetlaku
      total: rangeAt(300, W), lung: rangeAt(70, W), ear: rangeAt(35, W), uproot: rangeAt(140, W), snap: rangeAt(50, W),
      strip: rangeAt(20, W), leaves: rangeAt(10, W), glass: rangeAt(5, W), knock: rangeAt(15, W), audibleShock: rangeAt(0.5, W),
    },
  };
}

// účinek na člověka ve vzdálenosti R: přetlak, impuls, rychlost odhození (CdA ≈ 0,8 m², m ≈ 80 kg), zranění 0..1+
export function humanEffect(R, W, { CdA = 0.8, m = 80 } = {}) {
  const Z = R / Math.cbrt(W), P = overpressure(Z), td = duration(Z, W) / 1000, q = dynamicPressure(P);
  const Iq = q * 1000 * td / 3;                   // Pa·s; dynamický tlak klesá zhruba s druhou mocninou
  const v = CdA * Iq / m;
  const ear = Math.max(0, Math.min(1, (P - 35) / 65));
  const lung = Math.max(0, (P - 70) / 230);       // 1 = ~50 % smrtnost
  return { P, Iq, v, ear, lung, t: arrival(R, W), td };
}

// účinek na materiál (pevnost v kPa, při které se voxel uvolní)
export const STRENGTH = { listi: 12, sklo: 6, travicka: 8, prkna: 70, kmen: 160, cihla: 220, kamen: 600, mramor: 600, zlato: 900, default: 300 };

// pomocné: seedovaný generátor
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
