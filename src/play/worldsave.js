// Ukládání světa do IndexedDB: jen upravené chunky (RLE), záplaty LOD, kostky stavby, operace kráterů, čas, hráč,
// sloty a zásoby, ekosystém. Vyčleněno z worldmode.js (0.10.0) beze změny chování; WorldMode.save/load sem jen předává.
import * as store from '../core/store.js';
import { rle, unrle } from '../core/store.js';
import { CS3, ckeyX, ckeyY, ckeyZ } from '../core/const.js';
import { palCustomList, palRemap } from '../core/palette.js';

export async function saveWorld(wm) {
  if (wm.game) return;
  wm.saveT = 0; wm.dirtySave = false;
  const edits = [];
  for (const [k, c] of wm.world.edits) if (c.data) edits.push([k, rle(c.data)]);
  const p = wm.player;
  await store.put('worlds', wm.id, { v: 4, patch: wm.lod.patchList(), pal: palCustomList(), type: wm.type, seed: wm.seed, edits, ops: wm.lod.ops, t: wm.sky.t, player: [p.p.x, p.p.y, p.p.z, p.yaw, p.pitch, p.fly ? 1 : 0], stock: wm.stock, slots: wm.slots, cubes: wm.build.save(), eco: wm.eco.save(), day: wm.sky.day, at: Date.now() });
}
export async function loadWorld(wm) {
  const s = await store.get('worlds', wm.id);
  if (!s) return;
  const remap = s.v >= 2 ? palRemap(s.pal) : null;
  for (const [k, r] of s.edits || []) {
    const cx = ckeyX(k), cy = ckeyY(k), cz = ckeyZ(k);
    const c = wm.world.ensure(cx, cy, cz); c.data = unrle(r, CS3);
    if (remap) for (let i = 0; i < c.data.length; i++) { const v = c.data[i]; if (v && v < remap.length) c.data[i] = remap[v]; }
    c.state = 2; c.edited = true; c.ver++;
    wm.world.edits.set(c.key, c); wm.world.chunks.delete(c.key);   // vrátí se při streamování
  }
  wm.lod.patchLoad(s.patch, remap);
  wm.build.load(s.cubes, remap);
  if (s.eco) wm.eco.load(s.eco); if (s.day != null) wm.sky.day = s.day;
  if (s.ops) { wm.lod.ops = s.ops; for (const o of s.ops) wm.lod.markRegen(o); wm.stream.dirtySel = true; }
  if (s.player) { const [x, y, z, yaw, pitch, fly] = s.player; wm.player.p.set(x, y, z); wm.player.yaw = yaw; wm.player.pitch = pitch; wm.player.fly = !!fly; wm.loadedPlayer = true; }
  if (s.t != null) wm.sky.t = s.t;
  if (s.slots) {
    wm.slots = s.slots;
    // od 0.9.0 jsou nálože na „1“: starý uložený svět je tam přesune (ostatní sloty o jeden doprava)
    const i = wm.slots.findIndex((q) => q && q.k === 'tool' && q.id === 'tnt');
    if (i !== 0) { const t = i > 0 ? wm.slots.splice(i, 1)[0] : { k: 'tool', id: 'tnt', kg: 50 }; wm.slots.unshift(t); wm.slots.length = 9; }
  }
  if (s.stock) Object.assign(wm.stock, s.stock);
  wm.app.ui && wm.app.ui.hotbar();
}
