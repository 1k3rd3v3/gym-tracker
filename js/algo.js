// Motor de entrenamiento v2 · funciones puras (sin DOM), probadas en Node.
//
// 1. Fuerza: filtro de Kalman por ejercicio (nivel + tendencia) sobre el 1RM estimado de cada sesión.
//    El ruido de medida crece con las repeticiones y el RIR (el RIR se estima peor lejos del fallo).
// 2. Carga: % del 1RM según la tabla RIR/RPE (Tuchscherer) para «reps + RIR», redondeado a tus mancuernas.
// 3. Serie a serie: cada serie actualiza el filtro (corrigiendo la fatiga acumulada) y fija la siguiente carga.
// 4. Volumen: mesociclos autorregulados. Cada semana, por músculo: si progresa, +10 % de series; si cae, −10 %.
//    Descarga cuando 2+ músculos retroceden, cuando cae el press o al llegar al máximo de semanas.
// 5. Objetivo: proyección con rendimientos decrecientes y probabilidad de llegar a la fecha.
import { LIB, PLAN_12, GRUPOS, BANCA, PCT, VOL } from "./data.js";

// ── Fechas (YYYY-MM-DD, hora local) ──
const pad = (n) => String(n).padStart(2, "0");
export const iso = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
export const parse = (s) => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d); };
export const todayIso = () => iso(new Date());
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
export const dow = (s) => { const w = parse(s).getDay(); return w === 0 ? 7 : w; };
export const monday = (s) => addDays(s, 1 - dow(s));
export const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const es1 = (x) => Number(x).toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

// ── Intensidad ──
// % del 1RM para n = reps + RIR (interpolado; más allá de 12 se extiende Epley ajustado a la tabla).
export function pct(n) {
  n = Math.max(1, Number(n) || 1);
  if (n <= 12) { const i = Math.floor(n), f = n - i; const a = PCT[i - 1], b = PCT[Math.min(i, 11)]; return (a + (b - a) * f) / 100; }
  return (0.952 / (1 + n / 30));
}
export const e1rm = (kg, reps, rir = 0) => kg / pct((Number(reps) || 0) + (Number(rir) || 0));
export const loadFor = (oneRm, reps, rir = 0) => oneRm * pct(reps + rir);

// Mancuernas disponibles: lista propia («2,4,6,…,40,45,50») o rango con salto fijo.
export function dbList(cfg) {
  const own = String(cfg.mancuernas || "").split(/[,;\s]+/).map((x) => Number(x.replace(",", "."))).filter((x) => x > 0);
  if (own.length >= 2) return [...new Set(own)].sort((a, b) => a - b);
  const out = []; const inc = Number(cfg.inc) || 2; for (let k = Number(cfg.minDb) || inc; k <= (Number(cfg.maxDb) || 50) + 1e-9; k += inc) out.push(Math.round(k * 100) / 100);
  return out;
}
// La mancuerna disponible más pesada que no pase del objetivo (+2 % de tolerancia).
export function roundDb(kg, cfg, tol = 0.02) {
  const L = dbList(cfg); if (!L.length || !(kg > 0)) return null;
  let best = L[0]; for (const v of L) if (v <= kg * (1 + tol)) best = v;
  return best;
}
export const stepDb = (kg, cfg, dir) => { const L = dbList(cfg); const i = L.findIndex((v) => v >= kg - 1e-9); const j = clamp((i < 0 ? L.length - 1 : i) + dir, 0, L.length - 1); return L[j]; };

export const libInfo = (name, extra = []) => LIB.concat(extra).find((e) => e[0] === name);
export const mult = (name, extra) => (libInfo(name, extra) || [])[5] || 2;

// ── Series registradas ──
export function flatSets(sesiones, extra = []) {
  const out = [];
  for (const s of sesiones) for (const st of s.sets || []) (st.series || []).forEach((x, i) => {
    if (!(x.reps > 0) || !(x.kg > 0)) return;
    const rir = x.rir ?? 2;
    out.push({ fecha: s.fecha, dia: s.dia, ex: st.ex, kg: x.kg, reps: x.reps, rir, n: i + 1, e: e1rm(x.kg, x.reps, rir), vol: x.kg * x.reps * mult(st.ex, extra), deload: !!s.deload });
  });
  return out.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.n - b.n));
}
// Observación por sesión: mejor 1RM estimado corrigiendo la fatiga de series posteriores (2 % por serie).
export function sessionObs(ex, sets) {
  const m = new Map();
  for (const s of sets) {
    if (s.ex !== ex) continue;
    const z = s.e / (1 - 0.02 * (s.n - 1));
    const o = m.get(s.fecha) || { fecha: s.fecha, z: 0, reps: 0, rir: 0, kg: 0, kgReps: 0, vol: 0, n: 0, best: null };
    if (z > o.z) { o.z = z; o.reps = s.reps; o.rir = s.rir; o.best = s; }
    if (s.kg > o.kg || (s.kg === o.kg && s.reps > o.kgReps)) { o.kg = s.kg; o.kgReps = s.reps; }
    o.vol += s.vol; o.n++; m.set(s.fecha, o);
  }
  return [...m.values()].sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
}
// Ruido relativo de una estimación según reps hasta el fallo (más reps o más RIR = menos fiable).
export const obsNoise = (reps, rir) => 0.02 + 0.004 * Math.max(0, reps + rir - 3) + (rir >= 4 ? 0.01 : 0);

// ── Filtro de Kalman (nivel + tendencia amortiguada) ──
const TAU_V = 12; // semanas: la tendencia se amortigua si no hay datos nuevos
function kfPredict(st, dtW) {
  if (dtW <= 0) return st;
  const [L, V] = st.x; const damp = Math.exp(-dtW / TAU_V);
  const detr = dtW > 3 ? 1 - 0.005 * (dtW - 3) : 1; // desentrenamiento suave tras 3 semanas sin hacerlo
  const x = [(L + V * TAU_V * (1 - damp)) * detr, V * damp];
  const a = TAU_V * (1 - damp); const P = st.P;
  // F = [[1, a],[0, damp]]
  let p00 = P[0][0] + a * (P[1][0] + P[0][1]) + a * a * P[1][1], p01 = damp * (P[0][1] + a * P[1][1]), p11 = damp * damp * P[1][1];
  const qL = Math.pow(0.003 * L, 2) * dtW, qV = Math.pow(0.002 * L, 2) * dtW;
  p00 += qL; p11 += qV;
  return { x, P: [[p00, p01], [p01, p11]], fecha: st.fecha };
}
function kfUpdate(st, z, r) {
  const P = st.P; const S = P[0][0] + r; const K0 = P[0][0] / S, K1 = P[1][0] / S; const y = z - st.x[0];
  const x = [st.x[0] + K0 * y, st.x[1] + K1 * y];
  const P2 = [[(1 - K0) * P[0][0], (1 - K0) * P[0][1]], [P[1][0] - K1 * P[0][0], P[1][1] - K1 * P[0][1]]];
  return { x, P: P2, fecha: st.fecha };
}
export function kalman(ex, sets, hoy, seed) {
  let obs = sessionObs(ex, sets.filter((s) => s.fecha <= hoy));
  if (!obs.length && seed && seed.kg > 0) obs = [{ fecha: hoy, z: e1rm(seed.kg, seed.reps || 1, 0), reps: seed.reps || 1, rir: 0, seed: true }];
  if (!obs.length) return null;
  const z0 = obs[0].z;
  let st = { x: [z0, 0.003 * z0], P: [[Math.pow(0.06 * z0, 2), 0], [0, Math.pow(0.01 * z0, 2)]], fecha: obs[0].fecha };
  const series = [];
  obs.forEach((o, i) => {
    if (i > 0) { st = kfPredict(st, daysBetween(st.fecha, o.fecha) / 7); st.fecha = o.fecha; }
    st = kfUpdate(st, o.z, Math.pow(obsNoise(o.reps, o.rir) * st.x[0], 2));
    series.push({ fecha: o.fecha, level: st.x[0], sd: Math.sqrt(st.P[0][0]), trend: st.x[1], z: o.z, obs: o });
  });
  const now = kfPredict(st, Math.max(0, daysBetween(st.fecha, hoy) / 7));
  return { level: now.x[0], sd: Math.sqrt(now.P[0][0]), trend: now.x[1], trendSd: Math.sqrt(now.P[1][1]), cov: now.P[0][1], series, n: obs.length, last: obs[obs.length - 1], state: { ...now, fecha: hoy } };
}
// Estado del filtro tal como estaba al final de una fecha (para decisiones semanales).
export function kalmanAt(k, fecha) {
  if (!k) return null; const prev = k.series.filter((s) => s.fecha <= fecha); if (!prev.length) return null;
  const p = prev[prev.length - 1]; return { level: p.level, trend: p.trend, sd: p.sd, fecha: p.fecha, n: prev.length };
}

// ── Disposición del día ──
export function readiness(r) {
  if (!r) return { mult: 1, score: 0, label: "Normal" };
  const s = (r.sueno || 0) + (r.energia || 0) + (r.agujetas || 0);
  const m = clamp(1 + 0.015 * s, 0.95, 1.04);
  return { mult: m, score: s, label: s <= -2 ? "Baja · carga −" + Math.round((1 - m) * 100) + " %" : s >= 2 ? "Alta · carga +" + Math.round((m - 1) * 100) + " %" : "Normal" };
}
export const targetReps = (rmin, rmax) => rmin + Math.floor((rmax - rmin) / 3);

// ── Mesociclo y volumen autorregulado ──
export function mesoState(sets, cfg, days, hoy, extra = [], cache = {}) {
  const start = monday(cfg.mesoInicio || cfg.inicio || hoy);
  const thisW = monday(hoy);
  const groups = new Set(); const exByGroup = {};
  (days || []).forEach((d) => (d.rows || []).forEach((r) => { const i = libInfo(r.ex, extra); if (!i) return; groups.add(i[1]); (exByGroup[i[1]] ||= new Set()).add(r.ex); }));
  const kf = (ex) => (cache[ex] ||= kalman(ex, sets, hoy));
  let mult = Object.fromEntries([...groups].map((g) => [g, 1]));
  const base = plannedSets(days, extra, null);
  const cap = (g) => Math.max(1, Math.min(1.4, VOL.max / Math.max(1, base[g] || 1)));
  let mesoStart = start, deloadWeek = null; const log = [];
  for (let w = start; w < thisW; w = addDays(w, 7)) {
    const fin = addDays(w, 6);
    if (deloadWeek === w || (cfg.descargaManual && monday(cfg.descargaManual) === w) || (cfg.descargaPrevista && monday(cfg.descargaPrevista) === w)) { log.push({ semana: w, tipo: "descarga", texto: "Semana de descarga hecha: empieza un mesociclo nuevo." }); mult = Object.fromEntries([...groups].map((g) => [g, 1])); mesoStart = addDays(w, 7); deloadWeek = null; continue; }
    const status = {}; let down = 0;
    for (const g of groups) {
      const trends = [...exByGroup[g]].map((ex) => { const a = kalmanAt(kf(ex), fin), b = kalmanAt(kf(ex), addDays(w, -1)); return a && b && a.fecha >= w ? (a.level - b.level) / b.level * 100 : null; }).filter((x) => x != null);
      if (!trends.length) continue;
      const t = trends.reduce((x, y) => x + y, 0) / trends.length;
      status[g] = t > 0.25 ? "sube" : t < -0.75 ? "baja" : "igual";
      if (status[g] === "sube") mult[g] = Math.min(cap(g), mult[g] + 0.1);
      if (status[g] === "baja") { mult[g] = Math.max(0.7, mult[g] - 0.1); down++; }
    }
    const benchDown = status["Pecho"] === "baja";
    const semanasMeso = Math.round(daysBetween(mesoStart, fin) / 7) + 1;
    const motivo = down >= 2 ? `${down} músculos retroceden` : benchDown && semanasMeso >= 3 ? "el press de banca retrocede" : semanasMeso >= (cfg.mesoMax || 6) ? `${semanasMeso} semanas de mesociclo` : null;
    log.push({ semana: w, tipo: "semana", status: { ...status }, mult: { ...mult } });
    if (motivo) { deloadWeek = addDays(w, 7); log.push({ semana: deloadWeek, tipo: "aviso", texto: "Descarga programada: " + motivo + "." }); }
  }
  const forced = !!(cfg.descargaManual && monday(cfg.descargaManual) === thisW);
  const predicted = !!(cfg.descargaPrevista && monday(cfg.descargaPrevista) === thisW);
  const deload = deloadWeek === thisW || forced || predicted;
  const semana = Math.round(daysBetween(mesoStart, thisW) / 7) + 1;
  const last = [...log].reverse().find((l) => l.tipo === "semana");
  return { inicio: mesoStart, semana, deload, motivo: forced ? "la pediste tú" : predicted && deloadWeek !== thisW ? (cfg.descargaPrevistaMotivo || "el predictor anticipa una meseta") : deload ? ((log.find((l) => l.semana === thisW && l.tipo === "aviso") || {}).texto || "").replace("Descarga programada: ", "").replace(/\.$/, "") : null, mult, status: last ? last.status : {}, log };
}

// ── Plan de 12 semanas del press ──
export function planWeek(hoy, cfg) {
  const ini = monday(cfg.planInicio || cfg.inicio || hoy);
  const n = Math.max(0, Math.floor(daysBetween(ini, monday(hoy)) / 7));
  const idx = n % 12;
  return { n: n + 1, idx, semana: idx + 1, bloque: Math.floor(n / 12) + 1, fase: PLAN_12[idx][0], lunes: addDays(ini, n * 7) };
}

// ── Prescripción de una fila de la rutina ──
export function prescribe(row, ctx) {
  const { sets, hoy, cfg, readinessMult = 1, extra = [], meso, kcache = {} } = ctx;
  const info = libInfo(row.ex, extra);
  const model = row.prog || (row.plan ? "plan" : "auto");
  let series = Number(row.series) || 3, rmin = Number(row.rmin) || 8, rmax = Number(row.rmax) || 12, rir = Number(row.rir ?? 1), fase = null, nota = "";
  if (model === "plan") { const p = PLAN_12[planWeek(hoy, cfg).idx]; fase = p[0]; series = p[1]; rmin = p[2]; rmax = p[3]; rir = p[4]; nota = p[5]; }
  else if (meso && meso.deload) { series = Math.max(1, Math.round(series / 2)); rir += 2; fase = "Descarga"; }
  else if (meso && info && meso.mult[info[1]] && meso.mult[info[1]] !== 1) { series = Math.max(1, Math.round(series * meso.mult[info[1]])); }
  const tgt = targetReps(rmin, rmax);
  const k = kcache[row.ex] !== undefined ? kcache[row.ex] : (kcache[row.ex] = kalman(row.ex, sets, hoy, (cfg.semillas || {})[row.ex]));
  const prev = sessionObs(row.ex, sets.filter((s) => s.fecha < hoy));
  const lastObs = prev.length ? prev[prev.length - 1] : null;
  const lastSets = lastObs ? sets.filter((s) => s.ex === row.ex && s.fecha === lastObs.fecha) : [];
  const last = lastObs ? { fecha: lastObs.fecha, kg: Math.max(...lastSets.map((s) => s.kg)), reps: lastSets.map((s) => s.reps), rir: lastSets.map((s) => s.rir) } : null;
  let kg = null, motivo = "";
  if (model === "doble" && last && !(meso && meso.deload)) {
    const hit = last.reps.length >= series && last.reps.slice(0, series).every((r) => r >= rmax);
    const miss = last.reps.some((r) => r < rmin);
    kg = hit ? stepDb(last.kg, cfg, 1) : miss ? stepDb(last.kg, cfg, -1) : last.kg;
    motivo = hit ? "Llegaste al máximo de reps en todas las series: sube peso." : miss ? "Quedaste por debajo del mínimo: baja un escalón." : "Mantén el peso e intenta sumar reps.";
  } else if (k) {
    kg = roundDb(loadFor(k.level, tgt, rir) * readinessMult, cfg);
    motivo = `1RM estimado ${es1(k.level)} kg (±${es1(1.64 * k.sd)}) · ${tgt} reps a RIR ${rir} = ${Math.round(pct(tgt + rir) * 100)} %`;
  }
  return { ex: row.ex, model, series, rmin, rmax, rir, tgt, kg, fase, nota, motivo, info, rest: row.restS || restSeconds(row.rest), k, last, oneRm: k ? k.level : null };
}

// Siguiente serie: actualiza el filtro con la serie hecha (sin la fatiga) y recalcula con la fatiga de la siguiente.
export function nextSetLoad(p, done, cfg) {
  if (!done.length) return p.kg;
  const s = done[done.length - 1]; const n = done.length;
  const z = e1rm(s.kg, s.reps, s.rir) / (1 - 0.02 * (n - 1));
  // Al prior histórico se le suma la variación normal de un día a otro (~4 %): hoy puedes estar mejor o peor.
  let L = p.oneRm ? p.oneRm * (p.readiness || 1) : z, P = (p.k ? Math.pow(p.k.sd, 2) : Math.pow(0.08 * z, 2)) + Math.pow(0.04 * L, 2);
  for (const [i, d] of done.entries()) { const zi = e1rm(d.kg, d.reps, d.rir) / (1 - 0.02 * i); const R = Math.pow(obsNoise(d.reps, d.rir) * L, 2); const K = P / (P + R); L = L + K * (zi - L); P = (1 - K) * P; }
  const ideal = loadFor(L, p.tgt, p.rir) * (1 - 0.02 * n);
  if (p.model === "doble") { if (s.reps < p.rmin - 1 || s.rir === 0 && s.reps < p.rmin) return stepDb(s.kg, cfg, -1); return s.kg; }
  const cand = roundDb(ideal, cfg);
  // Evita bailes de un escalón: solo cambia si el ideal se aleja al menos un 40 % de un escalón de la carga actual.
  const step = Math.abs(stepDb(s.kg, cfg, ideal > s.kg ? 1 : -1) - s.kg) || 2;
  if (Math.abs(ideal - s.kg) < 0.4 * step) return s.kg;
  return cand !== s.kg ? cand : stepDb(s.kg, cfg, ideal > s.kg ? 1 : -1);
}
export function warmups(workKg, reps, cfg, compuesto = true) {
  if (!workKg || !compuesto) return [];
  const steps = reps <= 6 ? [[0.45, 8], [0.65, 4], [0.8, 2], [0.9, 1]] : [[0.5, 8], [0.75, 3]];
  const out = []; const seen = new Set();
  for (const [p, r] of steps) { const kg = roundDb(workKg * p, cfg, 0.05); if (!kg || kg >= workKg || seen.has(kg)) continue; seen.add(kg); out.push({ kg, reps: r, pct: Math.round(p * 100) }); }
  return out;
}
export function restSeconds(txt) {
  if (typeof txt === "number") return txt;
  const s = String(txt || "").toLowerCase(); const nums = (s.match(/\d+(?:[.,]\d+)?/g) || []).map((x) => Number(x.replace(",", ".")));
  if (!nums.length) return 90; const v = Math.max(...nums); return s.includes("min") ? Math.round(v * 60) : Math.round(v);
}

// ── Objetivo 100 kg ──
// Ganancia futura con rendimientos decrecientes: g(t) = V·τ·(1 − e^(−t/τ)), τ = 26 semanas.
const TAU_G = 26;
const gain = (V, t) => V * TAU_G * (1 - Math.exp(-t / TAU_G));
const normCdf = (x) => 0.5 * (1 + Math.tanh(0.7978845608 * (x + 0.044715 * x * x * x)));
export function benchProjection(sets, cfg, hoy) {
  const k = kalman(BANCA, sets, hoy, (cfg.semillas || {})[BANCA]);
  const f = 2 * cfg.factor; const goal = cfg.objetivoBarra; const G = goal / f;
  const out = { k, cur: k ? k.level * f : null, curSd: k ? k.sd * f : null, goal, rate: k ? k.trend * f : null, rateSd: k ? k.trendSd * f : null, eta: null, etaMin: null, etaMax: null, prob: null, fan: [], history: k ? k.series.map((s) => ({ fecha: s.fecha, v: s.level * f, sd: s.sd * f, z: s.z * f })) : [] };
  if (!k) return out;
  const when = (V) => { if (k.level >= G) return 0; for (let t = 1; t <= 156; t++) if (k.level + gain(V, t) >= G) return t; return null; };
  const t0 = when(k.trend), tFast = when(k.trend + k.trendSd), tSlow = when(k.trend - k.trendSd);
  if (t0 != null) out.eta = addDays(monday(hoy), t0 * 7);
  if (tFast != null) out.etaMin = addDays(monday(hoy), tFast * 7);
  if (tSlow != null) out.etaMax = addDays(monday(hoy), tSlow * 7);
  for (let t = 0; t <= Math.min(52, (t0 || 26) + 4); t += 1) {
    const a = TAU_G * (1 - Math.exp(-t / TAU_G)); const m = k.level + k.trend * a; const sd = Math.sqrt(k.sd ** 2 + a * a * k.trendSd ** 2 + 2 * a * k.cov + Math.pow(0.006 * k.level, 2) * t);
    out.fan.push({ fecha: addDays(monday(hoy), t * 7), v: m * f, lo: (m - 1.28 * sd) * f, hi: (m + 1.28 * sd) * f });
  }
  if (cfg.fechaObjetivo) {
    const T = Math.max(0, daysBetween(hoy, cfg.fechaObjetivo) / 7); const a = TAU_G * (1 - Math.exp(-T / TAU_G));
    const m = k.level + k.trend * a, sd = Math.sqrt(k.sd ** 2 + a * a * k.trendSd ** 2 + 2 * a * k.cov + Math.pow(0.006 * k.level, 2) * T);
    out.prob = clamp(1 - normCdf((G - m) / sd), 0, 1);
    out.needed = T > 0 && k.level < G ? ((G - k.level) * f) / T : null;
  }
  return out;
}

// ── Estancamiento ──
export function plateau(ex, sets, hoy, extra = []) {
  const k = kalman(ex, sets, hoy); const obs = sessionObs(ex, sets.filter((s) => s.fecha <= hoy && s.fecha >= addDays(hoy, -56)));
  const weeks = new Set(obs.map((o) => monday(o.fecha))).size;
  if (!k || weeks < 4) return { status: "datos", text: "Necesito 4 semanas de datos para valorar tu progreso." };
  const before = kalmanAt(k, addDays(hoy, -28));
  const d4 = before ? ((k.level - before.level) / before.level) * 100 : 0;
  const recent = obs.filter((o) => o.fecha >= addDays(hoy, -21)).map((o) => o.z), older = obs.filter((o) => o.fecha < addDays(hoy, -21)).map((o) => o.z);
  const newBest = recent.length && older.length ? Math.max(...recent) > Math.max(...older) * 1.01 : true;
  const r = d4 / 4;
  const info = libInfo(ex, extra) || [];
  const alt = LIB.concat(extra).filter((e) => e[0] !== ex && e[1] === info[1] && e[3] === info[3]).sort((a, b) => b[8] - a[8] || b[7] - a[7]).slice(0, 2).map((e) => e[0]);
  const reps = Number(String(info[6] || "8").split("-")[0]);
  if (d4 < -2) return { status: "baja", pct: r, text: `Tu fuerza cae un ${es1(Math.abs(d4))} % en 4 semanas.`, tips: ["Haz una descarga: mitad de series y 2 reps más en reserva durante una semana.", "Revisa sueño (7-9 h) y proteína (1,6-2,2 g/kg al día)."] };
  if (d4 < 1 && !newBest) return { status: "estancado", pct: r, text: "Estancado: sin récord en 3 semanas y menos de un 1 % de mejora en 4.", tips: [reps <= 6 ? "Cambia a 10-15 reps durante 4 semanas." : "Pasa a 5-8 reps con más carga durante 4 semanas.", alt.length ? "O cambia de variante: " + alt.join(" o ") + "." : "Añade una serie semanal a este músculo."], alt };
  return { status: "sube", pct: r, text: `Últimas 4 semanas: ${d4 >= 0 ? "+" : "−"}${es1(Math.abs(d4))} % de fuerza estimada. Sigue así.` };
}

// ── Volumen ──
export function muscleSets(sets, desde, hasta, extra = []) {
  const out = Object.fromEntries(GRUPOS.map((g) => [g, 0]));
  for (const s of sets) {
    if (s.fecha < desde || s.fecha > hasta || s.rir > 4) continue;
    const info = libInfo(s.ex, extra); if (!info) continue;
    if (out[info[1]] != null) out[info[1]] += 1;
    String(info[2] || "").split(",").map((x) => x.trim()).filter(Boolean).forEach((g) => { if (out[g] != null) out[g] += 0.5; });
  }
  return out;
}
export function plannedSets(days, extra = [], meso) {
  const out = Object.fromEntries(GRUPOS.map((g) => [g, 0]));
  for (const d of days || []) for (const r of d.rows || []) {
    const info = libInfo(r.ex, extra); if (!info) continue;
    const m = meso && meso.mult[info[1]] ? meso.mult[info[1]] : 1;
    const n = (Number(r.series) || 0) * (Number(d.veces) || 1) * (meso && meso.deload ? 0.5 : m);
    if (out[info[1]] != null) out[info[1]] += n;
    String(info[2] || "").split(",").map((x) => x.trim()).filter(Boolean).forEach((g) => { if (out[g] != null) out[g] += 0.5 * n; });
  }
  return out;
}
export const volZone = (n) => (n < VOL.min ? "bajo" : n > VOL.max ? "alto" : "optimo");

// Etiquetas de superserie (A1, A2…) a partir de «unida a la anterior».
export function blockLabels(rows) {
  const out = []; let g = -1, k = 0;
  rows.forEach((r, i) => { const linked = r.link || (rows[i + 1] && rows[i + 1].link); if (r.link && i > 0) { k++; out.push(String.fromCharCode(65 + g) + k); } else if (linked) { g++; k = 1; out.push(String.fromCharCode(65 + g) + k); } else out.push(String(i + 1)); });
  return out;
}

// ── Cuerpo ──
export function weightTrend(cuerpo) {
  const pts = cuerpo.filter((c) => c.peso > 0).sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  let t = null, prev = null; const out = [];
  for (const c of pts) { if (t == null) t = c.peso; else { const a = 1 - Math.exp(-Math.max(1, daysBetween(prev, c.fecha)) / 7); t = t + a * (c.peso - t); } prev = c.fecha; out.push({ fecha: c.fecha, peso: c.peso, trend: t }); }
  return out;
}
export function weightRate(trend) {
  if (trend.length < 2) return null;
  const last = trend[trend.length - 1]; const ref = [...trend].reverse().find((p) => daysBetween(p.fecha, last.fecha) >= 14) || trend[0];
  const dd = daysBetween(ref.fecha, last.fecha); if (dd < 7) return null;
  const kgWk = ((last.trend - ref.trend) / dd) * 7; const pc = (kgWk / last.trend) * 100;
  const advice = pc < 0.1 ? "Subes muy despacio para ganar músculo: añade unas 150-200 kcal al día." : pc > 0.6 ? "Subes rápido: probablemente ganas más grasa de la necesaria. Quita unas 150 kcal al día." : "Ritmo ideal para ganar músculo: entre el 0,1 y el 0,6 % del peso por semana.";
  return { kgWk, pct: pc, advice };
}
export function ffmi(peso, grasa, altura) { if (!(peso > 0) || grasa == null || grasa === "" || !(altura > 0)) return null; const lean = peso * (1 - grasa / 100); return lean / (altura * altura) + 6.1 * (1.8 - altura); }

// ── Asistencia ──
export function plannedDays(desde, hasta, cfg) { const dias = new Set(cfg.dias || []); const ini = cfg.inicio && cfg.inicio > desde ? cfg.inicio : desde; let n = 0; for (let d = ini; d <= hasta; d = addDays(d, 1)) if (dias.has(dow(d))) n++; return n; }
export function streaks(fechas, cfg, hoy) {
  const dps = cfg.dps || 4; if (!fechas.length) return { cur: 0, best: 0 };
  const byWeek = new Map(); fechas.forEach((f) => { const w = monday(f); byWeek.set(w, (byWeek.get(w) || 0) + 1); });
  const thisW = monday(hoy); let w = monday(fechas[0]); let run = 0, best = 0;
  while (w <= thisW) { const n = byWeek.get(w) || 0; if (n >= dps) { run++; best = Math.max(best, run); } else if (w !== thisW) run = 0; w = addDays(w, 7); }
  return { cur: run, best };
}
export function nextDayIndex(days, sesiones) { if (!days.length) return 0; const last = sesiones[sesiones.length - 1]; const i = last ? days.findIndex((d) => d.name === last.dia) : -1; return i < 0 ? 0 : (i + 1) % days.length; }
