// Arranque: datos, tema, rutas, sincronización, instalación y service worker.
import { S, load, route, render } from "./core.js";
import { applyTheme, toast } from "./ui.js";
import { persist, setOnChange } from "./db.js";
import * as Sync from "./sync.js";
import "./hoy.js";
import "./entrenoview.js";
import "./analisis.js";
import "./perfil.js";
import { resumeIfRecent } from "./entreno.js";
import { cameraOpen } from "./camara.js";

window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); S.installEvt = e; });
window.addEventListener("appinstalled", () => { S.installEvt = null; toast("<b>Instalada.</b> Ábrela desde tu pantalla de inicio."); });

// Sincroniza y, si llegaron cambios de otro dispositivo, recarga el estado (salvo en mitad de un entreno o con la cámara).
let lastSync = 0, debounce = 0;
async function sync(reason) {
  if (!Sync.configured() || !navigator.onLine) return;
  lastSync = Date.now();
  try { const r = await Sync.syncNow(); if (r && r.pulled && !cameraOpen()) { await load(); if (!S.ui.wk) render(); } }
  catch (e) { if (reason === "manual") toast(e.message); }
}
setOnChange(() => { clearTimeout(debounce); debounce = setTimeout(() => sync("cambio"), 6000); });
document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - lastSync > 60e3) sync("volver"); });
window.addEventListener("online", () => sync("online"));
setInterval(() => { if (!document.hidden) sync("periodo"); }, 4 * 60e3);
Sync.onStatus(() => { const d = document.querySelector(".appbar .syncdot"); if (d) { const c = Sync.getCfg() || {}; const st = c.estado || {}; d.className = "syncdot " + (st.fase === "sync" ? "run" : c.error ? "err" : c.ultima ? "ok" : ""); } });

(async function boot() {
  try {
    await load();
    applyTheme(S.cfg.tema || "auto");
    const quick = location.hash === "#entrenar";
    if (quick) history.replaceState(null, "", "#hoy");
    route();
    resumeIfRecent();
    if (quick && !S.draft) document.querySelector('[data-act="train"]')?.click();
    persist();
    sync("inicio");
  } catch (e) {
    document.getElementById("app").innerHTML = `<div class="card empty">No se pudo abrir la base de datos.<br><small>${String(e.message || e)}</small></div>`;
  }
  // En local solo con ?sw para que los cambios se vean al recargar.
  if ("serviceWorker" in navigator && (location.protocol === "https:" || /[?&]sw\b/.test(location.search))) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("sw.js").catch(() => {});
    // Versión nueva instalada: recarga sola salvo en mitad de un entreno.
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (!had) return; if (S.draft || cameraOpen()) toast("Hay una versión nueva. Se aplicará al cerrar la app."); else location.reload(); });
  }
})();
