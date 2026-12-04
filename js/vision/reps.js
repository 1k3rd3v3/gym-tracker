// Detección de repeticiones y métricas por repetición a partir de la altura del punto seguido (m) en el tiempo.
// · Filtro One Euro: suaviza el temblor del modelo sin añadir retraso cuando hay movimiento rápido.
// · Picos con histéresis: fondo → techo = fase concéntrica (la carga sube contra la gravedad en todos los
//   ejercicios con mancuernas); techo → fondo = excéntrica. Una pausa arriba también cierra la repetición.
// · Por repetición: recorrido (m y grados), velocidad media propulsiva/concéntrica (MCV), pico, duración y el
//   perfil de velocidad por posición (20 tramos) que usan las curvas de fuerza.
import { BINS } from "../science/curves.js";

export class OneEuro {
  constructor(minCutoff = 1.5, beta = 0.4, dCutoff = 1.0) { Object.assign(this, { minCutoff, beta, dCutoff, x: null, dx: 0, t: null }); }
  static alpha(cut, dt) { const tau = 1 / (2 * Math.PI * cut); return 1 / (1 + tau / dt); }
  filter(x, t) {
    if (this.t == null) { this.t = t; this.x = x; return x; }
    const dt = Math.max(1e-3, t - this.t); this.t = t;
    const dx = (x - this.x) / dt; this.dx += OneEuro.alpha(this.dCutoff, dt) * (dx - this.dx);
    const cut = this.minCutoff + this.beta * Math.abs(this.dx); this.x += OneEuro.alpha(cut, dt) * (x - this.x); return this.x;
  }
}

const smooth = (a, k = 2) => a.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - k); j <= Math.min(a.length - 1, i + k); j++) { s += a[j]; n++; } return s / n; });

export class RepCounter {
  constructor({ minRom = 0.05, pauseTop = 0.7 } = {}) {
    this.minRom = minRom; this.pauseTop = pauseTop; this.f = new OneEuro(); this.buf = []; this.mode = null; this.reps = []; this.lastTop = null; this.lastMotion = 0;
    this.lo = null; this.hi = null; this.cand = null; this.bottom = null;
  }
  get h() { const r = this.reps.length ? this.reps.slice(-3).reduce((s, x) => s + x.rom, 0) / Math.min(3, this.reps.length) : this.minRom * 1.5; return Math.max(0.012, 0.18 * r); }
  // Devuelve la repetición si se acaba de cerrar una.
  push(t, yRaw, ang = null, vis = 1) {
    const y = this.f.filter(yRaw, t); const s = { t, y, ang, vis }; this.buf.push(s);
    while (this.buf.length && t - this.buf[0].t > 12) this.buf.shift();
    const prev = this.buf[this.buf.length - 2]; if (prev && Math.abs(y - prev.y) / Math.max(1e-3, t - prev.t) > 0.04) this.lastMotion = t;
    if (this.mode == null) {
      if (!this.lo || y < this.lo.y) this.lo = s; if (!this.hi || y > this.hi.y) this.hi = s;
      if (y - this.lo.y > this.h) { this.mode = "up"; this.bottom = this.lo; this.cand = s; this.peakT = t; }
      else if (this.hi.y - y > this.h) { this.mode = "down"; this.lastTop = this.hi; this.cand = s; }
      return null;
    }
    if (this.mode === "up") {
      // El máximo se actualiza siempre, pero la «pausa» solo se reinicia si sube de verdad (> 5 mm): el ruido no cuenta.
      if (y > this.cand.y + 0.005 || this.peakT == null) this.peakT = t;
      if (y >= this.cand.y) this.cand = s;
      const fell = this.cand.y - y > this.h, paused = t - this.peakT > this.pauseTop && Math.abs(y - this.cand.y) < this.h / 2 && this.cand.y - this.bottom.y > this.minRom;
      if (fell || paused) { const rep = this.close(this.bottom, this.cand); this.mode = "down"; this.lastTop = this.cand; this.cand = s; this.peakT = null; return rep; }
    } else {
      if (y <= this.cand.y) this.cand = s;
      if (y - this.cand.y > this.h) { this.bottom = this.cand; this.mode = "up"; this.cand = s; this.peakT = t; }
    }
    return null;
  }
  close(b, top) {
    const seg = this.buf.filter((s) => s.t >= b.t && s.t <= top.t); if (seg.length < 4) return null;
    const rom = top.y - b.y; const ref = this.reps.length ? this.reps.slice(0, 3).reduce((s, r) => s + r.rom, 0) / Math.min(3, this.reps.length) : 0;
    if (rom < this.minRom || (ref && rom < 0.35 * ref)) return null;
    const ys = smooth(seg.map((s) => s.y), 1); const ts = seg.map((s) => s.t);
    const v = smooth(ys.map((_, i) => { const a = Math.max(0, i - 1), c = Math.min(ys.length - 1, i + 1); return (ys[c] - ys[a]) / Math.max(1e-3, ts[c] - ts[a]); }), 1);
    const pv = Math.max(...v); const thr = Math.max(0.03, 0.1 * pv);
    let i0 = v.findIndex((x) => x > thr); let i1 = v.length - 1 - [...v].reverse().findIndex((x) => x > thr);
    if (i0 < 0 || i1 <= i0) { i0 = 0; i1 = v.length - 1; }
    const conDur = ts[i1] - ts[i0]; const disp = ys[i1] - ys[i0];
    if (!(conDur > 0.12) || conDur > 10) return null;
    // Perfil de velocidad por posición
    const bins = Array(BINS).fill(0), cnt = Array(BINS).fill(0);
    for (let i = i0; i <= i1; i++) { const x = (ys[i] - ys[i0]) / Math.max(1e-6, disp); const k = Math.min(BINS - 1, Math.max(0, Math.floor(x * BINS))); bins[k] += Math.max(0, v[i]); cnt[k]++; }
    for (let k = 0; k < BINS; k++) bins[k] = cnt[k] ? bins[k] / cnt[k] : null;
    for (let k = 0; k < BINS; k++) if (bins[k] == null) { let a = k - 1; while (a >= 0 && bins[a] == null) a--; let c = k + 1; while (c < BINS && bins[c] == null) c++; bins[k] = a >= 0 && c < BINS ? (bins[a] + bins[c]) / 2 : a >= 0 ? bins[a] : c < BINS ? bins[c] : 0; }
    const angs = seg.map((s) => s.ang).filter((x) => x != null);
    const rep = { i: this.reps.length + 1, t0: ts[i0], t1: ts[i1], rom: disp, romDeg: angs.length ? Math.max(...angs) - Math.min(...angs) : null, mcv: disp / conDur, pv, conDur,
      eccDur: this.lastTop ? Math.max(0, b.t - this.lastTop.t) : null, vbins: bins.map((x) => Math.round(x * 1000) / 1000), vis: seg.reduce((s, x) => s + x.vis, 0) / seg.length };
    this.reps.push(rep); return rep;
  }
  idleFor(t) { return t - this.lastMotion; }
  // Trayectoria reciente para dibujar
  trail(sec = 3) { const t = this.buf.length ? this.buf[this.buf.length - 1].t : 0; return this.buf.filter((s) => t - s.t <= sec); }
}
