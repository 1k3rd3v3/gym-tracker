// Predictor de mesetas · 6 semanas de volumen, intensidad y fuerza → cuándo te vas a estancar.
//
// A. Tendencia con curvatura: regresión cuadrática ponderada sobre el log del 1RM estimado semanal
//    (nivel del filtro de Kalman). La pendiente actual es tu ritmo (%/semana); la curvatura dice si frenas.
//    La semana en que la pendiente cae por debajo de 0,1 %/sem es la meseta prevista. La incertidumbre de la
//    regresión se propaga por Monte Carlo → probabilidad de estancarte en 1, 2, 3 y 4 semanas.
// B. Modelo fitness–fatiga (Banister) ajustado a tus datos: rendimiento = base + k1·forma − k2·fatiga, con la
//    carga diaria del músculo principal como impulso (τ forma 35 d, τ fatiga 8 d). Con τ fijos el ajuste es
//    lineal. Sirve para simular «seguir igual» frente a «descargar ya» y ver cuál deja más fuerza a 4 semanas.
// C. Señales: volumen que sube sin que suba la fuerza (rendimientos decrecientes), RIR cada vez más bajo
//    (intensidad al límite), fatiga neuromuscular alta y semanas sin récord.
import { kalmanAt, sessionObs, monday, addDays, daysBetween, pct, clamp, parse } from "../algo.js";
import { profile } from "./profiles.js";
const dec = (x, d) => Number(x).toFixed(d).replace(".", ",");

const EPS = 0.001; // 0,1 %/semana
const H = 3600e3, D = 24 * H;

// Pequeño álgebra lineal (3×3).
function solve3(A, b) {
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < 3; c++) {
    let p = c; for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]]; if (Math.abs(M[c][c]) < 1e-12) return null;
    for (let r = 0; r < 3; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[3] / M[i][i]);
}
function inv3(A) { const cols = [0, 1, 2].map((i) => solve3(A, [0, 1, 2].map((j) => (i === j ? 1 : 0)))); if (cols.some((c) => !c)) return null; return [0, 1, 2].map((i) => [0, 1, 2].map((j) => cols[j][i])); }
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const gauss = (r) => { const u = Math.max(1e-9, r()), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

// Serie semanal de un ejercicio: nivel del Kalman al cierre de cada semana, series duras, intensidad y RIR.
export function weeklySeries(ex, sets, hoy, k, weeks = 6) {
  const out = []; const m0 = monday(hoy);
  for (let w = -(weeks - 1); w <= 0; w++) {
    const ini = addDays(m0, 7 * w), fin = w === 0 ? hoy : addDays(ini, 6);
    const mine = sets.filter((s) => s.ex === ex && s.fecha >= ini && s.fecha <= fin && s.rir <= 4);
    const st = k ? kalmanAt(k, fin) : null;
    out.push({ w, ini, fin, level: st && st.fecha >= ini ? st.level : null, sd: st ? st.sd : null, sets: mine.length,
      inten: mine.length ? mine.reduce((a, s) => a + pct(s.reps + s.rir), 0) / mine.length : null,
      rir: mine.length ? mine.reduce((a, s) => a + s.rir, 0) / mine.length : null, best: mine.length ? Math.max(...mine.map((s) => s.e)) : null });
  }
  return out;
}

// A. Tendencia cuadrática ponderada sobre log(nivel).
export function trendFit(ws) {
  const pts = ws.filter((p) => p.level > 0);
  if (pts.length < 4) return null;
  const XtWX = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], XtWy = [0, 0, 0]; let sw = 0;
  for (const p of pts) {
    const rel = Math.max(0.006, (p.sd || 0.02 * p.level) / p.level); const wgt = 1 / (rel * rel); const x = [1, p.w, p.w * p.w]; const y = Math.log(p.level);
    for (let i = 0; i < 3; i++) { XtWy[i] += wgt * x[i] * y; for (let j = 0; j < 3; j++) XtWX[i][j] += wgt * x[i] * x[j]; } sw += wgt;
  }
  // Prior suave: curvatura ~ 0 ± 0,3 %/sem² (evita curvas locas con pocos puntos).
  const lam = 1 / (0.003 * 0.003); XtWX[2][2] += lam;
  const beta = solve3(XtWX, XtWy); if (!beta) return null;
  let rss = 0; for (const p of pts) { const r = Math.log(p.level) - (beta[0] + beta[1] * p.w + beta[2] * p.w * p.w); const rel = Math.max(0.006, (p.sd || 0.02 * p.level) / p.level); rss += (r * r) / (rel * rel); }
  const s2 = Math.max(1, rss / Math.max(1, pts.length - 3));
  const cov = inv3(XtWX).map((r) => r.map((v) => v * s2));
  return { a: beta[0], b: beta[1], c: beta[2], cov, n: pts.length, s2 };
}

// Semanas hasta que la pendiente baje de EPS (null = no en el horizonte).
const stallWeeks = (b, c) => (b <= EPS ? 0 : c < -1e-6 ? (EPS - b) / (2 * c) : null);

export function stallDistribution(fit, horizon = 12, n = 600, seed = 7) {
  const r = rng(seed); const Sb = fit.cov[1][1], Sc = fit.cov[2][2], Sbc = fit.cov[1][2];
  const lb = Math.sqrt(Math.max(1e-12, Sb)); const l21 = Sbc / lb; const l22 = Math.sqrt(Math.max(1e-12, Sc - l21 * l21));
  const ts = []; for (let i = 0; i < n; i++) { const z1 = gauss(r), z2 = gauss(r); const b = fit.b + lb * z1, c = fit.c + l21 * z1 + l22 * z2; const t = stallWeeks(b, c); ts.push(t == null || t > horizon ? Infinity : t); }
  ts.sort((x, y) => x - y);
  const P = (k) => ts.filter((t) => t <= k).length / n;
  const med = ts[Math.floor(n / 2)];
  return { p1: P(1), p2: P(2), p3: P(3), p4: P(4), median: isFinite(med) ? med : null, p10: isFinite(ts[Math.floor(n * 0.1)]) ? ts[Math.floor(n * 0.1)] : null, p90: isFinite(ts[Math.floor(n * 0.9)]) ? ts[Math.floor(n * 0.9)] : null };
}

// B. Fitness–fatiga con impulso diario (carga del músculo principal).
export function banisterFit(obs, impulses, { tau1 = 35, tau2 = 8 } = {}) {
  if (obs.length < 8) return null;
  const conv = (tMs, tau) => impulses.reduce((s, u) => (u.t < tMs ? s + u.u * Math.exp(-(tMs - u.t) / D / tau) : s), 0);
  const rows = obs.map((o) => ({ y: o.z, F: conv(o.t, tau1), G: conv(o.t, tau2) }));
  const fit = (useK2) => {
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0]; const lam = [1e-6, 0.05, 0.05];
    for (const r of rows) { const x = [1, r.F, useK2 ? -r.G : 0]; for (let i = 0; i < 3; i++) { b[i] += x[i] * r.y; for (let j = 0; j < 3; j++) A[i][j] += x[i] * x[j]; } }
    for (let i = 0; i < 3; i++) A[i][i] += lam[i] * rows.length; if (!useK2) A[2][2] = 1;
    return solve3(A, b);
  };
  let beta = fit(true); if (!beta) return null;
  if (beta[2] < 0) beta = fit(false);
  if (beta[1] < 0) return null;
  const mean = rows.reduce((s, r) => s + r.y, 0) / rows.length;
  const pred = (F, G) => beta[0] + beta[1] * F - beta[2] * G;
  const ssr = rows.reduce((s, r) => s + (r.y - pred(r.F, r.G)) ** 2, 0), sst = rows.reduce((s, r) => s + (r.y - mean) ** 2, 0) || 1;
  return { p0: beta[0], k1: beta[1], k2: Math.max(0, beta[2]), r2: 1 - ssr / sst, tau1, tau2, conv, pred };
}
// Simula 28 días: seguir con la carga media de las últimas 3 semanas o descargar 7 días al 45 %.
export function simulate(bf, impulses, nowMs) {
  const recent = impulses.filter((u) => u.t > nowMs - 21 * D && u.t <= nowMs);
  const daily = recent.reduce((s, u) => s + u.u, 0) / 21;
  const run = (deload) => {
    const fut = [...impulses]; for (let d = 1; d <= 28; d++) fut.push({ t: nowMs + d * D - 6 * H, u: daily * (deload && d <= 7 ? 0.45 : 1) });
    const conv = (t, tau) => fut.reduce((s, u) => (u.t < t ? s + u.u * Math.exp(-(t - u.t) / D / tau) : s), 0);
    return { now: bf.p0 + bf.k1 * conv(nowMs, bf.tau1) - bf.k2 * conv(nowMs, bf.tau2), d28: bf.p0 + bf.k1 * conv(nowMs + 28 * D, bf.tau1) - bf.k2 * conv(nowMs + 28 * D, bf.tau2), curve: [7, 14, 21, 28].map((d) => bf.p0 + bf.k1 * conv(nowMs + d * D, bf.tau1) - bf.k2 * conv(nowMs + d * D, bf.tau2)) };
  };
  const seguir = run(false), descargar = run(true);
  return { seguir, descargar, ventaja: (descargar.d28 - seguir.d28) / seguir.now * 100 };
}

// Impulso diario de entrenamiento para un músculo (dosis local de todas las series que lo trabajan).
export function muscleImpulses(events, grupo) {
  return events.filter((e) => e.dose.musc[grupo] > 0).map((e) => ({ t: e.t, u: e.dose.musc[grupo] }));
}

// Predicción completa para un ejercicio.
export function predictPlateau(ex, ctx) {
  const { sets, hoy, k, events = [], extra = [], fat7 = null, nowMs = Date.now() } = ctx;
  const ws = weeklySeries(ex, sets, hoy, k, 6);
  const fit = trendFit(ws);
  const res = { ex, ws, fit, status: "datos", slope: null, dist: null, banister: null, sim: null, drivers: [], deload: null, texto: "" };
  if (!fit || !k) { res.texto = "Necesito al menos 4 semanas con este ejercicio para predecir."; return res; }
  res.slope = fit.b * 100; res.curv = fit.c * 100; res.dist = stallDistribution(fit);
  // Señales
  const early = ws.slice(0, 2), late = ws.slice(-2);
  const avg = (a, f) => { const v = a.map(f).filter((x) => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  const vE = avg(early, (p) => p.sets), vL = avg(late, (p) => p.sets), rE = avg(early, (p) => p.rir), rL = avg(late, (p) => p.rir), iE = avg(early, (p) => p.inten), iL = avg(late, (p) => p.inten);
  if (vE && vL && (vL - vE) / vE >= 0.15 && res.slope < 0.5) res.drivers.push({ id: "volumen", texto: `Volumen +${Math.round(((vL - vE) / vE) * 100)} % en 6 semanas sin que suba la fuerza al mismo ritmo: rendimientos decrecientes.` });
  if (rL != null && rE != null && rL <= 1.2 && rE - rL >= 0.5) res.drivers.push({ id: "intensidad", texto: `Cada vez más cerca del fallo (RIR ${dec(rE, 1)} → ${dec(rL, 1)}) para sostener el progreso.` });
  if (iL != null && iE != null && iL - iE >= 0.03 && res.slope < 0.3) res.drivers.push({ id: "carga", texto: `Intensidad relativa +${Math.round((iL - iE) * 100)} puntos sin más fuerza estimada.` });
  if (fit.c < 0 && res.dist.p4 > 0.5) res.drivers.push({ id: "curva", texto: `La curva de fuerza se aplana: ${dec(res.slope, 2)} %/sem ahora, frenando ${dec(Math.abs(res.curv), 2)} %/sem².` });
  if (fat7 != null && fat7 >= 55) res.drivers.push({ id: "fatiga", texto: `Fatiga neuromuscular media de la semana al ${Math.round(fat7)} %.` });
  const bestRecent = Math.max(0, ...ws.slice(-3).map((p) => p.best || 0)), bestOld = Math.max(0, ...ws.slice(0, 3).map((p) => p.best || 0));
  const noBest = bestOld > 0 && bestRecent <= bestOld * 1.005;
  if (noBest) res.drivers.push({ id: "record", texto: "Sin récord de 1RM estimado en 3 semanas." });
  // B. Banister con el músculo principal
  const p = profile(ex, extra);
  if (p.grupo && events.length) {
    const imp = muscleImpulses(events, p.grupo);
    const obs = sessionObs(ex, sets.filter((s) => s.fecha >= addDays(hoy, -84) && s.fecha <= hoy)).map((o) => ({ t: parse(o.fecha).getTime() + 18 * H, z: o.z }));
    const bf = banisterFit(obs, imp);
    if (bf && bf.r2 >= 0.3) { res.banister = bf; res.sim = simulate(bf, imp, nowMs); }
  }
  // Estado
  const pNeg = 1 - normCdf(fit.b / Math.sqrt(Math.max(1e-12, fit.cov[1][1])));
  if (res.slope < -0.25 && pNeg > 0.8) res.status = "retrocede";
  else if (res.slope <= 0.1 || (noBest && res.slope < 0.15)) res.status = "meseta";
  else if (fit.c < 0 && res.dist.median != null && res.dist.median <= 4) res.status = "desacelera";
  else res.status = "progresa";
  // Descarga
  const next = addDays(monday(hoy), 7);
  const simDeload = res.sim && res.sim.ventaja > 0.2;
  if (res.status === "retrocede" || res.status === "meseta") res.deload = { lunes: next, motivo: res.status === "retrocede" ? "la fuerza ya baja" : "ya no progresas", urgente: true };
  else if (res.status === "desacelera" && res.dist.p2 >= 0.6) res.deload = { lunes: next, motivo: `${Math.round(res.dist.p2 * 100)} % de probabilidad de meseta en 2 semanas`, urgente: false };
  else if (res.status === "desacelera" && res.dist.median != null) res.deload = { lunes: addDays(next, 7 * Math.max(0, Math.floor(res.dist.median) - 1)), motivo: `meseta prevista en ~${Math.max(1, Math.round(res.dist.median))} semanas`, urgente: false };
  if (!res.deload && simDeload) res.deload = { lunes: next, motivo: `la simulación da +${dec(res.sim.ventaja, 1)} % a 4 semanas si descargas ya`, urgente: false };
  res.texto = res.status === "progresa" ? `Progresas ${dec(res.slope, 2)} %/sem${res.dist.median != null ? `; meseta probable en ~${Math.round(res.dist.median)} semanas` : " sin frenada a la vista"}.`
    : res.status === "desacelera" ? `Frenando: ${dec(res.slope, 2)} %/sem. Meseta prevista en ~${Math.max(1, Math.round(res.dist.median))} semanas (${Math.round(res.dist.p2 * 100)} % en 2).`
    : res.status === "meseta" ? `Meseta: ${dec(res.slope, 2)} %/sem.` : `Retroceso: ${dec(res.slope, 2)} %/sem.`;
  return res;
}
const normCdf = (x) => 0.5 * (1 + Math.tanh(0.7978845608 * (x + 0.044715 * x * x * x)));

// Ejercicios principales: compuestos de la rutina, los más frecuentes primero.
export function mainLifts(days, sets, hoy, extra = [], n = 4) {
  const freq = new Map();
  for (const d of days) for (const r of d.rows || []) { const p = profile(r.ex, extra); if (!p.compuesto) continue; freq.set(r.ex, (freq.get(r.ex) || 0) + (Number(d.veces) || 1)); }
  const recent = new Set(sets.filter((s) => s.fecha >= addDays(hoy, -42)).map((s) => s.ex));
  return [...freq.entries()].filter(([ex]) => recent.has(ex)).sort((a, b) => b[1] - a[1]).slice(0, n).map(([ex]) => ex);
}

// Decisión global: descarga si el ejercicio objetivo o la mitad de los principales la piden.
export function plateauPlan(lifts, objetivo) {
  const valid = lifts.filter((l) => l.status !== "datos");
  if (!valid.length) return { deload: null, lifts };
  const asks = valid.filter((l) => l.deload).sort((a, b) => (a.deload.lunes < b.deload.lunes ? -1 : 1));
  const goal = valid.find((l) => l.ex === objetivo && l.deload);
  const urgent = asks.filter((l) => l.deload.urgente).length;
  let deload = null;
  if (goal && (goal.deload.urgente || asks.length >= Math.ceil(valid.length / 2))) deload = { ...goal.deload, por: goal.ex };
  else if (asks.length >= Math.ceil(valid.length / 2) || urgent >= 2) deload = { ...asks[0].deload, por: asks[0].ex };
  else if (asks.length) deload = { ...asks[0].deload, por: asks[0].ex, tentativa: true };
  return { deload, lifts };
}
