// Sesión de visión: cámara → MediaPipe Pose (en el dispositivo) → figura 3D → repeticiones, velocidad y consejo.
// No se dibuja ni se guarda el vídeo: el <video> está oculto y solo se pinta la figura de líneas.
import { upFromAccel, upFromOrientation, upInImageFrom, levelFrom, bestSide, joints, trackHeight, statureFrom, BONES } from "./geometry.js";
import { RepCounter } from "./reps.js";
import { detect } from "./classify.js";
import { recommend, checkLevel, checkFraming, viewFrom, estimateDistance } from "./placement.js";
import { profile } from "../science/profiles.js";
import { liveAdvice, setMetrics, estimateRIR } from "../science/vbt.js";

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

export class VisionSession {
  constructor({ ex, extra = [], rirTarget = 1, candidates = [], personal = {}, altura = 1.75, calidad = "full", on = {} }) {
    this.p = profile(ex || "", extra); this.ex = ex; this.extra = extra; this.rirTarget = rirTarget; this.candidates = candidates; this.personal = personal; this.altura = altura; this.calidad = calidad; this.on = on;
    this.rec = recommend(this.p.pattern); this.grav = new Gravity(); this.stage = "inicio"; this.reps = []; this.frames = []; this.okSince = null; this.scaleS = []; this.scale = 1; this.lastTs = 0; this.fps = 0; this.vis = []; this.trailPx = []; this.detected = null; this.advice = null;
    this.counter = new RepCounter({ minRom: ["calf", "shrug"].includes(this.p.pattern) ? 0.025 : 0.05 });
  }
  setStage(s) { this.stage = s; this.on.stage && this.on.stage(s, this); }
  async start(video, canvas) {
    this.video = video; this.canvas = canvas; this.ctx = canvas.getContext("2d");
    this.setStage("cargando");
    await this.grav.start();
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60, max: 60 } } });
    const tr = this.stream.getVideoTracks()[0]; const st = tr.getSettings ? tr.getSettings() : {}; this.front = st.facingMode === "user";
    video.srcObject = this.stream; video.muted = true; video.playsInline = true; await video.play();
    this.lm = await loadPose(this.calidad);
    this.setStage("colocar"); this.t0 = performance.now(); this.loop();
  }
  loop() {
    if (this.stopped) return;
    const v = this.video; const next = () => (v.requestVideoFrameCallback ? v.requestVideoFrameCallback(() => this.loop()) : requestAnimationFrame(() => this.loop()));
    try { this.frame(); } catch (e) { this.on.error && this.on.error(e); }
    next();
  }
  frame() {
    const v = this.video; if (v.readyState < 2) return;
    let ts = performance.now(); if (ts <= this.lastTs) ts = this.lastTs + 1; this.lastTs = ts;
    (this.tsw ||= []).push(ts); while (this.tsw.length > 2 && ts - this.tsw[0] > 2000) this.tsw.shift(); this.fps = this.tsw.length > 2 ? ((this.tsw.length - 1) * 1000) / (ts - this.tsw[0]) : 0;
    const res = this.lm.detectForVideo(v, ts);
    const lms = res.landmarks && res.landmarks[0], w = res.worldLandmarks && res.worldLandmarks[0];
    const aspect = v.videoWidth / Math.max(1, v.videoHeight); const up = this.grav.image(); const lev = levelFrom(up);
    this.draw(lms, aspect);
    const levelSt = this.grav.has ? checkLevel(lev, this.rec) : { ok: true, texto: "Sin sensores: comprueba que el móvil esté recto", tilt: 0, roll: 0, sinSensor: true };
    if (!lms || !w) { this.status = { level: levelSt, framing: checkFraming(null, this.p.pattern, aspect), lost: true }; this.on.status && this.on.status(this.status, this); return; }
    if (this.stage === "colocar") {
      const st = { level: levelSt, framing: checkFraming(lms, this.p.pattern, aspect), vista: viewFrom(lms, aspect), dist: estimateDistance(lms, w), still: this.grav.still() };
      st.vistaOk = !st.vista || st.vista === this.rec.vista || st.vista === "oblicua";
      const h = statureFrom(w); if (h) { this.scaleS.push(h); if (this.scaleS.length > 60) this.scaleS.shift(); }
      this.status = st; this.on.status && this.on.status(st, this);
      const ok = st.level.ok && st.framing.ok && st.vistaOk && st.still;
      if (ok) { this.okSince ||= ts; if (ts - this.okSince > 1200) this.ready(st, lev); } else this.okSince = null;
      return;
    }
    if (this.stage !== "listo" && this.stage !== "serie") return;
    const side = this.side ||= bestSide(w);
    const y = trackHeight(w, this.p, side, up) * this.scale;
    const J = joints(w, side); const ang = this.p.rom ? J[this.p.rom] : null;
    const visPts = [11, 12, 13, 14, 15, 16, 23, 24].map((i) => lms[i].visibility ?? 1); const vis = visPts.reduce((a, b) => a + b, 0) / visPts.length; this.vis.push(vis);
    if (this.frames.length < 900) this.frames.push({ w, up, t: ts / 1000 });
    const rep = this.counter.push(ts / 1000, y, ang, vis);
    if (this.stage === "listo" && this.counter.idleFor(ts / 1000) < 0.3 && ts - this.readyAt > 800) this.setStage("serie");
    if (rep) {
      this.reps.push(rep); if (this.stage === "listo") this.setStage("serie");
      this.advice = liveAdvice(this.reps, { ex: this.ex, extra: this.extra, rirTarget: this.rirTarget, quality: this.quality(), personal: this.personal });
      if (!this.detected && this.reps.length >= 2) this.detected = detect(this.frames.slice(-240), { candidates: this.candidates, extra: this.extra });
      this.on.rep && this.on.rep(rep, this);
    }
    if (this.stage === "serie" && this.reps.length && this.counter.idleFor(ts / 1000) > 5) this.finish();
  }
  ready(st, lev) {
    const h = this.scaleS.length ? this.scaleS.slice().sort((a, b) => a - b)[Math.floor(this.scaleS.length / 2)] : null;
    this.scale = h ? Math.max(0.85, Math.min(1.2, this.altura / h)) : 1;
    this.camara = { inclinacion: Math.round(lev.inclinacion), giro: Math.round(lev.giro), orientacion: this.video.videoWidth > this.video.videoHeight ? "horizontal" : "vertical", vista: st.vista, distancia: st.dist ? Math.round(st.dist * 10) / 10 : null, escala: Math.round(this.scale * 100) / 100, sensores: this.grav.has, delantera: !!this.front };
    this.readyAt = performance.now(); this.setStage("listo");
  }
  skipPlacement() { const lev = levelFrom(this.grav.image()); this.ready(this.status || { vista: null, dist: null }, lev); }
  quality() { const v = this.vis.slice(-90); const m = v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; return Math.max(0, Math.min(1, (m - 0.5) * 2)) * (this.fps >= 20 ? 1 : this.fps >= 12 ? 0.7 : 0.4); }
  finish() {
    if (this.stage === "fin") return; this.setStage("fin");
    if (this.frames.length > 40) this.detected = detect(this.frames.slice(-480), { candidates: this.candidates, extra: this.extra }) || this.detected;
    this.on.end && this.on.end(this.result(), this);
  }
  result() {
    const m = setMetrics(this.reps); const est = estimateRIR(this.reps, { mvt: this.personal.mvt || this.p.mvt, vlFail: this.personal.vlFail });
    return { reps: this.reps, metrics: m, rir: est.rir, rirConf: est.conf, camara: this.camara || null, deteccion: this.detected ? { pattern: this.detected.pattern, conf: Math.round(this.detected.conf * 100) / 100, ex: this.detected.ex } : null, calidad: Math.round(this.quality() * 100) / 100, fps: Math.round(this.fps) };
  }
  stop() { this.stopped = true; this.grav.stop(); if (this.stream) this.stream.getTracks().forEach((t) => t.stop()); if (this.video) this.video.srcObject = null; }
  // Figura de líneas (sin imagen), encajada en el lienzo conservando la proporción.
  draw(lms, aspect) {
    const c = this.canvas, g = this.ctx; const dpr = Math.min(2, window.devicePixelRatio || 1); const W = c.clientWidth * dpr, H = c.clientHeight * dpr;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
    let fw = W, fh = W / aspect; if (fh > H) { fh = H; fw = H * aspect; } const ox = (W - fw) / 2, oy = (H - fh) / 2;
    g.strokeStyle = "rgba(255,255,255,0.08)"; g.lineWidth = 1 * dpr; g.strokeRect(ox + 0.5, oy + 0.5, fw - 1, fh - 1);
    if (!lms) return;
    const P = (p) => [ox + (this.front ? 1 - p.x : p.x) * fw, oy + p.y * fh];
    g.lineCap = "round"; g.lineJoin = "round";
    for (const [a, b] of BONES) { const A = lms[a], B = lms[b]; if ((A.visibility ?? 1) < 0.35 || (B.visibility ?? 1) < 0.35) continue; const [x1, y1] = P(A), [x2, y2] = P(B); g.strokeStyle = `rgba(244,244,245,${Math.min(1, ((A.visibility ?? 1) + (B.visibility ?? 1)) / 2 + 0.2)})`; g.lineWidth = 5 * dpr; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
    for (const i of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) { const p = lms[i]; if ((p.visibility ?? 1) < 0.35) continue; const [x, y] = P(p); g.fillStyle = "#F4F4F5"; g.beginPath(); g.arc(x, y, (i === 0 ? 9 : 5) * dpr, 0, 7); g.fill(); }
    // Punto seguido y su trayectoria
    const side = this.side || "I"; const idx = { muneca: side === "I" ? 15 : 16, tobillo: side === "I" ? 27 : 28 }[this.p.track];
    const tp = idx != null ? lms[idx] : this.p.track === "cadera" ? { x: (lms[23].x + lms[24].x) / 2, y: (lms[23].y + lms[24].y) / 2 } : { x: (lms[11].x + lms[12].x) / 2, y: (lms[11].y + lms[12].y) / 2 };
    const [tx, ty] = P(tp); this.trailPx.push([tx, ty]); if (this.trailPx.length > 90) this.trailPx.shift();
    g.strokeStyle = "rgba(255,69,58,0.55)"; g.lineWidth = 3 * dpr; g.beginPath(); this.trailPx.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
    g.fillStyle = "#FF453A"; g.beginPath(); g.arc(tx, ty, 9 * dpr, 0, 7); g.fill();
  }
}
