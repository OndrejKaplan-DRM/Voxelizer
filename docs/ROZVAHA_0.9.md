# Voxelizer 0.9.0 – rozvaha (příroda, zvířata, zvuky, nové hry)

Autorka: Kristína (Claude) pro Ondřeje · 2026-12-15

## 1. Výklad zadání (kde bylo víc možností)

| Přání | Výklad | Proč |
|---|---|---|
| „nejmenší voxel na dvojnásobek“ | ve všech předvolbách o úroveň výš: T460 8 cm, Vyvážená 4 cm, Kino 2 cm | stejný poměr kvality mezi předvolbami, na T460 polovina voxelů v okolí hráče |
| „vypni jemnou trávu“ | stébla vypnutá úplně (GRASS_BLADES = false) | v 8 cm úrovni by stébla stejně nebyla vidět |
| „hraju jako mrtvej“ | smrt ve hře už misi neukončí: krátké oznámení příčiny a oživení na bezpečném místě | Ondra po smrti dál hrál s tmavou vrstvou přes obraz |
| „bomby na pozici 1“ | TNT je v liště sandboxu první, starší uložené lišty se převedou | |
| „rozmlžení jako kamera“ | rozostření zapnuté i na T460 (½ rozlišení), dá se vypnout | vypadá jako objektiv, cena ~0,4 ms na GPU (odhad) |
| „další hry“ | jedna nová hra hotová (Řetězová reakce), další navržené níž | kvalita před množstvím; každá hra stojí na stejné fyzice |

## 2. Expertní konzilium (zkráceně)

- **Herní designér**: výbuch musí být rozhodnutí, ne odměna. Řetězová reakce dělá z fyziky pravidla hry (přenos, vznícení, odhození), takže hráč se učí skutečnou fyziku.
- **Ekolog**: populace modelovat po třídách (věk × pohlaví), ne po jedincích – 100 km² má tisíce zvířat; jedinci kolem hráče jen vzorkují kraj. Ověřovat dlouhodobé vzorce, ne jednotlivé roky.
- **Zvukař**: syntéza místo nahrávek (velikost, licence); ptáci = sinusy s klouzáním, savci = zdroj přes formanty; režie podle denní a roční doby; po výbuchu ticho a poplach.
- **Renderer**: rozostření v ½ rozlišení s automatickým ostřením; obloha pod obzorem v barvě mlhy, aby z výšky splynul okraj světa.
- **Tester**: každé přání má test (t13–t20), u zvuku offline render v Node a kontrola kmitočtů; u streamování snímek hned po prudkém oddálení (odhalil díry trvající až 200 ms).

## 3. Triky (pro programátora)

1. **Data: URL jako záchrana vláken.** Náhled v okně claude.ai zakazuje blob: workery; kód workeru jde i jako `data:text/javascript;base64` a ping/pong rozhodne do 4 s, jinak vše běží na hlavním vlákně (bez varování).
2. **Kostky cukru.** Fáze mřížky z nejbližší kostky (2× velikost), zapuštění z 9 bodů stopy: horní plocha nad terénem, nejvýš ¾ kostky v zemi; režim „na kostku“ přesně lícuje.
3. **Voda jako automat s pamětí toku.** Padající voda drží sílu 8, po rovině ubývá; buňka vyteče jen jednou, takže z prameniště vznikne potok (219 buněk), ne povodeň (6 000).
4. **Řeka z nulové hladiny šumu.** |fbm| blízko 0 je čára; koryto = carve výšky, v horách hluboko (kaňon), hladina = dno + 1,15 m a drží se ve sloupcové mezipaměti generátoru.
5. **Ekosystém po třídách s Hollingovými odezvami** (§4), 50 let za ~25 ms.
6. **Hlasy jako čisté funkce** (`voices.js`): stejný kód ve hře i v Node; chrapot = šum amplitudově modulovaný hlasivkami.
7. **Prohlídka**: kamera = bod na zemi + vzdálenost + azimut + sklon s exponenciálním dojezdem a stropem rychlosti změny výšky (×2,2 za s, aspoň 35 m/s), aby streamování stíhalo; miniatura = clona úměrná vzdálenosti ostření.
8. **LOD bez děr**: seznam kreslení hned po výběru uzlů; při zhrubnutí se drží dosavadní jemní potomci, dokud rodič není hotový; podzemní hornina bere nenačtené sousedy jako horninu (žádné „krabice“).

## 4. Zvířata a kraj (ověření proti skutečnosti)

Model `src/game/ecology.js` (kraj 10 × 10 km, krok 1 den, rok 24 dní):
- třídy mláďata / dospělí / staří × samice / samci, porody jen na jaře, „vanová“ úmrtnost, samci o 30 % víc;
- tráva roste logisticky se sezónou, býložravci ji spásají (Holling II) → hustotní závislost;
- vlk Holling II (srnec, jelen, divočák, zajíc), liška Holling III s alternativní kořistí (hraboši) – loví zajíce a kachny;
- šelmy berou úměrně zranitelnosti (mláďata a staří 3×);
- myslivost nad normovaný stav na podzim a v zimě (vypínatelná), nosnost stanovišť, Poissonův šum malých populací, imigrace.

Zvířata kolem hráče (`animals.js`) se řídí krajem: počet podle hustoty, poměr pohlaví a věku podle tříd; zabité zvíře se z kraje odečte. Jedinec: samec / samice (paroží), mládě, stařec (šedivý, pomalejší), mrzák (kulhá), plachost, hlad, žízeň (pije na břehu, nepase dno, z vody vyleze), trus, spánek, stádo, útěk, panika (zajíc kličkuje), divočák brání selata, šelma loví slabé.

| Vzorec | Ve skutečnosti | V modelu (300 let) |
|---|---|---|
| Srnčí, hustota s lovem | běžně 5–15 / km² | 8,7 / km² (cv 0,19) |
| Jelení | 1–3 / km² v lesnatých oblastech | 1,95 / km² |
| Liška | 0,5–2 / km² | 1,07 / km², velmi stabilní |
| Poměr pohlaví dospělých | převaha samic (samci víc umírají) | 55 % samic |
| Bez lovu a velkých šelem | přemnožení spárkaté, škody na porostu | srnci +46 % a kolísání 3×, divočáci 2×, jeleni prohrávají soutěž o pastvu (12), tráva kolísá |
| Cykly dravec–kořist | výrazné hlavně u specialistů (rys–zajíc v tajze); generalisté (liška) cykly tlumí | lišky jako generalista: bez cyklů (sedí); vlci se jen občas přistěhují a zase zmizí – trvalou smečku kraj 100 km² neuživí |

Poctivě: čísla jsou kalibrovaná na rozumné řády, ne na konkrétní revír; cykly dravec–kořist s vlkem se neobjeví (kraj je na vlčí smečku malý).

## 5. Další hry s výbuchy a ohněm

| Hra | Nápad | Na čem stojí | Stav |
|---|---|---|---|
| **Řetězová reakce** | jedním startem odpálit všechny nálože; relé, bezpečná vzdálenost, hvězdy | přenos 0,6·W^⅓, ohnivá koule, odhození nad 20 kPa | **hotovo** (t20) |
| **Výbušný golf** | balvan do jamky výbuchy; každá rána = nálož, impuls podle Kingeryho–Bulmashe (v = CdA·Iq/m) | blast.js, fyzika úlomků | návrh |
| **Záchrana zvěře** | požár se šíří, stáda panikaří; výbuchy otevřou únikové koridory, body za zachráněná zvířata (samice a mláďata víc) | fire.js, animals.js, ekosystém | návrh (nejbližší, sdílí Ohnivou linii) |
| **Přehrada** | protrhnout hráz výbuchem a vést povodeň na požár v údolí | water.js (potřebuje větší rozsah), fire.js | návrh |
| **Demoliční četa** | zbourat věž, aby padla do vyznačeného pole a nepoškodila okolí | rozpad staveb podle přetlaku, chybí gravitační zřícení | návrh (chybí statika) |
| **Ohňostroj** | noční show s načasováním na rytmus; barevné výbuchy nad krajinou | smoke.js (barvy), záblesk, hudba | návrh |

## 6. Rizika a limity

- Swiftshader neřekne nic o skutečné GPU; rozostření a paprsky na HD 520 jsou odhad.
- Zvuky jsou ověřené spektrem a kmitočty, ne poslechem.
- Řetězová reakce: náhodné přechody hoření → detonace (30–50 %) jsou fyzikálně správné, ale můžou hráče překvapit; HUD to vysvětluje.
