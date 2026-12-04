import { db } from "./mock-db.mjs";
import { setCfg, getCfg, syncNow, markAllDirty } from "../../js/sync.js";
const step = process.argv[2]; const dir = process.env.GT_DIR;
const ses = (id, fecha, kg) => ({ id, fecha, dia: "Empuje", sets: [{ ex: "Press banca plano con mancuernas", series: [{ kg, reps: 8, rir: 1 }] }] });
if (!getCfg()) setCfg({ owner: "1k3rd3v3", repo: "gym-tracker-data", token: process.env.GT_TOKEN, dir });
if (step === "A1") { await db.put("kv", { k: "config", v: { nombre: "A", dias: [1, 3, 5] } }); await db.put("sesiones", ses("s1", "2026-11-20", 30)); await db.put("sesiones", ses("s2", "2026-12-01", 32)); await db.put("cuerpo", { fecha: "2026-12-01", peso: 80 }); await markAllDirty(); }
if (step === "B2") { await db.put("kv", { k: "config", v: { nombre: "B", dias: [1, 3, 5] } }); await db.del("sesiones", "s1"); await db.put("sesiones", ses("s3", "2026-12-02", 33)); }
if (step === "A3") { await db.put("sesiones", ses("s4", "2026-12-03", 34)); }
const r = await syncNow();
const st = db.dump();
console.log(JSON.stringify({ step, r, kv: st.kv.config && st.kv.config.v && st.kv.config.v.nombre, ses: Object.values(st.sesiones).map((s) => s.id + (s.del ? "✝" : "")).sort().join(","), cuerpo: Object.keys(st.cuerpo).length }));
