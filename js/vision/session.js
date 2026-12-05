// Sesión de visión: cámara → MediaPipe Pose (en el dispositivo) → figura 3D → repeticiones, velocidad, técnica y consejo.
// No se dibuja ni se guarda el vídeo: el <video> está oculto y solo se pinta la figura de líneas.
//
// Cadena de medida (v2):
// 1. Tiempo de captura real de cada fotograma (requestVideoFrameCallback) en vez del momento en que se procesa.
// 2. Suavizado One Euro de los 33 puntos (dibujo y ángulos) y huesos de longitud fija calibrados contigo.
// 3. Altura del punto seguido fusionando imagen (precisa en el plano) y 3D (robusta a la profundidad), con pesos
//    según el ruido medido mientras estás quieto, y escala métrica por tus segmentos y tu altura.
// 4. Kalman de aceleración constante en vivo + suavizado RTS por repetición (ver reps.js).
// 5. Técnica por repetición, consejo de velocidad con matices y detector de ejercicio bayesiano que aprende de ti.
// 6. Se adapta al móvil: comprueba la luz, pasa al modelo rápido si no llega a ~14 fps y mide la calidad real.
// 7. Tiempo real: la figura se dibuja a la frecuencia de la pantalla (60 Hz) con predicción a partir de los dos
//    últimos fotogramas analizados (compensa la latencia del modelo), coloreada por fase (excéntrica, estiramiento,
//    concéntrica, arriba), con avisos de tempo y profundidad, y fuerza y potencia por repetición (Newton + Winter).
import { upFromAccel, upFromOrientation, upInImageFrom, levelFrom, bestSide, joints, statureFrom, posture, height, handCenter, BONES } from "./geometry.js";
import { RepCounter } from "./reps.js";
import { detect, Voter, exFor } from "./classify.js";
import { recommend, checkLevel, checkFraming, viewFrom, estimateDistance, checkLight } from "./placement.js";
import { LandmarkSmoother } from "./filters.js";
import { Measure, imageHeight } from "./measure.js";
import { analyzeRep, summarizeTechnique, TIP } from "./technique.js";
import { profile } from "../science/profiles.js";
import { liveAdvice, setMetrics, estimateRIR } from "../science/vbt.js";
import { LIB } from "../data.js";
import { PhaseTracker, COLOR } from "./phases.js";
import { systemMass, rpeFromRir } from "../science/kinetics.js";

let lmP = null, lmQ = null;
export function loadPose(q = "full") {
  if (lmP && lmQ === q) return lmP;
  lmQ = q;
  lmP = (async () => {
    const base = new URL("../../vendor/", import.meta.url).href;
    const { FilesetResolver, PoseLandmarker } = await import(base + "mediapipe/vision_bundle.mjs");
    const fs = await FilesetResolver.forVisionTasks(base + "mediapipe/wasm");
    const opts = (delegate) => ({ baseOptions: { modelAssetPath: base + `models/pose_landmarker_${q}.task`, delegate }, runningMode: "VIDEO", numPoses: 1, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
    try { return await PoseLandmarker.createFromOptions(fs, opts("GPU")); } catch (e) { return await PoseLandmarker.createFromOptions(fs, opts("CPU")); }
  })();
  lmP.catch(() => { lmP = null; });
  return lmP;
}

// Modelo en un worker (fuera del hilo principal). Se resuelve cuando el modelo está listo; si falla o tarda > 25 s, se rechaza
// y la sesión usa el modelo en el hilo principal.
export function createPoseWorker(q = "full") {
  return new Promise((resolve, reject) => {
    let w; try { w = new Worker(new URL("./pose-worker.js", import.meta.url)); } catch (e) { return reject(e); }
    const to = setTimeout(() => { w.terminate(); reject(new Error("worker: tiempo agotado")); }, 25000);
    w.onmessage = (e) => { const d = e.data || {}; if (d.type === "ready") { clearTimeout(to); w.onmessage = null; w.delegate = d.delegate; resolve(w); } else if (d.type === "error") { clearTimeout(to); w.terminate(); reject(new Error(d.error)); } };
    w.onerror = (e) => { clearTimeout(to); w.terminate(); reject(e instanceof Error ? e : new Error("worker")); };
    w.postMessage({ type: "init", base: new URL("../../vendor/", import.meta.url).href, q });
  });
}

// Gravedad del dispositivo (acelerómetro con filtro paso bajo; orientación como respaldo).
class Gravity {
  constructor() { this.g = null; this.o = null; this.hist = []; this.ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }
  async start() {
    try { if (typeof DeviceMotionEvent !== "undefined" && DeviceMotionEvent.requestPermission) await DeviceMotionEvent.requestPermission(); } catch (e) { /* sin permiso */ }
    try { if (typeof DeviceOrientationEvent !== "undefined" && DeviceOrientationEvent.requestPermission) await DeviceOrientationEvent.requestPermission(); } catch (e) { /* sin permiso */ }
    this.onM = (e) => { const a = e.accelerationIncludingGravity; if (!a || a.x == null) return; const k = 0.12; this.g = this.g ? this.g.map((v, i) => v + k * ([a.x, a.y, a.z][i] - v)) : [a.x, a.y, a.z]; this.hist.push(Math.hypot(a.x, a.y, a.z)); if (this.hist.length > 40) this.hist.shift(); };
    this.onO = (e) => { if (e.beta != null) this.o = { beta: e.beta, gamma: e.gamma }; };
    addEventListener("devicemotion", this.onM); addEventListener("deviceorientation", this.onO);
  }
  stop() { removeEventListener("devicemotion", this.onM); removeEventListener("deviceorientation", this.onO); }
  get has() { return !!(this.g || this.o); }
  device() {
    if (this.g) { let inv = this.ios; if (this.o && this.o.beta > 45 && Math.abs(this.g[1]) > 3) inv = this.g[1] < 0; return upFromAccel(this.g[0], this.g[1], this.g[2], inv); }
    if (this.o) return upFromOrientation(this.o.beta, this.o.gamma);
    return null;
  }
  // Vertical en la imagen. Con la pantalla girada, el signo del ángulo varía entre navegadores: se elige el que deja «arriba» hacia arriba.
  image() {
    const ud = this.device(); if (!ud) return [0, -1, 0];
    const th = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    const a = upInImageFrom(ud, th), b = upInImageFrom(ud, -th); return a[1] <= b[1] ? a : b;
  }
  still() { if (this.hist.length < 20) return true; const m = this.hist.reduce((s, x) => s + x, 0) / this.hist.length; return Math.sqrt(this.hist.reduce((s, x) => s + (x - m) ** 2, 0) / this.hist.length) < 0.25; }
}

// Articulación principal de cada ejercicio (lado izquierdo; el derecho es +1).
const ROMJ = { codo: [11, 13, 15], hombro: [23, 11, 13], cadera: [11, 23, 25], rodilla: [23, 25, 27], tobillo: [25, 27, 31] };
const avg = (a) => { const v = a.filter((x) => x != null && isFinite(x)); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
// Huesos del motor principal (se colorean por fase).
const CHAIN = { muneca: [[11, 13], [13, 15], [12, 14], [14, 16]], cadera: [[23, 25], [25, 27], [24, 26], [26, 28], [11, 23], [12, 24], [23, 24]], hombro: [[11, 23], [12, 24], [11, 12]], tobillo: [[23, 25], [25, 27], [24, 26], [26, 28]] };
const rr = (g, x, y, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); };

export class VisionSession {
  constructor({ ex, extra = [], rirTarget = 1, candidates = [], personal = {}, modelo = null, altura = 1.75, calidad = "full", kg = 0, bw = 75, imagen = true, on = {} }) {
    this.p = profile(ex || "", extra); this.ex = ex; this.extra = extra; this.rirTarget = rirTarget; this.candidates = candidates; this.personal = personal; this.modelo = modelo; this.altura = altura; this.calidad = calidad; this.on = on;
    const row = LIB.find((e) => e[0] === ex) || extra.find((e) => e[0] === ex) || []; this.uni = row[5] === 1; this.nDb = row[5] === 1 ? 1 : 2; this.kg = kg || 0; this.bw = bw || 75;
    this.phases = new PhaseTracker(); this.phaseState = null; this.showImage = imagen !== false;
    this.rec = recommend(this.p.pattern); this.grav = new Gravity(); this.stage = "inicio"; this.reps = []; this.frames = []; this.okSince = null; this.scaleS = []; this.scale = 1; this.lastTs = 0; this.fps = 0; this.vis = []; this.trailPx = []; this.detected = null; this.advice = null;
    this.measure = new Measure(this.p, { altura }); this.smI = new LandmarkSmoother({ minCutoff: 1.0, beta: 0.5 }); this.smW = new LandmarkSmoother({ minCutoff: 1.0, beta: 0.4 }); this.voter = new Voter();
    this.light = null; this.nFrames = 0; this.lowFpsSince = null; this.distS = [];
    this.counter = new RepCounter({ minRom: ["calf", "shrug"].includes(this.p.pattern) ? 0.025 : 0.05 });
  }
  setStage(s) { this.stage = s; this.on.stage && this.on.stage(s, this); }
  async start(video, canvas) {
    this.video = video; this.canvas = canvas; this.ctx = canvas.getContext("2d");
    this.setStage("cargando");
    await this.grav.start();
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } } });
    const tr = this.stream.getVideoTracks()[0]; const st = tr.getSettings ? tr.getSettings() : {}; this.front = st.facingMode === "user"; this.camFps = st.frameRate || null;
    video.srcObject = this.stream; video.muted = true; video.playsInline = true;
    // Si la cámara no envía imagen en 8 s (bloqueada por otra app, permisos a medias), se avisa en vez de esperar sin fin.
    await Promise.race([video.play(), new Promise((_, rej) => setTimeout(() => rej(new Error("La cámara no envía imagen. Ciérrala en otras apps y vuelve a intentarlo.")), 8000))]);
    await this.initModel(this.calidad);
    this.setStage("colocar"); this.t0 = performance.now(); this.renderLoop(); this.loop(null);
  }
  // Modelo: primero en un worker (interfaz fluida); si no se puede, en el hilo principal.
  async initModel(q) {
    if (typeof Worker !== "undefined" && typeof createImageBitmap === "function" && !this.noWorker) {
      try { this.attachWorker(await createPoseWorker(q)); return; } catch (e) { this.workerError = String(e && e.message); }
    }
    this.lm = await loadPose(q);
  }
  attachWorker(w) {
    this.worker = w; this.inflight = false;
    w.onmessage = (e) => { const d = e.data || {}; if (d.type !== "result" || this.stopped) return; this.inflight = false; if (d.error) return;
      this.infMs = this.infMs ? 0.9 * this.infMs + 0.1 * d.ms : d.ms;
      try { this.process({ landmarks: d.landmarks ? [d.landmarks] : [], worldLandmarks: d.world ? [d.world] : [] }, d.ts); } catch (err) { this.on.error && this.on.error(err); } };
  }
  // Dibujo a la frecuencia de la pantalla, con la figura adelantada según su velocidad (máx. 50 ms).
  renderLoop() {
    const step = () => {
      if (this.stopped) return; const d = this.ds;
      if (d) { let lms = d.lms; if (lms && d.prev && d.t > d.tPrev) { const h = Math.max(0, Math.min(0.05, (performance.now() - d.t) / 1000)); const k = Math.min(1.5, h / ((d.t - d.tPrev) / 1000)); if (k > 0) lms = lms.map((q, i) => { const o = d.prev[i]; return o ? { ...q, x: q.x + (q.x - o.x) * k, y: q.y + (q.y - o.y) * k } : q; }); } this.draw(lms, d.aspect); }
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
  loop(md) {
    if (this.stopped) return;
    const v = this.video; const next = () => (v.requestVideoFrameCallback ? v.requestVideoFrameCallback((now, m) => this.loop(m)) : requestAnimationFrame(() => this.loop(null)));
    try { this.frame(md); } catch (e) { this.on.error && this.on.error(e); }
    next();
  }
  // Modelo rápido si el móvil no llega: se cambia durante la colocación, nunca a mitad de serie.
  switchModel(q) {
    if (this.busy) return; this.busy = true;
    const done = () => { this.calidad = q; this.autoLite = true; this.tsw = []; this.on.model && this.on.model(q, this); };
    if (this.worker) { createPoseWorker(q).then((w) => { const old = this.worker; this.attachWorker(w); old.terminate(); done(); }).catch(() => {}).finally(() => { this.busy = false; }); return; }
    loadPose(q).then((lm) => { this.lm = lm; done(); }).catch(() => {}).finally(() => { this.busy = false; });
  }
  // Brillo medio con una miniatura de 32×18 (solo un número; la imagen no se conserva).
  sampleLight(v) {
    try { const c = (this.lc ||= Object.assign(document.createElement("canvas"), { width: 32, height: 18 })); const g = (this.lg ||= c.getContext("2d", { willReadFrequently: true })); g.drawImage(v, 0, 0, 32, 18); const d = g.getImageData(0, 0, 32, 18).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; g.clearRect(0, 0, 32, 18); return s / (d.length / 4); } catch (e) { return null; }
  }
  frame(md) {
    const v = this.video; if (v.readyState < 2 || this.busy || (!this.lm && !this.worker)) return;
    if (this.worker && this.inflight) return; // el worker sigue con el anterior: se salta este fotograma
    // Tiempo de captura del fotograma (mejor que el de proceso: la velocidad depende de él).
    let ts = (md && (md.captureTime || md.expectedDisplayTime)) || performance.now(); if (!(ts > this.lastTs)) ts = this.lastTs + 1; this.lastTs = ts;
    if (this.worker) {
      this.inflight = true; const w = this.worker;
      createImageBitmap(v).then((bmp) => { if (this.stopped || w !== this.worker) { bmp.close && bmp.close(); this.inflight = false; return; } w.postMessage({ type: "frame", bitmap: bmp, ts }, [bmp]); }).catch(() => { this.inflight = false; });
      return;
    }
    const t1 = performance.now(); const res = this.lm.detectForVideo(v, ts); this.infMs = this.infMs ? 0.9 * this.infMs + 0.1 * (performance.now() - t1) : performance.now() - t1;
    this.process(res, ts);
  }
  // Procesa el resultado del modelo para el fotograma capturado en `ts` (venga del worker o del hilo principal).
  process(res, ts) {
    const v = this.video; if (this.stopped || !v) return; const t = ts / 1000;
    (this.tsw ||= []).push(ts); while (this.tsw.length > 2 && ts - this.tsw[0] > 2000) this.tsw.shift(); this.fps = this.tsw.length > 2 ? ((this.tsw.length - 1) * 1000) / (ts - this.tsw[0]) : 0;
    const raw = res.landmarks && res.landmarks[0], wRaw = res.worldLandmarks && res.worldLandmarks[0];
    const aspect = v.videoWidth / Math.max(1, v.videoHeight); const up = this.grav.image(); const lev = levelFrom(up);
    const lms = raw ? this.smI.apply(raw, t) : null;
    if (this.nFrames++ % 30 === 0) this.light = this.sampleLight(v);
    this.ds = { lms, aspect, t: ts, prev: this.ds && this.ds.lms, tPrev: this.ds ? this.ds.t : 0 };
    const levelSt = this.grav.has ? checkLevel(lev, this.rec) : { ok: true, texto: "Sin sensores: comprueba que el móvil esté recto", tilt: 0, roll: 0, sinSensor: true };
    if (!raw || !wRaw) { this.status = { level: levelSt, framing: checkFraming(null, this.p.pattern, aspect), luz: checkLight(this.light), lost: true }; this.on.status && this.on.status(this.status, this); return; }
    const side = this.side || bestSide(wRaw);
    if (this.stage === "colocar") {
      const st = { level: levelSt, framing: checkFraming(lms, this.p.pattern, aspect), vista: viewFrom(lms, aspect), dist: estimateDistance(lms, wRaw), still: this.grav.still(), luz: checkLight(this.light), fps: Math.round(this.fps), modelo: this.calidad };
      st.vistaOk = !st.vista || st.vista === this.rec.vista || st.vista === "oblicua";
      const h = statureFrom(wRaw); if (h) { this.scaleS.push(h); if (this.scaleS.length > 60) this.scaleS.shift(); }
      if (st.dist) { this.distS.push(st.dist); if (this.distS.length > 60) this.distS.shift(); }
      this.measure.calibrate(raw, wRaw, aspect, up, side);
      if (this.calidad === "full" && this.fps > 0 && this.fps < 14 && ts - this.t0 > 3000) { this.lowFpsSince ||= ts; if (ts - this.lowFpsSince > 2500) this.switchModel("lite"); } else this.lowFpsSince = null;
      this.status = st; this.on.status && this.on.status(st, this);
      const ok = st.level.ok && st.framing.ok && st.vistaOk && st.still;
      if (ok) { this.okSince ||= ts; if (ts - this.okSince > 1200) this.ready(st, lev); } else this.okSince = null;
      return;
    }
    if (this.stage !== "listo" && this.stage !== "serie") return;
    this.side = side;
    const wC = this.measure.constrain(this.smW.apply(wRaw, t));
    const J = joints(wC, side); this.lastJ = J; const ang = this.p.rom ? J[this.p.rom] : null;
    const m = this.measure.height(raw, wRaw, aspect, up, side);
    const visPts = [11, 12, 13, 14, 15, 16, 23, 24].map((i) => raw[i].visibility ?? 1); const vis = visPts.reduce((a, b) => a + b, 0) / visPts.length; this.vis.push(vis); if (this.vis.length > 600) this.vis.shift();
    const wh = (i) => (this.measure.k ? imageHeight(raw[i], up, aspect) * this.measure.k : height(wRaw[i], up) * this.scale);
    const kx = Math.abs(raw[27].x - raw[28].x);
    const aux = { t, tr: posture(wC, up).tronco, knee: J.rodilla, wl: wh(15), wr: wh(16), vl: raw[15].visibility ?? 1, vr: raw[16].visibility ?? 1, kneeRatio: kx > 0.02 ? Math.abs(raw[25].x - raw[26].x) / kx : null };
    if (this.frames.length < 1200) this.frames.push({ w: wC, up, t });
    const rep = this.counter.push(t, m.h, ang, vis, aux);
    if (this.stage === "listo" && this.counter.idleFor(t) < 0.3 && ts - this.readyAt > 800) this.setStage("serie");
    if (rep) this.onRep(rep);
    // Fase en tiempo real y avisos de regulación (tempo y profundidad).
    const ph = this.counter.phase(); this.phaseState = ph.y != null ? this.phases.update(t, ph.y, ph.v) : null;
    for (const e of this.phases.take()) this.on.cue && this.on.cue(e, this);
    if (this.on.tick && ts - (this.lastTick || 0) > 90) { this.lastTick = ts; this.on.tick({ ...ph, ...(this.phaseState || {}), v: ph.v }, this); }
    // Detección continua (cada ~1,5 s con movimiento): el votante solo responde cuando es estable.
    if (this.stage === "serie" && this.frames.length > 60 && ts - (this.lastDet || 0) > 1500) { this.lastDet = ts; this.vote(this.frames.slice(-150)); }
    if (this.stage === "serie" && this.reps.length && this.counter.idleFor(t) > 5) this.finish();
  }
  vote(frames) {
    const d = detect(frames, { candidates: this.candidates, extra: this.extra, personal: this.modelo, expected: this.ex });
    const r = this.voter.push(d); if (r) { if (!r.ex) r.ex = exFor(r.pattern, { candidates: this.candidates, extra: this.extra, expected: this.ex }); this.detected = r; }
  }
  // Patrón para la técnica: el previsto, salvo que el detector esté seguro de que haces otro.
  pattern() { const d = this.detected; return d && d.estable && d.conf >= 0.6 && d.pattern !== this.p.pattern ? d.pattern : this.p.pattern; }
  onRep(rep) {
    const romRef = this.reps.length ? Math.max(...this.reps.slice(0, 3).map((r) => r.rom)) : null;
    rep.faltas = analyzeRep(rep, { pattern: this.pattern(), uni: this.uni, romRef, vista: this.camara && this.camara.vista });
    delete rep.aux; delete rep.auxEcc;
    this.reps.push(rep); if (this.stage === "listo") this.setStage("serie");
    const pvs = this.reps.map((r) => r.pv).sort((a, b) => a - b);
    this.phases.setRef({ top: Math.max(...this.counter.trail(6).map((s) => s.y)), rom: Math.max(...this.reps.slice(0, 3).map((r) => r.rom)), pv: pvs[Math.floor(pvs.length / 2)] });
    let a = liveAdvice(this.reps, { ex: this.ex, extra: this.extra, rirTarget: this.rirTarget, quality: this.quality(), personal: this.personal });
    const f = rep.faltas.find((x) => x.sev >= 2);
    if (f && (!a || a.nivel === "seguir")) a = { ...(a || {}), nivel: "tecnica", titulo: f.txt, detalle: TIP[f.k], voz: f.txt };
    this.advice = a;
    if (this.reps.length >= 2) this.vote(this.frames.slice(-240));
    this.on.rep && this.on.rep(rep, this);
  }
  ready(st, lev) {
    const med = (a) => (a.length ? a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)] : null);
    const h = med(this.scaleS); this.scale = h ? Math.max(0.85, Math.min(1.2, this.altura / h)) : 1;
    const dist = med(this.distS) || st.dist || null;
    const cal = this.measure.finish({ scale: this.scale, distancia: dist }); this.counter.setNoise(cal.sigma * cal.sigma);
    this.masa = systemMass(this.p.pattern, { kg: this.kg, n: this.nDb, bw: this.bw }); this.counter.setMass(this.masa.masa);
    this.camara = { inclinacion: Math.round(lev.inclinacion), giro: Math.round(lev.giro), orientacion: this.video.videoWidth > this.video.videoHeight ? "horizontal" : "vertical", vista: st.vista, distancia: dist ? Math.round(dist * 10) / 10 : null, escala: Math.round(this.scale * 100) / 100, sensores: this.grav.has, delantera: !!this.front, modelo: this.calidad, fpsCamara: this.camFps ? Math.round(this.camFps) : null };
    this.readyAt = performance.now(); this.setStage("listo");
  }
  skipPlacement() { const lev = levelFrom(this.grav.image()); this.ready(this.status || { vista: null, dist: null }, lev); }
  // Calidad 0–1: visibilidad, fotogramas por segundo, ruido real de la medida y luz.
  quality() {
    const v = this.vis.slice(-90); const m = v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
    const fpsF = this.fps >= 24 ? 1 : this.fps >= 15 ? 0.8 : this.fps >= 10 ? 0.6 : 0.4;
    const noise = this.reps.length ? this.reps.slice(-4).reduce((s, r) => s + (r.ruido || 0), 0) / Math.min(4, this.reps.length) : this.measure.sigma;
    const nF = Math.max(0.4, Math.min(1, 1 - (noise * 1000 - 5) / 20));
    const lF = this.light == null || (this.light >= 40 && this.light <= 235) ? 1 : 0.8;
    return Math.max(0, Math.min(1, (m - 0.5) * 2)) * fpsF * nF * lF;
  }
  finish() {
    if (this.stage === "fin") return; this.setStage("fin");
    if (this.frames.length > 40) { const d = detect(this.frames.slice(-480), { candidates: this.candidates, extra: this.extra, personal: this.modelo, expected: this.ex }); const v = this.voter.push(d); this.detected = (v && v.estable ? v : d) || this.detected; if (this.detected && !this.detected.ex) this.detected.ex = exFor(this.detected.pattern, { candidates: this.candidates, extra: this.extra, expected: this.ex }); }
    this.on.end && this.on.end(this.result(), this);
  }
  result() {
    const m = setMetrics(this.reps); const est = estimateRIR(this.reps, { mvt: this.personal.mvt || this.p.mvt, vlFail: this.personal.vlFail });
    const sysRel = this.measure.k ? 0.03 : 0.08; const errs = this.reps.filter((r) => r.mcv > 0 && isFinite(r.err)).map((r) => Math.sqrt((r.err / r.mcv) ** 2 + sysRel ** 2)).sort((a, b) => a - b);
    return {
      reps: this.reps, metrics: m, rir: est.rir, rirConf: est.conf, rpe: rpeFromRir(est.rir), camara: this.camara || null, masa: this.masa || null,
      cinetica: this.reps.some((r) => r.pMean) ? { pMedia: avg(this.reps.map((r) => r.pMean)), pPico: Math.max(...this.reps.map((r) => r.pPeak || 0)), fPico: Math.max(...this.reps.map((r) => r.fPeak || 0)), mpv: avg(this.reps.map((r) => r.mpv)), ecc: avg(this.reps.map((r) => r.eccDur)), con: avg(this.reps.map((r) => r.conDur)) } : null,
      deteccion: this.detected ? { pattern: this.detected.pattern, conf: Math.round(this.detected.conf * 100) / 100, ex: this.detected.ex, F: this.detected.F, personal: !!this.detected.personal } : null,
      tecnica: summarizeTechnique(this.reps), medida: { ...this.measure.info(), precision: errs.length ? Math.round(errs[Math.floor(errs.length / 2)] * 1000) / 1000 : null, precisionTipo: "relativa", luz: this.light != null ? Math.round(this.light) : null },
      calidad: Math.round(this.quality() * 100) / 100, fps: Math.round(this.fps),
    };
  }
  stop() { this.stopped = true; if (this.raf) cancelAnimationFrame(this.raf); if (this.worker) { this.worker.terminate(); this.worker = null; } this.grav.stop(); if (this.stream) this.stream.getTracks().forEach((t) => t.stop()); if (this.video) this.video.srcObject = null; }

  // Figura de líneas (sin imagen), encajada en el lienzo conservando la proporción, con el ángulo de la
  // articulación principal, el punto seguido con su estela y un indicador de recorrido.
  draw(lms, aspect) {
    const c = this.canvas, g = this.ctx; const dpr = Math.min(2, window.devicePixelRatio || 1); const W = c.clientWidth * dpr, H = c.clientHeight * dpr;
    if (!W || !H) return;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    let fw = W, fh = W / aspect; if (fh > H) { fh = H; fw = H * aspect; } const ox = (W - fw) / 2, oy = (H - fh) / 2;
    const v = this.video; const img = this.showImage && v && v.readyState >= 2 && v.videoWidth;
    if (img) {
      // Tu imagen en vivo (solo en pantalla: no se guarda ni sale del móvil). Detrás, la misma imagen a pantalla
      // completa y atenuada rellena las bandas; delante, la imagen entera para que la figura coincida al píxel.
      const sc = Math.max(W / v.videoWidth, H / v.videoHeight); const cw = v.videoWidth * sc, ch = v.videoHeight * sc;
      g.save(); if (this.front) { g.translate(W, 0); g.scale(-1, 1); }
      g.globalAlpha = 0.3; g.drawImage(v, (W - cw) / 2, (H - ch) / 2, cw, ch); g.globalAlpha = 1;
      g.drawImage(v, this.front ? W - ox - fw : ox, oy, fw, fh); g.restore();
      g.fillStyle = "rgba(0,0,0,0.22)"; g.fillRect(0, 0, W, H);
      const t = g.createLinearGradient(0, 0, 0, H); t.addColorStop(0, "rgba(0,0,0,0.55)"); t.addColorStop(0.22, "rgba(0,0,0,0)"); t.addColorStop(0.7, "rgba(0,0,0,0)"); t.addColorStop(1, "rgba(0,0,0,0.65)"); g.fillStyle = t; g.fillRect(0, 0, W, H);
    } else {
      const bg = g.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, Math.max(W, H) * 0.7); bg.addColorStop(0, "#161618"); bg.addColorStop(1, "#000"); g.fillStyle = bg; g.fillRect(0, 0, W, H);
      g.strokeStyle = "rgba(255,255,255,0.07)"; g.lineWidth = 1 * dpr; rr(g, ox + 0.5, oy + 0.5, fw - 1, fh - 1, 18 * dpr); g.stroke();
    }
    // Guía de encuadre durante la colocación: dónde debe quedar tu cuerpo.
    if (this.stage === "colocar") {
      const lying = this.rec && this.rec.orientacion === "horizontal"; const gw = lying ? fw * 0.84 : Math.min(fw * 0.6, fh * 0.42), gh = lying ? fh * 0.46 : fh * 0.84;
      const gx = ox + (fw - gw) / 2, gy = oy + (fh - gh) / 2 + (lying ? fh * 0.06 : 0); const okF = this.status && this.status.framing && this.status.framing.ok;
      g.setLineDash(okF ? [] : [10 * dpr, 10 * dpr]); g.lineWidth = (okF ? 3 : 2) * dpr; g.strokeStyle = okF ? "rgba(244,244,245,0.9)" : "rgba(244,244,245,0.55)"; rr(g, gx, gy, gw, gh, 28 * dpr); g.stroke(); g.setLineDash([]);
    }
    if (!lms) { this.trailPx = []; return; }
    const P = (p) => [ox + (this.front ? 1 - p.x : p.x) * fw, oy + p.y * fh]; const vis = (i) => lms[i].visibility ?? 1;
    // Suelo bajo los pies
    const feet = [29, 30, 31, 32].filter((i) => vis(i) > 0.4);
    if (feet.length) { const fy = Math.max(...feet.map((i) => P(lms[i])[1])) + 6 * dpr; const gr = g.createLinearGradient(ox, 0, ox + fw, 0); gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(0.5, "rgba(255,255,255,0.22)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.strokeStyle = gr; g.lineWidth = 1.5 * dpr; g.beginPath(); g.moveTo(ox, fy); g.lineTo(ox + fw, fy); g.stroke(); }
    g.lineCap = "round"; g.lineJoin = "round";
    const live = this.stage === "listo" || this.stage === "serie"; const pc = live && this.phaseState ? this.phaseState.color : null;
    const chain = new Set((CHAIN[this.p.track] || []).map(([a, b]) => a + "-" + b));
    for (const pass of [0, 1]) for (const [a, b] of BONES) {
      if (vis(a) < 0.35 || vis(b) < 0.35) continue; const [x1, y1] = P(lms[a]), [x2, y2] = P(lms[b]); const al = Math.min(1, (vis(a) + vis(b)) / 2 + 0.15);
      const col = pc && chain.has(a + "-" + b) ? pc : "#F4F4F5"; g.globalAlpha = pass ? al : 0.16 * al; g.strokeStyle = col; g.lineWidth = (pass ? (col === "#F4F4F5" ? 4.5 : 6) : 15) * dpr; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    }
    g.globalAlpha = 1;
    for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) { if (vis(i) < 0.35) continue; const [x, y] = P(lms[i]); g.fillStyle = "#0B0B0C"; g.beginPath(); g.arc(x, y, 5.5 * dpr, 0, 7); g.fill(); g.strokeStyle = "#F4F4F5"; g.lineWidth = 2.2 * dpr; g.stroke(); }
    if (vis(0) > 0.35) { const [x, y] = P(lms[0]); const [ax, ay] = P(lms[11]), [bx, by] = P(lms[12]); const sw = Math.hypot(ax - bx, ay - by); g.strokeStyle = "#F4F4F5"; g.lineWidth = 3.5 * dpr; g.beginPath(); g.arc(x, y, Math.max(10 * dpr, Math.min(28 * dpr, sw * 0.38 || 14 * dpr)), 0, 7); g.stroke(); }
    const sI = (this.side || "I") === "I" ? 0 : 1;
    // Ángulo de la articulación principal: arco en la imagen y grados medidos en 3D con huesos rígidos.
    const rj = this.p.rom && ROMJ[this.p.rom]; const deg = this.lastJ && this.p.rom ? this.lastJ[this.p.rom] : null;
    if (rj && deg != null && this.stage !== "colocar") {
      const [ia, ib, ic] = rj.map((i) => i + sI);
      if ([ia, ib, ic].every((i) => vis(i) > 0.45)) {
        const [ax, ay] = P(lms[ia]), [bx, by] = P(lms[ib]), [cx, cy] = P(lms[ic]); const a1 = Math.atan2(ay - by, ax - bx), a2 = Math.atan2(cy - by, cx - bx);
        let d = a2 - a1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; const r = 26 * dpr;
        g.strokeStyle = "rgba(244,244,245,0.9)"; g.lineWidth = 2.5 * dpr; g.beginPath(); g.arc(bx, by, r, a1, a1 + d, d < 0); g.stroke();
        const am = a1 + d / 2; const lx = bx + Math.cos(am) * (r + 22 * dpr), ly = by + Math.sin(am) * (r + 22 * dpr);
        g.font = `700 ${13 * dpr}px "Plus Jakarta Sans", system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; const txt = Math.round(deg) + "°"; const tw = g.measureText(txt).width + 14 * dpr;
        g.fillStyle = "rgba(11,11,12,0.8)"; rr(g, lx - tw / 2, ly - 11 * dpr, tw, 22 * dpr, 11 * dpr); g.fill(); g.fillStyle = "#F4F4F5"; g.fillText(txt, lx, ly);
      }
    }
    // Punto seguido y su estela
    const idx = { muneca: 15 + sI, tobillo: 27 + sI }[this.p.track];
    const tp = this.p.track === "muneca" ? handCenter(lms, this.side || "I", 0.08) : idx != null ? lms[idx] : this.p.track === "cadera" ? { x: (lms[23].x + lms[24].x) / 2, y: (lms[23].y + lms[24].y) / 2 } : { x: (lms[11].x + lms[12].x) / 2, y: (lms[11].y + lms[12].y) / 2 };
    const tc = pc || "#FF453A"; const [tx, ty] = P(tp); this.trailPx.push([tx, ty, tc]); if (this.trailPx.length > 90) this.trailPx.shift();
    for (let i = 1; i < this.trailPx.length; i++) { const [x1, y1] = this.trailPx[i - 1], [x2, y2, c2] = this.trailPx[i]; g.globalAlpha = (0.75 * i) / this.trailPx.length; g.strokeStyle = c2; g.lineWidth = 3.5 * dpr; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
    g.globalAlpha = 0.28; g.fillStyle = tc; g.beginPath(); g.arc(tx, ty, 17 * dpr, 0, 7); g.fill(); g.globalAlpha = 1; g.fillStyle = tc; g.beginPath(); g.arc(tx, ty, 8 * dpr, 0, 7); g.fill();
  }
}
