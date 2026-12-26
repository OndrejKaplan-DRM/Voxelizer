# Voxelizer

„Hezčí Minicraft“ v prohlížeči s výbuchy podle fyziky TNT, třemi hrami (**Ohnivá linie**, **Řetězová reakce**, **Hon na Nafoukance**), prohlídkou krajiny a dvěma rozhraními:

- **Dílna** – modelování voxelových objektů (kreslit, mazat, barvit, kapátko, výplň, kouzelná hůlka s posunem/otočením/zrcadlením/kopií, kvádr, zrcadlení X/Y/Z, undo/redo, generátory: krychle, koule, válec, kužel, torus, pyramida, strom 8 druhů, Saturn, kašna, domek), knihovna modelů, export a import `.vox.json`.
- **Svět** – nekonečná krajina (kopce, hory se sněhem, jezera a moře, jeskyně s krystaly, lesy 8 druhů stromů, květiny), chůze, běh, skok, krčení (na hraně nespadneš), plavání, létání, kopání, stavění, výbuch s rázovou vlnou, razítko modelů z Dílny, den a noc s hvězdami a měsícem, mraky, ukládání změn.

Cílový stroj: Lenovo T460 (Intel HD 520). Předvolby nejmenšího kresleného voxelu: T460 8 cm, Vyvážená 4 cm, Kino 2 cm (od 0.9.0); dohled 600 m, terén jedním voláním kreslení (multi-draw).

- **Ohnivá linie** (0.8) – 4 mise a volná hra: nálože na rozbušku (50 a 400 kg, TNT ×10), vodní vak, protioheň, předpověď požáru (M), mapa, skóre. Rozvaha `docs/ROZVAHA_0.8.md`, výkon `docs/ANALYZA_0.8.md`.
- **Řetězová reakce** (0.9) – hlavolam: jedním startem odpálit všechny nálože (přenos detonace do 0,6·W^⅓, relé). Příroda, ekosystém kraje, zvuky a prohlídka krajiny: `docs/ROZVAHA_0.9.md`.
- **Hon na Nafoukance** (0.10, menu 🎯) – bomberman ve 3D na louce: překážky s odolností podle přetlaku, stínění, smyšlení nafukovací populisté s kampaněmi a útěkem před bombami. `docs/ROZVAHA_0.10.md`.

Stav a další kroky: `docs/STAV.md` (nahoře nejnovější), `TODO.md`, předávky `docs/PREDAVKA_*.md`. Sondy a měřicí skripty: `tools/probe/`.

## Spuštění
```
npm install
npm run build        # → dist/index.html + dist/app.js
python3 -m http.server -d dist 8000
npm test             # headless Chrome (swiftshader)
```

## Program pro Windows
```
npm run build                        # čerstvý dist/
cd shell && npm ci --ignore-scripts
npm run zabal                        # → out/win/Voxelizer_<verze>_win64.zip (uvnitř Voxelizer.exe, bez instalace)
node zkouska.mjs ../out/win/Voxelizer ../out/snimky   # jen ve Windows: spustí hotový program a projde start, svět, uložení a celou obrazovku
```
Obal je Electron (`shell/main.cjs`). Světy a nastavení ukládá do složky `data` vedle programu. První spuštění nové verze zakryje
nápisem „Spouštím hru…“, dokud grafika nepřeloží shadery (na serveru bez grafické karty 17 až 84 s, podruhé pod 1 s). Balení i zkoušku dělá po pushi
i GitHub (`.github/workflows/program-pro-windows.yml`). Verzi hry v `shell/voxelizer/hra.json` zvedat s `package.json`.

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
- `src/game` – hry (Ohnivá linie: fire, missions, game; Řetězová reakce: chain; Hon: hunt, hunt_arena, hunt_leaders) a ekosystém kraje (ecology)
- `src/fx/blast.js` – fyzika výbuchu (Kingery–Bulmash), bez Three.js
- `test/` – 22 testů (`npm test`, ~5–6 min), `tools/probe/` – sondy

## Licence
Kód MIT. Zvuky CC0 – viz `assets/sfx/CREDITS.md`.
