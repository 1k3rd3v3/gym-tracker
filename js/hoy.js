// Hoy: panel principal (entreno del día, asistencia, volumen, fatiga por tejido, meseta y objetivo).
import { TEMPLATES, DEFAULT_CFG, BANCA, GRUPOS } from "./data.js";
import * as A from "./algo.js";
import { db } from "./db.js";
import { makeDemo, demoVision } from "./demo.js";
import { S, hoy, sets, kf, meso, days, view, on, go, render, appbar, hasDemo, barra, load, kcache, info } from "./core.js";
import { $, $$, esc, fmt, kg, kgn, sign, date, openSheet, closeSheet, toast, ring, ICON, chart, col } from "./ui.js";
import { adjustRows, fatigue, fatigueTop, plateau, recoveryHours, sessionReadiness, scheduleDeload } from "./engine.js";
import { JOINT_LABEL } from "./science/profiles.js";
import * as Sync from "./sync.js";
const dec = (x, d) => Number(x).toFixed(d).replace(".", ",");

export function todayPlan(dayIdx) {
  const ds = days(); const m = meso();
  if (dayIdx == null || dayIdx >= ds.length) dayIdx = A.nextDayIndex(ds, S.sesiones);
  const day = ds[dayIdx];
  const base = (day.rows || []).map((r) => A.prescribe(r, { sets: sets(), hoy: hoy(), cfg: S.cfg, extra: S.extra, meso: m, kcache: kcache() }));
  const pres = adjustRows(base);
  const ajustes = pres.reduce((a, p) => a + (p.ajustes || []).length, 0);
  return { ds, day, dayIdx, pres, meso: m, ajustes, mins: Math.round(pres.reduce((a, p) => a + p.series * (p.rest + 40), 0) / 60) };
}
const short = (n) => String(n).split(" · ")[0];
const kfmt = (x) => (x >= 10000 ? fmt(x / 1000, 1) + "k" : fmt(x, 0));
const pctDelta = (a, b) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);
const deltaHtml = (d) => (d == null ? "" : `<span class="d ${d > 0 ? "up" : d < 0 ? "down" : ""}">${d > 0 ? "+" : d < 0 ? "−" : "+"}${Math.abs(d)}%</span>`);
export const syncDot = () => { if (!Sync.configured()) return ""; const c = Sync.getCfg(); const st = c.estado || {}; const cls = st.fase === "sync" ? "run" : c.error ? "err" : c.ultima ? "ok" : ""; return `<button class="icon-btn" data-go="perfil/sync" aria-label="Sincronización: ${c.error ? "error" : c.ultima ? "al día" : "pendiente"}" title="Sincronización"><span class="syncdot ${cls}"></span></button>`; };

view("hoy", () => {
  if (!S.cfg.inicio) return welcome();
  const tp = todayPlan(S.dayIdx); S.dayIdx = tp.dayIdx; const m = tp.meso;
  const H = hoy(); const d30 = A.addDays(H, -29), d60 = A.addDays(H, -59);
  const fechas = new Set(S.sesiones.map((s) => s.fecha));
  const ses30 = S.sesiones.filter((s) => s.fecha >= d30), sesPrev = S.sesiones.filter((s) => s.fecha >= d60 && s.fecha < d30);
  const st30 = sets().filter((s) => s.fecha >= d30 && s.rir <= 4), stPrev = sets().filter((s) => s.fecha >= d60 && s.fecha < d30 && s.rir <= 4);
  const vol30 = st30.reduce((a, s) => a + s.vol, 0), volPrev = stPrev.reduce((a, s) => a + s.vol, 0);
  // 30 días
  const plan = new Set(S.cfg.dias || []);
  const cells = Array.from({ length: 30 }, (_, i) => { const d = A.addDays(H, i - 29); const on = fechas.has(d); const cls = on ? "on" : plan.has(A.dow(d)) && d < H ? "plan" : ""; return `<i class="${cls}${d === H ? " today" : ""}" title="${esc(date(d, { weekday: "short", day: "numeric", month: "short" }))}${on ? " · entrenado" : cls === "plan" ? " · previsto sin hacer" : ""}"></i>`; }).join("");
  // Semana actual: reps por día
  const lunes = A.monday(H); const wk = [0, 1, 2, 3, 4, 5, 6].map((i) => { const d = A.addDays(lunes, i); return { d, reps: sets().filter((s) => s.fecha === d).reduce((a, s) => a + s.reps, 0) }; });
  const repsW = wk.reduce((a, x) => a + x.reps, 0); const repsPrevW = sets().filter((s) => s.fecha >= A.addDays(lunes, -7) && s.fecha < A.addDays(lunes, -7 + Math.max(1, A.dow(H)))).reduce((a, s) => a + s.reps, 0);
  const maxR = Math.max(1, ...wk.map((x) => x.reps));
  // Volumen 8 semanas
  const weeks = Array.from({ length: 8 }, (_, i) => { const ini = A.addDays(lunes, -7 * (7 - i)); const fin = A.addDays(ini, 6); return sets().filter((s) => s.fecha >= ini && s.fecha <= fin).reduce((a, s) => a + s.vol, 0); });
  // Fatiga y meseta
  const f = fatigue(); const top = fatigueTop(f); const readiness = sessionReadiness(tp.pres);
  const tm = top.musc[0] || ["—", 0], tj = top.joint[0] || ["—", 0];
  const acwr = Object.entries(f.acwr).filter(([, r]) => r != null && r >= 1.5).sort((a, b) => b[1] - a[1])[0];
  const pl = plateau(); const main = pl.lifts.find((l) => l.ex === BANCA && l.status !== "datos") || pl.lifts.find((l) => l.status !== "datos");
  const dl = S.meta.descargaPrevista && S.meta.descargaPrevista.lunes >= A.monday(H) && S.meta.descargaCancelada !== S.meta.descargaPrevista.lunes ? S.meta.descargaPrevista : null;
  // Peso y objetivo
  const tr = A.weightTrend(S.cuerpo); const rate = A.weightRate(tr); const peso = tr.length ? tr[tr.length - 1].trend : null; const pObj = Number(S.cfg.pesoObjetivo) || null;
  const k = kf(BANCA); const cur = k ? barra(k.level) : null; const goal = S.cfg.objetivoBarra;
  const draft = S.draft;
  const meter = (v) => `<div class="meter" role="img" aria-label="${v} %"><i class="${v >= 75 ? "hi" : ""}" style="width:${Math.min(100, v)}%"></i><span class="tk" style="left:50%"></span><span class="tk" style="left:75%"></span></div>`;
  const todayCard = draft ? `<button class="card today tap c7" data-act="train" aria-label="Continuar entreno en curso">
      <div class="label">${Date.now() - draft.inicio < 3 * 3600e3 ? `Entreno en curso · ${Math.round((Date.now() - draft.inicio) / 60000)} min` : `Entreno sin terminar · ${esc(date(draft.fecha, { weekday: "long", day: "numeric", month: "short" }))}`}</div>
      <div class="dash-title">${esc(short(draft.dia))}</div>
      <div class="meta"><span class="pill">${ICON.layers} ${draft.ex.reduce((a, e) => a + Math.min(e.done.length, e.series), 0)}/${draft.ex.reduce((a, e) => a + (e.skip ? 0 : e.series), 0)} series</span><span class="pill">${ICON.dumb} ${draft.ex.length} ejercicios</span></div>
      <span class="btn block"><span class="sq">${ICON.play}</span>Continuar</span></button>`
    : `<div class="card today c7"><div class="label">Hoy${m.deload ? " · semana de descarga" : ""}</div>
      <div class="dash-title">${esc(short(tp.day.name))}</div>
      <div class="split">${esc(tp.ds.map((d) => short(d.name)).join(", "))}</div>
      <div class="meta"><span class="pill">${ICON.clock} ~${tp.mins} min</span><span class="pill">${ICON.dumb} ${tp.pres.length} ejercicios</span>${tp.ajustes ? `<span class="pill acc">${ICON.bolt} ${tp.ajustes} ${tp.ajustes > 1 ? "ajustes" : "ajuste"} por fatiga</span>` : ""}<span class="pill">Disposición ${readiness}</span></div>
      <div class="rows">${tp.pres.slice(0, 7).map((p) => `<div class="it"><span>${esc(p.ex)}</span><b${p.ajustes && p.ajustes.length ? ' class="adj" title="Ajustado por fatiga"' : ""}>${p.series} × ${p.tgt} · ${p.kg ? kg(p.kg) : "prueba"}</b></div>`).join("")}</div>
      <button class="btn block" data-act="train"><span class="sq">${ICON.play}</span>Empezar entreno</button>
      <div class="chips" style="margin-top:12px" role="group" aria-label="Elegir día">${tp.ds.map((d, i) => `<button class="chip" data-act="pickday" data-i="${i}" aria-pressed="${i === tp.dayIdx}">${esc(short(d.name))}</button>`).join("")}</div></div>`;
  const html = `${appbar(greet(), esc(date(H, { weekday: "long", day: "numeric", month: "long" })), { actions: syncDot() })}
  ${hasDemo() ? `<div class="note" style="margin-bottom:10px">Estás viendo <b>datos de ejemplo</b>. Bórralos en Perfil › Datos cuando empieces.</div>` : ""}
  <div class="dash">
    ${todayCard}
    <div class="c5 stack" style="gap:12px">
      <div class="stats3">
        <div class="card stat">${deltaHtml(pctDelta(ses30.length, sesPrev.length))}<span class="ic">${ICON.dumb}</span><span class="v">${ses30.length}</span><span class="l">entrenos</span></div>
        <div class="card stat"><span class="ic">${ICON.layers}</span><span class="v">${st30.length}</span><span class="l">series</span></div>
        <div class="card stat">${deltaHtml(pctDelta(vol30, volPrev))}<span class="ic">${ICON.kgw}</span><span class="v">${kfmt(vol30)}</span><span class="l">kg</span></div>
      </div>
      <button class="card tap" data-go="analisis/historial" aria-label="Últimos 30 días: ${ses30.length} entrenos. Ver historial">
        <div class="ch"><span class="t">Últimos 30 días</span><span class="t">${ses30.length} · objetivo ${S.cfg.dps}/sem <span class="chev">${ICON.chev}</span></span></div>
        <div class="month" aria-hidden="true">${cells}</div></button>
    </div>
    <div class="sec-h">Carga y recuperación</div>
      <div class="duo c6">
        <button class="card tap" data-go="analisis/volumen" aria-label="Volumen de las últimas 8 semanas"><div class="ch"><span class="t">${ICON.kgw} Volumen</span></div><div class="xs dim">Tendencia 8 semanas</div>
          <div class="mid" style="margin-top:10px">${kfmt(weeks.reduce((a, b) => a + b, 0))}<span class="unit">kg</span></div><div class="spark"><canvas id="chVol" aria-hidden="true"></canvas></div></button>
        <div class="card"><div class="ch"><span class="t">${ICON.dumb} Esta semana</span></div><div class="xs dim">Reps diarias</div>
          <div class="between" style="margin-top:10px"><span class="mid">${repsW}<span class="unit">reps</span></span>${repsPrevW ? `<span class="xs b ${repsW >= repsPrevW ? "" : "accent"}">${sign(pctDelta(repsW, repsPrevW), 0, "%")}</span>` : ""}</div>
          <div class="wkbars" role="img" aria-label="Repeticiones por día esta semana">${wk.map((x, i) => `<div class="b">${x.reps ? `<em>${x.reps}</em>` : ""}<i class="${x.d === H ? "on" : ""}" style="height:${x.reps ? Math.max(6, (x.reps / maxR) * 52) : 4}px"></i><small>${"LMXJVSD"[i]}</small></div>`).join("")}</div></div>
      </div>
    <button class="card tap c6" data-go="analisis/fatiga" aria-label="Fatiga por tejido">
      <div class="ch"><span class="t">${ICON.bolt} Fatiga por tejido</span><span class="chev">${ICON.chev}</span></div>
      <div class="tissue">
        <div class="r"><span>Sistema nervioso<small>neuromuscular</small></span>${meter(f.snc)}<span class="n">${f.snc}%</span></div>
        <div class="r"><span>Músculo<small>${esc(tm[0])}</small></span>${meter(tm[1])}<span class="n">${tm[1]}%</span></div>
        <div class="r"><span>Articulación<small>${esc(JOINT_LABEL[tj[0]] || "—")}</small></span>${meter(tj[1])}<span class="n">${tj[1]}%</span></div>
      </div>
      <div class="xs muted" style="margin-top:12px;line-height:1.5">${acwr ? `<b class="accent">Pico de carga en ${esc(JOINT_LABEL[acwr[0]].toLowerCase())}: ${dec(acwr[1], 1)}× tu media.</b> ` : ""}${tp.ajustes ? `Hoy ajusto ${tp.ajustes} ${tp.ajustes > 1 ? "cosas" : "cosa"} de la sesión por fatiga.` : f.snc + tm[1] + tj[1] < 60 ? "Recuperado: sesión completa." : "Fatiga dentro de lo normal para la sesión de hoy."}</div></button>
    <div class="sec-h">Progreso</div>
    <button class="card tap c6" data-go="analisis/meseta" aria-label="Predictor de mesetas">
      <div class="ch"><span class="t">${ICON.trend} Predictor de mesetas</span><span class="chev">${ICON.chev}</span></div>
      ${main ? `<div style="margin-top:10px"><div class="b sm">${esc(main.ex)}</div><div class="sm muted" style="margin-top:4px;line-height:1.5">${esc(main.texto)}</div></div><div class="chart sm" style="height:96px"><canvas id="chPl" aria-hidden="true"></canvas></div>` : `<div class="sm muted" style="margin-top:10px;line-height:1.5">Necesito 4 semanas con tus ejercicios principales para predecir cuándo te estancarás.</div>`}
      ${dl ? `<div class="note warn" style="margin-top:10px"><b>Descarga programada</b> · semana del ${esc(date(dl.lunes, { day: "numeric", month: "short" }))}: ${esc(dl.motivo)}${dl.por && (!main || dl.por !== main.ex) ? ` (${esc(dl.por)})` : ""}.</div>` : m.deload ? `<div class="note warn" style="margin-top:10px"><b>Semana de descarga</b>: ${esc(m.motivo || "toca recuperar")}.</div>` : ""}</button>
    <div class="c6 grid2">
      <button class="card tap tile" data-go="entreno/objetivo" aria-label="Objetivo de press de banca: ${cur ? Math.round((cur / goal) * 100) : 0} %">
        <span class="ch"><span class="t">Press banca</span></span>
        <div class="row" style="gap:10px;margin-top:4px">${ring(cur ? cur / goal : 0, 56, 7, `<b style="font-size:11px">${cur ? Math.round((cur / goal) * 100) + "%" : "—"}</b>`)}<div style="min-width:0"><div class="mid">${cur ? fmt(cur, 1) : "—"}<span class="unit">kg</span></div><div class="xs muted">de ${goal} con barra</div></div></div>
        <span class="xs foot ${k && k.trend > 0 ? "b" : "muted"}">${k ? sign(barra(k.trend), 2, " kg/sem") : "Registra un press"}</span></button>
      <button class="card tap tile" data-go="analisis/cuerpo" aria-label="Peso corporal">
        <span class="ch"><span class="t">Peso</span></span>
        <div class="mid" style="margin-top:2px">${peso ? fmt(peso, 1) : "—"}<span class="unit">kg</span></div>
        <div class="chart sm" style="height:44px;margin:2px 0 0"><canvas id="chPeso" aria-hidden="true"></canvas></div>
        <span class="xs foot muted">${pObj && peso ? `${fmt(Math.abs(pObj - peso), 1)} kg ${pObj > peso ? "por ganar" : "por perder"}` : rate ? sign(rate.kgWk, 2, " kg/sem") : "Añade pesajes"}</span></button>
    </div>
  </div>`;
  return { html, after: () => {
    const c = col();
    chart("chVol", { type: "line", data: { labels: weeks.map((_, i) => i), datasets: [{ data: weeks, borderColor: c.ink, borderWidth: 2.5, tension: 0.45, pointRadius: 0, fill: true, backgroundColor: (ctx) => { const a = ctx.chart.chartArea; if (!a) return "transparent"; const g = ctx.chart.ctx.createLinearGradient(0, a.top, 0, a.bottom); g.addColorStop(0, `rgba(${c.inkRgb},0.38)`); g.addColorStop(1, `rgba(${c.inkRgb},0.08)`); return g; } }] }, options: { plugins: { tooltip: { enabled: false } }, scales: { x: { display: false }, y: { display: false, beginAtZero: false } }, layout: { padding: 0 } } });
    if (main && main.ws) { const pts = main.ws.map((p) => (p.level ? barraIf(main.ex, p.level) : null)); chart("chPl", { type: "line", data: { labels: main.ws.map((p) => p.ini), datasets: [{ data: pts, borderColor: c.ink, borderWidth: 2.5, tension: 0.4, pointRadius: 0, spanGaps: true, halo: true }] }, options: { plugins: { tooltip: { enabled: false } }, scales: { x: { display: false }, y: { display: false } } } }); }
    if (tr.length > 1) { const pts = tr.slice(-30); const ds = [{ data: pts.map((p) => p.trend), borderColor: c.ink, borderWidth: 2.5, tension: 0.4, pointRadius: 0, halo: true }]; if (pObj) ds.push({ data: pts.map(() => pObj), borderColor: c.dim, borderDash: [5, 5], borderWidth: 1.5, pointRadius: 0 }); chart("chPeso", { type: "line", data: { labels: pts.map((p) => p.fecha), datasets: ds }, options: { plugins: { tooltip: { enabled: false } }, scales: { x: { display: false }, y: { display: false } } } }); }
    scheduleDeload().then((ch) => { if (ch) { toast("<b>Descarga programada</b> por el predictor de mesetas. Puedes cancelarla en Análisis › Meseta."); render(); } });
  } };
});
const barraIf = (ex, v) => (ex === BANCA ? barra(v) : v);
function greet() { const h = new Date().getHours(); const s = h < 6 ? "Buenas noches" : h < 13 ? "Buenos días" : h < 21 ? "Buenas tardes" : "Buenas noches"; return s + (S.cfg.nombre ? ", " + S.cfg.nombre : ""); }
on("pickday", (el) => { S.dayIdx = Number(el.dataset.i); render(); });

// ── Bienvenida y configuración inicial ──
function welcome() {
  return { html: `${appbar("Gym Tracker", "Hipertrofia con mancuernas y banco, con ciencia y con tu cámara.")}
  <section class="section"><div class="card today"><div class="label">Bienvenido</div><div class="dash-title">Empieza</div>
    <div class="stack" style="margin-top:12px">${[["bolt", "Fatiga por tejido", "Separa sistema nervioso, músculo y articulaciones, y ajusta tus próximas sesiones."], ["trend", "Predictor de mesetas", "Analiza 6 semanas de volumen e intensidad y programa la descarga antes de estancarte."], ["cam", "Velocidad con la cámara", "Convierte tu cuerpo en una figura (sin guardar imágenes), mide recorrido y velocidad y te dice cuándo parar."], ["curve", "Curvas de fuerza", "Detecta dónde fallas dentro del movimiento y te propone variantes para esa zona."]].map(([i, t, d]) => `<div class="row" style="align-items:flex-start;gap:12px"><span class="feat-ic" aria-hidden="true">${ICON[i]}</span><div><b>${t}</b><div class="sm muted" style="line-height:1.5;margin-top:2px">${d}</div></div></div>`).join("")}</div></div></section>
  <section class="section"><button class="btn block" data-act="setup">Crear mi plan</button><button class="btn sec block" data-act="demo">Ver con datos de ejemplo</button><button class="btn sec block" data-go="perfil/sync">Ya lo uso en otro dispositivo</button>
  <p class="muted xs" style="text-align:center;line-height:1.5">Tus datos se guardan en este dispositivo. Si quieres, se sincronizan con tu ordenador a través de un repositorio privado tuyo.</p></section>` };
}
on("setup", () => {
  let tpl = "tp"; const dias = new Set(TEMPLATES.tp.dias);
  const dayBtns = () => ["L", "M", "X", "J", "V", "S", "D"].map((d, i) => `<button class="chip" data-d="${i + 1}" aria-pressed="${dias.has(i + 1)}" aria-label="${["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"][i]}">${d}</button>`).join("");
  openSheet(`<div class="shead"><h2>Tu plan</h2><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div><p class="muted sm">Todo se puede cambiar después.</p>
    <div class="stack" style="margin-top:14px">
      <div class="field"><span>Rutina</span><div class="seg" id="stTpl"><button data-t="tp" aria-pressed="true">Torso/Pierna</button><button data-t="fb" aria-pressed="false">Full Body</button><button data-t="ppl" aria-pressed="false">PPL</button></div></div>
      <div class="field"><span>Días que entrenas</span><div class="chips" id="stDias">${dayBtns()}</div></div>
      <div class="grid2"><label class="field"><span>Salto entre mancuernas (kg)</span><input class="in" id="stInc" type="number" inputmode="decimal" step="0.5" value="2"></label><label class="field"><span>Mancuerna máxima (kg)</span><input class="in" id="stMax" type="number" inputmode="decimal" value="50"></label></div>
      <div class="field"><span>Tu mejor serie reciente de press banca con mancuernas</span><div class="grid2"><input class="in" id="stKg" type="number" inputmode="decimal" placeholder="kg por mancuerna" aria-label="Kilos por mancuerna"><input class="in" id="stReps" type="number" inputmode="numeric" placeholder="repeticiones" aria-label="Repeticiones"></div>
        <span class="xs dim">Con esto calculo tu primera carga. Si no lo sabes, la primera sesión será de prueba.</span></div>
      <div class="grid2"><label class="field"><span>Nombre</span><input class="in" id="stName" placeholder="Opcional"></label><label class="field"><span>Altura (m)</span><input class="in" id="stAlt" type="number" inputmode="decimal" step="0.01" value="1.78"></label></div>
      <button class="btn block" id="stOk">Crear mi plan</button></div>`, { onOpen: (sh) => sh.addEventListener("click", async (e) => {
    const t = e.target.closest("button"); if (!t) return;
    if (t.dataset.t) { tpl = t.dataset.t; $$("#stTpl button", sh).forEach((b) => b.setAttribute("aria-pressed", String(b === t))); dias.clear(); TEMPLATES[tpl].dias.forEach((d) => dias.add(d)); $("#stDias", sh).innerHTML = dayBtns(); }
    if (t.dataset.d) { const d = Number(t.dataset.d); dias.has(d) ? dias.delete(d) : dias.add(d); t.setAttribute("aria-pressed", String(dias.has(d))); }
    if (t.id === "stOk") {
      const lunes = A.monday(hoy()); const semillas = {}; const k = Number($("#stKg", sh).value), r = Number($("#stReps", sh).value);
      if (k > 0 && r > 0) semillas[BANCA] = { kg: k, reps: r };
      const cfg = { ...DEFAULT_CFG, tema: S.cfg.tema || "auto", inicio: lunes, planInicio: lunes, mesoInicio: lunes, fechaObjetivo: A.addDays(lunes, 7 * 40), inc: Number($("#stInc", sh).value) || 2, maxDb: Number($("#stMax", sh).value) || 50, altura: Number($("#stAlt", sh).value) || 1.78, nombre: $("#stName", sh).value.trim(), dias: [...dias].sort(), dps: dias.size || TEMPLATES[tpl].dps, semillas };
      await db.setKv("config", cfg); await db.setKv("rutina", { days: structuredClone(TEMPLATES[tpl].days) });
      await load(); closeSheet(); S.dayIdx = null; render(true); toast("<b>Plan creado.</b> Pulsa «Empezar entreno» cuando estés en el gimnasio.");
    }
  }) });
});
on("demo", async () => {
  const d = makeDemo(hoy()); await db.putMany("sesiones", d.sesiones); await db.putMany("cuerpo", d.cuerpo);
  if (!S.cfg.inicio) { await db.setKv("config", { ...DEFAULT_CFG, tema: S.cfg.tema || "auto", inicio: d.inicio, planInicio: d.inicio, mesoInicio: d.inicio, fechaObjetivo: A.addDays(A.monday(hoy()), 7 * 40), pesoObjetivo: 82 }); await db.setKv("rutina", { days: structuredClone(TEMPLATES.tp.days) }); }
  const v = demoVision(); await db.setKv("curvas", v.curvas); await db.setKv("vbt", v.vbt); await db.setKv("meta", { ...((await db.getKv("meta")) || {}), demoVision: true });
  await load(); S.dayIdx = null; go("hoy"); render(true); toast("<b>Datos de ejemplo cargados.</b> Bórralos en Perfil › Datos.");
});
