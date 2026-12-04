// Gym 100 · app principal
import { BANCA, GRUPOS, LIB, TEMPLATES, PLAN_12, FASE_COLOR, DEFAULT_CFG, MEDIDAS, FFMI_TBL, FFMI_LIMITS, MESES } from "./data.js";
import * as A from "./algo.js";
import { db, persist } from "./db.js";
import { makeDemo } from "./demo.js";
import { $, $$, esc, fmt, kg, sign, date, openSheet, closeSheet, confirmSheet, toast, vibrate, chart, destroyCharts, grad, line, axX, axY, ringSvg, ICON } from "./ui.js";

// ═════════ ESTADO ═════════
const S = {
  cfg: { ...DEFAULT_CFG }, rutina: null, extra: [], sesiones: [], cuerpo: [], draft: null, meta: {},
  view: "hoy", sub: null, dayIdx: null, prog: { ex: null, period: "3M" }, medTab: "pecho", libGroup: "Todos", libQ: "", rutDay: 0,
  installEvt: null, wake: null, timer: null, _sets: null,
};
const hoy = () => A.todayIso();
const sets = () => (S._sets ||= A.flatSets(S.sesiones, S.extra));
const days = () => (S.rutina && S.rutina.days && S.rutina.days.length ? S.rutina.days : structuredClone(TEMPLATES.tp.days));
const info = (ex) => A.libInfo(ex, S.extra);
const allLib = () => LIB.concat(S.extra);
const hasDemo = () => S.sesiones.some((s) => s.demo) || S.cuerpo.some((c) => c.demo);
const barra = (e) => e * 2 * S.cfg.factor;

async function load() {
  S.cfg = { ...DEFAULT_CFG, ...((await db.getKv("config")) || {}) };
  S.rutina = await db.getKv("rutina");
  S.extra = (await db.getKv("biblioteca")) || [];
  S.draft = await db.getKv("draft");
  S.meta = (await db.getKv("meta")) || {};
  S.sesiones = (await db.all("sesiones")).sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.fin || 0) - (b.fin || 0)));
  S.cuerpo = (await db.all("cuerpo")).sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  S._sets = null;
}
const saveCfg = async (patch) => { S.cfg = { ...S.cfg, ...patch }; await db.setKv("config", S.cfg); };
const saveDraft = async () => { if (S.draft) await db.setKv("draft", S.draft); else await db.delKv("draft"); };

// ═════════ NAVEGACIÓN ═════════
const VIEWS = { hoy: viewHoy, progreso: viewProgreso, plan: viewPlan, cuerpo: viewCuerpo, mas: viewMas };
function route() {
  const [v, sub] = (location.hash.slice(1) || "hoy").split("/");
  S.view = VIEWS[v] ? v : "hoy"; S.sub = sub || null;
  $$("#nav button").forEach((b) => (b.dataset.go === S.view ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  render();
}
function go(v) { if (location.hash !== "#" + v) location.hash = v; else route(); }
function render() {
  destroyCharts();
  const out = VIEWS[S.view]();
  $("#app").innerHTML = out.html;
  if (out.after) requestAnimationFrame(() => out.after());
  window.scrollTo(0, 0);
  miniTimer();
}
const header = (title, sub, back) => `<header class="top"><div class="row">${back ? `<button class="back" data-back aria-label="Volver">${ICON.back}</button>` : ""}<div><h1>${esc(title)}</h1>${sub ? `<div class="sub">${sub}</div>` : ""}</div></div></header>`;

// ═════════ BIENVENIDA ═════════
function viewWelcome() {
  return { html: `${header("Gym 100", "Mancuernas, banco y un objetivo: 100 kg en press de banca.")}
  <section class="stack">
    <div class="card red"><div class="row" style="gap:16px"><div class="ringwrap" style="width:96px;height:96px">${ringSvg(0.72, 96, 9)}</div>
      <div><h3>Tu entrenador de bolsillo</h3><p class="muted small" style="line-height:1.5;margin:6px 0 0">Te dice qué peso coger en cada serie, ajusta la carga según cómo te salga y planifica 12 semanas hacia los 100 kg.</p></div></div></div>
    <button class="btn block" data-act="setup">Empezar</button>
    <button class="btn ghost block" data-act="demo">Ver con datos de ejemplo</button>
    <p class="muted xs" style="text-align:center;line-height:1.5">Tus datos se guardan solo en este móvil. Puedes exportar una copia cuando quieras.</p>
  </section>` };
}
function setupSheet() {
  let tpl = "tp"; const dias = new Set([1, 2, 4, 5]);
  const dayBtns = () => ["L", "M", "X", "J", "V", "S", "D"].map((d, i) => `<button class="chip" data-d="${i + 1}" aria-pressed="${dias.has(i + 1)}">${d}</button>`).join("");
  openSheet(`<h2>Configuración rápida</h2><p class="muted small">Puedes cambiarlo todo después en Más › Ajustes.</p>
    <div class="stack" style="margin-top:14px">
      <div class="field"><span>Rutina</span><div class="seg" id="stTpl"><button data-t="tp" aria-pressed="true">Torso/Pierna 4d</button><button data-t="fb" aria-pressed="false">Full Body 3d</button><button data-t="ppl" aria-pressed="false">PPL 6d</button></div></div>
      <div class="field"><span>Días que entrenas</span><div class="chips" id="stDias">${dayBtns()}</div></div>
      <div class="grid2"><label class="field"><span>Salto entre mancuernas (kg)</span><input class="in" id="stInc" type="number" inputmode="decimal" step="0.5" value="2"></label>
      <label class="field"><span>Mancuerna más pesada (kg)</span><input class="in" id="stMax" type="number" inputmode="decimal" value="50"></label></div>
      <div class="field"><span>Tu mejor serie reciente en press banca con mancuernas (opcional)</span>
        <div class="grid2"><input class="in" id="stKg" type="number" inputmode="decimal" placeholder="kg por mancuerna"><input class="in" id="stReps" type="number" inputmode="numeric" placeholder="repeticiones"></div>
        <span class="xs dim">Con esto calculo tu primera carga. Si no lo sabes, la primera sesión será de prueba.</span></div>
      <label class="field"><span>Altura (m) para el FFMI</span><input class="in" id="stAlt" type="number" inputmode="decimal" step="0.01" value="1.78"></label>
      <button class="btn block" id="stOk">Crear mi plan</button>
    </div>`, { onOpen: (sh) => {
    sh.addEventListener("click", (e) => {
      const t = e.target.closest("button"); if (!t) return;
      if (t.dataset.t) { tpl = t.dataset.t; $$("#stTpl button", sh).forEach((b) => b.setAttribute("aria-pressed", String(b === t))); const T = TEMPLATES[tpl]; dias.clear(); T.dias.forEach((d) => dias.add(d)); $("#stDias", sh).innerHTML = dayBtns(); }
      if (t.dataset.d) { const d = Number(t.dataset.d); dias.has(d) ? dias.delete(d) : dias.add(d); t.setAttribute("aria-pressed", String(dias.has(d))); }
      if (t.id === "stOk") {
        const lunes = A.monday(hoy()); const semillas = {};
        const k = Number($("#stKg", sh).value), r = Number($("#stReps", sh).value);
        if (k > 0 && r > 0) semillas[BANCA] = { kg: k, reps: r };
        S.cfg = { ...DEFAULT_CFG, inicio: lunes, planInicio: lunes, fechaObjetivo: A.addDays(lunes, 7 * 40), inc: Number($("#stInc", sh).value) || 2, maxDb: Number($("#stMax", sh).value) || 50,
          altura: Number($("#stAlt", sh).value) || 1.78, dias: [...dias].sort(), dps: dias.size || TEMPLATES[tpl].dps, semillas };
        Promise.all([db.setKv("config", S.cfg), db.setKv("rutina", { days: structuredClone(TEMPLATES[tpl].days) })]).then(async () => { await load(); closeSheet(); toast("<b>Plan creado.</b> Hoy toca " + esc(days()[0].name) + "."); route(); });
      }
    });
  } });
}
async function loadDemo() {
  const d = makeDemo(hoy());
  const lunes = A.monday(hoy());
  await db.putMany("sesiones", d.sesiones); await db.putMany("cuerpo", d.cuerpo);
  if (!S.cfg.inicio) { await db.setKv("config", { ...DEFAULT_CFG, inicio: d.inicio, planInicio: d.inicio, fechaObjetivo: A.addDays(lunes, 7 * 40) }); await db.setKv("rutina", { days: structuredClone(TEMPLATES.tp.days) }); }
  await load(); toast("<b>Datos de ejemplo cargados.</b> Bórralos en Más › Copia de seguridad."); route();
}

// ═════════ HOY ═════════
function viewHoy() {
  if (!S.cfg.inicio) return viewWelcome();
  if (S.draft) return viewSesion();
  const ds = days();
  if (S.dayIdx == null || S.dayIdx >= ds.length) S.dayIdx = A.nextDayIndex(ds, S.sesiones);
  const day = ds[S.dayIdx]; const wk = A.planWeek(hoy(), S.cfg);
  const pres = (day.rows || []).map((r) => A.prescribe(r, { sets: sets(), hoy: hoy(), cfg: S.cfg, extra: S.extra }));
  const hechoHoy = S.sesiones.filter((s) => s.fecha === hoy());
  const strip = weekStrip();
  const html = `${header("Hoy", esc(date(hoy(), { weekday: "long", day: "numeric", month: "long" })))}
  <section class="stack">
    ${hasDemo() ? `<div class="note demo">Estás viendo <b>datos de ejemplo</b>. Bórralos en Más › Copia de seguridad cuando empieces de verdad.</div>` : ""}
    <div class="row" style="flex-wrap:wrap;gap:6px"><span class="pill">Semana ${wk.semana}/12 · ${esc(wk.fase)}</span>${wk.descarga ? '<span class="pill grey">Descarga: mitad de series, +2 RIR</span>' : ""}${hechoHoy.length ? `<span class="pill grey">Hoy ya entrenaste: ${esc(hechoHoy[hechoHoy.length - 1].dia)}</span>` : ""}</div>
    <div class="chips" role="tablist" aria-label="Día de rutina">${ds.map((d, i) => `<button class="chip" data-day="${i}" aria-pressed="${i === S.dayIdx}">${esc(d.name)}</button>`).join("")}</div>
    <div class="card">
      <div class="between"><h3>${esc(day.name)}</h3><span class="muted small num">${pres.reduce((a, p) => a + p.series, 0)} series · ~${Math.round(pres.reduce((a, p) => a + p.series * (p.rest + 45), 0) / 60)} min</span></div>
      <div class="divider"></div>
      <div class="stack" style="gap:14px">${pres.map((p, i) => `<div class="exrow"><div class="idx">${esc(day.rows[i].block || i + 1)}</div>
        <div><div class="name">${esc(p.ex)}</div><div class="meta">${p.series} × ${p.tgt}${p.rmax > p.tgt ? "–" + p.rmax : ""} · RIR ${p.rir}${p.plan ? " · plan 100" : ""}</div></div>
        <div class="kg">${p.kg ? kg(p.kg) : "Prueba"}<small>${p.last ? "antes " + kg(p.last.kg) : "primera vez"}</small></div></div>`).join("") || `<div class="empty">Este día no tiene ejercicios. Añádelos en Más › Rutina.</div>`}</div>
    </div>
    <button class="btn block" data-act="start" ${pres.length ? "" : "disabled"}>Empezar entreno</button>
    <div class="card"><div class="between"><h3>Esta semana</h3><span class="muted small">${strip.done} de ${S.cfg.dps} sesiones</span></div><div class="grid7" style="display:grid;grid-template-columns:repeat(7,1fr);gap:6px;margin-top:12px">${strip.html}</div></div>
    ${backupNudge()}
  </section>`;
  return { html };
}
function weekStrip() {
  const lunes = A.monday(hoy()); const fechas = new Set(S.sesiones.map((s) => s.fecha)); const plan = new Set(S.cfg.dias || []);
  let done = 0;
  const html = ["L", "M", "X", "J", "V", "S", "D"].map((n, i) => {
    const d = A.addDays(lunes, i); const ok = fechas.has(d); if (ok) done++;
    const isToday = d === hoy(); const planned = plan.has(i + 1);
    const bg = ok ? "background:linear-gradient(160deg,#FF6B6E,#B3141B);color:#fff;box-shadow:0 8px 18px -8px rgba(229,56,59,.9)" : planned ? "background:rgba(229,56,59,.1);border:1px solid rgba(255,107,110,.35);color:#FF6B6E" : "background:rgba(255,255,255,.04);color:#5C5457";
    return `<div style="display:grid;gap:4px;justify-items:center"><span class="xs ${isToday ? "hot" : "muted"}" style="font-weight:700">${n}</span><span style="width:100%;aspect-ratio:1;border-radius:12px;display:grid;place-items:center;font-size:12px;font-weight:700;${bg}${isToday ? ";outline:2px solid #fff;outline-offset:1px" : ""}">${A.parse(d).getDate()}</span></div>`;
  }).join("");
  return { html, done };
}
function backupNudge() {
  if (hasDemo() || S.sesiones.length < 3) return "";
  const last = S.meta.lastBackup; const dd = last ? A.daysBetween(last.slice(0, 10), hoy()) : 999;
  return dd > 14 ? `<button class="card tap" data-go-sub="mas/copia" style="text-align:left;width:100%;color:inherit"><div class="between"><div><h3>Haz una copia de seguridad</h3><div class="muted small" style="margin-top:4px">${last ? "Última hace " + dd + " días" : "Aún no has hecho ninguna"}. Tus datos solo están en este móvil.</div></div>${ICON.chev}</div></button>` : "";
}
function readinessSheet() {
  const r = { sueno: 0, energia: 0, agujetas: 0 };
  const seg = (k, labels) => `<div class="field"><span>${labels[0]}</span><div class="seg" data-k="${k}">${[-1, 0, 1].map((v, i) => `<button data-v="${v}" aria-pressed="${v === 0}">${labels[i + 1]}</button>`).join("")}</div></div>`;
  openSheet(`<h2>¿Cómo llegas hoy?</h2><p class="muted small">Ajusto las cargas según cómo estés.</p>
    <div class="stack" style="margin-top:14px">${seg("sueno", ["Sueño", "Mal", "Normal", "Bien"])}${seg("energia", ["Energía", "Baja", "Normal", "Alta"])}${seg("agujetas", ["Agujetas", "Muchas", "Algunas", "Ninguna"])}
    <div class="note" id="rdNote">Carga normal.</div><button class="btn block" id="rdGo">Empezar</button></div>`, { onOpen: (sh) => {
    sh.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      const sg = b.closest(".seg");
      if (sg) { r[sg.dataset.k] = Number(b.dataset.v); $$("button", sg).forEach((x) => x.setAttribute("aria-pressed", String(x === b))); const rd = A.readiness(r); $("#rdNote", sh).innerHTML = rd.score <= -2 ? `<b>${rd.label}.</b> Hoy toca cuidarse: menos carga, misma técnica.` : rd.score >= 2 ? `<b>${rd.label}.</b> Buen día para apretar.` : "Carga normal."; }
      if (b.id === "rdGo") { closeSheet(); startSession(r); }
    });
  } });
}
async function startSession(r) {
  const ds = days(); const day = ds[S.dayIdx]; const rd = A.readiness(r);
  S.draft = { fecha: hoy(), dia: day.name, inicio: Date.now(), readiness: r, mult: rd.mult,
    ex: day.rows.map((row) => { const p = A.prescribe(row, { sets: sets(), hoy: hoy(), cfg: S.cfg, readinessMult: rd.mult, extra: S.extra }); return { ...p, row, done: [], warm: [], next: p.kg }; }) };
  await saveDraft(); wakeLock(true); askNotify(); render();
}

// ── Sesión en curso ──
function viewSesion() {
  const d = S.draft; const tot = d.ex.reduce((a, e) => a + e.series, 0); const done = d.ex.reduce((a, e) => a + Math.min(e.done.length, e.series), 0);
  const mins = Math.round((Date.now() - d.inicio) / 60000);
  const html = `${header(d.dia, `<span class="num">${mins} min</span> · ${done} de ${tot} series${d.mult !== 1 ? ` · carga ${d.mult > 1 ? "+" : "−"}${Math.round(Math.abs(d.mult - 1) * 100)} %` : ""}`)}
  <section class="stack">
    <div class="progress" aria-label="Progreso de la sesión"><i style="width:${tot ? (done / tot) * 100 : 0}%"></i></div>
    ${d.ex.map((e, i) => { const complete = e.done.length >= e.series; return `<button class="card tap" data-ex="${i}" aria-label="${esc(e.ex)}: ${complete ? "completado" : "serie " + (e.done.length + 1) + " de " + e.series}" style="text-align:left;width:100%;color:inherit">
      <div class="exrow ${complete ? "done" : ""}"><div class="idx">${complete ? "✓" : esc(e.row.block || i + 1)}</div>
      <div><div class="name">${esc(e.ex)}</div><div class="meta">${e.series} × ${e.tgt}${e.rmax > e.tgt ? "–" + e.rmax : ""} · RIR ${e.rir}</div>
      <div class="dots">${Array.from({ length: Math.max(e.series, e.done.length) }, (_, k) => `<i class="${k < e.done.length ? "on" : ""}"></i>`).join("")}</div></div>
      <div class="kg">${complete ? `<span class="muted small">${e.done.length} series</span>` : e.next ? kg(e.next) : "Prueba"}<small>${complete ? "" : "serie " + (e.done.length + 1)}</small></div></div></button>`; }).join("")}
    <button class="btn block" data-act="finish">Terminar y guardar</button>
    <button class="link" data-act="discard" style="justify-self:center">Descartar sesión</button>
  </section>`;
  return { html };
}
function loggerSheet(i) {
  const d = S.draft; const e = d.ex[i]; if (!e) return;
  let k = e.next || e.last?.kg || S.cfg.inc * 5, reps = e.tgt, rir = e.rir;
  const pl = A.plateau(e.ex, sets(), hoy(), S.extra);
  const compuesto = (e.info || [])[3] === "Compuesto";
  const draw = (sh) => {
    const warm = S.cfg.calentamiento && !e.done.length ? A.warmups(e.next || k, e.tgt, S.cfg, compuesto) : [];
    const n = e.done.length + 1; const extra = n > e.series;
    sh.innerHTML = `<div class="grab"></div>
      <div class="between" style="align-items:flex-start"><div><h2>${esc(e.ex)}</h2><div class="muted small" style="margin-top:4px">${esc((e.info || [])[4] || "")} · descanso ${Math.round(e.rest / 60 * 10) / 10} min${e.fase ? " · " + esc(e.fase) : ""}</div></div><button class="back" data-sheet-close aria-label="Cerrar">✕</button></div>
      <div class="stack" style="margin-top:14px">
        ${e.last ? `<div class="muted small">Última vez (${esc(date(e.last.fecha))}): <b style="color:var(--text)">${kg(e.last.kg)} × ${e.last.reps.join(" · ")}</b></div>` : ""}
        ${pl.status === "estancado" || pl.status === "baja" ? `<div class="note"><b>${esc(pl.text)}</b> ${esc((pl.tips || []).join(" "))}</div>` : ""}
        ${e.adj ? `<div class="note">${e.adj}</div>` : ""}
        <div class="setlist">
          ${warm.map((w, j) => `<div class="setline warm ${e.warm.includes(j) ? "done" : ""}"><span class="n">C${j + 1}</span><span>${kg(w.kg)} × ${w.reps} <span class="dim xs">calentamiento ${w.pct} %</span></span><span></span><button class="x" data-warm="${j}" aria-label="Marcar calentamiento">${e.warm.includes(j) ? "✓" : "○"}</button></div>`).join("")}
          ${e.done.map((s, j) => `<div class="setline done"><span class="n">${j + 1}</span><span>${kg(s.kg)} × ${s.reps}</span><span class="xs">RIR ${s.rir}</span><button class="x" data-del="${j}" aria-label="Borrar serie">×</button></div>`).join("")}
          <div class="setline cur"><span class="n">${n}</span><span>Objetivo ${e.next ? kg(e.next) : "carga de prueba"} × ${e.tgt}${e.rmax > e.tgt ? "–" + e.rmax : ""}</span><span class="xs">RIR ${e.rir}</span><span></span></div>
        </div>
        <div class="stepper"><button data-k="-1" aria-label="Menos peso">−</button><div class="v"><b class="num" id="vk">${fmt(k, k % 1 ? 1 : 0)}</b><small>kg por mancuerna</small></div><button data-k="1" aria-label="Más peso">+</button></div>
        <div class="stepper"><button data-r="-1" aria-label="Menos reps">−</button><div class="v"><b class="num" id="vr">${reps}</b><small>repeticiones</small></div><button data-r="1" aria-label="Más reps">+</button></div>
        <div class="field"><span>¿Cuántas más podías hacer? (RIR)</span><div class="rirs">${[0, 1, 2, 3, 4].map((v) => `<button data-rir="${v}" aria-pressed="${v === rir}">${v}${v === 4 ? "+" : ""}</button>`).join("")}</div></div>
        <button class="btn block" id="logSet">${extra ? "Registrar serie extra" : `Registrar serie ${n} de ${e.series}`}</button>
      </div>`;
  };
  openSheet("", { onOpen: (sh) => {
    draw(sh);
    sh.addEventListener("click", async (ev) => {
      const b = ev.target.closest("button"); if (!b) return;
      if (b.dataset.k) { k = Math.max(S.cfg.minDb || S.cfg.inc, Math.min(S.cfg.maxDb, k + Number(b.dataset.k) * S.cfg.inc)); $("#vk", sh).textContent = fmt(k, k % 1 ? 1 : 0); vibrate(8); return; }
      if (b.dataset.r) { reps = Math.max(1, Math.min(40, reps + Number(b.dataset.r))); $("#vr", sh).textContent = reps; vibrate(8); return; }
      if (b.dataset.rir) { rir = Number(b.dataset.rir); $$("[data-rir]", sh).forEach((x) => x.setAttribute("aria-pressed", String(x === b))); return; }
      if (b.dataset.warm) { const j = Number(b.dataset.warm); e.warm.includes(j) ? e.warm.splice(e.warm.indexOf(j), 1) : e.warm.push(j); await saveDraft(); draw(sh); return; }
      if (b.dataset.del) { e.done.splice(Number(b.dataset.del), 1); e.next = A.nextSetLoad(e, e.done, S.cfg); e.adj = ""; k = e.next || k; await saveDraft(); draw(sh); render(); return; }
      if (b.id === "logSet") {
        e.done.push({ kg: k, reps, rir }); vibrate(25);
        const prev = e.next; e.next = A.nextSetLoad(e, e.done, S.cfg);
        e.adj = e.next && prev && e.next !== prev ? (e.next < prev ? `Siguiente serie a <b>${kg(e.next)}</b>: la anterior costó más de lo previsto.` : `Siguiente serie a <b>${kg(e.next)}</b>: te sobró fuerza.`) : "";
        await saveDraft();
        const complete = e.done.length >= e.series;
        const nextEx = complete ? d.ex.find((x) => x.done.length < x.series) : e;
        closeSheet(); render();
        if (S.cfg.descansoAuto && nextEx) startTimer(e.rest, nextEx, d.ex.indexOf(nextEx));
        else if (!nextEx) toast("<b>Todo hecho.</b> Pulsa «Terminar y guardar».");
      }
    });
  } });
}

// ── Temporizador de descanso ──
function startTimer(secs, nextEx, nextIdx) {
  S.timer = { end: Date.now() + secs * 1000, total: secs, nextIdx, label: `${nextEx.ex} · serie ${nextEx.done.length + 1} · ${nextEx.next ? kg(nextEx.next) : "prueba"} × ${nextEx.tgt}`, open: true, notified: false };
  drawTimer(); tick();
}
function tick() {
  clearTimeout(tick._t); const t = S.timer; if (!t) return;
  const left = Math.max(0, Math.round((t.end - Date.now()) / 1000));
  const el = $("#tmLeft"); if (el) el.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  const arc = $("#tmArc"); if (arc) arc.style.strokeDashoffset = String(arc.dataset.c * (1 - left / t.total));
  const mini = $("#miniT b"); if (mini) mini.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  if (left <= 0) return timerDone();
  tick._t = setTimeout(tick, 250);
}
function timerDone() {
  const t = S.timer; if (!t) return;
  if (S.cfg.vibrar) vibrate([300, 120, 300, 120, 300]);
  if (document.hidden && !t.notified && navigator.serviceWorker && navigator.serviceWorker.controller && "Notification" in window && Notification.permission === "granted") { navigator.serviceWorker.controller.postMessage({ type: "rest-done", body: t.label }); t.notified = true; }
  const idx = t.nextIdx; S.timer = null; $("#timerLayer")?.remove(); miniTimer();
  if (!document.hidden && idx != null && S.draft) loggerSheet(idx);
}
function drawTimer() {
  $("#timerLayer")?.remove(); const t = S.timer; if (!t || !t.open) return miniTimer();
  const C = 2 * Math.PI * 130;
  const el = document.createElement("div"); el.className = "timer"; el.id = "timerLayer"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Descanso");
  el.innerHTML = `<div class="label">Descanso</div><div class="ring"><svg viewBox="0 0 280 280"><circle cx="140" cy="140" r="130" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="12"/>
    <circle id="tmArc" data-c="${C}" cx="140" cy="140" r="130" fill="none" stroke="#E5383B" stroke-width="12" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="0" style="filter:drop-shadow(0 0 10px rgba(229,56,59,.8));transition:stroke-dashoffset .25s linear"/></svg>
    <div class="t"><b id="tmLeft">0:00</b><span>restante</span></div></div>
    <div class="row"><button class="btn ghost small" data-tm="-15">−15 s</button><button class="btn ghost small" data-tm="15">+15 s</button></div>
    <div class="next">Siguiente: <b>${esc(t.label)}</b></div>
    <div class="row"><button class="btn ghost" data-tm="hide">Ocultar</button><button class="btn" data-tm="skip">Saltar descanso</button></div>`;
  document.body.appendChild(el); miniTimer(); tick();
}
function miniTimer() {
  $("#miniT")?.remove(); const t = S.timer; if (!t || t.open) return;
  const el = document.createElement("button"); el.id = "miniT"; el.className = "pill"; el.dataset.tm = "show";
  el.style.cssText = "position:fixed;z-index:35;left:50%;transform:translateX(-50%);bottom:calc(var(--nav-h) + 22px + var(--safe-b));padding:10px 16px;font-size:14px;background:rgba(24,12,14,.92)";
  el.innerHTML = `Descanso <b class="num" style="color:#fff">0:00</b>`; document.body.appendChild(el); tick();
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-tm]"); if (!b || !S.timer) return;
  const v = b.dataset.tm;
  if (v === "skip") { S.timer.end = Date.now(); return timerDone(); }
  if (v === "hide") { S.timer.open = false; $("#timerLayer")?.remove(); return miniTimer(); }
  if (v === "show") { S.timer.open = true; return drawTimer(); }
  S.timer.end += Number(v) * 1000; S.timer.total = Math.max(S.timer.total + Number(v), 1); tick();
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) { if (S.timer) tick(); if (S.draft) wakeLock(true); } });
async function wakeLock(on) {
  try {
    if (on && S.cfg.pantallaEncendida && "wakeLock" in navigator && !document.hidden) { if (!S.wake || S.wake.released) S.wake = await navigator.wakeLock.request("screen"); }
    else if (!on && S.wake) { await S.wake.release(); S.wake = null; }
  } catch (e) { /* sin bloqueo de pantalla */ }
}
async function askNotify() { try { if ("Notification" in window && Notification.permission === "default") await Notification.requestPermission(); } catch (e) { /* sin notificaciones */ } }

async function finishSession() {
  const d = S.draft; const done = d.ex.filter((e) => e.done.length);
  if (!done.length) return toast("Registra al menos una serie antes de guardar.");
  const prev = sets().filter((s) => s.fecha <= d.fecha);
  const prs = [];
  const setsOut = done.map((e) => {
    const best = Math.max(0, ...prev.filter((s) => s.ex === e.ex).map((s) => s.e));
    const mine = Math.max(...e.done.map((s) => A.e1rm(s.kg, s.reps, s.rir)));
    if (best > 0 && mine > best + 0.01) prs.push({ ex: e.ex, e: mine, d: mine - best });
    return { ex: e.ex, series: e.done };
  });
  const vol = setsOut.reduce((a, s) => a + s.series.reduce((x, y) => x + y.kg * y.reps, 0) * A.mult(s.ex, S.extra), 0);
  const fin = Date.now();
  const ses = { id: `${d.fecha}_${fin}`, fecha: d.fecha, dia: d.dia, sets: setsOut, prs: prs.length, vol: Math.round(vol), duracion: Math.round((fin - d.inicio) / 60000), readiness: d.readiness, fin };
  await db.put("sesiones", ses); S.draft = null; await saveDraft(); S.timer = null; $("#timerLayer")?.remove(); wakeLock(false);
  await load(); S.dayIdx = null; render();
  const bench = A.currentE1rm(BANCA, sets(), hoy(), S.cfg.semillas[BANCA]);
  openSheet(`<h2>Sesión guardada</h2><p class="muted small">${esc(ses.dia)} · ${ses.duracion} min</p>
    <div class="grid3" style="margin-top:14px"><div class="card kv"><span class="label">Series</span><span class="mid">${setsOut.reduce((a, s) => a + s.series.length, 0)}</span></div><div class="card kv"><span class="label">Volumen</span><span class="mid">${fmt(vol / 1000, 1)} t</span></div><div class="card kv"><span class="label">Récords</span><span class="mid hot">${prs.length}</span></div></div>
    ${prs.length ? `<div class="stack" style="margin-top:12px">${prs.map((p) => `<div class="note"><b>Récord en ${esc(p.ex)}</b>: 1RM estimado ${kg(p.e)} (${sign(p.d, 1, " kg")})</div>`).join("")}</div>` : ""}
    ${bench ? `<div class="card red" style="margin-top:12px"><span class="label">Press banca · barra equivalente</span><div class="between"><span class="big">${fmt(barra(bench), 1)} kg</span><span class="muted small">de ${S.cfg.objetivoBarra} kg</span></div></div>` : ""}
    <button class="btn block" style="margin-top:14px" data-sheet-close>Listo</button>`);
}

// ═════════ PROGRESO ═════════
const PERIODS = { "1M": 31, "3M": 92, "6M": 183, "1A": 366, Todo: 99999 };
function viewProgreso() {
  const all = sets(); const counts = {}; all.forEach((s) => (counts[s.ex] = (counts[s.ex] || 0) + 1));
  const exs = Object.keys(counts).sort((a, b) => (a === BANCA ? -1 : b === BANCA ? 1 : counts[b] - counts[a]));
  if (!exs.length) return { html: `${header("Progreso")}<div class="card empty">Aquí verás tu 1RM, récords y volumen cuando guardes tu primera sesión.</div>` };
  if (!S.prog.ex || !counts[S.prog.ex]) S.prog.ex = exs[0];
  const ex = S.prog.ex; const desde = A.addDays(hoy(), -PERIODS[S.prog.period]);
  const ps = A.perSession(ex, all.filter((s) => s.fecha >= desde)); const pw = A.perWeek(ps);
  const cur = A.currentE1rm(ex, all, hoy());
  const first = pw[0], last = pw[pw.length - 1];
  const pl = A.plateau(ex, all, hoy(), S.extra);
  const stTxt = { sube: ["Progresando", ""], estancado: ["Estancado", "grey"], baja: ["Retrocede", "grey"], datos: ["Faltan datos", "grey"] }[pl.status];
  const pr = ps.reduce((m, p) => (!m || p.kg > m.kg || (p.kg === m.kg && p.kgReps > m.reps) ? { kg: p.kg, reps: p.kgReps, fecha: p.fecha } : m), null);
  const w12 = []; const l0 = A.monday(hoy()); for (let i = 11; i >= 0; i--) { const w = A.addDays(l0, -7 * i); w12.push({ w, v: all.filter((s) => s.ex === ex && A.monday(s.fecha) === w).reduce((a, s) => a + s.vol, 0) }); }
  const ms = A.muscleSets(all, A.addDays(hoy(), -6), hoy(), S.extra); const mx = Math.max(22, ...Object.values(ms));
  const recent = S.sesiones.slice(-6).reverse();
  const html = `${header("Progreso")}
  <section class="stack">
    <div class="chips" role="tablist" aria-label="Ejercicio">${exs.map((e) => `<button class="chip" data-pex="${esc(e)}" aria-pressed="${e === ex}">${esc(e.length > 30 ? e.slice(0, 29) + "…" : e)}</button>`).join("")}</div>
    <div class="seg" role="tablist" aria-label="Periodo">${Object.keys(PERIODS).map((p) => `<button data-per="${p}" aria-pressed="${p === S.prog.period}">${p}</button>`).join("")}</div>
    <div class="card">
      <div class="between" style="align-items:flex-start"><div class="kv"><span class="label">1RM estimado</span><span class="big">${kg(cur)}</span>${ex === BANCA && cur ? `<span class="small muted">≈ ${fmt(barra(cur), 0)} kg con barra</span>` : ""}</div>
      <div style="text-align:right"><span class="pill ${stTxt[1]}">${stTxt[0]}</span>${pw.length > 1 ? `<div class="small hot num" style="margin-top:8px;font-weight:700">${sign(last.e - first.e, 1, " kg")} · ${sign(((last.e - first.e) / first.e) * 100, 1, " %")}</div>` : ""}</div></div>
      <div class="chart"><canvas id="cE"></canvas></div>
      ${pl.tips ? `<div class="note" style="margin-top:10px"><b>${esc(pl.text)}</b> ${esc(pl.tips.join(" "))}</div>` : `<p class="muted xs" style="margin:8px 0 0">${esc(pl.text)}</p>`}
    </div>
    <div class="grid2">
      <div class="card kv"><span class="label">Récord</span><span class="mid">${pr ? `${kg(pr.kg)} × ${pr.reps}` : "—"}</span><span class="xs muted">${pr ? esc(date(pr.fecha)) : ""}</span></div>
      <div class="card kv"><span class="label">Volumen semana</span><span class="mid">${fmt(w12[11].v / 1000, 2)} t</span><span class="xs muted">${w12[10].v ? sign(((w12[11].v / w12[10].v) - 1) * 100, 0, " %") + " vs anterior" : "kg × reps"}</span></div>
    </div>
    <div class="card"><h3>Volumen por semana</h3><div class="chart sm"><canvas id="cV"></canvas></div></div>
    <div class="card"><div class="between"><h3>Series por músculo · 7 días</h3><span class="xs muted">zona 10–20</span></div>
      <div class="bars" style="margin-top:12px">${GRUPOS.map((g) => `<div class="b"><span>${g}</span><span class="tr"><i style="width:${(ms[g] / mx) * 100}%;${ms[g] > 20 ? "background:var(--hot)" : ms[g] < 10 ? "opacity:.45" : ""}"></i><em style="left:${(10 / mx) * 100}%"></em></span><span class="n">${fmt(ms[g], ms[g] % 1 ? 1 : 0)}</span></div>`).join("")}</div></div>
    <div class="card"><h3>Últimas sesiones</h3><div class="list" style="margin-top:6px">${recent.map((s) => `<button data-ses="${esc(s.id)}"><div><div>${esc(s.dia)}</div><small>${esc(date(s.fecha, { weekday: "short", day: "numeric", month: "short" }))} · ${s.sets.reduce((a, x) => a + x.series.length, 0)} series · ${fmt((s.vol || 0) / 1000, 1)} t${s.prs ? ` · <span class="hot">${s.prs} PR</span>` : ""}${s.demo ? " · ejemplo" : ""}</small></div><span class="chev">${ICON.chev}</span></button>`).join("")}</div></div>
  </section>`;
  return { html, after: () => {
    chart("cE", { type: "line", data: { labels: pw.map((p) => date(p.fecha)), datasets: [line(pw.map((p) => Math.round(p.e * 10) / 10), { fill: true, backgroundColor: grad(0.25) })] },
      options: { scales: { x: axX(), y: axY(" kg", { grace: "10%" }) }, plugins: { tooltip: { callbacks: { label: (c) => " Mejor de la semana: " + kg(c.parsed.y) } } } } });
    chart("cV", { type: "bar", data: { labels: w12.map((x) => date(x.w)), datasets: [{ data: w12.map((x) => Math.round(x.v)), backgroundColor: w12.map((x, i) => (i === 11 ? "#FF6B6E" : "rgba(229,56,59,0.55)")), borderRadius: 6, barPercentage: 0.65 }] },
      options: { scales: { x: axX({ ticks: { maxTicksLimit: 4 } }), y: axY("", { beginAtZero: true, ticks: { maxTicksLimit: 4, callback: (v) => fmt(v / 1000, 1) + " t" } }) }, plugins: { tooltip: { callbacks: { label: (c) => " " + fmt(c.parsed.y, 0) + " kg" } } } } });
  } };
}
function sessionSheet(id) {
  const s = S.sesiones.find((x) => x.id === id); if (!s) return;
  openSheet(`<h2>${esc(s.dia)}</h2><p class="muted small">${esc(date(s.fecha, { weekday: "long", day: "numeric", month: "long" }))}${s.duracion ? " · " + s.duracion + " min" : ""}</p>
    <div class="stack" style="margin-top:12px">${s.sets.map((x) => `<div class="card" style="padding:12px 14px"><div style="font-weight:600;font-size:14px">${esc(x.ex)}</div><div class="muted small num" style="margin-top:4px">${x.series.map((y) => `${fmt(y.kg, y.kg % 1 ? 1 : 0)}×${y.reps}`).join(" · ")}</div></div>`).join("")}
    <button class="btn ghost block" id="delSes">Borrar sesión</button></div>`, { onOpen: (sh) => $("#delSes", sh).addEventListener("click", () => confirmSheet("Borrar sesión", "Se borrará esta sesión de tu historial. No se puede deshacer.", "Borrar", async () => { await db.del("sesiones", id); await load(); render(); toast("Sesión borrada."); })) });
}

// ═════════ PLAN 100 KG ═════════
function viewPlan() {
  if (!S.cfg.inicio) return viewWelcome();
  const all = sets(); const pj = A.benchProjection(all, S.cfg, hoy()); const wk = A.planWeek(hoy(), S.cfg);
  const pct = pj.cur ? Math.min(1, pj.cur / pj.goal) : 0;
  const benchRow = days().flatMap((d) => d.rows).find((r) => r.plan) || { ex: BANCA, series: 4, rmin: 5, rmax: 8, rir: 1, plan: true };
  const pres = A.prescribe(benchRow, { sets: all, hoy: hoy(), cfg: S.cfg, extra: S.extra });
  const oneRm = pres.oneRm;
  const ahead = [];
  for (let k = 0; k < 4; k++) {
    const idx = (wk.idx + k) % 12; const p = PLAN_12[idx]; const tgt = A.targetReps(p[2], p[3]);
    const e = oneRm ? oneRm * Math.pow(1.005, k) : null;
    ahead.push({ n: idx + 1, fase: p[0], txt: `${p[1]} × ${tgt}${p[3] > tgt ? "–" + p[3] : ""} @ RIR ${p[4]}`, kg: e ? A.roundDb(A.loadFor(e, tgt, p[4]), S.cfg.inc, S.cfg.minDb || S.cfg.inc, S.cfg.maxDb) : null, nota: p[5], lunes: A.addDays(wk.lunes, 7 * k) });
  }
  const need1 = S.cfg.objetivoBarra / (2 * S.cfg.factor);
  const eqRows = [1, 3, 5, 8].map((r) => [r, A.loadFor(need1, r, 0), oneRm ? A.loadFor(oneRm, r, 0) : null]);
  const proj = []; if (pj.cur && pj.slope > 0.05) { for (let k = 0; k <= 20; k++) { const v = pj.cur + pj.slope * k; proj.push({ fecha: A.addDays(A.monday(hoy()), 7 * k), v: Math.min(v, pj.goal * 1.02) }); if (v >= pj.goal) break; } }
  const labels = [...new Set(pj.weeks.map((w) => w.fecha).concat(proj.map((p) => p.fecha)))].sort();
  const html = `${header("Plan 100 kg", "Press de banca con barra equivalente · mancuerna × 2 × " + fmt(S.cfg.factor, 2))}
  <section class="stack">
    <div class="card red"><div class="row" style="gap:18px;align-items:center">
      <div class="ringwrap">${ringSvg(pct, 150, 12, `<div class="t"><b class="big" style="font-size:30px">${pj.cur ? fmt(pj.cur, 1) : "—"}</b><span class="xs muted">de ${pj.goal} kg</span></div>`)}</div>
      <div class="stack" style="gap:10px;min-width:0">
        <div class="kv"><span class="label">Faltan</span><span class="mid">${pj.cur ? kg(Math.max(0, pj.goal - pj.cur)) : "—"}</span></div>
        <div class="kv"><span class="label">Llegada estimada</span><span class="mid" style="font-size:18px">${pj.cur >= pj.goal ? "¡Conseguido!" : pj.eta ? esc(date(pj.eta, { month: "short", year: "numeric" })) : "—"}</span><span class="xs muted">${pj.eta ? "entre " + esc(date(pj.etaMin, { month: "short" })) + " y " + (pj.etaMax ? esc(date(pj.etaMax, { month: "short", year: "2-digit" })) : "más tarde") : "Necesito 3 semanas de press para estimarla"}</span></div>
      </div></div>
      <div class="divider"></div>
      <div class="grid2"><div class="kv"><span class="label">Ritmo actual</span><span class="num" style="font-weight:700">${pj.slope != null ? sign(pj.slope, 2, " kg/sem") : "—"}</span></div><div class="kv"><span class="label">Necesario</span><span class="num" style="font-weight:700">${pj.needed ? fmt(pj.needed, 2) + " kg/sem" : "—"}</span><span class="xs muted">${S.cfg.fechaObjetivo ? "para " + esc(date(S.cfg.fechaObjetivo, { month: "short", year: "numeric" })) : ""}</span></div></div>
    </div>
    ${pj.flojo ? `<div class="note"><b>Tus 2 últimas semanas de press rinden por debajo de tu mejor marca.</b> Es señal de fatiga: repite esta semana con la misma carga o haz ya la descarga.<div class="row" style="margin-top:10px"><button class="btn small" data-act="repeat">Repetir semana</button><button class="btn ghost small" data-act="restart">Reiniciar bloque</button></div></div>` : ""}
    <div class="card"><div class="between"><h3>Bloque de 12 semanas</h3><span class="pill">${esc(wk.fase)}</span></div>
      <div class="weeks" style="margin-top:12px">${PLAN_12.map((p, i) => `<i class="${i === wk.idx ? "cur" : ""}" style="background:${FASE_COLOR[p[0]]}" title="Semana ${i + 1} · ${p[0]}">${i + 1}</i>`).join("")}</div>
      <div class="row xs muted" style="flex-wrap:wrap;gap:10px;margin-top:10px">${Object.entries(FASE_COLOR).map(([f, c]) => `<span class="row" style="gap:5px"><i style="width:9px;height:9px;border-radius:3px;background:${c}"></i>${f}</span>`).join("")}</div>
      <div class="divider"></div>
      <div class="stack" style="gap:10px">${ahead.map((a, k) => `<div class="between" style="${k === 0 ? "" : "opacity:.75"}"><div><div style="font-weight:${k === 0 ? 700 : 600}">${k === 0 ? "Esta semana" : "Semana " + a.n} · ${esc(a.fase)}</div><div class="small muted">${esc(a.txt)}${k === 0 ? " · " + esc(a.nota) : ""}</div></div><div class="kg mid" style="font-size:18px">${a.kg ? kg(a.kg) : "—"}</div></div>`).join("")}</div>
      <p class="xs dim" style="margin:12px 0 0">Kg por mancuerna. Se recalculan cada semana con tu 1RM real; en la sesión se ajustan serie a serie.</p>
    </div>
    <div class="card"><h3>Evolución y proyección</h3><div class="chart"><canvas id="cP"></canvas></div></div>
    <div class="card"><h3>Qué necesitas con mancuernas</h3><p class="muted xs" style="margin:4px 0 10px">Peso por mancuerna al fallo para igualar ${S.cfg.objetivoBarra} kg con barra, frente a tu nivel de hoy.</p>
      <div class="stack" style="gap:8px">${eqRows.map(([r, n, t]) => `<div class="between num"><span class="muted">${r} rep${r > 1 ? "s" : ""}</span><span><b class="hot">${kg(Math.round(n * 2) / 2)}</b> <span class="muted small">· hoy ${t ? kg(Math.round(t * 2) / 2) : "—"}</span></span></div>`).join("")}</div></div>
    <div class="row"><button class="btn ghost small" data-act="goal">Cambiar objetivo</button><button class="btn ghost small" data-act="restart">Reiniciar bloque</button></div>
  </section>`;
  return { html, after: () => {
    const real = labels.map((f) => { const w = pj.weeks.find((x) => x.fecha === f); return w ? Math.round(w.v * 10) / 10 : null; });
    const pr = labels.map((f) => { const p = proj.find((x) => x.fecha === f); return p ? Math.round(p.v * 10) / 10 : null; });
    chart("cP", { type: "line", data: { labels: labels.map((f) => date(f)), datasets: [
      line(real, { fill: true, backgroundColor: grad(0.22) }),
      line(pr, { borderColor: "rgba(255,107,110,0.9)", borderDash: [6, 6], borderWidth: 2, glow: false, halo: false }),
      { data: labels.map(() => pj.goal), borderColor: "rgba(245,240,240,0.35)", borderWidth: 1.5, borderDash: [3, 4], pointRadius: 0, fill: false },
    ] }, options: { scales: { x: axX(), y: axY(" kg", { grace: "4%" }) }, plugins: { tooltip: { callbacks: { label: (c) => [" Real ", " Proyección ", " Objetivo "][c.datasetIndex] + kg(c.parsed.y) } } } } });
  } };
}
function goalSheet() {
  openSheet(`<h2>Objetivo</h2><div class="stack" style="margin-top:12px">
    <label class="field"><span>Press banca con barra (kg)</span><input class="in" id="gKg" type="number" inputmode="decimal" value="${S.cfg.objetivoBarra}"></label>
    <label class="field"><span>Fecha objetivo</span><input class="in" id="gF" type="date" value="${esc(S.cfg.fechaObjetivo || "")}"></label>
    <label class="field"><span>Factor mancuernas → barra</span><input class="in" id="gFa" type="number" inputmode="decimal" step="0.01" value="${S.cfg.factor}"></label>
    <p class="xs dim" style="margin:0">Con mancuernas se levanta un 15-20 % menos que con barra; 1,20 es un buen punto de partida.</p>
    <button class="btn block" id="gOk">Guardar</button></div>`, { onOpen: (sh) => $("#gOk", sh).addEventListener("click", async () => { await saveCfg({ objetivoBarra: Number($("#gKg", sh).value) || 100, fechaObjetivo: $("#gF", sh).value || null, factor: Number($("#gFa", sh).value) || 1.2 }); closeSheet(); render(); toast("Objetivo guardado."); }) });
}

// ═════════ CUERPO ═════════
function viewCuerpo() {
  const tr = A.weightTrend(S.cuerpo); const rate = A.weightRate(tr);
  const lastG = [...S.cuerpo].reverse().find((c) => c.grasa != null && c.grasa !== "");
  const lastM = [...S.cuerpo].reverse().find((c) => c.musculo != null && c.musculo !== "");
  const ff = lastG ? A.ffmi(lastG.peso, lastG.grasa, S.cfg.altura) : null;
  const lvl = ff == null ? -1 : FFMI_LIMITS.findIndex((l, i) => ff >= l && ff < FFMI_LIMITS[i + 1]);
  const t = tr[tr.length - 1];
  const html = `${header("Cuerpo")}
  <section class="stack">
    ${tr.length ? `<div class="card">
      <div class="between" style="align-items:flex-start"><div class="kv"><span class="label">Peso de tendencia</span><span class="big">${kg(Math.round(t.trend * 10) / 10)}</span><span class="xs muted">Última báscula ${kg(t.peso)} · ${esc(date(t.fecha))}</span></div>
      ${rate ? `<div style="text-align:right"><span class="pill">${sign(rate.kgWk, 2, " kg/sem")}</span><div class="xs muted" style="margin-top:6px">${sign(rate.pct, 2, " %")} del peso</div></div>` : ""}</div>
      <div class="chart"><canvas id="cW"></canvas></div>
      ${rate ? `<div class="note" style="margin-top:10px">${esc(rate.advice)}</div>` : `<p class="xs muted" style="margin:8px 0 0">Con 2 semanas de pesajes te digo si tu ritmo es bueno para ganar músculo.</p>`}
    </div>
    <div class="grid3"><div class="card kv"><span class="label">Grasa</span><span class="mid">${lastG ? fmt(lastG.grasa) + "%" : "—"}</span></div><div class="card kv"><span class="label">Músculo</span><span class="mid">${lastM ? fmt(lastM.musculo) + "%" : "—"}</span></div><div class="card kv"><span class="label">FFMI</span><span class="mid hot">${ff ? fmt(ff, 1) : "—"}</span></div></div>
    ${ff ? `<div class="card"><div class="between"><h3>FFMI</h3><span class="small muted">${esc(FFMI_TBL[lvl] ? FFMI_TBL[lvl][1] : "")}</span></div><div class="scale"><span class="mk" style="left:${Math.max(3, Math.min(97, ((ff - 15) / 15) * 100))}%">${fmt(ff, 1)}</span></div><div class="between xs dim num"><span>15</span><span>20</span><span>25</span><span>30</span></div><p class="xs dim" style="margin:10px 0 0">Masa magra ÷ altura², ajustado a 1,80 m. Por encima de 25 es muy raro sin fármacos (Kouri, 1995).</p></div>` : ""}
    <div class="card"><h3>Medidas</h3><div class="chips" style="margin-top:10px">${MEDIDAS.map(([k, n]) => `<button class="chip" data-med="${k}" aria-pressed="${S.medTab === k}">${n}</button>`).join("")}</div><div class="chart sm"><canvas id="cM"></canvas></div></div>` : `<div class="card empty">Registra tu peso una o dos veces por semana, en ayunas. Con eso calculo tu tendencia real, sin el ruido del día a día.</div>`}
    <button class="btn block" data-act="body">+ Registrar medición</button>
    ${S.cuerpo.length ? `<div class="card"><h3>Historial</h3><div class="list" style="margin-top:6px">${S.cuerpo.slice(-6).reverse().map((c) => `<button data-body="${esc(c.fecha)}"><div><div class="num">${kg(c.peso)}${c.grasa != null && c.grasa !== "" ? ` · ${fmt(c.grasa)} %` : ""}</div><small>${esc(date(c.fecha, { weekday: "short", day: "numeric", month: "short" }))}${c.demo ? " · ejemplo" : ""}</small></div><span class="chev">${ICON.chev}</span></button>`).join("")}</div></div>` : ""}
  </section>`;
  return { html, after: () => {
    if (!tr.length) return;
    chart("cW", { type: "line", data: { labels: tr.map((p) => date(p.fecha)), datasets: [
      line(tr.map((p) => Math.round(p.trend * 10) / 10), { fill: true, backgroundColor: grad(0.2) }),
      { data: tr.map((p) => p.peso), showLine: false, pointRadius: 3, pointBackgroundColor: "rgba(245,240,240,0.55)", pointBorderWidth: 0 },
    ] }, options: { scales: { x: axX(), y: axY(" kg", { grace: "8%" }) }, plugins: { tooltip: { callbacks: { label: (c) => (c.datasetIndex ? " Báscula " : " Tendencia ") + kg(c.parsed.y) } } } } });
    const md = S.cuerpo.filter((c) => c[S.medTab]);
    chart("cM", { type: "line", data: { labels: md.map((c) => date(c.fecha)), datasets: [line(md.map((c) => Number(c[S.medTab])), { fill: true, backgroundColor: grad(0.18) })] }, options: { scales: { x: axX(), y: axY(" cm", { grace: "10%" }) } } });
  } };
}
function bodySheet(fecha) {
  const c = S.cuerpo.find((x) => x.fecha === fecha) || { fecha: hoy(), peso: (S.cuerpo[S.cuerpo.length - 1] || {}).peso || 75 };
  let p = Number(c.peso) || 75;
  openSheet(`<h2>${fecha ? "Editar medición" : "Nueva medición"}</h2><div class="stack" style="margin-top:12px">
    <label class="field"><span>Fecha</span><input class="in" type="date" id="bF" value="${esc(c.fecha)}"></label>
    <div class="stepper"><button data-p="-1" aria-label="Menos">−</button><div class="v"><b class="num" id="bP">${fmt(p, 1)}</b><small>kg en ayunas</small></div><button data-p="1" aria-label="Más">+</button></div>
    <div class="grid2"><label class="field"><span>% grasa</span><input class="in" id="bG" type="number" inputmode="decimal" step="0.1" value="${c.grasa ?? ""}"></label><label class="field"><span>% músculo</span><input class="in" id="bM" type="number" inputmode="decimal" step="0.1" value="${c.musculo ?? ""}"></label></div>
    <details><summary class="muted small" style="cursor:pointer;padding:6px 0">Medidas (cm)</summary><div class="grid2" style="margin-top:8px">${MEDIDAS.map(([k, n]) => `<label class="field"><span>${n}</span><input class="in" id="b_${k}" type="number" inputmode="decimal" step="0.1" value="${c[k] ?? ""}"></label>`).join("")}</div></details>
    <button class="btn block" id="bOk">Guardar</button>${fecha ? '<button class="btn ghost block" id="bDel">Borrar</button>' : ""}</div>`, { onOpen: (sh) => {
    sh.addEventListener("click", async (e) => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.p) { p = Math.round((p + Number(b.dataset.p) * 0.1) * 10) / 10; $("#bP", sh).textContent = fmt(p, 1); vibrate(6); return; }
      if (b.id === "bOk") {
        const num = (id) => { const v = $(id, sh).value; return v === "" ? null : Number(v); };
        const o = { fecha: $("#bF", sh).value || hoy(), peso: p, grasa: num("#bG"), musculo: num("#bM") };
        MEDIDAS.forEach(([k]) => (o[k] = num("#b_" + k)));
        if (fecha && fecha !== o.fecha) await db.del("cuerpo", fecha);
        await db.put("cuerpo", o); await load(); closeSheet(); render(); toast("Medición guardada.");
      }
      if (b.id === "bDel") { await db.del("cuerpo", fecha); await load(); closeSheet(); render(); toast("Medición borrada."); }
    });
  } });
}

// ═════════ MÁS ═════════
function viewMas() {
  const sub = { rutina: subRutina, biblioteca: subBiblioteca, asistencia: subAsistencia, ajustes: subAjustes, copia: subCopia, ayuda: subAyuda }[S.sub];
  if (sub) return sub();
  const standalone = matchMedia("(display-mode: standalone)").matches;
  const items = [
    ["rutina", ICON.rut, "Rutina", "Días, ejercicios, series y plantillas"],
    ["biblioteca", ICON.lib, "Biblioteca", `${allLib().length} ejercicios con mancuernas y banco`],
    ["asistencia", ICON.cal, "Asistencia", "Calendario, racha y adherencia"],
    ["ajustes", ICON.cfg, "Ajustes", "Objetivo, mancuernas, días y avisos"],
    ["copia", ICON.save, "Copia de seguridad", S.meta.lastBackup ? "Última: " + date(S.meta.lastBackup.slice(0, 10)) : "Exporta tus datos a un archivo"],
    ["ayuda", ICON.help, "Cómo funciona", "Los algoritmos, explicados"],
  ];
  const html = `${header("Más")}<section class="stack"><div class="card" style="padding:4px 14px"><div class="list">${items.map(([k, ic, t, s]) => `<button data-go-sub="mas/${k}"><span class="ic">${ic}</span><div>${t}<small>${esc(s)}</small></div><span class="chev">${ICON.chev}</span></button>`).join("")}
    ${standalone ? "" : `<button data-act="install"><span class="ic">${ICON.inst}</span><div>Instalar la app<small>${S.installEvt ? "Añádela a tu pantalla de inicio" : "Chrome › menú ⋮ › Instalar aplicación"}</small></div><span class="chev">${ICON.chev}</span></button>`}</div></div>
    <p class="xs dim" style="text-align:center">Gym 100 · tus datos viven solo en este móvil</p></section>`;
  return { html };
}
function subRutina() {
  const ds = days(); if (S.rutDay >= ds.length) S.rutDay = 0; const d = ds[S.rutDay];
  const ws = {}; GRUPOS.forEach((g) => (ws[g] = 0));
  ds.forEach((dd) => (dd.rows || []).forEach((r) => { const i = info(r.ex); if (!i) return; const n = Number(r.series) || 0; const v = Number(dd.veces) || 1; ws[i[1]] += n * v; String(i[2] || "").split(",").map((x) => x.trim()).filter(Boolean).forEach((g) => { if (ws[g] != null) ws[g] += 0.5 * n * v; }); }));
  const mx = Math.max(22, ...Object.values(ws));
  const html = `${header("Rutina", "Toca un ejercicio para editarlo. Se guarda al momento.", true)}
  <section class="stack">
    <div class="chips">${Object.entries(TEMPLATES).map(([k, t]) => `<button class="chip" data-tpl="${k}">${esc(t.name)}</button>`).join("")}</div>
    <div class="chips">${ds.map((x, i) => `<button class="chip" data-rday="${i}" aria-pressed="${i === S.rutDay}">${esc(x.name)}</button>`).join("")}<button class="chip" data-act="addday">+ Día</button></div>
    <div class="card"><div class="between"><h3>${esc(d.name)}</h3><button class="link" data-act="dayname">Renombrar</button></div><div class="divider"></div>
      <div class="stack" style="gap:6px">${(d.rows || []).map((r, i) => `<button class="setline" data-row="${i}" style="grid-template-columns:34px 1fr auto;text-align:left;color:inherit"><span class="n">${esc(r.block || i + 1)}</span><span><span style="font-weight:600">${esc(r.ex)}</span><br><span class="xs muted">${r.series} × ${r.rmin}–${r.rmax} · RIR ${r.rir} · ${esc(r.rest || "")}${r.plan ? " · plan 100" : ""}</span></span><span class="chev">${ICON.chev}</span></button>`).join("") || `<div class="empty">Sin ejercicios.</div>`}</div>
      <div class="row" style="margin-top:12px;flex-wrap:wrap"><button class="btn small" data-act="addrow">+ Ejercicio</button>${ds.length > 1 ? '<button class="btn ghost small" data-act="delday">Quitar día</button>' : ""}</div></div>
    <div class="card"><div class="between"><h3>Series por semana</h3><span class="xs muted">zona 10–20</span></div><div class="bars" style="margin-top:12px">${GRUPOS.map((g) => `<div class="b"><span>${g}</span><span class="tr"><i style="width:${(ws[g] / mx) * 100}%;${ws[g] > 20 ? "background:var(--hot)" : ws[g] < 10 ? "opacity:.45" : ""}"></i><em style="left:${(10 / mx) * 100}%"></em></span><span class="n">${fmt(ws[g], ws[g] % 1 ? 1 : 0)}</span></div>`).join("")}</div></div>
  </section>`;
  return { html };
}
async function saveRutina(ds) { S.rutina = { days: ds }; await db.setKv("rutina", S.rutina); }
function rowSheet(i) {
  const ds = structuredClone(days()); const d = ds[S.rutDay]; const isNew = i == null;
  const r = isNew ? { ex: BANCA, series: 3, rmin: 8, rmax: 12, rir: 1, rest: "90 s", block: "" } : d.rows[i];
  const groups = {}; allLib().forEach((e) => (groups[e[1]] = groups[e[1]] || []).push(e[0]));
  const num = (id, label, v, min, max) => `<label class="field"><span>${label}</span><input class="in" id="${id}" type="number" inputmode="numeric" min="${min}" max="${max}" value="${v}"></label>`;
  openSheet(`<h2>${isNew ? "Añadir ejercicio" : "Editar ejercicio"}</h2><div class="stack" style="margin-top:12px">
    <label class="field"><span>Ejercicio</span><select class="in" id="rEx">${GRUPOS.filter((g) => groups[g]).map((g) => `<optgroup label="${g}">${groups[g].map((n) => `<option${n === r.ex ? " selected" : ""}>${esc(n)}</option>`).join("")}</optgroup>`).join("")}</select></label>
    <div class="grid2">${num("rS", "Series", r.series, 1, 8)}${num("rRir", "RIR objetivo", r.rir, 0, 4)}${num("rMin", "Reps mínimas", r.rmin, 1, 40)}${num("rMax", "Reps máximas", r.rmax, 1, 40)}</div>
    <div class="grid2"><label class="field"><span>Descanso</span><select class="in" id="rRest">${["60 s", "75 s", "90 s", "2 min", "2-3 min", "3 min", "4 min"].map((x) => `<option${x === r.rest ? " selected" : ""}>${x}</option>`).join("")}</select></label><label class="field"><span>Superserie (A1, A2…)</span><input class="in" id="rB" value="${esc(r.block || "")}" maxlength="3"></label></div>
    <div class="between"><div><div style="font-weight:600">Sigue el plan 100 kg</div><div class="xs muted">Series, reps y RIR del bloque de 12 semanas</div></div><button class="switch" id="rPlan" role="switch" aria-checked="${!!r.plan}" aria-label="Sigue el plan"></button></div>
    <button class="btn block" id="rOk">Guardar</button>${isNew ? "" : `<div class="grid3"><button class="btn ghost small" id="rUp">Subir</button><button class="btn ghost small" id="rDown">Bajar</button><button class="btn ghost small" id="rDel">Quitar</button></div>`}</div>`, { onOpen: (sh) => {
    sh.addEventListener("click", async (e) => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.id === "rPlan") { b.setAttribute("aria-checked", String(b.getAttribute("aria-checked") !== "true")); return; }
      if (b.id === "rOk") {
        const o = { ex: $("#rEx", sh).value, series: Number($("#rS", sh).value) || 3, rmin: Number($("#rMin", sh).value) || 8, rmax: Math.max(Number($("#rMax", sh).value) || 12, Number($("#rMin", sh).value) || 8), rir: Math.min(4, Math.max(0, Number($("#rRir", sh).value) || 0)), rest: $("#rRest", sh).value, block: $("#rB", sh).value.trim().toUpperCase(), plan: $("#rPlan", sh).getAttribute("aria-checked") === "true" };
        if (isNew) d.rows.push(o); else d.rows[i] = o;
      } else if (b.id === "rDel") d.rows.splice(i, 1);
      else if (b.id === "rUp" && i > 0) [d.rows[i - 1], d.rows[i]] = [d.rows[i], d.rows[i - 1]];
      else if (b.id === "rDown" && i < d.rows.length - 1) [d.rows[i + 1], d.rows[i]] = [d.rows[i], d.rows[i + 1]];
      else return;
      await saveRutina(ds); closeSheet(); render();
    });
  } });
}
function subBiblioteca() {
  const q = S.libQ.toLowerCase(); const custom = new Set(S.extra.map((e) => e[0]));
  const items = allLib().filter((e) => (S.libGroup === "Todos" || e[1] === S.libGroup) && (!q || (e[0] + " " + e[1]).toLowerCase().includes(q)));
  const st = (n) => "★".repeat(n) + "☆".repeat(5 - n);
  const html = `${header("Biblioteca", `${allLib().length} ejercicios elegidos por estabilidad y evidencia de hipertrofia`, true)}
  <section class="stack">
    <input class="in" id="libQ" type="search" placeholder="Buscar ejercicio" value="${esc(S.libQ)}" aria-label="Buscar ejercicio">
    <div class="chips">${["Todos"].concat(GRUPOS).map((g) => `<button class="chip" data-lg="${g}" aria-pressed="${g === S.libGroup}">${g}</button>`).join("")}</div>
    <div id="libList" class="stack">${items.map((e) => `<div class="card libcard"><div class="between" style="align-items:flex-start"><h3>${esc(e[0])}</h3><span class="pill">${esc(e[1])}</span></div>
      <div class="xs muted">${esc(e[4])} · ${esc(e[3])} · ${esc(e[6])} reps${e[2] ? " · también " + esc(e[2]) : ""}</div>
      <div class="row xs muted" style="gap:14px"><span>Estabilidad <span class="stars">${st(e[7])}</span></span><span>Hipertrofia <span class="stars">${st(e[8])}</span></span></div>
      <div class="small" style="line-height:1.45">${esc(e[9])}</div><div class="small muted" style="line-height:1.45">${esc(e[10])}</div>
      ${custom.has(e[0]) ? `<button class="link" data-delex="${esc(e[0])}" style="justify-self:start">Quitar</button>` : ""}</div>`).join("") || `<div class="empty">Ningún ejercicio coincide.</div>`}</div>
    <button class="btn ghost block" data-act="addex">+ Ejercicio propio</button>
  </section>`;
  return { html };
}
function exSheet() {
  const sel = (id, o) => `<select class="in" id="${id}">${o.map((x) => `<option>${x}</option>`).join("")}</select>`;
  openSheet(`<h2>Ejercicio propio</h2><div class="stack" style="margin-top:12px"><label class="field"><span>Nombre</span><input class="in" id="xN"></label>
    <div class="grid2"><label class="field"><span>Grupo</span>${sel("xG", GRUPOS)}</label><label class="field"><span>Tipo</span>${sel("xT", ["Compuesto", "Aislamiento"])}</label>
    <label class="field"><span>Banco</span>${sel("xB", ["Plano", "Inclinado 30°", "Inclinado 45°", "Respaldo 80-90°", "Sin banco"])}</label><label class="field"><span>Mancuernas</span>${sel("xM", ["2", "1"])}</label></div>
    <label class="field"><span>Secundarios (separados por comas)</span><input class="in" id="xS" placeholder="Tríceps, Hombro"></label>
    <label class="field"><span>Técnica clave</span><input class="in" id="xC"></label><button class="btn block" id="xOk">Añadir</button></div>`, { onOpen: (sh) => $("#xOk", sh).addEventListener("click", async () => {
    const n = $("#xN", sh).value.trim(); if (!n) return toast("Ponle nombre.");
    if (info(n)) return toast("Ya existe un ejercicio con ese nombre.");
    S.extra = S.extra.concat([[n, $("#xG", sh).value, $("#xS", sh).value.trim(), $("#xT", sh).value, $("#xB", sh).value, Number($("#xM", sh).value), "8-12", 4, 4, "Ejercicio propio.", $("#xC", sh).value.trim()]]);
    await db.setKv("biblioteca", S.extra); closeSheet(); render(); toast("Ejercicio añadido.");
  }) });
}
function subAsistencia() {
  const fechas = [...new Set(S.sesiones.map((s) => s.fecha))].sort(); const set = new Set(fechas); const prd = new Set(S.sesiones.filter((s) => s.prs).map((s) => s.fecha));
  const st = A.streaks(fechas, S.cfg, hoy()); const m0 = A.iso(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const enMes = fechas.filter((f) => f >= m0).length, plMes = A.plannedDays(m0, hoy(), S.cfg);
  const d12 = A.addDays(A.monday(hoy()), -77); const en12 = fechas.filter((f) => f >= d12).length, pl12 = A.plannedDays(d12, hoy(), S.cfg);
  const enSem = fechas.filter((f) => f >= A.monday(hoy())).length;
  const start = A.addDays(A.monday(hoy()), -7 * 25); const plan = new Set(S.cfg.dias || []); const ini = S.cfg.inicio || fechas[0] || hoy();
  let cells = ""; for (let c = 0; c < 26; c++) for (let r = 0; r < 7; r++) { const d = A.addDays(start, c * 7 + r); let cl = ""; if (d > hoy()) cl = "out"; else if (set.has(d)) cl = prd.has(d) ? "l3" : "l2"; else if (d === hoy()) cl = "l4"; else if (d >= ini && plan.has(A.dow(d))) cl = "l1"; cells += `<i class="${cl}" ${cl === "out" ? 'style="visibility:hidden"' : ""} title="${esc(date(d))}"></i>`; }
  const k = [["Racha", st.cur + " sem", `semanas con ${S.cfg.dps}+ sesiones`], ["Mejor racha", st.best + " sem", "semanas seguidas"], ["Esta semana", `${enSem}/${S.cfg.dps}`, "sesiones"], ["Este mes", plMes ? Math.round(Math.min(1, enMes / plMes) * 100) + " %" : "—", `${enMes} de ${plMes} días`], ["12 semanas", pl12 ? Math.round(Math.min(1, en12 / pl12) * 100) + " %" : "—", "adherencia"], ["Total", fechas.length, "sesiones"]];
  const Y = new Date().getFullYear(); const ses = [], pl = [];
  for (let m = 0; m < 12; m++) { const a = A.iso(new Date(Y, m, 1)), b = A.iso(new Date(Y, m + 1, 0)); ses.push(fechas.filter((f) => f >= a && f <= b).length); pl.push(a > hoy() ? 0 : A.plannedDays(a, b < hoy() ? b : hoy(), S.cfg)); }
  const html = `${header("Asistencia", "", true)}<section class="stack">
    <div class="grid3">${k.map(([l, v, s]) => `<div class="card kv" style="padding:12px"><span class="label">${l}</span><span class="mid">${v}</span><span class="xs muted">${s}</span></div>`).join("")}</div>
    <div class="card"><h3>Últimos 6 meses</h3><div class="heat" style="margin-top:12px">${cells}</div>
      <div class="row xs muted" style="flex-wrap:wrap;gap:12px;margin-top:10px"><span class="row" style="gap:5px"><i style="width:10px;height:10px;border-radius:3px;background:var(--red-2)"></i>Entreno</span><span class="row" style="gap:5px"><i style="width:10px;height:10px;border-radius:3px;background:var(--hot)"></i>Con récord</span><span class="row" style="gap:5px"><i style="width:10px;height:10px;border-radius:3px;background:rgba(122,12,16,.6)"></i>Planificado sin entrenar</span></div></div>
    <div class="card"><h3>${Y} · sesiones vs planificadas</h3><div class="chart sm"><canvas id="cA"></canvas></div></div></section>`;
  return { html, after: () => {
    const h = $(".heat"); if (h) h.scrollLeft = h.scrollWidth;
    chart("cA", { type: "bar", data: { labels: MESES.map((m) => m[0].toUpperCase()), datasets: [{ data: ses, backgroundColor: "#E5383B", borderRadius: 5, barPercentage: 0.75, categoryPercentage: 0.7 }, { data: pl, backgroundColor: "rgba(255,255,255,0.1)", borderRadius: 5, barPercentage: 0.75, categoryPercentage: 0.7 }] },
      options: { scales: { x: axX({ ticks: { maxTicksLimit: 12 } }), y: axY("", { beginAtZero: true, ticks: { precision: 0, maxTicksLimit: 4 } }) } } });
  } };
}
const CFG_FIELDS = [["nombre", "Nombre", "text"], ["altura", "Altura (m)", "number", "0.01"], ["inc", "Salto entre mancuernas (kg)", "number", "0.5"], ["minDb", "Mancuerna más ligera (kg)", "number", "0.5"], ["maxDb", "Mancuerna más pesada (kg)", "number", "1"], ["dps", "Sesiones por semana", "number", "1"], ["descargaCada", "Descarga cada (semanas)", "number", "1"], ["planInicio", "Inicio del bloque de 12 semanas", "date"]];
const TOGGLES = [["descansoAuto", "Temporizador de descanso automático"], ["vibrar", "Vibrar al acabar el descanso"], ["pantallaEncendida", "Pantalla encendida durante el entreno"], ["calentamiento", "Mostrar series de calentamiento"]];
function subAjustes() {
  const c = S.cfg;
  const html = `${header("Ajustes", "", true)}<section class="stack">
    <div class="card stack">${CFG_FIELDS.map(([k, l, t, s]) => `<label class="field"><span>${l}</span><input class="in" id="c_${k}" type="${t}"${s ? ` step="${s}" inputmode="decimal"` : ""} value="${esc(c[k] ?? "")}"></label>`).join("")}
      <div class="field"><span>Días planificados</span><div class="chips" id="cDias">${["L", "M", "X", "J", "V", "S", "D"].map((d, i) => `<button class="chip" data-cd="${i + 1}" aria-pressed="${(c.dias || []).includes(i + 1)}">${d}</button>`).join("")}</div></div></div>
    <div class="card stack">${TOGGLES.map(([k, l]) => `<div class="between"><span style="font-weight:600;font-size:14px">${l}</span><button class="switch" data-tg="${k}" role="switch" aria-checked="${!!c[k]}" aria-label="${l}"></button></div>`).join("")}
      <div class="between"><span style="font-weight:600;font-size:14px">Avisos con la app cerrada<br><span class="xs muted" style="font-weight:500">${"Notification" in window ? (Notification.permission === "granted" ? "Activados" : Notification.permission === "denied" ? "Bloqueados en el navegador" : "Sin activar") : "No disponibles"}</span></span>${"Notification" in window && Notification.permission === "default" ? '<button class="btn small" data-act="notify">Activar</button>' : ""}</div></div>
    <button class="btn block" data-act="savecfg">Guardar ajustes</button></section>`;
  return { html };
}
function subCopia() {
  const html = `${header("Copia de seguridad", "Tus datos solo viven en este móvil. Guarda una copia de vez en cuando.", true)}<section class="stack">
    <div class="grid3"><div class="card kv" style="padding:12px"><span class="label">Sesiones</span><span class="mid">${S.sesiones.length}</span></div><div class="card kv" style="padding:12px"><span class="label">Medidas</span><span class="mid">${S.cuerpo.length}</span></div><div class="card kv" style="padding:12px"><span class="label">Última copia</span><span class="small" style="font-weight:700">${S.meta.lastBackup ? esc(date(S.meta.lastBackup.slice(0, 10))) : "Nunca"}</span></div></div>
    <button class="btn block" data-act="share">Guardar copia en Drive u otra app</button>
    <button class="btn ghost block" data-act="export">Descargar copia (.json)</button>
    <label class="btn ghost block" for="impFile" style="cursor:pointer">Restaurar desde una copia</label><input type="file" id="impFile" accept="application/json,.json" hidden>
    <div class="divider"></div>
    ${hasDemo() ? '<button class="btn ghost block" data-act="cleardemo">Borrar datos de ejemplo</button>' : '<button class="btn ghost block" data-act="demo">Cargar datos de ejemplo</button>'}
    <button class="link" data-act="wipe" style="justify-self:center;color:var(--muted)">Borrar todos mis datos</button>
    <p class="xs dim" id="persistTxt" style="text-align:center"></p></section>`;
  return { html, after: async () => { const p = await persist(); const el = $("#persistTxt"); if (el) el.textContent = p ? "El navegador mantendrá tus datos aunque falte espacio." : "Instala la app para que el navegador proteja tus datos."; } };
}
function subAyuda() {
  const P = (t, x) => `<div class="card"><h3>${t}</h3><p class="small muted" style="line-height:1.55;margin:6px 0 0">${x}</p></div>`;
  return { html: `${header("Cómo funciona", "", true)}<section class="stack">
    ${P("1RM estimado", "Kg × (1 + (reps + RIR) ÷ 30), la fórmula de Epley contando las repeticiones que te quedaban. Tu 1RM «actual» es una media ponderada de tus mejores semanas recientes: pesa más la última y se olvida de lo antiguo.")}
    ${P("Carga de cada serie", "Peso = 1RM ÷ (1 + (reps objetivo + RIR) ÷ 30), redondeado a tus mancuernas. Antes de empezar dices cómo has dormido y cómo llegas: la carga cambia entre −5 % y +4 %.")}
    ${P("Ajuste serie a serie", "Tras cada serie apuntas reps y RIR. Si te costó más de lo previsto, la siguiente baja; si te sobró, sube. Así aciertas aunque tengas un mal día.")}
    ${P("Plan de 12 semanas", "Acumulación (8-10 reps), intensificación (5-8), realización (3-6) y test, con descargas en las semanas 4 y 8. Las cargas se recalculan cada semana con tu 1RM real. Si dos semanas seguidas rindes por debajo, te propone repetir semana o descargar.")}
    ${P("Proyección a 100 kg", "Regresión lineal de tus mejores marcas semanales en press (convertidas a barra) de las últimas 9 semanas. El rango de fechas sale del error de esa recta.")}
    ${P("Estancamiento", "Si en 4-6 semanas tu 1RM sube menos de un 0,3 % por semana y no hay récord en 3 semanas, lo marca y te propone cambiar el rango de reps o la variante.")}
    ${P("Peso de tendencia", "Media exponencial de 7 días que filtra el agua y la comida del día. Para ganar músculo con poca grasa, lo ideal es subir entre un 0,1 y un 0,6 % del peso por semana.")}
    ${P("Volumen", "Cuenta series duras (RIR 4 o menos) por músculo; los secundarios valen media. La zona útil para crecer es de 10 a 20 series por semana.")}
  </section>` };
}

// ═════════ EVENTOS ═════════
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button, [data-go-sub]"); if (!b || b.closest(".sheet") || b.closest("#timerLayer")) return;
  const d = b.dataset;
  if (d.go) return go(d.go);
  if (d.goSub) return go(d.goSub);
  if (b.hasAttribute("data-back")) return history.length > 1 ? history.back() : go("mas");
  if (d.day) { S.dayIdx = Number(d.day); return render(); }
  if (d.ex) return loggerSheet(Number(d.ex));
  if (d.pex) { S.prog.ex = d.pex; return render(); }
  if (d.per) { S.prog.period = d.per; return render(); }
  if (d.ses) return sessionSheet(d.ses);
  if (d.med) { S.medTab = d.med; return render(); }
  if (d.body) return bodySheet(d.body);
  if (d.rday) { S.rutDay = Number(d.rday); return render(); }
  if (d.row) return rowSheet(Number(d.row));
  if (d.lg) { S.libGroup = d.lg; return render(); }
  if (d.delex) { S.extra = S.extra.filter((x) => x[0] !== d.delex); await db.setKv("biblioteca", S.extra); return render(); }
  if (d.tpl) return confirmSheet("Cargar plantilla", `Se sustituirá tu rutina por «${TEMPLATES[d.tpl].name}». Tu historial no se toca.`, "Cargar plantilla", async () => { await saveRutina(structuredClone(TEMPLATES[d.tpl].days)); await saveCfg({ dias: TEMPLATES[d.tpl].dias, dps: TEMPLATES[d.tpl].dps }); S.rutDay = 0; S.dayIdx = null; render(); toast("Plantilla cargada."); });
  if (d.cd) { b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true")); return; }
  if (d.tg) { const v = b.getAttribute("aria-checked") !== "true"; b.setAttribute("aria-checked", String(v)); await saveCfg({ [d.tg]: v }); return; }
  const act = d.act; if (!act) return;
  if (act === "setup") return setupSheet();
  if (act === "demo") return loadDemo();
  if (act === "start") return readinessSheet();
  if (act === "finish") return confirmSheet("Terminar entreno", "Se guardarán las series registradas.", "Guardar sesión", finishSession);
  if (act === "discard") return confirmSheet("Descartar sesión", "Se perderán las series de esta sesión.", "Descartar", async () => { S.draft = null; S.timer = null; await saveDraft(); wakeLock(false); render(); });
  if (act === "body") return bodySheet(null);
  if (act === "goal") return goalSheet();
  if (act === "repeat") { await saveCfg({ planInicio: A.addDays(S.cfg.planInicio || S.cfg.inicio, 7) }); render(); return toast("Repites esta semana del bloque."); }
  if (act === "restart") return confirmSheet("Reiniciar bloque", "El bloque de 12 semanas empezará de nuevo este lunes, con cargas calculadas desde tu 1RM actual.", "Reiniciar", async () => { await saveCfg({ planInicio: A.monday(hoy()) }); render(); toast("Bloque reiniciado: semana 1."); });
  if (act === "addrow") return rowSheet(null);
  if (act === "addday") { const ds = structuredClone(days()); ds.push({ name: "Día " + (ds.length + 1), rows: [] }); await saveRutina(ds); S.rutDay = ds.length - 1; return render(); }
  if (act === "delday") { const ds = structuredClone(days()); return confirmSheet("Quitar día", `Se quitará «${ds[S.rutDay].name}» de la rutina.`, "Quitar", async () => { ds.splice(S.rutDay, 1); await saveRutina(ds); S.rutDay = 0; render(); }); }
  if (act === "dayname") { const ds = structuredClone(days()); return openSheet(`<h2>Nombre del día</h2><div class="stack" style="margin-top:12px"><input class="in" id="dn" value="${esc(ds[S.rutDay].name)}" autofocus><button class="btn block" id="dnOk">Guardar</button></div>`, { onOpen: (sh) => $("#dnOk", sh).addEventListener("click", async () => { const v = $("#dn", sh).value.trim(); if (!v) return; ds[S.rutDay].name = v; await saveRutina(ds); closeSheet(); render(); }) }); }
  if (act === "addex") return exSheet();
  if (act === "notify") { await askNotify(); return render(); }
  if (act === "savecfg") {
    const p = {}; CFG_FIELDS.forEach(([k, , t]) => { const v = $("#c_" + k).value; p[k] = t === "number" ? Number(v) || DEFAULT_CFG[k] : v || (k === "planInicio" ? S.cfg.planInicio : ""); });
    p.dias = $$("#cDias .chip").filter((x) => x.getAttribute("aria-pressed") === "true").map((x) => Number(x.dataset.cd));
    await saveCfg(p); toast("Ajustes guardados."); return;
  }
  if (act === "install") {
    if (S.installEvt) { S.installEvt.prompt(); const r = await S.installEvt.userChoice; S.installEvt = null; if (r.outcome === "accepted") toast("<b>Instalada.</b> Ábrela desde tu pantalla de inicio."); return render(); }
    return openSheet(`<h2>Instalar Gym 100</h2><p class="small muted" style="line-height:1.55">En Chrome para Android: toca el menú <b>⋮</b> arriba a la derecha y elige <b>Instalar aplicación</b> (o «Añadir a pantalla de inicio»). Se abrirá a pantalla completa y funcionará sin conexión.</p><button class="btn block" data-sheet-close>Entendido</button>`);
  }
  if (act === "export" || act === "share") {
    const data = await db.exportAll(); const name = `gym100-copia-${hoy()}.json`;
    const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
    if (act === "share") {
      const file = new File([blob], name, { type: "application/json" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: "Copia Gym 100" }); } catch (er) { if (er && er.name === "AbortError") return; } }
      else return toast("Tu navegador no permite compartir archivos. Usa «Descargar copia».");
    } else { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
    S.meta.lastBackup = new Date().toISOString(); await db.setKv("meta", S.meta); render(); return toast("<b>Copia creada.</b> Guárdala en un sitio seguro.");
  }
  if (act === "cleardemo") return confirmSheet("Borrar datos de ejemplo", "Se borrarán las sesiones y medidas de ejemplo. Lo tuyo se queda.", "Borrar ejemplos", async () => {
    for (const s of S.sesiones.filter((x) => x.demo)) await db.del("sesiones", s.id);
    for (const c of S.cuerpo.filter((x) => x.demo)) await db.del("cuerpo", c.fecha);
    await saveCfg({ inicio: A.monday(hoy()), planInicio: A.monday(hoy()) }); await load(); render(); toast("Datos de ejemplo borrados. Tu bloque empieza este lunes.");
  });
  if (act === "wipe") return confirmSheet("Borrar todos mis datos", "Se borrará todo: sesiones, medidas, rutina y ajustes. Haz antes una copia si la quieres. No se puede deshacer.", "Borrar todo", async () => { await db.wipe(); S.draft = null; await load(); go("hoy"); toast("Datos borrados."); });
});
document.addEventListener("change", async (e) => {
  if (e.target.id === "impFile") {
    const f = e.target.files[0]; if (!f) return;
    try { const data = JSON.parse(await f.text()); confirmSheet("Restaurar copia", `Se sustituirán tus datos actuales por los de «${f.name}» (${(data.sesiones || []).length} sesiones).`, "Restaurar", async () => { try { await db.importAll(data); await load(); go("hoy"); toast("<b>Copia restaurada.</b>"); } catch (er) { toast(esc(er.message)); } }); }
    catch (er) { toast("Ese archivo no es una copia válida."); }
    e.target.value = "";
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "libQ") { S.libQ = e.target.value; const pos = e.target.selectionStart; render(); const i = $("#libQ"); if (i) { i.focus(); i.setSelectionRange(pos, pos); } }
});
window.addEventListener("hashchange", route);
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); S.installEvt = e; if (S.view === "mas") render(); });

// ═════════ ARRANQUE ═════════
(async function boot() {
  try { await load(); } catch (er) { $("#app").innerHTML = `<div class="card empty">No se pudo abrir la base de datos: ${esc(er.message)}</div>`; return; }
  route();
  if (S.draft) wakeLock(true);
  if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
  persist();
  setInterval(() => { if (S.view === "hoy" && S.draft && !$(".sheet")) { const h = $(".top .sub"); if (h) { const mins = Math.round((Date.now() - S.draft.inicio) / 60000); h.querySelector(".num").textContent = mins + " min"; } } }, 30000);
})();
