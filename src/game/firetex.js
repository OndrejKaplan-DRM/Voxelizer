// Sdílený stav textury požáru pro shadery (terén, voda): R žár, G ohoření, B popel/uhašeno, A spálené listí.
// Textura pokrývá čtverec zásahového území [x0, x0+size] × [z0, z0+size] v metrech; plní ji src/game/fire.js.
export const FIRE = { on: false, tex: null, x0: 0, z0: 0, size: 1, n: 0 };
