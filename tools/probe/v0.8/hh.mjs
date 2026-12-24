// Vlastní harness pro srovnání verzí: serve(dir, port) + open(port) se swiftshaderem
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire(import.meta.url);
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
export async function serve(dir, port) {
  const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); const f = path.join(dir, u === '/' ? 'index.html' : u); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
  await new Promise((res) => srv.listen(port, res)); return srv;
}
export async function open(port, opts = {}) {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: opts.vp || { width: 1280, height: 720 } });
  const errs = []; page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('Driver Message')) errs.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  await page.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('http://127.0.0.1:' + port)) return r.continue(); return r.abort(); });
  await page.goto('http://127.0.0.1:' + port + '/' + (opts.q || ''));
  await page.waitForFunction(() => !!window.__vox, null, { timeout: 60000 });
  await page.evaluate(() => { document.querySelector('#menu').classList.remove('show'); window.__vox.app.started = true; });
  return { browser, page, errs };
}
export async function startWorld(page, seed = 1234) {
  await page.evaluate((s) => window.__vox.app.startWorld('krajina', s), seed);
  for (let i = 0; i < 600; i++) { await page.waitForTimeout(100); if (await page.evaluate(() => window.__vox.app.world.spawned)) break; }
  for (let i = 0; i < 200; i++) { await page.waitForTimeout(100); if (await page.evaluate(() => { const s = window.__vox.app.world.stream; return (s.pendingNow ? s.pendingNow() : s.stats.pending) === 0; })) break; }
}
export async function shot(page, file, cam) {
  const d = await page.evaluate((c) => { const v = window.__vox, w = v.app.world; v.app.hold = true; if (c) { w.player.p.set(c[0], c[1], c[2]); w.player.yaw = c[3]; w.player.pitch = c[4]; } w.player.applyCamera(w.camera, 1); w.update(0.001); return v.snap(); }, cam);
  fs.writeFileSync(file, Buffer.from(d.split(',')[1], 'base64'));
}
