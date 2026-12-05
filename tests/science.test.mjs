// Pruebas del motor científico con casos sintéticos de respuesta conocida.  node tests/science.test.mjs
import assert from "node:assert/strict";
import { LIB, BANCA } from "../js/data.js";
import * as A from "../js/algo.js";
import { profile, PATTERNS } from "../js/science/profiles.js";
import { buildEvents, fatigueAt, adjustForFatigue, calibrate, DEFAULT_CAL } from "../js/science/fatigue.js";
import { predictPlateau, trendFit, weeklySeries, plateauPlan } from "../js/science/plateau.js";
import { estimateRIR, liveAdvice, setMetrics, loadVelocity, personalize, afterSet } from "../js/science/vbt.js";
import { repCurve, setCurve, accumulate, analyze, BINS } from "../js/science/curves.js";
import { sessionRpe, sessionLoad, dailyLoads, weekStats, loadWeeks, loadReading } from "../js/science/load.js";

let ok = 0; const t = (name, fn) => { try { fn(); ok++; console.log("✓", name); } catch (e) { console.error("✗", name, "\n ", e.message); process.exitCode = 1; } };
const H = 3600e3;

t("todos los ejercicios tienen perfil completo", () => {
  for (const e of LIB) { const p = profile(e[0]); assert.ok(PATTERNS[p.pattern], e[0]); assert.ok(p.musculos[e[1]] === 1, e[0]); assert.ok(p.snc > 0 && p.dano > 0, e[0]); assert.equal(typeof p.demanda, "function"); }
});

// Sesión de empuje sintética
const push = (fecha, fin, k = 1) => ({ id: fecha, fecha, fin, dia: "Empuje", sets: [
  { ex: BANCA, series: Array.from({ length: 4 }, () => ({ kg: 32 * k, reps: 6, rir: 1 })) },
  { ex: "Press inclinado con mancuernas 30°", series: Array.from({ length: 3 }, () => ({ kg: 26, reps: 10, rir: 1 })) },
  { ex: "Aperturas planas con mancuernas", series: Array.from({ length: 3 }, () => ({ kg: 14, reps: 12, rir: 1 })) },
  { ex: "Press militar sentado con mancuernas", series: Array.from({ length: 3 }, () => ({ kg: 20, reps: 10, rir: 1 })) },
] });

t("fatiga SNC: pico tras la sesión y recuperación en 24–48 h", () => {
  const t0 = Date.UTC(2026, 10, 2, 18); const ev = buildEvents([push("2026-11-02", t0)]);
  const f0 = fatigueAt(ev, t0 + 0.1 * H), f24 = fatigueAt(ev, t0 + 24 * H), f48 = fatigueAt(ev, t0 + 48 * H);
  assert.ok(f0.snc >= 70, "snc tras sesión " + f0.snc); assert.ok(f24.snc < f0.snc * 0.5, "24 h " + f24.snc); assert.ok(f48.snc < 25, "48 h " + f48.snc);
});
t("fatiga muscular: pico ~20 h, resuelta a las 96 h", () => {
  const t0 = Date.UTC(2026, 10, 2, 18); const ev = buildEvents([push("2026-11-02", t0)]);
  const c = (h) => fatigueAt(ev, t0 + h * H).musc.Pecho;
  assert.ok(c(20) > c(1), `20h ${c(20)} > 1h ${c(1)}`); assert.ok(c(20) > c(48)); assert.ok(c(96) < c(20) * 0.25, `96h ${c(96)}`);
  assert.ok(fatigueAt(ev, t0 + 20 * H).musc.Cuádriceps === 0);
});
t("articulación: pico de carga aguda/crónica al duplicar volumen de golpe", () => {
  const ses = []; let t0 = Date.UTC(2026, 9, 1, 18);
  for (let w = 0; w < 5; w++) ses.push(push(A.iso(new Date(t0 + w * 7 * 24 * H)), t0 + w * 7 * 24 * H));
  const tw = t0 + 5 * 7 * 24 * H; for (let d = 0; d < 3; d++) ses.push(push(A.iso(new Date(tw + d * 48 * H)), tw + d * 48 * H));
  const f = fatigueAt(buildEvents(ses), tw + 5 * 24 * H);
  assert.ok(f.acwr.hombro > 1.5, "acwr hombro " + f.acwr.hombro);
});
t("ajuste: pecho muy fatigado recorta series y sugiere variante", () => {
  const f = { snc: 30, musc: { Pecho: 92, Tríceps: 40, Hombro: 30 }, joint: { hombro: 20 }, acwr: {} };
  const [r] = adjustForFatigue([{ ex: "Aperturas planas con mancuernas", series: 4, rir: 1 }], f);
  assert.equal(r.series, 2); assert.ok(r.ajustes.length >= 1); assert.ok(Array.isArray(r.ajustes[0].alt));
});
t("ajuste: SNC alto sube el RIR de los compuestos, no de los aislamientos", () => {
  const f = { snc: 80, musc: {}, joint: {}, acwr: {} };
  const [a, b] = adjustForFatigue([{ ex: BANCA, series: 4, rir: 1 }, { ex: "Elevaciones laterales con mancuernas", series: 4, rir: 0 }], f);
  assert.equal(a.rir, 2); assert.ok(a.kgMult < 1); assert.equal(b.rir, 0);
});
t("calibración: agujetas fuertes con predicción baja suben la ganancia", () => {
  const c = calibrate(DEFAULT_CAL, { agujetas: { Pecho: 3 } }, { musc: { Pecho: 30 }, joint: {}, snc: 20 });
  assert.ok(c.musc > 1);
});

// Datos de fuerza sintéticos: semanas de progreso con frenada.
function series(ex, levels, start = "2026-09-07") {
  const ses = []; levels.forEach((L, w) => { for (const d of [0, 3]) { const fecha = A.addDays(start, 7 * w + d); const kg = Math.round(L * A.pct(8) * 2) / 2; ses.push({ id: fecha, fecha, fin: A.parse(fecha).getTime() + 18 * H, sets: [{ ex, series: [{ kg, reps: 8, rir: 0 }, { kg, reps: 8, rir: 0 }] }] }); } });
  return ses;
}
t("meseta: progreso lineal → progresa", () => {
  const lv = Array.from({ length: 8 }, (_, w) => 40 * (1 + 0.012 * w)); const ses = series(BANCA, lv); const hoy = A.addDays("2026-09-07", 7 * 7 + 4);
  const sets = A.flatSets(ses); const k = A.kalman(BANCA, sets, hoy); const r = predictPlateau(BANCA, { sets, hoy, k, events: buildEvents(ses), nowMs: A.parse(hoy).getTime() + 20 * H });
  assert.equal(r.status, "progresa", r.texto); assert.ok(r.slope > 0.5, "pendiente " + r.slope);
});
t("meseta: frenada clara → desacelera o meseta y programa descarga", () => {
  const lv = [40, 41.2, 42.1, 42.8, 43.2, 43.4, 43.45, 43.45]; const ses = series(BANCA, lv); const hoy = A.addDays("2026-09-07", 7 * 7 + 4);
  const sets = A.flatSets(ses); const k = A.kalman(BANCA, sets, hoy); const r = predictPlateau(BANCA, { sets, hoy, k, events: buildEvents(ses), nowMs: A.parse(hoy).getTime() + 20 * H });
  assert.ok(["desacelera", "meseta"].includes(r.status), r.status + " · " + r.texto); assert.ok(r.deload, "debería programar descarga");
  const plan = plateauPlan([r], BANCA); assert.ok(plan.deload && plan.deload.lunes > hoy);
});
t("meseta: pocos datos → pide más semanas", () => {
  const ses = series(BANCA, [40, 41]); const hoy = A.addDays("2026-09-07", 10); const sets = A.flatSets(ses);
  const r = predictPlateau(BANCA, { sets, hoy, k: A.kalman(BANCA, sets, hoy) }); assert.equal(r.status, "datos");
});

// VBT
const mk = (vs, rom = 0.4) => vs.map((v, i) => ({ mcv: v, rom, conDur: rom / v, i }));
t("VBT: caída lineal → RIR estimado coherente", () => {
  // 0,50 m/s bajando 0,03 por rep; fallo a 0,17 → ~11 reps totales; tras 6 reps quedan ~5
  const reps = mk([0.5, 0.47, 0.44, 0.41, 0.38, 0.35]); const e = estimateRIR(reps, { mvt: 0.17 });
  assert.ok(Math.abs(e.rir - 6) <= 1.5, "rir " + e.rir);
});
t("VBT: consejo «parar» al superar la pérdida objetivo", () => {
  const reps = mk([0.5, 0.48, 0.44, 0.38, 0.33, 0.27, 0.22]); const a = liveAdvice(reps, { ex: BANCA, rirTarget: 1 });
  assert.equal(a.nivel, "parar", a.titulo);
});
t("VBT: recorrido que se acorta → parar por técnica", () => {
  const reps = mk([0.5, 0.49, 0.48, 0.47]); reps[3].rom = 0.28; const a = liveAdvice(reps, { ex: BANCA });
  assert.equal(a.nivel, "parar"); assert.match(a.titulo, /Recorrido/);
});
t("VBT: caída temprana → aviso con matiz", () => {
  const a = liveAdvice(mk([0.5, 0.38]), { ex: BANCA }); assert.equal(a.nivel, "aviso");
});
t("VBT: perfil carga–velocidad y 1RM por velocidad", () => {
  let p; for (const [kg, v] of [[20, 0.9], [26, 0.7], [30, 0.56], [34, 0.42]]) p = personalize(p, { reps: mk([v, v - 0.02, v - 0.05]) }, kg, 2);
  const lv = loadVelocity(p.lv); assert.ok(lv && lv.b < 0); const e = lv.e1rm(0.17); assert.ok(e > 38 && e < 46, "e1rm " + e);
});
t("VBT: tras la serie sugiere subir si sobraban reps", () => {
  const r = afterSet({ reps: mk([0.6, 0.6, 0.59, 0.59, 0.58, 0.58, 0.57, 0.57, 0.56, 0.56]) }, { rmin: 6, rmax: 10, rirTarget: 1, personal: { mvt: 0.17 } });
  assert.equal(r.kgDir, 1);
});

// Curvas de fuerza
function repWithStick(xStick, depth = 0.12) {
  const v = Array.from({ length: BINS }, (_, i) => { const x = (i + 0.5) / BINS; const base = Math.sin(Math.PI * Math.min(1, x * 1.05)) * 0.55 + 0.08; return Math.max(0.03, base - depth * Math.exp(-((x - xStick) ** 2) / 0.006)); });
  return { vbins: v, rom: 0.42 };
}
t("curvas: detecta la zona de estancamiento a mitad del recorrido", () => {
  const c = repCurve(repWithStick(0.5), profile(BANCA).demanda); assert.ok(c.stick, "sin estancamiento"); assert.equal(c.stick.region, "media");
});
t("curvas: acumulado + análisis recomienda variantes de la zona", () => {
  let acc = null; for (let s = 0; s < 3; s++) acc = accumulate(acc, setCurve([repWithStick(0.2), repWithStick(0.22), repWithStick(0.2, 0.18)], profile(BANCA).demanda));
  const a = analyze(BANCA, acc); assert.equal(a.region, "inferior"); assert.ok(a.variantes.length >= 2); assert.ok(a.coincide, "abajo es donde más exige el press");
});
t("curvas: fallo marcado a mano sin cámara", () => {
  let acc = null; acc = accumulate(acc, null, "superior"); acc = accumulate(acc, null, "superior");
  const a = analyze(BANCA, acc); assert.equal(a.region, "superior"); assert.ok(!a.coincide);
});

t("carga sRPE (Foster): carga, monotonía y strain calculados a mano", () => {
  const ses = (fecha, srpe, min) => ({ fecha, srpe, duracion: min, sets: [] });
  assert.equal(sessionLoad(ses("2026-11-30", 7, 60)), 420);
  assert.equal(sessionRpe({ sets: [{ series: [{ rir: 1 }, { rir: 2 }, { rpe: 9 }] }] }), 8.5); // (9 + 8 + 9) / 3 = 8,67 → 8,5
  const ss = [ses("2026-11-30", 7, 60), ses("2026-12-02", 8, 50), ses("2026-12-04", 6, 70)];
  const w = weekStats(dailyLoads(ss, "2026-11-30", "2026-12-06")); // cargas: 420, 0, 400, 0, 420, 0, 0
  const v = [420, 0, 400, 0, 420, 0, 0]; const mean = 1240 / 7; const sd = Math.sqrt(v.reduce((a, x) => a + (x - mean) ** 2, 0) / 7);
  assert.ok(Math.abs(w.total - 1240) < 1e-9 && Math.abs(w.monotonia - mean / sd) < 1e-9 && Math.abs(w.strain - 1240 * (mean / sd)) < 1e-6, JSON.stringify(w));
  // Todos los días igual (sin descanso): monotonía muy alta → aviso si además la carga es alta.
  const diario = []; for (let i = 0; i < 35; i++) diario.push(ses(A.addDays("2026-11-02", i), i >= 28 ? 9 : 5, 60));
  const ws = loadWeeks(diario, "2026-12-06", 5); const rd = loadReading(ws); assert.ok(ws[4].monotonia > 2 && /uniforme/.test(rd.texto), rd.texto);
  assert.equal(sessionLoad({ fecha: "x", srpe: 7, duracion: 868, sets: [] }), 7 * 180, "entreno olvidado abierto: máximo 180 min");
});
console.log(`\n${ok} pruebas superadas${process.exitCode ? " · HAY FALLOS" : ""}`);
