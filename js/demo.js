// Datos de ejemplo: 8 semanas inventadas, marcadas con demo: true.
import { TEMPLATES, BANCA, PLAN_12, LIB } from "./data.js";
import { addDays, monday, e1rm, targetReps } from "./algo.js";
import { setCurve, accumulate, BINS } from "./science/curves.js";
import { profile } from "./science/profiles.js";

const BASE = { "Press inclinado con mancuernas 30°": 22, "Remo a una mano apoyado en banco": 28, "Pullover con mancuerna en banco": 22, "Elevación lateral tumbado de lado en banco": 6, "Extensión de tríceps sobre la cabeza": 22, "Curl inclinado con mancuernas": 11, "Sentadilla búlgara con mancuernas": 18, "Peso muerto rumano con mancuernas": 28, "Sentadilla goblet con talones elevados": 26, "Curl femoral tumbado con mancuerna": 14, "Elevación de talones de pie a una pierna": 18, "Crunch con mancuerna": 12, "Remo con pecho apoyado en banco inclinado": 20, "Aperturas planas con mancuernas": 12, "Press militar sentado con mancuernas": 18, "Pájaros en banco inclinado": 7, "Elevaciones laterales con mancuernas": 8, "Press francés con mancuernas": 12, "Curl martillo": 14, "Hip thrust con mancuerna en banco": 34, "Zancada inversa con mancuernas": 18, "Elevación de talones sentado": 20, "Elevación de piernas en banco con mancuerna": 4 };

export function makeDemo(hoy) {
  let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const inicio = addDays(monday(hoy), -56);
  const tpl = TEMPLATES.tp; const offs = [0, 1, 3, 4];
  const sesiones = []; let rot = 0; const best = {};
  for (let w = 0; w <= 8; w++) {
    const descarga = w % 4 === 3;
    for (const o of offs) {
      const fecha = addDays(inicio, 7 * w + o);
      if (fecha >= hoy || (w > 0 && rnd() < 0.07)) continue;
      const day = tpl.days[rot % tpl.days.length]; rot++;
      const sets = []; let prs = 0, vol = 0;
      for (const r of day.rows) {
        let series = descarga ? Math.max(1, Math.round(r.series / 2)) : r.series;
        let rir = r.rir + (descarga ? 2 : 0), rmin = r.rmin, rmax = r.rmax;
        let kg;
        if (r.prog === "plan") { const p = PLAN_12[w % 12]; series = p[1]; rmin = p[2]; rmax = p[3]; rir = p[4]; const e = 33.2 * (1 + 0.012 * w); kg = Math.floor(e / (1 + (targetReps(rmin, rmax) + rir) / 30) / 2) * 2; }
        else { const b = r.ex === BANCA ? 24 : (BASE[r.ex] || 10); const step = b >= 12 ? 2 : 1; kg = Math.max(step, Math.round(b * (1 + 0.012 * w) * (descarga ? 0.92 : 1) / step) * step); }
        let rep = Math.min(rmax, rmin + Math.floor((rmax - rmin) * (0.3 + 0.15 * (w % 4)) + rnd() * 1.6));
        const serie = [];
        for (let k = 0; k < series; k++) { serie.push({ kg, reps: rep, rir }); if (rnd() < 0.45) rep = Math.max(rmin - 1, rep - 1); }
        const mine = Math.max(...serie.map((x) => e1rm(x.kg, x.reps, x.rir)));
        if (best[r.ex] && mine > best[r.ex] + 0.01) prs++;
        best[r.ex] = Math.max(best[r.ex] || 0, mine);
        const m = (LIB.find((e) => e[0] === r.ex) || [])[5] || 2;
        vol += serie.reduce((a, x) => a + x.kg * x.reps * m, 0);
        sets.push({ ex: r.ex, series: serie });
      }
      sesiones.push({ id: fecha + "_" + day.name.replace(/[^A-Za-z0-9]+/g, "-").toLowerCase(), fecha, dia: day.name, sets, prs, vol: Math.round(vol), duracion: 55 + Math.round(rnd() * 20), deload: descarga, demo: true });
    }
  }
  const cuerpo = [];
  for (let w = 0; w <= 8; w++) {
    for (const o of [0, 3]) {
      const fecha = addDays(inicio, 7 * w + o); if (fecha > hoy) break;
      const n = (rnd() - 0.5) * 0.6;
      const c = { fecha, peso: +(78 + 0.17 * (w + o / 7) + n).toFixed(1), demo: true };
      if (o === 0) Object.assign(c, { grasa: +(16.4 - 0.08 * w).toFixed(1), musculo: +(41.8 + 0.1 * w).toFixed(1), pecho: +(101 + 0.25 * w).toFixed(1), brazo: +(36 + 0.08 * w).toFixed(1), pierna: +(57.4 + 0.12 * w).toFixed(1), gluteo: +(98 + 0.1 * w).toFixed(1), abdomen: +(82.6 - 0.06 * w).toFixed(1) });
      cuerpo.push(c);
    }
  }
  return { inicio, sesiones, cuerpo };
}

// Datos de cámara de ejemplo para el press de banca: velocidades por posición con una zona de frenada a mitad
// del recorrido (para ver curvas de fuerza, perfil carga–velocidad y VBT sin haber grabado nada).
export function demoVision() {
  const rep = (r, depth) => ({ rom: 0.42, mcv: 0.5 - 0.04 * r, vbins: Array.from({ length: BINS }, (_, i) => { const x = (i + 0.5) / BINS; return Math.max(0.03, (0.5 - 0.04 * r) * (Math.sin(Math.PI * Math.min(1, x * 1.05)) * 1.1 + 0.15) - depth * Math.exp(-((x - 0.55) ** 2) / 0.006)); }) });
  let acc = null; for (let s = 0; s < 4; s++) acc = accumulate(acc, setCurve(Array.from({ length: 7 }, (_, r) => rep(r, 0.04 + 0.025 * r)), profile(BANCA).demanda));
  acc = accumulate(acc, null, "media");
  const lv = [[26, 0.66], [28, 0.6], [30, 0.53], [32, 0.47], [34, 0.41], [30, 0.55], [32, 0.46]].map(([kg, v], i) => ({ kg, v, t: Date.now() - (7 - i) * 864e5 }));
  return { curvas: { [BANCA]: acc }, vbt: { [BANCA]: { mvt: 0.17, vlFail: 0.62, n: 7, lv } } };
}
