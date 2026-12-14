// Greedy meshing s per-vertex ambient occlusion (Lysenko 0fps.net, 2012).
// Vstup: vycpaný objem P (PN³, hodnoty = indexy palety), typy materiálů a barvy palety.
// Dva výstupy:
//  - meshChunk(P, mat, rgb)        → { o, t } s Uint8 pozicemi, barvami a Uint32 indexy (Dílna, starý stream)
//  - meshChunk(P, mat, rgb, true)  → { I, cnt, quads } pro terénní renderer Světa (src/render/terrain.js):
//    jedno prokládané pole 32 B na quad (4 vrcholy × [x, y, z, normála|AO<<3, r, g, b, typ]), quady seřazené
//    po částech (pevné, listí, průhledné) a uvnitř po směrech normály (+X −X +Y −Y +Z −Z) → cnt[13] počty.
//    Úhlopříčka podle AO se neřeší indexy, ale otočením pořadí vrcholů (o jeden) → stačí jeden statický
//    indexový buffer 4q+{0,1,2,0,2,3} pro celý svět a z workeru jdou jen vrcholy.
import { CS, PN, PN2, M_AIR, M_WATER, M_GLASS, M_SOLID, M_LEAVES, M_EMIT } from './const.js';

class Buf {
  constructor(q) { this.cap = q; this.n = 0; this.pos = new Uint8Array(q * 16); this.col = new Uint8Array(q * 16); }
  grow() { const c = this.cap * 2; const p = new Uint8Array(c * 16); p.set(this.pos); const k = new Uint8Array(c * 16); k.set(this.col); this.pos = p; this.col = k; this.cap = c; }
}
// prokládaný buffer pro terénní renderer: 32 B na quad, počty po směrech
class IBuf {
  constructor(q) { this.cap = q; this.n = 0; this.a = new Uint8Array(q * 32); this.dc = new Int32Array(6); }
  reset() { this.n = 0; this.dc.fill(0); }
  grow() { const c = this.cap * 2, a = new Uint8Array(c * 32); a.set(this.a); this.a = a; this.cap = c; }
}
const bufO = new Buf(8192), bufT = new Buf(1024);
const ibO = new IBuf(8192), ibL = new IBuf(4096), ibT = new IBuf(1024);
const mask = new Int32Array(CS * CS);
const ST = [1, PN, PN2];
const OPQ = new Uint8Array(256); OPQ[M_SOLID] = 1; OPQ[M_LEAVES] = 1; OPQ[M_EMIT] = 1;

export function meshChunk(P, mat, rgb, inter = false) {
  bufO.n = 0; bufT.n = 0; ibO.reset(); ibL.reset(); ibT.reset();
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
            if (inter) emitI(m & (1 << 25) ? ibT : (mat[m & 0xffff] === M_LEAVES ? ibL : ibO), m, d, u, v, sgn, nrm, plane, a, b, w, h, rgb, mat);
            else emit(m & (1 << 25) ? bufT : bufO, m, d, u, v, sgn, nrm, plane, a, b, w, h, rgb, mat);
            a += w;
          }
        }
      }
    }
  }
  if (!any) return null;
  if (inter) return packI();
  return { o: pack(bufO), t: pack(bufT) };
}

const C = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const CU = [0, 0, 0, 0], CV = [0, 0, 0, 0], AO = [0, 0, 0, 0];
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
// prokládaný quad; pořadí vrcholů otočené tak, aby úhlopříčka 0–2 statického indexu sledovala AO (proti anizotropii)
const ORD_P = [0, 1, 2, 3], ORD_N = [0, 3, 2, 1];
function emitI(B, m, d, u, v, sgn, nrm, plane, a, b, w, h, rgb, mat) {
  if (B.n + 1 > B.cap) B.grow();
  const c = m & 0xffff, tr = m & (1 << 25);
  AO[0] = tr ? 3 : (m >> 16) & 3; AO[1] = tr ? 3 : (m >> 18) & 3; AO[2] = tr ? 3 : (m >> 20) & 3; AO[3] = tr ? 3 : (m >> 22) & 3;
  CU[0] = a; CU[1] = a + w; CU[2] = a + w; CU[3] = a; CV[0] = b; CV[1] = b; CV[2] = b + h; CV[3] = b + h;
  const order = sgn > 0 ? ORD_P : ORD_N;
  // vrcholy v pořadí k = 0..3 (stejné jako starý pack); když AO chce úhlopříčku 1–3, posun o jeden
  const ak0 = AO[order[0]], ak1 = AO[order[1]], ak2 = AO[order[2]], ak3 = AO[order[3]];
  const rot = (ak0 + ak2 >= ak1 + ak3) ? 0 : 1;
  const base = B.n * 32, A = B.a;
  const r = rgb[c * 3], g = rgb[c * 3 + 1], bl = rgb[c * 3 + 2], t = mat[c];
  for (let j = 0; j < 4; j++) {
    const o = order[(j + rot) & 3], p = base + j * 8;
    C[d] = plane; C[u] = CU[o]; C[v] = CV[o];
    A[p] = C[0]; A[p + 1] = C[1]; A[p + 2] = C[2]; A[p + 3] = nrm | (AO[o] << 3);
    A[p + 4] = r; A[p + 5] = g; A[p + 6] = bl; A[p + 7] = t;
  }
  B.n++; B.dc[nrm]++;
}
function packI() {
  const n = ibO.n + ibL.n + ibT.n; if (!n) return null;
  const I = new Uint8Array(n * 32);
  I.set(ibO.a.subarray(0, ibO.n * 32), 0);
  I.set(ibL.a.subarray(0, ibL.n * 32), ibO.n * 32);
  I.set(ibT.a.subarray(0, ibT.n * 32), (ibO.n + ibL.n) * 32);
  const cnt = new Int32Array(13);
  for (let k = 0; k < 6; k++) { cnt[k] = ibO.dc[k]; cnt[6 + k] = ibL.dc[k]; }
  cnt[12] = ibT.n;
  return { I, cnt, quads: n };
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
