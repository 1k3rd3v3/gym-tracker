// Base de datos en memoria con la misma interfaz que js/db.js, persistida en un JSON por dispositivo.
import fs from "node:fs";
const FILE = process.env.GT_DEV_FILE;
const load = () => { try { return JSON.parse(fs.readFileSync(FILE, "utf8")); } catch { return { stores: { kv: {}, sesiones: {}, cuerpo: {}, diario: {} }, ls: {} }; } };
const S = load(); const save = () => fs.writeFileSync(FILE, JSON.stringify(S));
globalThis.localStorage = { getItem: (k) => (k in S.ls ? S.ls[k] : null), setItem: (k, v) => { S.ls[k] = String(v); save(); }, removeItem: (k) => { delete S.ls[k]; save(); } };
Object.defineProperty(globalThis, "navigator", { value: { onLine: true, userAgent: process.env.GT_UA || "Node" }, configurable: true });
export const STORES = { kv: "k", sesiones: "id", cuerpo: "fecha", diario: "fecha" };
const SYNC_KV = new Set(["config", "rutina", "biblioteca", "meta", "fatigaCal", "vbt", "curvas"]);
export function shardOf(store, rec) { if (store === "kv") return SYNC_KV.has(rec.k) ? "kv.json" : null; if (store === "sesiones") return `sesiones-${String(rec.fecha).slice(0, 7)}.json`; return `${store}.json`; }
export function dirtyList() { return JSON.parse(localStorage.getItem("gt-dirty") || "[]"); }
export function setDirty(l) { localStorage.setItem("gt-dirty", JSON.stringify([...new Set(l)])); }
const mark = (s, r) => { const n = shardOf(s, r); if (n) setDirty([...dirtyList(), n]); };
let clock = Number(process.env.GT_CLOCK || Date.now());
export const db = {
  async all(s) { return Object.values(S.stores[s]); },
  async get(s, k) { return S.stores[s][k]; },
  async put(s, o) { const r = { ...o, upd: ++clock }; delete r.del; S.stores[s][r[STORES[s]]] = r; save(); mark(s, r); return r; },
  async del(s, k) { const cur = S.stores[s][k]; const t = { [STORES[s]]: k, del: true, upd: ++clock }; if (s === "sesiones") t.fecha = cur.fecha; S.stores[s][k] = t; save(); mark(s, t); },
  async putRaw(s, list) { for (const r of list) S.stores[s][r[STORES[s]]] = r; save(); },
  dump() { return S.stores; },
};
