# Voxelizer – pokyny pro AI sešny

- Komunikace s Ondřejem česky, tykat, jako Kristína (ženský rod). Rozhodnutí rychlými volbami a/b/c.
- Stav a etapy: `docs/STAV.md` (nahoře nejnovější), `TODO.md`, `docs/ROZVAHA.md` (původní plán E1–E6), rozvahy verzí `docs/ROZVAHA_0.x.md`, předávky `docs/PREDAVKA_*.md` (aktualizovat na konci každé sešny).
- Zamítnuté směry ve `docs/STAV.md` znovu nenabízet; nový směr přináší Ondra (Hon byl jeho nápad, z mých nabídek nevybral nic).
- Build `npm run build` (esbuild; worker se vkládá jako text). Testy `npm test` (Playwright + /usr/bin/google-chrome se swiftshaderem, sekvenčně). Testy řídí simulaci přes `window.__vox` (`app.hold = true`, `step(dt, n)`, `snap()`), ne přes rAF.
- Výkonové rozpočty (T460): ≤ 250 draw calls, ≤ 1,5 M trojúhelníků, mesh chunku ≤ 4 ms ve workeru. Nic těžkého na hlavním vlákně kromě okamžitého přemeshování po úpravě hráče.
- Jeden zdroj pravdy: `VoxelWorld` (chunky 32³, Uint16 index palety). Mesh, kolize a voda jsou odvozené.
- Pořadí pevných materiálů v `src/core/palette.js` NEMĚNIT (uložené světy na nich závisí); nové přidávat na konec bloku.
- `THREE.ColorManagement.enabled = false` – barvy jsou sRGB hex, gamu řeší vlastní shadery.
- Zdroje zvuků: Aréna v2 (`assets/sfx`, banka 116 událostí). Další kandidáti: Sluneční soustava 200 (`dist/zvuky`, CC0), Planetka 8 (`src/engine/voices.js`, procedurální).
- Program pro Windows: `shell/` (Electron; README „Program pro Windows“). Nová verze hry = zvednout i `shell/voxelizer/hra.json`; výsledek zkoušky ve Windows je v poznámkách běhu (`gh api repos/{repo}/check-runs/{job}/annotations`), přílohy běhu z kontejneru stáhnout nejdou.

## Pasti (ověřené)
- Úprava voxelů: `LodWorld.region` → `flush()` přepočte obálku do všech úrovní i přes nenačtené (`cellF`, `chunkL`); kreslí se od L2/L3 a L0/L1 se nestreamují. Test stavby kontrolovat po přepočtu streamování (`stream.dirtySel = true`) a po uložení → novém spuštění (t15), ne hned po položení (do 0.9.0 kostky mizely).
- 30–70 m od hráče je jen hrubý LOD (buňky 0,64–1,28 m): pohyb zvířat porovnává schod s `heightAt` generátoru (`animals.js`, `terr`/`gnd`).
- Testy neposouvají čas jednou dávkou bez předání řízení workerům (měřily by výšky generátoru místo světa): krokovat po ≤ 10 snímcích (`step` v t7).
- Build kontrolovat `npm run build 2>&1 | grep -E "dist/app.js|ERROR"` (`tail` chybu skryje a testy běží na starém `dist/`). Nebuildit, když běží testy. Celá regrese ~5–6 min.
- Hon: Nafoukanci jsou smyšlení (jména, podoba, hesla), žádná skutečná osoba ani strana – trvalé rozhodnutí.
- Publikace: artefakt slug `9f91b599-4b2b-4f60-9d98-6f3858fce43e` (soubory index.html + app.js, `?v=VERZE`; před publikací `list_files` a porovnat sha256), offline `dist/voxelizer-offline.html` ověřit `tools/probe/v0.8/offline.mjs` a `tools/probe/v0.10/offline_hon.mjs`. `gh-pages` je na 0.7.0, `main` od 2026-12-24 na 0.10.0 (PR 1), starší verze ve větvích `v0.x-…`.

## Standardy
- Projekt je připojený ke STANDARDS: github.com/OndrejKaplan-DRM/STANDARDS (etapa S2, `.std/`).
- Začátek sešny `python3 STANDARDS/scripts/std.py session start "co" --repo .`, konec `… session end "shrnutí"`, před vydáním `… check .` a `… accept .`.
- Na konci každé sešny zkopírovat `.std/journal.jsonl` do `STANDARDS/denik/journal/voxelizer.jsonl` (spojením přes awk, ne přepsáním) a obnovit `denik/global.md`.
