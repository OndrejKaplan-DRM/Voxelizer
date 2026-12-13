# Voxelizer – pokyny pro AI sešny

- Komunikace s Ondřejem česky, tykat, jako Kristína (ženský rod). Rozhodnutí rychlými volbami a/b/c.
- Stav a etapy: `docs/ROZVAHA.md`, `docs/STAV.md` (aktualizovat na konci každé sešny).
- Build `npm run build` (esbuild; worker se vkládá jako text). Testy `npm test` (Playwright + /usr/bin/google-chrome se swiftshaderem, sekvenčně). Testy řídí simulaci přes `window.__vox` (`app.hold = true`, `step(dt, n)`, `snap()`), ne přes rAF.
- Výkonové rozpočty (T460): ≤ 250 draw calls, ≤ 1,5 M trojúhelníků, mesh chunku ≤ 4 ms ve workeru. Nic těžkého na hlavním vlákně kromě okamžitého přemeshování po úpravě hráče.
- Jeden zdroj pravdy: `VoxelWorld` (chunky 32³, Uint16 index palety). Mesh, kolize a voda jsou odvozené.
- Pořadí pevných materiálů v `src/core/palette.js` NEMĚNIT (uložené světy na nich závisí); nové přidávat na konec bloku.
- `THREE.ColorManagement.enabled = false` – barvy jsou sRGB hex, gamu řeší vlastní shadery.
- Zdroje zvuků: Aréna v2 (`assets/sfx`, banka 116 událostí). Další kandidáti: Sluneční soustava 200 (`dist/zvuky`, CC0), Planetka 8 (`src/engine/voices.js`, procedurální).
