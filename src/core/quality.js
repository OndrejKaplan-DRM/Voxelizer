// Předvolby kvality (0.8.0). Čísla změřená v sandboxu (krajina 1234, render vypnutý, 2 jádra) – viz docs/ANALYZA_0.8.md:
//   0.7.0 (q 1,5, 1 cm, dohled 1 100 m): 1 976 uzlů, 1,02 M quadů, start 8,7 s
//   T460  (q 1,0, 4 cm, dohled   600 m):   848 uzlů, 0,51 M quadů, start 3,8 s
// q = poměr vzdálenosti a velikosti uzlu, kdy se dělí na jemnější (voxel na obrazovce ≈ 1/(32·q) rad);
// minL = nejjemnější kreslená úroveň (0 = 1 cm, 1 = 2 cm, 2 = 4 cm); phys = úroveň kolizí; range = dohled (m).
export const PRESETS = {
  t460: { name: 'T460 · 120 FPS', q: 1.0, minL: 2, range: 600, phys: 2, dof: false, scale: 0.85, lowFx: true, info: 'voxely 4 cm u nohou, dohled 600 m, bez rozmazání, kouř v ½ rozlišení' },
  bal: { name: 'Vyvážená', q: 1.25, minL: 1, range: 800, phys: 1, dof: false, scale: 1.0, lowFx: true, info: '2 cm u nohou, dohled 800 m' },
  kino: { name: 'Kino (silné PC = vzhled 0.7.0)', q: 1.5, minL: 0, range: 1100, phys: 1, dof: true, scale: 1.0, lowFx: true, info: '1 cm u nohou, dohled 1,1 km, kamerové rozmazání' },
};
// účinné nastavení: předvolba, nebo „vlastní“ (posuvníky z Nastavení)
export function effective(S) {
  const P = PRESETS[S.preset];
  if (P) return { ...P };
  return { name: 'vlastní', q: S.q, minL: S.minL ?? 2, range: S.range ?? 600, phys: Math.max(1, Math.min(2, S.minL ?? 2)), dof: !!S.dof, scale: S.scale, lowFx: S.lowFx !== false };
}
