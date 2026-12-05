// Sincronización móvil ⇄ ordenador a través de un repositorio PRIVADO de GitHub (tu propia «nube»).
// · Cada dispositivo guarda todo en local (funciona sin conexión) y, cuando hay red, intercambia fragmentos
//   JSON en data/ del repositorio: kv.json, cuerpo.json, diario.json y sesiones-AAAA-MM.json.
// · Fusión registro a registro: gana la versión con la marca de tiempo más reciente; los borrados viajan
//   como lápidas. Si dos dispositivos suben a la vez, GitHub rechaza uno (sha distinto) y este vuelve a
//   bajar, fusionar y subir.
// · El token es tuyo, de grano fino y limitado a ese repositorio (permiso Contents). Se guarda solo en el
//   almacenamiento local de cada dispositivo y nunca se sube a ningún sitio.
import { db, STORES, shardOf, dirtyList, setDirty } from "./db.js";

const LS = "gt-sync"; const API = "https://api.github.com";
export function getCfg() { try { return JSON.parse(localStorage.getItem(LS)) || null; } catch (e) { return null; } }
export function setCfg(c) { try { if (c) localStorage.setItem(LS, JSON.stringify(c)); else localStorage.removeItem(LS); } catch (e) { /* sin almacenamiento */ } }
export const configured = () => { const c = getCfg(); return !!(c && c.token && c.owner && c.repo); };

const b64enc = (str) => { const bytes = new TextEncoder().encode(str); let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(bin); };
const b64dec = (b64) => { const bin = atob(b64.replace(/\s/g, "")); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); return new TextDecoder().decode(bytes); };

class GhError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
async function gh(c, path, opt = {}) {
  const r = await fetch(API + path, { ...opt, headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${c.token}`, "X-GitHub-Api-Version": "2022-11-28", ...(opt.body ? { "Content-Type": "application/json" } : {}) }, cache: "no-store" });
  if (r.status === 404 && opt.allow404) return null;
  if (!r.ok) { let m = ""; try { m = (await r.json()).message || ""; } catch (e) { /* sin cuerpo */ } throw new GhError(r.status, explain(r.status, m)); }
  return r.status === 204 ? null : r.json();
}
function explain(st, m) {
  if (st === 401) return "El token no es válido o ha caducado.";
  if (st === 403) return /rate limit/i.test(m) ? "Límite de peticiones de GitHub alcanzado: prueba en unos minutos." : "El token no tiene permiso de escritura en el repositorio (Contents: Read and write).";
  if (st === 404) return "No encuentro el repositorio (¿nombre correcto y token con acceso a él?).";
  if (st === 409 || st === 422) return "Conflicto de versión";
  return `GitHub respondió ${st}${m ? ": " + m : ""}`;
}

// Comprueba conexión y permisos.
export async function test(c) {
  const repo = await gh(c, `/repos/${c.owner}/${c.repo}`);
  if (!repo.permissions || !repo.permissions.push) throw new Error("El token puede leer pero no escribir en el repositorio.");
  return { private: repo.private, name: repo.full_name };
}

// Registros locales (con lápidas) de un fragmento.
async function localShard(name) {
  const store = name === "kv.json" ? "kv" : name.startsWith("sesiones-") ? "sesiones" : name.replace(".json", "");
  if (!STORES[store]) return { store, recs: [] };
  const all = await db.all(store);
  return { store, recs: all.filter((r) => shardOf(store, r) === name) };
}
// Fusión: aplica en local lo remoto más nuevo; dice si en local hay cosas más nuevas que lo remoto.
async function merge(name, remote) {
  const { store, recs } = await localShard(name); const key = STORES[store];
  const loc = new Map(recs.map((r) => [r[key], r])); const toWrite = []; let localNewer = false, pulled = 0;
  for (const r of remote) {
    const l = loc.get(r[key]);
    if (!l || (r.upd || 0) > (l.upd || 0)) { toWrite.push(r); pulled++; }
    else if ((l.upd || 0) > (r.upd || 0)) localNewer = true;
    loc.delete(r[key]);
  }
  if (loc.size) localNewer = true;
  await db.putRaw(store, toWrite);
  return { localNewer, pulled };
}

const device = () => { const ua = navigator.userAgent; return /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iPhone" : /Mac/i.test(ua) ? "Mac" : /Windows/i.test(ua) ? "Windows" : "dispositivo"; };
let running = null; const listeners = new Set();
export const onStatus = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = (s) => { const c = getCfg(); if (c) { c.estado = s; setCfg(c); } listeners.forEach((f) => f(s)); };

// Sincroniza ahora. Devuelve { pulled, pushed } o lanza un error legible.
export function syncNow() {
  if (!configured()) return Promise.resolve(null);
  if (running) return running;
  running = (async () => {
    const c = getCfg(); const dir = c.dir || "data"; const shas = { ...(c.shas || {}) }; let pulled = 0, pushed = 0;
    emit({ fase: "sync", t: Date.now() });
    try {
      if (!navigator.onLine) throw new Error("Sin conexión: se sincronizará al volver la red.");
      const list = (await gh(c, `/repos/${c.owner}/${c.repo}/contents/${dir}`, { allow404: true })) || [];
      const remote = Object.fromEntries(list.filter((f) => f.type === "file" && f.name.endsWith(".json")).map((f) => [f.name, f.sha]));
      const dirty = new Set(dirtyList());
      for (const [name, sha] of Object.entries(remote)) {
        if (shas[name] === sha) continue;
        const blob = await gh(c, `/repos/${c.owner}/${c.repo}/git/blobs/${sha}`);
        const data = JSON.parse(b64dec(blob.content));
        const m = await merge(name, data.records || []); pulled += m.pulled; if (m.localNewer) dirty.add(name);
        shas[name] = sha;
      }
      for (const name of dirty) {
        // Se desmarca antes de leer: si algo cambia mientras se sube, vuelve a quedar pendiente para la próxima vez.
        { const d = new Set(dirtyList()); d.delete(name); setDirty([...d]); }
        try {
        for (let attempt = 0; attempt < 3; attempt++) {
          const { recs } = await localShard(name);
          const body = JSON.stringify({ app: "gym-tracker", schema: 1, shard: name, records: recs });
          try {
            const res = await gh(c, `/repos/${c.owner}/${c.repo}/contents/${dir}/${name}`, { method: "PUT", body: JSON.stringify({ message: `Sync ${device()}: ${name}`, content: b64enc(body), ...(shas[name] || remote[name] ? { sha: shas[name] || remote[name] } : {}) }) });
            shas[name] = res.content.sha; pushed++; break;
          } catch (e) {
            if (!(e.status === 409 || e.status === 422) || attempt === 2) throw e;
            // Otro dispositivo subió antes: se baja su versión (API de blobs, válida también para archivos > 1 MB), se fusiona y se reintenta.
            const cur = await gh(c, `/repos/${c.owner}/${c.repo}/contents/${dir}/${name}`, { allow404: true });
            if (cur) { const blob = await gh(c, `/repos/${c.owner}/${c.repo}/git/blobs/${cur.sha}`); const data = JSON.parse(b64dec(blob.content || "") || "{}"); pulled += (await merge(name, data.records || [])).pulled; shas[name] = cur.sha; } else delete shas[name];
          }
        }
        } catch (e) { setDirty([...dirtyList(), name]); throw e; }
      }
      const nc = { ...getCfg(), shas, ultima: Date.now(), error: null }; setCfg(nc);
      emit({ fase: "ok", t: Date.now(), pulled, pushed });
      return { pulled, pushed };
    } catch (e) {
      const nc = { ...getCfg(), shas, error: e.message }; setCfg(nc); emit({ fase: "error", t: Date.now(), error: e.message });
      throw e;
    } finally { running = null; }
  })();
  return running;
}

// Tras vincular: todo lo local queda pendiente de subir (la fusión evita duplicados).
export async function markAllDirty() {
  const names = new Set();
  for (const s of Object.keys(STORES)) for (const r of await db.all(s)) { const n = shardOf(s, r); if (n) names.add(n); }
  setDirty([...names, ...dirtyList()]);
}

// Código de vinculación (para pasar la configuración al otro dispositivo con un QR o copiando el texto).
export const pairCode = (c) => "gt1." + btoa(JSON.stringify({ o: c.owner, r: c.repo, t: c.token })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export function parsePair(code) {
  const m = String(code || "").trim().match(/^gt1\.([A-Za-z0-9_-]+)$/); if (!m) return null;
  try { const j = JSON.parse(atob(m[1].replace(/-/g, "+").replace(/_/g, "/"))); return j.o && j.r && j.t ? { owner: j.o, repo: j.r, token: j.t } : null; } catch (e) { return null; }
}
// Plantilla de token de grano fino prellenada (el usuario elige el repositorio y confirma en GitHub).
export const tokenUrl = () => "https://github.com/settings/personal-access-tokens/new?name=Gym+Tracker+sync&description=Sincroniza+Gym+Tracker+entre+m%C3%B3vil+y+ordenador&expires_in=366&contents=write";
