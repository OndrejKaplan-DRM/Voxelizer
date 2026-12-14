# Změny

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
