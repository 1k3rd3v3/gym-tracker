// Geometría del cuerpo a partir de los 33 puntos 3D de MediaPipe Pose (coordenadas «world» en metros,
// origen en el centro de la cadera, ejes alineados con la imagen: x derecha, y abajo, z hacia el fondo).
// No se usan imágenes: solo estos puntos. Con la orientación del móvil (giroscopio) se obtiene la vertical
// real, así la velocidad es vertical de verdad aunque el móvil esté algo inclinado.
export const LM = { nariz: 0, hombroI: 11, hombroD: 12, codoI: 13, codoD: 14, munecaI: 15, munecaD: 16, caderaI: 23, caderaD: 24, rodillaI: 25, rodillaD: 26, tobilloI: 27, tobilloD: 28, talonI: 29, talonD: 30, pieI: 31, pieD: 32 };
export const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 29], [29, 31], [27, 31], [28, 30], [30, 32], [28, 32], [0, 11], [0, 12]];

export const sub = (a, b) => [a.x - b.x, a.y - b.y, a.z - b.z];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a) => Math.hypot(a[0], a[1], a[2]);
export const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2, visibility: Math.min(a.visibility ?? 1, b.visibility ?? 1) });
export const dist = (a, b) => norm(sub(a, b));
const deg = (r) => (r * 180) / Math.PI;

// Ángulo en el vértice b (grados).
export function angle(a, b, c) { const u = sub(a, b), v = sub(c, b); const d = norm(u) * norm(v); return d ? deg(Math.acos(Math.max(-1, Math.min(1, dot(u, v) / d)))) : null; }
// Ángulo entre un vector y la vertical (0 = vertical, 90 = horizontal).
export function tilt(vec, up) { const n = norm(vec); return n ? deg(Math.acos(Math.max(-1, Math.min(1, dot(vec, up) / n)))) : null; }

// Vertical real en el sistema de la imagen. Fuente preferida: la gravedad del acelerómetro (DeviceMotion,
// sin bloqueo de cardán con el móvil en vertical); alternativa: DeviceOrientation (beta, gamma).
// `ud` es la vertical en coordenadas del dispositivo (x derecha, y hacia arriba de la pantalla, z hacia ti).
export function upFromOrientation(beta = 90, gamma = 0) {
  const b = (beta * Math.PI) / 180, g = (gamma * Math.PI) / 180;
  return [-Math.sin(g) * Math.cos(b), Math.sin(b), Math.cos(g) * Math.cos(b)];
}
export function upFromAccel(ax, ay, az, invert = false) { const s = invert ? -1 : 1; const v = [s * ax, s * ay, s * az]; const n = norm(v) || 1; return v.map((x) => x / n); }
export function upInImageFrom(ud, screenAngle = 0) {
  const th = (screenAngle * Math.PI) / 180;
  const sx = ud[0] * Math.cos(th) + ud[1] * Math.sin(th), sy = -ud[0] * Math.sin(th) + ud[1] * Math.cos(th);
  const v = [sx, -sy, -ud[2]]; const n = norm(v) || 1; return v.map((x) => x / n);
}
export const upInImage = (beta = 90, gamma = 0, screenAngle = 0) => upInImageFrom(upFromOrientation(beta, gamma), screenAngle);
// Lectura de nivel para la regla: inclinación (cámara hacia arriba/abajo) y giro respecto a la horizontal.
export function levelFrom(up) {
  return { inclinacion: deg(Math.asin(Math.max(-1, Math.min(1, up[2])))), giro: deg(Math.atan2(up[0], -up[1])) };
}

// Lado más visible (para vista lateral) o ambos.
export function bestSide(lms) {
  const vis = (ids) => ids.reduce((s, i) => s + (lms[i] ? lms[i].visibility ?? 0 : 0), 0);
  return vis([11, 13, 15, 23, 25, 27]) >= vis([12, 14, 16, 24, 26, 28]) ? "I" : "D";
}
const P = (lms, base, side) => lms[LM[base + side]];

export function joints(w, side) {
  const g = (n) => P(w, n, side);
  return {
    codo: angle(g("hombro"), g("codo"), g("muneca")),
    hombro: angle(g("cadera"), g("hombro"), g("codo")),
    cadera: angle(g("hombro"), g("cadera"), g("rodilla")),
    rodilla: angle(g("cadera"), g("rodilla"), g("tobillo")),
    tobillo: angle(g("rodilla"), g("tobillo"), g("pie")),
  };
}

// Centro de la mano (muñeca, índice y meñique): es donde va la mancuerna. En un curl la mano describe un arco mayor
// que la muñeca (≈ +25 % de velocidad), así que medir la mano es medir la carga. Si los dedos no se ven bien o están
// lejos de la muñeca (error del modelo), se usa la muñeca.
export function handCenter(pts, side, maxD = 0.16) {
  const w = pts[side === "I" ? 15 : 16]; if (!w) return null;
  const f = [pts[side === "I" ? 17 : 18], pts[side === "I" ? 19 : 20]].filter((p) => p && (p.visibility ?? 1) > 0.5 && Math.hypot(p.x - w.x, p.y - w.y, (p.z || 0) - (w.z || 0)) < maxD);
  if (f.length < 2) return w;
  return { x: (w.x + f[0].x + f[1].x) / 3, y: (w.y + f[0].y + f[1].y) / 3, z: ((w.z || 0) + (f[0].z || 0) + (f[1].z || 0)) / 3, visibility: w.visibility };
}
// Altura de un punto sobre la vertical (m). «track» admite muneca/cadera/hombro/tobillo (lado o media).
export function trackPoint(w, track, side) {
  if (track === "cadera") return mid(w[23], w[24]);
  if (track === "hombro") return mid(w[11], w[12]);
  if (track === "muneca") return handCenter(w, side, 0.16) || mid(w[15], w[16]);
  return P(w, track, side) || mid(w[LM[track + "I"]], w[LM[track + "D"]]);
}
export const height = (p, up) => p.x * up[0] + p.y * up[1] + p.z * up[2];
// Altura del punto seguido respecto a una referencia fija. Los puntos «world» de MediaPipe están centrados en la
// cadera, así que en ejercicios de pie la cadera «no se mueve»: se mide contra el suelo (tobillos). Tumbado en el
// banco, la cadera sí es una buena referencia fija.
const GROUND = new Set(["de pie", "sentado", "bisagra"]);
export const groundAnchored = (prof) => GROUND.has(prof.orient) || prof.pattern === "hip_thrust";
export function trackHeight(w, prof, side, up) {
  const h = height(trackPoint(w, prof.track, side), up);
  if (!groundAnchored(prof)) return h;
  const ank = [w[27], w[28]].filter((p) => (p.visibility ?? 1) > 0.3); if (!ank.length) return h;
  return h - ank.reduce((s2, p) => s2 + height(p, up), 0) / ank.length;
}

// Estatura estimada por segmentos (muslo + pierna ≈ 49 % de la estatura; Drillis y Contini) para escalar.
export function statureFrom(w) {
  const legs = [[23, 25, 27], [24, 26, 28]].map(([h, k, a]) => ({ l: dist(w[h], w[k]) + dist(w[k], w[a]), v: Math.min(w[h].visibility ?? 1, w[k].visibility ?? 1, w[a].visibility ?? 1) })).sort((a, b) => b.v - a.v)[0];
  return legs.v > 0.5 ? legs.l / 0.491 : null;
}

// Postura: inclinación del tronco, boca arriba o abajo, piernas en zancada, brazos por encima de la cabeza.
export function posture(w, up) {
  const sh = mid(w[11], w[12]), hp = mid(w[23], w[24]);
  const torso = sub(sh, hp); const t = tilt(torso, up);
  const noseAbove = height(w[0], up) - height(sh, up);
  const feet = sub(w[27], w[28]); const horiz = [feet[0] - up[0] * dot(feet, up), feet[1] - up[1] * dot(feet, up), feet[2] - up[2] * dot(feet, up)];
  return { tronco: t, bocaArriba: t > 45 ? noseAbove > 0.04 : null, zancada: norm(horiz) > 0.38, munecasSobreCabeza: Math.max(height(w[15], up), height(w[16], up)) > height(w[0], up) + 0.05 };
}
