// Pruebas de coherencia biomecánica y física de la cámara.  node tests/biomech.test.mjs
// · Dirección de las fases: con pesos libres, la concéntrica sube la carga y el punto bajo es la posición alargada.
// · Fuerza y potencia: segunda ley de Newton, impulso nulo entre reposos (fuerza media ≈ m·g) y trabajo = m·g·h.
// · Fases y tempo medidos frente a la verdad conocida; RPE a partir de RIR.
import assert from "node:assert/strict";
import { RepCounter } from "../js/vision/reps.js";
import { PhaseTracker } from "../js/vision/phases.js";
import { BODY_FRAC, SEG, systemMass, rpeFromRir, G } from "../js/science/kinetics.js";
import { PATTERNS } from "../js/science/profiles.js";

let ok = 0; const t = (name, fn) => { try { fn(); ok++; console.log("✓", name); } catch (e) { console.error("✗", name, "\n ", e.stack.split("\n").slice(0, 3).join("\n ")); process.exitCode = 1; } };
let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const rad = (d) => (d * Math.PI) / 180;
const mono = (f, a, b, n = 40) => { let prev = f(a); for (let i = 1; i <= n; i++) { const x = a + ((b - a) * i) / n; const y = f(x); if (y < prev - 1e-9) return false; prev = y; } return true; };

t("cada patrón tiene masa corporal equivalente y valores fisiológicos (Winter 2009)", () => {
  for (const p of Object.keys(PATTERNS)) assert.ok(BODY_FRAC[p] > 0 && BODY_FRAC[p] < 1, p + " " + BODY_FRAC[p]);
  assert.ok(Math.abs(SEG.tronco + SEG.cabeza + 2 * (SEG.mano + SEG.antebrazo + SEG.brazo) - 0.678) < 0.001, "HAT = 0,678");
  assert.ok(Math.abs(BODY_FRAC.squat - 0.79) < 0.02, "sentadilla " + BODY_FRAC.squat);
  assert.ok(Math.abs(BODY_FRAC.calf - 0.971) < 0.001);
  const g = systemMass("squat", { kg: 20, n: 1, bw: 80 }); assert.ok(Math.abs(g.masa - (20 + 80 * BODY_FRAC.squat)) < 1e-9);
  const c2 = systemMass("curl", { kg: 14, n: 2, bw: 80 }).masa, c1 = systemMass("curl", { kg: 14, n: 1, bw: 80 }).masa;
  assert.ok(Math.abs(c2 - (28 + 80 * BODY_FRAC.curl)) < 1e-9 && Math.abs(c1 - (14 + 40 * BODY_FRAC.curl)) < 1e-9, "curl a una mano cuenta un brazo");
});

t("concéntrica = la carga sube y el punto bajo = músculo alargado (cinemática por patrón)", () => {
  const Lu = 0.3, Lf = 0.27, Lt = 0.43, Ls = 0.43, Ltr = 0.5;
  // Curl de pie: flexión de codo 10°→150° (bíceps se acorta) sube la muñeca; abajo, codo extendido = bíceps largo.
  assert.ok(mono((f) => -Lf * Math.cos(rad(f)), 10, 150), "curl");
  // Press (brazo vertical): extensión de codo 80°→175° sube la muñeca.
  assert.ok(mono((e) => Lu * Math.sin(rad(45)) + Math.sqrt(Math.max(0, Lu * Lu + Lf * Lf - 2 * Lu * Lf * Math.cos(rad(e)))) * 0.5, 80, 175), "press");
  // Elevación lateral: abducción 10°→90° sube la muñeca.
  assert.ok(mono((a) => -(Lu + Lf) * Math.cos(rad(a)), 10, 90), "elevación lateral");
  // Sentadilla: extensión de rodilla 80°→175° sube la cadera (geometría del muslo y la pierna).
  assert.ok(mono((k) => { const phi = rad(180 - k); return Ls * Math.cos(phi * 0.45) + Lt * Math.cos(phi * 0.55); }, 80, 175), "sentadilla");
  // Peso muerto rumano: de 90° de flexión de cadera a tronco vertical sube la muñeca.
  assert.ok(mono((h) => Ltr * Math.cos(rad(90 - h)) - 0.6, 0, 90), "bisagra");
  // Curl femoral tumbado: el tobillo sube solo hasta 90° de flexión de rodilla (más allá la gravedad ya no se opone).
  assert.ok(mono((f) => Ls * Math.sin(rad(f)), 0, 90) && !mono((f) => Ls * Math.sin(rad(f)), 90, 130), "curl femoral hasta 90°");
});

// Trayectoria de una repetición: reposo arriba, excéntrica, pausa, concéntrica de mínimo jerk (empieza y acaba en reposo).
function repTrack({ fps = 60, rom = 0.5, ecc = 2, con = 1, pause = 0.3, reps = 1, noise = 0 }) {
  const out = []; let tt = 0; const add = (y) => { out.push([tt, y + noise * gauss()]); tt += 1 / fps; };
  const mj = (u) => 10 * u ** 3 - 15 * u ** 4 + 6 * u ** 5; const truth = [];
  for (let i = 0; i < fps * 0.6; i++) add(rom);
  for (let r = 0; r < reps; r++) {
    const ne = Math.round(ecc * fps); for (let i = 0; i < ne; i++) add(rom * (1 - mj(i / ne)));
    for (let i = 0; i < Math.round(pause * fps); i++) add(0);
    const nc = Math.round(con * fps); const t0 = tt; for (let i = 0; i <= nc; i++) add(rom * mj(i / nc));
    truth.push({ t0, con, ecc, rom });
    for (let i = 0; i < fps * 0.5; i++) add(rom);
  }
  for (let i = 0; i < fps * 2; i++) add(rom);
  return { pts: out, truth };
}

t("fuerza y potencia: impulso nulo (F media ≈ m·g), trabajo = m·g·h y pico de Newton", () => {
  const m = 32, rom = 0.5, con = 1; const { pts } = repTrack({ rom, con, fps: 60 });
  const rc = new RepCounter({ minRom: 0.05, r: 1e-8 }); rc.setMass(m); let rep = null; for (const [tt, y] of pts) rep = rc.push(tt, y, null, 1) || rep;
  assert.ok(rep, "sin repetición");
  // Analítico (mínimo jerk): a_max = 5,7735·h/T²; potencia media = m·g·h/T.
  const aMax = (5.7735 * rom) / (con * con); const fPk = m * (G + aMax), pMean = (m * G * rom) / con;
  assert.ok(Math.abs(rep.fRel - 1) < 0.03, "F media / m·g = " + rep.fRel.toFixed(3));
  assert.ok(Math.abs(rep.fPeak - fPk) / fPk < 0.04, `F pico ${rep.fPeak.toFixed(0)} N vs ${fPk.toFixed(0)} N`);
  assert.ok(Math.abs(rep.pMean - pMean) / pMean < 0.08, `P media ${rep.pMean.toFixed(0)} W vs ${pMean.toFixed(0)} W`);
  assert.ok(rep.mpf >= rep.fMean - 1e-6 && rep.mpp >= rep.pMean - 1e-6, "la fase propulsiva media ≥ la de toda la fase");
});

t("con ruido de cámara (3 mm, 30 fps): fuerza media ±5 %, potencia media ±12 %", () => {
  const m = 25; const errF = [], errP = []; for (let k = 0; k < 8; k++) {
    const rom = 0.4 + 0.02 * k, con = 0.8 + 0.1 * k; const { pts } = repTrack({ rom, con, fps: 30, noise: 0.003, reps: 2 });
    const rc = new RepCounter({ minRom: 0.05, r: 0.003 ** 2 }); rc.setMass(m); const reps = []; for (const [tt, y] of pts) { const r = rc.push(tt, y, null, 1); if (r) reps.push(r); }
    assert.equal(reps.length, 2); for (const r of reps) { errF.push(Math.abs(r.fRel - 1)); errP.push(Math.abs(r.pMean - (m * G * rom) / con) / ((m * G * rom) / con)); }
  }
  const mF = errF.reduce((a, b) => a + b, 0) / errF.length, mP = errP.reduce((a, b) => a + b, 0) / errP.length;
  assert.ok(mF < 0.05, "error F media " + (mF * 100).toFixed(1) + " %"); assert.ok(mP < 0.12, "error P media " + (mP * 100).toFixed(1) + " %");
});

t("fases en tiempo real: secuencia, tempo y profundidad", () => {
  const ecc = 2, con = 1, rom = 0.45; const { pts } = repTrack({ rom, ecc, con, fps: 30, noise: 0.002, reps: 3 });
  const rc = new RepCounter({ minRom: 0.05, r: 0.002 ** 2 }); const ph = new PhaseTracker(); const seq = []; const ev = [];
  for (const [tt, y] of pts) { const rep = rc.push(tt, y, null, 1); if (rep) ph.setRef({ top: Math.max(...rc.trail(6).map((s) => s.y)), rom: rep.rom, pv: rep.pv }); const p = rc.phase(); const s = ph.update(tt, p.y, p.v); if (seq[seq.length - 1] !== s.fase) seq.push(s.fase); ev.push(...ph.take()); }
  const str = seq.join(">"); assert.ok(/excentrica>abajo>concentrica>arriba>excentrica>abajo>concentrica/.test(str), str);
  // Tempo medido de la última excéntrica frente al real (2 s), con el retardo de los filtros.
  assert.ok(Math.abs(ph.last.excentrica - ecc) < 0.45, "excéntrica " + ph.last.excentrica.toFixed(2) + " s");
  assert.ok(Math.abs(ph.last.concentrica - con) < 0.35, "concéntrica " + ph.last.concentrica.toFixed(2) + " s");
  assert.ok(ev.filter((e) => e.k === "profundidad").length >= 1, JSON.stringify(ev));
  assert.ok(!ev.some((e) => e.k === "corto" || e.k === "rapida"), JSON.stringify(ev));
});

t("regulación: avisa de bajada rápida y de recorrido corto", () => {
  const rc = new RepCounter({ minRom: 0.05, r: 1e-6 }); const ph = new PhaseTracker(); const ev = []; let tt = 0; const fps = 30;
  const feed = (y) => { const rep = rc.push(tt, y, null, 1); if (rep) ph.setRef({ top: Math.max(...rc.trail(6).map((s) => s.y)), rom: rep.rom, pv: rep.pv }); const p = rc.phase(); ph.update(tt, p.y, p.v); ev.push(...ph.take()); tt += 1 / fps; };
  const mj = (u) => 10 * u ** 3 - 15 * u ** 4 + 6 * u ** 5;
  for (let i = 0; i < 20; i++) feed(0.5);
  const rep = (depth, ecc) => { const ne = Math.round(ecc * fps); for (let i = 0; i < ne; i++) feed(0.5 - depth * mj(i / ne)); for (let i = 0; i < 6; i++) feed(0.5 - depth); for (let i = 0; i <= 30; i++) feed(0.5 - depth + depth * mj(i / 30)); for (let i = 0; i < 15; i++) feed(0.5); };
  rep(0.45, 2); rep(0.45, 2); rep(0.45, 0.6); rep(0.3, 2);
  assert.ok(ev.some((e) => e.k === "rapida"), "bajada rápida " + JSON.stringify(ev));
  assert.ok(ev.some((e) => e.k === "corto" && e.depth < 0.8), "corto " + JSON.stringify(ev));
});

t("tiempos por repetición: excéntrica, pausa abajo y concéntrica frente a la verdad", () => {
  for (const [fps, noise] of [[60, 0], [30, 0.003]]) {
    const { pts } = repTrack({ rom: 0.45, ecc: 2, con: 1, pause: 0.3, reps: 3, fps, noise }); const rc = new RepCounter({ minRom: 0.05, r: Math.max(1e-8, noise * noise) }); const reps = [];
    for (const [tt, y] of pts) { const r = rc.push(tt, y, null, 1); if (r) reps.push(r); }
    assert.equal(reps.length, 3);
    for (const r of reps.slice(1)) {
      assert.ok(Math.abs(r.eccDur - 2) < 0.3, `excéntrica ${r.eccDur.toFixed(2)} s (${fps} fps)`);
      assert.ok(Math.abs(r.conDur - 1) < 0.15, `concéntrica ${r.conDur.toFixed(2)} s (${fps} fps)`);
      assert.ok(Math.abs(r.pausaAbajo - 0.3) < 0.25, `pausa ${r.pausaAbajo.toFixed(2)} s (${fps} fps)`);
    }
  }
});
t("RPE desde RIR (escala de Zourdos 2016)", () => {
  assert.equal(rpeFromRir(0), 10); assert.equal(rpeFromRir(1), 9); assert.equal(rpeFromRir(2.4), 7.5); assert.equal(rpeFromRir(8), 5); assert.equal(rpeFromRir(null), null);
});
console.log(`\n${ok} pruebas superadas${process.exitCode ? " · HAY FALLOS" : ""}`);
