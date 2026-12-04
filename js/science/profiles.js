// Perfiles biomecánicos por ejercicio: qué tejido carga, cómo se mueve y cómo se filma.
// Todo el motor (fatiga, curvas, cámara, VBT) lee de aquí: añadir un ejercicio = asignarle un patrón.
//
// snc    · demanda neural/sistémica de una serie dura (0–1): compuestos pesados alto, aislamientos bajo.
// dano   · susceptibilidad a daño muscular (0–1): más alta si la tensión máxima cae con el músculo alargado y
//          con excéntrica larga (estiramiento bajo carga).
// j      · estrés articular/tendinoso por serie (0–1) por articulación.
// sesgo  · dónde está la tensión máxima de la variante: "largo" (estirado), "medio" o "corto" (acortado).
// track  · punto que la cámara sigue para medir velocidad; rom · articulación cuyo ángulo da el recorrido.
// view   · vista de cámara recomendada; orient · postura del cuerpo (la usa el detector de ejercicio).
// mvt    · velocidad mínima al fallo orientativa (m/s) para compuestos; null = usa solo pérdida de velocidad.
// demanda · forma de la exigencia mecánica (momento) a lo largo del recorrido concéntrico 0 → 1.
import { LIB } from "../data.js";

export const JOINTS = ["hombro", "codo", "muneca", "columna", "cadera", "rodilla", "tobillo"];
export const JOINT_LABEL = { hombro: "Hombro", codo: "Codo", muneca: "Muñeca", columna: "Zona lumbar", cadera: "Cadera", rodilla: "Rodilla", tobillo: "Tobillo" };

const lin = (a, b) => (x) => a + (b - a) * x;
const bell = (lo) => (x) => lo + (1 - lo) * Math.sin(Math.PI * x);
export const PATTERNS = {
  press_h:   { label: "Press horizontal", orient: "supino", view: "lateral", track: "muneca", rom: "codo", snc: 0.8, dano: 0.6, j: { hombro: 0.7, codo: 0.45, muneca: 0.3 }, sesgo: "largo", mvt: 0.17, demanda: lin(1, 0.25) },
  press_i:   { label: "Press inclinado", orient: "inclinado", view: "lateral", track: "muneca", rom: "codo", snc: 0.75, dano: 0.6, j: { hombro: 0.7, codo: 0.45, muneca: 0.3 }, sesgo: "largo", mvt: 0.17, demanda: lin(1, 0.3) },
  press_v:   { label: "Press vertical", orient: "sentado", view: "lateral", track: "muneca", rom: "codo", snc: 0.7, dano: 0.5, j: { hombro: 0.8, codo: 0.45, muneca: 0.3, columna: 0.3 }, sesgo: "largo", mvt: 0.19, demanda: lin(1, 0.35) },
  fly:       { label: "Aperturas", orient: "supino", view: "lateral", track: "muneca", rom: "hombro", snc: 0.3, dano: 0.85, j: { hombro: 0.65, codo: 0.25 }, sesgo: "largo", mvt: null, demanda: lin(1, 0.1) },
  row:       { label: "Remo", orient: "bisagra", view: "lateral", track: "muneca", rom: "codo", snc: 0.55, dano: 0.55, j: { columna: 0.25, hombro: 0.3, codo: 0.3 }, sesgo: "medio", mvt: 0.4, demanda: lin(0.8, 1) },
  pullover:  { label: "Pullover", orient: "supino", view: "lateral", track: "muneca", rom: "hombro", snc: 0.4, dano: 0.8, j: { hombro: 0.75, codo: 0.3 }, sesgo: "largo", mvt: null, demanda: lin(1, 0.2) },
  shrug:     { label: "Encogimiento", orient: "de pie", view: "frontal", track: "hombro", rom: null, snc: 0.3, dano: 0.3, j: { columna: 0.2 }, sesgo: "corto", mvt: null, demanda: lin(1, 1) },
  raise_lat: { label: "Elevación lateral", orient: "de pie", view: "frontal", track: "muneca", rom: "hombro", snc: 0.2, dano: 0.35, j: { hombro: 0.4 }, sesgo: "corto", mvt: null, demanda: lin(0.1, 1) },
  raise_rear:{ label: "Elevación posterior", orient: "prono", view: "lateral", track: "muneca", rom: "hombro", snc: 0.2, dano: 0.35, j: { hombro: 0.35 }, sesgo: "corto", mvt: null, demanda: lin(0.15, 1) },
  curl:      { label: "Curl de bíceps", orient: "de pie", view: "lateral", track: "muneca", rom: "codo", snc: 0.2, dano: 0.55, j: { codo: 0.45, muneca: 0.25 }, sesgo: "medio", mvt: 0.25, demanda: bell(0.3) },
  ext_oh:    { label: "Extensión sobre la cabeza", orient: "sentado", view: "lateral", track: "muneca", rom: "codo", snc: 0.25, dano: 0.8, j: { codo: 0.75, hombro: 0.4 }, sesgo: "largo", mvt: null, demanda: lin(1, 0.4) },
  ext_lying: { label: "Extensión tumbado", orient: "supino", view: "lateral", track: "muneca", rom: "codo", snc: 0.25, dano: 0.7, j: { codo: 0.9, muneca: 0.3 }, sesgo: "medio", mvt: null, demanda: bell(0.4) },
  squat:     { label: "Sentadilla", orient: "de pie", view: "lateral", track: "cadera", rom: "rodilla", snc: 0.75, dano: 0.7, j: { rodilla: 0.7, cadera: 0.4, columna: 0.3, tobillo: 0.3 }, sesgo: "largo", mvt: 0.3, demanda: lin(1, 0.3) },
  lunge:     { label: "Zancada / split", orient: "de pie", view: "lateral", track: "cadera", rom: "rodilla", snc: 0.8, dano: 0.85, j: { rodilla: 0.65, cadera: 0.5, tobillo: 0.3 }, sesgo: "largo", mvt: 0.3, demanda: lin(1, 0.3) },
  hinge:     { label: "Bisagra de cadera", orient: "bisagra", view: "lateral", track: "muneca", rom: "cadera", snc: 0.85, dano: 0.9, j: { columna: 0.75, cadera: 0.45 }, sesgo: "largo", mvt: 0.3, demanda: lin(1, 0.2) },
  hip_thrust:{ label: "Empuje de cadera", orient: "supino", view: "lateral", track: "cadera", rom: "cadera", snc: 0.5, dano: 0.35, j: { cadera: 0.35, columna: 0.25, rodilla: 0.2 }, sesgo: "corto", mvt: null, demanda: lin(0.4, 1) },
  leg_curl:  { label: "Curl femoral", orient: "prono", view: "lateral", track: "tobillo", rom: "rodilla", snc: 0.25, dano: 0.75, j: { rodilla: 0.4 }, sesgo: "medio", mvt: null, demanda: lin(1, 0.4) },
  calf:      { label: "Gemelo", orient: "de pie", view: "lateral", track: "cadera", rom: "tobillo", snc: 0.2, dano: 0.6, j: { tobillo: 0.7 }, sesgo: "largo", mvt: null, demanda: lin(1, 1) },
  crunch:    { label: "Flexión de tronco", orient: "supino", view: "lateral", track: "hombro", rom: "cadera", snc: 0.15, dano: 0.3, j: { columna: 0.4 }, sesgo: "medio", mvt: null, demanda: lin(1, 0.6) },
  leg_raise: { label: "Elevación de piernas", orient: "supino", view: "lateral", track: "tobillo", rom: "cadera", snc: 0.2, dano: 0.35, j: { columna: 0.45, cadera: 0.3 }, sesgo: "largo", mvt: null, demanda: lin(1, 0.3) },
  wrist:     { label: "Muñeca", orient: "sentado", view: "lateral", track: "muneca", rom: null, snc: 0.1, dano: 0.4, j: { muneca: 0.55, codo: 0.2 }, sesgo: "medio", mvt: null, demanda: bell(0.5) },
};

// Ejercicio → [patrón, ajustes propios]
const EX = {
  "Press banca plano con mancuernas": ["press_h"],
  "Press inclinado con mancuernas 30°": ["press_i"],
  "Press banca con pausa (1 s)": ["press_h", { snc: 0.85, dano: 0.5 }],
  "Press plano agarre neutro": ["press_h", { j: { hombro: 0.5, codo: 0.5, muneca: 0.25 } }],
  "Aperturas planas con mancuernas": ["fly"],
  "Aperturas inclinadas 30°": ["fly", { orient: "inclinado" }],
  "Remo a una mano apoyado en banco": ["row"],
  "Remo con pecho apoyado en banco inclinado": ["row", { orient: "prono", snc: 0.45, j: { hombro: 0.3, codo: 0.3 } }],
  "Remo pecho apoyado codos abiertos": ["row", { orient: "prono", snc: 0.4, sesgo: "corto", j: { hombro: 0.35, codo: 0.25 } }],
  "Pullover con mancuerna en banco": ["pullover"],
  "Remo a una mano hacia la cadera": ["row", { sesgo: "largo", dano: 0.6 }],
  "Encogimientos con mancuernas": ["shrug"],
  "Press militar sentado con mancuernas": ["press_v"],
  "Elevaciones laterales con mancuernas": ["raise_lat"],
  "Elevación lateral tumbado de lado en banco": ["raise_lat", { orient: "lateral", sesgo: "largo", dano: 0.5, demanda: lin(1, 0.4) }],
  "Pájaros en banco inclinado": ["raise_rear"],
  "Elevación en Y en banco inclinado": ["raise_rear", { j: { hombro: 0.3 } }],
  "Press Arnold sentado": ["press_v", { snc: 0.6, j: { hombro: 0.85, codo: 0.4 } }],
  "Curl inclinado con mancuernas": ["curl", { orient: "inclinado", sesgo: "largo", dano: 0.8, j: { codo: 0.5, hombro: 0.25 }, demanda: lin(0.9, 0.35) }],
  "Curl martillo": ["curl", { j: { codo: 0.4, muneca: 0.3 } }],
  "Curl predicador sobre el respaldo": ["curl", { orient: "sentado", sesgo: "largo", dano: 0.75, j: { codo: 0.6 }, demanda: lin(1, 0.2) }],
  "Curl araña en banco inclinado": ["curl", { orient: "prono", sesgo: "corto", dano: 0.4, demanda: lin(0.2, 1) }],
  "Curl concentrado": ["curl", { orient: "sentado", sesgo: "corto", dano: 0.45 }],
  "Extensión de tríceps sobre la cabeza": ["ext_oh"],
  "Press francés con mancuernas": ["ext_lying"],
  "Extensión de tríceps en banco inclinado": ["ext_lying", { orient: "inclinado", sesgo: "largo", dano: 0.8, j: { codo: 0.8, hombro: 0.35 } }],
  "Press cerrado con mancuernas": ["press_h", { j: { codo: 0.6, muneca: 0.4, hombro: 0.5 }, sesgo: "medio" }],
  "Sentadilla búlgara con mancuernas": ["lunge"],
  "Sentadilla goblet con talones elevados": ["squat", { j: { rodilla: 0.85, cadera: 0.3, columna: 0.25, tobillo: 0.2 } }],
  "Sentadilla goblet": ["squat"],
  "Zancada inversa con mancuernas": ["lunge", { j: { rodilla: 0.5, cadera: 0.5, tobillo: 0.3 } }],
  "Subida al banco con mancuernas": ["lunge", { dano: 0.6, j: { rodilla: 0.6, cadera: 0.45 } }],
  "Sentadilla split estática": ["lunge", { j: { rodilla: 0.6, cadera: 0.45, tobillo: 0.3 } }],
  "Peso muerto rumano con mancuernas": ["hinge"],
  "Peso muerto rumano B-stance": ["hinge", { snc: 0.7, j: { columna: 0.6, cadera: 0.45 } }],
  "Curl femoral tumbado con mancuerna": ["leg_curl"],
  "Hip thrust con mancuerna en banco": ["hip_thrust"],
  "Hip thrust a una pierna en banco": ["hip_thrust", { snc: 0.35 }],
  "Sentadilla sumo con mancuerna": ["squat", { j: { rodilla: 0.5, cadera: 0.55, columna: 0.3 } }],
  "Elevación de talones de pie a una pierna": ["calf"],
  "Elevación de talones sentado": ["calf", { orient: "sentado", dano: 0.45, j: { tobillo: 0.5 } }],
  "Crunch con mancuerna": ["crunch"],
  "Elevación de piernas en banco con mancuerna": ["leg_raise"],
  "Curl de muñeca sobre banco": ["wrist"],
  "Extensión de muñeca sobre banco": ["wrist", { j: { muneca: 0.5, codo: 0.3 } }],
};

// Patrón por defecto para ejercicios propios del usuario (según grupo y tipo).
const BY_GROUP = { Pecho: "press_h", Espalda: "row", Hombro: "press_v", Bíceps: "curl", Tríceps: "ext_lying", Cuádriceps: "squat", Isquios: "hinge", Glúteo: "hip_thrust", Gemelo: "calf", Abdomen: "crunch", Trapecio: "shrug", Antebrazo: "wrist" };
const ISO_BY_GROUP = { Pecho: "fly", Hombro: "raise_lat", Isquios: "leg_curl" };

const cache = new Map();
export function profile(name, extra = []) {
  if (cache.has(name)) return cache.get(name);
  const info = LIB.concat(extra).find((e) => e[0] === name);
  const def = EX[name] || [info && info[3] === "Aislamiento" && ISO_BY_GROUP[info[1]] ? ISO_BY_GROUP[info[1]] : BY_GROUP[(info || [])[1]] || "press_h"];
  const base = PATTERNS[def[0]]; const o = def[1] || {};
  const p = { ...base, ...o, j: { ...(o.j || base.j) }, pattern: def[0], name, grupo: info ? info[1] : null, compuesto: info ? info[3] === "Compuesto" : base.snc >= 0.5 };
  // Reparto muscular: principal 1, secundarios 0,5 (conteo fraccional de series).
  p.musculos = info ? { [info[1]]: 1, ...Object.fromEntries(String(info[2] || "").split(",").map((x) => x.trim()).filter(Boolean).map((g) => [g, 0.5])) } : {};
  if (!extra.length) cache.set(name, p);
  return p;
}
export const clearProfileCache = () => cache.clear();

// Alternativas que cargan menos una articulación concreta y trabajan el mismo músculo.
export function jointFriendlyAlternatives(name, joint, extra = []) {
  const me = profile(name, extra); if (!me.grupo) return [];
  return LIB.concat(extra).filter((e) => e[0] !== name && e[1] === me.grupo)
    .map((e) => ({ ex: e[0], p: profile(e[0], extra), hip: e[8] }))
    .filter((x) => (x.p.j[joint] || 0) < (me.j[joint] || 0) - 0.15)
    .sort((a, b) => (a.p.j[joint] || 0) - (b.p.j[joint] || 0) || b.hip - a.hip)
    .slice(0, 2).map((x) => x.ex);
}
// Alternativas con el músculo menos estirado (menos daño) para días de fatiga local alta.
export function lowDamageAlternatives(name, extra = []) {
  const me = profile(name, extra); if (!me.grupo) return [];
  return LIB.concat(extra).filter((e) => e[0] !== name && e[1] === me.grupo)
    .map((e) => ({ ex: e[0], p: profile(e[0], extra), hip: e[8] }))
    .filter((x) => x.p.dano < me.dano - 0.15)
    .sort((a, b) => a.p.dano - b.p.dano || b.hip - a.hip).slice(0, 2).map((x) => x.ex);
}
