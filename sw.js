// Service worker: guarda la app para que abra al instante y sin conexión (los datos viven en IndexedDB).
const VERSION = "gymtracker-v3";
const FILES = ["./", "index.html", "manifest.webmanifest", "css/app.css", "fonts/jakarta.css", "fonts/jakarta-latin.woff2", "fonts/jakarta-latin-ext.woff2",
  "vendor/chart.umd.min.js", "js/app.js", "js/core.js", "js/ui.js", "js/algo.js", "js/data.js", "js/db.js", "js/demo.js",
  "js/inicio.js", "js/entreno.js", "js/editor.js", "js/progreso.js", "js/plan.js", "js/mas.js",
  "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png", "icons/favicon-64.png", "icons/apple-touch-icon.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
// Primero la caché; si hay red, se actualiza en segundo plano para la próxima apertura.
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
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
self.addEventListener("notificationclick", (e) => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: "window" }).then((cs) => (cs[0] ? cs[0].focus() : self.clients.openWindow("./#inicio")))); });
