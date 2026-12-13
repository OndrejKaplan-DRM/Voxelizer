# Stav – 2026-12-13 (verze 0.3.0, etapa 1.6)

Hotovo:
- Jádro: chunky 32³, paleta 4 096 barev (32 materiálů světa + 240 barev editoru + vlastní), greedy meshing s per-vertex AO a volbou úhlopříčky, 3 workery (Blob), záložní běh na hlavním vlákně, streamování s prioritou podle vzdálenosti a pohledu, omezené nahrávání na GPU (3 meshe/snímek), okamžitý přemesh po kopání.
- Svět „Krajina“ (semínko): kontinenty, kopce, hřbety hor, sníh, pláže, moře (hladina 20 m), jeskyně s krystaly, lesy (dub, buk, topol, jabloň, smrk, borovice, baobab, keř), květiny. Svět „Plochá stavební plocha“.
- Hráč: chůze 4,4 m/s, běh 7,2, krčení (bez pádu z hrany), skok (coyote time, buffer), vyšlápnutí o 1 voxel, plavání, vylezení z vody, létání (F / 2× mezerník), průchod zdmi (N).
- Interakce: kopání, stavění, kapátko, výbuch (koule, částice, rázová vlna, záblesk, otřes, odhození), hůlka světla, razítko modelu z knihovny s otočením (R), inventář (E), hotbar 1–9.
- Obloha: denní cyklus 20 min (T = 60×), slunce, měsíc, hvězdy, mraky, západ; mlha, voda s vlnami, Fresnelem a odleskem, listí ve větru, svítící materiály, podvodní mlha a tlumení zvuku.
- Dílna: viz README. Undo 200 kroků.
- Zvuk: banka Arény v2 (kroky podle povrchu, skok, dopad, šplouchnutí, kopání podle materiálu, výbuch, rozhraní), syntetický vítr podle výšky, dozvuk v jeskyních.
- Ukládání: IndexedDB – změněné chunky (RLE), hráč, čas, hotbar; knihovna modelů.
- Testy: t1 kouřový (Dílna, generátory, undo, svět, chůze, kopání, stavění, výbuch), t2 fyzika (schod, zeď, skok, krčení, voda, létání).

Měření (sandbox, CPU): generování chunku ~2,5 ms, mesh ~2,2 ms; dohled 5 chunků = ~620 chunků, ~230 k quadů, ~90 draw calls ve výhledu.

Neověřeno: skutečné FPS na T460, poslech zvuků, ovládání na touchpadu.

Další etapa (E2): sourozenci (mřížka variant, posuvník variabilita), auto, budova, kouzelná hůlka v Dílně s dalšími operacemi, rotace modelů v Dílně, tekoucí voda.

- 0.1.1: paleta 65 536 barev (16 bit), přemapování vlastních barev při načtení světa, offline HTML (dist/voxelizer-offline.html, ověřeno z file:// i s workery).

- 0.2.0 (E1.5, větev e1.5-lod): voxel 5 cm, 8 úrovní detailu po dvojnásobcích (5 cm … 6,4 m), dohled 1,1 km.
  - Výběr uzlů oktalovým stromem (dělení při d < q·velikost uzlu, hystereze 1,12; výchozí q = 1,5, v Nastavení „Detail (LOD)“), bez překryvů, záloha na hrubšího rodiče.
  - Slučování chunků do jednoho meshe (4³ v L0–L2, 2³ výš), výsledky meshe drží c.r, samostatné meshe jen dočasně.
  - Oddělené fronty generování/meshování, okolí hráče (L0–L1 do 4 m) má přednost; spawn čeká na okolí i všechny kořeny.
  - Povrch, moře (19,2 m) a plocha (12,8 m) na mřížce všech úrovní; nejvyšší plný voxel = round(h/s)−1.
  - Úprava v nenačteném chunku L0 ho nejdřív synchronně vygeneruje; míření a kopání čte nejjemnější načtenou úroveň (lod.ray).
  - Kamerové rozmazání (src/render/post.js): blíž než 20 cm a dál než 100 m, vypínač v Nastavení.
  - Dílna 128³, kamera src/editor/camctl.js: šipky/WASD volná rotace i přes póly, Q/E náklon, kolečko ke kurzoru, pravé tažení otáčí, pravé klepnutí = opak nástroje, dvojklik = zaměřit, Home = výchozí. Zkratky: mazat X, hůlka G, posun výběru Shift+šipky. Stromy v Dílně se měřítkem voxelu (m.vs) vejdou do mřížky.
  - Měření (sandbox, swiftshader): 1 600–1 800 uzlů, ~1,0 M quadů celkem, v záběru 150–180 volání kreslení a 0,7–1,6 M trojúhelníků (rozpočet 1,5 M – na hraně u kopců), gen ~4 ms, mesh ~1,7 ms.
  - Testy t1, t2 (v metrech), t3_dilna: OK.
- 0.3.0 (E1.6): Ondra zvolil voxel 1 cm všude.
  - VS 0,01, 10 úrovní (1 cm … 5,12 m), chunk L0 = 32 cm, L0 sahá ~1 m od kamery (q 1,5).
  - Moře 20,48 m a plocha 10,24 m (násobky 5,12 m). Stébla trávy 2 cm vysoká 3–12 cm do úrovně 4 cm (~4 m).
  - Úpravy: LodWorld.region (hromadný zápis do polí chunků), flush promítá obálku úprav do všech úrovní (L z L−1, většina z 8), změny hrubších úrovní drží „záplaty“ (patch[L], ukládají se, save v4).
  - Kolize v úrovni PHYS_L = 1 (2 cm); mimo načtenou L1 se čte z upravených chunků L0. 1cm tenké věci hráč projde.
  - Štětec a kostka po krocích 1–50 cm ([ ] / − =), výbuch poloměr 0,7 m (~370 ms v sandboxu, na T460 odhad podobný – zvážit worker).
  - Měření: ~1 970 uzlů, ~1,03 M quadů, v záběru 161–165 volání kreslení, 0,66–1,52 M trojúhelníků. Spawn v testu ~43 s (swiftshader, harness s pauzami), skutečný čas neměřen.
  - Testy t1, t2, t3 OK.

Publikace: artefakt https://claude.ai/artifact/LhrCvehE53rPt8jmNxiTf3 (slug 9f91b599-4b2b-4f60-9d98-6f3858fce43e, soubory index.html + app.js); větev gh-pages = obsah dist/ (Pages musí zapnout Ondra v Settings → Pages, API je přes proxy blokované).
