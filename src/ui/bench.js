// Benchmark: skutečná doba snímku (CPU + GPU) bez omezení obnovovací frekvencí displeje.
// Prohlížeč kreslí podle displeje (T460 = 60 Hz), takže rAF nikdy neukáže víc než 60 FPS. Tady se v jednom volání rAF
// vykreslí několik snímků za sebou a po každém se čeká na dokončení GPU (readPixels 1 × 1 = synchronizace);
// naměřený čas je tedy celá práce snímku. Scéna: mise Louka po 60 s požáru, průlet kamery, uprostřed výbuch 400 kg.
import { openPanel } from './menu.js';

const $ = (s) => document.querySelector(s);
const q = (A, p) => { const B = A.slice().sort((a, b) => a - b); return B[Math.min(B.length - 1, Math.floor(B.length * p))]; };

export function installBench(app) {
  const info = $('#benchInfo');
  info.textContent = 'Displej notebooku má 60 Hz a prohlížeč podle něj kreslí – víc než 60 snímků za sekundu na obrazovce neuvidíš. ' +
    'Benchmark proto měří skutečnou dobu snímku (výpočet + grafika) bez tohoto omezení. 120 FPS = snímek pod 8,3 ms. ' +
    'Chceš-li 120 FPS opravdu vidět, potřebuješ monitor 120 Hz, nebo spusť Chrome s parametry --disable-gpu-vsync --disable-frame-rate-limit. ' +
    'Benchmark si založí vlastní misi Louka (rozehraná hra skončí) a po měření ji zahodí.';
  $('#mBench').onclick = () => { $('#benchOut').textContent = report(app, null); openPanel(app, '#bench'); };
  $('#benchRun').onclick = () => run(app);
}

function gpuName(gl) {
  try { const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); } catch (e) { return '?'; }
}
function report(app, R) {
  const gl = app.renderer.getContext(), E = app.quality(), c = app.renderer.domElement;
  const L = [`GPU: ${gpuName(gl)}`, `Prohlížeč: ${navigator.userAgent.replace(/^Mozilla\/5\.0 /, '')}`,
    `Předvolba: ${E.name} · rozlišení ${c.width}×${c.height} (${Math.round(E.scale * 100)} %) · vlákna CPU ${navigator.hardwareConcurrency}`,
    `Obnovovací frekvence displeje: ~${app.hz ? app.hz.toFixed(0) : '?'} Hz · start světa: ${app.tReady ? (app.tReady / 1000).toFixed(1) + ' s od otevření' : 'ještě neproběhl'}`];
  if (!R) { L.push('', 'Stiskni Spustit. Měření trvá 15–30 s, nech myš a klávesnici v klidu.'); return L.join('\n'); }
  L.push('', `Snímků: ${R.n} · medián ${R.med.toFixed(2)} ms · 95 % pod ${R.p95.toFixed(2)} ms · 99 % pod ${R.p99.toFixed(2)} ms · nejhorší ${R.max.toFixed(1)} ms`,
    `→ kapacita ~${Math.round(1000 / R.med)} FPS (medián), ~${Math.round(1000 / R.p95)} FPS (95 % snímků)`,
    `CPU (simulace + příprava kreslení): medián ${R.cpu.toFixed(2)} ms · výbuch: nejhorší snímek ${R.boom.toFixed(1)} ms`,
    `Terén: ${R.calls} volání kreslení (${R.draws} rozsahů${R.multi ? ' v multi-draw' : ', bez WEBGL_multi_draw'}), ${Math.round(R.tris / 1000)} k trojúhelníků v záběru, ${R.chunks} chunků · požár: ${R.burning} m² hoří, ${R.flames} plamenů`,
    R.med <= 8.33 ? '✅ 120 FPS: ano (medián pod 8,3 ms)' : R.med <= 16.7 ? '⚠ 60 FPS ano, 120 FPS ne – zkus předvolbu s nižším rozlišením' : '❌ pod 60 FPS – sniž rozlišení v Nastavení',
    '', 'Tenhle text můžeš zkopírovat a poslat.');
  return L.join('\n');
}

// app.benchN / app.benchPre: kratší běh pro testy (snímky, sekundy požáru předem)
async function run(app) {
  const out = $('#benchOut'), btn = $('#benchRun');
  if (app.benchOn) return null;
  app.benchOn = true; btn.disabled = true;      // benchOn: otevřený panel benchmarku hru nepozastaví
  try { return await measure(app, out); }
  catch (e) { out.textContent = 'Benchmark selhal: ' + ((e && e.message) || e); return null; }
  finally {
    app.benchOn = false; app.hold = false; btn.disabled = false;
    // měřicí scénu zahodit (60 s požáru, výbuch, hráč ve vzduchu); pro hraní předehřát čerstvou misi
    if (app.world && app.world.benchScene) { app.world.dispose(); app.world = null; app.setMode('editor'); app.startGame('louka', true); }
    openPanel(app, '#bench');
  }
}
async function measure(app, out) {
  const PRE = app.benchPre ?? 60;
  out.textContent = `Připravuji scénu (nová mise Louka, ${PRE} s požáru)…`;
  // čerstvá mise Louka bez brífinku: předehřátou převzít, jinak založit jako předehřátou (Game.activate se nezavolá)
  if (!(app.world && app.world.prewarm && app.world.game && app.world.game.M.id === 'louka')) app.startGame('louka', true);
  const w = app.world, G = w.game;
  w.prewarm = false; w.benchScene = true; app.setMode('world', false); openPanel(app, '#bench');
  await until(() => G.ready, 60000);
  if (!G.ready) throw new Error('scéna se nenačetla do 60 s');
  if (G.st === 'brief') G.start();
  openPanel(app, '#bench');                     // brífink mohl mezitím otevřít Game.activate()
  app.hold = true;
  // požár předem bez kreslení
  for (let i = 0; i < PRE * 30; i++) { w.update(1 / 30); if (i % 90 === 0) { out.textContent = `Připravuji scénu… ${Math.round(i / (PRE * 0.3))} %`; await frame(); } }
  const f = G.fire; let sx = 0, sz = 0, n0 = 0; for (const c of f.burnList) { sx += f.cx(c); sz += f.cz(c); n0++; }
  const cx = n0 ? sx / n0 : G.M.cx, cz = n0 ? sz / n0 : G.M.cz;
  const gl = app.renderer.getContext(), px = new Uint8Array(4), T = [], C = [];
  const N = app.benchN || 480, iBoom = Math.min(200, Math.floor(N * 0.4)); let boom = 0, placed = false, modeOk = true;
  out.textContent = 'Měřím…';
  for (let i = 0; i < N;) {
    await frame();
    const t0 = performance.now();
    while (i < N && performance.now() - t0 < 120) {
      // průlet: kruh kolem ohně ve výšce 18–30 m, pohled do středu
      const a = i / N * Math.PI * 1.6, r = 95, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, c = f.idx(x, z);
      w.player.fly = true; w.player.p.set(x, (c >= 0 ? f.elev[c] : 30) + 18 + 10 * Math.sin(a * 2), z);
      w.player.yaw = Math.atan2(-(cx - x), -(cz - z)); w.player.pitch = -0.22; w.player.hp = 100; w.player.dead = false;
      if (i === iBoom && !placed) { placed = true; const bx = cx + f.windX * 40, bz = cz + f.windZ * 40, bc = f.idx(bx, bz); w.blasts.place(bx, bc >= 0 ? f.elev[bc] : 30, bz, 400, 1e9, 0, true); w.blasts.fireRemote(); }
      const a0 = performance.now();
      w.update(1 / 60); w.player.applyCamera(w.camera, 1 / 60);
      app.renderOnce();
      const a1 = performance.now();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);      // čeká na GPU
      const a2 = performance.now();
      if (app.mode !== 'world' || app.world !== w) modeOk = false;
      if (i > Math.min(8, N >> 3)) { T.push(a2 - a0); C.push(a1 - a0); if (i >= iBoom && i < iBoom + 40) boom = Math.max(boom, a2 - a0); }
      i++;
    }
    out.textContent = `Měřím… ${Math.round(i / N * 100)} %`;
  }
  app.hold = false;
  const st = w.terrain.stats;
  if (!modeOk) throw new Error('během měření se přepnul režim nebo svět');
  const R = { n: T.length, med: q(T, 0.5), p95: q(T, 0.95), p99: q(T, 0.99), max: Math.max(...T), cpu: q(C, 0.5), boom, calls: st.calls, draws: st.draws, multi: !!w.terrain.md, tris: st.tris, chunks: st.chunks, burning: f.stats.burning, flames: G.gfx.n };
  out.textContent = report(app, R);
  app.lastBench = R;
  return R;
}
const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
async function until(fn, ms) { const t = performance.now(); while (!fn() && performance.now() - t < ms) await new Promise((r) => setTimeout(r, 100)); }
export { run as runBench };
