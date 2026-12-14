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
    'Chceš-li 120 FPS opravdu vidět, potřebuješ monitor 120 Hz, nebo spusť Chrome s parametry --disable-gpu-vsync --disable-frame-rate-limit.';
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
    `Terén: ${R.calls} volání kreslení, ${Math.round(R.tris / 1000)} k trojúhelníků v záběru, ${R.chunks} chunků · požár: ${R.burning} m² hoří, ${R.flames} plamenů`,
    R.med <= 8.33 ? '✅ 120 FPS: ano (medián pod 8,3 ms)' : R.med <= 16.7 ? '⚠ 60 FPS ano, 120 FPS ne – zkus předvolbu s nižším rozlišením' : '❌ pod 60 FPS – sniž rozlišení v Nastavení',
    '', 'Tenhle text můžeš zkopírovat a poslat.');
  return L.join('\n');
}

async function run(app) {
  const out = $('#benchOut'); out.textContent = 'Připravuji scénu (mise Louka, 60 s požáru)…';
  if (!app.world || !app.world.game || app.world.game.M.id !== 'louka') app.startGame('louka');
  const w = app.world, G = w.game;
  await until(() => G.ready, 60000);
  if (G.st === 'brief') { document.querySelector('#fireBrief').classList.remove('show'); G.start(); }
  app.hold = true;
  // požár na 60 s bez kreslení
  for (let i = 0; i < 60 * 30; i++) { w.update(1 / 30); if (i % 90 === 0) { out.textContent = `Připravuji scénu… ${Math.round(i / 18)} %`; await frame(); } }
  const f = G.fire; let sx = 0, sz = 0, n0 = 0; for (const c of f.burnList) { sx += f.cx(c); sz += f.cz(c); n0++; }
  const cx = n0 ? sx / n0 : G.M.cx, cz = n0 ? sz / n0 : G.M.cz;
  const gl = app.renderer.getContext(), px = new Uint8Array(4), T = [], C = [];
  const N = 480; let boom = 0, placed = false;
  out.textContent = 'Měřím…';
  for (let i = 0; i < N;) {
    await frame();
    const t0 = performance.now();
    while (i < N && performance.now() - t0 < 120) {
      // průlet: kruh kolem ohně ve výšce 18–30 m, pohled do středu
      const a = i / N * Math.PI * 1.6, r = 95, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, c = f.idx(x, z);
      w.player.fly = true; w.player.p.set(x, (c >= 0 ? f.elev[c] : 30) + 18 + 10 * Math.sin(a * 2), z);
      w.player.yaw = Math.atan2(-(cx - x), -(cz - z)); w.player.pitch = -0.22; w.player.hp = 100; w.player.dead = false;
      if (i === 200 && !placed) { placed = true; const bx = cx + f.windX * 40, bz = cz + f.windZ * 40, bc = f.idx(bx, bz); w.blasts.place(bx, bc >= 0 ? f.elev[bc] : 30, bz, 400, 1e9, 0, true); w.blasts.fireRemote(); }
      const a0 = performance.now();
      w.update(1 / 60); w.player.applyCamera(w.camera, 1 / 60);
      app.renderOnce();
      const a1 = performance.now();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);      // čeká na GPU
      const a2 = performance.now();
      if (i > 8) { T.push(a2 - a0); C.push(a1 - a0); if (i >= 200 && i < 240) boom = Math.max(boom, a2 - a0); }
      i++;
    }
    out.textContent = `Měřím… ${Math.round(i / N * 100)} %`;
  }
  app.hold = false;
  const st = w.terrain.stats;
  const R = { n: T.length, med: q(T, 0.5), p95: q(T, 0.95), p99: q(T, 0.99), max: Math.max(...T), cpu: q(C, 0.5), boom, calls: st.calls, tris: st.tris, chunks: st.chunks, burning: f.stats.burning, flames: G.gfx.n };
  out.textContent = report(app, R);
  app.lastBench = R;
  return R;
}
const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
async function until(fn, ms) { const t = performance.now(); while (!fn() && performance.now() - t < ms) await new Promise((r) => setTimeout(r, 100)); }
export { run as runBench };
