// Análisis técnico de cada repetición a partir de la figura (sin imágenes).
// Detecta compensaciones que roban estímulo al músculo objetivo o cargan articulaciones, con umbrales prudentes
// para no avisar por el ruido del modelo. Cada fallo lleva gravedad: 1 = informativo, 2 = conviene corregir.
// · Balanceo del tronco (curl, elevaciones, remo, press de pie…): impulso en vez de músculo.
// · Impulso de piernas en ejercicios de tren superior de pie.
// · Asimetría izquierda/derecha con dos mancuernas: recorrido, altura final y retraso de un brazo.
// · Recorrido parcial frente a tus mejores repeticiones de la serie.
// · Excéntrica rápida (< 0,8 s): menos tiempo bajo tensión en la fase que más daño muscular produce.
// · Rebote abajo: sin pausa y con cambio brusco de sentido justo en la posición de estiramiento.
// · Rodillas hacia dentro (valgo) en sentadilla y zancada vistas de frente.
// Rango robusto (percentiles 10–90): el ruido del modelo en un fotograma suelto no cuenta como movimiento.
const range = (a) => { const v = a.filter((x) => x != null && isFinite(x)).sort((x, y) => x - y); if (v.length < 3) return 0; const q = (p) => v[Math.round(p * (v.length - 1))]; return q(0.9) - q(0.1); };
const SWING = { curl: 10, raise_lat: 12, raise_rear: 12, row: 15, press_v: 10, ext_oh: 10, shrug: 10 };
const LEGS = new Set(["curl", "raise_lat", "press_v", "ext_oh", "shrug"]);
const BOUNCE = new Set(["press_h", "press_i", "fly", "squat", "lunge", "pullover", "ext_lying", "hinge"]);

export function analyzeRep(rep, ctx = {}) {
  const { pattern, uni = false, romRef = null, vista = null } = ctx; const A = rep.aux || []; const out = [];
  const add = (k, sev, txt) => out.push({ k, sev, txt });
  if (A.length >= 4) {
    if (SWING[pattern] != null) { const r = range(A.map((a) => a.tr)); if (r > SWING[pattern]) add("balanceo", r > SWING[pattern] * 1.8 ? 2 : 1, `Balanceo del tronco (${Math.round(r)}°)`); }
    if (LEGS.has(pattern)) { const r = range(A.map((a) => a.knee)); if (r > 14) add("piernas", 2, `Impulso con las piernas (${Math.round(r)}° de rodilla)`); }
    if (!uni && A.filter((a) => a.vl > 0.6 && a.vr > 0.6).length >= A.length * 0.7) {
      const rl = range(A.map((a) => a.wl)), rr = range(A.map((a) => a.wr)); const m = Math.max(rl, rr);
      const top = A[A.length - 1]; const dTop = top.wl != null && top.wr != null ? Math.abs(top.wl - top.wr) : 0;
      // Retraso: cuándo cruza cada brazo la mitad de su recorrido (más estable que el instante del máximo, que en
      // una parada arriba es casi aleatorio).
      const half = (k) => { const v = A.map((a) => a[k]); const lo = Math.min(...v), hi = Math.max(...v); const i = v.findIndex((x) => x >= lo + (hi - lo) / 2); return i >= 0 ? A[i].t : null; };
      const tl = half("wl"), tr = half("wr"); const lag = tl != null && tr != null ? Math.abs(tl - tr) : 0;
      if (m > 0.05 && (Math.abs(rl - rr) / m > 0.18 || dTop > 0.06 || lag > 0.15)) add("asimetria", 1, `Un brazo va por detrás (${rl < rr || (lag > 0.15 && tl > tr) ? "izquierdo" : "derecho"})`);
    }
    if ((pattern === "squat" || pattern === "lunge") && vista === "frontal") { const kr = A.map((a) => a.kneeRatio).filter((x) => x != null).sort((x, y) => x - y); if (kr.length >= 3 && kr[Math.floor(kr.length * 0.1)] < 0.72) add("valgo", 2, "Rodillas hacia dentro abajo"); }
  }
  if (romRef && rep.rom < 0.85 * romRef) add("parcial", rep.rom < 0.7 * romRef ? 2 : 1, `Recorrido parcial (${Math.round((rep.rom / romRef) * 100)} %)`);
  if (rep.eccDur != null && rep.eccDur > 0 && rep.eccDur < 0.8 && pattern !== "calf") add("excentrica", 1, `Bajada rápida (${rep.eccDur.toFixed(1).replace(".", ",")} s)`);
  if (BOUNCE.has(pattern) && rep.eccDur != null && rep.pausaAbajo < 0.05 && rep.eccDur < 1.2 && rep.tpv < 0.35 * rep.conDur) add("rebote", 1, "Rebote abajo: pierdes tensión en el estiramiento");
  return out;
}

// Resumen de la serie: cuántas repeticiones con cada fallo y el consejo principal.
export function summarizeTechnique(reps) {
  const c = {}; for (const r of reps) for (const f of r.faltas || []) { (c[f.k] ||= { k: f.k, n: 0, sev: 0, txt: f.txt }); c[f.k].n++; c[f.k].sev = Math.max(c[f.k].sev, f.sev); }
  const list = Object.values(c).sort((a, b) => b.sev - a.sev || b.n - a.n);
  return { list, limpias: reps.filter((r) => !(r.faltas || []).some((f) => f.sev >= 2)).length, consejo: list.length ? TIP[list[0].k] : null };
}
export const TIP = {
  balanceo: "Apoya la espalda o baja un salto de peso: el tronco quieto obliga al músculo a hacer el trabajo.",
  piernas: "Bloquea las rodillas o hazlo sentado: el impulso de piernas resta tensión al hombro y al brazo.",
  asimetria: "Iguala los brazos: termina cada repetición cuando lleguen los dos o haz el lado débil primero a una mano.",
  parcial: "Completa el recorrido o baja el peso: el estímulo en posición estirada es el que más hipertrofia da.",
  excentrica: "Controla la bajada (1,5–2 s): más tiempo bajo tensión en la fase excéntrica.",
  rebote: "Haz una micro-pausa abajo: mantener la tensión en el estiramiento aumenta el estímulo.",
  valgo: "Empuja las rodillas hacia fuera en la línea de los pies; si no puedes, baja el peso.",
};
