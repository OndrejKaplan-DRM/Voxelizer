// Mise Ohnivé linie. Svět krajina, semínko 1234; středy oken 320 × 320 m vybrané skriptem z palivové mapy
// (podíl trávy, lesa, vody a reliéf – tools/sites.mjs) a prohlédnuté na snímcích.
// vítr: [čas s, směr ° (kam fouká, 0 = +x, 90 = +z), rychlost m/s v 10 m]; vlhkost paliva %; déšť = konec mise (s)
// ignite: [dx, dz od středu, čas s, poloměr m]; cabins: [dx, dz] (chata se usadí na nejrovnější místo poblíž);
// stock: počty náloží 50 kg, 400 kg, vodních vaků; stars: body pro ★★ a ★★★
export const MISSIONS = [
  {
    id: 'louka', name: 'Louka u Hrázek', seed: 1234, cx: 0, cz: 220,
    brief: 'Bouřka zapálila suchou trávu na jihu louky. Vítr žene oheň k chatám u lesa. Nálože polož do řady napříč cestou ohně, odejdi aspoň 40 m a odpal je rozbuškou (G). Kráter a výhoz nemají co hořet – vznikne protipožární pás.',
    tips: ['M ukáže předpověď: čáry po 30 s, kde bude oheň, když se vítr nezmění.', 'Rázová vlna nad ~35 kPa sfoukne plameny, ale doutnající tráva se často znovu rozhoří.', 'Spáleniště už nehoří – je to nejbezpečnější místo.'],
    wind: [[0, 75, 4.5]], M: 7, rain: 300, night: false, time: 0.42,
    ignite: [[-40, -120, 0, 3], [10, -125, 1, 3]],
    cabins: [[-30, 60], [25, 75]], spawn: [-5, 20],
    stock: { 50: 10, 400: 2, water: 3 }, stars: [2500, 4200],
  },
  {
    id: 'jezero', name: 'Les nad jezerem', seed: 1234, cx: -220, cz: 220,
    brief: 'Smrkový les u jezera hoří korunovým požárem. Koruny přenášejí oheň po větru a hořící stromy hází žhavé částice desítky metrů dopředu. Vodní vak (3) z jezera uhasí kruh 12 m a navlhčí palivo na minuty.',
    tips: ['Jehličnany se rozhoří snáz než listnáče – hlídej smrčiny.', 'Výbuch zlomí stromy: bez korun se oheň plazí jen po zemi a dá se zastavit.', 'Zvířata utíkají před ohněm. Výbuch je vyplaší – můžeš je odehnat z cesty.'],
    wind: [[0, 20, 5.5]], M: 8, rain: 330, night: false, time: 0.62,
    ignite: [[-80, -110, 0, 4]],
    cabins: [[40, 40], [-20, 85], [70, 95]], spawn: [10, 30],
    stock: { 50: 12, 400: 3, water: 5 }, stars: [3800, 6200],
  },
  {
    id: 'vitr', name: 'Vítr se točí', seed: 1234, cx: 880, cz: -220,
    brief: 'Hustý les na kopcích a předpověď větru, která slibuje obrat. Za 2 minuty se vítr stočí o 120° a zesílí. Pás, který teď chrání vesnici, pak bude k ničemu – plánuj dopředu. Do kopce běží oheň dvakrát rychleji.',
    tips: ['Předpověď (M) počítá se současným větrem – po obratu se sama přepočítá.', 'Protioheň (4): zapal pás trávy proti hlavnímu ohni, když fouká od tebe k němu.', 'Nálož 400 kg vyhloubí kráter ~13 m a vyvrátí stromy do ~40 m.'],
    wind: [[0, 300, 4.0], [120, 60, 7.0]], M: 7, rain: 360, night: false, time: 0.7,
    ignite: [[60, 60, 0, 4], [-90, 20, 50, 3]],
    cabins: [[-40, -60], [10, -95], [-75, -20]], spawn: [-20, -40],
    stock: { 50: 14, 400: 4, water: 4 }, stars: [3600, 6000],
  },
  {
    id: 'bourka', name: 'Noční bouřka', seed: 1234, cx: 1320, cz: 1320,
    brief: 'Noc v horách a suchá bouřka bez deště: blesky zapalují les na několika místech. Je tma, oheň je vidět zdaleka a vítr se v nárazech mění. Vydrž do příchodu deště a zachraň co nejvíc chat.',
    tips: ['V noci je vlhkost vyšší a oheň pomalejší – využij toho na stavbu pásů.', 'Blesk uhodí bez varování: sleduj mapu vpravo nahoře.', 'Přetlak 140 kPa chatu rozmetá – nekladej velké nálože k domům.'],
    wind: [[0, 200, 3.5], [90, 250, 6.5], [200, 150, 5.0]], M: 11, rain: 420, night: true, time: 0.93,
    ignite: [[40, -80, 0, 3]], lightning: { every: 55, first: 40 },
    cabins: [[-30, 20], [30, 40], [-60, 70], [10, 90]], spawn: [0, 50],
    stock: { 50: 14, 400: 3, water: 4 }, stars: [3600, 6400],
  },
];
// volná hra: náhodné místo z rozumných kandidátů a počasí ze semínka
export function freeMission(r) {
  const S = [[-880, -660], [880, -220], [-660, -440], [220, -880], [-220, 880], [1100, 440], [-660, 660], [440, -880]], s = S[Math.floor(r() * S.length)];
  const dir = Math.floor(r() * 360), U = 3 + r() * 4;
  return {
    id: 'volna', name: 'Volná hra', seed: 1234, cx: s[0], cz: s[1],
    brief: 'Náhodné místo, náhodné počasí, tři chaty. Jak dlouho vydržíš?', tips: ['Skóre se počítá stejně jako v misích.'],
    wind: [[0, dir, U], [100 + r() * 150, (dir + 60 + r() * 120) % 360, U + 1 + r() * 2]], M: 6 + r() * 4, rain: 360, night: r() < 0.3, time: 0.45 + r() * 0.3,
    ignite: [[Math.cos(dir / 57.3 + Math.PI) * 110, Math.sin(dir / 57.3 + Math.PI) * 110, 0, 4]], lightning: { every: 80, first: 90 },
    cabins: [[Math.cos(dir / 57.3) * 50, Math.sin(dir / 57.3) * 50], [Math.cos(dir / 57.3 + 0.9) * 60, Math.sin(dir / 57.3 + 0.9) * 60], [Math.cos(dir / 57.3 - 0.9) * 60, Math.sin(dir / 57.3 - 0.9) * 60]],
    spawn: [Math.cos(dir / 57.3) * 30, Math.sin(dir / 57.3) * 30], stock: { 50: 12, 400: 3, water: 4 }, stars: [3500, 6000],
  };
}
