// Cinética de cada repetición: fuerza y potencia sobre el sistema que se levanta, a partir de la trayectoria
// vertical suavizada (posición, velocidad y aceleración del suavizado RTS).
//
// Base biomecánica:
// · Segunda ley de Newton en vertical: F(t) = m·(g + a(t)), con m la masa del sistema (carga + segmentos del cuerpo
//   que se mueven con el punto medido). Potencia P(t) = F(t)·v(t). Es el método estándar de los sistemas de
//   velocidad (encoders, cámaras): Sánchez-Medina et al. 2010; Samozino et al. 2008; García-Ramos 2018.
// · Fase propulsiva: mientras la aceleración es mayor que −g (la carga no «vuela»). La velocidad y la fuerza medias
//   propulsivas (MPV, MPF) son más estables que las de toda la fase (Sánchez-Medina et al. 2010).
// · Comprobación física: si la repetición empieza y acaba en reposo, el impulso neto es ~0 y la fuerza media de
//   toda la fase concéntrica ≈ m·g. Se usa para validar la medida (ver pruebas).
// · Masa de los segmentos: tablas antropométricas de Winter (2009), fracción del peso corporal y posición del centro
//   de masas de cada segmento. Para un segmento que gira con el movimiento, su masa «equivalente» respecto al punto
//   medido es m_i · (desplazamiento vertical de su centro de masas / desplazamiento del punto medido), que conserva
//   la energía potencial. Es una aproximación de cuerpo rígido; se documenta por patrón abajo.
export const G = 9.81;
// Winter 2009, tabla 4.1: masa de cada segmento como fracción del peso corporal (un lado).
export const SEG = { mano: 0.006, antebrazo: 0.016, brazo: 0.028, pie: 0.0145, pierna: 0.0465, muslo: 0.1, tronco: 0.497, cabeza: 0.081 };
const ARM = SEG.mano + SEG.antebrazo + SEG.brazo; // 0,05 por brazo
// Fracción del peso corporal que se mueve con el punto medido (ambos lados), por patrón.
export const BODY_FRAC = {
  // Codo como eje (curl, extensiones): mano entera y antebrazo con su centro al 43 % desde el codo.
  curl: 2 * (SEG.mano + SEG.antebrazo * 0.43), ext_oh: 2 * (SEG.mano + SEG.antebrazo * 0.43), ext_lying: 2 * (SEG.mano + SEG.antebrazo * 0.43), wrist: 2 * SEG.mano,
  // Muñeca en cadena con codo y hombro (presses, aperturas, elevaciones, pullover): mano 1, antebrazo ~0,75, brazo ~0,25.
  press_h: 2 * (SEG.mano + SEG.antebrazo * 0.75 + SEG.brazo * 0.25), press_i: 2 * (SEG.mano + SEG.antebrazo * 0.75 + SEG.brazo * 0.25), press_v: 2 * (SEG.mano + SEG.antebrazo * 0.75 + SEG.brazo * 0.25),
  fly: 2 * (SEG.mano + SEG.antebrazo * 0.75 + SEG.brazo * 0.25), pullover: 2 * (SEG.mano + SEG.antebrazo * 0.75 + SEG.brazo * 0.25), raise_lat: 2 * (SEG.mano + SEG.antebrazo * 0.75 + SEG.brazo * 0.25), raise_rear: 2 * (SEG.mano + SEG.antebrazo * 0.75 + SEG.brazo * 0.25),
  // Remo: el brazo cuelga y sube entero algo más.
  row: 2 * (SEG.mano + SEG.antebrazo * 0.8 + SEG.brazo * 0.4),
  // Encogimiento: los brazos suben enteros con los hombros.
  shrug: 2 * ARM,
  // Sentadilla y zancada (se mide la cadera): cabeza, tronco y brazos suben como la cadera; el muslo gira sobre la
  // rodilla y su centro (43,3 % desde la cadera) sube un 56,7 % de lo que sube la cadera; piernas y pies, casi nada.
  squat: SEG.tronco + SEG.cabeza + 2 * ARM + 2 * SEG.muslo * 0.567, lunge: SEG.tronco + SEG.cabeza + 2 * ARM + 2 * SEG.muslo * 0.567,
  // Bisagra (se miden las muñecas): el tronco gira sobre la cadera y su centro sube ~la mitad que las muñecas.
  hinge: (SEG.tronco + SEG.cabeza) * 0.5 + 2 * ARM * 0.9,
  // Empuje de cadera (se mide la cadera): el tronco gira sobre los hombros apoyados; muslos ~0,7.
  hip_thrust: SEG.tronco * 0.5 + 2 * SEG.muslo * 0.7,
  // Gemelo: todo el cuerpo salvo los pies.
  calf: 1 - 2 * SEG.pie,
  // Curl femoral tumbado (se mide el tobillo): pierna con centro al 43 % desde la rodilla y pie entero.
  leg_curl: 2 * (SEG.pierna * 0.43 + SEG.pie),
  // Flexión de tronco (se miden los hombros): cabeza y brazos suben como los hombros; el tronco gira (~0,35).
  crunch: SEG.cabeza + 2 * ARM + SEG.tronco * 0.35,
  // Elevación de piernas (se miden los tobillos): pierna entera gira sobre la cadera.
  leg_raise: 2 * (SEG.muslo * 0.24 + SEG.pierna * 0.7 + SEG.pie),
};
const ARM_PATTERNS = new Set(["curl", "ext_oh", "ext_lying", "wrist", "press_h", "press_i", "press_v", "fly", "pullover", "raise_lat", "raise_rear", "row", "shrug"]);

// Masa del sistema (kg): carga externa + segmentos del cuerpo. `n` = mancuernas; un ejercicio de brazos con una sola
// mancuerna se hace a una mano y solo cuenta un brazo.
export function systemMass(pattern, { kg = 0, n = 2, bw = 75 } = {}) {
  const ext = Math.max(0, kg || 0) * Math.max(1, n || 1);
  let f = BODY_FRAC[pattern] ?? BODY_FRAC.press_h;
  if (ARM_PATTERNS.has(pattern) && n === 1) f /= 2;
  return { masa: ext + (bw || 75) * f, externa: ext, cuerpo: (bw || 75) * f };
}

// Fuerza y potencia de la fase concéntrica [i0, i1] con fase propulsiva hasta ipe.
// `tails`: tramos de arranque y final extrapolados (τ0, τ1, velocidades en los cortes). Se cierran con física:
// impulso en el arranque = m·g·τ0 + m·v0 (se gana esa cantidad de movimiento); en el final = m·g·τ1 − m·v1.
export function repKinetics(ts, v, a, i0, i1, ipe, m, tails = null) {
  if (!(m > 0) || i1 <= i0) return null;
  let fSum = 0, pSum = 0, fPk = -Infinity, pPk = -Infinity, tSum = 0, fP = 0, pP = 0, tP = 0;
  for (let i = i0; i < i1; i++) {
    const dt = ts[i + 1] - ts[i]; const F = m * (G + a[i]); const P = F * v[i];
    fSum += F * dt; pSum += P * dt; tSum += dt; if (F > fPk) fPk = F; if (P > pPk) pPk = P;
    if (i < ipe) { fP += F * dt; pP += P * dt; tP += dt; }
  }
  if (!(tSum > 0)) return null;
  if (tails) {
    const { tau0 = 0, tau1 = 0, v0 = 0, v1 = 0 } = tails;
    // Impulso y trabajo de los tramos ocultos (potencia ≈ F·v media del tramo; con v pequeña su peso es menor).
    fSum += m * G * (tau0 + tau1) + m * (v0 - v1); pSum += m * G * 0.4 * (v0 * tau0 + v1 * tau1); fP += m * G * tau0 + m * v0; pP += m * G * 0.4 * v0 * tau0;
    tSum += tau0 + tau1; tP += tau0;
  }
  return { fMean: fSum / tSum, fPeak: fPk, mpf: tP > 0 ? fP / tP : fSum / tSum, pMean: pSum / tSum, pPeak: pPk, mpp: tP > 0 ? pP / tP : pSum / tSum, fRel: fSum / tSum / (m * G) };
}

// RPE a partir de las repeticiones en reserva (escala RPE basada en RIR: 10 = 0 RIR, 9 = 1 RIR…; Zourdos et al. 2016;
// Helms et al. 2016). Por debajo de 5 la escala no distingue: se recorta.
export const rpeFromRir = (rir) => (rir == null || !isFinite(rir) ? null : Math.max(5, Math.min(10, Math.round((10 - rir) * 2) / 2)));
