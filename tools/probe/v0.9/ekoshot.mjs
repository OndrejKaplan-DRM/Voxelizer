import { serve, open } from '../../../test/h.mjs';
const srv = await serve(); const { browser, page } = await open();
await page.evaluate(() => { const $ = (s) => document.querySelector(s); $('#menu').classList.add('show'); $('#mEko').click(); $('#ekoFast').click(); $('#ekoFast').click(); });
await page.waitForTimeout(500);
const el = await page.$('#eko'); await el.screenshot({ path: 'test/out/probe/eko.png', timeout: 120000 });
await browser.close(); srv.close();
