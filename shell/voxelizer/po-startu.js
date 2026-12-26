// Pustí se ve stránce po startu; true = načíst hru ještě jednou.
// Hra čeká na svoje vlákna 4 s. Při úplně prvním spuštění ale stránka stojí mnohem déle, protože si grafika překládá shadery. Hra pak
// usoudí, že vlákna nejdou, a stavěla by svět pomalu až do dalšího spuštění. Napodruhé jsou shadery uložené a start je rychlý.
new Promise((hotovo) => {
  const { pool } = window.__vox.app;
  const dotaz = setInterval(() => {
    if (pool.probing) return;
    clearInterval(dotaz);
    hotovo(pool.fallback);
  }, 50);
});
