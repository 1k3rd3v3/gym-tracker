// Autorregulación por velocidad (VBT) · funciones puras sobre las repeticiones medidas por la cámara.
//
// Base científica (ver docs/CIENCIA.md):
// · La pérdida de velocidad dentro de la serie (VL) refleja la fatiga neuromuscular y la proximidad al fallo.
//   Umbrales de VL más altos (> 25 %) dan algo más de hipertrofia; los bajos, fuerza con menos fatiga.
// · La relación velocidad–RIR es individual y depende del ejercicio y la carga: se personaliza con tus series
//   (velocidad mínima al fallo, VL al fallo y perfil carga–velocidad), empezando por valores de referencia.
// · La velocidad estimada con vídeo de móvil es válida para uso práctico pero menos precisa que un encoder:
//   por eso las decisiones usan sobre todo cambios relativos (VL, recorrido) y avisan cuando la calidad baja.
import { clamp } from "../algo.js";
import { profile } from "./profiles.js";

const med = (a) => { const s = [...a].sort((x, y) => x - y); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
// Pendiente robusta de Theil–Sen.
export function theilSen(y) { const sl = []; for (let i = 0; i < y.length; i++) for (let j = i + 1; j < y.length; j++) sl.push((y[j] - y[i]) / (j - i)); const b = med(sl) ?? 0; const a = med(y.map((v, i) => v - b * i)); return { a, b }; }

export const DEFAULT_VBT = { mvt: null, vlFail: null, n: 0, lv: [] };
// Umbral de corte por defecto: los compuestos se cortan antes (más fatiga sistémica por repetición extra).
export const vlStopFor = (p, rirTarget = 1) => clamp((p.compuesto ? 0.42 : 0.5) - 0.05 * Math.max(0, rirTarget - 1), 0.2, 0.55);

export function setMetrics(reps) {
  const v = reps.map((r) => r.mcv).filter((x) => x > 0);
  if (!v.length) return { n: 0 };
  const best = Math.max(...v.slice(0, Math.min(3, v.length)));
  const last = v[v.length - 1];
  const romRef = med(reps.slice(0, 3).map((r) => r.rom).filter((x) => x > 0));
  const durRef = med(reps.slice(0, 3).map((r) => r.conDur).filter((x) => x > 0));
  const lastR = reps[reps.length - 1];
  return { n: v.length, mcvs: v, best, last, vl: (best - last) / best, vlSeries: v.map((x) => Math.max(0, (best - x) / best)),
    romDrop: romRef && lastR.rom ? 1 - lastR.rom / romRef : 0, grind: durRef && lastR.conDur ? lastR.conDur / durRef : 1, romRef };
}

// Reps en reserva estimadas: extrapolación robusta de la caída de velocidad hasta la velocidad de fallo.
export function estimateRIR(reps, { mvt, vlFail } = {}) {
  const m = setMetrics(reps); if (m.n < 2) return { rir: null, conf: 0, metodo: "pocas reps" };
  // Si ya la primera repetición va a la «velocidad de fallo» de referencia sin perder velocidad, esa referencia no
  // vale para ti (tempo lento, variante distinta): se usa tu propia pérdida de velocidad.
  let vFail = mvt || m.best * (1 - (vlFail || 0.5)); let ref = !!mvt;
  if (mvt && m.best <= mvt * 1.08 && m.vl < 0.15) { vFail = m.best * (1 - (vlFail || 0.5)); ref = false; }
  const ys = m.mcvs.slice(m.n >= 4 ? 1 : 0); // la 1.ª rep suele ser más lenta (arranque)
  let rir, conf, metodo;
  if (ys.length >= 3) {
    const { a, b } = theilSen(ys);
    const nowV = a + b * (ys.length - 1);
    if (b < -1e-4) { rir = (vFail - Math.min(nowV, m.last)) / b; metodo = "tendencia"; conf = clamp(0.35 + 0.08 * ys.length, 0.35, 0.8); }
    else { rir = Math.max(3, (m.last - vFail) / Math.max(0.01, m.best * 0.05)); metodo = "estable"; conf = 0.3; }
  } else {
    const frac = clamp((m.best - m.last) / Math.max(0.02, m.best - vFail), 0.02, 1);
    rir = m.n / frac - m.n; metodo = "proporción"; conf = 0.3;
  }
  rir = clamp(rir, 0, 15);
  const spread = 1 + (1 - conf) * 2;
  return { rir, lo: Math.max(0, rir - spread), hi: rir + spread, conf: ref ? conf : conf * 0.8, metodo, vFail };
}

// Consejo en vivo, con matices. Devuelve el nivel (seguir/cerca/parar/aviso), un título corto y el porqué.
export function liveAdvice(reps, ctx = {}) {
  const { ex, extra = [], rirTarget = 1, quality = 1, personal = {} } = ctx;
  const p = profile(ex || "", extra);
  const m = setMetrics(reps); if (!m.n) return null;
  const est = estimateRIR(reps, { mvt: personal.mvt || p.mvt, vlFail: personal.vlFail });
  const vlStop = personal.vlStop || vlStopFor(p, rirTarget);
  const pc = (x) => Math.round(x * 100);
  const pre = quality < 0.6 ? "Orientativo · " : "";
  const n = m.n; const prev = m.mcvs[n - 2];
  const out = (nivel, titulo, detalle, voz) => ({ nivel, titulo, detalle: pre + detalle, voz: voz || titulo, vl: m.vl, rir: est.rir, rirLo: est.lo, rirHi: est.hi, conf: est.conf, n });
  if (n >= 3 && m.romDrop >= 0.2) return out("parar", `Recorrido −${pc(m.romDrop)} %`, "Las repeticiones se acortan: es el fin técnico de la serie. Para aquí o baja un 5–10 % la próxima.", "Recorrido corto. Para.");
  if (n >= 3 && prev && m.last > prev * 1.12 && m.vl > 0.1) return out("aviso", "Rep más rápida que la anterior", "Puede ser rebote o recorrido más corto: no cuenta como recuperación. Mantén la técnica.", "Cuidado con el rebote");
  if (n <= 3 && m.vl >= 0.2) return out("aviso", `Caída temprana −${pc(m.vl)} %`, "Si la siguiente no recupera velocidad, la carga es alta para tu objetivo: baja ~5 % en la próxima serie. Si recupera, fue el arranque o el calentamiento.", "Caída temprana");
  if ((est.rir != null && est.rir <= rirTarget - 0.5) || m.vl >= vlStop) return out("parar", "Para aquí", `Pérdida de velocidad ${pc(m.vl)} %: te quedan ~${Math.round(est.rir ?? 0)} reps y tu objetivo es RIR ${rirTarget}.`, "Para aquí");
  if (m.grind >= 1.8) return out("cerca", "Repetición lenta", `La fase concéntrica dura ${m.grind.toFixed(1)}× más que al principio: estás a 1–2 del fallo.`, "Lenta. Una más como mucho");
  if (est.rir != null && est.rir <= rirTarget + 1.2) return out("cerca", `${Math.max(1, Math.round(est.rir - rirTarget))} más como mucho`, `Pérdida ${pc(m.vl)} %. Te quedan ~${Math.round(est.rir)} reps (±${Math.round(est.hi - est.rir)}).`, "Casi");
  if (m.vl >= 0.65 * vlStop) return out("cerca", "Últimas reps", `Pérdida ${pc(m.vl)} % (corte en ${pc(vlStop)} %). Quedan ~${est.rir != null ? Math.round(est.rir) : "pocas"} reps.`, "Últimas");
  return out("seguir", "Sigue", `${m.vl < 0.15 ? "Velocidad estable" : "Pérdida"} −${pc(m.vl)} %. Quedan ~${est.rir != null ? Math.round(est.rir) : "varias"} reps.`, null);
}

// Recomendación tras la serie (carga de la siguiente y fatiga entre series).
export function afterSet(res, ctx = {}) {
  const { rmin = 6, rmax = 12, rirTarget = 1, firstRepSet1 = null } = ctx; const tips = [];
  const m = setMetrics(res.reps || []); if (!m.n) return { kgDir: 0, tips };
  const est = estimateRIR(res.reps, ctx.personal || {});
  let kgDir = 0;
  if (est.rir != null && est.rir >= rirTarget + 2 && m.n >= rmax) { kgDir = 1; tips.push(`Sobraban ~${Math.round(est.rir)} reps al llegar al máximo: sube un escalón.`); }
  else if (m.n < rmin && m.vl >= 0.35) { kgDir = -1; tips.push(`Velocidad −${Math.round(m.vl * 100)} % antes del mínimo de reps: baja un escalón.`); }
  if (firstRepSet1 && m.best && (firstRepSet1 - m.best) / firstRepSet1 >= 0.15) tips.push(`Tu primera rep ya es un ${Math.round(((firstRepSet1 - m.best) / firstRepSet1) * 100)} % más lenta que en la 1.ª serie: alarga el descanso o termina este ejercicio; más series aportarían poco estímulo extra.`);
  if (m.romDrop >= 0.15) tips.push("El recorrido se acortó al final: cuenta solo las reps completas.");
  return { kgDir, tips, est, m };
}

// Personalización por ejercicio con cada serie registrada (EWMA).
export function personalize(prev = DEFAULT_VBT, setRes, kg, rirLogged) {
  const p = { ...DEFAULT_VBT, ...prev, lv: [...(prev.lv || [])] }; const m = setMetrics(setRes.reps || []);
  if (!m.n) return p;
  if (rirLogged === 0 && m.n >= 2) { p.mvt = p.mvt ? 0.7 * p.mvt + 0.3 * m.last : m.last; p.vlFail = p.vlFail ? 0.7 * p.vlFail + 0.3 * m.vl : m.vl; }
  if (kg > 0 && m.best > 0) { p.lv.push({ kg, v: m.best, t: Date.now() }); p.lv = p.lv.slice(-40); }
  p.n = (p.n || 0) + 1; return p;
}

// Perfil carga–velocidad (recta v = a + b·kg con los mejores registros recientes) y 1RM por velocidad.
export function loadVelocity(lv) {
  const pts = (lv || []).slice(-20); const kgs = [...new Set(pts.map((p) => p.kg))];
  if (kgs.length < 2) return null;
  const n = pts.length, mx = pts.reduce((s, p) => s + p.kg, 0) / n, my = pts.reduce((s, p) => s + p.v, 0) / n;
  const sxx = pts.reduce((s, p) => s + (p.kg - mx) ** 2, 0), sxy = pts.reduce((s, p) => s + (p.kg - mx) * (p.v - my), 0);
  if (sxx <= 0) return null; const b = sxy / sxx; const a = my - b * mx;
  if (b >= 0) return null;
  const r = pts.reduce((s, p) => s + (p.v - (a + b * p.kg)) ** 2, 0);
  return { a, b, n, rmse: Math.sqrt(r / n), at: (kg) => a + b * kg, e1rm: (mvt) => (mvt - a) / b };
}

// Disposición neuromuscular del día: velocidad de la mejor rep frente a la esperada para ese peso.
export function velocityReadiness(lvFit, kg, vBest) {
  if (!lvFit || !(kg > 0) || !(vBest > 0)) return null;
  const exp = lvFit.at(kg); if (!(exp > 0)) return null;
  const d = (vBest - exp) / exp;
  return { delta: d, snc: d <= -0.08 ? 0.75 : d <= -0.04 ? 0.5 : d >= 0.03 ? 0.15 : 0.3,
    texto: d <= -0.06 ? `Hoy vas un ${Math.round(-d * 100)} % más lento de lo normal con este peso: baja ~5 % y quédate a RIR +1.` : d >= 0.04 ? `Hoy vas un ${Math.round(d * 100)} % más rápido de lo normal: buen día para apretar.` : "Velocidad normal para este peso." };
}
