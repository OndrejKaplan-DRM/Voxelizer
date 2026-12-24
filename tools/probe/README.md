# Sondy (tools/probe)

Jednorázové sondy a měřicí skripty z ladění verzí 0.8–0.10. Do 2026-12-24 existovaly jen v kontejneru sešny (`/home/claude/tools`); sem je přenesla předávka 2026-12-24 s cestami upravenými na repo. Nejsou součástí `npm test` a audit standardů je nepočítá do kódu (`tools/`).

Spouštění: z kořene repa po `npm run build` (sondy v prohlížeči berou `dist/` přes `test/h.mjs`), např. `node tools/probe/v0.10/editcost.mjs`, `node tools/probe/v0.10/offline_hon.mjs "$(pwd)/dist/voxelizer-offline.html"`. Výstupy (PNG, CSV) jdou do `test/out/probe/`. Počítají se sandboxem: `/usr/bin/google-chrome` se swiftshaderem a globální Playwright. Ověřeno spuštěním 2026-12-24: `eko2.mjs`, `offline_hon.mjs`, `editcost.mjs`.

Podsložky podle verze, ve které sonda vznikla (`v0.8`, `v0.9`, `v0.10`; nejvýš 50 souborů ve složce podle standardu A4). Starší odkazy v deníku a rozvahách (`tools/boar.mjs`, `tools/sites.mjs`, `tools/mapascii.mjs`) míří do `tools/probe/v0.8/`. Kopie testu t7 pro trasování (t7hunt, t7trace) a srovnání s pracovním stromem 0.9 vynechány; `cmp.mjs` bere starou verzi z `OLD_DIST`.

| Soubor | Verze | Co dělá |
|---|---|---|
| `v0.8/balance.mjs` | 0.8 | Vyváženost: mise bez zásahu vs. jednoduchý „robot“ (řada náloží napříč předpovědí 60–100 s před chatami, voda u chat) |
| `v0.8/boar.mjs` | 0.8 | divočák: 12 opakování scénáře 8 z t7 v jedné stránce (cwd = repo, které se testuje) |
| `v0.9/boom.mjs` | 0.9 | snímky výbuchu 400 kg v časech T (s); cwd = repo; výstup PNG do OUT |
| `v0.10/buildshot.mjs` | 0.10 | snímek postavené věže a kostky po přepočtu streamování (oprava stavění 0.10.0) |
| `v0.8/cdpprof.mjs` | 0.8 | CPU profil přes CDP během běhu hráče (render vypnutý) → vlastní čas po funkcích |
| `v0.9/chainshot.mjs` | 0.9 | odpálit zdálky, snímek uprostřed řetězu |
| `v0.8/cmp.mjs` | 0.8 | Srovnání 0.7.0 a 0.8 ze stejných kamer → mřížka snímků |
| `v0.8/cpuprof.mjs` | 0.8 | CPU po subsystémech při běhu (render vypnutý). Argument: JSON {q,minL,range} |
| `v0.9/dofshot.mjs` | 0.9 | snímky rozostření jako kamera (0.9.0) |
| `v0.10/editcost.mjs` | 0.10 | cena úprav na hlavním vlákně: kostka 2/8/16 jednotek, kopání, bomba u hráče, bomba 25 m (DIST=jiný dist pro srovnání) |
| `v0.9/eko.mjs` | 0.9 | 1000× a víc zrychlená simulace kraje: 300 let (7 200 dní), CSV pro grafy + kontrola vzorců |
| `v0.9/eko2.mjs` | 0.9 | ekosystém kraje: rychlý běh s výpisem populací po letech (Node) |
| `v0.9/eko3.mjs` | 0.9 | ekosystém kraje: varianta bez myslivosti (Node) |
| `v0.9/eko4.mjs` | 0.9 | ekosystém kraje: citlivost na parametr (Node) |
| `v0.9/eko5.mjs` | 0.9 | ověření vzorců (300 let = 7 200 herních dní; herní den = 20 min → ~2 400 h skutečného času za desítky ms) |
| `v0.9/ekoshot.mjs` | 0.9 | snímek panelu ekosystému |
| `v0.10/flee.mjs` | 0.10 | stejná příprava jako t7 |
| `v0.8/flow.mjs` | 0.8 | Tok z pohledu hráče: otevřít, menu → Ohnivá linie → Louka, brífink, start; časy (render vypnutý i zapnutý) |
| `v0.8/gametest.mjs` | 0.8 | Ohnivá linie: start mise, šíření, předpověď, nálože, snímky |
| `v0.8/genbench.mjs` | 0.8 | Mikrobenchmark generátoru v Node: chunky kolem spawnu po úrovních |
| `v0.8/gload.mjs` | 0.8 | Proč se svět mise načítá pomalu: průběh fronty |
| `v0.8/gload2.mjs` | 0.8 | průběh fronty načítání světa mise (druhá varianta) |
| `v0.8/gprof.mjs` | 0.8 | CPU profil hry při velkém požáru (render vypnutý) |
| `v0.8/gvis.mjs` | 0.8 | Vizuální kontrola Ohnivé linie: pohled z očí na frontu, hořící koruna, výbuch, noc |
| `v0.8/hh.mjs` | 0.8 | Vlastní harness pro srovnání verzí: serve(dir, port) + open(port) se swiftshaderem |
| `v0.10/huntshot.mjs` | 0.10 | sonda Honu: start, pár kroků, snímek z taktické kamery, stav |
| `v0.10/huntshot2.mjs` | 0.10 | výbuch: bomba odpálena, snímek ohnivé koule s Nafoukancem |
| `v0.10/huntsim.mjs` | 0.10 | kalibrace Honu: (a) hráč nic nedělá – za jak dlouho manipulace dojde na 100 %; (b) jednoduchý robot – kolik Nafoukanců propíchne |
| `v0.8/loadprof.mjs` | 0.8 | Načtení: počty a časy úloh workerů do spawnu a do dotažení |
| `v0.8/lodexp.mjs` | 0.8 | Experiment: počet uzlů, quadů a čas načtení pro různé (q, minL, range). |
| `v0.8/mapascii.mjs` | 0.8 | ASCII mapa území mise: . tráva, T les, ~ voda, ^ skála, C chata (zadaná), F zapálení, S start; 1 znak = 8 m |
| `v0.9/natfind.mjs` | 0.9 | najdi poblíž startu řeku, skalní město a vzorek objektů (Node, přímo generátor) |
| `v0.9/natshot.mjs` | 0.9 | snímky přírodních objektů (skály, řeka, skalní město) |
| `v0.8/offline.mjs` | 0.8 | offline build z disku (file://): načtení, verze, mise do brífinku, žádné chyby stránky |
| `v0.10/offline_hon.mjs` | 0.10 | offline build z disku (file://): Hon na Nafoukance se spustí přes menu 🎯 (bez zámku kurzoru), aréna, Nafoukanci, HUD, bomba, žádné chyby |
| `v0.10/persist.mjs` | 0.10 | uložení → nové spuštění světa: kostky, edity, poloha hráče (sonda k opravě 0.10.0) |
| `v0.10/persist2.mjs` | 0.10 | kostky po přepočtu streamování a po cestě 400 m tam a zpět (sonda k opravě 0.10.0) |
| `v0.8/precomp.mjs` | 0.8 | první snímky mise po převzetí předehřátého světa: s předběžným překladem shaderů a bez (?noprecompile) |
| `v0.8/prof07.mjs` | 0.8 | Profil 0.7.0: čas načtení, CPU na snímek (render vypnutý), volání kreslení a trojúhelníky. |
| `v0.8/sites.mjs` | 0.8 | Hledání míst pro mise (seed 1234): podíl trávy, lesa, vody, skály a rovinky pro chaty v okně 320 m |
| `v0.9/skyshot.mjs` | 0.9 | snímky oblohy v různou denní dobu (0.9.0) |
| `v0.8/skytest.mjs` | 0.8 | kontrola oblohy pod obzorem |
| `v0.8/smoke08.mjs` | 0.8 | Rychlá kontrola 0.8: start světa, jeden skutečný snímek, chyby, statistiky |
| `v0.8/spikes.mjs` | 0.8 | Rozložení času jednotlivých částí update při běhu (render vypnutý) |
| `v0.10/t7pop.mjs` | 0.10 | zajíci během prvních 40 s populace (cíl, počet, stav, vzdálenost) |
| `v0.10/t7prof.mjs` | 0.10 | výškový profil terénu a vlhkost na pásu lovu z t7 (odhalil „schody“ hrubého LOD) |
| `v0.10/t7wolf.mjs` | 0.10 | jemný průběh lovu vlka za zajícem po 0,2 s (poloha, směr, objížďka) |
| `v0.8/tntprof.mjs` | 0.8 | Výbuch 3 200 kg: čas detonace na hlavním vlákně, snímky update během výbuchu, snímky obrazu |
| `v0.9/tourshot.mjs` | 0.9 | snímek prohlídky z výšky: hned a po dostreamování |
| `v0.8/uishots.mjs` | 0.8 | Snímky rozhraní: menu, mise, brífink, hra s HUD, výsledek |
| `v0.9/wmap.mjs` | 0.9 | ASCII mapa vody kolem bodu: ~ řeka (wl > moře), = moře, . souš; čísla = hloubka |
