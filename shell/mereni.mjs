// Dočasné měření prvního spuštění ve Windows: node mereni.mjs <složka programu>
import { _electron } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const slozka = path.resolve(process.argv[2]);
const windows = process.platform === 'win32';
const program = path.join(slozka, windows ? 'Voxelizer.exe' : 'Voxelizer');
const cekej = (ms) => new Promise((r) => setTimeout(r, ms));
fs.rmSync(path.join(slozka, 'data'), { recursive: true, force: true });
console.log(os.cpus().length, 'jader', os.cpus()[0].model, Math.round(os.totalmem() / 1e9), 'GB');

function fotka(t0) {
  return new Promise((hotovo) => {
    const od = Date.now();
    const soubor = path.join(os.tmpdir(), `start${od}.bmp`);
    const p = spawn('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms, System.Drawing
      $p = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $o = New-Object Drawing.Bitmap $p.Width, $p.Height
      [Drawing.Graphics]::FromImage($o).CopyFromScreen(0, 0, 0, 0, $o.Size); $o.Save('${soubor}', [Drawing.Imaging.ImageFormat]::Bmp)
      Get-Process Voxelizer | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object { "okno: $($_.MainWindowTitle), odpovida: $($_.Responding)" }`]);
    let vypis = '';
    p.stdout.on('data', (d) => { vypis += d; });
    p.stderr.on('data', (d) => { vypis += d; });
    p.on('exit', () => {
      const b = fs.readFileSync(soubor); const m = new Map(); let svetle = 0;
      for (let i = b.readUInt32LE(10); i + 4 <= b.length; i += 4) { const c = b.readUInt32LE(i) & 0xffffff; m.set(c, (m.get(c) ?? 0) + 1); if ((c & 0x808080) === 0x808080) svetle++; }
      const [c, n] = [...m].reduce((x, y) => (y[1] > x[1] ? y : x));
      hotovo(`fotka od ${od - t0} do ${Date.now() - t0} ms: ${b.readInt32LE(18)}x${Math.abs(b.readInt32LE(22))}, ${Math.round((400 * n) / b.length)} % barva ${c.toString(16)}, světlých ${svetle}; ${vypis.trim()}`);
    });
  });
}

async function kolo(cislo) {
  const t0 = Date.now();
  const beh = await _electron.launch({ executablePath: program, args: windows ? [] : ['--no-sandbox'], timeout: 60000 });
  console.log(`== kolo ${cislo}: připojeno ${Date.now() - t0} ms`);
  await beh.evaluate(() => {
    global.lag = []; let p = Date.now();
    setInterval(() => { const t = Date.now(); if (t - p > 500) global.lag.push([p - global.lag0, t - p]); p = t; }, 50); global.lag0 = p;
  });
  const zakryte = () => beh.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].contentView.children.length > 0);
  let foto = null; let odezva = 0;
  for (;;) {
    const t = Date.now(); const je = await zakryte(); odezva = Math.max(odezva, Date.now() - t);
    if (je && !foto && windows && Date.now() - t0 > 2500) foto = fotka(t0);
    if (!je && Date.now() - t0 > 2500) break;
    await cekej(100);
  }
  console.log(`volno po ${Date.now() - t0} ms, nejdelší odpověď programu ${odezva} ms, prodlevy programu ${JSON.stringify(await beh.evaluate(() => global.lag))}`);
  if (foto) console.log(await foto);
  const w = beh.windows().find((x) => x.url().startsWith('app://'));
  const dlouhe = async (co) => { const d = await w.evaluate(() => { const o = window.__dlouhe || ['(bez zápisu)']; window.__dlouhe = []; return [Math.round(performance.now()), o, window.__vox.app.renderer.info.programs.length, window.__vox.app.renderer.info.programs.filter((p) => !p.isReady()).length]; }); console.log(`${co}: čas stránky ${d[0]} ms, programů ${d[2]}, nepřeložených ${d[3]}\n   ${d[1].join('\n   ')}`); };
  await dlouhe('start');
  const faze = async (co, udelej) => {
    const t = Date.now(); await w.evaluate(udelej);
    let hotovo = false;
    while (!hotovo && Date.now() - t < 45000) { hotovo = await w.evaluate(() => { const { world, renderer } = window.__vox.app; return !!world && world.spawned && world.stats().pending === 0 && renderer.info.programs.every((p) => p.isReady()); }); await cekej(100); }
    await cekej(1500); await w.evaluate(() => new Promise(requestAnimationFrame));
    await dlouhe(`${co}: ${hotovo ? 'hotovo' : 'NESTIHLO'} za ${Date.now() - t} ms`);
  };
  await faze('krajina', () => window.__vox.app.startWorld('krajina', 4321));
  await faze('hon', () => window.__vox.app.world.startHunt(1));
  await faze('mise', () => window.__vox.app.startGame('louka'));
  const konec = new Promise((r) => beh.process().once('exit', r));
  const t = Date.now(); await beh.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()); await konec; console.log(`zavřeno za ${Date.now() - t} ms, celé kolo ${Date.now() - t0} ms`);
}
// záznam dlouhých volání WebGL přímo ve stránce (kopie index.html se po měření vrátí)
const index = path.join(slozka, 'resources/app/hra/index.html');
const puvodni = fs.readFileSync(index, 'utf8');
fs.writeFileSync(index, puvodni.replace(/<head>/i, `<head><script>(${() => {
  window.__dlouhe = JSON.parse(sessionStorage.getItem('dlouhe') || '[]');
  if (window.__dlouhe.length) window.__dlouhe.push('--- nové načtení');
  const P = WebGL2RenderingContext.prototype;
  for (const jmeno of Object.getOwnPropertyNames(P)) {
    const { value } = Object.getOwnPropertyDescriptor(P, jmeno);
    if (typeof value !== 'function') continue;
    P[jmeno] = function (...a) {
      const t = performance.now();
      const v = value.apply(this, a);
      const d = performance.now() - t;
      if (d > 150) window.__dlouhe.push(`${Math.round(t)}+${Math.round(d)} ${jmeno}${typeof a[1] === 'number' ? ` ${a[1]}` : ''}`);
      if (d > 150) sessionStorage.setItem('dlouhe', JSON.stringify(window.__dlouhe));
      return v;
    };
  }
}})()</script>`));
await kolo(1);
await kolo(2);
fs.writeFileSync(index, puvodni);
