// Rozhraní Ohnivé linie: výběr mise, brífink, HUD (vítr, déšť, cíle, zásoby), mapa s požárem a předpovědí, výsledky.
// Všechno bez innerHTML s cizími daty (texty misí jsou naše, ale skládá se přes createElement/textContent).
import { MISSIONS } from '../game/missions.js';
import { GTOOLS } from '../game/game.js';
import { openPanel, back } from './menu.js';
import { S_BURN, S_BURNT } from '../game/fire.js';

const $ = (s) => document.querySelector(s);
function h(tag, props = {}, ...kids) { const e = document.createElement(tag); for (const k in props) { if (k === 'on') for (const ev in props.on) e.addEventListener(ev, props.on[ev]); else if (k === 'style') e.style.cssText = props.style; else e[k] = props[k]; } for (const c of kids) if (c != null) e.append(c); return e; }
const fmt = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

export function installFireUI(ui) {
  const A = ui.app;
  // výběr mise
  ui.fireMenu = () => {
    const box = $('#fmList'); box.textContent = '';
    let P = {}; try { P = JSON.parse(localStorage.getItem('vox-fire') || '{}'); } catch (e) { /* */ }
    MISSIONS.forEach((M, i) => {
      const r = P[M.id] || {}, st = '★'.repeat(r.stars || 0) + '☆'.repeat(3 - (r.stars || 0));
      const b = h('button', { className: 'big fmItem', on: { click: () => { back(A); A.startGame(M.id); } } },
        h('b', { textContent: `${i + 1} · ${M.name}` }), h('span', { className: 'fmStars', textContent: st + (r.best ? `  ${r.best} b.` : '') }),
        h('div', { className: 'fmSub', textContent: `${M.night ? 'noc · ' : ''}vítr ${M.wind[0][2]} m/s${M.wind.length > 1 ? ' (mění se)' : ''} · déšť za ${fmt(M.rain)} · chaty ${M.cabins.length}` }));
      box.append(b);
    });
    box.append(h('button', { className: 'big fmItem', on: { click: () => { back(A); A.startGame('volna'); } } }, h('b', { textContent: '🎲 Volná hra' }), h('div', { className: 'fmSub', textContent: 'náhodné místo a počasí' })));
    openPanel(A, '#fireMenu');
  };
  // brífink: hra čeká, krajina se mezitím dohrává
  ui.fireBrief = (G) => {
    const M = G.M; $('#fbTitle').textContent = '🔥 ' + M.name; $('#fbText').textContent = M.brief;
    const tl = $('#fbTips'); tl.textContent = ''; for (const t of M.tips) tl.append(h('li', { textContent: t }));
    $('#fbFacts').textContent = `Vítr ${G.windText()} · vlhkost paliva ${M.M} % · déšť za ${fmt(M.rain)} · nálože 50 kg ×${M.stock[50]}, 400 kg ×${M.stock[400]}, vodní vaky ×${M.stock.water}`;
    $('#fbGo').disabled = !G.ready; $('#fbGo').textContent = G.ready ? '▶ Začít zásah' : 'Načítám krajinu…';
    openPanel(A, '#fireBrief');
    const wait = () => { if (!A.world || A.world.game !== G) return; if (G.ready) { $('#fbGo').disabled = false; $('#fbGo').textContent = '▶ Začít zásah'; } else setTimeout(wait, 200); };
    wait();
  };
  $('#fbGo').onclick = () => { const G = A.world && A.world.game; if (!G || !G.ready) return; back(A); G.start(); };
  // HUD
  ui.fireHud = (G) => {
    const hud = $('#gHud'); hud.classList.add('show');
    const f = G.fire, rain = G.M.rain - G.T;
    // šipka větru vůči pohledu: úhel od „dopředu“ po směru hodin (dopředu = (−sin yaw, −cos yaw), vpravo = (cos yaw, −sin yaw))
    const yw = A.world.player.yaw, fw = -f.windX * Math.sin(yw) - f.windZ * Math.cos(yw), rt = f.windX * Math.cos(yw) - f.windZ * Math.sin(yw);
    const rel = Math.atan2(rt, fw) * 57.2958;
    $('#ghWind').style.transform = `rotate(${rel}deg)`;
    $('#ghWindT').textContent = `${f.U.toFixed(1)} m/s`;
    $('#ghRain').textContent = G.st === 'rain' ? '🌧 prší' : G.st === 'brief' ? '⏸ brífink' : `⛈ déšť za ${fmt(rain)}`;
    const cab = G.cabins.list, ok = cab.filter((c) => c.st === 'ok').length, fire = cab.filter((c) => c.st === 'fire').length;
    $('#ghCab').textContent = `🏠 ${ok}/${cab.length}${fire ? ` · 🔥 ${fire}` : ''}`;
    const forest = f.stats.forest0 ? Math.round(100 * (1 - f.stats.forestBurnt / f.stats.forest0)) : 100;
    $('#ghForest').textContent = `🌲 ${forest} %`;
    $('#ghBurn').textContent = `🔥 ${Math.round(f.stats.burnt / 100) / 10} ha · hoří ${f.stats.burning} m²`;
    const al = A.world.animals.list.filter((a) => !a.s.bird && !a.dead && a.init).length;
    $('#ghAni').textContent = `🦌 ${al}/${G.animals0}`;
    $('#ghHot').classList.toggle('show', (G.hot || 0) > 0.35);
    $('#ghFc').textContent = G.showFc ? 'M předpověď: zap' : 'M předpověď: vyp';
    // lišta jen při změně (zásoby, výběr, čekající nálože) – přestavba DOM v každém tiku stojí ms
    const w = A.world, sig = w.sel + ':' + G.stock[50] + ':' + G.stock[400] + ':' + G.stock.water + ':' + w.blasts.charges.length;
    if (sig !== ui._gsig) { ui._gsig = sig; ui.hotbar(); }
  };
  // mapa 160 × 160 (1 px = 2 m): palivo, požár, spáleniště, předpověď (izochrony), chaty, hráč, nálože
  const map = $('#gMap'), mctx = map.getContext('2d'), img = mctx.createImageData(160, 160);
  ui.fireMap = (G) => {
    const f = G.fire, n = f.n, D = img.data, fc = f.fc && f.fc.done ? f.fc : null;
    map.classList.add('show');
    for (let y = 0; y < 160; y++) for (let x = 0; x < 160; x++) {
      const o = (x + y * 160) * 4, q = x * 2 + (y * 2) * n;   // nahoře −z (směr pohledu při yaw 0)
      const s = f.state[q], fu = f.fuel[q], tr = f.tree[q];
      let r = 70, g = 64, b = 58;
      if (s === S_BURN) { r = 255; g = 90 + (q * 7 % 60); b = 20; }
      else if (s === S_BURNT) { r = 28; g = 24; b = 22; }
      else if (fu === 0) { if (f.elev[q] < 21.1) { r = 40; g = 80; b = 130; } else { r = 120; g = 116; b = 108; } }
      else if (tr >= 0 && f.trees[tr].st === 0) { r = 30; g = 78; b = 36; }
      else { r = 92; g = 132; b = 58; }
      if (fc && s === 0) { const t = fc.A[q] - fc.T0; if (t < 240) { const m = t % 30; if (m < 2.2) { r = 255; g = t < 60 ? 200 : 235; b = 60; } else if (t < 60) { r = (r + 255) / 2; g = (g + 120) / 2; b = b / 2; } } }
      D[o] = r; D[o + 1] = g; D[o + 2] = b; D[o + 3] = 230;
    }
    mctx.putImageData(img, 0, 0);
    const P = (x, z) => [(x - f.x0) / 2, (z - f.z0) / 2];
    mctx.fillStyle = '#fff'; mctx.strokeStyle = '#000';
    for (const c of G.cabins.list) { const [x, y] = P(c.x, c.z); mctx.fillStyle = c.st === 'ok' ? '#f4e2b0' : c.st === 'fire' ? '#ff5020' : '#333'; mctx.fillRect(x - 3, y - 3, 6, 6); mctx.strokeRect(x - 3, y - 3, 6, 6); }
    mctx.fillStyle = '#ff2b2b'; for (const c of A.world.blasts.charges) if (c.remote) { const [x, y] = P(c.x, c.z); mctx.fillRect(x - 1.5, y - 1.5, 3, 3); }
    const p = A.world.player, [px, py] = P(p.p.x, p.p.z);
    mctx.save(); mctx.translate(px, py); mctx.rotate(-p.yaw); mctx.fillStyle = '#5cc8ff'; mctx.beginPath(); mctx.moveTo(0, -6); mctx.lineTo(4, 4); mctx.lineTo(-4, 4); mctx.closePath(); mctx.fill(); mctx.stroke(); mctx.restore();
    // šipka větru
    mctx.save(); mctx.translate(146, 14); mctx.rotate(Math.atan2(f.windZ, f.windX)); mctx.strokeStyle = '#fff'; mctx.lineWidth = 2; mctx.beginPath(); mctx.moveTo(-8, 0); mctx.lineTo(8, 0); mctx.lineTo(4, -4); mctx.moveTo(8, 0); mctx.lineTo(4, 4); mctx.stroke(); mctx.restore();
  };
  // výsledek
  ui.fireEnd = (G) => {
    const R = G.result; $('#feTitle').textContent = R.win ? '✅ Zásah skončil' : '❌ Mise selhala';
    $('#feWhy').textContent = R.why || (R.win ? 'Déšť dorazil.' : '');
    const t = $('#feTable'); t.textContent = '';
    for (const [k, v, p] of R.parts) t.append(h('tr', {}, h('td', { textContent: k }), h('td', { textContent: v }), h('td', { textContent: String(p) })));
    t.append(h('tr', { className: 'tot' }, h('td', { textContent: 'Celkem' }), h('td', { textContent: '★'.repeat(R.stars) + '☆'.repeat(3 - R.stars) }), h('td', { textContent: String(R.total) })));
    $('#feNext').style.display = R.win && MISSIONS.findIndex((m) => m.id === G.M.id) < MISSIONS.length - 1 ? '' : 'none';
    openPanel(A, '#fireEnd');
  };
  $('#feAgain').onclick = () => { const id = A.world && A.world.game ? A.world.game.M.id : 'louka'; back(A); A.startGame(id); };
  $('#feNext').onclick = () => { const i = MISSIONS.findIndex((m) => m.id === (A.world && A.world.game && A.world.game.M.id)); back(A); A.startGame((MISSIONS[i + 1] || MISSIONS[0]).id); };
  $('#feMenu').onclick = () => { back(A); ui.fireMenu(); };
  $('#mFire').onclick = () => ui.fireMenu();
  ui.hideFire = () => { $('#gHud').classList.remove('show'); map.classList.remove('show'); };
  // nástroje hry v liště
  ui.gameSlot = (s) => {
    const w = A.world, G = w && w.game, T = GTOOLS[s.id] || { icon: '?', name: s.id };
    const e = h('div', { className: 'slot', title: T.name }, h('div', { className: 'ico', textContent: T.icon }));
    const n = s.id === 'tnt50' ? G.stock[50] : s.id === 'tnt400' ? G.stock[400] : s.id === 'water' ? G.stock.water : null;
    const lbl = s.id === 'tnt50' ? `50 kg ·${n}` : s.id === 'tnt400' ? `400 kg ·${n}` : s.id === 'water' ? `voda ·${n}` : s.id === 'det' ? `G ·${w.blasts.charges.filter((c) => c.remote && c.st === 'fuse').length}` : 'protioheň';
    e.append(h('div', { className: 'lbl', textContent: lbl })); if (n === 0) e.classList.add('empty');
    return e;
  };
}
