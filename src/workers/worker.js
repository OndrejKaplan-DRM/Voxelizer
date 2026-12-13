// Worker: generování chunků a greedy meshing mimo hlavní vlákno.
import { genChunk } from '../world/gen.js';
import { meshChunk } from '../core/mesher.js';

let MAT = null, RGB = null;
self.onmessage = (e) => {
  const m = e.data;
  if (m.t === 'pal') { MAT = m.mat; RGB = m.rgb; return; }
  if (m.t === 'gen') {
    const t0 = performance.now();
    const d = genChunk(m.world, m.seed, m.cx, m.cy, m.cz);
    const ms = performance.now() - t0;
    if (d) self.postMessage({ t: 'gen', id: m.id, key: m.key, data: d, ms }, [d.buffer]);
    else self.postMessage({ t: 'gen', id: m.id, key: m.key, data: null, ms });
    return;
  }
  if (m.t === 'mesh') {
    const t0 = performance.now();
    const r = meshChunk(m.P, MAT, RGB);
    const ms = performance.now() - t0;
    const tr = [m.P.buffer];
    if (r) { for (const s of [r.o, r.t]) if (s) tr.push(s.pos.buffer, s.col.buffer, s.idx.buffer); }
    self.postMessage({ t: 'mesh', id: m.id, key: m.key, ver: m.ver, r, ms, P: m.P }, tr);
  }
};
