// první snímky mise po převzetí předehřátého světa: s předběžným překladem shaderů a bez (?noprecompile)
const H = await import(process.cwd() + '/test/h.mjs');
const q = process.argv[2] || '';
const srv = await H.serve();
const { browser, page, errs } = await H.open({ prewarm: true, q });
for (let i = 0; i < 600; i++) { const ok = await page.evaluate(() => { const w = window.__vox.app.world; return !!(w && w.prewarm && w.game && w.game.ready); }); if (ok) break; await page.waitForTimeout(100); }
await page.waitForTimeout(4000);      // čas na paralelní překlad (v menu)
const R = await page.evaluate(() => {
  const v = window.__vox, a = v.app; a.hold = true;
  const progs0 = a.renderer.info.programs.length, compiled = !!a.world.compiled;
  a.startGame('louka'); const G = a.world.game; if (G.st === 'brief') G.start();
  document.querySelectorAll('.panel.show').forEach((p) => p.classList.remove('show'));
  const T = []; for (let i = 0; i < 3; i++) { v.step(1 / 60, 1); const t0 = performance.now(); a.renderOnce(); a.renderer.getContext().readPixels(0, 0, 1, 1, 6408, 5121, new Uint8Array(4)); T.push(+(performance.now() - t0).toFixed(0)); }
  return { q: location.search, compiled, progs0, progs1: a.renderer.info.programs.length, T };
});
console.log(JSON.stringify(R), errs.filter((e) => /PAGEERROR/.test(e)).length);
await browser.close(); srv.close();
