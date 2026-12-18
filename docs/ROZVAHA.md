# Voxelizer – rozvaha před programováním

Autorka: Kristína (Claude) pro Ondřeje · 2026-12-13 · verze rozvahy 1

> **Pokračování 2026-12-18 (verze 0.10.0):** Hon na Nafoukance – bomberman ve 3D se smyšlenými nafukovacími populisty – [`ROZVAHA_0.10.md`](ROZVAHA_0.10.md).
>
> **Pokračování 2026-12-15 (verze 0.9.0):** příroda, zvířata a ekosystém, zvuky, prohlídka krajiny a hra Řetězová reakce – [`ROZVAHA_0.9.md`](ROZVAHA_0.9.md).
>
> **Pokračování 2026-12-14 (verze 0.8.0):** turbo pro T460 a hra Ohnivá linie mají vlastní rozvahu v [`ROZVAHA_0.8.md`](ROZVAHA_0.8.md) a rozbor výchozího stavu v [`ANALYZA_0.8.md`](ANALYZA_0.8.md); tahle rozvaha platí dál pro Dílnu, svět a sandbox.

Cíl jednou větou: „hezčí Minicraft“ v prohlížeči se dvěma rozhraními – **Dílna** (editor voxelových modelů) a **Svět** (procházení a přestavování velkého voxelového světa) – který plynule běží na Lenovo T460 (Intel HD 520, i5-6300U 2 jádra / 4 vlákna, 8 GB RAM).

---

## 1. Tvrdá omezení (z čeho všechno ostatní plyne)

| Omezení | Číslo | Důsledek |
|---|---|---|
| GPU Intel HD 520 | ~400 GFLOPS, sdílená RAM, slabá propustnost pixelů | max ~1,5–2 M trojúhelníků ve scéně, < 300 kreslicích volání, žádné kaskádové stíny ve výchozí kvalitě, rozlišení vykreslování 0,75–1,0× |
| CPU 2C/4T | 4 vlákna | 2 workery na stavbu meshů + 1 na generování terénu; hlavní vlákno jen kreslí a fyzika |
| Prohlížeč, WebGL2 | jistý na HD 520 | WebGPU nepoužít jako základ (ovladače Intel 6. gen. jsou na hraně); WebGL2 + Three.js r18x |
| Paměť | rozumně ~1 GB pro tab | voxely v kompaktní paletě (1–2 B/voxel), řídké chunky, vzdálené chunky bez dat (jen mesh) |
| Jemnozrnost | Ondra chce „lepší rozlišení než MC“ | voxel 0,5 m (8× víc voxelů na m³ než MC) jako výchozí návrh; 0,25 m by na T460 znamenalo dohled jen ~40 m |

Počty pro planetu R = 250 m při voxelu 0,5 m: poloměr 500 voxelů, povrch ≈ 3,1 M sloupců, ≈ 3 100 povrchových chunků 32³. Celou ji najednou nemeshovat, ale streamovat kolem hráče (dohled 128–192 voxelů = 64–96 m) + hrubý LOD obal planety pro pohled z dálky. Proveditelné.

---

## 2. #ExpertiKonzilium (5 expertů)

**Dr. Hana Vrbová – grafický programátor enginů (20 let, mobilní a integrované GPU)**
„Na HD 520 rozhoduje počet vrcholů a overdraw, ne shadery. Greedy meshing sníží počet čtyřúhelníků 5–20× proti naivnímu (měřeno u terénu typu MC; u barevně pestrých modelů jen 1,5–3×, protože různé barvy se neslučují). Vrchol zabalit do 2× uint32 (pozice 3×6 bitů, normála 3 b, AO 2 b, materiál/barva 16 b, rozměr quadu). Jeden materiál, jeden shader, chunk = jeden draw call. Stíny: místo shadow mapy per-vertex AO + ‚sky light‘ šířený ve voxelech – to dá 80 % dojmu za 5 % ceny. Shadow mapu jen jako volbu ‚vysoká kvalita‘.“
*Limit tvrzení:* poměry greedy meshingu závisí na obsahu, ověřím vlastním měřením (3/5).

**Ing. Tomáš Kříž – architekt herních simulací a vícevláknových systémů**
„Data a meshování musí být mimo hlavní vlákno od prvního dne, dodělávat to později je přestavba. Chunk 32³, data v `Uint16Array` (index do palety), přenos do workeru jako transferable buffer, zpět pole vrcholů. Fronta priorit podle vzdálenosti a směru pohledu. Úpravy hráče = přímý zápis + okamžitý přemesh dotčeného chunku (a sousedů na hraně). Svět je deterministický ze semínka; ukládají se jen změny (diff), proto save zůstane malý.“

**Mgr. Eva Šimková – herní designérka (sandbox a kreativní nástroje)**
„Dvě rozhraní jsou dvě různé hry. Dílna je nástroj – vyhrává rychlost a zpětná vazba: zrcadlení, výplň, kouzelná hůlka, undo bez limitu. Svět je zážitek – vyhrává pohyb (setrvačnost, skok s ‚coyote time‘, plavání) a atmosféra (mlha, světlo, zvuk). Most mezi nimi: model z Dílny je v inventáři a dá se ve světě ‚razítkem‘ postavit. ‚Neidentičtí sourozenci‘ nejsou náhodný šum – musí to být parametrický generátor s genomem (druh, výška, rozvětvení, hustota koruny, barva) a semínkem. Odlišnost sourozenců řídí jediný posuvník ‚variabilita‘.“

**RNDr. Pavel Hora – fyzik (simulace pro hry)**
„Klasická fyzika ve voxelech = AABB hráče a rozmítnutá (swept) kolize po osách proti mřížce. Gravitace: na ploché mapě −Y, na planetě radiální směr ke středu a hráčova ‚vertikála‘ se plynule natáčí. Voda: ‚buněčný automat‘ s omezenou rychlostí šíření (MC styl), ne skutečná kapalina. Výbuch: koule odebraných voxelů + impuls do částic + rázová vlna jako rozpínající se prstenec (vizuální) a tlak na hráče 1/r². Na Saturnu velkém (fikce) bych gravitaci zmenšil na hratelnou míru – skutečný Saturn má plynný povrch, takže ‚Saturn‘ bude stylizovaná koule s prstenci z voxelových úlomků.“

**Ing. Jana Dvořák – QA a výkonová inženýrka**
„Bez měření je ‚plynulé‘ jen pocit. Rozpočty: ≤ 16,7 ms snímek na T460 při dohledu 128 voxelů; meshování chunku ≤ 4 ms ve workeru; ≤ 250 draw calls; ≤ 1,5 M trojúhelníků. Testy: headless Chromium řídí simulaci přes `window.__vox`, ne přes snímky; regresní screenshoty z pevných kamer; test kolizí (stovky pokusů chůze proti zdi), test meshování (počet quadů na referenčních modelech). Skutečné FPS na T460 ověří jen Ondra – dodám v aplikaci měřič a ‚benchmark‘ tlačítko.“

**Shoda konzilia:** WebGL2 + Three.js, chunky 32³, workery od začátku, greedy meshing s AO, barevný voxel (materiál + odstín), světlo z voxelů místo stínových map, deterministický svět + diff save.
**Spor:** velikost voxelu (Hana: 0,5 m kvůli dohledu; Eva: 0,25 m kvůli kráse modelů). Kompromis: svět 0,5 m, modely z Dílny se dají do světa vložit buď 1:1 (blok = voxel), nebo jako „jemný model“ v měřítku 1/4 (samostatný mesh, ne editovatelný krumpáčem). → otázka pro Ondru.

---

## 3. #5Why – proč by takový projekt typicky selhal (a co s tím)

Viditelný problém: *„Voxelové hry v prohlížeči na slabém notebooku sekají a projekt se zasekne v polovině.“*

1. **Proč sekají?** Hlavní vlákno staví meshe a GPU kreslí moc trojúhelníků.
2. **Proč je jich moc?** Naivní meshing (každá plocha zvlášť) a velký dohled bez LOD.
3. **Proč se to neřeší?** Architektura vznikla nejdřív „aby to fungovalo“ a optimalizace se přidávají dodatečně, kdy už je kód svázaný.
4. **Proč je svázaný?** Data světa, meshování a renderer nejsou oddělené vrstvy s jasným kontraktem (chunk data → worker → buffer).
5. **Proč chybí kontrakt?** Rozsah (2 rozhraní × desítky funkcí × efekty) svádí stavět do šířky místo do hloubky.

**Kořenová příčina:** stavba do šířky bez pevného jádra. **Náprava:** Etapa 1 = jen jádro (data, workery, meshing, renderer, kolize) se zátěžovým testem a měřením; teprve na něm funkce. Každá etapa končí hratelnou verzí, testem a publikací.

---

## 4. #MentalModels

**Occamova břitva.** Nejjednodušší vzhled, který vypadá „hezčí než MC“: barevné voxely bez textur + per-vertex AO + jemný šum v shaderu + mlha + dobrá obloha. Textury typu MC nepřinesou víc krásy, jen víc práce a paměti.

**První principy.** Voxelový svět je 3D pole čísel. Vše ostatní (mesh, kolize, světlo, voda) jsou odvozené pohledy na to pole. → jedno úložiště (`ChunkStore`), všechny systémy jen čtou/zapisují přes něj; odvozená data jsou zahoditelná a přepočitatelná.

**Inverzní myšlení (jak to zaručeně zkazit):** meshovat na hlavním vlákně; každý voxel jako objekt Three.js; ukládat celý svět; shadow mapy s kaskádami; fyzika přes obecný engine (Rapier) na milion voxelů; rozjet 10 efektů před tím, než jde chodit. → přesně tohle nedělám.

**Druhý řád důsledků.**
- Volná barva na voxel ⇒ horší slučování greedy meshingu ⇒ víc trojúhelníků. Proto materiál + odstín z palety (max 4 096 barev), slučují se jen stejné.
- Planeta s radiální gravitací ⇒ „nahoře“ se mění ⇒ kamera, fyzika, voda i stromy musí znát lokální vertikálu. Proto od začátku abstrakce `up(pos)`, i když první svět je plochý.
- Ukládání změn jako diff ⇒ změna generátoru terénu rozbije staré savy. Proto verze generátoru v savu.

---

## 5. #ELI20 – jak to funguje (pro vzdělaného dvacátníka)

Představ si svět jako obří tabulku v Excelu, jen trojrozměrnou: každá buňka je kostička (voxel) a obsahuje číslo materiálu – 0 je vzduch, 1 tráva, 2 kámen… Celý svět by se do paměti nevešel, tak ho krájíme na bedýnky 32×32×32 kostiček (chunky) a v paměti držíme jen ty kolem hráče.

Grafická karta ale kostičky neumí – umí jen trojúhelníky. Takže pro každou bedýnku spočítáme „slupku“: kreslíme jen stěny kostiček, které sousedí se vzduchem (vnitřek kopce nikdo nevidí). A pak sousední stejné stěny slepíme do větších obdélníků – to je *greedy meshing*. Rovná louka 32×32 tak není 1 024 čtverečků, ale klidně jeden.

Tohle počítání je pracné, a kdyby ho dělal hlavní program, obraz by se zadrhával. Proto ho dělají *workery* – pomocníci na ostatních jádrech procesoru, kteří hotové slupky posílají zpátky.

Stíny v rozích (ambient occlusion) jsou trik: u každého rohu stěny spočítáme, kolik je kolem plných kostiček, a roh trochu ztmavíme. Vypadá to jako měkký stín a stojí to skoro nic. Podobně „světlo z oblohy“ prosakuje dolů do jeskyní po kostičkách, takže jeskyně jsou tmavé bez drahých stínových map.

Fyzika: hráč je neviditelná krabice. Každý snímek ji posuneme po ose X, pak Y, pak Z a pokaždé zkontrolujeme, jestli nevjela do plné kostičky – když ano, zastavíme ji těsně před ní. Na planetě jen „dolů“ neznamená −Y, ale směr do středu koule.

---

## 6. #FAQ (10 otázek)

1. **Poběží to na T460?** Cíl ano: 60 fps při dohledu ~64 m a střední kvalitě. Ověřit jde jen na stroji – v aplikaci bude měřič FPS a tlačítko Benchmark; při poklesu se automaticky sníží dohled a rozlišení.
2. **Proč ne WebGPU?** HD 520 ho v Chrome podporuje nespolehlivě; WebGL2 je jistota. Přechod později možný (Three.js má oba renderery).
3. **Jak velký je voxel?** Návrh 0,5 m (viz otázka 1 níže). Dílna umí modely v libovolném rozlišení.
4. **Jak se dostane model z Dílny do Světa?** Uloží se do knihovny (IndexedDB) → objeví se v inventáři Světa → razítko ho postaví.
5. **Co jsou „neidentičtí sourozenci“?** Generátor s genomem a semínkem; tlačítko „10 sourozenců“ ukáže mřížku variant, posuvník variabilita 0–100 % (20 topolů ~ 15 %, různé druhy = jiný genom).
6. **Ukládání?** Do prohlížeče (IndexedDB), export/import souboru `.vox.json` / MagicaVoxel `.vox` (později).
7. **Zvuky odkud?** Aréna v2 – banka 116 událostí / 275 klipů CC0 (kroky, údery, výbuchy, voda, UI); Sluneční soustava 200 – 256 CC0 zvuků (voda, bubliny, dveře, rozhraní); Planetka 8 – 34 procedurálních hlasů zvířat a ledu; xDOOM – procedurální efekty a akustika (repo zatím nemám); Domeček – repo je prázdné.
8. **Jak je to s licencemi?** Vše CC0 nebo vlastní kód; přebírám CREDITS z původních rep.
9. **Multiplayer?** Ne v plánu (zdvojnásobil by složitost). Data jsou ale deterministická, takže by šel přidat.
10. **Mobil/tablet?** Ne v etapě 1; ovládání myš + klávesnice, později dotyk.

---

## 7. Architektura (návrh)

```
src/
  core/      ChunkStore (Uint16 palety), paleta barev, semínko, up(pos), save diff
  workers/   mesher.worker.js (greedy + AO), gen.worker.js (terén, stromy)
  render/    renderer, materiál voxelů (jeden shader), obloha, mlha, částice, voda
  world/     generátory světů: plochý, Utopie, planeta 250 m, Saturn
  play/      hráč (AABB fyzika), kamera, nástroje (kopat, stavět, kouzla), inventář
  editor/    Dílna: mřížka, nástroje, výběr, generátory tvarů, sourozenci, undo
  audio/     banka z Arény + vybrané zvuky Soustavy + procedurální hlasy Planetky
  ui/        menu, HUD, panely
test/        headless Playwright (window.__vox), měření meshingu a kolizí
```
Build: esbuild → `dist/` (index.html + app.js + assets), publikace jako vícesouborový artefakt a GitHub Pages.

---

## 8. Etapy

| Etapa | Obsah | Hotovo, když |
|---|---|---|
| **E1 Jádro** | chunky + workery + greedy meshing + AO; Dílna (mřížka, kreslit/mazat/barvit, kapátko, zrcadlení, výplň, undo, tvary koule/torus/krychle, uložit do knihovny); Svět (generovaný terén, chůze/běh/skok/krčení/létání, kopat/stavět, inventář, razítko modelu); obloha den/noc, mlha; základní zvuky | jde se procházet a stavět, Dílna vyrobí model a ten jde postavit ve světě, testy zelené |
| E2 Generátory | stromy 7 druhů + sourozenci, auto, budova, kašna/fontána, malý Saturn; kouzelná hůlka, rotace výběru | 10 sourozenců jedním klikem |
| E3 Svět Utopie a efekty | vznášející se ostrov, mraky, město, palác s věžemi; voda s vlnami a plaváním, peřeje, částice (prach, kouř, oheň), výbuch s rázovou vlnou, počasí (déšť, sníh), hvězdy, měsíc, slunce | atmosféra |
| E4 Planeta 250 m | radiální gravitace, streamování povrchu, LOD obal | obejít planetu dokola |
| E5 Saturn velký + hra | Saturn s prstenci, kouzla, pěstování, trénink, nástroje | |
| E6 Standardy | sw-standardy S2, výkon na T460 podle Ondrova měření | |

## 9. Zdroje rešerše
- Binary greedy meshing (cgerikj): https://github.com/cgerikj/binary-greedy-meshing ★4
- Mikola Lysenko, „Meshing in a Minecraft Game“ a „Ambient occlusion for Minecraft-like worlds“ (0fps.net, 2012) ★5 – klasika greedy meshingu a per-vertex AO
- Three.js manuál, Voxel Geometry: https://threejs.org/manual/#en/voxel-geometry ★4
- Fórum Three.js, Highvale (voxel survival na three.js WebGPU): https://discourse.threejs.org/t/highvale-a-voxel-survival-game-on-three-js-webgpu-playable-in-the-browser/95701 ★3
- Vlastní projekty: Planetka 8, Sluneční soustava 200, Aréna v2 (zvuková banka, testy), skilly headless-webgl-testing a artifact-game-dev ★5
