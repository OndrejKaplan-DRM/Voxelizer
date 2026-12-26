// Zkouška hotového Voxelizeru: node zkouska.mjs <složka programu> <složka na snímky>
// Spustí program jako hráč, postaví ve světě kostku, zavře okno křížkem, spustí program znovu a kostku hledá. Hlídá i celou obrazovku
// (F11 a tlačítko ve hře), jediné okno a data vedle programu. Svět krokuje přes __vox, takže stačí i stroj bez grafické karty.
import { _electron } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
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
  const hra = await beh.firstWindow();
  const chyby = [];
  hra.on('pageerror', (e) => chyby.push(e.message));
  hra.on('console', (zprava) => zprava.type() === 'error' && chyby.push(zprava.text()));
  await hra.waitForFunction(() => window.__vox && document.querySelector('#menu.show'), null, { timeout: 60000 });
  const okno = () => beh.evaluate(({ app, BrowserWindow }) => {
    const [win] = BrowserWindow.getAllWindows();
    return { cela: win.isFullScreen(), velke: win.isMaximized(), data: app.getPath('userData') };
  });
  const konec = new Promise((hotovo) => beh.process().once('exit', hotovo));
  // z čeho se skládá start: spuštění programu do načítání stránky + stránka do nabídky
  const stranka = await hra.evaluate(() => ({ od: performance.timeOrigin, nabidka: Math.round(performance.now()) }));
  return { beh, hra, chyby, okno, konec, start: `program ${Math.round(stranka.od - start)} ms + hra ${stranka.nabidka} ms` };
}
/** Zavře okno křížkem; vrátí kód a dobu do konce programu. */
async function zavri({ beh, konec }) {
  const start = Date.now();
  await beh.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  return { kod: await konec, za: Date.now() - start };
}

/** Vstoupí do světa a počká, až se celý postaví. */
async function vstup(hra) {
  await hra.evaluate((seminko) => {
    window.__vox.app.hold = true;
    window.__vox.app.startWorld('krajina', seminko);
  }, SEMINKO);
  const hotovo = () => hra.evaluate(() => {
    const { app, step } = window.__vox;
    step(1 / 30, 2);
    return app.world.spawned && app.world.stats().pending === 0;
  });
  while (!(await hotovo())) await cekej(60);
}
const kostky = (hra) => hra.evaluate(() => {
  const { world } = window.__vox.app;
  return JSON.stringify(world.build.save().map((k) => [...k, world.lod.ray.get(k[0] + (k[3] >> 1), k[1] + (k[3] >> 1), k[2] + (k[3] >> 1))]));
});
async function snimek(hra, jmeno) {
  const obraz = await hra.evaluate(() => window.__vox.snap());
  fs.writeFileSync(path.join(snimky, `${jmeno}.png`), Buffer.from(obraz.split(',')[1], 'base64'));
}
const klavesa = (beh, kod) => beh.evaluate(({ BrowserWindow }, keyCode) => {
  const { webContents } = BrowserWindow.getAllWindows()[0];
  for (const type of ['keyDown', 'keyUp']) webContents.sendInputEvent({ type, keyCode });
}, kod);

fs.mkdirSync(snimky, { recursive: true });
fs.rmSync(path.join(slozka, 'data'), { recursive: true, force: true });

// 1) první spuštění: nabídka, svět, kostka, zavření křížkem
let p = await spust();
over('nabídka hry', true, `${p.start}, ${await p.hra.evaluate(() => {
  const gl = window.__vox.app.renderer.getContext();
  return `verze ${window.__vox.VERSION}, ${gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)}`;
})}`);
over('data vedle programu', (await p.okno()).data === path.join(slozka, 'data'), (await p.okno()).data);
over('okno přes celou plochu', (await p.okno()).velke);
await p.hra.screenshot({ path: path.join(snimky, 'nabidka.png') });
await vstup(p.hra);
await p.hra.evaluate(() => {
  const { world } = window.__vox.app;
  const { B } = window.__vox;
  const x = Math.round(world.player.p.x * 100);
  const z = Math.round(world.player.p.z * 100) - 200;
  let y = Math.round(world.player.p.y * 100) + 300;
  while (world.lod.ray.get(x, y, z) === 0) y--;
  world.place({ x, y, z, nx: 0, ny: 1, nz: 0 }, B.cihla);
  window.__vox.step(1 / 30, 30);
});
const postaveno = await kostky(p.hra);
over('postavená kostka', postaveno !== '[]', postaveno);
await snimek(p.hra, 'svet');
let konec = await zavri(p);
over('zavření křížkem', konec.kod === 0, `za ${konec.za} ms`);
over('první běh bez chyb', p.chyby.length === 0, p.chyby.join(' | '));

// 2) druhé spuštění: svět se vrátil, celá obrazovka, jediné okno, Uložit a ukončit
p = await spust();
await vstup(p.hra);
const nacteno = await kostky(p.hra);
over('kostka po novém spuštění', nacteno === postaveno, nacteno);
await snimek(p.hra, 'svet-znovu');
await klavesa(p.beh, 'F11');
await cekej(1500);
over('F11 = celá obrazovka', (await p.okno()).cela);
const druhe = spawn(program, prepinace, { stdio: 'ignore' });
over('druhé spuštění jen ukáže běžící okno', (await new Promise((hotovo) => druhe.once('exit', hotovo))) === 0 && p.beh.windows().length === 1);
await p.hra.evaluate(() => { window.__vox.app.hold = false; });
await klavesa(p.beh, 'Escape');
await p.hra.locator('#menu.show').waitFor({ timeout: 10000 });
await p.hra.locator('#menu [data-fs]').click({ timeout: 10000 });
await cekej(1500);
over('tlačítko ve hře vrátí okno', !(await p.okno()).cela);
await p.hra.locator('#menu [data-fs]').click({ timeout: 10000 });
await cekej(1500);
over('a zase celou obrazovku', (await p.okno()).cela);
await p.hra.getByText('Uložit a ukončit').first().click({ noWaitAfter: true, timeout: 10000 });
over('Uložit a ukončit', (await p.konec) === 0);
over('druhý běh bez chyb', p.chyby.length === 0, p.chyby.join(' | '));

// 3) třetí spuštění: pamatuje si celou obrazovku
p = await spust();
await cekej(1000);
over('zapamatovaná celá obrazovka', (await p.okno()).cela, p.start);
konec = await zavri(p);
over('zavření z celé obrazovky', konec.kod === 0, `za ${konec.za} ms`);
console.log(chyb ? `SELHALO ${chyb}` : 'VŠE V POŘÁDKU');
process.exit(chyb ? 1 : 0);
