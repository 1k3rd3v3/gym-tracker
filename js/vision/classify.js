// Detector del ejercicio en curso a partir de la figura (sin imágenes).
// 1) Resume unos segundos de movimiento en rasgos biomecánicos (postura del tronco, qué articulación se mueve,
//    dónde quedan las muñecas, zancada, simetría) y puntúa cada patrón con reglas suaves.
// 2) Lo combina como un clasificador bayesiano: probabilidad previa por tu rutina de hoy (el ejercicio que toca
//    pesa más) × verosimilitud de las reglas × parecido con TUS propias series confirmadas (vecinos más cercanos):
//    aprende cómo haces tú cada ejercicio.
// 3) En vivo, un votante temporal acumula ventanas sucesivas y solo da un resultado cuando es estable.
import { joints, posture, height, bestSide, mid } from "./geometry.js";
import { LIB } from "../data.js";
import { profile } from "../science/profiles.js";

const q = (a, p) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))] : null; };
const range = (a) => { const lo = q(a, 0.1), hi = q(a, 0.9); return lo == null ? 0 : hi - lo; };
const sig = (x, at, w) => 1 / (1 + Math.exp(-(x - at) / w)); // suave: 0,5 en «at»
const gt = (x, at, w = 6) => sig(x, at, w), lt = (x, at, w = 6) => 1 - sig(x, at, w);

export function features(frames) {
  if (frames.length < 15) return null;
  const side = bestSide(frames[Math.floor(frames.length / 2)].w);
  const J = frames.map((f) => joints(f.w, side)); const Po = frames.map((f) => posture(f.w, f.up));
  const wristH = frames.map((f) => height(f.w[side === "I" ? 15 : 16], f.up) - height(mid(f.w[11], f.w[12]), f.up));
  // Cadera respecto a los tobillos: los puntos «world» están centrados en la cadera.
  const hipH = frames.map((f) => height(mid(f.w[23], f.w[24]), f.up) - (height(f.w[27], f.up) + height(f.w[28], f.up)) / 2);
  const shH = frames.map((f) => height(mid(f.w[11], f.w[12]), f.up));
  const lW = frames.map((f) => height(f.w[15], f.up)), rW = frames.map((f) => height(f.w[16], f.up));
  return {
    tronco: q(Po.map((p) => p.tronco), 0.5), troncoRango: range(Po.map((p) => p.tronco)),
    bocaArriba: Po.filter((p) => p.bocaArriba === true).length > Po.length * 0.5, bocaAbajo: Po.filter((p) => p.bocaArriba === false).length > Po.length * 0.5,
    zancada: Po.filter((p) => p.zancada).length > Po.length * 0.5, sobreCabeza: Po.filter((p) => p.munecasSobreCabeza).length > Po.length * 0.3,
    codo: range(J.map((j) => j.codo)), hombro: range(J.map((j) => j.hombro)), cadera: range(J.map((j) => j.cadera)), rodilla: range(J.map((j) => j.rodilla)),
    rodillaMin: q(J.map((j) => j.rodilla), 0.1), codoMin: q(J.map((j) => j.codo), 0.1),
    munecaRel: q(wristH, 0.5), munecaRango: range(wristH), caderaRango: range(hipH), hombroRango: range(shH),
    asimetria: Math.abs(range(lW) - range(rW)) / Math.max(0.02, Math.max(range(lW), range(rW))),
  };
}

// Puntuación de cada patrón (media geométrica de criterios suaves).
export function scorePatterns(F) {
  const g = (...c) => Math.pow(c.reduce((a, b) => a * Math.max(1e-3, b), 1), 1 / c.length);
  const lying = gt(F.tronco, 60, 8), upright = lt(F.tronco, 30, 6), incl = gt(F.tronco, 30, 6) * lt(F.tronco, 68, 6);
  const sup = F.bocaArriba ? 1 : 0.15, prone = F.bocaAbajo ? 1 : 0.15;
  return {
    press_h: g(lying, sup, gt(F.codo, 45), gt(F.munecaRango, 0.15, 0.04)),
    press_i: g(incl, sup, gt(F.codo, 45), gt(F.munecaRango, 0.15, 0.04)),
    press_v: g(upright, gt(F.codo, 45), F.sobreCabeza ? 1 : 0.1, lt(F.rodilla, 20)),
    fly: g(gt(F.tronco, 40, 8), sup, gt(F.hombro, 35), lt(F.codo, 30)),
    pullover: g(lying, sup, gt(F.hombro, 55), lt(F.codo, 35)),
    row: g(gt(F.tronco, 40, 8), prone, gt(F.codo, 40), lt(F.munecaRel, -0.05, 0.05), F.asimetria > 0.4 || F.bocaAbajo ? 1 : 0.5),
    shrug: g(upright, gt(F.hombroRango, 0.03, 0.01), lt(F.codo, 15), lt(F.rodilla, 15)),
    raise_lat: g(upright, gt(F.hombro, 45), lt(F.codo, 25), lt(F.rodilla, 15)),
    raise_rear: g(gt(F.tronco, 35, 8), prone, gt(F.hombro, 35), lt(F.codo, 25)),
    curl: g(lt(F.tronco, 55, 8), gt(F.codo, 55), lt(F.hombro, 30), lt(F.munecaRel, 0, 0.06), lt(F.rodilla, 15)),
    ext_oh: g(lt(F.tronco, 35, 6), gt(F.codo, 45), F.sobreCabeza ? 1 : 0.1, lt(F.hombro, 30)),
    ext_lying: g(gt(F.tronco, 40, 8), sup, gt(F.codo, 45), lt(F.hombro, 25)),
    squat: g(lt(F.tronco, 45, 8), gt(F.rodilla, 45), gt(F.cadera, 35), F.zancada ? 0.2 : 1),
    lunge: g(lt(F.tronco, 45, 8), gt(F.rodilla, 35), F.zancada ? 1 : 0.15),
    hinge: g(gt(F.cadera, 35), lt(F.rodilla, 30), gt(F.troncoRango, 25), lt(F.codo, 25)),
    hip_thrust: g(gt(F.tronco, 45, 8), gt(F.cadera, 30), lt(F.rodilla, 25), gt(F.caderaRango, 0.08, 0.03)),
    leg_curl: g(lying, prone, gt(F.rodilla, 50)),
    calf: g(upright, lt(F.rodilla, 12), lt(F.codo, 15), gt(F.caderaRango, 0.03, 0.01), lt(F.caderaRango, 0.15, 0.03)),
    crunch: g(lying, sup, gt(F.cadera, 15), lt(F.cadera, 60), lt(F.codo, 25)),
    leg_raise: g(lying, sup, gt(F.cadera, 45), lt(F.rodilla, 40)),
  };
}

// Vector numérico normalizado de los rasgos (para comparar con tus series).
export function featureVector(F) {
  const c = (x, s) => Math.max(-2, Math.min(2, (x || 0) / s));
  return [c(F.tronco, 90), c(F.troncoRango, 60), c(F.codo, 120), c(F.hombro, 120), c(F.cadera, 120), c(F.rodilla, 120), c(F.munecaRel, 0.5), c(F.munecaRango, 0.6), c(F.caderaRango, 0.4), c(F.hombroRango, 0.2), F.bocaArriba ? 1 : 0, F.bocaAbajo ? 1 : 0, F.zancada ? 1 : 0, F.sobreCabeza ? 1 : 0, c(F.asimetria, 1)];
}
const d2 = (a, b) => a.reduce((s, x, i) => s + (x - (b[i] || 0)) ** 2, 0);
// Verosimilitud por vecinos: media de los 3 más parecidos con núcleo gaussiano.
function knn(model, v) {
  const out = {}; for (const [p, list] of Object.entries(model || {})) { if (!list || !list.length) continue; const ds = list.map((u) => d2(u, v)).sort((a, b) => a - b).slice(0, 3); out[p] = ds.reduce((s, d) => s + Math.exp(-d / (2 * 0.35 * 0.35)), 0) / ds.length; }
  return out;
}
// Añade una serie confirmada al modelo personal (máx. 24 por patrón, las más recientes).
export function learn(model = {}, F, pattern) { if (!F || !pattern) return model; const v = featureVector(F).map((x) => Math.round(x * 1000) / 1000); const list = [...(model[pattern] || []), v].slice(-24); return { ...model, [pattern]: list }; }

// Resultado: patrón, confianza, ejercicio concreto y probabilidades. `expected` es el ejercicio que toca.
export function detect(frames, { candidates = [], extra = [], personal = null, expected = null } = {}) {
  const F = features(frames); if (!F) return null;
  const rule = scorePatterns(F); const v = featureVector(F); const nn = personal ? knn(personal, v) : {}; const hasNN = Object.keys(nn).length > 0;
  const candP = new Set(candidates.map((n) => profile(n, extra).pattern)); const expP = expected ? profile(expected, extra).pattern : null;
  const post = {}; let tot = 0;
  for (const [p, s] of Object.entries(rule)) {
    const prior = p === expP ? 3 : candP.has(p) ? 1.8 : 1;
    const lik = Math.pow(Math.max(1e-4, s), 1.6) * (hasNN ? 0.3 + (nn[p] || 0) : 1);
    post[p] = prior * lik; tot += post[p];
  }
  const sc = Object.entries(post).map(([p, x]) => [p, x / (tot || 1)]).sort((a, b) => b[1] - a[1]);
  const [top, p1] = sc[0]; const p2 = sc[1] ? sc[1][1] : 0;
  // Confianza: probabilidad del ganador, penalizada si las reglas apenas lo apoyan o si el segundo está cerca.
  const conf = Math.max(0, Math.min(1, p1 * Math.min(1, rule[top] / 0.5) * (1 - 0.5 * (p2 / Math.max(1e-6, p1)))));
  const ex = exFor(top, { candidates, extra, expected });
  return { pattern: top, conf, ex, ranking: sc.slice(0, 3).map(([p, s]) => ({ p, s: Math.round(s * 1000) / 1000 })), F, personal: hasNN };
}

// Ejercicio concreto para un patrón: primero el que toca, luego tu rutina de hoy y después la biblioteca.
export function exFor(pattern, { candidates = [], extra = [], expected = null } = {}) {
  const pool = [...(expected ? [expected] : []), ...candidates, ...LIB.map((e) => e[0]), ...extra.map((e) => e[0])];
  return pool.find((n) => profile(n, extra).pattern === pattern) || null;
}
// Votante temporal: suaviza las probabilidades de ventanas sucesivas y da un resultado estable.
export class Voter {
  constructor(alpha = 0.45) { this.alpha = alpha; this.p = {}; this.last = null; this.streak = 0; this.res = null; }
  push(d) {
    if (!d) return this.res; const cur = Object.fromEntries(d.ranking.map((r) => [r.p, r.s]));
    for (const k of new Set([...Object.keys(this.p), ...Object.keys(cur)])) this.p[k] = (1 - this.alpha) * (this.p[k] || 0) + this.alpha * (cur[k] || 0);
    const [top, s] = Object.entries(this.p).sort((a, b) => b[1] - a[1])[0];
    this.streak = top === this.last ? this.streak + 1 : 1; this.last = top;
    if (this.streak >= 2 && s >= 0.45) this.res = { ...d, pattern: top, conf: Math.min(1, Math.max(d.pattern === top ? d.conf : 0, s)), ex: d.pattern === top ? d.ex : null, estable: true };
    return this.res;
  }
}
