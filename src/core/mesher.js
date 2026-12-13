// Greedy meshing s per-vertex ambient occlusion (Lysenko 0fps.net, 2012).
// Vstup: vycpaný objem P (PN³, hodnoty = indexy palety), typy materiálů a barvy palety.
// Výstup: dva sety (neprůhledný, průhledný) – Uint8 pozice (x,y,z, normála|AO<<3), Uint8 barva (r,g,b,typ), Uint32 indexy.
import { CS, PN, PN2, M_AIR, M_WATER, M_GLASS, M_SOLID, M_LEAVES, M_EMIT } from './const.js';

class Buf {
  constructor(q) { this.cap = q; this.n = 0; this.pos = new Uint8Array(q * 16); this.col = new Uint8Array(q * 16); }
  grow() { const c = this.cap * 2; const p = new Uint8Array(c * 16); p.set(this.pos); const k = new Uint8Array(c * 16); k.set(this.col); this.pos = p; this.col = k; this.cap = c; }
}
const bufO = new Buf(8192), bufT = new Buf(1024);
const mask = new Int32Array(CS * CS);
const ST = [1, PN, PN2];
const OPQ = new Uint8Array(256); OPQ[M_SOLID] = 1; OPQ[M_LEAVES] = 1; OPQ[M_EMIT] = 1;

export function meshChunk(P, mat, rgb) {
  bufO.n = 0; bufT.n = 0;
  let any = false;
  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3, v = (d + 2) % 3, sd = ST[d], su = ST[u], sv = ST[v];
    for (let sgn = 1; sgn >= -1; sgn -= 2) {
      const nrm = d * 2 + (sgn > 0 ? 0 : 1), off = sgn * sd;
      for (let i = 0; i < CS; i++) {
        // 1) maska viditelných ploch v řezu i
        let cnt = 0;
        for (let b = 0; b < CS; b++) {
          let idx = (i + 1) * sd + 1 * su + (b + 1) * sv;
          for (let a = 0; a < CS; a++, idx += su) {
            const c = P[idx]; let m = 0;
            if (c !== 0) {
              const n = P[idx + off], tc = mat[c], tn = n ? mat[n] : M_AIR;
              if (OPQ[tc]) {
                if (!OPQ[tn]) {
                  const q = idx + off;
                  const s0 = OPQ[mat[P[q - su]]], s1 = OPQ[mat[P[q + su]]], t0 = OPQ[mat[P[q - sv]]], t1 = OPQ[mat[P[q + sv]]];
                  const k00 = OPQ[mat[P[q - su - sv]]], k10 = OPQ[mat[P[q + su - sv]]], k11 = OPQ[mat[P[q + su + sv]]], k01 = OPQ[mat[P[q - su + sv]]];
                  const a0 = (s0 && t0) ? 0 : 3 - (s0 + t0 + k00);
                  const a1 = (s1 && t0) ? 0 : 3 - (s1 + t0 + k10);
                  const a2 = (s1 && t1) ? 0 : 3 - (s1 + t1 + k11);
                  const a3 = (s0 && t1) ? 0 : 3 - (s0 + t1 + k01);
                  m = c | (a0 << 16) | (a1 << 18) | (a2 << 20) | (a3 << 22) | (1 << 24);
                }
              } else if (tc === M_WATER) {
                if (tn === M_AIR || tn === M_GLASS) m = c | (255 << 16) | (1 << 25);
              } else if (tc === M_GLASS) {
                if (tn === M_AIR || tn === M_WATER) m = c | (255 << 16) | (1 << 25);
              }
            }
            mask[a + b * CS] = m; if (m) cnt++;
          }
        }
        if (!cnt) continue;
        any = true;
        // 2) greedy slučování obdélníků se stejnou hodnotou
        const plane = i + (sgn > 0 ? 1 : 0);
        for (let b = 0; b < CS; b++) {
          for (let a = 0; a < CS;) {
            const m = mask[a + b * CS];
            if (!m) { a++; continue; }
            let w = 1; while (a + w < CS && mask[a + w + b * CS] === m) w++;
            let h = 1;
            outer: for (; b + h < CS; h++) {
              const row = (b + h) * CS;
              for (let k = 0; k < w; k++) if (mask[a + k + row] !== m) break outer;
            }
            for (let hh = 0; hh < h; hh++) mask.fill(0, a + (b + hh) * CS, a + w + (b + hh) * CS);
            emit(m & (1 << 25) ? bufT : bufO, m, d, u, v, sgn, nrm, plane, a, b, w, h, rgb, mat);
            a += w;
          }
        }
      }
    }
  }
  if (!any) return null;
  return { o: pack(bufO), t: pack(bufT) };
}

const C = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
function emit(B, m, d, u, v, sgn, nrm, plane, a, b, w, h, rgb, mat) {
  if (B.n + 1 > B.cap) B.grow();
  const c = m & 0xffff;
  let ao = [(m >> 16) & 3, (m >> 18) & 3, (m >> 20) & 3, (m >> 22) & 3];
  if (m & (1 << 25)) ao = [3, 3, 3, 3];
  // rohy v (u,v): 0=(a,b) 1=(a+w,b) 2=(a+w,b+h) 3=(a,b+h)
  const cu = [a, a + w, a + w, a], cv = [b, b, b + h, b + h];
  const order = sgn > 0 ? [0, 1, 2, 3] : [0, 3, 2, 1];
  const base = B.n * 16;
  const r = rgb[c * 3], g = rgb[c * 3 + 1], bl = rgb[c * 3 + 2], t = mat[c];
  for (let k = 0; k < 4; k++) {
    const o = order[k], p = base + k * 4;
    C[d] = plane; C[u] = cu[o]; C[v] = cv[o];
    B.pos[p] = C[0]; B.pos[p + 1] = C[1]; B.pos[p + 2] = C[2]; B.pos[p + 3] = nrm | (ao[o] << 3) | (k << 5);
    B.col[p] = r; B.col[p + 1] = g; B.col[p + 2] = bl; B.col[p + 3] = t;
  }
  B.n++;
}

// převod quadů na indexované trojúhelníky; úhlopříčku volí podle AO (proti anizotropii)
function pack(B) {
  const n = B.n; if (!n) return null;
  const pos = B.pos.slice(0, n * 16), col = B.col.slice(0, n * 16), idx = new Uint32Array(n * 6);
  for (let q = 0; q < n; q++) {
    const v0 = q * 4, p = q * 16;
    const a0 = (pos[p + 3] >> 3) & 3, a1 = (pos[p + 7] >> 3) & 3, a2 = (pos[p + 11] >> 3) & 3, a3 = (pos[p + 15] >> 3) & 3;
    const o = q * 6;
    if (a0 + a2 >= a1 + a3) { idx[o] = v0; idx[o + 1] = v0 + 1; idx[o + 2] = v0 + 2; idx[o + 3] = v0; idx[o + 4] = v0 + 2; idx[o + 5] = v0 + 3; }
    else { idx[o] = v0 + 1; idx[o + 1] = v0 + 2; idx[o + 2] = v0 + 3; idx[o + 3] = v0 + 1; idx[o + 4] = v0 + 3; idx[o + 5] = v0; }
  }
  return { pos, col, idx, quads: n };
}
