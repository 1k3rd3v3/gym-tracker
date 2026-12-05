// Dónde poner el móvil: recomendación por patrón, comprobaciones en vivo y registro de la colocación.
// · Sensores: inclinación y giro con DeviceOrientation (la «regla» de nivel).
// · Encuadre: puntos clave visibles, cuerpo entero dentro del cuadro y a buena distancia.
// · Vista: lateral o frontal según la separación de los hombros en la imagen.
// La colocación se guarda con cada serie; repetirla igual hace comparables las velocidades entre sesiones.
import { PATTERNS } from "../science/profiles.js";

const LYING = new Set(["supino", "prono", "inclinado", "lateral"]);
export function recommend(pattern) {
  const p = PATTERNS[pattern] || PATTERNS.press_h; const lying = LYING.has(p.orient);
  return {
    vista: p.view, orientacion: lying ? "horizontal" : "vertical",
    altura: lying ? "a la altura del banco (40–60 cm)" : p.orient === "sentado" ? "a la altura del pecho sentado (≈ 90 cm)" : "a la altura de la cadera (≈ 1 m)",
    distancia: lying ? [1.8, 2.8] : [2.2, 3.5],
    texto: `${p.view === "lateral" ? "De lado" : "De frente"}, móvil ${lying ? "en horizontal" : "en vertical"}, ${lying ? "a la altura del banco" : p.orient === "sentado" ? "a la altura del pecho" : "a la altura de la cadera"} y a ${lying ? "2–3" : "2,5–3,5"} m.`,
    necesarios: needed(pattern),
  };
}
// Puntos que tienen que verse para medir bien cada patrón.
export function needed(pattern) {
  const up = [11, 12, 13, 14, 15, 16], hip = [23, 24], leg = [25, 26, 27, 28];
  const p = PATTERNS[pattern] || {}; if (["squat", "lunge", "calf", "hinge", "hip_thrust", "leg_curl", "leg_raise"].includes(pattern)) return [...up.slice(0, 2), ...hip, ...leg];
  return p.track === "muneca" ? [...up, ...hip] : [...up, ...hip, ...leg];
}

export function checkLevel(lv, rec) {
  const tilt = Math.abs(lv.inclinacion), roll = Math.abs(lv.giro);
  return { ok: tilt <= 12 && roll <= 4, tilt: lv.inclinacion, roll: lv.giro, texto: roll > 4 ? `Endereza el móvil ${lv.giro > 0 ? "a la izquierda" : "a la derecha"} (${Math.round(roll)}°)` : tilt > 12 ? `Inclina la cámara ${lv.inclinacion > 0 ? "hacia abajo" : "hacia arriba"} (${Math.round(tilt)}°)` : "Nivel correcto" };
}

// lms: puntos normalizados de la imagen (x, y en 0–1). aspect = ancho/alto de la imagen.
export function checkFraming(lms, pattern, aspect = 9 / 16) {
  if (!lms) return { ok: false, texto: "No te veo: colócate dentro del encuadre." };
  const need = needed(pattern); const vis = need.map((i) => lms[i] && (lms[i].visibility ?? 1) > 0.55 && lms[i].x > 0.02 && lms[i].x < 0.98 && lms[i].y > 0.02 && lms[i].y < 0.98);
  const frac = vis.filter(Boolean).length / need.length;
  // Tamaño y centro con TODO el cuerpo visible (no solo los puntos necesarios): en un curl de pie los brazos y el
  // tronco ocupan poco aunque estés a la distancia correcta.
  const body = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28].map((i) => lms[i]).filter((p) => p && (p.visibility ?? 1) > 0.5);
  const pts = body.length >= 4 ? body : need.map((i) => lms[i]).filter(Boolean); const ys = pts.map((p) => p.y), xs = pts.map((p) => p.x);
  const h = Math.max(...ys) - Math.min(...ys), w = Math.max(...xs) - Math.min(...xs); const size = Math.max(h, w);
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
  if (frac < 0.85) return { ok: false, frac, texto: "Aléjate o recoloca el móvil: no se ven todos los puntos clave." };
  if (size > 0.92) return { ok: false, frac, size, texto: "Demasiado cerca: aléjate medio metro." };
  if (size < 0.3) return { ok: false, frac, size, texto: "Demasiado lejos: acércate medio metro." };
  if (cx < 0.25 || cx > 0.75) return { ok: false, frac, size, texto: cx < 0.25 ? "Céntrate: muévete a la derecha del encuadre." : "Céntrate: muévete a la izquierda del encuadre." };
  return { ok: true, frac, size, texto: "Encuadre correcto" };
}

// Vista detectada: en lateral los hombros casi se solapan en la imagen.
export function viewFrom(lms, aspect = 9 / 16) {
  if (!lms) return null; const dx = Math.abs(lms[11].x - lms[12].x) * aspect; const torso = Math.hypot((lms[11].x + lms[12].x) / 2 - (lms[23].x + lms[24].x) / 2, ((lms[11].y + lms[12].y) / 2 - (lms[23].y + lms[24].y) / 2)) || 1e-3;
  const r = dx / torso; return r < 0.35 ? "lateral" : r > 0.6 ? "frontal" : "oblicua";
}

// Distancia aproximada con el tamaño de los segmentos en imagen y un campo de visión típico de móvil.
export function estimateDistance(lms, world, vFovDeg = 65) {
  if (!lms || !world) return null;
  const segs = [[23, 25], [25, 27], [24, 26], [26, 28], [11, 23], [12, 24]];
  let best = null; for (const [a, b] of segs) { if ((lms[a].visibility ?? 1) < 0.6 || (lms[b].visibility ?? 1) < 0.6) continue; const img = Math.hypot(lms[a].x - lms[b].x, lms[a].y - lms[b].y); const real = Math.hypot(world[a].x - world[b].x, world[a].y - world[b].y, world[a].z - world[b].z); if (img > 0.05 && (!best || img > best.img)) best = { img, real }; }
  if (!best) return null; const f = 0.5 / Math.tan(((vFovDeg / 2) * Math.PI) / 180);
  return (best.real * f) / best.img;
}

// Luz: brillo medio de una miniatura de 32×18 del fotograma (solo un número; la imagen no se guarda ni se muestra).
export function checkLight(luma) {
  if (luma == null) return { ok: true, texto: "Luz", luma: null };
  return luma < 40 ? { ok: false, luma, texto: "Poca luz: enciende más luz o acércate a una ventana" } : luma > 235 ? { ok: false, luma, texto: "Contraluz o demasiada luz: no pongas la cámara frente a una ventana" } : { ok: true, luma, texto: "Luz suficiente" };
}
