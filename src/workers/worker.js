import { fillInterior } from '../core/padfill.js';
// Worker: generování chunků a greedy meshing mimo hlavní vlákno.
import { genChunk, fuelMap } from '../world/gen.js';
import { meshChunk } from '../core/mesher.js';

let MAT = null, RGB = null;
self.onmessage = (e) => {
  const m = e.data;
  if (m.t === 'pal') { MAT = m.mat; RGB = m.rgb; return; }
  if (m.t === 'ping') { self.postMessage({ t: 'pong', id: m.id }); return; }
  if (m.t === 'gen') {
    const t0 = performance.now();
    const r = genChunk(m.world, m.seed, m.L, m.cx, m.cy, m.cz, m.ops);
    const ms = performance.now() - t0;
    if (r.data) self.postMessage({ t: 'gen', id: m.id, key: m.key, data: r.data, uni: 0, ms }, [r.data.buffer]);
    else self.postMessage({ t: 'gen', id: m.id, key: m.key, data: null, uni: r.uni, ms });
    return;
  }
  if (m.t === 'fuel') {
    const r = fuelMap(m.world, m.seed, m.x0, m.z0, m.n, m.cell);
    self.postMessage({ t: 'fuel', id: m.id, r }, [r.elev.buffer, r.fuel.buffer]);
    return;
  }
  if (m.t === 'mesh') {
    const t0 = performance.now();
    if (m.inner) fillInterior(m.P, m.D, m.uni);
    const r = meshChunk(m.P, MAT, RGB, !!m.inter);
    const ms = performance.now() - t0;
    const tr = [m.P.buffer];
    if (r && m.inter) tr.push(r.I.buffer, r.cnt.buffer);
    else if (r) { for (const s of [r.o, r.t]) if (s) tr.push(s.pos.buffer, s.col.buffer, s.idx.buffer); }
    self.postMessage({ t: 'mesh', id: m.id, key: m.key, ver: m.ver, r, ms, P: m.P }, tr);
  }
};
