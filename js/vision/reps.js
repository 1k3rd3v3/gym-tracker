// Detección de repeticiones y métricas por repetición a partir de la altura del punto seguido (m) en el tiempo.
// · En vivo: filtro de Kalman de aceleración constante (posición y velocidad sin retraso apreciable, tolera
//   fotogramas perdidos) y picos con histéresis: fondo → techo = fase concéntrica (la carga sube contra la
//   gravedad en todos los ejercicios con mancuernas); techo → fondo = excéntrica. Una pausa arriba también cierra.
// · Al cerrar cada repetición: suavizado RTS de todos sus fotogramas → recorrido, velocidad media concéntrica
//   (MCV), velocidad media propulsiva (MPV), pico, tiempos, perfil de velocidad por posición (20 tramos, para las
//   curvas de fuerza) e incertidumbre de la medida.
import { BINS } from "../science/curves.js";
import { OneEuro, KalmanCA, rtsSmooth } from "./filters.js";
import { repKinetics } from "../science/kinetics.js";
export { OneEuro };

const G = 9.81;
export class RepCounter {
  // r: varianza de la medida de posición (m²). q: densidad del «jerk» del modelo (m²/s⁵).
  constructor({ minRom = 0.05, pauseTop = 0.7, r = 4e-5, q = 60, qProf = 350, thrK = 0.02 } = {}) {
    this.minRom = minRom; this.pauseTop = pauseTop; this.r = r; this.q = q; this.qProf = qProf; this.thrK = thrK; this.kf = new KalmanCA({ q, r });
    this.buf = []; this.mode = null; this.reps = []; this.lastTop = null; this.lastMotion = 0; this.lo = null; this.hi = null; this.cand = null; this.bottom = null;
  }
  setNoise(r) { if (r > 0 && isFinite(r)) { this.r = r; this.kf.r = r; } }
  // Masa del sistema (kg) para calcular fuerza y potencia de cada repetición.
  setMass(m) { this.mass = m > 0 ? m : null; }
  get h() { const r = this.reps.length ? this.reps.slice(-3).reduce((s, x) => s + x.rom, 0) / Math.min(3, this.reps.length) : this.minRom * 1.5; return Math.max(0.012, 0.18 * r); }
  // Varianza efectiva de cada medida: peor cuanto menos visible está el punto.
  rOf(vis) { const v = Math.max(0.2, Math.min(1, vis ?? 1)); return this.r / (v * v); }
  // Devuelve la repetición si se acaba de cerrar una. `aux`: datos del fotograma para el análisis técnico.
  push(t, zRaw, ang = null, vis = 1, aux = null) {
    if (!isFinite(zRaw)) return null;
    const st = this.kf.step(t, zRaw, this.rOf(vis)); const y = st.x;
    const s = { t, z: zRaw, y, v: st.v, ang, vis, aux }; this.buf.push(s);
    while (this.buf.length && t - this.buf[0].t > 14) this.buf.shift();
    // Movimiento real: más de 2 cm en los últimos 0,4 s (o velocidad clara). El ruido de la medida no cuenta.
    let j = this.buf.length - 1; while (j > 0 && t - this.buf[j].t < 0.4) j--;
    if (Math.abs(y - this.buf[j].y) > 0.02 || Math.abs(st.v) > 0.2) this.lastMotion = t;
    if (this.mode == null) {
      // Primer movimiento: umbral mayor que el ruido para no tomar el temblor en reposo por una bajada.
      const h0 = Math.max(this.h, Math.min(0.03, 0.6 * this.minRom), 4 * Math.sqrt(this.r));
      if (!this.lo || y < this.lo.y) this.lo = s; if (!this.hi || y > this.hi.y) this.hi = s;
      if (y - this.lo.y > h0) { this.mode = "up"; this.bottom = this.lo; this.cand = s; this.peakT = t; }
      else if (this.hi.y - y > h0) { this.mode = "down"; this.lastTop = this.hi; this.cand = s; }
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
    const t0w = Math.max(b.t - 0.45, this.lastTop ? this.lastTop.t : -Infinity), t1w = top.t + 0.3;
    const win = this.buf.filter((s) => s.t >= t0w && s.t <= t1w); if (win.length < 6) return null;
    const ts = win.map((s) => s.t); const sm = rtsSmooth(ts, win.map((s) => s.z), win.map((s) => this.rOf(s.vis)), this.q);
    const x = sm.x, v = sm.v, a = sm.a;
    // Fondo y techo reales (suavizados) dentro de la ventana.
    let ib = 0; for (let i = 0; i < win.length; i++) if (ts[i] <= top.t && x[i] < x[ib]) ib = i;
    let it = ib; for (let i = ib; i < win.length; i++) if (x[i] > x[it]) it = i;
    if (it <= ib + 2) return null;
    let ip = ib; for (let i = ib; i <= it; i++) if (v[i] > v[ip]) ip = i; const pv = v[ip];
    if (!(pv > 0.02)) return null;
    // Límites de la fase concéntrica: donde la velocidad vuelve a ser indistinguible de 0. El umbral se adapta a la
    // incertidumbre real del filtro en cada instante (2,5 σ) con un mínimo del 2 % del pico: así no se recortan los
    // extremos lentos (que inflarían la velocidad y la potencia medias) ni se cuela el ruido de la pausa.
    const thrAt = (i) => Math.max(0.01, this.thrK * pv, (this.sigK ?? 2.5) * (sm.vsd[i] || 0)); const thr = thrAt(ip);
    let i0 = ib; for (let i = ip; i >= ib; i--) if (v[i] < thrAt(i)) { i0 = i; break; }
    let i1 = it; for (let i = ip; i <= it; i++) if (v[i] < thrAt(i)) { i1 = i; break; }
    // Si la velocidad baja del umbral en una zona de frenada pero luego vuelve a subir, la fase concéntrica sigue.
    for (let i = i1; i <= it; i++) if (v[i] > Math.max(thr * 2, 0.25 * pv)) { i1 = it; for (let j = it; j > i; j--) if (v[j] > thrAt(j)) { i1 = j; break; } break; }
    // Tramos ocultos bajo el umbral (arranque y final lentos): se extrapolan con la aceleración en el punto de corte.
    // Si v crece como (t−t₀)ⁿ con n entre 1 y 2, el tramo dura entre v/a y 2v/a: se toma 1,5·v/a y su recorrido ≈ 0,4·v·τ.
    const w0 = ts[i1] - ts[i0];
    let tau0 = a[i0] > 0.05 ? Math.min(0.4, (1.5 * Math.max(0, v[i0])) / a[i0]) : 0, tau1 = a[i1] < -0.05 ? Math.min(0.4, (1.5 * Math.max(0, v[i1])) / -a[i1]) : 0;
    if (tau0 + tau1 > 0.3 * w0) { const k = (0.3 * w0) / (tau0 + tau1); tau0 *= k; tau1 *= k; }
    const conDur = w0 + tau0 + tau1; const disp = x[i1] - x[i0] + 0.4 * (Math.max(0, v[i0]) * tau0 + Math.max(0, v[i1]) * tau1); const rom = x[it] - x[ib];
    const ref = this.reps.length ? this.reps.slice(0, 3).reduce((s, r) => s + r.rom, 0) / Math.min(3, this.reps.length) : 0;
    if (rom < this.minRom || (ref && rom < 0.35 * ref)) return null;
    if (!(conDur > 0.12) || conDur > 10 || !(disp > 0)) return null;
    // Fase propulsiva: hasta que la deceleración supera a la gravedad (la carga «vuela»).
    let ipe = i1; for (let i = ip; i <= i1; i++) if (a[i] < -G) { ipe = i; break; }
    const mpv = ipe > i0 ? (x[ipe] - x[i0]) / Math.max(1e-3, ts[ipe] - ts[i0]) : disp / conDur;
    // Perfil de velocidad por posición: segundo suavizado más «fino» (q alto) para no borrar la zona de frenada;
    // el ruido que queda se promedia luego entre repeticiones y series en la curva de fuerza.
    const sp = rtsSmooth(ts, win.map((s) => s.z), win.map((s) => this.rOf(s.vis)), this.qProf);
    const bins = Array(BINS).fill(0), cnt = Array(BINS).fill(0);
    for (let i = i0; i <= i1; i++) { const u = (sp.x[i] - x[i0]) / Math.max(1e-6, disp); const k = Math.min(BINS - 1, Math.max(0, Math.floor(u * BINS))); bins[k] += Math.max(0, sp.v[i]); cnt[k]++; }
    for (let k = 0; k < BINS; k++) bins[k] = cnt[k] ? bins[k] / cnt[k] : null;
    for (let k = 0; k < BINS; k++) if (bins[k] == null) { let lo = k - 1; while (lo >= 0 && bins[lo] == null) lo--; let hi = k + 1; while (hi < BINS && bins[hi] == null) hi++; bins[k] = lo >= 0 && hi < BINS ? (bins[lo] + bins[hi]) / 2 : lo >= 0 ? bins[lo] : hi < BINS ? bins[hi] : 0; }
    // Ruido real de la medida en esta repetición (residuo frente a la trayectoria suavizada) → incertidumbre de la MCV.
    const res = win.map((s, i) => s.z - x[i]); const sig = Math.sqrt(res.reduce((s2, e) => s2 + e * e, 0) / res.length);
    // Excéntrica real: desde que la carga empieza a bajar (no desde el techo, que incluye la pausa de arriba) hasta que
    // la velocidad vuelve a ~0 abajo. Con la velocidad filtrada del Kalman y dos umbrales (entrar/salir).
    let eccDur = null, pausaAbajo = Math.max(0, ts[i0] - ts[ib]);
    if (this.lastTop) {
      // Misma técnica que en la concéntrica: suavizado RTS del tramo, límites donde la velocidad deja de distinguirse
      // de 0 (2,5 σ) y tramos lentos de los extremos extrapolados con la aceleración (τ ≈ 1,5·v/a).
      const ecc = this.buf.filter((s) => s.t >= this.lastTop.t - 0.2 && s.t <= ts[i0]);
      if (ecc.length >= 6) {
        const te = ecc.map((s) => s.t); const se = rtsSmooth(te, ecc.map((s) => s.z), ecc.map((s) => this.rOf(s.vis)), this.q);
        const pvRef = this.reps.length ? this.reps[this.reps.length - 1].pv : pv; const hiE = Math.max(0.03, 0.08 * pvRef);
        const loE = (k) => Math.max(0.012, 0.025 * pvRef, 2.5 * (se.vsd[k] || 0));
        let km = 0; for (let k = 0; k < ecc.length; k++) if (se.v[k] < se.v[km]) km = k;
        if (se.v[km] < -hiE) {
          let a0 = km; while (a0 > 0 && se.v[a0 - 1] < -loE(a0 - 1)) a0--;
          let k1 = km; while (k1 < ecc.length - 1 && se.v[k1 + 1] < -loE(k1 + 1)) k1++;
          const t0 = se.a[a0] < -0.05 ? Math.min(0.4, (1.5 * Math.abs(se.v[a0])) / -se.a[a0]) : 0, t1 = se.a[k1] > 0.05 ? Math.min(0.4, (1.5 * Math.abs(se.v[k1])) / se.a[k1]) : 0;
          eccDur = te[k1] - te[a0] + t0 + t1; pausaAbajo = Math.max(0, ts[i0] - tau0 - (te[k1] + t1));
        }
      }
      if (eccDur == null) eccDur = Math.max(0, ts[ib] - this.lastTop.t);
    }
    const seg = win.slice(i0, i1 + 1); const angs = win.slice(ib, it + 1).map((s) => s.ang).filter((q) => q != null);
    const rep = {
      i: this.reps.length + 1, t0: ts[i0], t1: ts[i1], tBottom: ts[ib], tTop: ts[it], rom, romDeg: angs.length ? Math.max(...angs) - Math.min(...angs) : null,
      mcv: disp / conDur, mpv, pv, tpv: ts[ip] - ts[i0], conDur, eccDur,
      pausaAbajo, vbins: bins.map((q) => Math.round(q * 1000) / 1000), vis: seg.reduce((s2, q) => s2 + q.vis, 0) / seg.length,
      ruido: sig, err: (Math.SQRT2 * sig) / Math.sqrt(Math.max(1, (i1 - i0) / 4)) / conDur,
      aux: win.slice(ib, it + 1).map((s) => s.aux).filter(Boolean), auxEcc: this.lastTop ? this.buf.filter((s) => s.t >= this.lastTop.t && s.t <= ts[ib]).map((s) => s.aux).filter(Boolean) : [],
    };
    // Cinética (fuerza y potencia) con el suavizado fino, que conserva los picos de aceleración.
    const kin = this.mass ? repKinetics(ts, sp.v, sp.a, i0, i1, ipe, this.mass, { tau0, tau1, v0: Math.max(0, v[i0]), v1: Math.max(0, v[i1]) }) : null;
    if (kin) Object.assign(rep, kin, { masa: this.mass });
    this.reps.push(rep); return rep;
  }
  idleFor(t) { return t - this.lastMotion; }
  // Fase actual para la interfaz: «sube», «baja» o «quieto», con la velocidad filtrada.
  phase() {
    const s = this.buf[this.buf.length - 1]; if (!s) return { fase: "quieto", v: 0 };
    const rec = this.buf.filter((q) => s.t - q.t <= 0.2); const v = rec.reduce((a, q) => a + q.v, 0) / rec.length;
    return { fase: v > 0.07 ? "sube" : v < -0.07 ? "baja" : "quieto", v, y: s.y };
  }
  // Trayectoria reciente para dibujar
  trail(sec = 3) { const t = this.buf.length ? this.buf[this.buf.length - 1].t : 0; return this.buf.filter((s) => t - s.t <= sec); }
}
