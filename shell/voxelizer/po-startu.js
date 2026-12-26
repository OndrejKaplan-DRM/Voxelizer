// Pustí se ve stránce při prvním spuštění a skončí, až je hra připravená; true = načíst ji ještě jednou.
// Hra si pod nabídkou chystá první misi a překládá při tom shadery. Ve Windows to poprvé trvá i desítky sekund a stránka při tom stojí.
// Na svoje vlákna ale čeká jen 4 s. Když to nestihnou, stavěla by svět pomalu až do dalšího spuštění, a proto se načte znovu:
// co se do té doby přeložilo, je uložené, a vlákna odpoví včas.
new Promise((hotovo) => {
  const { app } = window.__vox;
  const dotaz = setInterval(() => {
    const { pool, renderer, world } = app;
    const prelozeno = !pool.probing && world?.compiled && renderer.info.programs.every((program) => program.isReady());
    if (!pool.fallback && !prelozeno) return;
    clearInterval(dotaz);
    hotovo(pool.fallback);
  }, 50);
});
