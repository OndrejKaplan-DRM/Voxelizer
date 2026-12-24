// Testovací harness: statický server nad dist/ + Chrome (softwarové WebGL2). Testy řídí simulaci přes window.__vox.
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || '/opt/node22/lib/node_modules/playwright');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
export async function serve(dir = 'dist', port = 8731) {
  const srv = http.createServer((q, r) => {
    const f = path.join(dir, decodeURIComponent(q.url.split('?')[0]) === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0]));
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(d); });
  });
  await new Promise((res) => srv.listen(port, res));
  return srv;
}
export async function open(opts = {}) {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: opts.vp || { width: 1280, height: 720 }, ...(opts.ctx || {}) });
  const errs = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  await page.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('http://127.0.0.1:8731')) return r.continue(); return r.abort(); });
  if (opts.init) await page.addInitScript(opts.init);      // kód před skripty stránky (podvržené API prohlížeče)
  await page.goto('http://127.0.0.1:8731/' + (opts.q || (opts.prewarm ? '' : '?noprewarm')));
  await page.waitForFunction(() => !!window.__vox, null, { timeout: 60000 });
  // úvodní menu zavřít (testy t8 ho zkoušejí samy, s opts.menu)
  if (!opts.menu) await page.evaluate(() => { document.querySelector('#menu').classList.remove('show'); window.__vox.app.started = true; });
  return { browser, page, errs };
}
export async function snap(page, file) {
  const d = await page.evaluate(() => window.__vox.snap());
  fs.writeFileSync(file, Buffer.from(d.split(',')[1], 'base64'));
}
