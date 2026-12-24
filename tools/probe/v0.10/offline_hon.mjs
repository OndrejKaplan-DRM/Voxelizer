// offline build z disku (file://): Hon na Nafoukance se spustí přes menu 🎯 (bez zámku kurzoru), aréna, Nafoukanci, HUD, bomba, žádné chyby
import { createRequire } from 'module'; const require = createRequire(import.meta.url); const { chromium } = require(process.env.PW || '/opt/node22/lib/node_modules/playwright');
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.route('**/*', (r) => r.request().url().startsWith('file:') ? r.continue() : r.abort());
await page.goto('file://' + process.argv[2]);
await page.waitForFunction(() => !!window.__vox, null, { timeout: 60000 });
await page.evaluate(() => { const a = window.__vox.app; a.hold = true; a.lock = () => {}; document.querySelector('#mHunt').click(); });
const t0 = Date.now(); let R = null;
for (let i = 0; i < 900; i++) { await page.waitForTimeout(100); R = await page.evaluate(() => { const v = window.__vox, w = v.app.world; if (!w) return null; v.step(1 / 30, 2); return w.hunt ? { arena: !!w.hunt.arena, leaders: w.hunt.leaders.alive().length, hud: getComputedStyle(document.querySelector('#huntHud')).display !== 'none', pending: w.stats().pending } : null; }); if (R && R.pending === 0) break; }
const B = await page.evaluate(() => { const v = window.__vox, H = v.app.world.hunt; const n0 = H.bombs.length; H.dropBomb(); v.step(1 / 30, 120); return { placed: H.bombs.length >= n0, meter: +H.meter.toFixed(1), level: H.level }; });
console.log(JSON.stringify({ v: await page.evaluate(() => window.__vox.VERSION), ...R, ...B, sec: (Date.now() - t0) / 1000, errs }));
await browser.close();
