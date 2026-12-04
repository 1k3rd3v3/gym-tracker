// Algoritmos de entrenamiento: funciones puras (sin DOM) para poder probarlas.
import { LIB, PLAN_12, GRUPOS, BANCA } from "./data.js";

// ── Fechas (cadenas YYYY-MM-DD, hora local) ──
const pad = (n) => String(n).padStart(2, "0");
export const iso = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
export const parse = (s) => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d); };
export const todayIso = () => iso(new Date());
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
export const dow = (s) => { const w = parse(s).getDay(); return w === 0 ? 7 : w; }; // 1 = lunes
export const monday = (s) => addDays(s, 1 - dow(s));
export const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const es1 = (x) => Number(x).toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

// ── Fuerza ──
// 1RM estimado (Epley) usando reps + RIR = reps «posibles». Se limita a 15 porque Epley sobreestima con muchas reps.
export const e1rm = (kg, reps, rir = 0) => kg * (1 + Math.min(15, (Number(reps) || 0) + (Number(rir) || 0)) / 30);
// Carga para hacer `reps` dejando `rir` en reserva, a partir de un 1RM.
export const loadFor = (oneRm, reps, rir = 0) => oneRm / (1 + Math.min(15, reps + rir) / 30);
export const roundDb = (kg, inc = 2, min = 2, max = 50, bias = 0.3) => clamp(Math.floor(kg / inc + bias) * inc, min, max);

export const libInfo = (name, extra = []) => LIB.concat(extra).find((e) => e[0] === name);
export const mult = (name, extra) => (libInfo(name, extra) || [])[5] || 2;

// Aplana las sesiones en series individuales.
export function flatSets(sesiones, extra = []) {
  const out = [];
  for (const s of sesiones) for (const st of s.sets || []) {
    (st.series || []).forEach((x, i) => {
      if (!(x.reps > 0) || !(x.kg > 0)) return;
      out.push({ fecha: s.fecha, dia: s.dia, ex: st.ex, kg: x.kg, reps: x.reps, rir: x.rir ?? 2, n: i + 1, e: e1rm(x.kg, x.reps, x.rir ?? 2), vol: x.kg * x.reps * mult(st.ex, extra) });
    });
  }
  return out.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
}
export function perSession(ex, sets) {
  const m = new Map();
  for (const s of sets) {
    if (s.ex !== ex) continue;
    const o = m.get(s.fecha) || { fecha: s.fecha, e: 0, kg: 0, kgReps: 0, vol: 0, best: null, n: 0 };
    if (s.e > o.e) { o.e = s.e; o.best = s; }
    if (s.kg > o.kg || (s.kg === o.kg && s.reps > o.kgReps)) { o.kg = s.kg; o.kgReps = s.reps; }
    o.vol += s.vol; o.n++;
    m.set(s.fecha, o);
  }
  return [...m.values()].sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
}
export function perWeek(ps) {
  const m = new Map();
  for (const p of ps) {
    const w = monday(p.fecha); const o = m.get(w);
    if (!o) { m.set(w, { ...p, fecha: w, last: p.fecha }); continue; }
    if (p.e > o.e) { o.e = p.e; o.best = p.best; }
    if (p.kg > o.kg || (p.kg === o.kg && p.kgReps > o.kgReps)) { o.kg = p.kg; o.kgReps = p.kgReps; }
    o.vol += p.vol; o.n += p.n; o.last = p.fecha;
  }
  return [...m.values()].sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
}

// 1RM «actual»: media exponencial de la mejor marca de cada semana (vida media 2 semanas, últimas 8).
// Si llevas más de 3 semanas sin hacerlo, se descuenta un 1 % por semana (desentrenamiento suave).
export function currentE1rm(ex, sets, hoy, seed) {
  const pw = perWeek(perSession(ex, sets.filter((s) => s.fecha <= hoy)));
  if (!pw.length) return seed && seed.kg ? e1rm(seed.kg, seed.reps || 1, 0) : null;
  const recent = pw.filter((w) => daysBetween(w.fecha, monday(hoy)) <= 56);
  const use = recent.length ? recent : [pw[pw.length - 1]];
  let num = 0, den = 0;
  for (const w of use) { const age = daysBetween(w.fecha, monday(hoy)) / 7; const wt = Math.pow(0.5, age / 2); num += w.e * wt; den += wt; }
  let est = Math.max(num / den, use[use.length - 1].e * 0.97);
  const sinceLast = daysBetween(pw[pw.length - 1].last, hoy) / 7;
  if (sinceLast > 3) est *= Math.pow(0.99, sinceLast - 3);
  return est;
}

// Disposición del día: sueño, energía y agujetas (−1 mal, 0 normal, +1 bien) → multiplicador de carga.
export function readiness(r) {
  if (!r) return { mult: 1, score: 0, label: "Normal" };
  const s = (r.sueno || 0) + (r.energia || 0) + (r.agujetas || 0);
  const m = clamp(1 + 0.015 * s, 0.95, 1.04);
  return { mult: m, score: s, label: s <= -2 ? "Baja: carga −" + Math.round((1 - m) * 100) + " %" : s >= 2 ? "Alta: carga +" + Math.round((m - 1) * 100) + " %" : "Normal" };
}

// Reps objetivo dentro del rango: el primer tercio (deja margen para progresar hasta el máximo).
export const targetReps = (rmin, rmax) => rmin + Math.floor((rmax - rmin) / 3);

// Prescripción de una fila de la rutina para una fecha.
export function prescribe(row, ctx) {
  const { sets, hoy, cfg, readinessMult = 1, extra } = ctx;
  const week = planWeek(hoy, cfg);
  let series = Number(row.series) || 3, rmin = Number(row.rmin) || 8, rmax = Number(row.rmax) || 12, rir = Number(row.rir) || 1, fase = null;
  if (row.plan) { const p = PLAN_12[week.idx]; fase = p[0]; series = p[1]; rmin = p[2]; rmax = p[3]; rir = p[4]; }
  else if (week.descarga) { series = Math.max(1, Math.round(series / 2)); rir += 2; fase = "Descarga"; }
  const tgt = targetReps(rmin, rmax);
  const oneRm = currentE1rm(row.ex, sets, hoy, (cfg.semillas || {})[row.ex]);
  const kg = oneRm ? roundDb(loadFor(oneRm, tgt, rir) * readinessMult, cfg.inc, cfg.minDb || cfg.inc, cfg.maxDb) : null;
  const prev = perSession(row.ex, sets.filter((s) => s.fecha < hoy));
  const last = prev.length ? prev[prev.length - 1] : null;
  const lastSets = last ? sets.filter((s) => s.ex === row.ex && s.fecha === last.fecha) : [];
  return { ex: row.ex, series, rmin, rmax, rir, tgt, kg, oneRm, fase, plan: !!row.plan, rest: restSeconds(row.rest),
    last: last ? { fecha: last.fecha, kg: Math.max(...lastSets.map((s) => s.kg)), reps: lastSets.map((s) => s.reps) } : null, info: libInfo(row.ex, extra) };
}

// Autorregulación dentro de la sesión: tras cada serie, el 1RM de esa serie se mezcla con el previsto
// y se recalcula la carga de la siguiente. Si cuesta más de lo previsto, baja; si sobra, sube.
export function nextSetLoad(plan, done, cfg) {
  if (!done.length || !plan.oneRm) return plan.kg;
  const lastSet = done[done.length - 1];
  const eSet = e1rm(lastSet.kg, lastSet.reps, lastSet.rir);
  const blended = 0.5 * plan.oneRm + 0.5 * eSet;
  let kg = roundDb(loadFor(blended, plan.tgt, plan.rir), cfg.inc, cfg.minDb || cfg.inc, cfg.maxDb, 0.35);
  if (lastSet.reps < plan.rmin && lastSet.rir === 0) kg = Math.min(kg, roundDb(lastSet.kg * 0.92, cfg.inc, cfg.minDb || cfg.inc, cfg.maxDb, 0));
  return kg;
}

// Series de aproximación antes de la primera serie efectiva.
export function warmups(workKg, reps, cfg, compuesto = true) {
  if (!workKg || !compuesto) return [];
  const steps = reps <= 6 ? [[0.4, 8], [0.6, 5], [0.8, 3], [0.9, 1]] : [[0.5, 8], [0.75, 4]];
  const out = []; const seen = new Set();
  for (const [p, r] of steps) {
    const kg = roundDb(workKg * p, cfg.inc, cfg.minDb || cfg.inc, cfg.maxDb, 0.5);
    if (kg >= workKg || seen.has(kg)) continue;
    seen.add(kg); out.push({ kg, reps: r, pct: Math.round(p * 100) });
  }
  return out;
}

export function restSeconds(txt) {
  const s = String(txt || "").toLowerCase();
  const nums = (s.match(/\d+(?:[.,]\d+)?/g) || []).map((x) => Number(x.replace(",", ".")));
  if (!nums.length) return 90;
  const v = Math.max(...nums);
  return s.includes("min") ? Math.round(v * 60) : Math.round(v);
}

// ── Planificación ──
// Semana del bloque de 12 (bucle) y del ciclo de descarga, desde el lunes de inicio del plan.
export function planWeek(hoy, cfg) {
  const ini = monday(cfg.planInicio || cfg.inicio || hoy);
  const n = Math.max(0, Math.floor(daysBetween(ini, monday(hoy)) / 7));
  const idx = n % 12; const pos = (n % (cfg.descargaCada || 4)) + 1;
  return { n: n + 1, idx, semana: idx + 1, bloque: Math.floor(n / 12) + 1, fase: PLAN_12[idx][0], descarga: pos === (cfg.descargaCada || 4), lunes: addDays(ini, n * 7) };
}

// Regresión lineal simple con error estándar de la pendiente.
export function linreg(xs, ys) {
  const n = xs.length; if (n < 2) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0, sxy = 0; for (let i = 0; i < n; i++) { sxx += (xs[i] - mx) ** 2; sxy += (xs[i] - mx) * (ys[i] - my); }
  if (!sxx) return null;
  const slope = sxy / sxx, icpt = my - slope * mx;
  let sse = 0; for (let i = 0; i < n; i++) sse += (ys[i] - (icpt + slope * xs[i])) ** 2;
  const se = n > 2 ? Math.sqrt(sse / (n - 2) / sxx) : Math.abs(slope) * 0.5;
  return { slope, icpt, se, n };
}

// Proyección hacia el objetivo del press (barra equivalente) con rango optimista/pesimista.
export function benchProjection(sets, cfg, hoy) {
  const pw = perWeek(perSession(BANCA, sets.filter((s) => s.fecha <= hoy)));
  const barra = (e) => e * 2 * cfg.factor;
  const current = currentE1rm(BANCA, sets, hoy, (cfg.semillas || {})[BANCA]);
  const cur = current ? barra(current) : null;
  const recent = pw.filter((w) => daysBetween(w.fecha, monday(hoy)) <= 63);
  const lr = recent.length >= 3 ? linreg(recent.map((w) => daysBetween(recent[0].fecha, w.fecha) / 7), recent.map((w) => barra(w.e))) : null;
  const goal = cfg.objetivoBarra;
  const out = { cur, goal, weeks: pw.map((w) => ({ fecha: w.fecha, v: barra(w.e) })), slope: lr ? lr.slope : null, eta: null, etaMin: null, etaMax: null, needed: null };
  if (cur != null && cur < goal && lr && lr.slope > 0.05) {
    const w = (goal - cur) / lr.slope; out.eta = addDays(hoy, Math.round(w * 7));
    const fast = lr.slope + lr.se, slow = lr.slope - lr.se;
    out.etaMin = addDays(hoy, Math.round(((goal - cur) / fast) * 7));
    out.etaMax = slow > 0.05 ? addDays(hoy, Math.round(((goal - cur) / slow) * 7)) : null;
  }
  if (cfg.fechaObjetivo && cur != null && cur < goal) { const wk = daysBetween(hoy, cfg.fechaObjetivo) / 7; out.needed = wk > 0 ? (goal - cur) / wk : null; }
  // Rendimiento frente a lo esperado en las 2 últimas semanas (autorregulación del bloque)
  if (pw.length >= 3) {
    const last2 = pw.slice(-2).map((w) => w.e), before = Math.max(...pw.slice(0, -2).map((w) => w.e));
    out.flojo = last2.every((e) => e < before * 0.97);
  }
  return out;
}

// Detector de estancamiento por ejercicio.
export function plateau(ex, sets, hoy, extra = []) {
  const pw = perWeek(perSession(ex, sets.filter((s) => s.fecha <= hoy))).filter((w) => daysBetween(w.fecha, monday(hoy)) <= 42);
  if (pw.length < 4) return { status: "datos", text: "Necesito 4 semanas de datos para valorar tu progreso." };
  const lr = linreg(pw.map((w) => daysBetween(pw[0].fecha, w.fecha) / 7), pw.map((w) => w.e));
  const mean = pw.reduce((a, w) => a + w.e, 0) / pw.length;
  const pct = lr ? (lr.slope / mean) * 100 : 0;
  const bestOld = Math.max(...pw.slice(0, -3).map((w) => w.e), 0), bestNew = Math.max(...pw.slice(-3).map((w) => w.e));
  const info = libInfo(ex, extra) || [];
  const alternativas = LIB.concat(extra).filter((e) => e[0] !== ex && e[1] === info[1] && e[3] === info[3]).sort((a, b) => b[8] - a[8]).slice(0, 2).map((e) => e[0]);
  if (pct < -1) return { status: "baja", pct, text: "Tu 1RM baja un " + es1(Math.abs(pct)) + " % por semana.", tips: ["Adelanta la descarga: mitad de series esta semana.", "Revisa sueño (7-9 h) y proteína (1,6-2,2 g/kg)."] };
  if (pct < 0.3 && bestNew <= bestOld * 1.005) return { status: "estancado", pct, text: "Sin récords en 3 semanas.", tips: ["Cambia el rango: " + (Number(String(info[6] || "8").split("-")[0]) <= 6 ? "pasa a 10-15 reps unas semanas." : "baja a 5-8 reps con más carga."), alternativas.length ? "O cambia de variante: " + alternativas.join(" o ") + "." : "Añade 1 serie semanal a este músculo."] };
  return { status: "sube", pct, text: "Progresas un " + es1(pct) + " % por semana." };
}

// Series duras por músculo en un rango de fechas (secundarios cuentan 0,5).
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

// ── Cuerpo ──
// Peso de tendencia: media móvil exponencial con constante de 7 días (soporta fechas irregulares).
export function weightTrend(cuerpo) {
  const pts = cuerpo.filter((c) => c.peso > 0).sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  let t = null, prev = null; const out = [];
  for (const c of pts) {
    if (t == null) t = c.peso; else { const a = 1 - Math.exp(-Math.max(1, daysBetween(prev, c.fecha)) / 7); t = t + a * (c.peso - t); }
    prev = c.fecha; out.push({ fecha: c.fecha, peso: c.peso, trend: t });
  }
  return out;
}
export function weightRate(trend) {
  if (trend.length < 2) return null;
  const last = trend[trend.length - 1];
  const ref = [...trend].reverse().find((p) => daysBetween(p.fecha, last.fecha) >= 14) || trend[0];
  const dd = daysBetween(ref.fecha, last.fecha); if (dd < 7) return null;
  const kgWk = ((last.trend - ref.trend) / dd) * 7; const pct = (kgWk / last.trend) * 100;
  let advice;
  if (pct < 0.1) advice = "Subes muy despacio para ganar músculo: añade unas 150-200 kcal al día.";
  else if (pct > 0.6) advice = "Subes rápido: es probable que ganes más grasa de la necesaria. Quita unas 150 kcal al día.";
  else advice = "Ritmo ideal para ganar músculo (0,1-0,6 % del peso por semana).";
  return { kgWk, pct, advice };
}
export function ffmi(peso, grasa, altura) {
  if (!(peso > 0) || grasa == null || grasa === "" || !(altura > 0)) return null;
  const lean = peso * (1 - grasa / 100); return lean / (altura * altura) + 6.1 * (1.8 - altura);
}

// ── Asistencia ──
export function plannedDays(desde, hasta, cfg) {
  const dias = new Set(cfg.dias || []); const ini = cfg.inicio && cfg.inicio > desde ? cfg.inicio : desde;
  let n = 0; for (let d = ini; d <= hasta; d = addDays(d, 1)) if (dias.has(dow(d))) n++;
  return n;
}
export function streaks(fechas, cfg, hoy) {
  const dps = cfg.dps || 4; if (!fechas.length) return { cur: 0, best: 0 };
  const byWeek = new Map(); fechas.forEach((f) => { const w = monday(f); byWeek.set(w, (byWeek.get(w) || 0) + 1); });
  const thisW = monday(hoy); let w = monday(fechas[0]); let run = 0, best = 0;
  while (w <= thisW) { const n = byWeek.get(w) || 0; if (n >= dps) { run++; best = Math.max(best, run); } else if (w !== thisW) run = 0; w = addDays(w, 7); }
  return { cur: run, best };
}
export function nextDayIndex(days, sesiones) {
  if (!days.length) return 0;
  const last = sesiones[sesiones.length - 1];
  const i = last ? days.findIndex((d) => d.name === last.dia) : -1;
  return i < 0 ? 0 : (i + 1) % days.length;
}
