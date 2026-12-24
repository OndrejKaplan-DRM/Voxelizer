# Rozbor výkonu 0.7.0 → 0.8.0 (T460, cíl 120 FPS a start do 8 s)

Kristína (Claude) pro Ondřeje · 2026-12-14

## Výchozí stav a opakovatelnost

- Soubor od Ondry `voxelizer-0.7.0-offline.html` (SHA-256 `bcc5dcb3…9c73`) = build větve `e1.5-lod` na commitu `e29b528` bajt po bajtu. Zdroje jsou tedy úplné.
- Měřeno v sandboxu: 2 jádra, `hardwareConcurrency = 2`, takže fond má jen **1 worker** (T460 bude mít 3). Swiftshader kreslí na CPU, proto se CPU měří s vypnutým kreslením. Volání kreslení a trojúhelníky jsou z jednoho skutečného snímku.

## Co brzdilo 0.7.0 (krajina 1234, start u moře)

| Měření | 0.7.0 | Příčina |
|---|---:|---|
| načtení do spawnu (bez kreslení) | 8,7–9,0 s | 1 976 uzlů LOD, generování 2,5 ms a mesh 1,2–2 ms na chunk |
| CPU snímku při běhu: medián / p90 / p99 / max | 4,5 / 8,5 / 17,5 / 32,7 ms | **kolize hráče 3,9 ms**: AABB na mřížce 2 cm = 29 × 89 buněk × 8 podkroků × 3 osy ≈ 48 000 dotazů |
| streamování na hlavním vlákně | 0,9 ms + špičky | řazení všech uzlů v každém snímku, řetězcové podpisy skupin, slučování meshů kopírováním |
| volání kreslení | 117–310 | každý sloučený kus terénu = THREE.Mesh |
| trojúhelníky v záběru | 0,2–1,5 M | q = 1,5 a 10 úrovní (1 cm … 5,12 m) |
| hloubka ostrosti | každý snímek | celoobrazový průchod, u nebe 24 čtení textury na pixel |
| kouř výbuchu | plné rozlišení | tisíce překrývajících se billboardů |

Na T460 (i5-6x00U, HD 520) to znamená CPU kolem 6–9 ms ještě před kreslením. 120 FPS (8,3 ms na snímek) bylo mimo dosah už kvůli CPU.

## Co se změnilo (0.8.0)

1. **Kolize ve 4 cm** (`PHYS_L` za běhu, předvolba T460). Hráč stojí na stejné mřížce, jakou vidí.
2. **Předvolby kvality** (`src/core/quality.js`): T460 = q 1,0, nejjemnější kreslená úroveň 4 cm, dohled 600 m, bez DoF. „Kino“ = vzhled 0.7.0 (1 cm, q 1,5, 1,1 km, DoF).
3. **Vlastní WebGL2 renderer terénu** (`src/render/terrain.js`):
   - všechny chunky v jednom VBO (buddy alokátor, zdvojení kopií na GPU);
   - statický index a úhlopříčka podle AO pootočením vrcholů;
   - WEBGL_multi_draw s `gl_DrawID` a float texturou počátků;
   - ořez po směrech stěn a záběrem po chunku.
4. **Streamování bez slučování**: kandidáti se řadí jen po změně výběru, výběr se přepočítá po posunu o čtvrtinu nejjemnějšího uzlu, statistiky jdou po 250 ms. Před spawnem jsou fronty hlubší.
5. **Snímek** (`src/render/post.js`):
   - bez efektů se kreslí přímo do plátna;
   - s kouřem jde do cíle, kouř a oheň v polovičním rozlišení s hloubkou 2 × 2 → ½ (`gl_FragDepth`) a měkkým okrajem;
   - jeden kompoziční průchod (rázová vlna, záblesk, tma ve hmotě, DoF jen v „kinu“);
   - obloha se kreslí až po terénu, takže jen do pozadí.
6. **Generátor** (`src/world/gen.js`):
   - LRU mezipaměť sloupců a afinita fondu (svislý stoh do stejného workeru);
   - sklon a vlhkost na hrubé mřížce s bilineární interpolací (pro s ≥ 0,5 m přesně ze sousedních sloupců);
   - jeskyně ze šumu v uzlech po 4 voxelech s trilineární interpolací;
   - mezipaměť kandidátů stromů po buňkách 3,5 m.
7. **Předehřátí**: krajina první mise se generuje už pod menu.

## Výsledky (stejný stroj, stejná krajina)

| Měření | 0.7.0 | 0.8.0 |
|---|---:|---:|
| načtení do spawnu, bez kreslení, 1 worker | 8,7 s | **2,0 s** |
| menu → mise hratelná (klik hned po otevření) | – | **2,6–3,4 s** |
| CPU snímku při běhu: medián / p90 / p99 | 4,5 / 8,5 / 17,5 ms | **0,6 / 1,7 / 5,1 ms** |
| kolize hráče (2 volání) | 3,9 ms | 0,44 ms |
| uzly LOD / quady ve světě | 1 976 / 1,02 M | 848–1 132 / 0,2–0,5 M |
| volání kreslení terénu | 117–310 | **2–3** (316–622 rozsahů) |
| trojúhelníky v záběru (4 směry u spawnu) | 0,2–1,5 M | 77–176 k |
| generování chunku L2 / L3 / L4 / L5 (Node) | 1,66 / 1,91 / 2,63 / 2,99 ms | 0,45 / 0,41 / 0,85 / 1,36 ms |
| hra, požár ~3 000 m²: CPU medián / p90 / p99 | – | 0,5 / 0,9 / 2,3 ms |
| detonace 400 kg (snímek s výbuchem) | ~150 ms (3,2 t) | ~14 ms |

## Poctivě: co z toho plyne pro T460

- **CPU**: 0,6 ms v sandboxu dává na T460 odhadem 1–2 ms. Na kreslení zbývá 6 ms a víc.
- **GPU HD 520 neumím změřit.** Odhad z rozpočtu:
  - 77–176 k trojúhelníků s ořezem odvrácených stěn;
  - jeden průchod terénu;
  - kouř ve čtvrtině pixelů;
  - kompozice ~0,3–0,5 ms při 1366 × 768 × 0,85.
  
  Celkem odhadem 3–6 ms na snímek. Ověří to benchmark v menu (⏱): vykreslí snímky za sebou s čekáním na GPU (`readPixels`) a vypíše medián a 95. percentil.
- **60 Hz displej**: prohlížeč kreslí podle obnovovací frekvence. 120 FPS na obrazovce jde jen s monitorem 120 Hz, nebo s Chromem spuštěným s `--disable-gpu-vsync --disable-frame-rate-limit`.
- **Výbuchy**: snímek detonace (~14 ms) je jediný delší snímek. Během hřibu je CPU 2–4 ms (tisíce obláčků).
- **Kouzelná bomba** v sandboxu (koule 0,7 m v 1 cm voxelech) stále stojí ~230 ms na hlavním vlákně. Hra ji nepoužívá, sandbox ano. Je to kandidát na worker.
