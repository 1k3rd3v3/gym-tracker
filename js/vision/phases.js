// Fases del movimiento en tiempo real y regulación (tempo y profundidad).
//
// Base biomecánica: con pesos libres la resistencia es la gravedad, así que en todos los patrones de la app la fase
// CONCÉNTRICA del músculo principal es la que sube la carga (aumenta su energía potencial) y la EXCÉNTRICA la que la
// baja. Además, el punto más bajo del recorrido de la carga coincide con la posición ALARGADA del músculo principal
// (pecho con las mancuernas abajo en el press, bíceps con el codo extendido, glúteo y cuádriceps abajo en la sentadilla,
// isquios abajo en el peso muerto rumano…). Excepción conocida: en el curl femoral tumbado la carga solo sube hasta ~90°
// de flexión de rodilla; más allá la gravedad deja de oponerse (se documenta y se prueba).
// Estados: «excentrica» (baja) → «abajo» (transición/estiramiento) → «concentrica» (sube) → «arriba» (bloqueo/pausa).
//
// Regulación (evidencia):
// · Tempo: duraciones de repetición de 0,5 a 8 s dan una hipertrofia parecida (Schoenfeld et al. 2015); por debajo de
//   ~1 s de bajada se pierde control y la medida empeora, así que el objetivo práctico es una excéntrica de ~2 s y se
//   avisa por debajo de 1 s. La concéntrica, con intención máxima (González-Badillo et al. 2014).
// · Profundidad: el recorrido completo y el trabajo en posición alargada dan igual o más hipertrofia (Pedrosa 2022;
//   Maeo 2021, 2023; Wolf 2023). Objetivo: llegar al ≥ 92 % de tu mejor recorrido de la serie; aviso si te quedas < 80 %.
export const FASE = { excentrica: "Bajando", abajo: "Estiramiento", concentrica: "Subiendo", arriba: "Arriba" };
export const COLOR = { excentrica: "#64D2FF", abajo: "#F4F4F5", concentrica: "#FF453A", arriba: "#8E8E93" };

export class PhaseTracker {
  constructor({ eccTarget = 2, eccMin = 1, depthTarget = 0.92, depthShort = 0.8 } = {}) {
    Object.assign(this, { eccTarget, eccMin, depthTarget, depthShort });
    this.fase = "arriba"; this.since = null; this.pend = null; this.top = null; this.bottom = null; this.rom = null; this.pvRef = 0.4;
    this.maxDepth = 0; this.signaled = false; this.last = {}; this.events = [];
  }
  // Referencias de la serie (de las repeticiones ya medidas): techo, fondo y velocidad pico típica.
  setRef({ top, rom, pv }) { if (rom > 0) { this.rom = rom; this.top = top; this.bottom = top - rom; } if (pv > 0) this.pvRef = pv; }
  // y: altura filtrada (m), v: velocidad filtrada (m/s). Devuelve el estado actual.
  // Dos umbrales (histéresis): se entra en una fase en movimiento con |v| > umbral alto y se sale con |v| < umbral bajo;
  // el inicio se fecha hacia atrás hasta donde |v| superó el umbral bajo, así el tempo medido es la fase completa.
  update(t, y, v) {
    if (this.since == null) this.since = t;
    (this.hist ||= []).push({ t, v }); while (this.hist.length && t - this.hist[0].t > 2.5) this.hist.shift();
    if (this.rom && y > this.top) { this.top = y; this.bottom = y - this.rom; }
    const hi = Math.max(0.03, 0.12 * this.pvRef), lo = Math.max(0.012, 0.035 * this.pvRef);
    const depth = this.rom ? Math.max(0, Math.min(1.2, (this.top - y) / this.rom)) : null;
    const stat = (from) => (from === "excentrica" ? "abajo" : from === "concentrica" ? "arriba" : depth != null && depth > 0.6 ? "abajo" : depth != null ? "arriba" : this.fase);
    let want = this.fase;
    if (this.fase === "excentrica") { if (v > -lo) want = v > hi ? "concentrica" : stat("excentrica"); }
    else if (this.fase === "concentrica") { if (v < lo) want = v < -hi ? "excentrica" : stat("concentrica"); }
    else want = v < -hi ? "excentrica" : v > hi ? "concentrica" : this.fase;
    if (want !== this.fase) {
      if (!this.pend || this.pend.f !== want) this.pend = { f: want, t };
      if (t - this.pend.t >= 0.06) {
        let start = this.pend.t;
        if (want === "excentrica" || want === "concentrica") { const sg = want === "excentrica" ? -1 : 1; for (let i = this.hist.length - 1; i >= 0; i--) { const h = this.hist[i]; if (h.t > this.pend.t) continue; if (sg * h.v < lo) { start = h.t; break; } start = h.t; } }
        this.change(want, Math.max(this.since, start), depth);
      }
    } else this.pend = null;
    if (this.fase === "excentrica" && depth != null) {
      this.maxDepth = Math.max(this.maxDepth, depth);
      if (!this.signaled && depth >= this.depthTarget) { this.signaled = true; this.events.push({ k: "profundidad", t }); }
    }
    return { fase: this.fase, etiqueta: FASE[this.fase], color: COLOR[this.fase], t: t - this.since, depth, eccTarget: this.eccTarget, eccMin: this.eccMin };
  }
  change(f, t, depth) {
    const prev = this.fase, dur = t - this.since; this.last[prev] = dur;
    if (prev === "excentrica") {
      // Bajada terminada: ¿llegó a la profundidad? ¿fue controlada?
      if (this.rom && this.maxDepth < this.depthShort && this.maxDepth > 0.25) this.events.push({ k: "corto", t, depth: this.maxDepth });
      if (dur < this.eccMin && this.rom) this.events.push({ k: "rapida", t, dur });
    }
    if (f === "excentrica") { this.maxDepth = depth || 0; this.signaled = false; }
    this.fase = f; this.since = t; this.pend = null;
  }
  // Eventos pendientes (los consume la interfaz).
  take() { const e = this.events; this.events = []; return e; }
}
