# Voxelizer

„Hezčí Minicraft“ v prohlížeči s hrou **Ohnivá linie** (lesní požár, proti kterému bojuješ výbuchy) a dvěma rozhraními:

- **Dílna** – modelování voxelových objektů (kreslit, mazat, barvit, kapátko, výplň, kouzelná hůlka s posunem/otočením/zrcadlením/kopií, kvádr, zrcadlení X/Y/Z, undo/redo, generátory: krychle, koule, válec, kužel, torus, pyramida, strom 8 druhů, Saturn, kašna, domek), knihovna modelů, export a import `.vox.json`.
- **Svět** – nekonečná krajina (kopce, hory se sněhem, jezera a moře, jeskyně s krystaly, lesy 8 druhů stromů, květiny), chůze, běh, skok, krčení (na hraně nespadneš), plavání, létání, kopání, stavění, výbuch s rázovou vlnou, razítko modelů z Dílny, den a noc s hvězdami a měsícem, mraky, ukládání změn.

Cílový stroj: Lenovo T460 (Intel HD 520). Předvolba T460: voxely 4 cm u nohou, dohled 600 m, terén jedním voláním kreslení (multi-draw). Předvolba „kino“ = 1 cm jako v 0.7.0.

- **Ohnivá linie** – 4 mise a volná hra: nálože na rozbušku (50 a 400 kg, TNT ×10), vodní vak, protioheň, předpověď požáru (M), mapa, skóre. Rozvaha: `docs/ROZVAHA_0.8.md`. Výkon: `docs/ANALYZA_0.8.md`.

## Spuštění
```
npm install
npm run build        # → dist/index.html + dist/app.js
python3 -m http.server -d dist 8000
npm test             # headless Chrome (swiftshader)
```

## Architektura
Viz `docs/ROZVAHA.md` (rozvaha, etapy) a `CLAUDE.md` (mapa kódu pro AI).

- `src/core` – konstanty, paleta (index → barva + typ), šum, chunky (`world.js`), greedy mesher s AO, fond workerů, ukládání, modely
- `src/workers/worker.js` – generování a meshing mimo hlavní vlákno (vkládá se do `app.js` jako text → Blob)
- `src/world` – generátor krajiny, stromy z genomu, streamování
- `src/render` – voxelový shader, obloha, částice
- `src/play` – hráč (AABB fyzika), paprsek, rozhraní Svět
- `src/editor` – Dílna a generátory tvarů
- `src/audio` – zvuková banka (Aréna v2, CC0)
- `src/ui` – HTML rozhraní, vstup

## Licence
Kód MIT. Zvuky CC0 – viz `assets/sfx/CREDITS.md`.
