// Stavění „kostky cukru“ (0.9.0). Souřadnice ve voxelech L0 (1 cm); stavební jednotka u = nejjemnější kreslený voxel.
//  • Kostka na kostce: nová sedí přesně u stěny té, na kterou míříš – po ose normály na doraz, v rovině stěny v její
//    mřížce (krok nové hrany), i když má jinou velikost.
//  • Kostka na terénu: půdorys se srovná s mřížkou nejbližší stavby do 2 hran (jinak se světovou mřížkou hrany), výška
//    podle 9 bodů povrchu pod půdorysem: spodek = max(nejnižší, nejvyšší − ¾ hrany) → na rovině sedí, do svahu se vnoří
//    nejvýš o ¾ a visí nejvýš o čtvrt hrany; na srázu vyšším než hrana trochu visí, ale vršek vždy kouká. U stavby v dosahu se výška zaokrouhlí na její patra (řady na svahu drží mřížku, schodovitě).
//  • Terén uvnitř kostky se nahradí (kostka je vždy celá); s jinou kostkou se kostky nepřekrývají.
//  Záznamy kostek (x0, y0, z0, b, v) se ukládají se světem; po kopání nebo výbuchu se ověřují materiálem pod paprskem.
const CELL = 64;
const ck = (x, y, z) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)},${Math.floor(z / CELL)}`;

export class Builder {
  constructor(wm) { this.wm = wm; this.list = []; this.idx = new Map(); }
  add(x0, y0, z0, b, v) {
    const c = { x0, y0, z0, b, v }; this.list.push(c);
    for (let x = Math.floor(x0 / CELL); x <= Math.floor((x0 + b - 1) / CELL); x++)
      for (let y = Math.floor(y0 / CELL); y <= Math.floor((y0 + b - 1) / CELL); y++)
        for (let z = Math.floor(z0 / CELL); z <= Math.floor((z0 + b - 1) / CELL); z++) {
          const k = `${x},${y},${z}`; let a = this.idx.get(k); if (!a) this.idx.set(k, (a = [])); a.push(c);
        }
    return c;
  }
  alive(c) { const R = this.wm.lod.ray, m = c.b >> 1; return R.get(c.x0 + m, c.y0 + m, c.z0 + m) === c.v; }
  // kostka, do které patří voxel (x, y, z) – jen když tam pořád je její materiál
  hit(x, y, z) {
    const a = this.idx.get(ck(x, y, z)); if (!a) return null;
    const R = this.wm.lod.ray;
    for (let i = a.length - 1; i >= 0; i--) { const c = a[i]; if (x >= c.x0 && x < c.x0 + c.b && y >= c.y0 && y < c.y0 + c.b && z >= c.z0 && z < c.z0 + c.b && R.get(x, y, z) === c.v) return c; }
    return null;
  }
  // nejbližší živá kostka v dosahu r (vodorovně) a 1,5 hrany svisle
  near(px, py, pz, r) {
    let best = null, bd = 1e18;
    for (let x = Math.floor((px - r) / CELL); x <= Math.floor((px + r) / CELL); x++)
      for (let y = Math.floor((py - 2 * r) / CELL); y <= Math.floor((py + 2 * r) / CELL); y++)
        for (let z = Math.floor((pz - r) / CELL); z <= Math.floor((pz + r) / CELL); z++) {
          const a = this.idx.get(`${x},${y},${z}`); if (!a) continue;
          for (const c of a) {
            const m = c.b / 2, dx = c.x0 + m - px, dz = c.z0 + m - pz, dy = c.y0 + m - py;
            if (Math.abs(dx) > r + m || Math.abs(dz) > r + m || Math.abs(dy) > 1.5 * c.b + r) continue;
            const d = dx * dx + dz * dz + dy * dy * 0.25; if (d < bd && this.alive(c)) { bd = d; best = c; }
          }
        }
    return best;
  }
  overlaps(x0, y0, z0, b) {
    for (let x = Math.floor(x0 / CELL); x <= Math.floor((x0 + b - 1) / CELL); x++)
      for (let y = Math.floor(y0 / CELL); y <= Math.floor((y0 + b - 1) / CELL); y++)
        for (let z = Math.floor(z0 / CELL); z <= Math.floor((z0 + b - 1) / CELL); z++) {
          const a = this.idx.get(`${x},${y},${z}`); if (!a) continue;
          for (const c of a) if (x0 < c.x0 + c.b && x0 + b > c.x0 && y0 < c.y0 + c.b && y0 + b > c.y0 && z0 < c.z0 + c.b && z0 + b > c.z0 && this.alive(c)) return true;
        }
    return false;
  }
  // horní povrch sloupce (x, z) v okolí y: první pevný voxel shora (krok u); null = nic v rozsahu
  surf(x, z, y, span, u, solid) {
    const top = Math.ceil((y + span) / u) * u;
    for (let yy = top; yy >= y - span; yy -= u) if (solid(x, yy + (u >> 1), z)) return yy + u;
    return null;
  }
  // kam padne kostka hrany b při cíli h (hit z raycastu: x, y, z, nx, ny, nz)
  cubeAt(h, b, u, solid) {
    const C = this.hit(h.x, h.y, h.z);
    if (C) {
      const o = {}, hp = { x: h.x, y: h.y, z: h.z }, nn = { x: h.nx, y: h.ny, z: h.nz }, c0 = { x: C.x0, y: C.y0, z: C.z0 };
      for (const k of ['x', 'y', 'z']) o[k] = nn[k] > 0 ? c0[k] + C.b : nn[k] < 0 ? c0[k] - b : c0[k] + Math.floor((hp[k] - c0[k]) / b) * b;
      return { x0: o.x, y0: o.y, z0: o.z, b, mode: 'stack' };
    }
    const px = h.x + 0.5 + h.nx * b * 0.5, pz = h.z + 0.5 + h.nz * b * 0.5;
    const N = this.near(px, h.y, pz, 2 * b);
    const ph = (val, k) => { const f = N ? ((N[k] % b) + b) % b : 0; return f + Math.floor((val - f) / b) * b; };
    const x0 = ph(px, 'x0'), z0 = ph(pz, 'z0');
    if (h.ny < 0) return { x0, y0: Math.floor((h.y - b + 1) / u) * u, z0, b, mode: 'hang' };
    // povrch pod půdorysem (9 bodů, u okrajů o půl jednotky dovnitř)
    let lo = 1e9, hi = -1e9, n = 0;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const sx = x0 + (u >> 1) + Math.round(i * (b - u) / 2), sz = z0 + (u >> 1) + Math.round(j * (b - u) / 2);
      const s = this.surf(sx, sz, h.y, 2 * b + 4 * u, u, solid); if (s == null) continue;
      lo = Math.min(lo, s); hi = Math.max(hi, s); n++;
    }
    if (!n) { lo = hi = h.y + 1; }
    // spodek: na rovině přesně na povrchu, do svahu vnořený nejvýš ¾ hrany, nikde nevisí víc než čtvrt hrany
    let y0 = Math.round((Math.max(lo, hi - 0.75 * b) - 0.1 * b) / u) * u;
    y0 = Math.min(y0, Math.floor((lo + 0.25 * b) / u) * u);
    y0 = Math.max(y0, Math.ceil((hi + u - b) / u) * u);   // prudký svah (převýšení > hrana): radši trochu visí, než aby zmizela
    if (N && Math.abs(y0 - N.y0) <= 1.5 * b + 2 * u) {
      y0 = N.y0 + Math.round((y0 - N.y0) / b) * b;
      if (y0 - lo > 0.25 * b) y0 -= b;            // nevisí víc než o čtvrt hrany
      if (y0 + b < hi + u) y0 += b;                 // nezmizí celá ve svahu
    }
    return { x0, y0, z0, b, mode: N ? 'row' : 'ground' };
  }
  // zrušené kostky (vykopané, rozmetané) se při ukládání zahodí
  save() { return this.list.filter((c) => this.alive(c)).map((c) => [c.x0, c.y0, c.z0, c.b, c.v]); }
  load(a, remap) { for (const [x0, y0, z0, b, v0] of a || []) { const v = remap && v0 < remap.length ? remap[v0] : v0; this.add(x0, y0, z0, b, v); } }
}
