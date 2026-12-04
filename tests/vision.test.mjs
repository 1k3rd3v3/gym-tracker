// Pruebas de la visión con figuras sintéticas (sin cámara).  node tests/vision.test.mjs
import assert from "node:assert/strict";
import { RepCounter } from "../js/vision/reps.js";
import { detect } from "../js/vision/classify.js";
import { upInImage, upInImageFrom, upFromAccel, levelFrom, height, trackPoint, trackHeight, joints, statureFrom } from "../js/vision/geometry.js";
import { checkFraming, viewFrom, recommend } from "../js/vision/placement.js";
import { setCurve, repCurve } from "../js/science/curves.js";
import { profile } from "../js/science/profiles.js";
import { liveAdvice } from "../js/science/vbt.js";

let ok = 0; const t = (name, fn) => { try { fn(); ok++; console.log("✓", name); } catch (e) { console.error("✗", name, "\n ", e.stack.split("\n").slice(0, 3).join("\n ")); process.exitCode = 1; } };
let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; const noise = (s) => (rnd() - 0.5) * 2 * s;
const UP = upInImage(90, 0, 0); // móvil vertical y nivelado
// Plano sagital (adelante, arriba) → mundo MediaPipe (x derecha, y abajo, z profundidad)
const W = (f, u, z = 0, vis = 0.95) => ({ x: f + noise(0.003), y: -u + noise(0.003), z: z + noise(0.003), visibility: vis });
const blank = () => Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0.9 }));

// Press de banca tumbado, vista lateral. Muñeca de 0,08 a 0,52 m sobre el hombro; mancuerna lenta a ~40 %.
function benchFrames(nReps = 6, fps = 30) {
  const frames = []; let tt = 0; const lo = 0.08, hi = 0.52, rom = hi - lo; const L = 0.285;
  const pose = (h) => {
    const w = blank(); const S = [-0.45, 0.0];
    for (const [s, z] of [["I", 0.18], ["D", -0.18]]) {
      const iS = s === "I" ? 11 : 12, iE = s === "I" ? 13 : 14, iW = s === "I" ? 15 : 16, iH = s === "I" ? 23 : 24, iK = s === "I" ? 25 : 26, iA = s === "I" ? 27 : 28, iHe = s === "I" ? 29 : 30, iF = s === "I" ? 31 : 32;
      const d = Math.min(2 * L - 1e-3, h); const off = Math.sqrt(L * L - (d / 2) ** 2);
      w[iS] = W(S[0], S[1], z); w[iW] = W(S[0], S[1] + h, z * 0.8); w[iE] = W(S[0] + off * 0.3, S[1] + h / 2 - off * 0.2, z + Math.sign(z) * off * 0.9);
      w[iH] = W(0, 0, z * 0.6); w[iK] = W(0.42, 0.05, z * 0.6); w[iA] = W(0.5, -0.38, z * 0.6); w[iHe] = W(0.45, -0.42, z * 0.6); w[iF] = W(0.6, -0.42, z * 0.6);
    }
    w[0] = W(-0.62, 0.09, 0); return w;
  };
  const push = (h) => { frames.push({ t: tt, w: pose(h), up: UP }); tt += 1 / fps; };
  for (let k = 0; k < 8; k++) push(hi); // arriba, quieto
  for (let r = 0; r < nReps; r++) {
    const ecc = Math.round(1.1 * fps); for (let i = 0; i < ecc; i++) push(hi - rom * (1 - Math.cos((Math.PI * i) / ecc)) / 2);
    for (let i = 0; i < 4; i++) push(lo);
    const mcv = 0.5 - 0.04 * r; const T = rom / mcv; const N = Math.round(T * fps);
    const shape = Array.from({ length: N }, (_, i) => { const u = (i + 0.5) / N; return Math.max(0.05, Math.pow(Math.sin(Math.PI * u), 0.7) - (0.3 + 0.08 * r) * Math.exp(-((u - 0.6) ** 2) / 0.006)); });
    const tot = shape.reduce((a, b) => a + b, 0); let acc = 0; for (let i = 0; i < N; i++) { acc += shape[i]; push(lo + (rom * acc) / tot); }
    for (let i = 0; i < 10; i++) push(hi);
  }
  for (let k = 0; k < 40; k++) push(hi);
  return frames;
}
// Sentadilla goblet, vista lateral.
function squatFrames(nReps = 4, fps = 30) {
  const frames = []; let tt = 0;
  const pose = (knee) => {
    const w = blank(); const phi = 180 - knee; const a = (phi * 0.45 * Math.PI) / 180, b = (phi * 0.55 * Math.PI) / 180, g = ((phi * 0.3 + 8) * Math.PI) / 180;
    for (const [s, z] of [["I", 0.12], ["D", -0.12]]) {
      const A = [0, 0.08], K = [A[0] + 0.43 * Math.sin(a), A[1] + 0.43 * Math.cos(a)], Hh = [K[0] - 0.43 * Math.sin(b), K[1] + 0.43 * Math.cos(b)], Sh = [Hh[0] + 0.5 * Math.sin(g), Hh[1] + 0.5 * Math.cos(g)];
      const i = s === "I" ? 0 : 1;
      w[27 + i] = W(A[0], A[1], z); w[29 + i] = W(A[0] - 0.05, A[1] - 0.06, z); w[31 + i] = W(A[0] + 0.15, A[1] - 0.07, z);
      w[25 + i] = W(K[0], K[1], z); w[23 + i] = W(Hh[0], Hh[1], z * 0.8); w[11 + i] = W(Sh[0], Sh[1], z * 1.4);
      w[13 + i] = W(Sh[0] + 0.12, Sh[1] - 0.22, z * 1.2); w[15 + i] = W(Sh[0] + 0.18, Sh[1] - 0.08, z * 0.4);
      if (s === "I") w[0] = W(Sh[0] + 0.08, Sh[1] + 0.22, 0);
    }
    return w;
  };
  // Como MediaPipe: coordenadas «world» centradas en la cadera.
  const center = (w) => { const hx = (w[23].x + w[24].x) / 2, hy = (w[23].y + w[24].y) / 2, hz = (w[23].z + w[24].z) / 2; return w.map((p) => ({ ...p, x: p.x - hx, y: p.y - hy, z: p.z - hz })); };
  const push = (k) => { frames.push({ t: tt, w: center(pose(k)), up: UP }); tt += 1 / fps; };
  for (let r = 0; r < nReps; r++) { const n = 45; for (let i = 0; i < n; i++) push(175 - 95 * (1 - Math.cos((Math.PI * i) / n)) / 2); for (let i = 0; i < n; i++) push(80 + 95 * (1 - Math.cos((Math.PI * i) / n)) / 2); for (let i = 0; i < 15; i++) push(175); }
  for (let i = 0; i < 40; i++) push(175);
  return frames;
}

t("vertical real desde la orientación del móvil", () => {
  assert.ok(Math.abs(UP[0]) < 1e-9 && Math.abs(UP[1] + 1) < 1e-9 && Math.abs(UP[2]) < 1e-9, String(UP));
  const lv = levelFrom(upInImage(80, 0, 0)); assert.ok(Math.abs(Math.abs(lv.inclinacion) - 10) < 0.5, JSON.stringify(lv));
  const r5 = (5 * Math.PI) / 180; const lv2 = levelFrom(upInImageFrom(upFromAccel(-9.81 * Math.sin(r5), 9.81 * Math.cos(r5), 0))); assert.ok(Math.abs(Math.abs(lv2.giro) - 5) < 0.5, JSON.stringify(lv2));
  const lv3 = levelFrom(upInImageFrom(upFromAccel(0, 9.81, 0), 90)); assert.ok(Math.abs(Math.abs(lv3.giro) - 90) < 0.5, "apaisado " + JSON.stringify(lv3));
});
const bench = benchFrames();
t("press de banca: cuenta 6 repeticiones con velocidad decreciente", () => {
  const rc = new RepCounter({ minRom: 0.05 }); const reps = [];
  const pb = profile("Press banca plano con mancuernas"); for (const f of bench) { const r = rc.push(f.t, trackHeight(f.w, pb, "I", f.up), joints(f.w, "I").codo, 0.95); if (r) reps.push(r); }
  assert.equal(reps.length, 6, "reps " + reps.length);
  for (let i = 1; i < reps.length; i++) assert.ok(reps[i].mcv < reps[i - 1].mcv + 0.02, `mcv ${reps.map((r) => r.mcv.toFixed(2))}`);
  assert.ok(Math.abs(reps[0].rom - 0.44) < 0.05, "rom " + reps[0].rom); assert.ok(Math.abs(reps[0].mcv - 0.5) < 0.12, "mcv " + reps[0].mcv);
  const sc = setCurve(reps, profile("Press banca plano con mancuernas").demanda); const reg = Object.entries(sc.hist).sort((a, b) => b[1] - a[1])[0][0];
  assert.equal(reg, "media", JSON.stringify(sc.hist));
  const adv = liveAdvice(reps, { ex: "Press banca plano con mancuernas", rirTarget: 1 }); assert.ok(["cerca", "parar"].includes(adv.nivel), adv.nivel + " " + adv.detalle);
});
t("detecta press de banca tumbado", () => {
  const d = detect(bench.slice(0, 160)); assert.equal(d.pattern, "press_h", JSON.stringify(d.ranking)); assert.equal(d.ex, "Press banca plano con mancuernas");
});
const sq = squatFrames();
t("detecta sentadilla y cuenta con la cadera", () => {
  const d = detect(sq.slice(0, 150)); assert.equal(d.pattern, "squat", JSON.stringify(d.ranking));
  const rc = new RepCounter({ minRom: 0.08 }); let n = 0; const ps = profile("Sentadilla goblet"); for (const f of sq) if (rc.push(f.t, trackHeight(f.w, ps, "I", f.up))) n++;
  assert.equal(n, 4);
});
t("estatura estimada por segmentos (escala)", () => { const h = statureFrom(sq[0].w); assert.ok(h > 1.6 && h < 1.95, "h " + h); });
t("encuadre y vista", () => {
  const lms = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 }));
  [[11, 0.5, 0.3], [12, 0.51, 0.3], [13, 0.52, 0.42], [14, 0.53, 0.42], [15, 0.55, 0.52], [16, 0.56, 0.52], [23, 0.5, 0.55], [24, 0.5, 0.55], [25, 0.55, 0.72], [26, 0.55, 0.72], [27, 0.5, 0.9], [28, 0.5, 0.9]].forEach(([i, x, y]) => Object.assign(lms[i], { x, y }));
  assert.equal(checkFraming(lms, "squat").ok, true); assert.equal(viewFrom(lms), "lateral");
  assert.equal(recommend("press_h").orientacion, "horizontal"); assert.equal(recommend("squat").orientacion, "vertical");
});
console.log(`\n${ok} pruebas superadas${process.exitCode ? " · HAY FALLOS" : ""}`);
