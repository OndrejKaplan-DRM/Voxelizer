# Stav – 2026-12-26 (přenosný program pro Windows, hra beze změny 0.10.0)

Ondra 26. 12.: „Potřeboval bych ke stažení nejpokročilejší verze. Oba portable zip se spustitelný souborem buď exe nebo něco dalšího“ (Voxelizer a Střelmistr).

- Nová složka `shell/`: obal v Electronu (`main.cjs`), popis hry `voxelizer/hra.json`, balení `zabal.mjs`, zkouška hotového programu `zkouska.mjs`.
  Hra jde do balíku přímo z `dist/`, kód hry se neměnil. Návod v README, oddíl „Program pro Windows“.
- Světy, modely a nastavení leží ve složce `data` vedle programu. Zavření okna křížkem napřed uloží svět (`voxelizer/pred-koncem.js`;
  čeká, až hra dočte uložený svět, jinak by ho přepsala prázdným).
- První spuštění nové verze zakryje nápis „Spouštím hru…“, dokud hra není připravená: ve Windows se poprvé překládají shadery a hra při tom
  skoro neodpovídá (server bez grafické karty 17 až 84 s, podruhé pod 1 s; na T460 neměřeno). `voxelizer/po-startu.js` říká, kdy je hotovo, a když hra
  mezitím přišla o vlákna, nechá ji načíst ještě jednou.
- Zkouška našla čtyři vady samotné hry (ukládání předběhne načítání, záznamy kostek mizí daleko od stavby, 4 s na odpověď vláken, pomalý první start): `TODO.md` B0.
- Celou obrazovku drží okno, ne stránka: F11 i tlačítko ve hře přepínají totéž, Esc ji nezruší a program si ji pamatuje.
- `.github/workflows/program-pro-windows.yml` po každé změně `dist/` nebo `shell/` program ve Windows zabalí, rozbalí a vyzkouší. Nic nevydává.
- Obal je obecný: jiná hra potřebuje jen vlastní složku s `hra.json`, ikonami a `CTI_ME.txt` (tak je zabalený Střelmistr, jehož zdroje v repu nejsou).

---

# Stav – 2026-12-24 odpoledne (nezávislá kontrola 0.10.0 před novou sešnou)

- Build z čistého `npm ci` je bajtově shodný s vydaným 0.10.0. Audit S2 splněna (0,81), bez regresí. Kód beze změny.
- Regrese: 21 z 22 testů prošlo. `t10_vykon` spadl na „CPU při běhu“ (p99 10 ms, mez 8 ms); tři další samostatné běhy: 7 OK, 8 OK, 8,2 selhal.
  Medián 0,4–0,5 ms je v pořádku, problém jsou špičky. Nevíme, jestli je dělá kód, nebo sdílený stroj → `TODO.md` C.
- `main` je od 2026-12-24 na 0.10.0 (PR 1, souhlas Ondry); nová práce začíná z něj. Pages zůstaly na 0.7.0 (Ondra zvolil jen sloučení).
- Kde začít: `CLAUDE.md` → tento soubor → `TODO.md` B1 (rychlé opravy 0.10.1). Předávka chatu 0.8–0.10: `docs/PREDAVKA_2026-12-24.md`.

---

# Stav – 2026-12-24 (předávka po 0.10.0, větev v0.10-hon)

- Sešna 2026-12-24 jen uzavírala chat „VoxelizerHunter_Lenovo T460 18_12_2026“ (0.8 → 0.9 → 0.10): předávka `docs/PREDAVKA_2026-12-24.md`, deník, audit standardů, `TODO.md`, sondy přenesené z kontejneru do `tools/probe/` (51 skriptů, README). Kód hry beze změny: poslední build 0.10.0 z 2026-12-18, artefakt verze 1797574048-1670.
- **Zamítnuté směry (Ondra):** 2026-12-17 na nabídku po 0.9.0 (Výbušný golf, Záchrana zvěře, ladění výkonu): „Ne. Zkus něco pikantního.“; 2026-12-24 na nabídku po 0.10.0: a) bombermanský kříž plamenů „určitě ne!“, b) Záchrana zvěře „ne“, c) ladění výkonu podle benchmarku „ne“. Znovu nenabízet; nový směr přináší Ondra.
- **Git:** `origin/main` = 0.1.1 (5f4ecd0); verze ve větvích v0.8-turbo (100fb0a), v0.9-priroda (d6986ba), v0.10-hon (fb818a7), e1.5-lod (e29b528 = 0.7.0); `gh-pages` = 0.7.0 (7e268b8). Sloučení do main a obnova Pages čeká na Ondru.
- **Audit std 2026-12-24:** etapa S2 splněna, průměr 0,81, křivka 71 / 71 / 85 %, bez regresí. Slabé: C1 0, C2 0, E3 0, H2 0, F5 0, E1 0,25, F3 0,34, D3 / E4 / F1 / F2 0,5, D1 0,67, B2 0,74 (10 funkcí nad 80 ř.), E5 0,83.
- **Další krok:** `TODO.md` – A čeká na Ondru (zpětná vazba z hraní Honu, main, Pages, směr), B úklid 0.10.1 podle standardů, C prověřit.

---

# Stav – 2026-12-18 (verze 0.10.0, větev v0.10-hon)

Zadání Ondry (17. 12.): „Udělej z toho lov. Hon. S explozemi. Něco jako Dyna Blaster nebo Atomic Bomberman, ale ve 3D a na volném prostranství, kde jsou zničitelné překážky s různou úrovní rezistence. Nepřátelé ať jsou narcističtí populističtí vůdci, co plánují masové manipulační kampaně a vykřikují populistická hesla.“

Hotovo: hra Hon na Nafoukance (podrobně docs/ROZVAHA_0.10.md, CHANGELOG.md).
- Kód: src/game/hunt.js (hra, bomby, power-upy, prokletí, kamera, HUD), src/game/hunt_arena.js (mřížka, překážky, kolize, stínění), src/game/hunt_leaders.js (Nafoukanci, AI, hesla, prasknutí), src/play/avatar.js (postavička), hlasy v src/audio/voices.js.
- Napojení: worldmode.startHunt / this.hunt (kamera, klávesy, vstup, respawn), tnt.js (onDetonate, stínění hráče, menší oslnění), physics.js HOOK.solid, player.speedK.
- Nafoukanci jsou smyšlení (jména, podoba, hesla); žádná skutečná osoba ani strana.
- Oprava stavění (chyba od 0.9.0, našel ji nový test uložení v t15): kostky zmizely při přepočtu streamování a po načtení světa, protože přepočet úprav z L0 se zastavil na nenačtené L1 (kreslí se od L2/L3). LodWorld.cellF dopočte chybějící úroveň (L1–L2 z L0, od L3 chunk z generátoru se záplatami), flush drží mezivýsledky v hustém poli. Ověřeno i na buildu 0.9.0 (3 → 0 kostek po přepočtu). Ukládání světa vyčleněno do src/play/worldsave.js (worldmode.js pod 600 ř.).
- Oprava zvířat (našla ji regrese t7): 30–70 m od hráče je jen hrubý detail (0,64–1,28 m) a svah v něm tvoří schody 1–2 buňky; zvířata u nich kroužila. Teď je schod na skutečném terénu (heightAt) průchozí, objížďka drží stranu. t7 se dřív „spoléhal“ na nenačtenou zem (dávka 90 snímků bez předání řízení workerům → výška z generátoru); nově krokuje po 10 snímcích, louku hledá znovu po načtení a divočákovi vybírá rovný přístup.

Měření: CPU Honu ~0,03 ms/snímek, 33 volání kreslení, ~100 k △ v aréně; nečinný hráč prohraje úroveň 1 za ~5 min, úroveň 3 za ~3 min; útěk před bombou 3/3; stínění za pomníkem 6 % vs 100 %.

Testy: u_fire, t1–t21 OK na finálním buildu (2026-12-18); t7 3/3, t15 s novou kontrolou přepočtu streamování a uložení → načtení.

Neověřeno: hraní člověkem (tempo, kamera, obtížnost), dotyk, skutečná GPU, poslech hlasů.

---

# Stav – 2026-12-15 (verze 0.9.0, větev v0.9-priroda)

Zadání Ondry (15. 12., po zkoušce 0.8.0 na T460: 55 FPS, 5,2 ms CPU): jemná tráva pryč a 2× větší nejmenší voxel; žádné „hraní mrtvého“; skok 2× výš; stavění jako kostky cukru (zapuštění do terénu); TNT na 1; rychlejší sprint; masivnější ohnivá koule; zvuky přírody; 20+ přírodních objektů (skály, řeky, údolí, vrstevnice, keře, květiny); rozostření jako kamera; obloha (mraky, paprsky, slunce, měsíc, hvězdy); vyzkoušet zoom a pohyb; další hry s výbuchy a ohněm; zvířata se vším (věk, pohlaví, chování, populace, dravec–kořist) a ověřit zrychlenou simulací; tekoucí voda; prohlídka krajiny jako v Planetce 8; varování „Workery nejdou“ v náhledu.

Hotovo (podrobně v CHANGELOG.md a docs/ROZVAHA_0.9.md):
- Kvalita: T460 voxel 8 cm (PHYS_L 3), Vyvážená 4 cm, Kino 2 cm; GRASS_BLADES = false; DoF zapnuté i na T460 (½ rozlišení), paprsky jen Vyvážená/Kino.
- Hráč: skok 11,3 m/s (2,46 m), sprint 11 m/s, pád bolí od 15,5 m/s; smrt → oživení na nejbezpečnějším místě (mise: −300 bodů, 4 s ochrana); overlay se maže při nové misi i v sandboxu.
- Vlákna: blob → data: URL → hlavní vlákno, rozhoduje ping/pong do 4 s; v náhledu claude.ai jen klidná hláška.
- Stavění (src/play/build.js): režimy stack / ground / row / hang, barvy rámečku; kostky se ukládají (cubes).
- Voda (src/play/water.js): automat na mřížce kostek, padá s plnou silou, hledá spád do 4 buněk, každá buňka vyteče jednou.
- Příroda (src/world/nature.js, gen.js): řeky (nulová hladina šumu → koryto, kaňon v horách), hladina řeky ve sloupcové mezipaměti, břehy a dno, vrstvy hornin na srázech, skalní města, 23 druhů objektů, bříza; start mimo řeku (dryNear).
- Obloha (src/render/sky.js) a kamera (src/render/post.js): viz CHANGELOG; tilt pro prohlídku.
- Exploze (src/play/tnt.js, src/render/smoke.js): plamenné obláčky s šumovou texturou, vírem a fází.
- Zvířata (src/play/animals.js) a kraj (src/game/ecology.js): viz ROZVAHA_0.9 §4; panel src/ui/ekopanel.js.
- Zvuky (src/audio/voices.js – čisté funkce, src/audio/nature.js – režie, hlasy z animals.js).
- Prohlídka krajiny (src/play/tour.js), Řetězová reakce (src/game/chain.js).
- Streamování (src/world/lodstream.js, src/core/world.js): dirtyVis po výběru, hold jemných uzlů, podzemní hornina bez sukní.

Měření (sandbox, swiftshader, 2 jádra):
- Ekologie: 300 let za ~120 ms; 50 let v panelu ~25 ms. S myslivostí (100 km²): srnci 865 (cv 0,19), jeleni 195, zajíci 161, divočáci 304, kachny 109, lišky 107 (cv 0,06), vlci 2 (přicházejí a mizí), tráva 0,6; nikdo nevymře. Bez myslivosti: srnci 1 260 (cv 0,56), divočáci 618, jeleni 12, zajíci 35, tráva kolísá (cv 0,3).
- Prohlídka z výšky 200 m: 3 volání kreslení, 158 rozsahů, 48 k trojúhelníků; vyhlídkový let 20 s bez kamery pod terénem, po zastavení dostreamováno do 75 kroků.
- Řetězová reakce úroveň 1: bez relé 1 ze 7 (6 odhodila vlna), s 1 relé uprostřed mezery 7 ze 7.
- Zvuky: 15 hlasů × 2 semínka bez NaN a ořezu, dominantní kmitočty v pásmu druhů; za svítání 7 ptáků za 40 s, v poledne 1; po výbuchu 0 běžných ptáků, 3–5 poplašných hlasů.

Testy: u_fire, t1–t20 (t13–t20 nové); t1 chodí 4 směry (u startu jsou nově balvany a keře), t7 scénáře na suché rovné louce (u startu teče řeka).

Neověřeno: skutečné FPS na HD 520 s 8cm voxely (benchmark ⏱), poslech zvuků přírody, dotyk v prohlídce (dva prsty testovány jen voláním), vyvážení úrovní Řetězové reakce hraním, chování zvířat okem po delší době.

Další krok (návrh): Výbušný golf nebo Záchrana zvěře z požáru (ROZVAHA_0.9 §5), mraky řízené počasím i v sandboxu, ukládání nastavení prohlídky.

---

# Historie

# Stav – 2026-12-14 (verze 0.8.0, etapa 2.0)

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
- 0.4.0 (E1.7, podle Ondrova prvního dojmu):
  - Detail s předstihem: výběr uzlů i kolem bodu kamera + rychlost·0,5 s, priorita jemných úrovní u hráče, výplň nitra chunku ve workeru (padfill.js), starý mesh zůstává do příchodu nového. Test t4: chůze 97 %, běh 92 % plného detailu.
  - Kamera ve zdi: Player.unstick (vyproštění nahoru a do stran), stažení oka po svislici; s průchodem zdí (N) obraz ztmavne a rozmaže (post.js, uniform inside). Test v t2.
  - Klávesová mapa src/ui/keymap.js (akce, výchozí klávesy, přemapování v Nastavení, Esc zruší, ⌫ vrátí). Nástroje: B blok, X TNT (znovu = 50/400/3 200 kg), V hůlka, M model; Dílna: X mazat, G hůlka.
  - TNT (src/play/tnt.js, src/render/smoke.js): soudek 50 kg (šňůra 10 s), bedna 400 kg (20 s), paleta 3 200 kg (40 s); R ≈ 0,8·W^⅓ m (2,9 / 5,9 / 11,8 m). Kráter je tvarová operace generátoru (lod.ops, opBox/applyOps v gen.js), platí ve všech úrovních, ukládá se. Záblesk ve voxelovém shaderu (flashP/I/R), ohnivá koule, hřib (čepice jako valící se prstenec + sloupec), prstenec prachu, úlomky v barvách povrchu, střepiny, saze, tlaková vlna se zvukem zpožděným d/343, odhození a otřes hráče. Detonace 3 200 kg ~150 ms na hlavním vlákně (sandbox). Test t5.
  - Dotyk (src/ui/touch.js): zapne se sám při prvním dotyku (Nastavení: samo/zap/vyp, citlivost). Svět: joystick (na okraji běh), tažení = pohled, klepnutí = stavět, podržení = kopat, 10 tlačítek. Dílna: 1 prst nástroj, 2 prsty otáčí/přibližují/naklání, 3 posouvají, dvojí klepnutí zaměří, podržení = opačná akce, lišta (panel, ruka, opak, zpět, znovu, výchozí). Úzké obrazovky: panel Dílny jako zásuvka; telefon na šířku má hotbar nahoře. Test t6 (telefon na výšku i šířku, tablet): ovládání 7–17 % plochy, střed volný, bez překryvů.
  - Zvířata (src/play/animals.js): srnec (stáda po 4), vlk (smečka 3, lov s obklíčením, mršina), zajíc (kličkuje), havran (hejno 12, let, přistání, zobání). Hlad, žízeň (hledá břeh), únava a spánek podle denní doby (vlk spí v poledne), strach, výdrž, mláďata dorůstají. Plížení v podřepu zkracuje plachost na ~45 %. Výbuch zabíjí do 2,2 R a plaší do 35·W^⅓ m. Úder levým tlačítkem (2 rány). Vyhýbání se vodě a srázům. 4 volání kreslení, ~0,4 ms/snímek pro 30 zvířat. Test t7.
  - Testy t1–t7 OK.
- 0.5.0 (E1.8, realistický výbuch podle Ondrovy kritiky):
  - src/fx/blast.js – čistý znovupoužitelný modul (bez Three.js): přetlak, impuls a doba fáze podle Kingeryho–Bulmashe (polynomy UFC 3-340-02 / Swisdak 1994, povrchový výbuch), příchod čela a poloměr vlny v čase, dynamický tlak, blastInfo (kráter D = 0,8·W^⅓, hloubka 0,27·D, val, výhoz 1,5·D; ohnivá koule D = 3,86·W^0,32; mrak H ≈ 18·W^⅓; úlomky max 25·W^⅓; přenos detonace 0,6·W^⅓), meze škod (plíce 70/300 kPa, bubínky 35, stromy 10/20/50/140, sklo 5), humanEffect (odhození v = CdA·Iq/m), STRENGTH materiálů.
  - Kráter a okolí jako operace generátoru (gen.js applyOps): miska 1 − r^2,5 s posunutým dnem a asymetrií (harmonické 2–5, protažení), hroudy, val ∝ r^-3, roztroušený výhoz, ohoření ve skvrnách (nové materiály spalenina, popel na konci palety), tráva smetená nad 20 kPa. Pod hladinou se kráter zaplaví.
  - Stromy (blastTree): v kráteru zmizí, > 140 kPa pahýl, > 50 kPa zlomený s kmenem padlým od středu, > 10–20 kPa otrhané listí, v ohnivé kouli ohořelé. Přegenerují se jen dotčené chunky (needsRegen: plné podzemní mimo kráter a vzduch bez země pod sebou se přeskočí); čekající přegenerování se počítá do pending.
  - Stavby hráče (upravené chunky) se rozpadají podle místního přetlaku a pevnosti materiálu → úlomky (src/render/debris.js, odpor vzduchu, odrazy).
  - Časová osa (tnt.js): oslnění podle viditelnosti koule (5 paprsků), otřes a odhození kamery s příchodem čela, rázová vlna jako zkreslení obrazu v post.js (prstenec nad zemí i ve vzduchu), ohnivá koule se rozepne, lehce sbalí a přejde do valícího se prstence, saze od 0,1 s, nepravidelný hřib se sloupcem, vítr (WIND) unáší oblak, padající saze, ohníčky. Řetězení: do 0,6·W^⅓ vybuchne, v ohnivé kouli vzplane (DDT 30–50 %), dál odhozena a šňůra se může utrhnout (zhaslá nálož jde znovu zapálit).
  - Hráč: zdraví, smrt (plíce, ohnivá koule, střepiny Poissonovsky), pád z výšky, pískání v uších, návrat na start. Zvířata: blastHit podle druhu.
  - Test t5: a) 50 kg 25 m (26 kPa, kráter 0,97 m), b) 3 200 kg v lese 90 m (kráter 3,21 m, les do 40 m pryč, 50 kg 6 m vybuchla s ní, 400 kg odhozena), c) 400 kg 15 m (272 kPa, smrt). Testy t1–t7 OK.
- 0.6.0 (E1.9, Ondrova zkouška 0.5.0: „pořád o řád mimo“):
  - Ověřeno: 3,2 t ve 20 m už v 0.5.0 zabilo (690 kPa, odhození 70 m/s o 125 m) – Ondra měl nejspíš starý app.js z mezipaměti → index.html načítá app.js?v=VERSION.
  - Ondrova volba B: síla všude ×10 (tnt.js BOOST = 10; účinná hmota kg × 10, fyzika v blast.js beze změny, hmota náloží pro odhození skutečná). 3,2 t ≈ 32 t: kráter 25 m / 6,9 m, ohnivá koule 107 m, smrt do 62 m, úlomky do 800 m.
  - Oslnění: nad 0,75 bílé 0,4–1,2 s, přechod do ruda, dosvit do oranžova. Otřes jako kymácení obzoru (natočení kamery) + smyknutí ve směru vlny + pootočení.
  - Kopule vlny výraznější (zkreslení ×30, mléčný závoj). Oheň částečně aditivní (svítí), saze uvnitř koule ve stejné vrstvě (promíchání), dohořívání zplodin v oblaku. Fire pool 2 600.
  - Terén: 22–33 paprsků výhozu (černé šmouhy, rýhy do 35 cm), vytržené kusy země 15–55 cm, hořící pahýly a kmeny 20–70 s.
  - Oprava: arrival() se zacyklil na hranici Z = 40 (rekurze) – teď přímý výpočet.
  - Testy t1–t7 OK, t5 počítá meze z blast.js × BOOST.

- 0.7.0 (E2.0, 2026-12-14, po Ondrově zpětné vazbě k 0.6.0): ovládání a pohodlí.
  - Menu `#menu` (src/ui/menu.js): navigátor oken – vždy jen jedno okno, Esc o krok zpět, ztráta zámku myši ve hře otevře menu, klik mimo zavře inventář/nápovědu/nastavení. Ikony ☰ ⛶ ⏻ nahoře, ⏻ uloží a zkusí zavřít kartu (jinak panel „kartu zavři sám“).
  - Klávesy: běh oba Shifty, krčení C + oba Ctrl, Alt podržet = volná myš, Tab/E inventář, F1/H nápověda, F2 Dílna↔Svět bez pauzy, +/− a ][ mění položku; v Dílně Tab schová panel (≤ 820 px tlačítko 🧰).
  - Inventář: velikosti kostek, zásoby nálží (50 kg 12/30 s, 400 kg 4/90 s, 3 200 kg 2/240 s), doplnit; klik/dvojklik/číslo nad položkou; v liště klik na vybraný slot +1, pravý −1; stejné číslo znovu +1; kolečko se Shift/Ctrl mění položku; dvojklik levým ve světě nabere materiál.
  - Opravy: uhaslé nálože se nepočítají do limitu 6; nastavení má verzi `sv` (SETV) – při změně reset dotyku, rozlišení a detailu; dotykový režim auto se vypne pohybem myši.
  - Svět se stejným seedem se načte s úpravami (záměr), volba „Začít znovu“ ho smaže.
  - Automatika: když > 40 % uzlů čeká 8 s, detail −0,5 (min 1,5) s hláškou; HUD „okolí N %“.
  - Zvířata (7 druhů): + liška (loví zajíce a kachny na souši, soumrak), divočák (tlupa, ryje, se selaty útočí na hráče 18 HP, odhodí ho), kachna (plave po hladině, zobe, odletí a vrátí se na vodu). Rozmnožování (sytý dospělý s partnerem do 25 m, strop n + 4), mláďata chodí za matkou. Druhy jako data: `pred`, `brave`, `swim`.
  - Kontrola WebGL2 při startu, zvuk se uspí ve skryté kartě, CHANGELOG.md, LICENSE, standardy (.std/, etapa S2 splněna).
  - Testy: t1–t3, t5–t8 OK. t4 (detail při běhu) v tomto kontejneru padá i na buildu 0.6.0 (běh 15–48 % místo ≥ 75 %) – prostředí nebo starší regrese, ne změna 0.7.0; ověřit znovu.
  - Rozbor ovládání: Claude Doc https://claude.ai/artifact/RyfmS1qv98wHth9MMxYPvK

- 0.8.0 (2026-12-14, větev v0.8-turbo): turbo pro T460 a hra Ohnivá linie. Zadání Ondry: hra na T460 pomalá → 120 FPS, start do 8 s, zachovat grafiku a exploze, a z voxelů a výbuchů udělat zajímavou dynamickou hru s neotřelými nápady a víc než 4 matematicko-algoritmickými triky.
  - **Rozbor 0.7.0** (`docs/ANALYZA_0.8.md`):
    - start 8,7 s;
    - CPU snímku při běhu 4,5 ms (medián), p99 17,5 ms; hlavní žrout byly kolize 2 cm (3,9 ms/snímek);
    - 1 976 uzlů, 1 M quadů, 117–310 volání kreslení, DoF každý snímek.
  - **Turbo**:
    - `src/render/terrain.js` (mega-buffer, buddy, multi-draw + gl_DrawID, statický index s pootočenými vrcholy, ořez směrů stěn a záběru);
    - `src/core/quality.js` (T460 / vyvážená / kino), kolize v PHYS_L 2 (4 cm);
    - `src/render/post.js` (přímá cesta / kouř v ½ rozlišení s gl_FragDepth, jedna kompozice);
    - generátor s mezipamětí sloupců a stromů, sklon a vlhkost na hrubé mřížce, jeskyně trilineárně;
    - fronty streamování bez řazení v každém snímku, předehřátí první mise.
  - **Výsledek** (sandbox, 1 worker): start 2,0 s; CPU 0,6 / 1,7 / 5,1 ms (medián / p90 / p99); terén 2–3 volání, 77–176 k trojúhelníků u spawnu; generování chunku 0,4–1,4 ms; menu → mise hratelná 2,6–3,4 s.
  - **Ohnivá linie** (`src/game/`, `docs/ROZVAHA_0.8.md`):
    - `fire.js`: událostní Dijkstra, elipsa větru Anderson 1983, svah McArthur, koruny, spotting, výbuch, voda, déšť, předpověď;
    - `firegfx.js`: textura stavu s mipmapami pro záři, izochrony, plameny, žhavé částice, kouř;
    - `cabins.js`, `missions.js` (4 mise + volná hra), `game.js` (počasí, blesky, nástroje, rozbuška se zpožďovači, kruh bezpečí, teplo, zvířata, skóre a hvězdy);
    - `src/audio/firesnd.js` (procedurální oheň, déšť, hudba); `src/ui/fireui.js` (výběr misí, brífink, HUD, mapa, výsledky); `src/ui/bench.js` (benchmark).
  - **Vyvážení**: simulace bez zásahu – mise 1 obě chaty shoří (~3 min), mise 2 všechny 3, mise 3 jedna ze tří přežije, mise 4 vše. Jednoduchý robot (řada 50 kg napříč předpovědí 35+ m od chat + voda) misi 1 vyhraje.
  - **Odolnost**: ztráta kontextu WebGL (TDR ovladače, uspání) → terén se po obnovení postaví znovu z dat v paměti, textury požáru se vytvoří znovu (t11_kontext). Dotyková tlačítka podle režimu: ve hře rozbuška a předpověď, v sandboxu kopání, létání, velikost kostky a inventář.
  - **Benchmark** (menu ⏱): založí vlastní misi Louka (předehřátou převezme bez brífinku), 60 s požáru předem, 480 snímků průletu s výbuchem 400 kg, každý snímek čeká na GPU (readPixels 1 × 1); otevřený panel hru nepozastaví (`app.benchOn`); měřicí scéna se pak zahodí a předehřeje se čerstvá mise. Zpráva uvádí i počet rozsahů v multi-draw (ANGLE na D3D11 je rozepíše na samostatná kreslení).
    - Oprava 2026-12-14: s předehřátou misí měřil benchmark Dílnu a požár stál (falešné „✅ 120 FPS“); bez předehřátí brífink zavřel panel s výsledkem. Test t12_bench na starém kódu padá, na novém prochází.
  - **Testy**: u_fire (Node, 8 scénářů), t9_ohniva (tok menu → výsledek, výbuch v požáru, voda, varování), t10_vykon (rozpočty), t11_kontext (cesta přes cíl, cizí pixelStorei, ztráta a obnovení kontextu; obě opravy ověřené mutací), t12_bench (tok benchmarku). Regrese 2026-12-14: u_fire, t1–t12 OK; t4 opět prochází (běh 97 % detailu).
    - t6 nejdřív spadl (telefon na šířku: ovládání 20,1 % plochy > 20 %) kvůli dvěma novým tlačítkům → tlačítka podle režimu, teď 16,6 %.
    - t7 (divočák zaútočí) občas padal (2 z 5 běhů): útočící divočák se otáčel jen 2,2 rad/s, takže s rozběhem měl poloměr zatáčky ~3 m a hráče, kterého začal honit zády k němu, jen obíhal (nejblíž 2,4 m, útok na 1,2 m). Oprava: při útoku otáčení 5 rad/s a zblízka zpomalí na 60 %; pak 48 z 48 pokusů. Že zvířata občas lezou po korunách stromů (až 6 m nad zemí), platí i pro 0.7.0 – neopraveno.
  - **Start**: shadery Three.js světa se překládají předem už v menu (`WorldMode.precompile`: s `KHR_parallel_shader_compile` přes `compileAsync` bez blokování, bez rozšíření synchronně v menu – `compileAsync` bez něj jen varuje); před misí je hotových 14 programů místo 4 a během prvních snímků ani při prvním výbuchu se nic nepřekládá. Na Windows (ANGLE → D3D11) je překlad pomalý, přínos tam je odhad – ve swiftshaderu je první snímek stejně dlouhý (335 ms, rozhoduje kreslení).
  - **Neověřeno**: skutečná GPU HD 520 (benchmark v menu ⏱ to změří); poslech zvuku a hudby; dotyk ve hře; vyvážení misí 2–4 hraním; 60 Hz displej omezuje FPS na obrazovce (Chrome --disable-gpu-vsync --disable-frame-rate-limit).
