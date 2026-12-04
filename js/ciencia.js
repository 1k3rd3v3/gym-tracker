// Pestañas científicas de Análisis: fatiga por tejido, predictor de mesetas y curvas de fuerza / VBT.
import { BANCA, GRUPOS } from "./data.js";
import * as A from "./algo.js";
import { S, hoy, sets, kf, on, render, section, saveCfg, info, barra } from "./core.js";
import { $, $$, esc, fmt, kg, sign, date, openSheet, closeSheet, toast, chart, axY, axX, col, ICON } from "./ui.js";
import { fatigue, events, cal, recoveryHours, plateau, cancelDeload, saveCheckin, curveOf, vbtOf, lvOf, recordVision } from "./engine.js";
import { fatigueSeries } from "./science/fatigue.js";
import { JOINTS, JOINT_LABEL, profile } from "./science/profiles.js";
import { REGION_LABEL, REGION_DONDE } from "./science/curves.js";
import { openCamera } from "./camara.js";
const dec = (x, d) => Number(x).toFixed(d).replace(".", ",");

const meter = (v, hi = 75) => `<div class="meter" role="img" aria-label="${v} %"><i class="${v >= hi ? "hi" : ""}" style="width:${Math.min(100, v)}%"></i><span class="tk" style="left:50%"></span><span class="tk" style="left:75%"></span></div>`;
const hrs = (h) => (h == null ? "más de 5 días" : h === 0 ? "ya" : h < 24 ? `en ~${h} h` : `en ~${Math.round(h / 24)} d`);
const lvl = (v) => (v >= 75 ? "Alta" : v >= 50 ? "Media" : "Baja");

// ── Fatiga por tejido ──
export function fatigaTab() {
  if (!S.sesiones.length) return { html: section("", `<div class="card empty">Cuando guardes entrenos verás aquí la fatiga de tu sistema nervioso, de cada músculo y de cada articulación, y cómo ajusto las próximas sesiones.</div>`) };
  const f = fatigue(); const c = cal();
  const mus = GRUPOS.map((g) => [g, f.musc[g] || 0]).sort((a, b) => b[1] - a[1]);
  const jts = JOINTS.map((j) => [j, f.joint[j] || 0, f.acwr[j]]).sort((a, b) => b[1] - a[1]);
  const hS = recoveryHours((x) => x.snc), hM = mus[0][1] >= 50 ? recoveryHours((x) => x.musc[mus[0][0]]) : 0;
  const last = S.diario[S.diario.length - 1];
  const html = `<div class="cols2"><div>${section("Ahora", `<div class="card"><div class="grid3">
      <div class="kpi"><span class="label">Sistema nervioso</span><span class="mid">${f.snc}<span class="unit">%</span></span><span class="xs muted">${lvl(f.snc)} · &lt;50 % ${hrs(hS)}</span></div>
      <div class="kpi"><span class="label">Músculo · ${esc(mus[0][0])}</span><span class="mid">${mus[0][1]}<span class="unit">%</span></span><span class="xs muted">${lvl(mus[0][1])} · &lt;50 % ${hrs(hM)}</span></div>
      <div class="kpi"><span class="label">${esc(JOINT_LABEL[jts[0][0]])}</span><span class="mid">${jts[0][1]}<span class="unit">%</span></span><span class="xs muted">${lvl(jts[0][1])}${jts[0][2] ? ` · ${dec(jts[0][2], 1)}× media` : ""}</span></div></div>
      <div class="chart"><canvas id="cFat" aria-label="Evolución de la fatiga: últimos 10 días y próximos 3"></canvas></div>
      <div class="legend" style="margin-top:8px"><span><i></i>Sistema nervioso</span><span><i class="d"></i>Músculo más cargado</span><span><i class="a"></i>Articulación más cargada</span></div></div>
      <button class="btn sec block" data-act="checkin">${ICON.eye} ¿Cómo estás hoy? (calibra el modelo)</button>
      ${last ? `<p class="xs muted" style="margin:0 4px">Último registro: ${esc(date(last.fecha, { weekday: "short", day: "numeric", month: "short" }))}. Sensibilidad calibrada: músculo ×${fmt(c.musc, 2)}, articulación ×${fmt(c.joint, 2)}, nervioso ×${fmt(c.snc, 2)}.</p>` : ""}`)}
    ${section("Articulaciones y tendones", `<div class="card"><div class="tissue" style="margin-top:0">${jts.map(([j, v, r]) => `<div class="r"><span>${esc(JOINT_LABEL[j])}<small>${r != null ? `carga 7 d: ${dec(r, 2)}× media${r >= 1.5 ? " · pico" : ""}` : "sin historial"}</small></span>${meter(v, 65)}<span class="n">${v}%</span></div>`).join("")}</div>
      <p class="xs muted" style="margin:12px 0 0;line-height:1.5">Cuenta la carga de cada ejercicio sobre cada articulación según su intensidad. Además compara tu carga de los últimos 7 días con tu media de 4 semanas: los tendones toleran mal los saltos bruscos (pico a partir de 1,5×).</p></div>`)}</div>
    <div>${section("Músculos", `<div class="card"><div class="tissue" style="margin-top:0">${mus.map(([g, v]) => `<div class="r"><span>${esc(g)}</span>${meter(v)}<span class="n">${v}%</span></div>`).join("")}</div>
      <p class="xs muted" style="margin:12px 0 0;line-height:1.5">Daño y fatiga local. Sube con más series, más cerca del fallo, con el músculo estirado y con ejercicios nuevos; tiene su pico ~20 h después y baja a las 72–96 h.</p></div>`)}
    ${section("Cómo ajusto tus sesiones", `<div class="card"><div class="stack sm" style="line-height:1.55">
      <div><b>Músculo ≥ 60 %</b> · −1 serie de ese músculo. <b>≥ 85 %</b> · −2 series y te propongo una variante con menos estiramiento.</div>
      <div><b>Sistema nervioso ≥ 50 %</b> · en compuestos, 1 rep más en reserva y −2,5 % de carga. <b>≥ 75 %</b> · −5 % y −1 serie.</div>
      <div><b>Articulación ≥ 65 % o pico de carga</b> · −10 % de carga y +3 reps (el tendón agradece menos carga y el músculo recibe el mismo estímulo), y te sugiero una variante más amable.</div></div></div>`)}</div></div>`;
  return { html, after: () => {
    const c2 = col(); const now = Date.now(); const ser = fatigueSeries(events(), now - 10 * 864e5, now + 3 * 864e5, 6, cal());
    const labels = ser.map((x) => x.t); const top = mus[0][0], tj = jts[0][0];
    chart("cFat", { type: "line", data: { labels, datasets: [
      { data: ser.map((x) => x.snc), borderColor: c2.ink, borderWidth: 2.5, tension: 0.35, pointRadius: 0, segment: { borderDash: (ctx) => (labels[ctx.p1DataIndex] > now ? [3, 4] : undefined) } },
      { data: ser.map((x) => x.musc[top]), borderColor: c2.muted, borderWidth: 2, borderDash: [6, 5], tension: 0.35, pointRadius: 0 },
      { data: ser.map((x) => x.joint[tj]), borderColor: c2.red, borderWidth: 2, tension: 0.35, pointRadius: 0 },
    ] }, options: { interaction: { mode: "index", intersect: false }, scales: { y: axY(" %", { min: 0, suggestedMax: 100 }), x: axX({ ticks: { maxTicksLimit: 6, callback(v) { const t = this.getLabelForValue(v); return new Date(t).toLocaleDateString("es-ES", { day: "numeric", month: "short" }); } } }) },
      plugins: { tooltip: { callbacks: { title: (it) => new Date(it[0].label).toLocaleString("es-ES", { weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }), label: (i) => ["Nervioso ", top + " ", JOINT_LABEL[tj] + " "][i.datasetIndex] + i.raw + " %" } } } },
      plugins: [{ id: "now", afterDatasetsDraw(ch) { const x = ch.scales.x; const i = labels.findIndex((t) => t >= now); if (i < 0) return; const px = x.getPixelForValue(i); const g = ch.ctx; g.save(); g.strokeStyle = c2.muted; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(px, ch.chartArea.top); g.lineTo(px, ch.chartArea.bottom); g.stroke(); g.fillStyle = c2.muted; g.font = "600 11px sans-serif"; g.fillText("ahora", px + 4, ch.chartArea.top + 10); g.restore(); } }] });
  } };
}
on("checkin", () => {
  const recent = new Set(sets().filter((s) => s.fecha >= A.addDays(hoy(), -4)).map((s) => profile(s.ex, S.extra).grupo).filter(Boolean));
  const groups = GRUPOS.filter((g) => recent.has(g)); const st = { agujetas: {}, articulaciones: {}, energia: 0 };
  const lv = ["Nada", "Leves", "Molestas", "Fuertes"];
  const row = (k, key, label) => `<div class="field"><span>${esc(label)}</span><div class="seg" data-k="${k}" data-key="${esc(key)}">${lv.map((x, i) => `<button data-v="${i}" aria-pressed="false">${x}</button>`).join("")}</div></div>`;
  openSheet(`<div class="shead"><div><h2>¿Cómo estás hoy?</h2><p class="muted sm" style="margin:6px 0 0">Ajusta tu sensibilidad en el modelo de fatiga. 20 segundos.</p></div><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div>
    <div class="stack" style="margin-top:14px"><div class="field"><span>Energía y sueño</span><div class="seg" data-k="energia"><button data-v="-1" aria-pressed="false">Bajos</button><button data-v="0" aria-pressed="true">Normales</button><button data-v="1" aria-pressed="false">Altos</button></div></div>
    ${groups.length ? `<div class="label" style="margin-top:6px">Agujetas en lo que entrenaste</div>${groups.map((g) => row("agujetas", g, g)).join("")}` : ""}
    <div class="label" style="margin-top:6px">Molestias articulares</div><div class="chips" id="jPick">${JOINTS.map((j) => `<button class="chip" data-j="${j}" aria-pressed="false">${esc(JOINT_LABEL[j])}</button>`).join("")}</div><div id="jRows" class="stack"></div>
    <button class="btn block" id="ckOk">Guardar</button></div>`, { onOpen: (sh) => sh.addEventListener("click", async (e) => {
    const b = e.target.closest("button"); if (!b) return;
    const sg = b.closest(".seg");
    if (sg && b.dataset.v != null) { $$("button", sg).forEach((x) => x.setAttribute("aria-pressed", String(x === b))); const v = Number(b.dataset.v); if (sg.dataset.k === "energia") st.energia = v; else st[sg.dataset.k][sg.dataset.key] = v; }
    if (b.dataset.j) { const on = b.getAttribute("aria-pressed") !== "true"; b.setAttribute("aria-pressed", String(on)); if (on) { st.articulaciones[b.dataset.j] = 1; $("#jRows", sh).insertAdjacentHTML("beforeend", `<div data-row="${b.dataset.j}">${row("articulaciones", b.dataset.j, JOINT_LABEL[b.dataset.j]).replace('data-v="1" aria-pressed="false"', 'data-v="1" aria-pressed="true"')}</div>`); } else { delete st.articulaciones[b.dataset.j]; const r = $(`[data-row="${b.dataset.j}"]`, sh); if (r) r.remove(); } }
    if (b.id === "ckOk") { const nc = await saveCheckin(st); closeSheet(); render(); toast(`<b>Guardado.</b> Modelo calibrado (músculo ×${fmt(nc.musc, 2)}).`); }
  }) });
});

// ── Predictor de mesetas ──
export function mesetaTab() {
  const p = plateau(); const lifts = p.lifts;
  const dl = S.meta.descargaPrevista && S.meta.descargaCancelada !== S.meta.descargaPrevista.lunes && S.meta.descargaPrevista.lunes >= A.monday(hoy()) ? S.meta.descargaPrevista : null;
  if (!lifts.length) return { html: section("", `<div class="card empty">Con 4 semanas de datos en tus ejercicios principales predigo cuándo te vas a estancar y programo la descarga antes.</div>`) };
  const pillOf = { progresa: "Progresa", desacelera: "Frenando", meseta: "Meseta", retrocede: "Retrocede", datos: "Pocos datos" };
  const card = (l, i) => l.status === "datos" ? `<div class="card"><div class="between"><b class="sm">${esc(l.ex)}</b><span class="pill grey">Pocos datos</span></div><p class="sm muted" style="margin:8px 0 0">${esc(l.texto)}</p></div>` : `<div class="card">
      <div class="between" style="align-items:flex-start"><div style="min-width:0"><b>${esc(l.ex)}</b><div class="sm muted" style="margin-top:4px;line-height:1.5">${esc(l.texto)}</div></div><span class="pill ${l.status === "progresa" ? "" : "acc"}">${pillOf[l.status]}</span></div>
      <div class="chart sm"><canvas id="cPl${i}" aria-label="Fuerza estimada semanal y proyección"></canvas></div>
      <div class="legend"><span><i></i>Nivel semanal</span><span><i class="d"></i>Ajuste y proyección</span></div>
      <div class="grid3" style="margin-top:12px"><div class="kpi"><span class="label">Ritmo</span><b>${sign(l.slope, 2, " %/sem")}</b></div><div class="kpi"><span class="label">Meseta</span><b>${l.dist.median != null ? "~" + Math.max(1, Math.round(l.dist.median)) + " sem" : "no a la vista"}</b></div><div class="kpi"><span class="label">P(≤ 2 sem)</span><b>${Math.round(l.dist.p2 * 100)} %</b></div></div>
      ${l.sim ? `<div class="note" style="margin-top:12px"><b>Simulación fitness–fatiga a 4 semanas</b> (ajuste R² ${fmt(l.banister.r2, 2)}): seguir igual ${sign(((l.sim.seguir.d28 - l.sim.seguir.now) / l.sim.seguir.now) * 100, 1, " %")} · descargar ya ${sign(((l.sim.descargar.d28 - l.sim.descargar.now) / l.sim.descargar.now) * 100, 1, " %")}.</div>` : ""}
      ${l.drivers.length ? `<div class="stack sm" style="margin-top:12px;line-height:1.5">${l.drivers.map((d) => `<div>· ${esc(d.texto)}</div>`).join("")}</div>` : ""}</div>`;
  const html = `${section("Descarga", dl ? `<div class="card"><div class="between"><div><b>Programada · semana del ${esc(date(dl.lunes, { day: "numeric", month: "long" }))}</b><div class="sm muted" style="margin-top:4px;line-height:1.5">Motivo: ${esc(dl.motivo)}${dl.por ? ` (${esc(dl.por)})` : ""}. Mitad de series y 2 reps más en reserva; el resto del plan sigue igual.</div></div></div><div class="grid2" style="margin-top:12px"><button class="btn sec" data-act="dlCancel">Cancelar</button><button class="btn" data-act="dlNow">Adelantar a ya</button></div></div>`
      : `<div class="card"><b>${p.deload && p.deload.tentativa ? "Sin descarga por ahora" : "Sin descarga programada"}</b><div class="sm muted" style="margin-top:4px;line-height:1.5">${p.deload && p.deload.tentativa ? `Un ejercicio la pide (${esc(p.deload.por)}: ${esc(p.deload.motivo)}), pero el resto progresa. La programaré si se suman más.` : "Tus ejercicios principales siguen progresando."} Fatiga neuromuscular media de la semana: ${Math.round(p.fat7 || 0)} %.</div><button class="btn sec block" style="margin-top:12px" data-act="dlNow">Descargar la semana que viene</button></div>`)}
    <div class="cols2">${lifts.map((l, i) => section(i === 0 ? "Ejercicios principales" : "", card(l, i))).join("")}</div>
    ${section("Cómo funciona", `<details class="tech card"><summary>Tres modelos que se combinan</summary><p><b>Tendencia con curvatura.</b> Ajusto una curva a tu 1RM estimado de las últimas 6 semanas (nivel del filtro de Kalman, ponderado por su incertidumbre). La pendiente es tu ritmo; la curvatura dice si frenas. La semana en que la pendiente cae de 0,1 %/sem es tu meseta prevista; propago la incertidumbre para darte probabilidades.</p><p><b>Fitness–fatiga (Banister).</b> Tu rendimiento = base + forma − fatiga, con la carga diaria del músculo como impulso (forma τ = 35 d, fatiga τ = 8 d). Lo ajusto a tus sesiones y simulo seguir igual frente a descargar ya.</p><p><b>Señales.</b> Volumen que sube sin que suba la fuerza, RIR cada vez más bajo, intensidad relativa más alta para el mismo 1RM, fatiga neuromuscular alta y semanas sin récord.</p><p>Programo la descarga si el ejercicio objetivo o la mitad de los principales la piden. Una descarga de 1 semana no resta hipertrofia (Coleman 2024) y es el momento de cambiar de variante si estás estancado.</p></details>`)}`;
  return { html, after: () => {
    const c = col();
    lifts.forEach((l, i) => {
      if (l.status === "datos" || !l.fit) return; const ws = l.ws; const f = l.ex === BANCA ? 2 * S.cfg.factor : 1;
      const labels = [...ws.map((p) => p.ini), ...[1, 2, 3, 4, 5, 6].map((k) => A.addDays(ws[ws.length - 1].ini, 7 * k))];
      const fitv = labels.map((_, k) => { const w = k - (ws.length - 1); return Math.exp(l.fit.a + l.fit.b * w + l.fit.c * w * w) * f; });
      chart("cPl" + i, { type: "line", data: { labels, datasets: [
        { data: [...ws.map((p) => (p.level ? p.level * f : null)), ...Array(6).fill(null)], borderColor: c.ink, borderWidth: 2.5, pointRadius: 3, pointBackgroundColor: c.ink, tension: 0.3, spanGaps: true },
        { data: fitv, borderColor: c.muted, borderWidth: 1.8, borderDash: [5, 5], pointRadius: 0, tension: 0.3 },
      ] }, options: { scales: { y: axY(" kg"), x: axX({ ticks: { maxTicksLimit: 4, callback(v) { return date(this.getLabelForValue(v)); } } }) }, plugins: { tooltip: { callbacks: { title: (it) => "Semana del " + date(it[0].label), label: (it) => (it.datasetIndex ? "Modelo " : "Nivel ") + fmt(it.raw, 1) + " kg" } } } } });
    });
  } };
}
on("dlCancel", async () => { await cancelDeload(); render(); toast("Descarga cancelada. Si sigue la tendencia, te la volveré a proponer."); });
on("dlNow", async () => { await saveCfg({ descargaManual: A.addDays(A.monday(hoy()), 7) }); render(); toast("<b>Descarga</b> la semana que viene."); });

// ── Curvas de fuerza y velocidad ──
function curveExList() {
  const set = new Set([...Object.keys(S.curvas || {}), ...Object.keys(S.vbt || {})]);
  const freq = {}; sets().forEach((s) => (freq[s.ex] = (freq[s.ex] || 0) + 1));
  return [...new Set([...set, ...Object.keys(freq)])].sort((a, b) => (set.has(b) - set.has(a)) || (a === BANCA ? -1 : b === BANCA ? 1 : (freq[b] || 0) - (freq[a] || 0)));
}
export function curvasTab() {
  const exs = curveExList(); if (!exs.length) return { html: section("", `<div class="card empty">Mide una serie con la cámara o marca dónde fallas para ver tu curva de fuerza.</div>`) };
  if (!S.tab.cex || !exs.includes(S.tab.cex)) S.tab.cex = exs[0];
  const ex = S.tab.cex; const a = curveOf(ex); const v = vbtOf(ex); const lv = lvOf(ex); const p = profile(ex, S.extra); const k = kf(ex);
  const mvt = (v && v.mvt) || p.mvt; const e1v = lv && mvt ? lv.e1rm(mvt) : null;
  const tot = a.ok ? Object.values(a.hist).reduce((s, x) => s + x, 0) || 1 : 1;
  const html = `<section class="section"><button class="card tap between" data-act="pickcex"><div style="min-width:0"><div class="label">Ejercicio</div><h3 style="margin-top:4px">${esc(ex)}</h3><div class="xs muted" style="margin-top:2px">${esc(p.label)} · cámara ${p.view === "lateral" ? "de lado" : "de frente"}</div></div><span class="dim">${ICON.chev}</span></button>
    <button class="btn block" data-act="camfree">${ICON.cam} Medir una serie con la cámara</button></section>
    <div class="cols2"><div>${section("Curva de fuerza", `<div class="card">${a.ok && a.cap ? `<div class="chart"><canvas id="cCv" aria-label="Curva de fuerza personal frente a la exigencia de la variante"></canvas></div><div class="legend" style="margin-top:6px"><span><i></i>Tu fuerza relativa</span><span><i class="d"></i>Exigencia de la variante</span><span><i class="a"></i>Zona donde fallas</span></div>` : ""}
      <div class="zones3">${["inferior", "media", "superior"].map((r) => `<div class="${a.ok && a.region === r ? "on" : ""}"><b>${a.ok ? Math.round(((a.hist || {})[r] || 0) / tot * 100) : 0} %</b><span>${REGION_LABEL[r]}</span></div>`).join("")}</div>
      <p class="sm" style="margin:12px 0 0;line-height:1.55">${esc(a.texto)}</p>
      <div class="field" style="margin-top:12px"><span>¿Dónde fallaste hoy? (sin cámara)</span><div class="seg"><button data-act="mfail" data-r="inferior" aria-pressed="false">Abajo</button><button data-act="mfail" data-r="media" aria-pressed="false">Medio</button><button data-act="mfail" data-r="superior" aria-pressed="false">Arriba</button></div></div>
      <p class="xs muted" style="margin:8px 0 0">${a.ok ? `${a.n} repeticiones medidas · ${a.manual} fallos marcados a mano.` : ""}</p></div>`)}
    ${a.ok && a.variantes.length ? section("Variantes para tu zona débil", `<div class="card">${a.variantes.map((x) => `<div class="var"><b>${esc(x.nombre)}</b><span>${esc(x.por)}</span></div>`).join("")}</div>`) : ""}</div>
    <div>${section("Velocidad (VBT)", `<div class="card">${lv ? `<div class="grid3"><div class="kpi"><span class="label">1RM por velocidad</span><b>${e1v ? fmt(e1v, 1) + " kg" : "—"}</b></div><div class="kpi"><span class="label">1RM Kalman</span><b>${k ? fmt(k.level, 1) + " kg" : "—"}</b></div><div class="kpi"><span class="label">Vel. al fallo</span><b>${mvt ? fmt(mvt, 2) + " m/s" : "—"}</b></div></div>
      <div class="chart sm"><canvas id="cLv" aria-label="Perfil carga–velocidad"></canvas></div><p class="xs muted" style="margin:8px 0 0;line-height:1.5">Cada punto es la mejor repetición de una serie. La recta es tu perfil carga–velocidad; donde cruza tu velocidad al fallo está tu 1RM. Error típico ±${fmt(lv.rmse, 2)} m/s.</p>`
      : `<p class="sm muted" style="margin:0;line-height:1.55">Mide al menos dos series con pesos distintos para ver tu perfil carga–velocidad y tu 1RM estimado por velocidad.</p>`}
      ${v ? `<p class="xs muted" style="margin:10px 0 0">${v.n} series medidas${v.vlFail ? ` · pérdida de velocidad al fallo ${Math.round(v.vlFail * 100)} %` : ""}.</p>` : ""}</div>`)}
    ${section("Cómo se mide", `<details class="tech card"><summary>Visión artificial sin imágenes</summary><p>La cámara solo sirve para que MediaPipe Pose (en tu móvil, sin internet) convierta tu cuerpo en 33 puntos 3D. No se muestra, guarda ni envía ninguna imagen: en pantalla ves una figura de líneas.</p><p>Con la gravedad del acelerómetro corrijo la inclinación del móvil para medir la velocidad vertical real del punto que mueve la carga (muñeca, cadera u hombros según el ejercicio). Cada repetición da recorrido, velocidad media concéntrica, pico y un perfil de velocidad por posición.</p><p>La velocidad con vídeo de móvil es válida para entrenar pero menos precisa que un encoder; por eso las decisiones usan sobre todo cambios relativos (pérdida de velocidad y de recorrido) y te aviso cuando la calidad de seguimiento baja.</p></details>`)}</div></div>`;
  return { html, after: () => {
    const c = col();
    if (a.ok && a.cap) {
      const lab = a.x.map((x) => Math.round(x * 100) + " %"); const zone = a.region; const zi = a.x.map((x) => (zone === "inferior" ? x < 1 / 3 : zone === "media" ? x >= 1 / 3 && x < 2 / 3 : x >= 2 / 3));
      chart("cCv", { type: "line", data: { labels: lab, datasets: [
        { data: a.cap, borderColor: c.ink, borderWidth: 2.5, tension: 0.4, pointRadius: 0, fill: false },
        { data: a.demanda, borderColor: c.muted, borderWidth: 1.8, borderDash: [6, 5], tension: 0.4, pointRadius: 0 },
        { data: a.cap.map((v2, i) => (zi[i] ? 1.08 : null)), borderColor: "transparent", backgroundColor: `rgba(${c.rgb},0.14)`, fill: "origin", pointRadius: 0, spanGaps: false },
      ] }, options: { scales: { y: axY("", { min: 0, max: 1.1, ticks: { callback: (x) => Math.round(x * 100) + "%" } }), x: axX({ title: { display: true, text: "Recorrido concéntrico", color: c.muted } }) }, plugins: { tooltip: { filter: (i) => i.datasetIndex < 2 } } } });
    }
    if (lv && v) {
      const pts = v.lv.map((q) => ({ x: q.kg, y: q.v })); const xs = pts.map((q) => q.x); const lo = Math.min(...xs) * 0.9, hi = Math.max(e1v || 0, ...xs) * 1.02;
      chart("cLv", { type: "scatter", data: { datasets: [
        { data: pts, backgroundColor: c.ink, pointRadius: 4 },
        { type: "line", data: [{ x: lo, y: lv.at(lo) }, { x: hi, y: lv.at(hi) }], borderColor: c.muted, borderDash: [6, 5], borderWidth: 1.8, pointRadius: 0 },
        ...(mvt ? [{ type: "line", data: [{ x: lo, y: mvt }, { x: hi, y: mvt }], borderColor: c.red, borderWidth: 1.5, pointRadius: 0 }] : []),
      ] }, options: { scales: { x: { type: "linear", grid: { display: false }, ticks: { callback: (x) => fmt(x, 0) + " kg" } }, y: axY(" m/s", { min: 0 }) }, plugins: { tooltip: { callbacks: { label: (i) => `${fmt(i.raw.x, 1)} kg · ${fmt(i.raw.y, 2)} m/s` } } } } });
    }
  } };
}
on("pickcex", () => {
  const exs = curveExList();
  openSheet(`<div class="shead"><h2>Ejercicio</h2><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div><div class="pick">${exs.map((e) => `<button data-e="${esc(e)}" aria-selected="${e === S.tab.cex}"><span class="nm">${esc(e)}</span><span class="xs muted">${(S.curvas || {})[e] ? "curva" : ""}${(S.vbt || {})[e] ? " · VBT" : ""}</span><span class="mt">${esc(profile(e, S.extra).label)}</span></button>`).join("")}</div>`,
    { onOpen: (sh) => sh.addEventListener("click", (ev) => { const b = ev.target.closest("[data-e]"); if (!b) return; S.tab.cex = b.dataset.e; closeSheet(); render(); }) });
});
on("mfail", async (el) => { await recordVision(S.tab.cex, null, 0, null, el.dataset.r); render(); toast(`Anotado: fallo ${REGION_DONDE[el.dataset.r]}.`); });
on("camfree", () => openCamera({ ex: S.tab.cex, standalone: true, onDone: async (res, kgUsed) => { if (res && res.reps.length) { await recordVision(S.tab.cex, res, kgUsed || 0, null); render(); } } }));
