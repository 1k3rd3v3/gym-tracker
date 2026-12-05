// Base de datos propia del dispositivo (IndexedDB), preparada para sincronizar.
// Cada registro lleva `upd` (marca de tiempo de su última modificación). Borrar deja una «lápida» (`del: true`)
// para que el borrado viaje a tus otros dispositivos. Cada cambio marca su fragmento como pendiente de subir.
const NAME = "gym100", VERSION = 2;
export const STORES = { kv: "k", sesiones: "id", cuerpo: "fecha", diario: "fecha" };
export const SYNC_KV = new Set(["config", "rutina", "biblioteca", "meta", "fatigaCal", "vbt", "curvas", "vision"]);
let dbp = null; let onChange = null;
export const setOnChange = (fn) => (onChange = fn);

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const [s, key] of Object.entries(STORES)) if (!db.objectStoreNames.contains(s)) { const os = db.createObjectStore(s, { keyPath: key }); if (s === "sesiones") os.createIndex("fecha", "fecha"); }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("Cierra otras pestañas de la app y vuelve a abrirla."));
  });
  return dbp;
}
function tx(store, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode); const s = t.objectStore(store);
    let out; const r = fn(s); if (r && "onsuccess" in r) r.onsuccess = () => (out = r.result);
    t.oncomplete = () => resolve(out); t.onerror = () => reject(t.error); t.onabort = () => reject(t.error);
  }));
}

// ── Fragmentos para sincronizar ──
export function shardOf(store, rec) {
  if (store === "kv") return SYNC_KV.has(rec.k) ? "kv.json" : null;
  if (store === "sesiones") return `sesiones-${String(rec.fecha || "0000-00").slice(0, 7)}.json`;
  return `${store}.json`;
}
const DIRTY = "gt-dirty";
export function dirtyList() { try { return JSON.parse(localStorage.getItem(DIRTY)) || []; } catch (e) { return []; } }
export function setDirty(list) { try { localStorage.setItem(DIRTY, JSON.stringify([...new Set(list)])); } catch (e) { /* sin almacenamiento */ } }
function markDirty(store, rec) { const sh = shardOf(store, rec); if (!sh) return; const l = dirtyList(); if (!l.includes(sh)) { l.push(sh); setDirty(l); } if (onChange) onChange(sh); }

const stamp = (o) => ({ ...o, upd: Math.max(Date.now(), (o.upd || 0) + 1) });
export const db = {
  get: (store, key) => tx(store, "readonly", (s) => s.get(key)),
  all: (store) => tx(store, "readonly", (s) => s.getAll()),
  async live(store) { return (await this.all(store)).filter((x) => !x.del); },
  async put(store, obj) { const o = stamp(obj); delete o.del; await tx(store, "readwrite", (s) => s.put(o)); markDirty(store, o); return o; },
  async del(store, key) {
    const cur = await this.get(store, key); if (!cur) return;
    const tomb = { [STORES[store]]: key, del: true, upd: Math.max(Date.now(), (cur.upd || 0) + 1) }; if (store === "sesiones") tomb.fecha = cur.fecha;
    await tx(store, "readwrite", (s) => s.put(tomb)); markDirty(store, tomb);
  },
  getKv: async (k, def = null) => { const r = await tx("kv", "readonly", (s) => s.get(k)); return r && !r.del ? r.v : def; },
  setKv(k, v) { return this.put("kv", { k, v }); },
  delKv(k) { return k === "draft" ? tx("kv", "readwrite", (s) => s.delete(k)) : this.del("kv", k); },
  async putMany(store, list) {
    const d = await open(); const out = list.map(stamp);
    await new Promise((resolve, reject) => { const t = d.transaction(store, "readwrite"); const s = t.objectStore(store); out.forEach((o) => { delete o.del; s.put(o); }); t.oncomplete = resolve; t.onerror = () => reject(t.error); });
    out.forEach((o) => markDirty(store, o));
  },
  // Escritura cruda (sincronización): respeta `upd` y `del` del origen, sin marcar como pendiente.
  async putRaw(store, list) {
    if (!list.length) return; const d = await open();
    await new Promise((resolve, reject) => { const t = d.transaction(store, "readwrite"); const s = t.objectStore(store); list.forEach((o) => s.put(o)); t.oncomplete = resolve; t.onerror = () => reject(t.error); });
  },
  async exportAll() {
    const [kv, sesiones, cuerpo, diario] = await Promise.all(["kv", "sesiones", "cuerpo", "diario"].map((s) => this.live(s)));
    return { app: "gym100", version: 2, exportado: new Date().toISOString(), kv: kv.filter((x) => x.k !== "draft"), sesiones, cuerpo, diario };
  },
  async importAll(data) {
    if (!data || data.app !== "gym100" || !Array.isArray(data.sesiones)) throw new Error("El archivo no es una copia de Gym Tracker.");
    await this.wipeAll();
    await this.putMany("kv", data.kv || []); await this.putMany("sesiones", data.sesiones); await this.putMany("cuerpo", data.cuerpo || []); await this.putMany("diario", data.diario || []);
  },
  // Borra todo y deja lápidas para que el borrado llegue a los demás dispositivos.
  async wipeAll() { for (const s of Object.keys(STORES)) { const all = await this.all(s); for (const r of all) if (!r.del && !(s === "kv" && r.k === "draft")) await this.del(s, r[STORES[s]]); } await this.delKv("draft"); },
  // Solo este dispositivo (sin propagar): para desvincular.
  async resetLocal() { for (const s of Object.keys(STORES)) await tx(s, "readwrite", (x) => x.clear()); setDirty([]); },
};
// Pide al navegador que no borre los datos aunque falte espacio.
export async function persist() {
  try { if (navigator.storage && navigator.storage.persist) return (await navigator.storage.persisted()) || (await navigator.storage.persist()); } catch (e) { /* sin soporte */ }
  return false;
}
