# TODO – Voxelizer (stav 2026-12-24, po 0.10.0)

Pořadí: v každé části nahoře nejdřív. Zdroje: audit std 2026-12-24, deník `.std/journal.jsonl` (záznamy `warn` s revisit „úklid 0.10.1“), předávka `docs/PREDAVKA_2026-12-24.md`.

## A. Čeká na Ondru
- [ ] Zpětná vazba z hraní Honu 0.10.0 (tempo, obtížnost úrovní, kamera, čitelnost, hlasy) a stavění po opravě. Postup: stížnost → měřitelná podmínka → test → oprava.
- [x] `v0.10-hon` sloučena do `main` (2026-12-24, PR 1).
- [ ] GitHub Pages: obnovit na 0.10.0, nebo nechat (`gh-pages` je na 0.7.0).
- [ ] Směr další verze – přináší Ondra; zamítnuté směry v `docs/STAV.md` nenabízet.

## B0. Chyby hry, které našla zkouška programu pro Windows (2026-12-26)
- [ ] Ukládání může předběhnout načítání: `WorldMode` pustí `load()` na pozadí a `spawned` na ni nečeká. Automatické uložení nebo
  „Uložit a ukončit“ před koncem čtení přepíše uložený svět prázdným (zpomalené čtení o 1,5 s: 13 upravených chunků → 0). Oprava: `save()` počká
  na slib z `load()`. V programu pro Windows to při zavření křížkem hlídá `shell/voxelizer/pred-koncem.js`, v prohlížeči nic.
- [ ] Uložení daleko od stavby zahodí záznamy kostek: `Builder.save()` je filtruje přes `alive()`, a to v nenačtené krajině vrací false
  (400 m od stavby 10 → 0). Voxely zůstanou, ale nové kostky se už ke staré stavbě nezarovnají. Oprava: vyřadit jen kostky, jejichž chunk je načtený.
- [ ] Zdržený start nechá hru bez vláken: fond (`src/core/pool.js`) dává workerům 4 s na odpověď, ale počítá i dobu, kdy stojí hlavní
  vlákno (vyvoláno umělým zastavením na 6 s, na serveru s Windows se to zatím nestalo). Pak staví svět na hlavním vlákně až do dalšího načtení. Oprava: měřit až od prvního snímku.
  V programu pro Windows to řeší `shell/voxelizer/po-startu.js` (načte hru ještě jednou), v prohlížeči nic.
- [ ] Úplně první start ve Windows trvá na serveru s procesorovou grafikou 17 až 84 s, další pod 1 s; na T460 změřit. Žádné volání WebGL stránku
  dlouho nedrží (nejdelší 0,17 s), překlad shaderů běží na pozadí a vezme procesor celému počítači. Podezřelá, neověřeno: smyčka 28 vzorků
  hloubky ostrosti (`src/render/post.js`, `FS_DOF2`) – překladač HLSL ji nejspíš rozbalí; zkusit `textureLod` a změřit programy po jednom.
- [ ] Vstup do světa asi 0,4 s po startu vypíše chybu Three.js „reading 'isReady'“ (zahozený předehřátý svět uprostřed překladu shaderů); neškodné.

## B. Úklid 0.10.1 (beze změny chování; po každém kroku testy a `std check --ratchet`)
1. Rychlé opravy:
   - bublina hesla podle `dt` místo `b.t += 1 / 60` (`src/game/hunt_leaders.js:212`);
   - mez prasknutí jedním zdrojem: `POP_P` do `hunt_arena.js` nebo `hunt_rules.js`, `hunt_leaders.js:175` ji importuje;
   - uvolnit object URL po startu workeru (D1: 2× `createObjectURL`, 0× `revokeObjectURL`);
   - písmo 8 px v `src/index.html` (E5) na ≥ 11 px;
   - π ručně (`nature.js:81`, `chain.js:29–30`) → `Math.PI`; semínko 1234 ve 4 souborech → jedna konstanta (C2).
2. Sdílení pomocníci testů v `test/h.mjs`: `ready(page)` (spawned a pending 0) a `step(page, s)` s předáním řízení po 10 snímcích; testy je převezmou (dnes má každý vlastní smyčku).
3. Formátování hustých řádků (nad 160 znaků: hunt*.js 94, animals.js 60, worldmode.js 40) – samostatný commit jen s formátováním, pak testy.
4. B2 a B1: rozdělit funkce nad 80 řádků (`player.js:28` 104, `fireui.js:12` 102, `worldmode.update` 102, `animals.think` 101, `lodstream.js:143` 100); `animals.js` (580 ř.) na data druhů / pohyb / chování, `worldmode.js` (574 ř.) – přepínač režimů (Hon, Prohlídka, Řetězová reakce) zvlášť.
5. Standardy „Co teď“: E3 vývojářský režim (`#dev`), H2 O aplikaci z buildu (`__BUILD__` ze `std stats`), C1 jedno schéma nastavení (dnes 4 úložiště: `store.js`, `game.js`, `main.js`, `fireui.js`), D2 test cyklu start → konec × 5 (`std attest D2`), E1 panel (o aplikaci, konec, hudba a efekty zvlášť), E4 obnovit výchozí nastavení.
6. `std check --eslint` (přesné délky funkcí a složitost ze stromu) a `std map`.

## C. Prověřit (z minulé práce)
- `t10_vykon`: špičky CPU při běhu (p99 10 / 7 / 8 / 8,2 ms, mez 8; 2 ze 4 běhů 2026-12-24 padly). Zjistit, který systém špičku dělá (streamování, přemeshování, GC), pak opravit kód, nebo zdůvodnit jinou metriku. Mez jen tak neposouvat.
- Zvířata na hrubém LOD: podíl zvířat výš než 1 m nad `heightAt` – tolerance 1,5 buňky je na L7 až 1,9 m, balvan nebo nízká koruna tak může projít jako terén. Měřit v t7 nebo t17.
- Trvalost ostatních úprav po přepočtu streamování a po uložení → načtení: razítko modelu z Dílny, kopání, voda, rozpad staveb výbuchem (`tnt.js`), krátery sandboxové bomby v dálce. t15 hlídá jen kostky.
- Hon: klávesy v nápovědě proti keymapě (jedna tabulka), dotyk (ťuknutí = bomba, podržení = dálkové odpálení) v emulaci telefonu.
- Z 0.9 bez lidské zkoušky: vyvážení úrovní Řetězové reakce, prohlídka dotykem, zvuky přírody, chování zvířat okem po delší době.
- Známé od 0.7.0, neopraveno: zvířata občas lezou po korunách stromů (až 6 m nad zemí).

## D. Neověřeno (v sandboxu nejde)
- Skutečná GPU T460 (HD 520) s 8cm voxely a v aréně Honu, poslech hlasů a zvuků, skutečný telefon a tablet.
