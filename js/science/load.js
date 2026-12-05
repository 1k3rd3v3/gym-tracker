// Carga de entrenamiento por sesión (método sRPE de Foster) y su variación semanal.
// · Carga de la sesión = RPE de la sesión (escala CR-10) × duración en minutos (unidades arbitrarias, UA).
//   Válido y fiable en muchos deportes, también en fuerza (Haddad et al. 2017, revisión de 36 estudios).
// · Monotonía = media diaria de la semana / desviación típica diaria (los días de descanso cuentan 0).
//   Strain = carga semanal × monotonía. Monotonía alta (> 2) con carga alta se ha asociado a enfermedad y peor
//   rendimiento (Foster 1998); variar días duros y suaves la baja.
// · Si no anotaste el RPE de la sesión, se estima con la media del RPE de tus series (10 − RIR).
import { addDays, monday } from "../algo.js";

export function sessionRpe(ses) {
  if (ses.srpe != null) return ses.srpe;
  const r = []; for (const e of ses.sets || []) for (const s of e.series || []) { const v = s.rpe ?? (s.rir != null ? 10 - s.rir : null); if (v != null) r.push(v); }
  return r.length ? Math.round((r.reduce((a, b) => a + b, 0) / r.length) * 2) / 2 : null;
}
export const sessionLoad = (ses) => { if (ses.carga != null) return ses.carga; const rpe = sessionRpe(ses); return rpe != null && ses.duracion > 0 ? rpe * Math.min(180, ses.duracion) : null; };

// Carga de cada día en [desde, hasta] (0 si no hubo sesión).
export function dailyLoads(sesiones, desde, hasta) {
  const out = []; for (let d = desde; d <= hasta; d = addDays(d, 1)) out.push({ fecha: d, carga: sesiones.filter((s) => s.fecha === d).reduce((a, s) => a + (sessionLoad(s) || 0), 0) });
  return out;
}
// Resumen de una semana (7 días): carga total, monotonía y strain.
export function weekStats(days7) {
  const v = days7.map((d) => d.carga); const n = v.length; const mean = v.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(v.reduce((a, x) => a + (x - mean) ** 2, 0) / n); const total = mean * n;
  const monotonia = sd > 0 ? mean / sd : total > 0 ? 9.99 : 0;
  return { total, media: mean, sd, monotonia, strain: total * monotonia };
}
// Últimas `n` semanas (de lunes a domingo) hasta `hoy`, con la semana en curso al final.
export function loadWeeks(sesiones, hoy, n = 8) {
  const lun = monday(hoy); const out = [];
  for (let i = n - 1; i >= 0; i--) { const ini = addDays(lun, -7 * i), fin = addDays(ini, 6); const ds = dailyLoads(sesiones, ini, fin); out.push({ ini, ...weekStats(ds), parcial: i === 0 }); }
  return out;
}
// Lectura sencilla para la interfaz.
export function loadReading(weeks) {
  const cur = weeks[weeks.length - 1]; const prev = weeks.slice(-5, -1).filter((w) => w.total > 0);
  const base = prev.length ? prev.reduce((a, w) => a + w.total, 0) / prev.length : null;
  const ratio = base ? cur.total / base : null;
  const texto = !base ? "Necesito unas semanas de entrenos para comparar tu carga." : cur.monotonia >= 2 && cur.total >= base ? "Semana muy uniforme y cargada: alterna días más suaves para recuperar mejor." : ratio > 1.3 ? "Esta semana vas bastante por encima de tu carga habitual." : ratio < 0.6 && !cur.parcial ? "Semana suave respecto a lo habitual: buena para recuperar." : "Carga dentro de lo habitual para ti.";
  return { base, ratio, texto, cur };
}
