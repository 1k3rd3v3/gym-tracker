// Pruebas de la visión con figuras sintéticas (sin cámara).  node tests/vision.test.mjs
import assert from "node:assert/strict";
import { RepCounter } from "../js/vision/reps.js";
import { detect } from "../js/vision/classify.js";
import { upInImage, upInImageFrom, upFromAccel, levelFrom, height, trackPoint, trackHeight, joints, statureFrom, handCenter } from "../js/vision/geometry.js";
import { checkFraming, viewFrom, recommend } from "../js/vision/placement.js";
import { setCurve, repCurve } from "../js/science/curves.js";
import { profile } from "../js/science/profiles.js";
import { liveAdvice } from "../js/science/vbt.js";
import { KalmanCA, rtsSmooth, noiseSigma } from "../js/vision/filters.js";
import { Measure, scaleSample } from "../js/vision/measure.js";
import { analyzeRep, summarizeTechnique } from "../js/vision/technique.js";
import { features, learn, Voter } from "../js/vision/classify.js";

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
    const shape = Array.from({ length: N }, (_, i) => { const u = (i + 0.5) / N; return Math.max(0.05, Math.pow(Math.sin(Math.PI * u), 0.7) - (0.3 + 0.08 * r) * Math.exp(-((u - 0.5) ** 2) / 0.006)); });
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

// ── v2: filtros, medida métrica, técnica y detector que aprende ──
const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
t("Kalman + RTS: velocidad limpia con ruido de 1 cm", () => {
  const ts = [], zs = [], vt = []; for (let i = 0; i < 120; i++) { const tt = i / 30; ts.push(tt); zs.push(0.2 * Math.sin(2 * tt) + 0.01 * gauss()); vt.push(0.4 * Math.cos(2 * tt)); }
  const kf = new KalmanCA({ q: 60, r: 1e-4 }); const vf = ts.map((tt, i) => kf.step(tt, zs[i]).v); const sm = rtsSmooth(ts, zs, ts.map(() => 1e-4), 60);
  const rmse = (a) => Math.sqrt(a.slice(15, -5).reduce((s2, v, i) => s2 + (v - vt[i + 15]) ** 2, 0) / (a.length - 20));
  const fd = zs.map((z, i) => (i ? (z - zs[i - 1]) * 30 : 0));
  assert.ok(rmse(sm.v) < rmse(vf) && rmse(sm.v) < 0.06 && rmse(fd) > 3 * rmse(sm.v), `rts ${rmse(sm.v).toFixed(3)} kf ${rmse(vf).toFixed(3)} dif ${rmse(fd).toFixed(3)}`);
  const sg = noiseSigma(zs.map((z, i) => z - 0.2 * Math.sin(2 * ts[i]))); assert.ok(sg > 0.006 && sg < 0.015, "sigma " + sg);
});
// Perfiles de velocidad concéntrica: mínimo jerk (arranque y final suaves, el modelo fisiológico de Flash y Hogan
// 1985) y uno «brusco» (seno^0,8, arranque casi instantáneo) como caso extremo.
const mjp = (N) => Array.from({ length: N }, (_, i) => { const u = (i + 1) / N; return 10 * u ** 3 - 15 * u ** 4 + 6 * u ** 5; });
const sinp = (N) => { const sh = Array.from({ length: N }, (_, i) => Math.pow(Math.sin((Math.PI * (i + 0.5)) / N), 0.8)); const tot = sh.reduce((a, b) => a + b, 0); let acc = 0; return sh.map((x) => (acc += x) / tot); };
function mcvErr(prof, noise) {
  const errs = []; for (let trial = 0; trial < 6; trial++) {
    const rc = new RepCounter({ minRom: 0.05, r: noise * noise }); let tt = 0; const truth = []; const reps = []; const push = (y) => { const r = rc.push(tt, y + noise * gauss(), null, 1); if (r) reps.push(r); tt += 1 / 30; };
    for (let i = 0; i < 10; i++) push(0.45);
    for (let r = 0; r < 6; r++) { for (let i = 0; i < 42; i++) push(0.45 * (1 + Math.cos((Math.PI * i) / 42)) / 2); for (let i = 0; i < 5; i++) push(0); const mcv = (0.35 + 0.04 * trial) * (1 - 0.07 * r); const N = Math.round((0.45 / mcv) * 30); const pr = prof(N); const t0 = tt; for (let i = 0; i < N; i++) push(0.45 * pr[i]); truth.push(0.45 / (tt - t0)); for (let i = 0; i < 15; i++) push(0.45); }
    for (let i = 0; i < 90; i++) push(0.45);
    assert.equal(reps.length, 6, "reps " + reps.length); reps.forEach((r, i) => errs.push(Math.abs(r.mcv - truth[i]) / truth[i]));
  }
  return errs.reduce((a, b) => a + b, 0) / errs.length;
}
t("MCV con ruido de 1 cm: error medio < 7 % con arranque fisiológico y < 15 % con arranque brusco", () => {
  const m1 = mcvErr(mjp, 0.01), m2 = mcvErr(sinp, 0.01), m3 = mcvErr(mjp, 0.003);
  assert.ok(m1 < 0.07, "mínimo jerk " + (m1 * 100).toFixed(1) + " %"); assert.ok(m2 < 0.15, "brusco " + (m2 * 100).toFixed(1) + " %"); assert.ok(m3 < 0.06, "ruido de imagen " + (m3 * 100).toFixed(1) + " %");
  console.log(`  error medio MCV: ${(m1 * 100).toFixed(1)} % (1 cm), ${(m3 * 100).toFixed(1)} % (3 mm), brusco ${(m2 * 100).toFixed(1)} %`);
});
t("medida métrica: escala por segmentos y fusión imagen + 3D", () => {
  const K = 2.1, asp = 9 / 16; const toImg = (w, cx = 0.5, cy = 0.55) => w.map((p) => ({ x: cx + p.x / (K * asp), y: cy + p.y / K, visibility: 0.95 }));
  const pb = profile("Press banca plano con mancuernas"); const m = new Measure(pb, { altura: 1.75 }); const base = bench[0].w;
  for (let i = 0; i < 60; i++) { const w = base.map((p) => ({ ...p, z: p.z + 0.02 * gauss() })); const wn = w.map((p) => ({ ...p, x: p.x + 0.008 * gauss(), y: p.y + 0.008 * gauss() })); const im = toImg(w).map((p) => ({ ...p, x: p.x + 0.0012 * gauss(), y: p.y + 0.0012 * gauss() })); m.calibrate(im, wn, asp, UP, "I"); }
  const cal = m.finish({ scale: 1 }); assert.ok(Math.abs(cal.k - K) / K < 0.05, "k " + cal.k); assert.ok(cal.wImg > 0.75, "peso imagen " + cal.wImg);
  const k1 = scaleSample(toImg(base), base, asp); assert.ok(Math.abs(k1 - K) < 0.05, "k1 " + k1);
  // La altura fusionada sigue el desplazamiento real de la muñeca.
  const w2 = base.map((p, i) => (i === 15 ? { ...p, y: p.y - 0.1 } : p)); const h1 = m.height(toImg(base), base, asp, UP, "I").h, h2 = m.height(toImg(w2), w2, asp, UP, "I").h;
  assert.ok(Math.abs(h2 - h1 - 0.1) < 0.01, "dh " + (h2 - h1));
  // Huesos rígidos: la longitud del antebrazo se respeta aunque la profundidad venga con ruido.
  const wz = base.map((p, i) => (i === 15 ? { ...p, z: p.z + 0.2 } : p)); const c = m.constrain(wz); const L = Math.hypot(c[15].x - c[13].x, c[15].y - c[13].y, c[15].z - c[13].z);
  assert.ok(Math.abs(L - m.bones["13-15"]) < 1e-6, "hueso " + L);
});
t("técnica: balanceo, asimetría, parcial y bajada rápida", () => {
  const aux = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1)));
  const curl = { rom: 0.4, eccDur: 0.5, pausaAbajo: 0.2, conDur: 1, tpv: 0.5, aux: aux(20, (u) => ({ t: u, tr: 5 + 25 * Math.sin(Math.PI * u), knee: 175, wl: u * 0.4, wr: u * 0.25, vl: 0.9, vr: 0.9 })) };
  const f = analyzeRep(curl, { pattern: "curl", romRef: 0.5 }); const ks = f.map((x) => x.k);
  assert.ok(ks.includes("balanceo") && ks.includes("asimetria") && ks.includes("parcial") && ks.includes("excentrica"), ks.join(","));
  const clean = analyzeRep({ rom: 0.5, eccDur: 1.8, pausaAbajo: 0.3, conDur: 1, tpv: 0.5, aux: aux(20, (u) => ({ t: u, tr: 4, knee: 176, wl: u * 0.5, wr: u * 0.5, vl: 0.9, vr: 0.9 })) }, { pattern: "curl", romRef: 0.5 });
  assert.equal(clean.length, 0, JSON.stringify(clean));
  const sm = summarizeTechnique([{ faltas: f }, { faltas: [] }]); assert.equal(sm.limpias, 1); assert.ok(sm.consejo);
});
t("punto medido = centro de la mano (donde va la mancuerna), con respaldo en la muñeca", () => {
  // Curl: el codo gira y la mano (8 cm más allá de la muñeca) describe un arco mayor que la muñeca.
  const at = (deg) => { const r = (deg * Math.PI) / 180; const E = { x: 0, y: 0, z: 0 }; const W = { x: 0.26 * Math.sin(r), y: 0.26 * Math.cos(r), z: 0, visibility: 0.95 };
    const H = (d, dz) => ({ x: (0.26 + d) * Math.sin(r), y: (0.26 + d) * Math.cos(r), z: dz, visibility: 0.9 }); const w = Array.from({ length: 33 }, () => ({ x: 5, y: 5, z: 5, visibility: 0.9 })); w[13] = E; w[15] = W; w[17] = H(0.09, 0.02); w[19] = H(0.09, -0.02); return w; };
  const up = [0, -1, 0]; const h = (deg, f) => height(f(at(deg)), up);
  const dHand = h(30, (w) => handCenter(w, "I")) - h(150, (w) => handCenter(w, "I")), dWrist = h(30, (w) => w[15]) - h(150, (w) => w[15]);
  assert.ok(dHand / dWrist > 1.15 && dHand / dWrist < 1.3, "mano/muñeca " + (dHand / dWrist).toFixed(2));
  const bad = at(90); bad[17] = { x: 3, y: 3, z: 3, visibility: 0.9 }; assert.equal(handCenter(bad, "I"), bad[15], "dedos imposibles → muñeca");
  const hid = at(90); hid[19].visibility = 0.2; assert.equal(handCenter(hid, "I"), hid[15], "dedos ocultos → muñeca");
});
t("detector: aprende de tus series y el votante estabiliza", () => {
  const F = features(bench.slice(0, 160)); const model = learn(learn({}, F, "press_h"), F, "press_h"); assert.equal(model.press_h.length, 2);
  const d = detect(bench.slice(0, 160), { personal: model, expected: "Press banca plano con mancuernas" }); assert.equal(d.pattern, "press_h"); assert.ok(d.personal && d.conf > 0.5, "conf " + d.conf);
  const v = new Voter(); assert.equal(v.push(d), null); const r = v.push(d); assert.ok(r && r.estable && r.pattern === "press_h");
  const sqd = detect(sq.slice(0, 150), { candidates: ["Sentadilla goblet"] }); assert.equal(sqd.pattern, "squat"); assert.equal(sqd.ex, "Sentadilla goblet");
});
console.log(`\n${ok} pruebas superadas${process.exitCode ? " · HAY FALLOS" : ""}`);
