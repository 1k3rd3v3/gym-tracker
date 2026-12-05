// Service worker: guarda la app para que abra al instante y sin conexión (los datos viven en IndexedDB).
// El modelo de pose y su WebAssembly (~29 MB) van en una caché aparte que no se borra al actualizar la app.
const VERSION = "gymtracker-v11";
const VISION = "gymtracker-vision-1";
const FILES = ["./", "index.html", "manifest.webmanifest", "css/app.css", "fonts/jakarta.css", "fonts/jakarta-latin.woff2", "fonts/jakarta-latin-ext.woff2",
  "vendor/chart.umd.min.js", "vendor/qrcode.js",
  "js/app.js", "js/core.js", "js/ui.js", "js/algo.js", "js/data.js", "js/db.js", "js/demo.js", "js/sync.js", "js/engine.js",
  "js/hoy.js", "js/entreno.js", "js/entrenoview.js", "js/editor.js", "js/analisis.js", "js/ciencia.js", "js/perfil.js", "js/camara.js",
  "js/science/profiles.js", "js/science/fatigue.js", "js/science/plateau.js", "js/science/vbt.js", "js/science/curves.js", "js/science/kinetics.js", "js/science/load.js",
  "js/vision/geometry.js", "js/vision/filters.js", "js/vision/measure.js", "js/vision/technique.js", "js/vision/phases.js", "js/vision/pose-worker.js", "js/vision/reps.js", "js/vision/classify.js", "js/vision/placement.js", "js/vision/session.js",
  "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png", "icons/favicon-64.png", "icons/apple-touch-icon.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== VISION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  // Modelo de visión: inmutable, primero caché (se guarda la primera vez que abres la cámara).
  if (/\/vendor\/(mediapipe|models)\//.test(url.pathname)) {
    e.respondWith(caches.open(VISION).then(async (c) => (await c.match(e.request)) || fetch(e.request).then((r) => { if (r && r.ok) c.put(e.request, r.clone()); return r; })));
    return;
  }
  // Resto: primero la caché; si hay red, se actualiza en segundo plano para la próxima apertura.
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then((r) => { if (r && r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
// Aviso de fin de descanso con la app en segundo plano.
self.addEventListener("message", (e) => {
  const d = e.data || {};
  if (d.type === "rest-done") self.registration.showNotification("Descanso terminado", { body: d.body || "Siguiente serie", icon: "icons/icon-192.png", badge: "icons/favicon-64.png", tag: "rest", renotify: true, vibrate: [300, 120, 300] });
});
self.addEventListener("notificationclick", (e) => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: "window" }).then((cs) => (cs[0] ? cs[0].focus() : self.clients.openWindow("./#hoy")))); });
