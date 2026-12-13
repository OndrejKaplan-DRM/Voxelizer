// Ladicí sonda: vygeneruje svět, pak spustí kód z PROBE souboru (vrací pole snímků dataURL).
import { serve, open } from './h.mjs';
import fs from 'fs';
const srv = await serve();
const { browser, page, errs } = await open();
await page.evaluate(() => { window.__vox.app.hold = true; window.__vox.app.startWorld('krajina', 1234); }).catch(async () => { await page.evaluate(() => window.__vox.app.startWorld('krajina', 1234)); });
for (let i = 0; i < 400; i++) { const ok = await page.evaluate(() => { const v = window.__vox; v.step(1 / 30, 2); return v.app.world.spawned && v.app.world.stream.meshQ.size < 5 && v.app.world.stream.stats.genQ === 0; }); if (ok) break; await page.waitForTimeout(100); }
const code = fs.readFileSync(process.env.PROBE, 'utf8');
const out = await page.evaluate(code);
(out.png || []).forEach((d, i) => fs.writeFileSync(`test/out/probe${i}.png`, Buffer.from(d.split(',')[1], 'base64')));
console.log(JSON.stringify(out.info || {}), errs.filter((e) => !e.includes('ReadPixels')).slice(0, 10));
await browser.close(); srv.close();
