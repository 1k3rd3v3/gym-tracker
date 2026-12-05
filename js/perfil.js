// Perfil: sincronización, ajustes, accesibilidad, cámara, biblioteca, datos y la ciencia detrás.
import { GRUPOS, LIB } from "./data.js";
import * as A from "./algo.js";
import { db } from "./db.js";
import { S, hoy, view, on, go, render, appbar, section, load, saveCfg, saveMeta, hasDemo, info } from "./core.js";
import { $, $$, esc, fmt, kgn, date, applyTheme, openSheet, closeSheet, confirmSheet, toast, ICON } from "./ui.js";
import { libRows, filterLib } from "./editor.js";
import { techSheet } from "./entreno.js";
import { openCamera } from "./camara.js";
import * as Sync from "./sync.js";
import { syncDot } from "./hoy.js";

const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone;
const A11Y = "gt-a11y";
export const a11y = () => { try { return JSON.parse(localStorage.getItem(A11Y)) || {}; } catch (e) { return {}; } };
export function setA11y(patch) { const a = { ...a11y(), ...patch }; try { localStorage.setItem(A11Y, JSON.stringify(a)); } catch (e) { /* sin almacenamiento */ } const r = document.documentElement; for (const k of ["contrast", "text", "motion"]) { if (a[k]) r.dataset[k] = a[k]; else delete r.dataset[k]; } }
const li = (go, ic, t, d, extra = "") => `<button class="li" data-go="${go}"><span class="ic">${ICON[ic]}</span><span class="t">${t}<small>${d}</small></span><span class="tr">${extra}${ICON.chev}</span></button>`;
const owner = () => (location.hostname.endsWith(".github.io") ? location.hostname.split(".")[0] : "");

view("perfil", () => {
  const sub = S.sub; if (sub && PAGES[sub]) return PAGES[sub]();
  const t = S.cfg.tema || "auto"; const sc = Sync.getCfg();
  const syncTxt = !Sync.configured() ? "Móvil y ordenador con tus datos al día" : sc.error ? "Error: " + sc.error : sc.ultima ? "Al día · " + new Date(sc.ultima).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "Pendiente";
  const html = `${appbar("Perfil", S.cfg.nombre ? esc(S.cfg.nombre) + " · " + fmt(S.cfg.altura, 2) + " m" : "Ajustes, datos y ciencia", { actions: syncDot() })}
    <section class="section"><div class="listg">
      ${li("perfil/sync", "sync", "Sincronización", esc(syncTxt), Sync.configured() ? `<span class="syncdot ${sc.error ? "err" : "ok"}"></span>` : "")}
      ${li("perfil/ajustes", "cfg", "Ajustes", "Perfil, días, mancuernas y avisos")}
      ${li("perfil/camara", "cam", "Cámara y velocidad", "Colocación, precisión del modelo y voz")}
      ${li("perfil/accesibilidad", "a11y", "Accesibilidad", "Texto grande, alto contraste, movimiento y etiquetas")}
      ${li("perfil/biblioteca", "lib", "Biblioteca de ejercicios", `${LIB.length + S.extra.length} ejercicios con técnica y perfil biomecánico`)}
      ${li("entreno/rutina", "rut", "Editar rutina", "Días, ejercicios, superseries y progresión")}
      ${li("perfil/datos", "save", "Datos y copia", S.meta.lastBackup ? "Última copia: " + esc(date(S.meta.lastBackup.slice(0, 10), { day: "numeric", month: "short" })) : "Exporta, importa o borra")}
      ${standalone() ? "" : `<button class="li" data-act="install"><span class="ic">${ICON.inst}</span><span class="t">Instalar como app<small>Pantalla completa y sin conexión</small></span><span class="tr">${ICON.chev}</span></button>`}
      ${li("perfil/ciencia", "help", "La ciencia detrás", "Modelos, fuentes y en qué se diferencia")}
    </div></section>
    ${section("Apariencia", `<div class="seg" role="group" aria-label="Tema">${[["auto", "Automático"], ["light", "Claro"], ["dark", "Oscuro"]].map(([k, v]) => `<button data-act="settheme" data-t="${k}" aria-pressed="${k === t}">${v}</button>`).join("")}</div>`)}
    <p class="xs dim" style="text-align:center;margin-top:26px">Gym Tracker · v3.4</p>`;
  return { html };
});
on("settheme", async (el) => { applyTheme(el.dataset.t); await saveCfg({ tema: el.dataset.t }); render(); });
on("install", async () => {
  if (S.installEvt) { S.installEvt.prompt(); const r = await S.installEvt.userChoice; S.installEvt = null; if (r.outcome === "accepted") toast("<b>Instalada.</b> La tienes en tu pantalla de inicio."); return; }
  openSheet(`<div class="shead"><h2>Instalar</h2><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div>
    <p class="sm" style="margin:12px 0 0"><b>Android (Chrome):</b> menú <b>⋮</b> › <b>Instalar aplicación</b>.</p><p class="sm"><b>iPhone (Safari):</b> botón compartir › <b>Añadir a pantalla de inicio</b>.</p><p class="sm"><b>Ordenador (Chrome o Edge):</b> icono de instalar en la barra de direcciones.</p>
    <p class="muted sm" style="line-height:1.5">Se abre a pantalla completa, funciona sin conexión y conserva tus datos.</p><button class="btn block" data-sheet-close style="margin-top:8px">Entendido</button>`);
});

const PAGES = {
  // ── Sincronización ──
  sync() {
    const c = Sync.getCfg();
    if (!Sync.configured()) {
      const html = `${appbar("Sincronización", "", { back: true })}
        <section class="section"><div class="note">Tus datos se guardan en cada dispositivo y se sincronizan a través de un <b>repositorio privado de GitHub</b> que es solo tuyo. Sin servidores de terceros: lo que entra es tuyo y queda versionado (sirve también de copia de seguridad).</div></section>
        ${section("Ya tengo otro dispositivo vinculado", `<div class="card stack"><p class="sm muted" style="margin:0;line-height:1.5">En el dispositivo vinculado: Perfil › Sincronización › Vincular otro dispositivo. Escanea el QR o pega aquí el código.</p>
          <div class="grid2"><button class="btn sec" data-act="scanpair">${ICON.cam} Escanear QR</button><button class="btn sec" data-act="pastepair">Pegar código</button></div></div>`)}
        ${section("Primera vez", `<div class="card stack">
          <div class="field"><span>1 · Repositorio privado</span><div class="grid2"><input class="in" id="syO" value="${esc((c && c.owner) || owner())}" placeholder="usuario de GitHub" aria-label="Usuario de GitHub" autocapitalize="off" spellcheck="false"><input class="in" id="syR" value="${esc((c && c.repo) || "gym-tracker-data")}" aria-label="Repositorio" autocapitalize="off" spellcheck="false"></div><span class="xs dim">Por defecto <b>gym-tracker-data</b> (privado).</span></div>
          <div class="field"><span>2 · Crea un token solo para ese repositorio</span><a class="btn sec" href="${Sync.tokenUrl()}" target="_blank" rel="noopener">Abrir GitHub ›</a>
            <ol class="xs muted" style="margin:4px 0 0;padding-left:18px;line-height:1.6"><li>Repository access: <b>Only select repositories</b> → gym-tracker-data.</li><li>Permissions → Contents: <b>Read and write</b> y caducidad de 1 año (ya vienen puestos).</li><li>Generate token y cópialo.</li></ol></div>
          <label class="field"><span>3 · Pega el token</span><input class="in" id="syT" type="password" autocomplete="off" spellcheck="false" placeholder="github_pat_…"></label>
          <button class="btn block" data-act="syconnect">Conectar y sincronizar</button>
          <p class="xs muted" style="margin:0;line-height:1.5">El token se guarda solo en este dispositivo. Puedes revocarlo cuando quieras en GitHub › Settings › Developer settings.</p></div>`)}`;
      return { html };
    }
    const html = `${appbar("Sincronización", "", { back: true })}
      <section class="section"><div class="card"><div class="between"><div><b>${esc(c.owner)}/${esc(c.repo)}</b><div class="sm muted" style="margin-top:4px">${c.error ? `<span class="accent b">Error:</span> ${esc(c.error)}` : c.ultima ? "Última sincronización: " + new Date(c.ultima).toLocaleString("es-ES") : "Aún sin sincronizar"}</div></div><span class="syncdot ${c.error ? "err" : c.ultima ? "ok" : ""}"></span></div>
        <button class="btn block" style="margin-top:14px" data-act="syncnow">${ICON.sync} Sincronizar ahora</button></div>
        <p class="xs muted" style="margin:0 4px;line-height:1.5">Se sincroniza solo al abrir la app, al volver a ella, al guardar un entreno y cada pocos minutos. Si dos dispositivos cambian lo mismo, gana el cambio más reciente.</p></section>
      ${section("Otro dispositivo", `<div class="card stack"><p class="sm muted" style="margin:0;line-height:1.5">Abre Gym Tracker en el otro dispositivo › Perfil › Sincronización › Escanear QR (o pegar código).</p><button class="btn sec block" data-act="showpair">Mostrar código de vinculación</button></div>`)}
      ${section("Desvincular", `<div class="stack"><button class="btn sec block" data-act="unlink">Desvincular este dispositivo</button><button class="btn ghost block" data-act="unlinkwipe">Desvincular y borrar los datos de este dispositivo</button></div>`)}`;
    return { html };
  },
  // ── Ajustes ──
  ajustes() {
    const c = S.cfg; const dl = A.dbList(c);
    const sw = (k, t, d) => `<div class="li"><span class="t">${t}<small>${d}</small></span><button class="switch" role="switch" data-act="sw" data-k="${k}" aria-checked="${!!c[k]}" aria-label="${t}"></button></div>`;
    const html = `${appbar("Ajustes", "", { back: true })}
      ${section("Perfil", `<div class="card stack"><div class="grid2"><label class="field"><span>Nombre</span><input class="in" data-cfg="nombre" value="${esc(c.nombre || "")}" placeholder="Opcional"></label><label class="field"><span>Altura (m)</span><input class="in" data-cfg="altura" data-num type="number" inputmode="decimal" step="0.01" value="${c.altura}"></label></div><label class="field"><span>Peso objetivo (kg)</span><input class="in" data-cfg="pesoObjetivo" data-num type="number" inputmode="decimal" step="0.5" value="${c.pesoObjetivo || ""}" placeholder="Opcional"></label></div>`)}
      ${section("Días de entreno", `<div class="card"><div class="days7" role="group" aria-label="Días de entreno">${["L", "M", "X", "J", "V", "S", "D"].map((d, i) => `<button class="chip" data-act="dia" data-d="${i + 1}" aria-pressed="${(c.dias || []).includes(i + 1)}" aria-label="${["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"][i]}">${d}</button>`).join("")}</div><p class="xs muted" style="margin:10px 0 0">${(c.dias || []).length} días por semana. Se usan para la asistencia y las rachas.</p></div>`)}
      ${section("Mancuernas", `<div class="card stack"><div class="grid3"><label class="field"><span>Salto (kg)</span><input class="in" data-cfg="inc" data-num type="number" inputmode="decimal" step="0.5" value="${c.inc}"></label><label class="field"><span>Mínima</span><input class="in" data-cfg="minDb" data-num type="number" inputmode="decimal" step="0.5" value="${c.minDb}"></label><label class="field"><span>Máxima</span><input class="in" data-cfg="maxDb" data-num type="number" inputmode="decimal" step="0.5" value="${c.maxDb}"></label></div>
        <label class="field"><span>O escribe exactamente las que tienes (opcional)</span><input class="in" data-cfg="mancuernas" value="${esc(c.mancuernas || "")}" placeholder="Ej.: 4, 6, 8, 10, 12.5, 15, 17.5, 20" inputmode="decimal"></label>
        <p class="xs muted" style="margin:0;line-height:1.5">Disponibles: ${dl.slice(0, 18).map(kgn).join(" · ")}${dl.length > 18 ? " …" : ""}. Las cargas calculadas se redondean a estas.</p></div>`)}
      ${section("Durante el entreno", `<div class="listg">${sw("disposicion", "Preguntar cómo llegas", "Ajusta la carga del día según sueño, energía y agujetas")}${sw("calentamiento", "Series de calentamiento", "Calculadas sobre la carga de trabajo en los compuestos")}${sw("descansoAuto", "Descanso automático", "Arranca el temporizador al registrar cada serie")}${sw("vibrar", "Vibrar al terminar el descanso", "También suena un aviso corto")}${sw("pantallaEncendida", "Pantalla siempre encendida", "Mientras estás entrenando")}</div>`)}`;
    return { html, after: () => $$("[data-cfg]").forEach((i) => i.addEventListener("change", async () => { const v = i.hasAttribute("data-num") ? (i.value === "" ? null : Number(i.value)) : i.value.trim(); if (i.hasAttribute("data-num") && v !== null && !(v > 0)) return; await saveCfg({ [i.dataset.cfg]: v }); render(); toast("Guardado.", 1400); })) };
  },
  // ── Accesibilidad ──
  accesibilidad() {
    const a = a11y(); const sw = (k, on, t, d) => `<div class="li"><span class="t">${t}<small>${d}</small></span><button class="switch" role="switch" data-act="a11y" data-k="${k}" data-on="${on}" aria-checked="${a[k] === on}" aria-label="${t}"></button></div>`;
    const html = `${appbar("Accesibilidad", "", { back: true })}
      ${section("Tamaño del texto", `<div class="seg" role="group" aria-label="Tamaño del texto">${[["", "Normal"], ["lg", "Grande"], ["xl", "Muy grande"]].map(([k, v]) => `<button data-act="a11ytext" data-v="${k}" aria-pressed="${(a.text || "") === k}">${v}</button>`).join("")}</div>`)}
      ${section("Pantalla", `<div class="listg">${sw("contrast", "high", "Alto contraste", "Textos secundarios con el mismo contraste que los principales")}${sw("motion", "off", "Reducir movimiento", "Sin animaciones ni transiciones")}</div>`)}
      ${section("Cámara", `<div class="listg"><div class="li"><span class="t">Avisos por voz<small>Dice «para aquí», «últimas reps», etc.</small></span><button class="switch" role="switch" data-act="cfgbool" data-k="voz" aria-checked="${S.cfg.voz !== false}" aria-label="Avisos por voz"></button></div><div class="li"><span class="t">Contar repeticiones en voz alta<small>Útil si no miras la pantalla</small></span><button class="switch" role="switch" data-act="cfgbool" data-k="contarVoz" aria-checked="${S.cfg.contarVoz !== false}" aria-label="Contar repeticiones en voz alta"></button></div></div>`)}
      <p class="xs muted" style="margin:14px 4px 0;line-height:1.5">Todos los botones miden al menos 44 px, los textos cumplen contraste AA, las gráficas tienen descripción y la app respeta el modo de movimiento reducido del sistema.</p>`;
    return { html };
  },
  // ── Cámara ──
  camara() {
    const q = S.cfg.visionCalidad || "full";
    const html = `${appbar("Cámara y velocidad", "", { back: true })}
      <section class="section"><div class="note"><b>Privacidad:</b> te ves en pantalla con la figura encima para colocarte bien, pero la imagen no se guarda ni sale del móvil: MediaPipe Pose la convierte en 33 puntos dentro del propio móvil. Con el botón del ojo puedes ver solo la figura.</div></section>
      ${section("Modelo de pose", `<div class="seg" role="group" aria-label="Precisión del modelo"><button data-act="vq" data-v="lite" aria-pressed="${q === "lite"}">Rápido</button><button data-act="vq" data-v="full" aria-pressed="${q === "full"}">Preciso</button></div><p class="xs muted" style="margin:6px 4px 0;line-height:1.5">«Preciso» mide mejor la velocidad; usa «Rápido» si tu móvil va a menos de 20 fotogramas por segundo.</p>`)}
      ${section("Dónde poner el móvil", `<div class="card stack sm" style="line-height:1.55"><div><b>Tumbado o inclinado en banco</b> (press, aperturas, pullover, hip thrust): de lado, móvil en horizontal, a la altura del banco y a 2–3 m.</div><div><b>De pie o sentado</b> (sentadilla, zancada, peso muerto rumano, curl, press militar): de lado, móvil en vertical, a la altura de la cadera y a 2,5–3,5 m.</div><div><b>Elevaciones laterales y encogimientos</b>: de frente.</div><div>La app comprueba el nivel con el giroscopio (regla), el encuadre, la vista y que el móvil esté quieto, y guarda la colocación con cada serie para que las velocidades sean comparables.</div></div>`)}
      <section class="section"><button class="btn block" data-act="camtest2">${ICON.cam} Probar la cámara</button></section>`;
    return { html };
  },
  // ── Biblioteca ──
  biblioteca() {
    const g = S.tab.libG || null;
    const html = `${appbar("Biblioteca", `${LIB.length + S.extra.length} ejercicios con mancuernas y banco`, { back: true })}
      <section class="section"><input class="in" id="libQ" type="search" placeholder="Buscar ejercicio o músculo" aria-label="Buscar ejercicio o músculo" value="${esc(S.tab.libQ || "")}" autocomplete="off">
      <div class="chips"><button class="chip" data-act="libg" data-g="" aria-pressed="${!g}">Todos</button>${GRUPOS.map((x) => `<button class="chip" data-act="libg" data-g="${esc(x)}" aria-pressed="${x === g}">${esc(x)}</button>`).join("")}</div>
      <div class="card" style="padding:6px"><div class="pick" id="libList" style="max-height:none;margin:0">${libRows(filterLib(S.tab.libQ, g), { selectable: false })}</div></div>
      <button class="btn sec block" data-act="libnew">${ICON.plus} Crear ejercicio propio</button>
      <p class="xs muted" style="line-height:1.5;margin:0">Estrellas: potencial de hipertrofia según el estiramiento bajo carga, la estabilidad y la evidencia disponible. Toca un ejercicio para ver la técnica.</p></section>`;
    return { html, after: () => {
      const q = $("#libQ"); q.addEventListener("input", () => { S.tab.libQ = q.value; $("#libList").innerHTML = libRows(filterLib(q.value, S.tab.libG || null), { selectable: false }); });
      $("#libList").addEventListener("click", (e) => { const b = e.target.closest("[data-info]"); if (b) libInfo(b.dataset.info); });
    } };
  },
  // ── Datos ──
  datos() {
    const html = `${appbar("Datos y copia", "", { back: true })}
      <section class="section"><div class="note">${Sync.configured() ? "Tus datos se sincronizan con tu repositorio privado (que ya guarda el historial de versiones). Una copia exportada sigue siendo útil para guardarla aparte." : "Tus datos están en este dispositivo. Activa la <b>sincronización</b> o exporta una copia de vez en cuando para no perderlos."}</div>
        <button class="btn block" data-act="export">${ICON.save} Exportar copia (.json)</button>
        <label class="btn sec block" style="cursor:pointer">${ICON.up} Importar copia<input type="file" accept="application/json,.json" id="impF" hidden></label>
        <button class="btn sec block" data-act="exportcsv">${ICON.cam} Repeticiones medidas (.csv)</button>
        <p class="xs muted" style="margin:0;line-height:1.5">Una fila por repetición medida con la cámara: velocidad (media, propulsiva y pico), recorrido, tempo, fuerza y potencia, RIR y RPE estimados y fallos técnicos. Para tus propios análisis o futuros modelos.</p>
        <p class="xs muted" style="margin:0;text-align:center">${S.sesiones.length} sesiones · ${S.cuerpo.length} registros corporales · ${S.diario.length} registros de diario${S.meta.lastBackup ? " · última copia " + esc(date(S.meta.lastBackup.slice(0, 10), { day: "numeric", month: "short", year: "numeric" })) : ""}</p></section>
      ${section("Zona de cuidado", `<div class="stack">${hasDemo() ? `<button class="btn sec block" data-act="deldemo">Borrar datos de ejemplo</button>` : ""}<button class="btn ghost block" data-act="wipe">${ICON.trash} Borrar todo y empezar de cero</button></div>`)}`;
    return { html, after: () => $("#impF").addEventListener("change", (e) => importFile(e.target.files[0])) };
  },
  // ── Ciencia ──
  ciencia() {
    const q = (t, b) => `<details class="tech card"><summary>${t}</summary>${b}</details>`;
    const html = `${appbar("La ciencia detrás", "", { back: true })}<section class="section stack">
      ${q("Investigación 2026: tecnología, diseño y planificación", `<p><b>Tecnología de referencia.</b> OpenCap (Stanford) estima biomecánica completa con vídeo de móvil y ya trabaja con un solo móvil, como esta app. Sports2D/Pose2Sim (RTMPose) y el «AI Gym» de Ultralytics cuentan repeticiones con umbrales fijos de ángulo; aquí el conteo se adapta a tu recorrido y da velocidad, tempo y potencia. Siguiendo a Google, el modelo de pose corre en un <i>worker</i> para no bloquear la interfaz. Las apps de velocidad con móvil sirven para entrenar pero no para investigación de alta precisión: por eso se muestran la precisión y los cambios relativos.</p><p><b>Diseño.</b> Registrar series es el punto débil de estas apps: aquí, un toque con todo relleno y la cámara que se abre y cierra sola. Animaciones cortas (100–380 ms) que respetan «Reducir movimiento».</p><p><b>Planificación.</b> Para hipertrofia, periodizar no cambia el resultado con el volumen igualado (Moesgaard 2022): mandan el volumen, el esfuerzo y la progresión; la periodización ayuda algo a la fuerza. La frecuencia importa poco si se cumple el volumen. Descargas de 5–7 días cada 4–6 semanas, con los mismos ejercicios. Carga de la semana con el método sRPE (RPE de la sesión × minutos), con monotonía y strain. El informe completo con fuentes está en docs/INVESTIGACION.md del repositorio.</p>`)}
      ${q("Qué hacen las mejores apps y qué hace esta", `<ul><li><b>RP Hypertrophy</b> ajusta el volumen semanal con tus sensaciones (bombeo, agujetas, carga). Aquí también, pero separando el tejido: músculo, sistema nervioso y articulaciones no se recuperan igual.</li><li><b>Fitbod</b> muestra un % de recuperación por músculo. Aquí el músculo sigue una curva con pico de daño a ~20 h, y además hay fatiga neuromuscular y carga articular con detección de picos.</li><li><b>JuggernautAI</b> autorregula la carga con el RPE. Aquí la carga sale de un filtro de Kalman serie a serie, y la cámara puede estimar el RIR por la pérdida de velocidad.</li><li><b>Metric VBT</b> mide la velocidad de la barra con la cámara. Aquí la figura 3D mide la velocidad de la mancuerna (muñeca) o del cuerpo, el recorrido, la colocación del móvil y en qué punto del movimiento frenas.</li><li><b>Hevy y Strong</b> son registros excelentes; aquí el registro es igual de rápido y además sincroniza móvil y ordenador sin servidor ajeno.</li></ul>`)}
      ${q("Hipertrofia: lo que más pesa", `<p><b>Cerca del fallo.</b> La hipertrofia mejora cuanto más cerca del fallo terminas la serie (Robinson et al. 2024); la fuerza depende menos de ello. Objetivo por defecto: RIR 0–2.</p><p><b>Volumen.</b> Más series semanales, más crecimiento, con rendimientos decrecientes (Schoenfeld 2017; Pelland et al. 2024). Las series de músculos secundarios cuentan media.</p><p><b>Músculo largo.</b> Entrenar con el músculo estirado y las parciales en posición alargada producen igual o más hipertrofia (Wolf 2023; Pedrosa; Maeo). La biblioteca prioriza esas variantes.</p><p><b>Descanso.</b> Más de 60–90 s entre series da un pequeño beneficio (Singer 2024).</p><p><b>Descargas.</b> Una semana de descarga no resta hipertrofia (Coleman 2024): es el momento de cambiar variantes.</p>`)}
      ${q("Fatiga por tejido", `<p><b>Sistema nervioso:</b> crece con %1RM alto, cerca del fallo y en compuestos; se recupera en 24–48 h y más si vas al fallo (Morán-Navarro 2017; Pareja-Blanco 2020). <b>Músculo:</b> fatiga aguda más daño con pico a ~20 h y resolución a 72–96 h; pesa más con el músculo estirado, más reps y ejercicios nuevos (efecto de la serie repetida). <b>Articulación/tendón:</b> carga por articulación que decae despacio (la síntesis de colágeno sigue elevada ~72 h) y vigilancia de picos de carga de 7 días frente a 28.</p><p>Cada compartimento se calibra contigo: tus agujetas, molestias, energía y la velocidad de tus primeras repeticiones ajustan tu sensibilidad. Con esos valores ajusto series, RIR, carga y variantes de las próximas sesiones.</p>`)}
      ${q("Predictor de mesetas", `<p>6 semanas de fuerza estimada, volumen e intensidad. Curva con curvatura → semana en que tu ritmo baja de 0,1 %/sem, con probabilidades. Modelo fitness–fatiga (Banister) ajustado a ti para simular seguir frente a descargar. Señales de rendimientos decrecientes. Programa la descarga antes de que llegue la meseta.</p>`)}
      ${q("Velocidad y cámara (VBT)", `<p>La pérdida de velocidad en la serie indica fatiga neuromuscular y cercanía al fallo; umbrales &gt; 25 % favorecen algo más la hipertrofia (Hickmott 2022). La relación velocidad–RIR es individual y depende del ejercicio (Jukic 2024), así que se personaliza con tus series: velocidad al fallo, pérdida al fallo y perfil carga–velocidad. La velocidad con vídeo de móvil es válida para entrenar pero menos precisa que un encoder; por eso decido con cambios relativos y aviso cuando el seguimiento es pobre.</p><p><b>Cómo mide:</b> fusiona los puntos de la imagen (precisos en el plano) con los 3D (robustos a la profundidad) según el ruido que mide mientras estás quieto; escala con tus segmentos y tu altura; huesos de longitud fija; filtro de Kalman en vivo y suavizado RTS por repetición. Con ruido de 1 cm el error de la velocidad media baja de ~10 % a ~4 %. También analiza la técnica de cada repetición y aprende cómo haces tú cada ejercicio.</p><p><b>Fases, fuerza y RPE:</b> con pesos libres la concéntrica es la que sube la carga y el punto bajo es el músculo alargado; la app colorea cada fase en vivo, mide el tempo (objetivo de bajada ~2 s; de 0,5 a 8 s la hipertrofia es parecida, Schoenfeld 2015) y la profundidad. Fuerza = m·(g + a) y potencia = F·v con la masa de la carga y de tus segmentos (Winter 2009); comprobado con física (impulso nulo entre reposos, trabajo = m·g·h). RPE = 10 − RIR (Zourdos 2016).</p><p>Consejos con matices: para si el recorrido se acorta, aviso de caídas tempranas (carga o calentamiento), de rebotes que no son recuperación y de repeticiones lentas; tras la serie, sube o baja peso y detecta fatiga entre series.</p>`)}
      ${q("Curvas de fuerza y punto de fallo", `<p>Velocidad por posición → aceleración → fuerza relativa en cada punto del recorrido (en las últimas reps, cerca de tu máximo). La zona de frenada (sticking region) varía mucho entre personas. Si fallas donde la variante exige más, es lo normal; si no, es una debilidad específica. Las variantes propuestas cargan esa zona: la fuerza isométrica gana sobre todo cerca del ángulo entrenado.</p>`)}
      ${q("Carga de cada serie", `<p>Tabla RIR/RPE (Tuchscherer) → 1RM estimado de cada serie → filtro de Kalman (nivel + tendencia) que separa tu fuerza real del ruido y actualiza la siguiente serie al momento.</p>`)}
      <p class="xs muted" style="margin:4px;line-height:1.5">Fuentes completas en <a href="https://github.com/1k3rd3v3/gym-tracker/blob/main/docs/CIENCIA.md" target="_blank" rel="noopener" style="color:inherit">docs/CIENCIA.md</a>.</p></section>`;
    return { html };
  },
};
PAGES.copia = PAGES.datos; PAGES.ayuda = PAGES.ciencia;

on("libg", (el) => { S.tab.libG = el.dataset.g || null; render(); });
on("libnew", async () => { const { createExercise } = await import("./editor.js"); const n = await createExercise(S.tab.libQ || "", S.tab.libG || null); if (n) render(); });
function libInfo(name) {
  const i = info(name); if (!i) return;
  if (!S.extra.some((x) => x[0] === name)) return techSheet(name);
  openSheet(`<div class="shead"><h2>${esc(name)}</h2><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div><p class="muted sm" style="margin:6px 0 0">${esc(i[1])} · ${esc(i[3])} · ${esc(i[4])} · ${esc(i[6])} reps</p>${i[10] ? `<p class="sm" style="line-height:1.55">${esc(i[10])}</p>` : ""}
    <button class="btn ghost block" id="lxDel" style="margin-top:14px">${ICON.trash} Borrar de mi biblioteca</button>`, { onOpen: (sh) => $("#lxDel", sh).addEventListener("click", () => confirmSheet("¿Borrar este ejercicio?", "Se quita de tu biblioteca. Si está en tu rutina o en tu historial, se conserva ahí con su nombre.", "Borrar", async () => { S.extra = S.extra.filter((x) => x[0] !== name); await db.setKv("biblioteca", S.extra); render(); }, true)) });
}
on("sw", async (el) => { const k = el.dataset.k; await saveCfg({ [k]: !S.cfg[k] }); el.setAttribute("aria-checked", String(!!S.cfg[k])); });
on("cfgbool", async (el) => { const k = el.dataset.k; const v = S.cfg[k] === false; await saveCfg({ [k]: v }); el.setAttribute("aria-checked", String(v)); });
on("a11y", (el) => { const a = a11y(); const k = el.dataset.k; setA11y({ [k]: a[k] === el.dataset.on ? "" : el.dataset.on }); render(); });
on("a11ytext", (el) => { setA11y({ text: el.dataset.v }); render(); });
on("vq", async (el) => { await saveCfg({ visionCalidad: el.dataset.v }); render(); });
on("camtest2", () => openCamera({ ex: "Press banca plano con mancuernas", standalone: true }));
on("dia", async (el) => { const d = Number(el.dataset.d); const s = new Set(S.cfg.dias || []); s.has(d) ? s.delete(d) : s.add(d); const dias = [...s].sort(); await saveCfg({ dias, dps: Math.max(1, dias.length) }); render(); });
// Repeticiones medidas con la cámara en CSV (una fila por repetición).
on("exportcsv", async () => {
  const cols = ["fecha", "ejercicio", "serie", "rep", "kg_mancuerna", "masa_sistema_kg", "mcv_ms", "mpv_ms", "vpico_ms", "recorrido_cm", "recorrido_grados", "t_concentrica_s", "t_excentrica_s", "pausa_abajo_s", "fuerza_media_N", "fuerza_pico_N", "potencia_media_W", "potencia_pico_W", "perdida_vel_serie", "rir_estimado", "rpe_estimado", "rir_anotado", "fallos", "calidad"];
  const q = (x) => (x == null ? "" : typeof x === "number" ? String(x) : `"${String(x).replace(/"/g, '""')}"`); const rows = [cols.join(",")];
  for (const ses of S.sesiones) for (const st of ses.sets || []) (st.series || []).forEach((sr, si) => { const v = sr.v; if (!v || !v.mcv) return; v.mcv.forEach((m, i) => { const g = (k) => (v[k] && v[k][i] != null ? v[k][i] : null); rows.push([ses.fecha, st.ex, si + 1, i + 1, sr.kg, v.masa ?? null, m, g("mpv"), g("pv"), g("rom"), g("deg"), g("con"), g("ecc"), g("pausa"), g("fMed"), g("fPk"), g("pMed"), g("pPk"), v.vl, v.rir, v.rpe ?? null, sr.rir, (v.faltas && v.faltas[i] ? v.faltas[i].join("|") : ""), v.q].map(q).join(",")); }); });
  if (rows.length === 1) return toast("Aún no hay repeticiones medidas con la cámara.");
  const name = `gym-tracker-repeticiones-${hoy()}.csv`; const file = new File(["\ufeff" + rows.join("\n")], name, { type: "text/csv" });
  let shared = false;
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: "Repeticiones de Gym Tracker" }); shared = true; } } catch (e) { if (e.name === "AbortError") return; }
  if (!shared) { const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
  toast(`<b>${rows.length - 1} repeticiones</b> exportadas.`);
});
on("export", async () => {
  const data = await db.exportAll(); const name = `gym-tracker-${hoy()}.json`; const file = new File([JSON.stringify(data)], name, { type: "application/json" });
  let shared = false;
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: "Copia de Gym Tracker" }); shared = true; } } catch (e) { if (e.name === "AbortError") return; }
  if (!shared) { const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
  await saveMeta({ lastBackup: new Date().toISOString() }); render(); toast("<b>Copia exportada.</b> Guárdala en un sitio seguro.");
});
async function importFile(f) {
  if (!f) return;
  try { const data = JSON.parse(await f.text()); if (!data || data.app !== "gym100") throw new Error("El archivo no es una copia de Gym Tracker.");
    confirmSheet("¿Importar esta copia?", `Contiene ${data.sesiones.length} sesiones (copia del ${(data.exportado || "").slice(0, 10)}). Sustituye todos tus datos${Sync.configured() ? " también en tus otros dispositivos" : ""}.`, "Importar", async () => { await db.importAll(data); S.draft = null; await load(); applyTheme(S.cfg.tema || "auto"); S.dayIdx = null; go("hoy"); toast("<b>Copia importada.</b>"); Sync.syncNow().catch(() => {}); }, true);
  } catch (e) { toast(esc(e.message || "No se pudo leer el archivo.")); }
}
on("deldemo", () => confirmSheet("¿Borrar los datos de ejemplo?", "Se quitan las sesiones, medidas y mediciones de cámara inventadas. Lo que hayas registrado tú se queda.", "Borrar ejemplo", async () => {
  for (const s of S.sesiones.filter((x) => x.demo)) await db.del("sesiones", s.id);
  for (const c of S.cuerpo.filter((x) => x.demo)) await db.del("cuerpo", c.fecha);
  if (S.meta.demoVision) { await db.delKv("curvas"); await db.delKv("vbt"); await saveMeta({ demoVision: false }); }
  await load(); render(); toast("Datos de ejemplo borrados.");
}, true));
on("wipe", () => confirmSheet("¿Borrar todo?", `Se eliminan tu plan, tu historial y tus medidas${Sync.configured() ? " en todos tus dispositivos sincronizados" : " de este dispositivo"}. Exporta antes una copia si quieres conservarlos. No se puede deshacer.`, "Borrar todo", async () => { await db.wipeAll(); S.draft = null; await load(); S.dayIdx = null; go("hoy"); toast("Todo borrado."); Sync.syncNow().catch(() => {}); }, true));

// ── Sincronización: acciones ──
async function connect(c, fresh) {
  try {
    toast("Conectando…", 2000); const r = await Sync.test(c);
    if (!r.private && !confirm("El repositorio es PÚBLICO: cualquiera podría ver tus datos. ¿Continuar igualmente?")) return;
    Sync.setCfg({ ...c, shas: {}, ultima: null, error: null });
    if (fresh) await Sync.markAllDirty();
    const res = await Sync.syncNow(); await load(); applyTheme(S.cfg.tema || "auto"); closeSheet(); render();
    toast(`<b>Sincronizado.</b> ${res.pulled} cambios recibidos · ${res.pushed} archivos subidos.`);
  } catch (e) { Sync.setCfg(null); toast(esc(e.message || String(e)), 6000); }
}
on("syconnect", async () => {
  const c = { owner: $("#syO").value.trim(), repo: $("#syR").value.trim(), token: $("#syT").value.trim() };
  if (!c.owner || !c.repo || !c.token) return toast("Completa usuario, repositorio y token.");
  await connect(c, true);
});
on("syncnow", async () => { try { const r = await Sync.syncNow(); await load(); render(); toast(`<b>Al día.</b> ${r.pulled} recibidos · ${r.pushed} subidos.`); } catch (e) { render(); toast(esc(e.message)); } });
on("unlink", () => confirmSheet("¿Desvincular este dispositivo?", "Deja de sincronizar. Tus datos se quedan en este dispositivo y en el repositorio.", "Desvincular", async () => { Sync.setCfg(null); render(); toast("Desvinculado."); }));
on("unlinkwipe", () => confirmSheet("¿Desvincular y borrar este dispositivo?", "Se borran los datos solo de este dispositivo; siguen a salvo en el repositorio y en tus otros dispositivos.", "Borrar de este dispositivo", async () => { Sync.setCfg(null); await db.resetLocal(); S.draft = null; await load(); go("hoy"); toast("Datos locales borrados."); }, true));
on("showpair", async () => {
  const code = Sync.pairCode(Sync.getCfg()); await loadQr();
  let svg = ""; try { const qr = window.qrcode(0, "M"); qr.addData(code); qr.make(); svg = qr.createSvgTag({ cellSize: 5, margin: 3, scalable: true }); } catch (e) { /* sin QR */ }
  openSheet(`<div class="shead"><h2>Vincular otro dispositivo</h2><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div>
    <div class="note warn" style="margin-top:10px"><b>Contiene tu token.</b> No lo compartas ni hagas capturas.</div>
    <div style="background:#fff;border-radius:20px;padding:14px;margin:14px auto 0;max-width:290px">${svg.replace("<svg", '<svg style="width:100%;height:auto;display:block" role="img" aria-label="Código QR de vinculación"')}</div>
    <div class="grid2" style="margin-top:14px"><button class="btn sec" id="pCopy">Copiar código</button><button class="btn" data-sheet-close>Hecho</button></div>`, { onOpen: (sh) => $("#pCopy", sh).addEventListener("click", async () => { try { await navigator.clipboard.writeText(code); toast("Código copiado."); } catch (e) { toast("No se pudo copiar."); } }) });
});
on("pastepair", () => openSheet(`<div class="shead"><h2>Pegar código</h2><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div><div class="stack" style="margin-top:14px"><input class="in" id="pcIn" placeholder="gt1.…" autocomplete="off" spellcheck="false" aria-label="Código de vinculación"><button class="btn block" id="pcOk">Vincular</button></div>`,
  { onOpen: (sh) => $("#pcOk", sh).addEventListener("click", () => { const c = Sync.parsePair($("#pcIn", sh).value); if (!c) return toast("Código no válido."); connect(c, false); }) }));
on("scanpair", () => {
  if (!("BarcodeDetector" in window)) return toast("Este navegador no puede leer QR: usa «Pegar código».", 5000);
  let stream = null, stop = false;
  openSheet(`<div class="shead"><h2>Escanear QR</h2><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div><video id="qrV" playsinline muted style="width:100%;border-radius:20px;margin-top:12px;background:#000"></video><p class="sm muted">Apunta al QR del otro dispositivo.</p>`, {
    close: () => { stop = true; if (stream) stream.getTracks().forEach((t) => t.stop()); },
    onOpen: async (sh) => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false }); const v = $("#qrV", sh); v.srcObject = stream; await v.play();
        const det = new window.BarcodeDetector({ formats: ["qr_code"] });
        const tick = async () => { if (stop) return; try { const r = await det.detect(v); const c = r.length ? Sync.parsePair(r[0].rawValue) : null; if (c) { stop = true; stream.getTracks().forEach((t) => t.stop()); return connect(c, false); } } catch (e) { /* sigue */ } setTimeout(tick, 300); };
        tick();
      } catch (e) { toast("No se pudo abrir la cámara: " + esc(e.message || e)); }
    } });
});
let qrP = null;
function loadQr() { return (qrP ||= new Promise((res, rej) => { if (window.qrcode) return res(); const s = document.createElement("script"); s.src = "vendor/qrcode.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); })); }
