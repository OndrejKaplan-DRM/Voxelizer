# Voxelizer 0.10.0 – Hon na Nafoukance (rozvaha)

Autorka: Kristína (Claude) pro Ondřeje · 2026-12-18

## 1. Zadání a výklad

Ondra (17. 12.): „Udělej z toho lov. Hon. S explozemi. Něco jako Dyna Blaster nebo Atomic Bomberman, ale ve 3D a na volném prostranství, kde jsou zničitelné překážky s různou úrovní rezistence. Nepřátelé ať jsou narcističtí populističtí vůdci, co plánují masové manipulační kampaně a vykřikují populistická hesla.“

| Přání | Výklad |
|---|---|
| bomberman ve 3D | mřížka 2 m položená na skutečný terén louky, bomby do buněk, řetězení, power-upy; taktická kamera ze 3. osoby (ve vlastní kůži by mapa nebyla čitelná) |
| volné prostranství | žádné zdi kolem; pomníky jen na ¾ lichých buněk, ~44 % ostatních buněk zastavěných (ne uzavřené bludiště); stromy a balvany zůstávají |
| různá rezistence | skutečný přetlak výbuchu (Kingery–Bulmash) proti pevnosti: bedna 100 kPa, cihly 300, beton 900, žula nezničitelná; poškození se sčítá |
| populističtí vůdci | **smyšlení** Nafoukanci – nafukovací loutky s velkou hlavou; jména, podoba i hesla vymyšlené, rétorika posbíraná napříč spektrem, žádná skutečná osoba ani strana |
| manipulační kampaně | měřič manipulace: rally, hesla a billboardy ho plní, propíchnutí a zničené billboardy ho snižují; na 100 % „vyhráli volby“ |

## 2. Pravidla

- Bomba: rozbuška 2,8 s, síla 1 kg (×10 jako všude) → ohnivá koule Ø 8 m, smrt hráče do ~4 m, plíce do ~8 m. Bomby se řetězí: v ohnivé kouli nebo nad 150 kPa bez krytu.
- Stínění: kdo stojí za pevnou buňkou (DDA přes mřížku), dostane ¼ přetlaku; koule za kryt nedosáhne, úlomky jen z 15 %. Billboard je plachta a vlnu nezastaví.
- Nafoukanec praskne nad 50 kPa nebo v ohnivé kouli (vůdce má 3 životy a ego, které roste s měřičem). Plíce hráče snesou 70 kPa: loutky jsou křehčí.
- AI: každých ~0,3 s mapa nebezpečí (čas do výbuchu a přetlak v buňkách, řetězení bomb) → BFS s časem: na cestě nesmí do buňky, která vybuchne dřív, než ji projde (+0,6 s rezerva). V nebezpečí hledá nejbližší bezpečnou buňku (kryt navíc), jinak aspoň nejmenší přetlak. Hráče v dohledu do 8 m se bojí a utíká za kryt.
- Kampaně: Sliboň pokládá falešné sliby (zlatá hvězda, obrátí ovládání), Ego staví billboardy se svou tváří, Křiklan dělá rally s megafonovými vlnami (zpomalí), Polopravdová pokládá růžové návnady (40 % je skutečných), vůdce dělá všechno.
- Power-upy z trosek: +1 bomba (do 7), síla ×1,6 (do 6,5 kg), rychlost +12 % (do 150 %), dálková rozbuška, kopnutí bomb, zdraví +35, ověřovač faktů (25 s imunita, odhalí prázdný slib). Výbuch power-upy v kouli zničí.
- Úrovně: 1 = 2 Nafoukanci (17 × 17 buněk), 2 = 3 (19 × 19), 3 = 4 + vůdce (21 × 21), dál víc a rychleji. 3 životy, skóre, hvězdy podle zbylé manipulace, rekordy.

## 3. Měření (sandbox, swiftshader)

| Co | Výsledek |
|---|---|
| CPU Honu za snímek (bez kreslení, 4 Nafoukanci) | ~0,03 ms |
| kreslení v aréně | 30 volání Three.js + 3 terénní, ~100 k trojúhelníků |
| nečinný hráč, úroveň 1 | prohra za ~306 s |
| nečinný hráč, úroveň 3 | prohra za ~170 s (návnady občas propíchnou jiného Nafoukance) |
| robot, který se přenáší ke Nafoukancům a klade bomby | úroveň 1 za 24 s, úroveň 3 za 106 s (vůdce se 3 životy ~80 s) |
| útěk před bombou na otevřeném poli 11 × 11 s pomníky | 3/3 běhy přežil, ušel 6–9 buněk |
| stínění hráče 4 m od bomby | za žulovým pomníkem 6 % zdraví, bez krytu 100 % (smrt) |
| postavené kostky po přepočtu streamování / po uložení a novém spuštění | 0.9.0: 3 → 0 / 6 → 0; 0.10.0: 3 → 3 / 6 → 6 (t15) |
| cena úpravy na hlavním vlákně (sandbox; 0.9.0 → 0.10.0) | kostka 16 → 13–14 ms, kopání 28 → 20–35 ms, bomba u hráče 325 → 360–384 ms, bomba 25 m 285 → 310–379 ms |
| zvířata 40–70 m od hráče (hrubý detail 0,64–1,28 m), vlk za kulhajícím zajícem | před opravou kroužil u „schodu“ 1,3 m a nedostihl ho (3/3 pokusy), po opravě ulovil za 2,6–2,8 s (2/2) |

## 4. Triky

1. Kolize stovek kvádrů přes háček fyziky `HOOK.solid` s dotazem O(1) po buňkách (počátek arény zarovnaný na kolizní mřížku 8 cm).
2. Překážky jako 4 InstancedMesh s procedurálními texturami na plátně (bedna, cihly, beton s pruhy, žula) – 4 volání kreslení pro stovky kvádrů; poškození tmavne barvou instance.
3. Sesedání do kráteru podle stejného profilu dna jako generátor (1 − (r/R)^2,5).
4. Mapa nebezpečí = čas do výbuchu + přetlak v buňce, se stíněním a řetězením bomb; BFS s časem.
5. Řeč bez slov: slabiky 5,5/s, formanty přeskakují mezi a/e/i/o/u, megafon = pásmo 450–3 400 Hz, tanh zkreslení a rezonance trychtýře.
6. Přepočet úprav přes nenačtené úrovně: buňka chybějící úrovně se dopočte z jemnější (L1–L2 z 8 / 64 buněk L0), od 8 cm se chybějící chunk vygeneruje hned i se záplatami; mezivýsledky předchozí úrovně v obálce úpravy jsou v hustém poli, takže se děti uvnitř čtou bez Map.
7. Zvířata na hrubém detailu: schod do dvou buněk je průchozí, když nalezený povrch leží do 1,5 buňky od výšky generátoru a ta stoupá mírně – rozliší „schod LOD“ od balvanu či koruny (ty nad terénem leží výš). Objížďka drží stranu (algoritmus „brouk“) a stranu změní až po 4 s marného obcházení.

## 5. Neověřeno

Hraní člověkem (tempo, obtížnost úrovní, čitelnost kamery), dotyk (ťuknutí = bomba, podržení = dálkové odpálení), skutečná GPU T460 v aréně, poslech hlasů.
