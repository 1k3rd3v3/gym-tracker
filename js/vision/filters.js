// Filtros para la señal de la cámara.
// · One Euro: suaviza el temblor de los 33 puntos sin retrasar los movimientos rápidos (para dibujar y para ángulos).
// · Kalman de aceleración constante (posición, velocidad, aceleración) con paso de tiempo variable: sigue la
//   mancuerna en vivo aunque se pierdan fotogramas, y da la velocidad sin derivar ruido.
// · Suavizador de Rauch–Tung–Striebel (RTS): al cerrar cada repetición se recalcula hacia atrás con todos los
//   fotogramas de la repetición. Es el estimador óptimo con esos datos (usa el «futuro» de cada punto), así la
//   velocidad media, el pico y el perfil por posición salen mucho más precisos que con diferencias finitas.

export class OneEuro {
  constructor(minCutoff = 1.5, beta = 0.4, dCutoff = 1.0) { Object.assign(this, { minCutoff, beta, dCutoff, x: null, dx: 0, t: null }); }
  static alpha(cut, dt) { const tau = 1 / (2 * Math.PI * cut); return 1 / (1 + tau / dt); }
  filter(x, t) {
    if (this.t == null || !isFinite(this.x)) { this.t = t; this.x = x; this.dx = 0; return x; }
    const dt = Math.max(1e-3, t - this.t); this.t = t;
    const dx = (x - this.x) / dt; this.dx += OneEuro.alpha(this.dCutoff, dt) * (dx - this.dx);
    const cut = this.minCutoff + this.beta * Math.abs(this.dx); this.x += OneEuro.alpha(cut, dt) * (x - this.x); return this.x;
  }
  reset() { this.t = null; this.x = null; this.dx = 0; }
}

// Suavizado de los 33 puntos (x, y, z) con un One Euro por coordenada. Los puntos poco visibles se suavizan más
// (cutoff menor) para que no «salten» al ocultarse un instante.
export class LandmarkSmoother {
  constructor({ minCutoff = 1.2, beta = 0.35, n = 33 } = {}) { this.f = Array.from({ length: n }, () => [0, 1, 2].map(() => new OneEuro(minCutoff, beta))); this.minCutoff = minCutoff; }
  apply(pts, t) {
    if (!pts) return null;
    return pts.map((p, i) => {
      const fs = this.f[i]; if (!fs) return p; const vis = p.visibility ?? 1; const mc = this.minCutoff * (vis < 0.5 ? 0.35 : vis < 0.75 ? 0.7 : 1);
      for (const f of fs) f.minCutoff = mc;
      return { x: fs[0].filter(p.x, t), y: fs[1].filter(p.y, t), z: fs[2].filter(p.z ?? 0, t), visibility: vis };
    });
  }
  reset() { this.f.forEach((fs) => fs.forEach((f) => f.reset())); }
}

// ── Kalman 1D de aceleración constante ──
// Estado [p, v, a]; ruido de proceso de «jerk» blanco con densidad q (m²/s⁵); medida de posición con varianza r (m²).
const F = (dt) => [[1, dt, (dt * dt) / 2], [0, 1, dt], [0, 0, 1]];
const Qm = (dt, q) => { const d2 = dt * dt, d3 = d2 * dt, d4 = d3 * dt, d5 = d4 * dt; return [[(q * d5) / 20, (q * d4) / 8, (q * d3) / 6], [(q * d4) / 8, (q * d3) / 3, (q * d2) / 2], [(q * d3) / 6, (q * d2) / 2, q * dt]]; };
const mm = (A, B) => A.map((r) => B[0].map((_, j) => r.reduce((s, x, k) => s + x * B[k][j], 0)));
const mv = (A, x) => A.map((r) => r.reduce((s, y, k) => s + y * x[k], 0));
const tr = (A) => A[0].map((_, j) => A.map((r) => r[j]));
const add = (A, B) => A.map((r, i) => r.map((x, j) => x + B[i][j]));
const sub = (A, B) => A.map((r, i) => r.map((x, j) => x - B[i][j]));
function inv3(m) {
  const [a, b, c] = m[0], [d, e, f] = m[1], [g, h, i] = m[2];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g; const det = a * A + b * B + c * C; if (Math.abs(det) < 1e-30) return null;
  return [[A / det, -(b * i - c * h) / det, (b * f - c * e) / det], [B / det, (a * i - c * g) / det, -(a * f - c * d) / det], [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]];
}

export class KalmanCA {
  constructor({ q = 60, r = 4e-5 } = {}) { this.q = q; this.r = r; this.x = null; this.P = null; this.t = null; }
  reset() { this.x = null; this.P = null; this.t = null; }
  // Devuelve el estado filtrado {x, v, a, t} y la innovación normalizada (para detectar saltos).
  step(t, z, r = this.r) {
    if (this.x == null) { this.x = [z, 0, 0]; this.P = [[r, 0, 0], [0, 1, 0], [0, 0, 25]]; this.t = t; return { x: z, v: 0, a: 0, nis: 0 }; }
    const dt = Math.min(0.5, Math.max(1e-3, t - this.t)); this.t = t;
    const Fm = F(dt); const xp = mv(Fm, this.x); const Pp = add(mm(mm(Fm, this.P), tr(Fm)), Qm(dt, this.q));
    const S = Pp[0][0] + r; const y = z - xp[0]; const K = [Pp[0][0] / S, Pp[1][0] / S, Pp[2][0] / S];
    this.x = [xp[0] + K[0] * y, xp[1] + K[1] * y, xp[2] + K[2] * y];
    this.P = Pp.map((row, i) => row.map((v, j) => v - K[i] * Pp[0][j]));
    return { x: this.x[0], v: this.x[1], a: this.x[2], nis: (y * y) / S };
  }
}

// Filtro hacia delante + suavizado RTS hacia atrás sobre una serie (t, z, r). Devuelve posición, velocidad y aceleración.
export function rtsSmooth(ts, zs, rs, q = 60) {
  const n = ts.length; if (!n) return { x: [], v: [], a: [], vsd: [] };
  const xf = [], Pf = [], xp = [], Pp = [], Fs = [];
  let x = [zs[0], 0, 0], P = [[rs[0], 0, 0], [0, 1, 0], [0, 0, 25]];
  for (let k = 0; k < n; k++) {
    if (k > 0) { const dt = Math.min(0.5, Math.max(1e-3, ts[k] - ts[k - 1])); const Fm = F(dt); Fs[k] = Fm; x = mv(Fm, x); P = add(mm(mm(Fm, P), tr(Fm)), Qm(dt, q)); }
    xp[k] = x; Pp[k] = P;
    const S = P[0][0] + rs[k]; const y = zs[k] - x[0]; const K = [P[0][0] / S, P[1][0] / S, P[2][0] / S];
    x = [x[0] + K[0] * y, x[1] + K[1] * y, x[2] + K[2] * y]; P = P.map((row, i) => row.map((v, j) => v - K[i] * P[0][j]));
    xf[k] = x; Pf[k] = P;
  }
  const xs = Array(n); xs[n - 1] = xf[n - 1]; let Ps = Pf[n - 1]; const vsd = Array(n); vsd[n - 1] = Math.sqrt(Math.max(0, Ps[1][1]));
  for (let k = n - 2; k >= 0; k--) {
    const Pi = inv3(Pp[k + 1]); if (!Pi) { xs[k] = xf[k]; vsd[k] = Math.sqrt(Math.max(0, Pf[k][1][1])); continue; }
    const C = mm(mm(Pf[k], tr(Fs[k + 1])), Pi);
    const dx = xs[k + 1].map((v, i) => v - xp[k + 1][i]);
    xs[k] = xf[k].map((v, i) => v + C[i].reduce((s, c, j) => s + c * dx[j], 0));
    Ps = add(Pf[k], mm(mm(C, sub(Ps, Pp[k + 1])), tr(C))); vsd[k] = Math.sqrt(Math.max(0, Ps[1][1]));
  }
  // vsd: desviación típica de la velocidad suavizada en cada instante (incertidumbre del propio filtro).
  return { x: xs.map((s) => s[0]), v: xs.map((s) => s[1]), a: xs.map((s) => s[2]), vsd };
}

// Ruido de una señal casi quieta o lenta: MAD de la segunda diferencia (robusto a los movimientos).
// Para ruido blanco de desviación σ, la segunda diferencia tiene desviación σ·√6.
export function noiseSigma(zs) {
  if (zs.length < 6) return null; const d = []; for (let i = 2; i < zs.length; i++) d.push(Math.abs(zs[i] - 2 * zs[i - 1] + zs[i - 2]));
  d.sort((a, b) => a - b); const mad = d[Math.floor(d.length / 2)]; return (mad * 1.4826) / Math.sqrt(6);
}
