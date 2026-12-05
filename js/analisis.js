// Análisis: progreso (fuerza, volumen, cuerpo), recuperación (fatiga por tejido y mesetas), técnica (curvas y velocidad) e historial.
import { BANCA, GRUPOS, VOL, MEDIDAS, FFMI_TBL, FFMI_LIMITS } from "./data.js";
import * as A from "./algo.js";
import { db } from "./db.js";
import { S, hoy, sets, kf, days, view, on, render, appbar, section, load, barra, info, saveCfg } from "./core.js";
import { $, $$, esc, fmt, kg, kgn, sign, date, openSheet, closeSheet, confirmSheet, toast, chart, line, grad, axY, axX, col, ICON } from "./ui.js";
import { fatigaTab, mesetaTab, curvasTab } from "./ciencia.js";
import { syncDot } from "./hoy.js";
import { loadWeeks, loadReading } from "./science/load.js";

// Cuatro secciones claras: Progreso (fuerza, volumen y cuerpo), Recuperación (fatiga por tejido y mesetas),
// Técnica (curvas de fuerza y velocidad con la cámara) e Historial. Las rutas antiguas siguen funcionando.
const TABS = [["progreso", "Progreso"], ["recuperacion", "Recuperación"], ["tecnica", "Técnica"], ["historial", "Historial"]];
const OLD = { fatiga: "recuperacion", meseta: "recuperacion", curvas: "tecnica", fuerza: "progreso", volumen: "progreso", cuerpo: "progreso" };
const PG = [["fuerza", "Fuerza"], ["volumen", "Volumen"], ["cuerpo", "Cuerpo"]];
const PER = { "3M": 92, "6M": 183, "1A": 366, Todo: 99999 };
const merge = (...bs) => ({ html: bs.map((x) => x.html).join(""), after: () => bs.forEach((x) => x.after && x.after()) });
view("analisis", () => {
  let t = S.sub; if (OLD[t]) { if (OLD[t] === "progreso") S.tab.pg = t; S.tab.anchor = t; t = OLD[t]; }
  t = TABS.some(([k]) => k === t) ? t : S.tab.prog && TABS.some(([k]) => k === S.tab.prog) ? S.tab.prog : "progreso"; S.tab.prog = t;
  let body;
  if (t === "progreso") { const pg = PG.some(([k]) => k === S.tab.pg) ? S.tab.pg : "fuerza"; const inner = { fuerza, volumen, cuerpo }[pg](); body = { html: `<div class="seg" style="margin-top:12px" role="group" aria-label="Progreso">${PG.map(([k, v]) => `<button data-act="pgtab" data-t="${k}" aria-pressed="${k === pg}">${v}</button>`).join("")}</div>${inner.html}`, after: inner.after }; }
  else if (t === "recuperacion") { const f = fatigaTab(), m = mesetaTab(); body = merge(cargaCard(), f, { html: `<div id="aMeseta" class="sec-break"><h2>Predictor de mesetas</h2></div>` }, m); }
  else if (t === "tecnica") body = curvasTab();
  else body = historial();
  const anchor = S.tab.anchor; S.tab.anchor = null;
  return { html: `${appbar("Análisis", { progreso: "Cómo avanzas", recuperacion: "Cómo te recuperas y cuándo descargar", tecnica: "Dónde frenas y a qué velocidad", historial: "Tus entrenos" }[t], { actions: syncDot() })}<div class="tabs" role="tablist" aria-label="Secciones de análisis">${TABS.map(([k, v]) => `<button role="tab" data-act="gtab" data-t="${k}" aria-selected="${k === t}">${v}</button>`).join("")}</div>${body.html}`,
    after: () => { body.after && body.after(); if (anchor === "meseta") { const e = document.getElementById("aMeseta"); if (e) e.scrollIntoView({ block: "start" }); } } };
});
on("pgtab", (el) => { S.tab.pg = el.dataset.t; render(); });
// Carga de la semana con el método sRPE (RPE de la sesión × minutos), monotonía y strain (Foster).
function cargaCard() {
  const ws = loadWeeks(S.sesiones, hoy(), 8); const rd = loadReading(ws); const c = rd.cur;
  if (!ws.some((w) => w.total > 0)) return { html: "" };
  const html = section("Carga de entrenamiento", `<div class="card"><div class="between" style="align-items:flex-end"><div><div class="label">Esta semana</div><div class="mid" style="margin-top:4px">${fmt(c.total, 0)}<span class="unit">UA</span></div></div>
      <div class="xs muted" style="text-align:right;line-height:1.5">${rd.base ? `Habitual ${fmt(rd.base, 0)} UA` : ""}<br>Monotonía ${c.total ? fmt(Math.min(c.monotonia, 9.9), 1) : "—"} · strain ${c.total ? fmt(c.strain, 0) : "—"}</div></div>
    <div class="chart sm" style="height:120px"><canvas id="cLoad" aria-label="Carga semanal de las últimas 8 semanas"></canvas></div>
    <p class="sm" style="margin:10px 0 0;line-height:1.5">${esc(rd.texto)}</p>
    <p class="xs muted" style="margin:6px 0 0;line-height:1.5">Carga = RPE de la sesión × minutos (método sRPE de Foster). Monotonía = media diaria ÷ variación entre días: por encima de 2, con carga alta, sube el riesgo de sobrecarga.</p></div>`);
  const after = () => { const k = col(); chart("cLoad", { type: "bar", data: { labels: ws.map((w) => w.ini), datasets: [{ data: ws.map((w) => Math.round(w.total)), backgroundColor: ws.map((w, i) => (i === ws.length - 1 ? k.ink : `rgba(${k.inkRgb},0.25)`)), borderRadius: 8, borderSkipped: false }] }, options: { plugins: { tooltip: { callbacks: { title: (it) => "Semana del " + date(it[0].label), label: (i) => fmt(i.raw, 0) + " UA" } } }, scales: { x: { display: false }, y: { display: false, beginAtZero: true } } } }); };
  return { html, after };
}
on("gtab", (el) => { S.tab.prog = el.dataset.t; S.sub = null; history.replaceState(null, "", "#analisis/" + el.dataset.t); render(); });
on("per", (el) => { S.tab.per = el.dataset.p; render(); });
const perChips = () => { const p = S.tab.per || "6M"; return `<div class="seg" style="margin-top:10px">${Object.keys(PER).map((k) => `<button data-act="per" data-p="${k}" aria-pressed="${k === p}">${k}</button>`).join("")}</div>`; };
const desde = () => A.addDays(hoy(), -PER[S.tab.per || "6M"]);

// ── Fuerza ──
function exList() { const c = {}; sets().forEach((s) => (c[s.ex] = (c[s.ex] || 0) + 1)); return Object.keys(c).sort((a, b) => (a === BANCA ? -1 : b === BANCA ? 1 : c[b] - c[a])); }
function fuerza() {
  const exs = exList();
  if (!exs.length) return { html: `<section class="section"><div class="card empty">Aquí verás tu fuerza estimada, récords y si te estancas en cuanto guardes tu primer entreno.</div></section>` };
  if (!S.tab.ex || !exs.includes(S.tab.ex)) S.tab.ex = exs[0];
  const ex = S.tab.ex; const k = kf(ex); const pl = A.plateau(ex, sets(), hoy(), S.extra); const isB = ex === BANCA;
  const mine = sets().filter((s) => s.ex === ex); const obs = A.sessionObs(ex, sets()).reverse();
  const bestAt = (r) => Math.max(0, ...mine.filter((s) => s.reps >= r).map((s) => s.kg));
  const recs = [1, 3, 5, 8, 10, 12, 15].map((r) => [r, bestAt(r)]).filter((x, i, a) => x[1] > 0 && (!a[i + 1] || a[i + 1][1] !== x[1])).slice(-6);
  const wkPct = k ? (k.trend / k.level) * 100 : 0;
  const pill = { sube: ["Progresando", ""], estancado: ["Estancado", ""], baja: ["Retrocede", ""], datos: ["Pocos datos", "grey"] }[pl.status];
  const html = `<section class="section"><button class="card tap between" data-act="pickex"><div style="min-width:0"><div class="label">Ejercicio</div><h3 style="margin-top:4px">${esc(ex)}</h3></div><span class="dim">${ICON.chev}</span></button>
    <div class="card"><div class="between" style="align-items:flex-start"><div><div class="label">1RM estimado${isB ? " · barra" : ""}</div><div class="xl" style="margin-top:8px">${fmt(isB ? barra(k.level) : k.level, 1)}<span class="unit">kg</span></div>
      <div class="muted sm" style="margin-top:6px">±${fmt(1.64 * (isB ? barra(k.sd) : k.sd), 1)} kg · <span class="${wkPct > 0 ? "accent b" : ""}">${sign(wkPct, 2, " %/sem")}</span>${isB ? ` · mancuerna ${fmt(k.level, 1)} kg` : ""}</div></div>
      <span class="pill ${pill[1]}">${pill[0]}</span></div>
      ${perChips()}<div class="chart"><canvas id="cEx" aria-label="Evolución del 1RM estimado"></canvas></div>
      <p class="xs muted" style="margin:8px 0 0;line-height:1.5">Puntos: el 1RM que sale de cada sesión. Línea: lo que el filtro cree que es tu fuerza real, quitando el ruido del día a día. Banda: margen de error.</p></div>
    ${pl.status !== "sube" ? `<div class="note"><b>${esc(pl.text)}</b>${(pl.tips || []).map((t) => `<br>· ${esc(t)}`).join("")}</div>` : `<div class="note">${esc(pl.text)}</div>`}</section>
    ${recs.length ? section("Mejores pesos por repeticiones", `<div class="grid3">${recs.map(([r, v]) => `<div class="card kpi" style="padding:12px 14px"><span class="label">${r === 1 ? "1 rep" : "≥ " + r + " reps"}</span><span class="mid">${kgn(v)}<span class="unit">kg</span></span></div>`).join("")}</div>`) : ""}
    ${section("Últimas sesiones", `<div class="listg">${obs.slice(0, 6).map((o) => { const ss = mine.filter((s) => s.fecha === o.fecha); return `<div class="li"><span class="t">${ss.map((s) => `${kgn(s.kg)}×${s.reps}`).join(" · ")}<small>${esc(date(o.fecha, { weekday: "short", day: "numeric", month: "short" }))} · RIR ${ss.map((s) => s.rir).join("/")}</small></span><span class="tr num">${fmt(o.z, 1)} kg</span></div>`; }).join("")}</div>`)}`;
  // (la fuerza por velocidad está en la pestaña «Curvas y velocidad»)
  const after = () => {
    const c = col(); const f = isB ? 2 * S.cfg.factor : 1; const ser = k.series.filter((s) => s.fecha >= desde());
    const labels = ser.map((s) => s.fecha);
    chart("cEx", { type: "line", data: { labels, datasets: [
      line(ser.map((s) => (s.level + 1.64 * s.sd) * f), { borderWidth: 0, fill: "+1", backgroundColor: `rgba(${c.inkRgb},0.1)`, glow: null, halo: false }),
      line(ser.map((s) => (s.level - 1.64 * s.sd) * f), { borderWidth: 0, glow: null, halo: false }),
      line(ser.map((s) => s.z * f), { showLine: false, pointRadius: 3.5, pointBackgroundColor: `rgba(${c.inkRgb},0.35)`, pointBorderWidth: 0, glow: null, halo: false }),
      line(ser.map((s) => s.level * f)),
    ] }, options: { interaction: { mode: "index", intersect: false }, scales: { y: axY(" kg"), x: axX({ ticks: { maxTicksLimit: 5, maxRotation: 0, callback(v) { return date(this.getLabelForValue(v)); } } }) },
      plugins: { tooltip: { filter: (i) => i.datasetIndex >= 2, callbacks: { title: (it) => date(it[0].label, { day: "numeric", month: "short", year: "2-digit" }), label: (i) => (i.datasetIndex === 3 ? "Estimado " : "Sesión ") + fmt(i.raw, 1) + " kg" } } } } });
  };
  return { html, after };
}
on("pickex", () => {
  const exs = exList();
  openSheet(`<div class="shead"><h2>Ejercicio</h2><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div><div class="pick">${exs.map((e) => { const k = kf(e); return `<button data-e="${esc(e)}" aria-selected="${e === S.tab.ex}"><span class="nm">${esc(e)}</span><span class="num muted sm">${k ? fmt(k.level, 1) + " kg" : ""}</span><span class="mt">${esc((info(e) || [])[1] || "")}</span></button>`; }).join("")}</div>`,
    { onOpen: (sh) => sh.addEventListener("click", (ev) => { const b = ev.target.closest("[data-e]"); if (!b) return; S.tab.ex = b.dataset.e; closeSheet(); render(); }) });
});

// ── Volumen ──
function volumen() {
  if (!sets().length) return { html: `<section class="section"><div class="card empty">Tu volumen semanal aparecerá aquí al guardar entrenos.</div></section>` };
  const lunes = A.monday(hoy()); const weeks = Array.from({ length: 10 }, (_, i) => A.addDays(lunes, -7 * (9 - i)));
  const perWeek = weeks.map((w) => sets().filter((s) => s.fecha >= w && s.fecha <= A.addDays(w, 6) && s.rir <= 4).length);
  const ini = A.addDays(lunes, -28); const avg = A.muscleSets(sets(), ini, A.addDays(lunes, -1), S.extra);
  const n4 = Math.max(1, Math.min(4, Math.ceil(A.daysBetween(sets()[0].fecha, lunes) / 7)));
  const groups = GRUPOS.filter((g) => avg[g] > 0); const max = Math.max(26, ...groups.map((g) => avg[g] / n4));
  const ton = weeks.map((w) => sets().filter((s) => s.fecha >= w && s.fecha <= A.addDays(w, 6)).reduce((a, s) => a + s.vol, 0) / 1000);
  const html = `${section("Series duras por semana", `<div class="card"><div class="between"><div><div class="big">${perWeek[9]}</div><div class="muted xs" style="margin-top:4px">esta semana · media ${fmt(perWeek.slice(5, 9).reduce((a, b) => a + b, 0) / 4, 0)} las 4 anteriores</div></div><div style="text-align:right"><div class="mid">${fmt(ton[9], 1)}<span class="unit">t</span></div><div class="muted xs">tonelaje</div></div></div><div class="chart sm"><canvas id="cWk"></canvas></div></div>`)}
    ${section("Media semanal por músculo", `<div class="card"><div class="bars">${groups.map((g) => { const n = avg[g] / n4; const z = A.volZone(n); return `<div class="b"><span>${esc(g)}</span><div class="tr"><div class="zone" style="left:${(VOL.min / max) * 100}%;width:${((VOL.max - VOL.min) / max) * 100}%"></div><i class="${z === "bajo" ? "lo" : z === "alto" ? "hi" : ""}" style="width:${Math.min(100, (n / max) * 100)}%"></i></div><span class="n">${fmt(n, n % 1 ? 1 : 0)}</span></div>`; }).join("")}</div>
      <p class="xs muted" style="margin:12px 0 0;line-height:1.5">Últimas ${n4} semanas completas. Las series de músculos secundarios cuentan como media. Zona sombreada: rango efectivo (${VOL.min}–${VOL.max} series). Gris claro: por debajo; rojo: por encima.</p></div>`)}`;
  const after = () => chart("cWk", { type: "bar", data: { labels: weeks, datasets: [{ data: perWeek, backgroundColor: perWeek.map((_, i) => (i === 9 ? col().ink : `rgba(${col().inkRgb},0.25)`)), borderRadius: 8, borderSkipped: false, maxBarThickness: 26 }] },
    options: { scales: { y: axY("", { beginAtZero: true }), x: axX({ ticks: { callback(v) { return date(this.getLabelForValue(v)); }, maxTicksLimit: 5, maxRotation: 0 } }) }, plugins: { tooltip: { callbacks: { title: (it) => "Semana del " + date(it[0].label), label: (i) => i.raw + " series" } } } } });
  return { html, after };
}

// ── Cuerpo ──
function cuerpo() {
  const tr = A.weightTrend(S.cuerpo); const rate = A.weightRate(tr); const last = [...S.cuerpo].reverse();
  const lastV = (k) => (last.find((c) => c[k] != null && c[k] !== "") || {})[k];
  const firstV = (k) => (S.cuerpo.find((c) => c.fecha >= desde() && c[k] != null && c[k] !== "") || {})[k];
  const peso = tr.length ? tr[tr.length - 1].trend : null; const grasa = lastV("grasa"); const ff = A.ffmi(peso, grasa, S.cfg.altura);
  const lvl = ff ? FFMI_LIMITS.findIndex((x, i) => ff >= x && ff < FFMI_LIMITS[i + 1]) : -1;
  const html = `<section class="section"><button class="btn block" data-act="addbody">${ICON.plus} Registrar peso o medidas</button></section>
    ${tr.length ? section("Peso", `<div class="card"><div class="between" style="align-items:flex-start"><div><div class="xl">${fmt(peso, 1)}<span class="unit">kg</span></div><div class="muted sm" style="margin-top:6px">tendencia · último pesaje ${fmt(tr[tr.length - 1].peso, 1)} kg</div></div>${rate ? `<span class="pill">${sign(rate.kgWk, 2, " kg/sem")}</span>` : ""}</div>
      ${perChips()}<div class="chart"><canvas id="cW"></canvas></div>${rate ? `<div class="note" style="margin-top:10px">${esc(rate.advice)}</div>` : ""}</div>`) : `<section class="section"><div class="card empty">Pésate 2-3 veces por semana, en ayunas. La app calcula tu tendencia real y si ganas al ritmo adecuado.</div></section>`}
    ${ff ? section("Índice de masa libre de grasa", `<div class="card"><div class="between"><div class="big">${fmt(ff, 1)}</div><span class="pill">${esc(FFMI_TBL[lvl] ? FFMI_TBL[lvl][1] : "")}</span></div><div class="scale"><span class="mk" style="left:${A.clamp(((ff - 16) / 12) * 100, 2, 98)}%">${fmt(ff, 1)}</span></div><div class="between xs dim"><span>16</span><span>20</span><span>24</span><span>28</span></div>
      <p class="xs muted" style="margin:10px 0 0;line-height:1.5">Con ${fmt(grasa, 1)} % de grasa y ${fmt(S.cfg.altura, 2)} m. Mide el músculo que tienes para tu altura, normalizado a 1,80 m.</p></div>`) : ""}
    ${MEDIDAS.some(([k]) => lastV(k)) ? section("Medidas", `<div class="grid3">${MEDIDAS.filter(([k]) => lastV(k)).map(([k, n]) => { const d = firstV(k) != null ? lastV(k) - firstV(k) : null; return `<div class="card kpi" style="padding:12px 14px"><span class="label">${esc(n)}</span><span class="mid">${fmt(lastV(k), 1)}<span class="unit">cm</span></span>${d ? `<span class="xs ${(k === "abdomen" ? d < 0 : d > 0) ? "accent b" : "muted"}">${sign(d, 1, " cm")}</span>` : ""}</div>`; }).join("")}</div>`) : ""}`;
  const after = () => {
    if (!tr.length) return; const ser = tr.filter((t) => t.fecha >= desde()); const c = col();
    chart("cW", { type: "line", data: { labels: ser.map((t) => t.fecha), datasets: [
      line(ser.map((t) => t.peso), { showLine: false, pointRadius: 3, pointBackgroundColor: `rgba(${c.inkRgb},0.3)`, pointBorderWidth: 0, glow: null, halo: false }),
      line(ser.map((t) => t.trend), { fill: true, backgroundColor: grad(0.18) }),
    ] }, options: { interaction: { mode: "index", intersect: false }, scales: { y: axY(" kg"), x: axX({ ticks: { callback(v) { return date(this.getLabelForValue(v)); }, maxTicksLimit: 5, maxRotation: 0 } }) },
      plugins: { tooltip: { callbacks: { title: (it) => date(it[0].label, { day: "numeric", month: "short" }), label: (i) => (i.datasetIndex ? "Tendencia " : "Pesaje ") + fmt(i.raw, 1) + " kg" } } } } });
  };
  return { html, after };
}
on("addbody", () => {
  const f0 = hoy(); const prev = S.cuerpo.find((c) => c.fecha === f0) || {};
  const inp = (k, n, u, step = "0.1") => `<label class="field"><span>${n} (${u})</span><input class="in" data-k="${k}" type="number" inputmode="decimal" step="${step}" value="${prev[k] ?? ""}"></label>`;
  openSheet(`<div class="shead"><h2>Cuerpo</h2><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div>
    <div class="stack" style="margin-top:14px"><label class="field"><span>Fecha</span><input class="in" id="bF" type="date" value="${f0}"></label>
    <div class="grid2">${inp("peso", "Peso", "kg")}${inp("grasa", "Grasa", "%")}</div>
    <label class="field"><span>Peso objetivo (kg, opcional)</span><input class="in" id="bObj" type="number" inputmode="decimal" step="0.5" value="${S.cfg.pesoObjetivo || ""}"></label>
    <details class="tech"><summary>Medidas (opcional)</summary><div class="grid2" style="margin-top:10px">${MEDIDAS.map(([k, n]) => inp(k, n, "cm")).join("")}${inp("musculo", "Músculo", "kg")}</div></details>
    <button class="btn block" id="bOk">Guardar</button></div>`, { onOpen: (sh) => sh.addEventListener("click", async (e) => {
    if (e.target.id !== "bOk") return;
    const fecha = $("#bF", sh).value || f0; const rec = { ...(S.cuerpo.find((c) => c.fecha === fecha) || {}), fecha };
    $$("[data-k]", sh).forEach((i) => { if (i.value !== "") rec[i.dataset.k] = Number(i.value); });
    delete rec.demo; const po = Number($("#bObj", sh).value) || null; if (po !== (S.cfg.pesoObjetivo || null)) await saveCfg({ pesoObjetivo: po });
    if (Object.keys(rec).length < 2) { if (po !== null) { closeSheet(); render(); return toast("Objetivo guardado."); } return toast("Escribe al menos un dato."); }
    await db.put("cuerpo", rec); await load(); closeSheet(); render(); toast("Guardado.");
  }) });
});

// ── Historial y asistencia ──
function historial() {
  const ses = [...S.sesiones].reverse(); const fechas = [...new Set(S.sesiones.map((s) => s.fecha))].sort();
  if (!ses.length) return { html: `<section class="section"><div class="card empty">Tus entrenos guardados aparecerán aquí.</div></section>` };
  const d8 = A.addDays(hoy(), -55); const plan8 = A.plannedDays(d8, hoy(), S.cfg); const done8 = fechas.filter((f) => f >= d8).length;
  const st = A.streaks(fechas, S.cfg, hoy()); const mes = hoy().slice(0, 7); const nMes = fechas.filter((f) => f.startsWith(mes)).length;
  const set = new Set(fechas); const prd = new Set(S.sesiones.filter((s) => s.prs).map((s) => s.fecha)); const plan = new Set(S.cfg.dias || []);
  const start = A.addDays(A.monday(hoy()), -7 * 19); const cells = [];
  for (let d = start; d <= A.addDays(A.monday(hoy()), 6); d = A.addDays(d, 1)) cells.push(`<i class="${d === hoy() ? "l4 " : ""}${set.has(d) ? (prd.has(d) ? "l3" : "l2") : d < hoy() && plan.has(A.dow(d)) && (!S.cfg.inicio || d >= S.cfg.inicio) ? "l1" : ""}" title="${d}"></i>`);
  let curM = ""; const list = ses.slice(0, 40).map((s) => { const m = s.fecha.slice(0, 7); const h = m !== curM ? `<div class="label" style="padding:14px 4px 6px">${esc(date(s.fecha, { month: "long", year: "numeric" }))}</div>` : ""; curM = m;
    const n = s.sets.reduce((a, x) => a + x.series.length, 0);
    return `${h}<button class="card tap between" data-act="ses" data-id="${esc(s.id)}" style="padding:12px 14px;margin-bottom:8px"><div style="min-width:0"><b class="sm">${esc(s.dia)}</b><div class="xs muted" style="margin-top:3px">${esc(date(s.fecha, { weekday: "short", day: "numeric" }))} · ${n} series · ${fmt((s.vol || 0) / 1000, 1)} t${s.duracion ? " · " + s.duracion + " min" : ""}${s.deload ? " · descarga" : ""}${s.demo ? " · ejemplo" : ""}</div></div>${s.prs ? `<span class="pill">${s.prs} PR</span>` : `<span class="dim">${ICON.chev}</span>`}</button>`; }).join("");
  const html = `<section class="section"><div class="grid3"><div class="card kpi" style="padding:12px 14px"><span class="label">Este mes</span><span class="mid">${nMes}</span></div><div class="card kpi" style="padding:12px 14px"><span class="label">Asistencia</span><span class="mid">${plan8 ? Math.min(100, Math.round((done8 / plan8) * 100)) : 0}<span class="unit">%</span></span></div><div class="card kpi" style="padding:12px 14px"><span class="label">Racha</span><span class="mid">${st.cur}<span class="unit">sem</span></span></div></div>
    <div class="card"><div class="heat" aria-label="Calendario de entrenos de las últimas 20 semanas">${cells.join("")}</div>
      <div class="row wrap xs muted" style="gap:12px;margin-top:10px"><span class="row" style="gap:5px"><i style="width:11px;height:11px;border-radius:3px;background:var(--dim)"></i>Entreno</span><span class="row" style="gap:5px"><i style="width:11px;height:11px;border-radius:3px;background:var(--fill)"></i>Con récord</span><span class="row" style="gap:5px"><i style="width:11px;height:11px;border-radius:3px;background:var(--card-3)"></i>Previsto sin hacer</span><span class="row" style="gap:5px"><i style="width:11px;height:11px;border-radius:3px;box-shadow:inset 0 0 0 2px var(--accent)"></i>Hoy</span></div>
      <p class="xs muted" style="margin:8px 0 0">Asistencia de las últimas 8 semanas · mejor racha ${st.best} semanas cumpliendo ${S.cfg.dps} días.</p></div></section>
    <section class="section" style="gap:0">${list}</section>`;
  return { html };
}
on("ses", (el) => {
  const s = S.sesiones.find((x) => x.id === el.dataset.id); if (!s) return;
  openSheet(`<div class="shead"><div><h2>${esc(s.dia)}</h2><p class="muted sm" style="margin:4px 0 0">${esc(date(s.fecha, { weekday: "long", day: "numeric", month: "long" }))}${s.duracion ? " · " + s.duracion + " min" : ""}</p></div><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div>
    <div class="stack" style="margin-top:14px">${s.sets.map((x) => `<div class="card" style="padding:12px 14px"><b class="sm">${esc(x.ex)}</b><div class="row wrap" style="gap:6px;margin-top:8px">${x.series.map((y) => `<span class="pill grey num">${kgn(y.kg)} × ${y.reps}${y.rir != null ? ` · ${y.rir}` : ""}</span>`).join("")}</div></div>`).join("")}
    <p class="xs muted" style="margin:0">Formato: kg por mancuerna × reps · reps en reserva.</p>
    <button class="btn ghost block" id="sDel">${ICON.trash} Borrar sesión</button></div>`, { onOpen: (sh) => $("#sDel", sh).addEventListener("click", () => confirmSheet("¿Borrar esta sesión?", "Se elimina de tu historial y se recalculan tus estimaciones. No se puede deshacer.", "Borrar", async () => { await db.del("sesiones", s.id); await load(); render(); toast("Sesión borrada."); }, true)) });
});
