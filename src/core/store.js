// Ukládání: IndexedDB (světy, knihovna modelů), záloha v localStorage. RLE pro pole Uint16.
const DB = 'voxelizer', VER = 1;
let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((res) => {
    try {
      const r = indexedDB.open(DB, VER);
      r.onupgradeneeded = () => { const d = r.result; for (const s of ['worlds', 'models']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); };
      r.onsuccess = () => res(r.result); r.onerror = () => res(null);
    } catch (e) { res(null); }
  });
  return dbp;
}
export async function put(store, key, val) {
  const d = await db();
  if (!d) { try { localStorage.setItem(`vox:${store}:${key}`, JSON.stringify(val)); } catch (e) { /* plno */ } return; }
  return new Promise((res) => { const tx = d.transaction(store, 'readwrite'); tx.objectStore(store).put(val, key); tx.oncomplete = () => res(true); tx.onerror = () => res(false); });
}
export async function get(store, key) {
  const d = await db();
  if (!d) { try { return JSON.parse(localStorage.getItem(`vox:${store}:${key}`)); } catch (e) { return null; } }
  return new Promise((res) => { const r = d.transaction(store).objectStore(store).get(key); r.onsuccess = () => res(r.result ?? null); r.onerror = () => res(null); });
}
export async function del(store, key) {
  const d = await db(); if (!d) { try { localStorage.removeItem(`vox:${store}:${key}`); } catch (e) { /* */ } return; }
  return new Promise((res) => { const tx = d.transaction(store, 'readwrite'); tx.objectStore(store).delete(key); tx.oncomplete = () => res(true); });
}
export async function all(store) {
  const d = await db();
  if (!d) {
    const out = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(`vox:${store}:`)) out.push([k.slice(store.length + 5), JSON.parse(localStorage.getItem(k))]); } } catch (e) { /* */ }
    return out;
  }
  return new Promise((res) => {
    const out = []; const r = d.transaction(store).objectStore(store).openCursor();
    r.onsuccess = () => { const c = r.result; if (c) { out.push([c.key, c.value]); c.continue(); } else res(out); };
    r.onerror = () => res(out);
  });
}
export function rle(a) {
  const out = []; let i = 0;
  while (i < a.length) { const v = a[i]; let n = 1; while (i + n < a.length && a[i + n] === v && n < 65535) n++; out.push(n, v); i += n; }
  return out;
}
export function unrle(r, len) {
  const a = new Uint16Array(len); let o = 0;
  for (let i = 0; i < r.length; i += 2) { a.fill(r[i + 1], o, o + r[i]); o += r[i]; }
  return a;
}
