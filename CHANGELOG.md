# Změny

## Program pro Windows – 2026-12-26 (hra zůstává 0.10.0)
- **Voxelizer.exe v zipu**: bez instalace, bez prohlížeče a bez internetu. Světy a nastavení ukládá do složky `data` vedle programu.
- Zavření okna křížkem nebo Alt+F4 napřed uloží rozehraný svět (v prohlížeči se ukládalo jednou za 20 s a tlačítkem „Uložit a ukončit“).
- Celá obrazovka (F11 nebo tlačítko v nabídce) zůstane i po Esc a program si ji pamatuje.
- Úplně první spuštění trvá déle (překlad grafiky), okno při něm ukazuje „Spouštím hru…“ a hru odkryje, až když reaguje.

## 0.10.0 – 2026-12-18 · Hon na Nafoukance
- **Nová hra Hon na Nafoukance** (menu 🎯): bomberman ve 3D na volné louce s taktickou kamerou ze 3. osoby a postavičkou pyrotechnika.
- **Překážky s odolností podle přetlaku**: dřevěná bedna 100 kPa, cihlová zídka 300 kPa, betonový blok 900 kPa, žulový pomník nezničitelný; poškození se sčítá a tmavne, za překážkou ¼ přetlaku (stínění), při kráteru pod nimi překážky sesednou.
- **Nafoukanci**: smyšlené nafukovací loutky narcistních populistů (Sliboň Velkohubý, Ego Zrcadlový, Křiklan Megafonský, Paní Polopravdová, Vůdce Maximus Ego) – hesla v bublinách, řeč přes megafon, billboardy, falešné sliby, megafonové vlny, polopravdivé návnady; před bombami utíkají podle mapy nebezpečí, prasknou nad 50 kPa (konfety, letáky, hlava uletí jako balonek).
- Měřič manipulace (rally, hesla, billboardy), power-upy (+1 bomba, síla, rychlost, dálková rozbuška, kopnutí, zdraví, ověřovač faktů), prokletí (obrácené ovládání, zpomalení, panika), 3 životy, úrovně, skóre a rekordy.
- Zvuky: řečník, řečnice a vůdce přes megafon, jásot davu, splasknutí, prasknutí.
- Engine: háček kolizí `HOOK.solid`, `speedK` hráče, stínění účinků výbuchu na hráče v Honu, `forestAt` v generátoru.
- **Oprava stavění (chyba od 0.9.0)**: postavené kostky a vykopané díry zmizely při dalším přepočtu streamování (pár kroků) a po načtení uloženého světa. Úprava se z nejjemnější úrovně (1 cm) přepočítávala nahoru jen přes načtené úrovně, a od zvětšení nejmenšího voxelu se úroveň 2 cm nenačítá – kreslená úroveň 4–8 cm ji neviděla. Teď se chybějící úroveň dopočte (`LodWorld.cellF`, okraj od 8 cm z generátoru), přepočet drží mezivýsledky v poli; cena úpravy jako v 0.9 (kostka ~14 ms, bomba u hráče ~370 ms ve sandboxu). Ukládání světa je v `src/play/worldsave.js`. Test t15 nově hlídá kostky po přepočtu streamování i uložení → nové spuštění → načtení.
- **Oprava zvířat v dálce**: 30–70 m od hráče je načtený jen hrubý detail (buňky 0,64–1,28 m) a mírný svah v něm vypadá jako schody vysoké 1–2 buňky – vlci, lišky i zajíci u nich přešlapovali a kroužili. Schod, který leží na skutečném terénu (generátor) a ten stoupá mírně, už není překážka (`LodWorld.levelAt`); balvan nebo koruna stromu nad terénem překážkou zůstává. K tomu objížďka překážek, která drží zvolenou stranu (dřív se zvíře u balvanu točilo na místě). Vlk teď kulhajícího zajíce dostihne za ~3 s místo nikdy.
- Test t21 (aréna, kolize, odolnost, stínění, útěk a prasknutí, sliby, power-upy, billboard, výhra, prohra, restart, menu, rozpočty).

## 0.9.0 – 2026-12-15 · Příroda, voda, zvířata, zvuky a dvě nové hry
- **Na Ondrovo přání z 15. 12.**:
  - nejmenší voxel 2× větší (T460 8 cm, Vyvážená 4 cm, Kino 2 cm), bez jemné trávy;
  - smrt: oživení na bezpečném místě, mise běží dál (−300 bodů), žádné „hraní mrtvého“;
  - skok 2× výš (2,5 m), sprint 11 m/s, TNT na klávese 1;
  - stavění „kostky cukru“: kostky na sebe přesně lícují, na zemi se zapustí podle terénu, barva rámečku ukazuje režim.
- **Exploze**: masivnější ohnivá koule (třikrát víc plamenných obláčků ve vlnách, ohniska ve vzduchu, víření s fází, která se zpomaluje a „tichne“, oblouk vzhůru, saze později a víc dohořívání).
- **Obloha**: Mieho halo, slunce s okrajovým ztemněním, paprsky v mracích, kupovité mraky se stínováním a řasy, Měsíc jako osvětlená koule s fázemi (úplněk prosvětlí noc), Mléčná dráha s prachovými trhlinami, barevné hvězdy, meteory; pod obzorem barva mlhy.
- **Kamera**: rozostření popředí i pozadí jako objektiv (bokeh v ½ rozlišení s automatickým ostřením), paprsky skrz terén (Vyvážená, Kino).
- **Příroda**: řeky s korytem, údolím a kaňony v horách (kaskády s pěnou), vrstvy hornin a skalní města, 23 druhů objektů (balvany, skaliska, pískovcové věže a brány, keře, kapradí, borůvčí, slunečnice, kopretiny, máky, levandule, muchomůrky a obří houby, kmeny, pařezy, rákos, lekníny, mraveniště, oblázky, vrby, břízy).
- **Tekoucí voda**: vodní blok teče z kopce po nejbližším spádu (buněčný automat).
- **Zvířata**: samec a samice (paroží), mláďata, staří (šediví, pomalejší), mrzáci (kulhají), plachost, trus, plavání a výstup z řeky (nikdo nepase dno), nový jelen. Vlci a lišky loví hlavně slabé.
- **Ekosystém kraje 10 × 10 km**: věk × pohlaví, tráva, Holling II/III, myslivost, nosnost stanovišť, náhoda malých populací a imigrace; panel 🦌 s grafem a přetočením o 50 let (ověřeno 300 let: soužití bez vymírání, bez myslivosti přemnožení srnců a divočáků a úbytek jelenů).
- **Zvuky přírody**: 15 procedurálních hlasů (kos, pěnkava, koňadra, kukačka, datel, vrána, puštík, cvrček, žáby, čmelák, jelen v říji, štěkající srnec, divočák, liška, kachna), šum listí, potok a příboj; ranní sbor, noc, roční doby; po výbuchu ztichne les a ozvou se vrány.
- **Prohlídka krajiny** (P / menu): přelet a posun jako po mapě ve stylu Planetky 8, dvojklik = přelet, vyhlídkový let, miniatura (tilt-shift), hráč sem.
- **Nová hra Řetězová reakce** (menu): hlavolam na fyzice náloží – přenos detonace do 0,6·W^⅓, ohnivá koule zapálí, vlna nad 20 kPa odhodí; relé, bezpečná vzdálenost, hvězdy a rekordy.
- **Opravy**:
  - náhled v okně claude.ai (blob: workery zakázané) → vlákna přes data: URL a test „ping“, jinak tichý přechod na hlavní vlákno bez varování;
  - díry a „krabice“ v terénu při změně detailu (seznam kreslení hned po výběru uzlů, jemné uzly se drží do načtení hrubších, podzemní hornina bez sukní).
- Testy: t13 vlákna, t14 smrt, t15 stavění, t16 příroda, t17 ekologie (300 let), t18 zvuky (offline syntéza v Node), t19 prohlídka, t20 řetězová reakce.

## 0.8.0 – 2026-12-14 · Turbo pro T460 a hra Ohnivá linie
- **Hra Ohnivá linie**: lesní požár hasíš výbuchy.
  - Kráter a výhoz dělají pás bez paliva, rázová vlna nad 35 kPa sfoukne plameny, nad 50 kPa padají stromy.
  - Nástroje: vodní vak, protioheň, rozbuška se zpožďovači.
  - 4 mise a volná hra, předpověď požáru promítnutá do terénu, mapa, skóre a hvězdy.
  - Zvířata utíkají před ohněm, chaty hoří a padají.
  - Procedurální zvuk ohně a hudba podle nebezpečí.
- **Požár**: událostní Dijkstra na mřížce 1 m s elipsou větru (Anderson 1983) a svahem (McArthur), korunový požár, žhavé částice, noc a déšť.
- **Turbo jádro**:
  - vlastní WebGL2 renderer terénu (jeden vertex buffer, buddy alokátor, multi-draw + `gl_DrawID`, statický index, ořez odvrácených stěn): 2–3 volání kreslení místo 117–310;
  - kolize ve 4 cm (3,9 → 0,4 ms);
  - předvolby kvality T460 / vyvážená / kino (= vzhled 0.7.0);
  - kouř a oheň v ½ rozlišení s měkkým okrajem;
  - jeden kompoziční průchod a obloha až po terénu;
  - generátor 2–4,7× rychlejší;
  - předehřátí první mise pod menu.
- **Měření** (sandbox): start světa 8,7 → 2,0 s, CPU snímku při běhu 4,5 → 0,6 ms (medián), p99 17,5 → 5,1 ms.
- **Benchmark v menu**: doba snímku CPU + GPU bez omezení 60 Hz.
- Nápověda s ovládáním hry a „Triky pod kapotou“, rozbory `docs/ANALYZA_0.8.md` a `docs/ROZVAHA_0.8.md`.
- Obnova po ztrátě kontextu WebGL (TDR ovladače, uspání notebooku): terén a textury požáru se postaví znovu.
- Benchmark měří svět mise i s předehřátou misí v pozadí, požár během měření běží a výsledek zůstane v panelu.
- Shadery světa se překládají předem a paralelně už v menu (žádné zaškobrtnutí v prvním snímku mise a při prvním výbuchu).
- Útočící divočák hráče už neobíhá (rychlejší otáčení, zblízka zpomalí).
- Dotyková tlačítka podle režimu (hra: rozbuška a předpověď; sandbox: kopání, létání, velikost kostky, inventář).
- Testy: `u_fire` (Node), `t9_ohniva`, `t10_vykon`, `t11_kontext`, `t12_bench`; t4 (detail při běhu) opět prochází.

## 0.7.0 – 2026-12-14
- Menu po vzoru Sluneční soustavy 200: Pokračovat, Svět, Dílna, Nastavení, Ovládání, celá obrazovka, ukončit (uloží svět).
- Esc = o krok zpět ve všech oknech; inventář zavře Tab, E, Esc, pravé tlačítko i klik mimo; jen jedno okno naráz.
- Klávesy: běh oba Shifty, krčení C a oba Ctrl, Alt podržet = volná myš, F1 nápověda, F2 Dílna/Svět bez pauzy, +/− mění položku.
- Inventář s hodnotami: velikosti kostek, zásoby nálží s doplňováním, dvojklik, číslo nad položkou = do slotu.
- Opravy: zmizelý panel Dílny (tlačítko 🧰, Tab), uhaslé nálože blokovaly pokládání, nastavení s verzí (reset dotyku, rozlišení a detailu).
- Automatické snížení detailu při dlouhé frontě chunků, ukazatel „okolí %“.
- Zvířata: liška, divočák (brání selata), kachna (plave, odletí a vrátí se), rozmnožování, mláďata za matkou.
- Volba „Začít znovu“ u stejného seedu; kontrola WebGL2 při startu; zvuk se uspí ve skryté kartě.

## 0.6.0 – 2026-12-14
- Výbuch zesílený 10×: oslnění, kymácení obzoru, kopule rázové vlny, saze v ohnivé kouli, paprsky a rýhy, hořící pahýly; app.js?v=verze.

## 0.5.0 – 2026-12-13
- Fyzikální výbuch (Kingery–Bulmash), kráter jako operace generátoru, řetězení, odhození hráče.

## 0.1.0 – 0.4.0 – 2026-12-13
- Jádro (1 cm, 10 úrovní detailu), Dílna, Svět, TNT, dotykové ovládání, 4 zvířata. Podrobně v docs/STAV.md.
