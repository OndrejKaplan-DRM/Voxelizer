# Ohnivá linie – rozvaha hry (0.8.0)

Kristína (Claude) pro Ondřeje · 2026-12-14 · zadání: „udělej z voxelů a propracovaných explozí velice zajímavou a dynamickou hru s neotřelými nápady a víc než 4 matematicko-algoritmickými triky“.

## Nápad jednou větou

Lesní požár, proti kterému bojuješ výbuchy. Výbuch tu ničí jen to, co by jinak shořelo, a nálož je hasičský nástroj.

## Proč zrovna tohle (a ne další „rozstřílej všechno“)

- **Fyzika výbuchu je už propracovaná** (Kingery–Bulmash, kráter, rázová vlna, lámání stromů). Hra ji obrací k užitku:
  - kráter a výhoz = pás bez paliva;
  - rázová vlna nad 35 kPa sfoukne plameny;
  - nad 50 kPa padají stromy, takže oheň bez korun nepřeskočí.
- **Skutečné základy**:
  - protipožární pásy z trhavin se opravdu dělají (fireline explosives);
  - ropné požáry se hasí výbuchem (Red Adair, Kuvajt 1991);
  - vodní vaky s náloží se zkoušely na mlhovou clonu.
- **Rozhoduje plánování, ne reflex**:
  - požár jde po větru a do kopce;
  - vítr se v misi otočí, a předpověď ti ukáže, co z toho plyne.
- **Hodí se i pro děti**: zachraňuješ chaty a zvířata. Zvířata před ohněm utíkají a výbuch je vyplaší z cesty.

## Neotřelé nápady

1. **Výbuch jako hasicí nástroj** se třemi účinky podle přetlaku (pás, sfouknutí, rozmetání paliva). Sfouknutá tráva doutná a s pravděpodobností se znovu rozhoří, takže jedna rána nestačí.
2. **Předpověď promítnutá do terénu**: izochrony po 30 s přímo na zemi (a v mapě). Po každém výbuchu se do dvou desetin sekundy přepočítají – okamžitá zpětná vazba „co kdyby“.
3. **Kruh bezpečí**: při míření ukazuje smrtelný přetlak (300 kPa) a poškození plic (70 kPa) pro TNT ×10. Hra varuje, když nálož rozmetá chatu (140 kPa).
4. **Rozbuška se zpožďovači**: všechny nálože jdou v rychlém sledu po 35 ms jako elektronické rozbušky. Vlna jedné proto nerozhází ostatní; u zápalné šňůry by je odhodila nebo zapálila.
5. **Protioheň**: zapaluješ trávu proti hlavnímu ohni, když fouká od tebe. Riskantní a účinné.
6. **Počasí s účinkem**:
   - noc = vyšší vlhkost a pomalejší oheň;
   - otočka větru přepíše plán;
   - suchá bouřka zapaluje les blesky;
   - déšť misi končí.
7. **Korunový požár a žhavé částice**: jehličnany chytají snáz a hořící koruna hází uhlíky desítky metrů po větru (spotting). Pás tak musí být široký nebo bez stromů za ním.

## Matematicko-algoritmické triky (víc než 4)

| # | Trik | Kde | Co to dává |
|---|---|---|---|
| 1 | Událostní Dijkstra (minimum travel time) s líným mazáním v haldě na typovaných polích; 16-okolí kvůli izotropii | `src/game/fire.js` | šíření stojí jen tolik, kolik buněk právě hoří (0,17 ms na krok při 6 000 hořících) |
| 2 | Huygensova elipsa R(θ) = R_h(1 − e)/(1 − e·cos θ) s LB podle Andersona (1983), McArthurovo pravidlo svahu z tabulky | `ros()` | věrný tvar požáru (test: kruh v klidu, LB ~3 při 5 m/s, svah ×2 / ×0,5) |
| 3 | Předpověď = tatáž relaxace nad kopií bez náhody, po dávkách 1,5 ms; textura se píše jen pro navštívené buňky | `forecastStart/Step` | shoda se simulací na 0,000 s (test), přepočet ~30 ms rozložený do snímků |
| 4 | Destrukce v prostoru textury: žár, ohoření, popel, spálené koruny jako RGBA nad územím; listí se zahazuje hashem po voxelech | `terrain.js`, `firegfx.js` | ohořelý les ve všech úrovních detailu bez přemeshování |
| 5 | Mipmapy textury požáru = 2D šíření světla (záře je jedno čtení z rozmazané úrovně) | `terrain.js` | noční záře krajiny za cenu dvou čtení textury |
| 6 | Izochrony kreslené z derivací: \|fract(t/30) − ½\| / fwidth(t/30) | `terrain.js` | stejně tenké čáry zblízka i zdálky |
| 7 | Jedno volání kreslení terénu: mega-buffer + buddy alokátor + multi-draw + `gl_DrawID` + statický index s pootočenými vrcholy + ořez po směrech stěn | `terrain.js` | 2–3 volání místo 117–310 |
| 8 | Kouř a plameny v ½ rozlišení s hloubkou max 2 × 2 zapsanou přes `gl_FragDepth` | `post.js` | překreslování výbuchu za čtvrtinu |
| 9 | Plameny: stabilní hash × váha 1/(1 + (d/50)²) se zpětnou vazbou na rozpočet instancí | `firegfx.js` | stálý počet plamenů bez blikání, blízko hustě, daleko řídce a větší |
| 10 | Generátor: LRU sloupců + afinita fondu, hladká pole na hrubé mřížce, jeskyně trilineárně z uzlů po 4 voxelech | `gen.js` | 2–4,7× rychlejší chunk |

## Herní smyčka

Brífink, pak hra:
- položit nálože (pravé tlačítko);
- odejít za žlutý kruh;
- odpálit rozbuškou (G);
- sledovat předpověď (M);
- hasit vodou, zakládat protioheň.

Konec: déšť, uhašení, nebo ztráta všech chat či vlastní smrt. Skóre se skládá ze zachráněných chat (1 000 za každou), nezasaženého lesa, nespálené plochy, zvířat a ušetřených náloží. Hvězdy jsou podle prahů mise a ukládají se do `localStorage` (`vox-fire`).

## Mise (svět krajina, semínko 1234)

Místa vybraná skriptem `tools/probe/v0.8/sites.mjs` z palivové mapy; mapy ASCII z `tools/probe/v0.8/mapascii.mjs`.

| Mise | Co učí | Bez zásahu (simulace) | Jednoduchý robot |
|---|---|---|---|
| 1 Louka u Hrázek | pás náloží, vzdálenost od chat | obě chaty shoří (~180–290 s) | pás 50 kg + voda: obě chaty, výhra |
| 2 Les nad jezerem | korunový požár, voda | všechny 3 chaty shoří | – |
| 3 Vítr se točí | otočka větru po 120 s, protioheň | 1 ze 3 přežije | – |
| 4 Noční bouřka | blesky, noc, nárazy větru | vše shoří, zbude 6 % lesa | – |
| Volná hra | náhodné místo a počasí | – | – |

## Co je věc vkusu a co neověřeno

- Rychlost šíření je pomalejší než u skutečných australských travních požárů (CSIRO ~0,27 × rychlost větru), kvůli hratelnosti: hlava ~0,6 m/s při větru 5 m/s.
- Síla výbuchů je ×10 (Ondrova volba z 0.6.0) i ve hře. Proto jsou kruhy bezpečí velké a nálož 50 kg u chaty ji rozmetá.
- **Neověřeno**:
  - zábavnost a vyvážení misí 2–4 skutečným hraním (jen simulací bez zásahu);
  - poslech hudby a zvuku ohně;
  - dotykové ovládání hry (tlačítka přidaná, nezkoušená na zařízení);
  - výkon na skutečné HD 520 (benchmark v menu).
