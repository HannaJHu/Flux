// Past searches. They stay in this browser and never go to a server.
const MAX = 40, spare = new Map(); let opening;
const open = () => (opening ??= new Promise((ok, no) => {
  const r = indexedDB.open('flux', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('searches', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked'));
}));
async function run(mode, work) {
  const db = await open();
  return new Promise((ok, no) => { const t = db.transaction('searches', mode), q = work(t.objectStore('searches')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); });
}
const newest = (l) => l.sort((a, b) => b.at - a.at);
export async function all() { try { return newest(await run('readonly', (s) => s.getAll())); } catch { return newest([...spare.values()]); } }
export async function get(id) { try { return await run('readonly', (s) => s.get(id)); } catch { return spare.get(id); } }
export async function drop(id) { spare.delete(id); try { await run('readwrite', (s) => s.delete(id)); } catch { /* not saved there */ } }
export async function clear() { spare.clear(); try { await run('readwrite', (s) => s.clear()); } catch { /* not saved there */ } }
// Gives back false when the browser will not keep it after the page closes.
export async function put(rec) {
  try {
    await run('readwrite', (s) => s.put(rec));
    const old = (await all()).slice(MAX); for (const o of old) await drop(o.id);
    return true;
  } catch { spare.set(rec.id, structuredClone(rec)); return false; }
}
