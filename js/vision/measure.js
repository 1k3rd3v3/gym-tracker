// Medición métrica de la figura: de los puntos del modelo a centímetros fiables.
//
// MediaPipe da dos juegos de puntos: en la IMAGEN (x, y normalizados, muy precisos en el plano de la cámara) y en
// 3D «world» (metros, centrados en la cadera, con una profundidad estimada bastante ruidosa). Aquí se combinan:
// · Escala: los segmentos del cuerpo miden lo mismo en 3D que en la imagen por un factor (cámara lejana ≈
//   proyección débil). k = mediana(longitud 3D en el plano / longitud en la imagen) → metros por unidad de imagen.
//   Se corrige por tu altura real y por la profundidad del lado que se mide (el brazo cercano se ve más grande).
// · Altura del punto seguido medida en la imagen (en el sistema fijo de la cámara, sin anclar a otra articulación
//   que añada su propio ruido) y en 3D. Se fusionan con pesos inversos a su ruido, que se mide mientras estás
//   quieto antes de la serie. En la práctica la imagen es 2–4 veces menos ruidosa: la velocidad sale mucho más limpia.
// · Huesos rígidos: la longitud de cada hueso se calibra (mediana) y en cada fotograma se respeta, corrigiendo
//   solo la profundidad, que es lo que el modelo estima peor. Los ángulos articulares dejan de «temblar».
import { LM, height, mid, dist, trackHeight, handCenter } from "./geometry.js";
import { noiseSigma } from "./filters.js";

const med = (a) => { const s = a.filter((x) => x != null && isFinite(x)).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
export const SEGS = [[11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28], [11, 23], [12, 24], [11, 12], [23, 24]];
// Cadenas para los huesos rígidos: [padre, hijo] en orden desde el tronco hacia fuera.
const CHAINS = [[11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28], [27, 29], [28, 30], [27, 31], [28, 32]];

// Metros por unidad de imagen (unidad = alto de la imagen) a partir de un fotograma.
export function scaleSample(lms, w, aspect) {
  const r = [];
  for (const [a, b] of SEGS) {
    const A = lms[a], B = lms[b]; if ((A.visibility ?? 1) < 0.7 || (B.visibility ?? 1) < 0.7) continue;
    const li = Math.hypot((A.x - B.x) * aspect, A.y - B.y); if (li < 0.04) continue;
    const lw = Math.hypot(w[a].x - w[b].x, w[a].y - w[b].y); if (lw < 0.08) continue;
    r.push(lw / li);
  }
  return r.length >= 2 ? med(r) : null;
}

// Punto seguido en la imagen, en el lado elegido (o centro de cadera/hombros).
export function trackImagePoint(lms, track, side) {
  if (track === "cadera") return mid(lms[23], lms[24]);
  if (track === "hombro") return mid(lms[11], lms[12]);
  if (track === "muneca") return handCenter(lms, side, 0.08) || mid(lms[15], lms[16]);
  const p = lms[LM[track + side]]; return p || mid(lms[LM[track + "I"]], lms[LM[track + "D"]]);
}
// Altura en la imagen (unidades de alto de imagen) sobre la vertical real proyectada en el plano de la cámara.
export function imageHeight(p, up, aspect) {
  const n = Math.hypot(up[0], up[1]) || 1; return (p.x * aspect * up[0] + p.y * up[1]) / n;
}

export class Measure {
  constructor(prof, { altura = 1.75 } = {}) {
    this.p = prof; this.altura = altura; this.kS = []; this.zS = []; this.hI = []; this.hW = []; this.bones = {}; this.boneS = {};
    this.k = null; this.wImg = 0.85; this.sigma = 0.006; this.scale = 1; this.frozen = false; this.depthCorr = 1;
  }
  // Durante la colocación y antes de empezar: acumula escala, ruido y huesos.
  calibrate(lms, w, aspect, up, side) {
    const k = scaleSample(lms, w, aspect); if (k) { this.kS.push(k); if (this.kS.length > 150) this.kS.shift(); }
    for (const [a, b] of SEGS) { if ((lms[a].visibility ?? 1) < 0.65 || (lms[b].visibility ?? 1) < 0.65) continue; (this.boneS[a + "-" + b] ||= []).push(dist(w[a], w[b])); const l = this.boneS[a + "-" + b]; if (l.length > 150) l.shift(); }
    const tp = this.p.track === "muneca" || this.p.track === "tobillo" ? w[LM[this.p.track + side]] : null; if (tp) { this.zS.push(tp.z); if (this.zS.length > 150) this.zS.shift(); }
    if (!this.frozen) { const hi = this.rawImage(lms, aspect, up, side), hw = trackHeight(w, this.p, side, up); this.hI.push(hi); this.hW.push(hw); if (this.hI.length > 60) { this.hI.shift(); this.hW.shift(); } }
  }
  // Cierra la calibración: escala, corrección de profundidad, pesos de la fusión y longitudes de los huesos.
  finish({ scale = 1, distancia = null } = {}) {
    this.scale = scale; const k = med(this.kS);
    // Profundidad del lado medido respecto al centro del cuerpo: el lado cercano se ve más grande.
    const zt = med(this.zS); this.depthCorr = distancia && zt != null ? Math.max(0.85, Math.min(1.15, (distancia + zt) / distancia)) : 1;
    this.k = k ? k * scale * this.depthCorr : null;
    for (const [key, l] of Object.entries(this.boneS)) if (l.length >= 10) this.bones[key] = med(l);
    const si = this.k ? noiseSigma(this.hI.map((h) => h * this.k)) : null, sw = noiseSigma(this.hW.map((h) => h * scale));
    if (si && sw) { this.wImg = Math.max(0.5, Math.min(0.97, (sw * sw) / (sw * sw + si * si))); this.sigma = Math.max(0.0015, Math.sqrt(1 / (1 / (si * si) + 1 / (sw * sw)))); }
    else if (si) { this.wImg = 0.9; this.sigma = Math.max(0.0015, si); }
    else if (sw) { this.wImg = this.k ? 0.85 : 0; this.sigma = Math.max(0.003, sw); }
    this.noise = { imagen: si, mundo: sw }; this.frozen = true;
    return { k: this.k, wImg: this.wImg, sigma: this.sigma, depthCorr: this.depthCorr, ruidoImagen: si, ruido3d: sw };
  }
  rawImage(lms, aspect, up, side) { return imageHeight(trackImagePoint(lms, this.p.track, side), up, aspect); }
  // Altura fusionada del punto seguido (m). Sin escala de imagen, solo 3D.
  height(lms, w, aspect, up, side) {
    const hw = trackHeight(w, this.p, side, up) * this.scale;
    if (!this.k || !lms) return { h: hw, src: "3d" };
    const hi = this.rawImage(lms, aspect, up, side) * this.k;
    // Desfase constante entre ambas referencias (cámara frente a cadera/tobillos): se fija en el primer fotograma.
    if (this.off == null) this.off = hw - hi;
    return { h: this.wImg * (hi + this.off) + (1 - this.wImg) * hw, src: "fusion", hi: hi + this.off, hw };
  }
  // Huesos rígidos: respeta la longitud calibrada corrigiendo solo la profundidad del extremo.
  constrain(w) {
    if (!Object.keys(this.bones).length) return w;
    const o = w.map((p) => ({ ...p }));
    for (const [a, b] of CHAINS) {
      const L = this.bones[a + "-" + b]; if (!L) continue; const P = o[a], C = o[b];
      const dx = C.x - P.x, dy = C.y - P.y, dz = C.z - P.z; const dxy2 = dx * dx + dy * dy;
      if (dxy2 >= L * L) { const s = L / Math.sqrt(dxy2); C.x = P.x + dx * s; C.y = P.y + dy * s; C.z = P.z; }
      else { const nz = Math.sqrt(L * L - dxy2); C.z = P.z + (dz >= 0 ? nz : -nz); }
      // Los descendientes se mueven con el extremo corregido (se recalculan en su propio eslabón).
    }
    return o;
  }
  info() { return { k: this.k, wImg: Math.round(this.wImg * 100) / 100, sigmaMm: Math.round(this.sigma * 10000) / 10, depthCorr: Math.round(this.depthCorr * 100) / 100, huesos: Object.keys(this.bones).length }; }
}
