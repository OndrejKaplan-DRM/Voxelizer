// Panel „Ekosystém“ (0.9.0): populace kraje v čase (graf na plátně, osa = herní roky), přetočení o 50 let
// (≈ 1 200 herních dní během desítek ms, tj. víc než 1000× zrychleně), myslivost zap/vyp a co se právě děje.
import { openPanel } from './menu.js';
import { Ecology, KINDS } from '../game/ecology.js';
const $ = (s) => document.querySelector(s);
const NAME = { srnec: 'srnci', jelen: 'jeleni', zajic: 'zajíci', divocak: 'divočáci', kachna: 'kachny', vlk: 'vlci', liska: 'lišky' };
const COL = { srnec: '#d08a3c', jelen: '#8a4b2a', zajic: '#c9b27a', divocak: '#5a4a3e', kachna: '#4aa3a0', vlk: '#9aa0a8', liska: '#e0642a', V: '#5fae4a' };
export function installEko(app) {
  const eco = () => (app.world && app.world.eco) || app._eco || (app._eco = new Ecology(1234, 100));
  const draw = () => {
    const E = eco(), cv = $('#ekoCanvas'), g = cv.getContext('2d'), W = cv.width, H = cv.height;
    // roční průměry (sezónní pila porodů by graf zahltila), posledních 150 let
    const Y = new Map(); for (const r of E.hist) { const y = Math.floor(r.day / 24); let a = Y.get(y); if (!a) Y.set(y, (a = { day: y * 24, n: 0, V: 0 })); a.n++; a.V += r.V; for (const k of KINDS) a[k] = (a[k] || 0) + r[k]; }
    const h = [...Y.values()].filter((a, i, L) => a.n >= 10 || L.length < 3).map((a) => { const o = { day: a.day, V: a.V / a.n }; for (const k of KINDS) o[k] = a[k] / a.n; return o; }).slice(-150);
    g.clearRect(0, 0, W, H); g.fillStyle = '#10141a'; g.fillRect(0, 0, W, H);
    if (h.length < 2) { g.fillStyle = '#aab'; g.fillText('Zatím málo dat – přetoč čas (graf ukazuje roční průměry).', 20, 30); return; }
    const x = (i) => 40 + (W - 50) * i / (h.length - 1);
    // každý druh v poměru ke svému průměru (log osa 1/8 … 8×), tráva zvlášť 0..1
    const yl = (v) => H - 20 - (H - 40) * (Math.log2(Math.max(1 / 8, Math.min(8, v))) + 3) / 6;
    g.strokeStyle = '#2a3340'; g.lineWidth = 1; g.fillStyle = '#778'; g.font = '11px system-ui';
    for (const v of [0.25, 1, 4]) { g.beginPath(); g.moveTo(40, yl(v)); g.lineTo(W - 10, yl(v)); g.stroke(); g.fillText(v + '×', 6, yl(v) + 4); }
    for (const k of KINDS) {
      const m = h.reduce((s, r) => s + r[k], 0) / h.length || 1;
      g.strokeStyle = COL[k]; g.lineWidth = 2; g.beginPath(); h.forEach((r, i) => { const y = yl(r[k] / m); i ? g.lineTo(x(i), y) : g.moveTo(x(i), y); }); g.stroke();
    }
    g.strokeStyle = COL.V; g.setLineDash([4, 3]); g.beginPath(); h.forEach((r, i) => { const y = H - 20 - (H - 40) * r.V; i ? g.lineTo(x(i), y) : g.moveTo(x(i), y); }); g.stroke(); g.setLineDash([]);
    const y0 = Math.floor(h[0].day / 24), y1 = Math.floor(h[h.length - 1].day / 24); g.fillStyle = '#889'; g.fillText('rok ' + y0, 40, H - 4); g.fillText('rok ' + y1, W - 60, H - 4);
    const leg = $('#ekoLeg'); leg.textContent = '';
    for (const k of [...KINDS, 'V']) { const s = document.createElement('span'); s.style.color = COL[k]; s.textContent = '■ ' + (k === 'V' ? 'tráva (čárkovaně, 0–100 %)' : NAME[k] + ' ' + Math.round(E.N(k))); leg.append(s, ' '); }
    const q = E.mix('srnec');
    $('#ekoInfo').textContent = `Kraj 10 × 10 km, rok ${Math.floor(E.day / 24)}, ${['jaro', 'léto', 'podzim', 'zima'][Math.floor((E.day % 24) / 6)]}. Srnci: mláďata ${Math.round(q.young * 100)} %, staří ${Math.round(q.old * 100)} %, samice ${Math.round(q.female * 100)} %. ` +
      `Ulovili vlci a lišky celkem ${Math.round(Object.values(E.kills).reduce((s, v) => s + v, 0))} zvířat, myslivci ${Math.round(Object.values(E.culled).reduce((s, v) => s + v, 0))}. Myslivost: ${E.hunting ? 'zapnutá' : 'vypnutá'}.`;
    $('#ekoHunt').textContent = E.hunting ? '🎯 Myslivost: zap' : '🎯 Myslivost: vyp';
  };
  $('#mEko').onclick = () => { openPanel(app, '#eko'); draw(); };
  $('#ekoFast').onclick = () => { const E = eco(), t0 = performance.now(); E.run(50 * 24); $('#ekoFast').title = `50 let za ${Math.round(performance.now() - t0)} ms`; draw(); };
  $('#ekoHunt').onclick = () => { const E = eco(); E.hunting = !E.hunting; draw(); };
  $('#ekoReset').onclick = () => { const s = app.world ? app.world.seed : 1234, E = new Ecology(s, 100); if (app.world) app.world.eco = E; else app._eco = E; draw(); };
}
