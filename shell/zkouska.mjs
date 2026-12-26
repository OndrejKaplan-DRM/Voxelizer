// Zkouška hotového Voxelizeru: node zkouska.mjs <složka programu> <složka na snímky>
// Pětkrát po sobě spustí program, postaví ve světě kostku a zavře okno křížkem; všechny kostky musí přežít. Hlídá i zavření dřív,
// než se svět načte, celou obrazovku (F11 a tlačítko ve hře), jediné okno a data vedle programu.
// Svět krokuje přes __vox, takže stačí i stroj bez grafické karty.
import { _electron } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [slozka, snimky] = process.argv.slice(2).map((a) => path.resolve(a));
const windows = process.platform === 'win32';
const program = path.join(slozka, windows ? 'Voxelizer.exe' : 'Voxelizer');
const prepinace = windows ? [] : ['--no-sandbox']; // v sandboxu běží všechno pod správcem, a to Chromium v Linuxu odmítá
const SEMINKO = 4321;
const cekej = (ms) => new Promise((hotovo) => setTimeout(hotovo, ms));
let chyb = 0;
function over(co, plati, detail = '') {
  if (!plati) chyb++;
  console.log(`${plati ? 'OK   ' : 'CHYBA'} ${co}${detail === '' ? '' : `: ${detail}`}`);
}

async function spust() {
  const start = Date.now();
  const beh = await _electron.launch({ executablePath: program, args: prepinace, timeout: 60000 });
  const chyby = [];
  beh.context().on('weberror', (chyba) => {
    // Three.js se ptá na překlad shaderů světa, který hra mezitím zahodila; neškodné, dělá to i v prohlížeči
    const { message } = chyba.error();
    if (!message.includes("reading 'isReady'")) chyby.push(message);
  });
  beh.context().on('console', (zprava) => zprava.type() === 'error' && chyby.push(zprava.text()));
  // úplně poprvé je v okně nápis „Spouštím hru…“ (druhá stránka přes celé okno), dokud hra není připravená
  const zakryte = () => beh.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.contentView.children.length > 0);
  let napis = 0; // za jak dlouho od spuštění zmizel, 0 = nebyl
  let hra;
  for (let videt = true; !hra || videt;) {
    await cekej(50);
    videt = await zakryte();
    if (videt) napis = Date.now() - start;
    hra = beh.windows().find((stranka) => stranka.url().startsWith('app://'));
  }
  // hra bez vláken by stavěla svět pomalu; obal ji v tom případě načte ještě jednou
  await hra.waitForFunction(() => {
    const { app } = window.__vox ?? {};
    return app && document.querySelector('#menu.show') && !app.pool.probing && !app.pool.fallback;
  }, null, { timeout: 60000 });
  const okno = () => beh.evaluate(({ app, BrowserWindow }) => {
    const [win] = BrowserWindow.getAllWindows();
    return { cela: win.isFullScreen(), velke: win.isMaximized(), data: app.getPath('userData') };
  });
  const konec = new Promise((hotovo) => beh.process().once('exit', hotovo));
  // z čeho se skládá start: program do načítání stránky, první obsah v okně, nabídka (obojí od začátku stránky)
  const [od, obsah, nabidka] = await hra.evaluate(() => {
    const [kresleni] = performance.getEntriesByName('first-contentful-paint');
    return [performance.timeOrigin, kresleni ? kresleni.startTime : NaN, performance.now()].map(Math.round);
  });
  return { beh, hra, chyby, okno, konec, napis, start: `program ${od - start} ms, obsah okna ${obsah} ms, nabídka ${nabidka} ms` };
}
/** Fotí obrazovku Windows každé čtvrt vteřiny, 40krát. Pouští se před programem: při prvním spuštění už na PowerShell nezbude procesor. */
async function fotograf() {
  const slozkaFotek = fs.mkdtempSync(path.join(os.tmpdir(), 'start-'));
  const proces = spawn('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $plocha = [Windows.Forms.Screen]::PrimaryScreen.Bounds
    $obraz = New-Object Drawing.Bitmap $plocha.Width, $plocha.Height
    $kresba = [Drawing.Graphics]::FromImage($obraz)
    'pripraven'
    foreach ($i in 1..40) {
      $kresba.CopyFromScreen(0, 0, 0, 0, $obraz.Size)
      $obraz.Save("${slozkaFotek}\\$i.bmp", [Drawing.Imaging.ImageFormat]::Bmp)
      Start-Sleep -Milliseconds 250
    }`]);
  const konec = new Promise((hotovo) => proces.once('exit', hotovo));
  await new Promise((hotovo) => proces.stdout.once('data', hotovo));
  return { slozkaFotek, konec };
}
/** Na kolika fotkách je nápis: uprostřed obrazovky samé pozadí (#111111) a na něm světlé písmo. */
const fotekSNapisem = (slozkaFotek) => fs.readdirSync(slozkaFotek).filter((jmeno) => {
  const bmp = fs.readFileSync(path.join(slozkaFotek, jmeno));
  const [zacatek, sirka, vyska] = [bmp.readUInt32LE(10), bmp.readInt32LE(18), Math.abs(bmp.readInt32LE(22))];
  let [bodu, pozadi, svetle] = [0, 0, 0];
  for (let y = Math.round(vyska / 3); y < (2 * vyska) / 3; y++) {
    for (let x = Math.round(sirka / 4); x < (3 * sirka) / 4; x++) {
      const barva = bmp.readUInt32LE(zacatek + 4 * (y * sirka + x)) & 0xffffff; // 32 bitů na bod
      bodu++;
      if (barva === 0x111111) pozadi++;
      if ((barva & 0x808080) === 0x808080) svetle++;
    }
  }
  return pozadi > 0.9 * bodu && svetle > 200;
}).length;
/** Zavře okno křížkem; vrátí kód a dobu do konce programu. */
async function zavri({ beh, konec }) {
  const start = Date.now();
  await beh.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  return { kod: await konec, za: Date.now() - start };
}

/** Vstoupí do světa a krokuje, dokud nestojí všechny dosud postavené kostky (nejvýš 2 minuty, první vstup ještě překládá shadery); vrátí, kolik jich stojí. */
async function vstup(hra, stavba) {
  await hra.evaluate((seminko) => {
    window.__vox.app.hold = true;
    window.__vox.app.startWorld('krajina', seminko);
  }, SEMINKO);
  const krok = () => hra.evaluate((kostky) => {
    const { app: { world }, step } = window.__vox;
    step(1 / 30, 2);
    const stoji = kostky.filter(([x, y, z, material]) => world.lod.ray.get(x, y, z) === material).length;
    return { stoji, hotovo: world.spawned && world.stats().pending === 0 && stoji === kostky.length };
  }, stavba);
  const mez = Date.now() + 120000;
  let stav = await krok();
  while (!stav.hotovo && Date.now() < mez) {
    await cekej(60);
    stav = await krok();
  }
  return stav.stoji;
}
/** Postaví na zem cihlovou kostku, každou o kus dál; vrátí její střed a materiál. */
const postav = (hra, kolikata) => hra.evaluate((n) => {
  const { app: { world }, B, step } = window.__vox;
  const x = Math.round(world.player.p.x * 100) + 150 + 40 * n;
  const z = Math.round(world.player.p.z * 100) - 200;
  let y = Math.round(world.player.p.y * 100) + 300;
  while (world.lod.ray.get(x, y, z) === 0) y--;
  world.place({ x, y, z, nx: 0, ny: 1, nz: 0 }, B.cihla);
  step(1 / 30, 30);
  const kostka = world.build.list.at(-1);
  return [...['x0', 'y0', 'z0'].map((osa) => kostka[osa] + (kostka.b >> 1)), kostka.v];
}, kolikata);
/** Kolik upravených kusů krajiny je v uloženém světě, přímo z databáze. */
const ulozeno = (hra) => hra.evaluate(() => new Promise((hotovo) => {
  const otevreni = indexedDB.open('voxelizer');
  otevreni.onsuccess = () => {
    const cteni = otevreni.result.transaction('worlds').objectStore('worlds').getAll();
    cteni.onsuccess = () => hotovo(cteni.result[0].edits.length);
  };
}));
async function snimek(hra, jmeno) {
  const obraz = await hra.evaluate(() => window.__vox.snap());
  fs.writeFileSync(path.join(snimky, `${jmeno}.png`), Buffer.from(obraz.split(',')[1], 'base64'));
}
const stiskni = (hra, tlacitko) => hra.evaluate((t) => document.querySelector(t).click(), tlacitko);
const klavesa = (beh, kod) => beh.evaluate(({ BrowserWindow }, keyCode) => {
  const { webContents } = BrowserWindow.getAllWindows()[0];
  for (const type of ['keyDown', 'keyUp']) webContents.sendInputEvent({ type, keyCode });
}, kod);

fs.mkdirSync(snimky, { recursive: true });
fs.rmSync(path.join(slozka, 'data'), { recursive: true, force: true });

// 1) pětkrát spustit, postavit, zavřít křížkem
const stavba = [];
let p;
let konec;
for (let kolo = 1; kolo <= 5; kolo++) {
  const fotky = kolo === 1 && windows ? await fotograf() : null;
  p = await spust();
  if (kolo === 1) {
    over('nabídka hry', true, await p.hra.evaluate(() => {
      const gl = window.__vox.app.renderer.getContext();
      return `verze ${window.__vox.VERSION}, ${gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)}`;
    }));
    await fotky?.konec;
    const videt = fotky ? `, vidět na ${fotekSNapisem(fotky.slozkaFotek)} ze 40 fotek obrazovky` : '';
    over('nápis při prvním spuštění', p.napis > 0 && !videt.includes(' na 0 '), `zmizel po ${p.napis} ms${videt}`);
    const nejdelsi = await p.hra.evaluate(async () => {
      const snimek = () => new Promise(requestAnimationFrame);
      let [posledni, nejdelsi] = [await snimek(), 0];
      for (const konec = posledni + 3000; posledni < konec;) {
        const ted = await snimek();
        nejdelsi = Math.max(nejdelsi, ted - posledni);
        posledni = ted;
      }
      return Math.round(nejdelsi);
    });
    over('hned potom hra reaguje', nejdelsi < 2000, `nejdelší snímek za 3 s: ${nejdelsi} ms`);
    over('data vedle programu', (await p.okno()).data === path.join(slozka, 'data'), (await p.okno()).data);
    over('okno přes celou plochu', (await p.okno()).velke);
    await p.hra.screenshot({ path: path.join(snimky, 'nabidka.png') });
  }
  const stoji = await vstup(p.hra, stavba);
  const cekano = stavba.length;
  stavba.push(await postav(p.hra, kolo));
  if (kolo === 5) await snimek(p.hra, 'svet');
  konec = await zavri(p);
  over(`kolo ${kolo}: po spuštění stojí ${stoji} z ${cekano} kostek`, konec.kod === 0 && stoji === cekano && p.chyby.length === 0,
    `start ${p.start}, konec ${konec.za} ms ${p.chyby.join(' | ')}`);
}

// 2) zavřít dřív, než se svět načte z pomalého disku: uložené stavby se nesmí přepsat prázdným světem
p = await spust();
const predtim = await ulozeno(p.hra);
await p.hra.evaluate((seminko) => new Promise((hotovo) => {
  const otevreni = indexedDB.open('voxelizer');
  otevreni.onsuccess = () => {
    const disk = otevreni.result.transaction('worlds', 'readwrite').objectStore('worlds');
    const volny = performance.now() + 1500;
    const pracuj = () => { if (performance.now() < volny) disk.count().onsuccess = pracuj; };
    pracuj();
    const { app } = window.__vox;
    app.hold = true;
    app.startWorld('krajina', seminko);
    app.world.spawned = true; // krajina hotová dřív než čtení
    hotovo();
  };
}), SEMINKO);
await zavri(p);
p = await spust();
const potom = await ulozeno(p.hra);
over('zavření dřív, než se svět načte', predtim > 0 && potom === predtim, `upravených kusů krajiny ${predtim} → ${potom}`);

// 3) celá obrazovka, jediné okno, Uložit a ukončit
over('stavba stojí i potom', (await vstup(p.hra, stavba)) === stavba.length);
await klavesa(p.beh, 'F11');
await cekej(1500);
over('F11 = celá obrazovka', (await p.okno()).cela);
const druhe = spawn(program, prepinace, { stdio: 'ignore' });
over('druhé spuštění jen ukáže běžící okno', (await new Promise((hotovo) => druhe.once('exit', hotovo))) === 0 && p.beh.windows().length === 1);
await klavesa(p.beh, 'Escape');
await p.hra.locator('#menu.show').waitFor({ timeout: 10000 });
over('Esc otevře nabídku a celá obrazovka zůstane', (await p.okno()).cela);
await stiskni(p.hra, '#menu [data-fs]');
await cekej(1500);
over('tlačítko ve hře vrátí okno', !(await p.okno()).cela);
await stiskni(p.hra, '#menu [data-fs]');
await cekej(1500);
over('a zase celou obrazovku', (await p.okno()).cela);
await stiskni(p.hra, '#mQuit').catch(() => {}); // okno zmizí dřív, než klik odpoví
over('Uložit a ukončit', (await p.konec) === 0 && p.chyby.length === 0, p.chyby.join(' | '));

// 4) další spuštění si celou obrazovku pamatuje
p = await spust();
await cekej(1000);
over('zapamatovaná celá obrazovka', (await p.okno()).cela);
konec = await zavri(p);
over('zavření z celé obrazovky', konec.kod === 0, `za ${konec.za} ms`);
console.log(chyb ? `SELHALO ${chyb}` : 'VŠE V POŘÁDKU');
process.exit(chyb ? 1 : 0);
