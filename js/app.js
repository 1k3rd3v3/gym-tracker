// Arranque: datos, tema, rutas, instalación y service worker.
import { S, load, route } from "./core.js";
import { applyTheme, toast } from "./ui.js";
import { persist } from "./db.js";
import "./inicio.js";
import "./progreso.js";
import "./plan.js";
import "./mas.js";
import { resumeIfRecent } from "./entreno.js";

window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); S.installEvt = e; });
window.addEventListener("appinstalled", () => { S.installEvt = null; toast("<b>Instalada.</b> Ábrela desde tu pantalla de inicio."); });

(async function boot() {
  try {
    await load();
    applyTheme(S.cfg.tema || "auto");
    const quick = location.hash === "#entrenar";
    if (quick) history.replaceState(null, "", "#inicio");
    route();
    resumeIfRecent();
    if (quick && !S.draft) document.querySelector(".fab").click();
    persist();
  } catch (e) {
    document.getElementById("app").innerHTML = `<div class="card empty">No se pudo abrir la base de datos del móvil.<br><small>${String(e.message || e)}</small></div>`;
  }
  // En local solo con ?sw para que los cambios se vean al recargar.
  if ("serviceWorker" in navigator && (location.protocol === "https:" || /[?&]sw\b/.test(location.search))) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("sw.js").catch(() => {});
    // Versión nueva instalada: recarga sola salvo en mitad de un entreno.
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (!had) return; if (S.draft) toast("Hay una versión nueva. Se aplicará al cerrar la app."); else location.reload(); });
  }
})();
