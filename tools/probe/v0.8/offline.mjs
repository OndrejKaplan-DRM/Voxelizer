// offline build z disku (file://): načtení, verze, mise do brífinku, žádné chyby stránky
import { createRequire } from 'module'; const require = createRequire(import.meta.url); const { chromium } = require(process.env.PW || '/opt/node22/lib/node_modules/playwright');
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.route('**/*', (r) => r.request().url().startsWith('file:') ? r.continue() : r.abort());
await page.goto('file://' + process.argv[2]);
await page.waitForFunction(() => !!window.__vox, null, { timeout: 60000 });
await page.evaluate(() => { const a = window.__vox.app; a.renderer.render = function () {}; const o = a.startGame.bind(a); a.startGame = (...x) => { const r = o(...x); if (a.world) a.world.post.render = () => {}; return r; }; if (a.world) a.world.post.render = () => {}; });
await page.evaluate(() => document.querySelector('#mFire').click());
await page.evaluate(() => document.querySelector('#fmList .fmItem').click());
let ok = false; const t0 = Date.now();
for (let i = 0; i < 600 && !ok; i++) { await page.waitForTimeout(100); ok = await page.evaluate(() => !document.querySelector('#fbGo').disabled); }
const R = await page.evaluate(() => ({ v: window.__vox.VERSION, title: document.title, ready: !document.querySelector('#fbGo').disabled, mission: window.__vox.app.world && window.__vox.app.world.game && window.__vox.app.world.game.M.name }));
console.log(JSON.stringify({ ...R, sec: (Date.now() - t0) / 1000, errs }));
await browser.close();
