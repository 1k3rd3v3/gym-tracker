// Worker clásico con el modelo de pose (MediaPipe Pose Landmarker) fuera del hilo principal.
// Google indica que detectForVideo() es síncrono y bloquea la interfaz; aquí corre en paralelo y la app
// (figura a 60 Hz, animaciones, botones) sigue fluida. Recibe fotogramas como ImageBitmap (transferidos, sin copia)
// y devuelve solo los 33 puntos de imagen y 3D. Si algo falla, la sesión vuelve a ejecutar el modelo en el hilo principal.
let lm = null;
const pick = (a) => (a && a[0] ? a[0].map((p) => ({ x: p.x, y: p.y, z: p.z, visibility: p.visibility })) : null);
self.onmessage = async (e) => {
  const d = e.data || {};
  if (d.type === "init") {
    try {
      const { FilesetResolver, PoseLandmarker } = await import(d.base + "mediapipe/vision_bundle.mjs");
      const fs = await FilesetResolver.forVisionTasks(d.base + "mediapipe/wasm");
      const opts = (delegate) => ({ baseOptions: { modelAssetPath: d.base + `models/pose_landmarker_${d.q}.task`, delegate }, runningMode: "VIDEO", numPoses: 1, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
      let delegate = "GPU";
      try { lm = await PoseLandmarker.createFromOptions(fs, opts("GPU")); } catch (err) { delegate = "CPU"; lm = await PoseLandmarker.createFromOptions(fs, opts("CPU")); }
      self.postMessage({ type: "ready", delegate });
    } catch (err) { self.postMessage({ type: "error", error: String((err && err.message) || err) }); }
    return;
  }
  if (d.type === "frame") {
    const t0 = performance.now();
    try { const r = lm.detectForVideo(d.bitmap, d.ts); self.postMessage({ type: "result", ts: d.ts, landmarks: pick(r.landmarks), world: pick(r.worldLandmarks), ms: performance.now() - t0 }); }
    catch (err) { self.postMessage({ type: "result", ts: d.ts, error: String((err && err.message) || err) }); }
    finally { if (d.bitmap && d.bitmap.close) d.bitmap.close(); }
  }
};
