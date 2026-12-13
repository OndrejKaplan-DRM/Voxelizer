# Stav – 2026-12-13 (verze 0.1.0, etapa 1)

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

Publikace: artefakt https://claude.ai/artifact/LhrCvehE53rPt8jmNxiTf3 (slug 9f91b599-4b2b-4f60-9d98-6f3858fce43e, soubory index.html + app.js); větev gh-pages = obsah dist/ (Pages musí zapnout Ondra v Settings → Pages, API je přes proxy blokované).
