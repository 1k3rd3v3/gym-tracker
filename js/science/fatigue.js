// Modelo de fatiga por tejido · tres compartimentos con dinámicas distintas.
//
// 1. SNC (fatiga neuromuscular/sistémica): sube con cargas altas (%1RM), con series cerca del fallo y con
//    compuestos. Decae de forma exponencial (τ ≈ 26 h): la función neuromuscular se recupera en 24–48 h si no
//    vas al fallo y tarda más si vas (Morán-Navarro 2017; Pareja-Blanco 2020).
// 2. Músculo local (daño + fatiga periférica) por grupo muscular: componente aguda rápida (τ 6 h) más un
//    componente de daño con forma gamma que alcanza su pico ~20 h después y se resuelve a las 72–96 h
//    (curso típico de las agujetas y la CK). Pesa más con el músculo alargado, más reps y ejercicios nuevos
//    (efecto de la serie repetida: el daño baja cuanto más repites un ejercicio).
// 3. Articulación/tendón: carga por articulación según el ejercicio, crece con la intensidad relativa.
//    Decae despacio (τ ≈ 40 h; la síntesis de colágeno sigue elevada ~72 h) y además se vigila el pico de carga
//    aguda frente a la crónica (7 frente a 28 días): los tendones toleran mal los saltos bruscos.
//
// Cada compartimento se expresa en % de una capacidad de referencia multiplicada por una ganancia individual
// (k) que se calibra con tus sensaciones (agujetas, molestias, energía) y con la velocidad de la cámara.
import { GRUPOS } from "../data.js";
import { pct, clamp, parse } from "../algo.js";
import { profile, JOINTS, jointFriendlyAlternatives, lowDamageAlternatives } from "./profiles.js";
const dec = (x, d) => Number(x).toFixed(d).replace(".", ",");

export const FAT = { tauSnc: 26, tauAcute: 6, tauDmg: 20, tauJoint: 40, acuteW: 0.6, cap: { snc: 8.5, musc: 6.5, joint: 12 }, tauA: 7, tauC: 28 };
export const DEFAULT_CAL = { snc: 1, musc: 1, joint: 1, n: 0 };
const H = 3600e3;

// Instante de una sesión: fin real, o la tarde de ese día si no hay hora.
export const sessionTime = (s) => s.fin || s.inicio || parse(s.fecha).getTime() + 18 * H;

// Proximidad al fallo → esfuerzo 0–1 (RIR 0 = 1; RIR 2 ≈ 0,45; RIR 4 ≈ 0,2).
export const effort = (rir) => Math.exp(-0.4 * Math.max(0, rir));

// Dosis de una serie en cada tejido.
export function setDose(p, { reps, rir, vl }, novelty = 1) {
  reps = Math.max(1, reps || 1); rir = Math.max(0, rir ?? 2);
  // Si la cámara midió pérdida de velocidad alta, la serie estuvo más cerca del fallo de lo anotado.
  if (vl != null && vl > 0) rir = Math.min(rir, Math.max(0, 4.5 - vl / 10));
  const I = pct(reps + rir); const E = effort(rir);
  const snc = p.snc * Math.pow(I / 0.75, 2) * (0.35 + 0.65 * E);
  const dmg = p.dano * Math.sqrt(reps / 10) * (0.3 + 0.7 * E) * novelty;
  const musc = {}; for (const [g, s] of Object.entries(p.musculos)) musc[g] = s * dmg * (s < 1 ? 0.7 : 1);
  const joint = {}; for (const [j, c] of Object.entries(p.j)) joint[j] = c * Math.pow(I / 0.75, 1.5) * Math.sqrt(reps / 8);
  return { snc, musc, joint, I, E };
}

// Eventos de carga a partir de las sesiones (una entrada por serie dura), con novedad por ejercicio.
export function buildEvents(sesiones, extra = []) {
  const out = []; const seen = new Map(); // ex → tiempos de sesiones previas
  const ordered = [...sesiones].sort((a, b) => sessionTime(a) - sessionTime(b));
  for (const s of ordered) {
    const t = sessionTime(s);
    for (const st of s.sets || []) {
      const prevT = (seen.get(st.ex) || []).filter((x) => x > t - 42 * 24 * H && x < t);
      const novelty = 1 + 0.6 * Math.exp(-prevT.length / 2);
      const p = profile(st.ex, extra);
      for (const x of st.series || []) {
        if (!(x.reps > 0) || !(x.kg > 0)) continue;
        out.push({ t, ex: st.ex, reps: x.reps, rir: x.rir ?? 2, vl: x.v ? x.v.vl : null, dose: setDose(p, { reps: x.reps, rir: x.rir ?? 2, vl: x.v ? x.v.vl : null }, novelty) });
      }
      seen.set(st.ex, [...(seen.get(st.ex) || []), t]);
    }
  }
  return out;
}

const dmgKernel = (dtH) => (dtH < 0 ? 0 : FAT.acuteW * Math.exp(-dtH / FAT.tauAcute) + (dtH / FAT.tauDmg) * Math.exp(1 - dtH / FAT.tauDmg));

// Estado de fatiga en un instante.
export function fatigueAt(events, tMs, cal = DEFAULT_CAL) {
  let snc = 0; const musc = Object.fromEntries(GRUPOS.map((g) => [g, 0])); const joint = Object.fromEntries(JOINTS.map((j) => [j, 0]));
  const acute = Object.fromEntries(JOINTS.map((j) => [j, 0])), chronic = Object.fromEntries(JOINTS.map((j) => [j, 0]));
  for (const e of events) {
    const dtH = (tMs - e.t) / H; if (dtH < 0) continue;
    snc += e.dose.snc * Math.exp(-dtH / FAT.tauSnc);
    const k = dmgKernel(dtH); for (const [g, v] of Object.entries(e.dose.musc)) if (musc[g] != null) musc[g] += v * k;
    const kj = Math.exp(-dtH / FAT.tauJoint), ka = Math.exp(-dtH / 24 / FAT.tauA), kc = Math.exp(-dtH / 24 / FAT.tauC);
    for (const [j, v] of Object.entries(e.dose.joint)) { joint[j] += v * kj; acute[j] += v * ka / FAT.tauA; chronic[j] += v * kc / FAT.tauC; }
  }
  const pc = (x, cap, k) => Math.round(clamp((100 * x * k) / cap, 0, 199));
  const acwr = {}; for (const j of JOINTS) acwr[j] = chronic[j] > 0.15 ? acute[j] / chronic[j] : null;
  return {
    t: tMs,
    snc: pc(snc, FAT.cap.snc, cal.snc),
    musc: Object.fromEntries(Object.entries(musc).map(([g, v]) => [g, pc(v, FAT.cap.musc, cal.musc)])),
    joint: Object.fromEntries(Object.entries(joint).map(([j, v]) => [j, pc(v, FAT.cap.joint, cal.joint)])),
    acwr,
  };
}

// Serie temporal (para gráficos): cada `stepH` horas entre dos instantes.
export function fatigueSeries(events, fromMs, toMs, stepH = 6, cal = DEFAULT_CAL) {
  const out = []; for (let t = fromMs; t <= toMs; t += stepH * H) out.push(fatigueAt(events, t, cal)); return out;
}

// Lo más cargado ahora mismo.
export function topFatigue(f, n = 3) {
  const m = Object.entries(f.musc).sort((a, b) => b[1] - a[1]).slice(0, n);
  const j = Object.entries(f.joint).sort((a, b) => b[1] - a[1]).slice(0, n);
  return { musc: m, joint: j };
}
export const level = (pc) => (pc >= 75 ? "alta" : pc >= 50 ? "media" : "baja");

// Horas hasta que un compartimento baje de un umbral si no entrenas (búsqueda hacia delante).
export function hoursUntil(events, nowMs, cal, pick, thr = 50, maxH = 120) {
  for (let h = 0; h <= maxH; h += 3) if (pick(fatigueAt(events, nowMs + h * H, cal)) < thr) return h;
  return null;
}

// ── Ajuste de la sesión siguiente ──
// Recibe filas ya prescritas (series, rir, kg…) y el estado de fatiga en el momento de entrenar.
export function adjustForFatigue(rows, f, extra = []) {
  return rows.map((r) => {
    const p = profile(r.ex, extra); const out = { ...r, ajustes: [...(r.ajustes || [])], kgMult: r.kgMult || 1 };
    if (r.fase === "Descarga") return out;
    const fm = p.grupo ? f.musc[p.grupo] || 0 : 0;
    if (fm >= 85 && out.series > 1) {
      const cut = Math.min(2, out.series - 1); out.series -= cut;
      const alt = p.dano >= 0.6 ? lowDamageAlternatives(r.ex, extra) : [];
      out.ajustes.push({ tejido: "musculo", texto: `${p.grupo} aún al ${fm} % de fatiga local: −${cut} ${cut > 1 ? "series" : "serie"}.`, alt, por: "El daño muscular alcanza su pico 1–2 días después; añadir volumen encima retrasa la recuperación sin más estímulo." });
    } else if (fm >= 60 && out.series > 2) {
      out.series -= 1;
      out.ajustes.push({ tejido: "musculo", texto: `${p.grupo} al ${fm} %: −1 serie.`, por: "Fatiga local residual moderada: mantienes el estímulo con menos volumen basura." });
    }
    if (p.snc >= 0.5 && f.snc >= 50) {
      const strong = f.snc >= 75; out.rir = (out.rir ?? 1) + 1; out.kgMult *= strong ? 0.95 : 0.975;
      if (strong && out.series > 2) out.series -= 1;
      out.ajustes.push({ tejido: "snc", texto: `Sistema nervioso al ${f.snc} %: RIR +1${strong ? ", carga −5 % y −1 serie" : " y carga −2,5 %"}.`, por: "Con fatiga neuromuscular alta la velocidad y la fuerza máxima bajan; quedarte más lejos del fallo evita alargar la recuperación." });
    }
    for (const [j, c] of Object.entries(p.j)) {
      if (c < 0.5) continue; const jf = f.joint[j] || 0, ratio = f.acwr[j];
      const spike = ratio != null && ratio >= 1.5;
      if (jf >= 65 || spike) {
        out.kgMult *= 0.9; out.repsExtra = (out.repsExtra || 0) + 3;
        out.ajustes.push({ tejido: "articulacion", joint: j, texto: spike ? `Pico de carga en ${j === "muneca" ? "muñeca" : j}: ${dec(ratio, 1)}× tu media de 4 semanas. Carga −10 % y +3 reps.` : `${j === "muneca" ? "Muñeca" : j[0].toUpperCase() + j.slice(1)} al ${jf} %: carga −10 % y +3 reps.`, alt: jointFriendlyAlternatives(r.ex, j, extra), por: "Tendones y articulaciones se adaptan más despacio que el músculo; menos carga y más reps mantienen el estímulo muscular con menos tensión articular." });
        break;
      }
    }
    return out;
  });
}

// Calibración con el diario: agujetas (0–3), molestias articulares (0–3) y energía (−1, 0, 1).
const Y = [0.05, 0.4, 0.7, 1.0];
export function calibrate(cal, checkin, f) {
  const c = { ...DEFAULT_CAL, ...cal }; const step = (k, err, a) => clamp(k * Math.exp(a * err), 0.5, 2);
  const m = Object.entries(checkin.agujetas || {}).filter(([g]) => f.musc[g] != null);
  if (m.length) { const err = m.reduce((s, [g, v]) => s + (Y[v] - Math.min(1.3, f.musc[g] / 100)), 0) / m.length; c.musc = step(c.musc, err, 0.25); }
  const jj = Object.entries(checkin.articulaciones || {}).filter(([j]) => f.joint[j] != null);
  if (jj.length) { const err = jj.reduce((s, [j, v]) => s + (Y[v] - Math.min(1.3, f.joint[j] / 100)), 0) / jj.length; c.joint = step(c.joint, err, 0.2); }
  const obs = checkin.vbtSnc != null ? checkin.vbtSnc : checkin.energia != null ? [0.75, 0.35, 0.1][checkin.energia + 1] : null;
  if (obs != null) c.snc = step(c.snc, obs - Math.min(1.3, f.snc / 100), checkin.vbtSnc != null ? 0.3 : 0.15);
  c.n = (c.n || 0) + 1; return c;
}

// Resumen de disposición para una lista de músculos de hoy (0–100, más = mejor).
export function readinessScore(f, grupos) {
  const ms = grupos.length ? grupos.map((g) => f.musc[g] || 0) : [0];
  const worstJ = Math.max(0, ...Object.values(f.joint));
  const s = 100 - (0.4 * Math.max(...ms) + 0.35 * f.snc + 0.25 * worstJ);
  return Math.round(clamp(s, 0, 100));
}
