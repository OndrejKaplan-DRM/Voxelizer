// Zabalí hru jako přenosný program pro Windows: node zabal.mjs <složka s hra.json> <výstupní složka>
// Vznikne <exe>_<verze>_win64.zip a v něm složka <exe>/ s <exe>.exe, CTI_ME.txt a hrou v resources/app/hra.
// Electron se stáhne sám; už stažený balík se podstrčí proměnnou ELECTRON_ZIPY=<složka>.
// PLATFORMA=linux sestaví tutéž aplikaci pro Linux, bez zipu, na zkoušku v sandboxu.
import { packager } from '@electron/packager';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { devDependencies } = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'package.json'), 'utf8'));
const JAZYKY = ['cs', 'en-US']; // ostatní překlady Chromia by zabraly 48 MB
const platforma = process.env.PLATFORMA || 'win32';
const [slozkaHry, vystup] = process.argv.slice(2).map((a) => path.resolve(a));
const hra = JSON.parse(fs.readFileSync(path.join(slozkaHry, 'hra.json'), 'utf8'));

// aplikace = obal + soubory hry
const pracovni = fs.mkdtempSync(path.join(os.tmpdir(), 'obal-'));
const aplikace = path.join(pracovni, 'app');
const obsah = path.resolve(slozkaHry, hra.obsah);
fs.mkdirSync(aplikace);
fs.copyFileSync(path.join(import.meta.dirname, 'main.cjs'), path.join(aplikace, 'main.cjs'));
for (const soubor of ['ikona.png', 'po-startu.js', 'pred-koncem.js']) {
  const zdroj = path.join(slozkaHry, soubor);
  if (fs.existsSync(zdroj)) fs.copyFileSync(zdroj, path.join(aplikace, soubor));
}
const { id, jmeno, pozadi } = hra;
fs.writeFileSync(path.join(aplikace, 'hra.json'), JSON.stringify({ id, jmeno, pozadi }, null, 2));
fs.writeFileSync(path.join(aplikace, 'package.json'), JSON.stringify({ name: id, productName: jmeno, version: hra.verze, main: 'main.cjs' }, null, 2));
for (const soubor of hra.soubory) fs.cpSync(path.join(obsah, soubor), path.join(aplikace, 'hra', soubor), { recursive: true });

const [zabaleno] = await packager({
  dir: aplikace,
  out: pracovni,
  tmpdir: path.join(pracovni, 'tmp'),
  name: hra.exe,
  platform: platforma,
  arch: 'x64',
  electronVersion: devDependencies.electron,
  electronZipDir: process.env.ELECTRON_ZIPY,
  icon: path.join(slozkaHry, 'ikona.ico'),
  appVersion: hra.verze,
  appCopyright: 'Ondřej Kaplan',
  win32metadata: { CompanyName: 'Ondřej Kaplan', ProductName: hra.jmeno, FileDescription: hra.popis, OriginalFilename: `${hra.exe}.exe` },
  asar: false, // hra zůstane jako obyčejné soubory, dají se z programu zase vzít
  prune: false,
  quiet: true,
});
for (const pak of fs.readdirSync(path.join(zabaleno, 'locales'))) {
  if (!JAZYKY.includes(path.basename(pak, '.pak'))) fs.rmSync(path.join(zabaleno, 'locales', pak));
}
const cti = fs.readFileSync(path.join(slozkaHry, 'CTI_ME.txt'), 'utf8').replaceAll('{verze}', hra.verze);
fs.writeFileSync(path.join(zabaleno, 'CTI_ME.txt'), `\uFEFF${cti.replace(/\r?\n/g, '\r\n')}`); // Poznámkový blok: BOM a CRLF

const cil = path.join(vystup, hra.exe);
fs.rmSync(cil, { recursive: true, force: true });
fs.mkdirSync(vystup, { recursive: true });
fs.cpSync(zabaleno, cil, { recursive: true });
fs.rmSync(pracovni, { recursive: true });
console.log(cil);

if (platforma === 'win32') {
  const zip = path.join(vystup, `${hra.exe}_${hra.verze}_win64.zip`);
  fs.rmSync(zip, { force: true });
  execFileSync('7z', ['a', '-tzip', '-mx=5', '-bso0', '-bsp0', zip, hra.exe], { cwd: vystup, stdio: 'inherit' });
  console.log(zip, `${(fs.statSync(zip).size / 1e6).toFixed(1)} MB`);
}
