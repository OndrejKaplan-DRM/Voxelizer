// Přenosný obal hry pro Windows (Electron): okno s hrou z přibalené složky hra/, bez instalace a bez internetu.
// Co je to za hru, říká hra.json. Uložené světy a nastavení leží ve složce data vedle programu (jde s ním na flashku);
// když se tam zapisovat nedá, tak v %APPDATA%. F11 = celá obrazovka (pamatuje si ji), konec křížkem nebo Alt+F4.
// Přepínače: --okno = malé okno místo maximalizovaného, --data=<složka> = jiné místo pro data, --ladeni = nástroje Chromia.
const { app, BrowserWindow, dialog, Menu, protocol, session, shell, WebContentsView } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const HRA = JSON.parse(fs.readFileSync(path.join(__dirname, 'hra.json'), 'utf8'));
const OBSAH = path.join(__dirname, 'hra');
// skripty, které si hra může přibalit: kdy je po prvním spuštění připravená a co udělat před zavřením okna
const PO_STARTU = path.join(__dirname, 'po-startu.js');
const PRED_KONCEM = path.join(__dirname, 'pred-koncem.js');
const ADRESA = `app://${HRA.id}/index.html`;
const cekej = (ms) => new Promise((hotovo) => setTimeout(hotovo, ms));

/** Hodnota přepínače --jmeno=hodnota, true pro --jmeno, null když chybí. */
function volba(jmeno) {
  const nalez = process.argv.find((a) => a === `--${jmeno}` || a.startsWith(`--${jmeno}=`));
  if (!nalez) return null;
  return nalez.includes('=') ? nalez.slice(nalez.indexOf('=') + 1) : true;
}

/** Složka pro uložené hry: vedle programu, a když tam zapisovat nejde (CD, Program Files), v profilu uživatele. */
function slozkaDat() {
  if (typeof volba('data') === 'string') return path.resolve(volba('data'));
  const vedle = path.join(path.dirname(process.execPath), 'data');
  try {
    fs.mkdirSync(vedle, { recursive: true });
    const pokus = path.join(vedle, `zapis-${process.pid}.tmp`);
    fs.writeFileSync(pokus, '');
    fs.unlinkSync(pokus);
    return vedle;
  } catch {
    return path.join(app.getPath('appData'), HRA.jmeno);
  }
}

app.setName(HRA.jmeno);
app.setAppUserModelId(`cz.kaplan.${HRA.id}`);
app.setPath('userData', slozkaDat()); // musí být dřív než zámek jediného spuštění
Menu.setApplicationMenu(null); // bez nabídky neplatí ani zkratky prohlížeče (Ctrl+W, Ctrl+R), které by hru zavřely

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } },
]);
app.commandLine.appendSwitch('ignore-gpu-blocklist'); // starší grafiky Intel mívají WebGL 2 zbytečně zakázané
app.commandLine.appendSwitch('force_high_performance_gpu'); // notebook se dvěma grafikami: vzít tu silnější
app.commandLine.appendSwitch('enable-unsafe-swiftshader'); // bez použitelné grafiky aspoň pomalu na procesoru; obsah je vlastní
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const TYPY = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
};

/** Podá soubor hry, i po částech (přetáčení hudby). Mimo složku hry nepustí. */
async function podej(dotaz) {
  const jmeno = decodeURIComponent(new URL(dotaz.url).pathname).replace(/^\/+/, '') || 'index.html';
  const soubor = path.join(OBSAH, jmeno);
  if (!soubor.startsWith(OBSAH + path.sep)) return new Response('', { status: 403 });
  const obsah = await fs.promises.readFile(soubor).catch(() => null);
  if (!obsah) return new Response('', { status: 404 });
  const hlavicky = {
    'content-type': TYPY[path.extname(soubor).toLowerCase()] || 'application/octet-stream',
    'accept-ranges': 'bytes',
  };
  const cast = /^bytes=(\d+)-(\d*)$/.exec(dotaz.headers.get('range') || '');
  if (!cast) return new Response(obsah, { status: 200, headers: hlavicky });
  const od = Math.min(Number(cast[1]), obsah.length - 1);
  const po = cast[2] ? Math.min(Number(cast[2]), obsah.length - 1) : obsah.length - 1;
  hlavicky['content-range'] = `bytes ${od}-${po}/${obsah.length}`;
  return new Response(obsah.subarray(od, po + 1), { status: 206, headers: hlavicky });
}

// data/okno.json: cela = zapamatovaná celá obrazovka, verze = poslední verze hry, která se tu už jednou celá spustila
const souborOkna = () => path.join(app.getPath('userData'), 'okno.json');
function nactiOkno() {
  try {
    return JSON.parse(fs.readFileSync(souborOkna(), 'utf8'));
  } catch {
    return {};
  }
}
function ulozOkno(zmena) {
  try {
    fs.writeFileSync(souborOkna(), JSON.stringify({ ...nactiOkno(), ...zmena }));
  } catch {
    /* bez zápisu se jen nezapamatuje celá obrazovka a nápis při startu se ukáže i příště */
  }
}

/** Celá obrazovka pro F11 i pro tlačítko ve hře. Drží ji okno, ne stránka: celou obrazovku stránky by zrušil každý Esc. */
function celaObrazovka(win) {
  const prepni = () => {
    const cela = !win.isFullScreen();
    win.setFullScreen(cela);
    ulozOkno({ cela });
  };
  if (!volba('okno') && nactiOkno().cela) win.setFullScreen(true);
  win.webContents.on('before-input-event', (udalost, klavesa) => {
    if (klavesa.type !== 'keyDown' || klavesa.key !== 'F11') return;
    udalost.preventDefault();
    if (!klavesa.isAutoRepeat) prepni();
  });
  win.webContents.on('enter-html-full-screen', () => {
    win.webContents.executeJavaScript('document.exitFullscreen()', true).catch(() => {});
    prepni();
  });
}

const SPOUSTIM = `<meta charset="utf-8"><style>
  body { margin: 0; height: 100vh; display: grid; place-content: center; gap: 8px; text-align: center; cursor: wait;
    background: ${HRA.pozadi}; color: #eee; font: 22px "Segoe UI", system-ui, sans-serif; }
  small { color: #aaa; font-size: 15px; }
</style>Spouštím hru…<small>První spuštění trvá déle, připravuje se grafika. Příště to bude rychlé.</small>`;
/** Počká, až stránka nakreslí snímek (první po načtení bývá ten dlouhý). */
const nakresli = (obsah) => obsah.executeJavaScript('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');

/** Zakryje okno nápisem „Spouštím hru…“; vrátí funkci, která ho sundá. */
async function zakryjOkno(win) {
  const napis = new WebContentsView();
  const roztahni = () => {
    const { width, height } = win.getContentBounds();
    napis.setBounds({ x: 0, y: 0, width, height: height - 1 }); // úplně zakryté stránce by Chromium povolilo jen snímek za vteřinu
  };
  roztahni();
  win.on('resize', roztahni);
  win.contentView.addChildView(napis);
  await napis.webContents.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(SPOUSTIM)}`);
  await nakresli(napis.webContents);
  return () => {
    win.off('resize', roztahni);
    win.contentView.removeChildView(napis);
    napis.webContents.close();
  };
}

/** Načte hru. U nové verze ji zakryje nápisem, dokud není připravená: grafika si poprvé překládá shadery a stránka při tom i desítky sekund stojí. */
async function nactiHru(win) {
  const nacti = () => win.loadURL(ADRESA);
  if (nactiOkno().verze === app.getVersion()) return nacti();
  const priprav = async () => {
    await nacti();
    const znovaNacist = fs.existsSync(PO_STARTU) && (await win.webContents.executeJavaScript(fs.readFileSync(PO_STARTU, 'utf8')));
    if (!znovaNacist) await nakresli(win.webContents);
    return znovaNacist;
  };
  const odkryj = await zakryjOkno(win);
  try {
    const pripravena = priprav().then((znovaNacist) => (znovaNacist ? priprav() : false)).then(() => true);
    if (await Promise.race([pripravena, cekej(180000)])) ulozOkno({ verze: app.getVersion() });
  } finally {
    if (!win.isDestroyed()) {
      odkryj(); // i po chybě: hra ji hlásí ve stránce
      win.webContents.focus();
    }
  }
}

// Zavřené okno, hra ještě ukládá; kdo program mezitím spustí znovu, dostane ho hned po uložení.
let uklada = false;
let znovu = false;

/** Při zavření okno hned zmizí, hra na pozadí uloží rozehraný svět a teprve pak skončí (zaseknutá nejpozději za 20 s). */
function ulozPredKoncem(win) {
  win.on('close', (udalost) => {
    udalost.preventDefault();
    if (uklada) return;
    uklada = true;
    win.hide();
    const ulozeni = win.webContents.executeJavaScript(fs.readFileSync(PRED_KONCEM, 'utf8'), true).catch(() => {});
    Promise.race([ulozeni, cekej(20000)]).then(() => {
      session.defaultSession.flushStorageData();
      if (znovu) app.relaunch();
      win.destroy();
    });
  });
}

/** Pád vykreslování: nabídnout nové spuštění místo prázdného okna. */
function hlidejPad(win) {
  win.webContents.on('render-process-gone', (_udalost, podrobnosti) => {
    if (podrobnosti.reason === 'clean-exit') return;
    const odpoved = dialog.showMessageBoxSync(win, {
      type: 'error',
      title: HRA.jmeno,
      message: 'Hra se zastavila.',
      detail: `Důvod: ${podrobnosti.reason}. Uložené světy a nastavení zůstaly na disku.`,
      buttons: ['Spustit znovu', 'Zavřít'],
      cancelId: 1,
    });
    if (odpoved === 0) app.relaunch();
    win.destroy();
  });
}

function otevriOkno() {
  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    useContentSize: true,
    show: false,
    title: HRA.jmeno,
    backgroundColor: HRA.pozadi,
    icon: path.join(__dirname, 'ikona.png'),
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      spellcheck: false,
      disableHtmlFullscreenWindowResize: true, // celou obrazovku přepíná okno, viz celaObrazovka
    },
  });
  if (!volba('okno')) win.maximize();
  win.show(); // hned, ať je vidět, že se program spouští; barva pozadí je stejná jako ve hře
  celaObrazovka(win);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (udalost, url) => { if (!url.startsWith(`app://${HRA.id}/`)) udalost.preventDefault(); });
  if (fs.existsSync(PRED_KONCEM)) ulozPredKoncem(win);
  hlidejPad(win);
  nactiHru(win).catch((chyba) => console.error('start hry:', chyba.message)); // třeba okno zavřené uprostřed startu
  if (volba('ladeni')) win.webContents.openDevTools({ mode: 'detach' });
  return win;
}

// Druhé spuštění jen vytáhne okno, které už běží (dvě kopie by si přepisovaly uložené světy).
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let win = null;
  app.on('second-instance', () => {
    if (uklada) znovu = true;
    if (uklada || !win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(() => {
    protocol.handle('app', podej);
    // hra nic na síti nepotřebuje, tak se tam nedostane ani omylem (Chromium by si jinak stahovalo slovník pravopisu)
    session.defaultSession.setSpellCheckerLanguages([]);
    session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_dotaz, dal) => dal({ cancel: true }));
    win = otevriOkno();
  });
  app.on('window-all-closed', () => app.quit());
}
