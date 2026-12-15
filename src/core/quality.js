// Předvolby kvality (0.8.0). Čísla změřená v sandboxu (krajina 1234, render vypnutý, 2 jádra) – viz docs/ANALYZA_0.8.md:
//   0.7.0 (q 1,5, 1 cm, dohled 1 100 m): 1 976 uzlů, 1,02 M quadů, start 8,7 s
//   T460  (q 1,0, 4 cm, dohled   600 m):   848 uzlů, 0,51 M quadů, start 3,8 s
// q = poměr vzdálenosti a velikosti uzlu, kdy se dělí na jemnější (voxel na obrazovce ≈ 1/(32·q) rad);
// minL = nejjemnější kreslená úroveň (0 = 1 cm, 1 = 2 cm, 2 = 4 cm); phys = úroveň kolizí; range = dohled (m).
export const PRESETS = {
  t460: { name: 'T460 · 120 FPS', q: 1.0, minL: 3, range: 600, phys: 3, dof: true, shafts: 0, scale: 0.85, lowFx: true, info: 'voxely 8 cm u nohou, dohled 600 m, rozostření jako kamera v ½ rozlišení, kouř v ½ rozlišení' },
  bal: { name: 'Vyvážená', q: 1.25, minL: 2, range: 800, phys: 2, dof: true, shafts: 0.35, scale: 1.0, lowFx: true, info: '4 cm u nohou, dohled 800 m' },
  kino: { name: 'Kino (silné PC)', q: 1.5, minL: 1, range: 1100, phys: 1, dof: true, shafts: 0.5, scale: 1.0, lowFx: true, info: '2 cm u nohou, dohled 1,1 km, kamerové rozmazání' },
};
// účinné nastavení: předvolba, nebo „vlastní“ (posuvníky z Nastavení)
export function effective(S) {
  const P = PRESETS[S.preset];
  if (P) return { ...P, dof: S.dof ?? P.dof };      // rozostření jde vypnout i u předvolby
  return { name: 'vlastní', q: S.q, minL: S.minL ?? 3, range: S.range ?? 600, phys: Math.max(1, Math.min(3, S.minL ?? 3)), dof: !!S.dof, shafts: S.minL <= 2 ? 0.35 : 0, scale: S.scale, lowFx: S.lowFx !== false };
}
