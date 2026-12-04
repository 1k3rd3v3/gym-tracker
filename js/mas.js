// Más: biblioteca, ajustes, copia de seguridad, instalación y cómo funciona.
import { GRUPOS, LIB } from "./data.js";
import * as A from "./algo.js";
import { db } from "./db.js";
import { S, hoy, view, on, go, render, appbar, section, load, saveCfg, hasDemo, info } from "./core.js";
import { $, $$, esc, fmt, kgn, date, applyTheme, openSheet, closeSheet, confirmSheet, toast, ICON } from "./ui.js";
import { libRows, filterLib } from "./editor.js";
import { techSheet } from "./entreno.js";

const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone;
view("mas", () => {
  const sub = S.sub; if (sub && PAGES[sub]) return PAGES[sub]();
  const t = S.cfg.tema || "auto";
  const html = `${appbar("Más", "Ajustes, datos y ayuda")}
    <section class="section"><div class="listg">
      <button class="li" data-go="mas/biblioteca"><span class="ic">${ICON.lib}</span><span class="t">Biblioteca de ejercicios<small>${LIB.length + S.extra.length} ejercicios con técnica y valoración</small></span><span class="tr">${ICON.chev}</span></button>
      <button class="li" data-go="plan/rutina"><span class="ic">${ICON.rut}</span><span class="t">Editar rutina<small>Días, ejercicios, superseries y progresión</small></span><span class="tr">${ICON.chev}</span></button>
      <button class="li" data-go="mas/ajustes"><span class="ic">${ICON.cfg}</span><span class="t">Ajustes<small>Días, mancuernas, descanso y avisos</small></span><span class="tr">${ICON.chev}</span></button>
      <button class="li" data-go="mas/copia"><span class="ic">${ICON.save}</span><span class="t">Copia de seguridad<small>${S.meta.lastBackup ? "Última: " + esc(date(S.meta.lastBackup.slice(0, 10), { day: "numeric", month: "short" })) : "Exporta e importa tus datos"}</small></span><span class="tr">${ICON.chev}</span></button>
      ${standalone() ? "" : `<button class="li" data-act="install"><span class="ic">${ICON.inst}</span><span class="t">Instalar en el móvil<small>Pantalla completa y sin conexión</small></span><span class="tr">${ICON.chev}</span></button>`}
      <button class="li" data-go="mas/ayuda"><span class="ic">${ICON.help}</span><span class="t">Cómo funciona<small>Los algoritmos y la ciencia detrás</small></span><span class="tr">${ICON.chev}</span></button>
    </div></section>
    ${section("Apariencia", `<div class="seg">${[["auto", "Automático"], ["light", "Claro"], ["dark", "Oscuro"]].map(([k, v]) => `<button data-act="settheme" data-t="${k}" aria-pressed="${k === t}">${v}</button>`).join("")}</div>`)}
    <p class="xs dim" style="text-align:center;margin-top:26px">Gym Tracker · v2 · tus datos solo viven en este móvil</p>`;
  return { html };
});
on("settheme", async (el) => { applyTheme(el.dataset.t); await saveCfg({ tema: el.dataset.t }); render(); });
on("install", async () => {
  if (S.installEvt) { S.installEvt.prompt(); const r = await S.installEvt.userChoice; S.installEvt = null; if (r.outcome === "accepted") toast("<b>Instalada.</b> La tienes en tu pantalla de inicio."); return; }
  openSheet(`<div class="shead"><h2>Instalar</h2><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div>
    <ol class="sm" style="line-height:1.7;padding-left:20px;margin:12px 0 0"><li>Abre esta página en <b>Chrome</b> en tu Android.</li><li>Toca el menú <b>⋮</b> arriba a la derecha.</li><li>Elige <b>Instalar aplicación</b> (o «Añadir a pantalla de inicio»).</li></ol>
    <p class="muted sm" style="line-height:1.5">Se abrirá a pantalla completa, funcionará sin conexión y mantendrá tus datos.</p><button class="btn block" data-sheet-close style="margin-top:8px">Entendido</button>`);
});

const PAGES = {
  // ── Biblioteca ──
  biblioteca() {
    const g = S.tab.libG || null;
    const html = `${appbar("Biblioteca", `${LIB.length + S.extra.length} ejercicios con mancuernas y banco`, { back: true })}
      <section class="section"><input class="in" id="libQ" type="search" placeholder="Buscar ejercicio o músculo" value="${esc(S.tab.libQ || "")}" autocomplete="off">
      <div class="chips"><button class="chip" data-act="libg" data-g="" aria-pressed="${!g}">Todos</button>${GRUPOS.map((x) => `<button class="chip" data-act="libg" data-g="${esc(x)}" aria-pressed="${x === g}">${esc(x)}</button>`).join("")}</div>
      <div class="card" style="padding:6px"><div class="pick" id="libList" style="max-height:none;margin:0">${libRows(filterLib(S.tab.libQ, g), { selectable: false })}</div></div>
      <button class="btn sec block" data-act="libnew">${ICON.plus} Crear ejercicio propio</button>
      <p class="xs muted" style="line-height:1.5;margin:0">Estrellas: potencial de hipertrofia según el estiramiento bajo carga, la estabilidad y la evidencia disponible. Toca un ejercicio para ver la técnica.</p></section>`;
    return { html, after: () => {
      const q = $("#libQ"); q.addEventListener("input", () => { S.tab.libQ = q.value; $("#libList").innerHTML = libRows(filterLib(q.value, S.tab.libG || null), { selectable: false }); });
      $("#libList").addEventListener("click", (e) => { const b = e.target.closest("[data-info]"); if (b) libInfo(b.dataset.info); });
    } };
  },
  // ── Ajustes ──
  ajustes() {
    const c = S.cfg; const dl = A.dbList(c);
    const sw = (k, t, d) => `<div class="li"><span class="t">${t}<small>${d}</small></span><button class="switch" role="switch" data-act="sw" data-k="${k}" aria-checked="${!!c[k]}" aria-label="${t}"></button></div>`;
    const html = `${appbar("Ajustes", "", { back: true })}
      ${section("Perfil", `<div class="card stack"><div class="grid2"><label class="field"><span>Nombre</span><input class="in" data-cfg="nombre" value="${esc(c.nombre || "")}" placeholder="Opcional"></label><label class="field"><span>Altura (m)</span><input class="in" data-cfg="altura" data-num type="number" inputmode="decimal" step="0.01" value="${c.altura}"></label></div></div>`)}
      ${section("Días de entreno", `<div class="card"><div class="chips" style="justify-content:space-between">${["L", "M", "X", "J", "V", "S", "D"].map((d, i) => `<button class="chip" data-act="dia" data-d="${i + 1}" aria-pressed="${(c.dias || []).includes(i + 1)}" style="min-width:40px;justify-content:center">${d}</button>`).join("")}</div><p class="xs muted" style="margin:10px 0 0">${(c.dias || []).length} días por semana. Se usan para la asistencia y las rachas.</p></div>`)}
      ${section("Mancuernas", `<div class="card stack"><div class="grid3"><label class="field"><span>Salto (kg)</span><input class="in" data-cfg="inc" data-num type="number" inputmode="decimal" step="0.5" value="${c.inc}"></label><label class="field"><span>Mínima</span><input class="in" data-cfg="minDb" data-num type="number" inputmode="decimal" step="0.5" value="${c.minDb}"></label><label class="field"><span>Máxima</span><input class="in" data-cfg="maxDb" data-num type="number" inputmode="decimal" step="0.5" value="${c.maxDb}"></label></div>
        <label class="field"><span>O escribe exactamente las que tienes (opcional)</span><input class="in" data-cfg="mancuernas" value="${esc(c.mancuernas || "")}" placeholder="Ej.: 4, 6, 8, 10, 12.5, 15, 17.5, 20" inputmode="decimal"></label>
        <p class="xs muted" style="margin:0;line-height:1.5">Disponibles: ${dl.slice(0, 18).map(kgn).join(" · ")}${dl.length > 18 ? " …" : ""}. Las cargas calculadas se redondean a estas.</p></div>`)}
      ${section("Durante el entreno", `<div class="listg">${sw("disposicion", "Preguntar cómo llegas", "Ajusta la carga del día según sueño, energía y agujetas")}${sw("calentamiento", "Series de calentamiento", "Calculadas sobre la carga de trabajo en los compuestos")}${sw("descansoAuto", "Descanso automático", "Arranca el temporizador al registrar cada serie")}${sw("vibrar", "Vibrar al terminar el descanso", "También suena un aviso corto")}${sw("pantallaEncendida", "Pantalla siempre encendida", "Mientras estás entrenando")}</div>`)}`;
    return { html, after: () => $$("[data-cfg]").forEach((i) => i.addEventListener("change", async () => { const v = i.hasAttribute("data-num") ? Number(i.value) : i.value.trim(); if (i.hasAttribute("data-num") && !(v > 0)) return; await saveCfg({ [i.dataset.cfg]: v }); render(); toast("Guardado.", 1400); })) };
  },
  // ── Copia ──
  copia() {
    const html = `${appbar("Copia de seguridad", "", { back: true })}
      <section class="section"><div class="note">Tus datos se guardan <b>solo en este móvil</b>. Exporta una copia de vez en cuando (por ejemplo a Google Drive) para no perderlos si cambias de teléfono o borras el navegador.</div>
        <button class="btn block" data-act="export">${ICON.save} Exportar copia</button>
        <label class="btn sec block" style="cursor:pointer">${ICON.up} Importar copia<input type="file" accept="application/json,.json" id="impF" hidden></label>
        <p class="xs muted" style="margin:0;text-align:center">${S.sesiones.length} sesiones · ${S.cuerpo.length} registros corporales${S.meta.lastBackup ? " · última copia " + esc(date(S.meta.lastBackup.slice(0, 10), { day: "numeric", month: "short", year: "numeric" })) : ""}</p></section>
      ${section("Zona de cuidado", `<div class="stack">${hasDemo() ? `<button class="btn sec block" data-act="deldemo">Borrar datos de ejemplo</button>` : ""}<button class="btn ghost block" data-act="wipe">${ICON.trash} Borrar todo y empezar de cero</button></div>`)}`;
    return { html, after: () => $("#impF").addEventListener("change", (e) => importFile(e.target.files[0])) };
  },
  // ── Ayuda ──
  ayuda() {
    const q = (t, b) => `<details class="tech card"><summary>${t}</summary>${b}</details>`;
    const html = `${appbar("Cómo funciona", "", { back: true })}<section class="section stack">
      ${q("Cómo calcula la carga de cada serie", `<p>Cada serie que registras (kg, reps y reps en reserva) se convierte en un 1RM estimado con la tabla RIR/RPE de Tuchscherer: por ejemplo, 8 reps dejando 2 en reserva son 10 «reps hasta el fallo», un 73,9 % del máximo.</p><p>Esas estimaciones se pasan por un <b>filtro de Kalman</b> que separa tu fuerza real del ruido del día a día y calcula también tu ritmo de progreso, con su margen de error. Las series con muchas reps o lejos del fallo cuentan menos porque son menos precisas.</p><p>La carga de hoy es la que, con ese 1RM, te deja en las reps y el RIR objetivo, redondeada a las mancuernas que tienes.</p>`)}
      ${q("Ajuste serie a serie", `<p>Al registrar una serie, el filtro se actualiza en el momento: si te costó más de lo previsto baja la siguiente; si te sobraron reps, la sube. Descuenta un 2 % de fatiga por serie y no cambia el peso por diferencias menores de medio escalón.</p><p>La pregunta inicial (sueño, energía, agujetas) mueve la carga entre −5 % y +4 %.</p>`)}
      ${q("Modelos de progresión", `<p><b>Auto (RIR)</b>: el descrito arriba. Es el más preciso si marcas bien las reps en reserva.</p><p><b>Doble progresión</b>: mismo peso hasta completar todas las series en el máximo de reps; entonces sube un escalón. Ideal en aislamientos con saltos de peso grandes.</p><p><b>Plan 100</b>: bloque de 12 semanas (acumulación, intensificación, realización y test) con descargas en las semanas 4 y 8.</p>`)}
      ${q("Volumen y mesociclos autorregulados", `<p>Cuenta tus series duras por músculo (los secundarios valen media). La zona útil de 8-20 series semanales viene de los metaanálisis de dosis-respuesta (Schoenfeld 2017; Pelland 2024).</p><p>Cada lunes revisa cómo ha cambiado la fuerza estimada de cada músculo: si sube, +10 % de series (hasta 20); si baja, −10 %. Programa una <b>descarga</b> si dos músculos retroceden, si cae el press de banca o al llegar al máximo de semanas (6 por defecto), en línea con el consenso Delphi sobre descargas (Bell 2023).</p>`)}
      ${q("Proyección a los 100 kg", `<p>Convierte tu press con mancuernas a barra (2 × mancuerna × 1,25; con mancuernas se mueve en torno a un 20 % menos). Proyecta tu ritmo actual con rendimientos decrecientes y propaga la incertidumbre del filtro: así salen la fecha estimada, el rango y la probabilidad de llegar en tu fecha objetivo.</p>`)}
      ${q("Detector de estancamiento", `<p>Con al menos 4 semanas de datos, marca estancado si tu fuerza estimada mejora menos de un 1 % en 4 semanas y no hay récord en 3. Propone cambiar de rango de reps o de variante. Si cae más de un 2 %, recomienda descargar y revisar sueño y proteína.</p>`)}
      ${q("Cómo marcar el RIR", `<p>RIR = reps que podrías haber hecho con buena técnica. 0 = no salía otra; 1 = quizá una más; 2 = dos seguras. Al principio todos lo subestimamos un poco (Casanova 2025): sé honesto y la app se calibra sola. Entrenar cerca del fallo (0-3 RIR) es lo que más hipertrofia produce (Robinson 2024).</p>`)}
    </section>`;
    return { html };
  },
};
on("libg", (el) => { S.tab.libG = el.dataset.g || null; render(); });
on("libnew", async () => { const { createExercise } = await import("./editor.js"); const n = await createExercise(S.tab.libQ || "", S.tab.libG || null); if (n) render(); });
function libInfo(name) {
  const i = info(name); if (!i) return;
  if (!S.extra.some((x) => x[0] === name)) return techSheet(name);
  openSheet(`<div class="shead"><h2>${esc(name)}</h2><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div><p class="muted sm" style="margin:6px 0 0">${esc(i[1])} · ${esc(i[3])} · ${esc(i[4])} · ${esc(i[6])} reps</p>${i[10] ? `<p class="sm" style="line-height:1.55">${esc(i[10])}</p>` : ""}
    <button class="btn ghost block" id="lxDel" style="margin-top:14px">${ICON.trash} Borrar de mi biblioteca</button>`, { onOpen: (sh) => $("#lxDel", sh).addEventListener("click", () => confirmSheet("¿Borrar este ejercicio?", "Se quita de tu biblioteca. Si está en tu rutina o en tu historial, se conserva ahí con su nombre.", "Borrar", async () => { S.extra = S.extra.filter((x) => x[0] !== name); await db.setKv("biblioteca", S.extra); render(); }, true)) });
}
on("sw", async (el) => { const k = el.dataset.k; await saveCfg({ [k]: !S.cfg[k] }); el.setAttribute("aria-checked", String(!!S.cfg[k])); });
on("dia", async (el) => { const d = Number(el.dataset.d); const s = new Set(S.cfg.dias || []); s.has(d) ? s.delete(d) : s.add(d); const dias = [...s].sort(); await saveCfg({ dias, dps: Math.max(1, dias.length) }); render(); });
on("export", async () => {
  const data = await db.exportAll(); const name = `gym-tracker-${hoy()}.json`; const file = new File([JSON.stringify(data)], name, { type: "application/json" });
  let shared = false;
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: "Copia de Gym Tracker" }); shared = true; } } catch (e) { if (e.name === "AbortError") return; }
  if (!shared) { const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
  S.meta = { ...S.meta, lastBackup: new Date().toISOString() }; await db.setKv("meta", S.meta); render(); toast("<b>Copia exportada.</b> Guárdala en un sitio seguro.");
});
async function importFile(f) {
  if (!f) return;
  try { const data = JSON.parse(await f.text()); if (!data || data.app !== "gym100") throw new Error("El archivo no es una copia de Gym Tracker.");
    confirmSheet("¿Importar esta copia?", `Contiene ${data.sesiones.length} sesiones (copia del ${(data.exportado || "").slice(0, 10)}). Sustituye todos los datos actuales de este móvil.`, "Importar", async () => { await db.importAll(data); await load(); applyTheme(S.cfg.tema || "auto"); S.dayIdx = null; go("inicio"); toast("<b>Copia importada.</b>"); }, true);
  } catch (e) { toast(esc(e.message || "No se pudo leer el archivo.")); }
}
on("deldemo", () => confirmSheet("¿Borrar los datos de ejemplo?", "Se quitan las sesiones y medidas inventadas. Lo que hayas registrado tú se queda.", "Borrar ejemplo", async () => {
  for (const s of S.sesiones.filter((x) => x.demo)) await db.del("sesiones", s.id);
  for (const c of S.cuerpo.filter((x) => x.demo)) await db.del("cuerpo", c.fecha);
  await load(); render(); toast("Datos de ejemplo borrados.");
}, true));
on("wipe", () => confirmSheet("¿Borrar todo?", "Se eliminan tu plan, tu historial y tus medidas de este móvil. Exporta antes una copia si quieres conservarlos. No se puede deshacer.", "Borrar todo", async () => { await db.wipe(); await load(); S.dayIdx = null; go("inicio"); toast("Todo borrado."); }, true));
