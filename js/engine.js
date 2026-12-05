// Fachada del motor para la interfaz: une los modelos puros (science/*) con el estado de la app y cachea.
import { S, sets, kf, days, hoy, saveMeta, BENCH } from "./core.js";
import * as A from "./algo.js";
import { db } from "./db.js";
import { buildEvents, fatigueAt, adjustForFatigue, DEFAULT_CAL, calibrate, readinessScore, topFatigue, hoursUntil } from "./science/fatigue.js";
import { predictPlateau, mainLifts, plateauPlan } from "./science/plateau.js";
import { accumulate, setCurve, analyze } from "./science/curves.js";
import { personalize, loadVelocity, velocityReadiness, afterSet } from "./science/vbt.js";
import { profile } from "./science/profiles.js";
import { learn } from "./vision/classify.js";

export const cal = () => ({ ...DEFAULT_CAL, ...(S.fatCal || {}) });
export const events = () => (S._ev ||= buildEvents(S.sesiones, S.extra));
export function fatigue(tMs = Date.now()) {
  const key = Math.floor(tMs / 60000); if (S._fat && S._fat.key === key) return S._fat.f;
  const f = fatigueAt(events(), tMs, cal()); S._fat = { key, f }; return f;
}
export const fatigueTop = (f = fatigue()) => topFatigue(f);
export const recoveryHours = (pick, thr = 50) => hoursUntil(events(), Date.now(), cal(), pick, thr);

// Predictor de mesetas para los ejercicios principales (cacheado hasta que cambien los datos).
export function plateau() {
  if (S._plat) return S._plat;
  const ds = days(); const lifts = mainLifts(ds, sets(), hoy(), S.extra, 4);
  if (!lifts.includes(BENCH) && sets().some((s) => s.ex === BENCH)) lifts.unshift(BENCH);
  const ev = events(); const nowMs = Date.now();
  const sncWeek = [0, 1, 2, 3, 4, 5, 6].map((d) => fatigueAt(ev, nowMs - d * 864e5, cal()).snc); const fat7 = sncWeek.reduce((a, b) => a + b, 0) / 7;
  const res = lifts.slice(0, 5).map((ex) => predictPlateau(ex, { sets: sets(), hoy: hoy(), k: kf(ex), events: ev, extra: S.extra, fat7, nowMs }));
  S._plat = { ...plateauPlan(res, BENCH), fat7 };
  return S._plat;
}
// Programa la descarga que pide el predictor (una sola vez por semana prevista; respeta cancelaciones).
export async function scheduleDeload() {
  const p = plateau(); const d = p.deload; const cur = S.meta.descargaPrevista;
  if (!d || d.tentativa || d.lunes <= hoy()) return false;
  if (cur && cur.lunes >= A.monday(hoy()) && cur.lunes <= d.lunes) return false; // ya hay una igual o antes
  if (S.meta.descargaCancelada === d.lunes) return false;
  await saveMeta({ descargaPrevista: { lunes: d.lunes, motivo: d.motivo, por: d.por, creada: hoy() } });
  return true;
}
export async function cancelDeload() { const d = S.meta.descargaPrevista; if (d) await saveMeta({ descargaCancelada: d.lunes }); }

// Sesión de hoy ajustada a la fatiga por tejido.
export function adjustRows(pres) {
  const f = fatigue(); const out = adjustForFatigue(pres.map((p) => ({ ...p })), f, S.extra);
  return out.map((r) => { if (r.kgMult && r.kgMult !== 1 && r.kg) r.kg = A.roundDb(r.kg * r.kgMult, S.cfg); if (r.repsExtra) { r.rmin += r.repsExtra; r.rmax += r.repsExtra; r.tgt = A.targetReps(r.rmin, r.rmax); } return r; });
}
export function sessionReadiness(pres) {
  const grupos = [...new Set(pres.map((p) => profile(p.ex, S.extra).grupo).filter(Boolean))];
  return readinessScore(fatigue(), grupos);
}

// Diario (check-in) y calibración del modelo de fatiga.
export async function saveCheckin(c) {
  const rec = { fecha: hoy(), ...c, t: Date.now() };
  await db.put("diario", rec);
  const nc = calibrate(cal(), c, fatigue()); S.fatCal = nc; await db.setKv("fatigaCal", nc);
  S.diario = [...S.diario.filter((d) => d.fecha !== rec.fecha), rec]; S._fat = null;
  return nc;
}

// VBT y curvas por ejercicio.
export const vbtOf = (ex) => (S.vbt || {})[ex] || null;
export const lvOf = (ex) => { const v = vbtOf(ex); return v ? loadVelocity(v.lv) : null; };
export async function recordVision(ex, setRes, kgUsed, rirLogged, manualRegion = null) {
  const p = profile(ex, S.extra);
  if (setRes && setRes.reps && setRes.reps.length) { S.vbt = { ...S.vbt, [ex]: personalize(vbtOf(ex) || undefined, setRes, kgUsed, rirLogged) }; await db.setKv("vbt", S.vbt); }
  const sc = setRes && setRes.reps && setRes.reps.length ? setCurve(setRes.reps, p.demanda) : null;
  if (sc || manualRegion) { S.curvas = { ...S.curvas, [ex]: accumulate(S.curvas[ex], sc, manualRegion) }; await db.setKv("curvas", S.curvas); }
}
// Modelo personal del detector de ejercicios: cada serie con cámara que registras enseña cómo haces ese ejercicio.
export async function learnVision(F, pattern) {
  if (!F || !pattern) return; const v = S.vision || {}; S.vision = { ...v, modelo: learn(v.modelo || {}, F, pattern), n: (v.n || 0) + 1 }; await db.setKv("vision", S.vision);
}
export const curveOf = (ex) => analyze(ex, (S.curvas || {})[ex], S.extra);
export const readinessFromVel = (ex, kg, vBest) => velocityReadiness(lvOf(ex), kg, vBest);
export const vbtAfter = afterSet;
