// Banco de pruebas de la cámara en el navegador (desarrollo): cámara falsa + figura sintética con ruido realista.
// Uso en la consola de la app servida en local:  await import("/tests/harness-camara.js").then((m) => m.run("squat"))
// Recorre colocación → listo → serie → resumen sin cámara real y devuelve lo que mediría la app.
const K = 2.1; // metros por alto de imagen (persona a ~2,5 m)
let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const gs = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const P = (f, u, z) => ({ x: f, y: -u, z });
const blank = () => Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0 }));
const head = (w) => { for (const k of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 17, 18, 19, 20, 21, 22]) w[k] = { ...w[0] }; return w; };

// Sentadilla: q = ángulo de rodilla (175 de pie, 80 abajo).
function squat(q) {
  const w = blank(); const phi = 180 - q; const a = (phi * 0.45 * Math.PI) / 180, b = (phi * 0.55 * Math.PI) / 180, g = ((phi * 0.3 + 8) * Math.PI) / 180;
  for (const [i, z] of [[0, 0.12], [1, -0.12]]) {
    const A = [0, 0.08], Kn = [A[0] + 0.43 * Math.sin(a), A[1] + 0.43 * Math.cos(a)], H = [Kn[0] - 0.43 * Math.sin(b), Kn[1] + 0.43 * Math.cos(b)], S = [H[0] + 0.5 * Math.sin(g), H[1] + 0.5 * Math.cos(g)];
    w[27 + i] = P(A[0], A[1], z); w[29 + i] = P(A[0] - 0.05, A[1] - 0.06, z); w[31 + i] = P(A[0] + 0.15, A[1] - 0.07, z); w[25 + i] = P(Kn[0], Kn[1], z); w[23 + i] = P(H[0], H[1], z * 0.8); w[11 + i] = P(S[0], S[1], z * 1.4);
    w[13 + i] = P(S[0] + 0.12, S[1] - 0.22, z * 1.2); w[15 + i] = P(S[0] + 0.18, S[1] - 0.08, z * 0.4); if (!i) w[0] = P(S[0] + 0.08, S[1] + 0.22, 0);
  }
  return head(w);
}
// Curl de pie: q = 0 abajo … 1 arriba; swing = balanceo del tronco (grados) en la subida.
function curl(q, swing = 0) {
  const w = blank(); const tr = (swing * Math.sin(Math.PI * q) * Math.PI) / 180; const el = Math.PI * (0.05 + 0.75 * q);
  for (const [i, z] of [[0, 0.16], [1, -0.16]]) {
    const A = [0, 0.08], Kn = [0.02, 0.52], H = [0, 0.95], S = [H[0] - 0.5 * Math.sin(tr), H[1] + 0.5 * Math.cos(tr)], E = [S[0] - 0.02, S[1] - 0.29], Wr = [E[0] + 0.26 * Math.sin(el), E[1] - 0.26 * Math.cos(el)];
    w[27 + i] = P(A[0], A[1], z); w[29 + i] = P(A[0] - 0.05, A[1] - 0.06, z); w[31 + i] = P(A[0] + 0.15, A[1] - 0.07, z); w[25 + i] = P(Kn[0], Kn[1], z); w[23 + i] = P(H[0], H[1], z * 0.8); w[11 + i] = P(S[0], S[1], z * 1.2);
    w[13 + i] = P(E[0], E[1], z * 1.2); w[15 + i] = P(Wr[0], Wr[1], z * 1.2); if (!i) w[0] = P(S[0] + 0.06, S[1] + 0.24, 0);
  }
  return head(w);
}
function frameOf(cam, aspect) {
  const hx = (cam[23].x + cam[24].x) / 2, hy = (cam[23].y + cam[24].y) / 2, hz = (cam[23].z + cam[24].z) / 2;
  const img = cam.map((p) => ({ x: 0.5 + p.x / (K * aspect) + 0.0015 * gs(), y: 0.86 + p.y / K + 0.0015 * gs(), z: 0, visibility: 0.95 }));
  const wl = cam.map((p) => ({ x: p.x - hx + 0.01 * gs(), y: p.y - hy + 0.01 * gs(), z: p.z - hz + 0.02 * gs(), visibility: 0.95 }));
  frameOf.last = img; return { landmarks: [img], worldLandmarks: [wl] };
}

export async function run(kind = "squat", { reps = 4, swing = 0, fin = true, mid = null, only = null } = {}) {
  const cv = Object.assign(document.createElement("canvas"), { width: 720, height: 1280 }); const g = cv.getContext("2d");
  // Vídeo falso: una «sala» con degradado y una silueta que sigue a la figura sintética (para comprobar que la figura
  // dibujada encima coincide con la persona del vídeo).
  let lastImg = null;
  const paint = setInterval(() => {
    const bg = g.createLinearGradient(0, 0, 0, 1280); bg.addColorStop(0, "#5b5f66"); bg.addColorStop(0.62, "#3d4046"); bg.addColorStop(0.63, "#2a2b2e"); bg.addColorStop(1, "#1d1e20"); g.fillStyle = bg; g.fillRect(0, 0, 720, 1280);
    g.fillStyle = "rgba(255,255,255,0.05)"; for (let i = 0; i < 6; i++) g.fillRect(60 + i * 110, 120, 70, 520);
    if (lastImg) { const P = (i) => [lastImg[i].x * 720, lastImg[i].y * 1280]; g.lineCap = "round"; g.strokeStyle = "#b08f7a"; g.lineWidth = 46;
      for (const [a, b] of [[11, 12], [11, 23], [12, 24], [23, 24]]) { g.beginPath(); g.moveTo(...P(a)); g.lineTo(...P(b)); g.stroke(); }
      g.lineWidth = 30; for (const [a, b] of [[11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]]) { g.beginPath(); g.moveTo(...P(a)); g.lineTo(...P(b)); g.stroke(); }
      g.fillStyle = "#b08f7a"; g.beginPath(); g.arc(...P(0), 34, 0, 7); g.fill(); g.fillStyle = "#222"; g.fillRect(P(15)[0] - 30, P(15)[1] - 12, 60, 24); }
  }, 33);
  const stream = cv.captureStream(30); const gum = navigator.mediaDevices.getUserMedia; navigator.mediaDevices.getUserMedia = async () => stream;
  const sm = await import("../js/vision/session.js"); const st0 = sm.VisionSession.prototype.start; let sess = null;
  sm.VisionSession.prototype.start = async function (...a) { sess = this; this.loop = () => {}; return st0.apply(this, a); };
  const cam = await import("../js/camara.js"); let res;
  const ex = kind === "squat" ? "Sentadilla goblet" : "Curl martillo";
  cam.openCamera({ ex, standalone: true, kg: kind === "squat" ? 22 : 14, onDone: (r) => { res = r; } });
  await new Promise((r) => setTimeout(r, 200)); document.querySelector('#cam [data-c="start"]')?.click(); // tras la primera vez la cámara arranca sola
  const t0 = Date.now(); while (!(sess && sess.stage === "colocar") && Date.now() - t0 < 30000) await new Promise((r) => setTimeout(r, 100));
  if (sess.worker) { sess.worker.terminate(); sess.worker = null; } // el banco usa su propio «modelo» sintético
  const aspect = 720 / 1280; let pose = kind === "squat" ? squat(175) : curl(0); sess.lm = { detectForVideo: () => { const r = frameOf(pose, aspect); lastImg = frameOf.last; return r; } };
  let T = performance.now() + 1000; const step = (p) => { pose = p; T += 1000 / 30; sess.frame({ captureTime: T }); };
  if (only === "colocar") { for (let i = 0; i < 12; i++) step(kind === "squat" ? squat(175) : curl(0)); return { sess, stage: sess.stage, close: () => document.querySelector('#cam [data-c="close"]')?.click() }; }
  for (let i = 0; i < 70; i++) step(kind === "squat" ? squat(175) : curl(0));
  const truth = [];
  for (let r = 0; r < reps; r++) {
    if (kind === "squat") { const n = 45; for (let i = 0; i < n; i++) step(squat(175 - (95 * (1 - Math.cos((Math.PI * i) / n))) / 2)); for (let i = 0; i < 5; i++) step(squat(80)); const m = 30 + 6 * r; for (let i = 0; i < m; i++) step(squat(80 + (95 * (1 - Math.cos((Math.PI * i) / m))) / 2)); truth.push(m / 30); for (let i = 0; i < 15; i++) step(squat(175)); }
    else { const n = 40; for (let i = 0; i < 8; i++) step(curl(0)); const m = 24 + 5 * r; for (let i = 0; i < m; i++) step(curl((1 - Math.cos((Math.PI * i) / m)) / 2, swing)); truth.push(m / 30); for (let i = 0; i < 6; i++) step(curl(1)); for (let i = 0; i < n; i++) step(curl(1 - (1 - Math.cos((Math.PI * i) / n)) / 2)); }
  }
  // Terminar a mitad de una bajada o de una subida (para ver la fase en vivo).
  if (mid) { const n = 24; for (let i = 0; i < n; i++) { const u = (1 - Math.cos((Math.PI * i) / (2 * n))) ; if (kind === "squat") step(squat(mid === "ecc" ? 175 - 95 * u / 2 : 80 + 95 * u / 2)); else step(curl(mid === "ecc" ? 1 - u / 2 : u / 2)); } }
  if (fin) for (let i = 0; i < 200 && sess.stage !== "fin"; i++) step(kind === "squat" ? squat(175) : curl(0));
  await new Promise((r) => setTimeout(r, 100));
  const out = { stage: sess.stage, medida: sess.measure.info(), ruido: sess.measure.noise, reps: sess.reps.map((r) => ({ rom: +r.rom.toFixed(3), mcv: +r.mcv.toFixed(3), deg: r.romDeg && Math.round(r.romDeg), faltas: r.faltas.map((f) => f.k) })), deteccion: sess.detected && { p: sess.detected.pattern, conf: +sess.detected.conf.toFixed(2), ex: sess.detected.ex }, hud: (document.querySelector("#cHud") || {}).innerText, bot: (document.querySelector("#cBot") || {}).innerText };
  clearInterval(paint); navigator.mediaDevices.getUserMedia = gum; sm.VisionSession.prototype.start = st0;
  return { ...out, sess, close: () => document.querySelector('#cam [data-c="close"]')?.click(), res: () => res };
}
