// Curvas de fuerza personalizadas y punto de estancamiento dentro del movimiento.
//
// · La cámara da la velocidad de cada repetición en función de la posición (0 = inicio de la fase concéntrica,
//   1 = final). De ahí sale la aceleración: a = v·dv/dx.
// · Fuerza sobre la carga ≈ m·(g + a). Con el brazo de palanca de la variante d(x) (su curva de exigencia), el
//   momento producido es ∝ d(x)·(1 + a/g). En las últimas repeticiones de una serie dura ese momento se
//   acerca a tu máximo en cada ángulo: es tu curva de fuerza personal.
// · La región de estancamiento («sticking region») es donde la carga decelera (fuerza < peso) entre el primer
//   pico de velocidad y el final; varía mucho entre personas y por eso se mide en ti.
// · Si fallas donde la variante exige más (palanca peor), es lo esperable; si fallas en otra zona, es una
//   debilidad específica. Las variantes recomendadas cargan justo esa zona: la fuerza isométrica y la
//   hipertrofia regional son bastante específicas del ángulo y de la longitud muscular entrenados.
import { profile } from "./profiles.js";

export const BINS = 20;
export const REGION = ["inferior", "media", "superior"];
export const REGION_LABEL = { inferior: "Parte baja", media: "Zona media", superior: "Bloqueo / final" };
export const REGION_DONDE = { inferior: "en la parte baja", media: "en la zona media", superior: "en el bloqueo final" };
const G = 9.81;
const xs = Array.from({ length: BINS }, (_, i) => (i + 0.5) / BINS);
export const regionOf = (x) => (x < 1 / 3 ? "inferior" : x < 2 / 3 ? "media" : "superior");

// Curva de una repetición a partir de su perfil de velocidad por posición (vbins) y recorrido (m).
export function repCurve(rep, demanda = () => 1) {
  const v = rep.vbins; if (!v || v.length !== BINS || !(rep.rom > 0)) return null;
  const dx = rep.rom / BINS;
  const a = v.map((vi, i) => { const i0 = Math.max(0, i - 1), i1 = Math.min(BINS - 1, i + 1); const dv = (v[i1] - v[i0]) / ((i1 - i0) * dx); return vi * dv; });
  const ratio = a.map((ai) => 1 + ai / G);
  const cap = ratio.map((r, i) => Math.max(0, r) * demanda(xs[i]));
  // Definición clásica: entre el primer pico de velocidad y el primer mínimo local posterior, siempre que
  // después vuelva a acelerar (si solo frena hasta el final, es la frenada normal del bloqueo).
  const vmax = Math.max(...v); let ip = -1;
  for (let i = 1; i < BINS - 1; i++) if (v[i] >= v[i - 1] && v[i] >= v[i + 1] && v[i] > 0.5 * vmax) { ip = i; break; }
  let stick = null;
  if (ip >= 0) for (let i = ip + 1; i < BINS - 1; i++) {
    if (v[i] <= v[i - 1] && v[i] <= v[i + 1]) {
      const after = Math.max(...v.slice(i + 1)); if (after - v[i] >= 0.03 * vmax) stick = { x: xs[i], sev: (v[ip] - v[i]) / v[ip], region: regionOf(xs[i]) };
      break;
    }
  }
  // Variante sin caída de velocidad: la aceleración se hunde y se recupera (te «atascas» sin llegar a frenar).
  if (!stick) {
    // Solo antes del pico de velocidad: después, frenar es lo normal al acercarse al bloqueo.
    const amax = Math.max(...a.map(Math.abs)) || 1; let best = null; const iTop = v.indexOf(vmax);
    for (let i = 1; i < iTop; i++) {
      if (xs[i] < 0.1 || !(a[i] < a[i - 1] && a[i] <= a[i + 1])) continue;
      const L = Math.max(...a.slice(Math.max(0, i - 3), i)), R = Math.max(...a.slice(i + 1, Math.min(BINS, i + 4)));
      const depth = Math.min(L, R) - a[i];
      if (depth >= 0.15 * amax && (!best || depth > best.depth)) best = { i, depth };
    }
    if (best) stick = { x: xs[best.i], sev: Math.min(1, best.depth / (0.5 * amax)) * 0.5, region: regionOf(xs[best.i]), tipo: "aceleración" };
  }
  return { x: xs, v, a, ratio, cap, stick };
}

// Suma de las repeticiones de una serie: pesan más las últimas (más cerca del fallo). Una repetición que no
// completa el recorrido (< 80 % del de referencia) marca el fallo en el punto donde se paró.
export function setCurve(reps, demanda) {
  const romRef = Math.max(0, ...reps.slice(0, 3).map((r) => r.rom || 0));
  const cs = reps.map((r) => { if (romRef && r.rom && r.rom < 0.8 * romRef) { const x = Math.max(0.05, r.rom / romRef); return { failed: true, stick: { x, sev: 1, region: regionOf(x) } }; } return repCurve(r, demanda); }).filter(Boolean);
  const full = cs.filter((c) => !c.failed);
  if (!cs.length) return null;
  if (!full.length) { const hist = { inferior: 0, media: 0, superior: 0 }; cs.forEach((c) => (hist[c.stick.region] += 1)); return { cap: null, vel: null, hist, n: cs.length }; }
  return mergeCurves(cs, full);
}
function mergeCurves(all, cs) {
  const w = cs.map((_, i) => 1 + 2 * (i / Math.max(1, cs.length - 1)) ** 2);
  const sw = w.reduce((s, x) => s + x, 0);
  const cap = xs.map((_, i) => cs.reduce((s, c, k) => s + c.cap[i] * w[k], 0) / sw);
  const vel = xs.map((_, i) => cs.reduce((s, c, k) => s + c.v[i] * w[k], 0) / sw);
  const hist = { inferior: 0, media: 0, superior: 0 };
  all.forEach((c, k) => { if (c.stick) hist[c.stick.region] += (1 + 2 * (k / Math.max(1, all.length - 1)) ** 2) * Math.min(1, c.stick.sev * 4); });
  return { cap, vel, hist, n: all.length };
}

// Acumulado por ejercicio (media móvil exponencial entre sesiones). `manual` = región marcada a mano tras fallar.
export function accumulate(prev, sc, manual) {
  const out = prev ? { ...prev, hist: { ...prev.hist } } : { cap: null, vel: null, hist: { inferior: 0, media: 0, superior: 0 }, n: 0, manual: 0 };
  if (sc) {
    if (sc.cap) {
      const k = out.cap ? 0.3 : 1;
      out.cap = out.cap ? out.cap.map((c, i) => c + k * (sc.cap[i] - c)) : [...sc.cap];
      out.vel = out.vel ? out.vel.map((c, i) => c + k * (sc.vel[i] - c)) : [...sc.vel];
    }
    for (const r of REGION) out.hist[r] = out.hist[r] * 0.85 + sc.hist[r];
    out.n += sc.n;
  }
  if (manual) { for (const r of REGION) out.hist[r] *= 0.85; out.hist[manual] += 1; out.manual = (out.manual || 0) + 1; }
  out.upd = Date.now();
  return out;
}

// Interpretación + variantes biomecánicas para la zona débil.
export function analyze(ex, acc, extra = []) {
  const p = profile(ex, extra);
  if (!acc || (!acc.n && !acc.manual)) return { ok: false, texto: "Aún no hay repeticiones medidas ni fallos marcados en este ejercicio." };
  const tot = REGION.reduce((s, r) => s + acc.hist[r], 0);
  const region = tot > 0 ? REGION.reduce((a, b) => (acc.hist[b] > acc.hist[a] ? b : a)) : null;
  const share = tot > 0 && region ? acc.hist[region] / tot : 0;
  const dem = xs.map((x) => p.demanda(x)); const dmax = Math.max(...dem);
  const zoneIdx = region ? xs.map((x, i) => [x, i]).filter(([x]) => regionOf(x) === region).map(([, i]) => i) : [];
  const dZone = zoneIdx.length ? Math.max(...zoneIdx.map((i) => dem[i])) : 0;
  const coincide = dZone >= 0.85 * dmax;
  const capN = acc.cap ? (() => { const m = Math.max(...acc.cap) || 1; return acc.cap.map((c) => c / m); })() : null;
  const variantes = region ? variantsFor(p.pattern, region) : [];
  const texto = !region ? "Sin zona de fallo clara: tu fuerza es pareja en todo el recorrido."
    : coincide ? `Fallas sobre todo ${REGION_DONDE[region]} (${Math.round(share * 100)} %), justo donde esta variante exige más. Es esperable; para progresar, refuerza esa zona.`
    : `Fallas ${REGION_DONDE[region]} (${Math.round(share * 100)} %) aunque ahí la variante no es la más exigente: es una debilidad específica de ese ángulo.`;
  return { ok: true, region, share, coincide, texto, variantes, cap: capN, vel: acc.vel, demanda: dem.map((d) => d / dmax), x: xs, hist: acc.hist, n: acc.n, manual: acc.manual || 0 };
}

// [nombre, ejercicio de la biblioteca o null, por qué]
const V = {
  press: {
    inferior: [["Press banca con pausa (1 s)", "Press banca con pausa (1 s)", "Sin rebote elástico: produces fuerza desde el estiramiento, donde fallas."], ["Aperturas planas con mancuernas", "Aperturas planas con mancuernas", "Carga el pectoral alargado, justo en la zona débil."], ["Parciales en la mitad baja al final de la serie", null, "Reps parciales con el músculo largo: estímulo extra donde fallas (parciales alargadas)."]],
    media: [["Press plano agarre neutro", "Press plano agarre neutro", "El agarre neutro mejora la palanca del hombro a mitad de recorrido."], ["Pausa de 2 s a mitad de recorrido", null, "La fuerza isométrica mejora sobre todo en ±15–20° del ángulo entrenado."], ["Repeticiones 1¼ en la zona media", null, "Más tiempo bajo tensión justo en la transición pecho → tríceps."]],
    superior: [["Press cerrado con mancuernas", "Press cerrado con mancuernas", "Más tríceps en el bloqueo."], ["Press francés con mancuernas", "Press francés con mancuernas", "El tríceps decide el bloqueo: fortalécelo aislado."], ["Extensión de tríceps sobre la cabeza", "Extensión de tríceps sobre la cabeza", "Cabeza larga del tríceps estirada: más hipertrofia del extensor del bloqueo."]],
  },
  press_v: {
    inferior: [["Press militar con pausa abajo", null, "Arranca sin rebote desde la posición más difícil."], ["Press Arnold sentado", "Press Arnold sentado", "Más recorrido y deltoide anterior en la parte baja."]],
    media: [["Elevaciones laterales con mancuernas", "Elevaciones laterales con mancuernas", "Deltoide lateral, clave a la altura de la cabeza."], ["Pausa de 2 s a la altura de la frente", null, "Fuerza específica del ángulo donde te frenas."]],
    superior: [["Extensión de tríceps sobre la cabeza", "Extensión de tríceps sobre la cabeza", "El tríceps termina el press por encima de la cabeza."], ["Elevación en Y en banco inclinado", "Elevación en Y en banco inclinado", "Trapecio inferior y serrato: estabilidad del brazo arriba."]],
  },
  row: {
    inferior: [["Pullover con mancuerna en banco", "Pullover con mancuerna en banco", "Dorsal cargado en posición estirada."], ["Pausa de 2 s con el brazo estirado", null, "Arranque sin impulso desde el estiramiento."]],
    media: [["Remo con pecho apoyado en banco inclinado", "Remo con pecho apoyado en banco inclinado", "Sin impulso del tronco: la espalda mueve la carga en la zona media."], ["Repeticiones 1¼", null, "Más tiempo bajo tensión en la transición."]],
    superior: [["Remo pecho apoyado codos abiertos", "Remo pecho apoyado codos abiertos", "Romboides, trapecio medio y deltoide posterior: la retracción final."], ["Pausa de 2 s arriba", null, "Fuerza en la posición acortada donde se te escapa."]],
  },
  curl: {
    inferior: [["Curl inclinado con mancuernas", "Curl inclinado con mancuernas", "Bíceps estirado: más tensión al inicio del recorrido."], ["Curl predicador sobre el respaldo", "Curl predicador sobre el respaldo", "Tensión máxima con el codo casi extendido."]],
    media: [["Curl martillo", "Curl martillo", "Braquial y braquiorradial, más fuertes a 90°."], ["Pausa de 2 s a 90°", null, "Fuerza específica del ángulo de máxima palanca."]],
    superior: [["Curl araña en banco inclinado", "Curl araña en banco inclinado", "Tensión máxima con el bíceps acortado."], ["Curl concentrado", "Curl concentrado", "Codo fijo y apretón final sin trampa."]],
  },
  ext: {
    inferior: [["Extensión de tríceps sobre la cabeza", "Extensión de tríceps sobre la cabeza", "Cabeza larga estirada: más fuerza e hipertrofia en la parte baja."], ["Extensión de tríceps en banco inclinado", "Extensión de tríceps en banco inclinado", "Estiramiento de la cabeza larga con carga."]],
    media: [["Press francés con mancuernas", "Press francés con mancuernas", "Tríceps cargado en la zona media."], ["Pausa de 2 s con el antebrazo horizontal", null, "Fuerza en el ángulo donde frenas."]],
    superior: [["Press cerrado con mancuernas", "Press cerrado con mancuernas", "Bloqueo con carga alta."], ["Apretón de 1 s en extensión completa", null, "Tensión en la posición acortada."]],
  },
  legs: {
    inferior: [["Sentadilla goblet con talones elevados", "Sentadilla goblet con talones elevados", "Más flexión de rodilla abajo: cuádriceps en la zona débil."], ["Pausa de 2 s abajo", null, "Sin rebote: fuerza desde la posición más profunda."], ["Sentadilla búlgara con mancuernas", "Sentadilla búlgara con mancuernas", "Rango profundo con poca carga axial."]],
    media: [["Sentadilla split estática", "Sentadilla split estática", "Más estable: trabajas la zona media sin desequilibrio."], ["Repeticiones 1¼", null, "Más tiempo en la transición."]],
    superior: [["Hip thrust con mancuerna en banco", "Hip thrust con mancuerna en banco", "Glúteo en el cierre de cadera."], ["Subida al banco con mancuernas", "Subida al banco con mancuernas", "Extensión final de cadera y rodilla unilateral."]],
  },
  hinge: {
    inferior: [["Peso muerto rumano B-stance", "Peso muerto rumano B-stance", "Más estiramiento por pierna con menos carga total."], ["Pausa de 2 s abajo", null, "Isquios estirados bajo tensión, sin rebote."]],
    media: [["Pausa a la altura de la rodilla", null, "Fuerza en el punto de transición isquios → glúteo."], ["Curl femoral tumbado con mancuerna", "Curl femoral tumbado con mancuerna", "Isquios por la vía de la rodilla."]],
    superior: [["Hip thrust con mancuerna en banco", "Hip thrust con mancuerna en banco", "Glúteo en el bloqueo de cadera."], ["Hip thrust a una pierna en banco", "Hip thrust a una pierna en banco", "Cierre de cadera unilateral."]],
  },
  raise: {
    inferior: [["Elevación lateral tumbado de lado en banco", "Elevación lateral tumbado de lado en banco", "Desplaza la tensión al inicio, con el deltoide estirado."]],
    media: [["Elevación en Y en banco inclinado", "Elevación en Y en banco inclinado", "Deltoide lateral y posterior en el tramo medio."]],
    superior: [["Pausa de 1 s arriba", null, "Con mancuernas la palanca es máxima arriba: fallar ahí es lo normal. La pausa lo refuerza."], ["Parciales en la mitad baja al final", null, "Sigue acumulando estímulo cuando ya no llegas arriba."]],
  },
  fly: {
    inferior: [["Pausa de 2 s en el estiramiento", null, "Fuerza y estímulo en la posición alargada."]],
    media: [["Press plano agarre neutro", "Press plano agarre neutro", "Mismo músculo con mejor palanca en el tramo medio."]],
    superior: [["Corta el recorrido al 80 %", null, "Con mancuernas la tensión desaparece arriba: no aporta y alarga la serie."]],
  },
  hip: {
    inferior: [["Sentadilla búlgara con mancuernas", "Sentadilla búlgara con mancuernas", "Glúteo cargado en posición alargada."]],
    media: [["Pausa a mitad de recorrido", null, "Fuerza en el tramo donde frenas."]],
    superior: [["Pausa de 2 s arriba", null, "La variante ya exige más arriba: la pausa refuerza el cierre."]],
  },
  generic: {
    inferior: [["Pausa de 2 s abajo", null, "Fuerza sin rebote en la posición alargada."], ["Parciales alargadas al final de la serie", null, "Estímulo extra con el músculo largo."]],
    media: [["Pausa de 2 s en el punto débil", null, "La fuerza isométrica es específica del ángulo."], ["Repeticiones 1¼", null, "Más tiempo bajo tensión en la zona débil."]],
    superior: [["Apretón de 1 s al final", null, "Tensión en la posición acortada."]],
  },
};
const FAMILY = { press_h: "press", press_i: "press", press_v: "press_v", row: "row", pullover: "row", curl: "curl", ext_oh: "ext", ext_lying: "ext", squat: "legs", lunge: "legs", hinge: "hinge", raise_lat: "raise", raise_rear: "raise", fly: "fly", hip_thrust: "hip" };
export function variantsFor(pattern, region) { return (V[FAMILY[pattern] || "generic"][region] || V.generic[region]).map(([nombre, ex, por]) => ({ nombre, ex, por })); }
