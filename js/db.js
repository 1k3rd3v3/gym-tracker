// Base de datos propia en el móvil (IndexedDB). Sin servidor: tus datos no salen del teléfono.
const NAME = "gym100", VERSION = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv", { keyPath: "k" });
      if (!db.objectStoreNames.contains("sesiones")) db.createObjectStore("sesiones", { keyPath: "id" }).createIndex("fecha", "fecha");
      if (!db.objectStoreNames.contains("cuerpo")) db.createObjectStore("cuerpo", { keyPath: "fecha" });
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
export const db = {
  get: (store, key) => tx(store, "readonly", (s) => s.get(key)),
  all: (store) => tx(store, "readonly", (s) => s.getAll()),
  put: (store, obj) => tx(store, "readwrite", (s) => s.put(obj)),
  del: (store, key) => tx(store, "readwrite", (s) => s.delete(key)),
  clear: (store) => tx(store, "readwrite", (s) => s.clear()),
  getKv: async (k, def = null) => { const r = await tx("kv", "readonly", (s) => s.get(k)); return r ? r.v : def; },
  setKv: (k, v) => tx("kv", "readwrite", (s) => s.put({ k, v })),
  delKv: (k) => tx("kv", "readwrite", (s) => s.delete(k)),
  async putMany(store, list) {
    const d = await open();
    return new Promise((resolve, reject) => { const t = d.transaction(store, "readwrite"); const s = t.objectStore(store); list.forEach((o) => s.put(o)); t.oncomplete = resolve; t.onerror = () => reject(t.error); });
  },
  async exportAll() {
    const [kv, sesiones, cuerpo] = await Promise.all([this.all("kv"), this.all("sesiones"), this.all("cuerpo")]);
    return { app: "gym100", version: 1, exportado: new Date().toISOString(), kv: kv.filter((x) => x.k !== "draft"), sesiones, cuerpo };
  },
  async importAll(data) {
    if (!data || data.app !== "gym100" || !Array.isArray(data.sesiones)) throw new Error("El archivo no es una copia de Gym Tracker.");
    await Promise.all([this.clear("kv"), this.clear("sesiones"), this.clear("cuerpo")]);
    await this.putMany("kv", data.kv || []); await this.putMany("sesiones", data.sesiones); await this.putMany("cuerpo", data.cuerpo || []);
  },
  async wipe() { await Promise.all([this.clear("kv"), this.clear("sesiones"), this.clear("cuerpo")]); },
};
// Pide al navegador que no borre los datos aunque falte espacio.
export async function persist() {
  try { if (navigator.storage && navigator.storage.persist) return (await navigator.storage.persisted()) || (await navigator.storage.persist()); } catch (e) { /* sin soporte */ }
  return false;
}
