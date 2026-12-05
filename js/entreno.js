// Modo entreno a pantalla completa: un ejercicio cada vez, registro en línea, superseries y descanso.
import { BANCA } from "./data.js";
import * as A from "./algo.js";
import { db } from "./db.js";
import { S, hoy, sets, kf, meso, days, on, render, load, saveDraft, info, barra, kcache } from "./core.js";
import { $, $$, esc, fmt, kg, kgn, sign, date, openSheet, closeSheet, confirmSheet, toast, vibrate, ICON } from "./ui.js";
import { todayPlan } from "./hoy.js";
import { pickExercise } from "./editor.js";
import { openCamera } from "./camara.js";
import { adjustRows, recordVision, vbtOf, readinessFromVel, vbtAfter } from "./engine.js";
import { setCurve, REGION_LABEL, REGION_DONDE } from "./science/curves.js";
import { profile } from "./science/profiles.js";
import { rpeFromRir } from "./science/kinetics.js";

const TEC_LABEL = { balanceo: "balanceo", piernas: "impulso de piernas", asimetria: "asimetría", parcial: "recorrido parcial", excentrica: "bajada rápida", rebote: "rebote", valgo: "rodillas hacia dentro" };
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.round(s % 60))).padStart(2, "0")}`;
const isComp = (ex) => (info(ex) || [])[3] === "Compuesto";
const left = (e) => !e.skip && e.done.length < e.series;
const pObj = (e, d) => ({ oneRm: e.oneRm, k: e.sd ? { sd: e.sd } : null, tgt: e.tgt, rir: e.rir, model: e.model, rmin: e.rmin, readiness: d.mult, kg: e.kg });

// ── Crear la sesión ──
function mk(row, lbl, mult, pre = null) {
  let p = pre || adjustRows([A.prescribe(row, { sets: sets(), hoy: hoy(), cfg: S.cfg, extra: S.extra, meso: meso(), kcache: kcache() })])[0];
  const kgR = p.kg && mult !== 1 ? A.roundDb(p.kg * mult, S.cfg) : p.kg;
  return { ex: p.ex, lbl, link: !!row.link, nota: row.nota || "", model: p.model, series: p.series, rmin: p.rmin, rmax: p.rmax, rir: p.rir, tgt: p.tgt, fase: p.fase, planNota: p.nota, motivo: p.motivo,
    rest: p.rest, oneRm: p.oneRm, sd: p.k ? p.k.sd : null, last: p.last, kg: kgR, next: kgR, done: [], warm: [], adj: "", inp: null, skip: false,
    ajustes: (p.ajustes || []).map((a) => ({ texto: a.texto, por: a.por, alt: a.alt || [] })) };
}
const defRow = (ex) => { const i = info(ex) || []; const [a, b] = String(i[6] || "8-12").split("-").map(Number); return { ex, series: 3, rmin: a || 8, rmax: b || a || 12, rir: 1, prog: "auto", link: false, restS: i[3] === "Compuesto" ? 150 : 90 }; };

on("train", () => {
  if (S.draft) return openWk();
  if (!S.cfg.inicio) return toast("Primero crea tu plan.");
  if (S.cfg.disposicion) readinessSheet(); else start(null);
});
function readinessSheet() {
  const r = { sueno: 0, energia: 0, agujetas: 0 };
  const seg = (k, t, o) => `<div class="field"><span>${t}</span><div class="seg" data-k="${k}">${o.map((x, i) => `<button data-v="${i - 1}" aria-pressed="${i === 1}">${x}</button>`).join("")}</div></div>`;
  openSheet(`<div class="shead"><div><h2>¿Cómo llegas hoy?</h2><p class="muted sm" style="margin:6px 0 0">Ajusto la carga del día entre −5 % y +4 %.</p></div><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div>
    <div class="stack" style="margin-top:16px">${seg("sueno", "Sueño", ["Mal", "Normal", "Bien"])}${seg("energia", "Energía", ["Baja", "Normal", "Alta"])}${seg("agujetas", "Agujetas", ["Muchas", "Algunas", "Ninguna"])}
    <div class="note" id="rdNote">Carga normal.</div><button class="btn block" id="rdGo">${ICON.play} Empezar</button><button class="link" id="rdSkip" style="justify-self:center">Saltar</button></div>`, { onOpen: (sh) => sh.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return; const sg = b.closest(".seg");
    if (sg) { r[sg.dataset.k] = Number(b.dataset.v); $$("button", sg).forEach((x) => x.setAttribute("aria-pressed", String(x === b))); const rd = A.readiness(r); $("#rdNote", sh).innerHTML = rd.score <= -2 ? `<b>${rd.label}.</b> Hoy toca cuidarse: menos carga, misma técnica.` : rd.score >= 2 ? `<b>${rd.label}.</b> Buen día para apretar.` : "Carga normal."; }
    if (b.id === "rdGo") { closeSheet(); start(r); }
    if (b.id === "rdSkip") { closeSheet(); start(null); }
  }) });
}
async function start(r) {
  const tp = todayPlan(S.dayIdx); const rd = A.readiness(r); const rows = days()[tp.dayIdx].rows; const lbl = A.blockLabels(rows);
  S.draft = { fecha: hoy(), dia: tp.day.name, dayIdx: tp.dayIdx, inicio: Date.now(), readiness: r, mult: rd.mult, deload: !!tp.meso.deload, cur: 0, rest: null, ex: rows.map((row, i) => mk(row, lbl[i], rd.mult, tp.pres[i])) };
  await saveDraft(); askNotify(); openWk(); render();
}

// ── Pantalla ──
const wkEl = () => $("#wk");
export function openWk() { if (!S.draft) return; S.ui.wk = true; wkEl().className = "wk"; document.body.style.overflow = "hidden"; drawWk(true); wakeLock(true); drawRest(); }
function closeWk() { S.ui.wk = false; wkEl().className = ""; wkEl().innerHTML = ""; document.body.style.overflow = ""; render(); drawRest(); }
document.addEventListener("wk:render", () => S.ui.wk && drawWk());

function drawWk(top) {
  const d = S.draft; if (!d) return closeWk();
  d.cur = Math.min(d.cur, d.ex.length - 1);
  const tot = d.ex.reduce((a, e) => a + (e.skip ? 0 : e.series), 0), done = d.ex.reduce((a, e) => a + Math.min(e.done.length, e.series), 0);
  const mins = Math.round((Date.now() - d.inicio) / 60000);
  const sc = wkEl().scrollTop;
  wkEl().innerHTML = `<div class="bgfx" aria-hidden="true"><i></i><i></i><b class="grain"></b></div><div class="in-wk">
    <div class="wk-top"><button class="icon-btn" data-w="min" aria-label="Minimizar entreno">${ICON.down}</button>
      <div class="ttl"><b>${esc(d.dia)}</b><span class="num">${mins < 180 ? mins + " min" : "Empezado el " + esc(date(d.fecha, { weekday: "short", day: "numeric" }))} · ${done}/${tot} series${d.mult !== 1 ? ` · carga ${d.mult > 1 ? "+" : "−"}${Math.round(Math.abs(d.mult - 1) * 100)} %` : ""}${d.deload ? " · descarga" : ""}</span></div>
      <button class="btn sm" data-w="finish">Terminar</button></div>
    <div class="progress" aria-label="Progreso del entreno"><i style="width:${tot ? (done / tot) * 100 : 0}%"></i></div>
    <nav class="pager" aria-label="Ejercicios">${d.ex.map((e, i) => `<button data-w="go" data-i="${i}" class="${!left(e) ? "done" : ""}" aria-current="${i === d.cur}" aria-label="${esc(e.ex)}">${!left(e) && e.done.length ? ICON.check.replace("<svg", '<svg width="16" height="16"') : esc(e.lbl)}</button>`).join("")}<button data-w="add" aria-label="Añadir ejercicio">${ICON.plus.replace("<svg", '<svg width="18" height="18"')}</button></nav>
    ${exBlock(d, d.cur)}
    ${actBar(d, d.cur)}
  </div>`;
  if (top) wkEl().scrollTop = 0; else wkEl().scrollTop = sc;
}
// Barra de acción fija abajo (zona del pulgar): medir con la cámara o anotar la serie.
function actBar(d, i) {
  const e = d.ex[i]; if (!e || (e.done.length >= e.series && !e.extra)) return "";
  return `<div class="wk-act"><button class="btn sec" data-w="cam" aria-label="Medir la serie con la cámara">${ICON.cam}<span>Cámara</span></button><button class="btn" data-w="log">${ICON.check} Serie hecha</button></div>`;
}
function exBlock(d, i) {
  const e = d.ex[i]; const inf = info(e.ex) || []; const n = e.done.length; const complete = n >= e.series;
  const sup = e.link || (d.ex[i + 1] && d.ex[i + 1].link);
  const pl = (S.ui.pl ||= {})[e.ex] ||= A.plateau(e.ex, sets(), hoy(), S.extra);
  const primed = d.ex.slice(0, i).some((x) => x.done.length && (info(x.ex) || [])[1] === inf[1]);
  let warm = S.cfg.calentamiento && !n && isComp(e.ex) ? A.warmups(e.next || e.kg, e.tgt, S.cfg, true) : [];
  if (primed) warm = warm.slice(-1);
  if (!e.inp) e.inp = { kg: e.next || (e.last ? e.last.kg : A.roundDb(10, S.cfg)), reps: e.tgt, rir: e.rir };
  const rows = [];
  warm.forEach((w, j) => { const ok = e.warm.includes(j); rows.push(`<div class="setrow warm ${ok ? "done" : ""}"><span class="n">C${j + 1}</span><span class="v">${kgn(w.kg)}<small>kg</small></span><span class="v">${w.reps}<small>reps</small></span><span class="xs muted">${w.pct} %</span><button class="ok" data-w="warm" data-j="${j}" aria-label="Calentamiento ${j + 1} ${ok ? "hecho" : "pendiente"}">${ok ? ICON.check : ""}</button></div>`); });
  e.done.forEach((s, j) => rows.push(`<button class="setrow done${j === e.done.length - 1 && e.justLogged && Date.now() - e.justLogged < 1500 ? " fresh" : ""}" data-w="editset" data-j="${j}" aria-label="Editar serie ${j + 1}"><span class="n">${j + 1}</span><span class="v">${kgn(s.kg)}<small>kg</small></span><span class="v">${s.reps}<small>reps</small></span><span class="xs b">RIR ${s.rir}${s.rir >= 4 ? "+" : ""}<span class="vb" style="display:block">RPE ${String(s.rpe ?? rpeFromRir(s.rir)).replace(".", ",")}</span>${s.v ? `<span class="vb" style="display:block">−${Math.round(s.v.vl * 100)}% vel</span>` : ""}</span><span class="ok">${ICON.check}</span></button>`));
  const cur = !complete || e.extra ? `<div class="editor-set" id="curSet">
      <div class="between"><b>${complete ? "Serie extra" : `Serie ${n + 1} de ${e.series}`}</b><span class="pill">${e.next ? kg(e.next) : "Carga de prueba"} × ${e.tgt}${e.rmax > e.tgt ? "–" + e.rmax : ""}</span></div>
      ${!e.next && !n ? `<div class="xs muted" style="line-height:1.45">Primera vez: elige un peso con el que hagas unas ${e.tgt} reps dejando ${e.rir} en reserva. A partir de aquí calculo yo.</div>` : ""}
      <div class="grid2"><div class="stepper md"><button data-w="kg" data-d="-1" aria-label="Menos peso">−</button><div class="v"><b id="inKg">${kgn(e.inp.kg)}</b><small>kg</small></div><button data-w="kg" data-d="1" aria-label="Más peso">+</button></div>
        <div class="stepper md"><button data-w="reps" data-d="-1" aria-label="Menos repeticiones">−</button><div class="v"><b id="inReps">${e.inp.reps}</b><small>reps</small></div><button data-w="reps" data-d="1" aria-label="Más repeticiones">+</button></div></div>
      <div class="field"><span>Reps que te quedaban (RIR)</span><div class="rirs">${[0, 1, 2, 3, 4].map((v) => `<button data-w="rir" data-v="${v}" aria-pressed="${v === e.inp.rir}">${v}${v === 4 ? "+" : ""}</button>`).join("")}</div></div>
      </div>` : "";
  const todo = []; for (let j = n + 1; j < e.series; j++) todo.push(`<div class="setrow todo"><span class="n">${j + 1}</span><span class="v">${e.next ? kgn(e.next) : "—"}<small>kg</small></span><span class="v">${e.tgt}<small>reps</small></span><span class="xs muted">RIR ${e.rir}</span><span class="ok"></span></div>`);
  const nextIdx = d.ex.findIndex((x, j) => j > i && left(x)); const anyLeft = d.ex.some(left);
  const notes = [e.adj, e.nota && esc(e.nota), e.planNota && `<b>${esc(e.fase)}.</b> ${esc(e.planNota)}`].filter(Boolean);
  const fatNote = (e.ajustes || []).length ? `<details class="tech" style="margin-top:10px"><summary>${ICON.bolt.replace("<svg", '<svg width="18" height="18" style="vertical-align:-3px;margin-right:6px"')}Ajustado por fatiga (${e.ajustes.length})</summary>${e.ajustes.map((a) => `<p><b>${esc(a.texto)}</b><br><span class="muted">${esc(a.por)}</span>${a.alt && a.alt.length ? `<br>Alternativa: ${a.alt.map(esc).join(" o ")}.` : ""}</p>`).join("")}</details>` : "";
  const camNote = e.cam ? `<div class="note" style="margin-top:10px"><b>Cámara:</b> ${e.cam.mcv.length} reps · pérdida de velocidad ${Math.round(e.cam.vl * 100)} %${e.cam.rir != null ? ` · RIR estimado ~${Math.round(e.cam.rir)}` : ""}${e.cam.stick ? ` · frenas ${esc(REGION_DONDE[e.cam.stick])}` : ""}${e.cam.tec && e.cam.tec.length ? ` · técnica: ${esc(e.cam.tec.map((f) => TEC_LABEL[f.k] || f.k).join(", "))}` : ""}. Revisa reps y RIR y pulsa «Serie hecha».</div>` : "";
  const failAsk = e.askFail ? `<div class="card" style="margin-top:10px;padding:14px"><b class="sm">¿En qué parte del movimiento se paró la última rep?</b><div class="seg" style="margin-top:10px"><button data-w="fail" data-r="inferior">Abajo</button><button data-w="fail" data-r="media">Medio</button><button data-w="fail" data-r="superior">Arriba</button></div><p class="xs muted" style="margin:8px 0 0">Con esto construyo tu curva de fuerza aunque no uses la cámara.</p></div>` : "";
  return `<div class="ex-head">
      <div class="label">${esc(e.lbl)}${sup ? " · superserie" : ""} · ${esc(inf[1] || "")}${inf[4] ? " · " + esc(inf[4]) : ""}</div>
      <h2>${esc(e.ex)}</h2>
      <div class="row wrap" style="gap:6px"><span class="pill">${e.series} × ${e.rmin}${e.rmax > e.rmin ? "–" + e.rmax : ""}</span><span class="pill grey">RIR ${e.rir}</span><span class="pill grey">${mmss(e.rest)} descanso</span>${e.fase ? `<span class="pill grey">${esc(e.fase)}</span>` : ""}${e.model === "doble" ? '<span class="pill grey">Doble progresión</span>' : ""}</div></div>
    <div class="card soft xs" style="margin-top:12px;display:grid;gap:4px;line-height:1.45">
      ${e.last ? `<div>Última vez (${esc(date(e.last.fecha))}): <b>${kg(e.last.kg)} × ${e.last.reps.join(" · ")}</b></div>` : "<div>Sin registros previos de este ejercicio.</div>"}
      ${e.oneRm ? `<div class="muted">1RM estimado ${fmt(e.oneRm, 1)} kg (±${fmt(1.64 * (e.sd || 0), 1)})${e.ex === BANCA ? ` · barra ≈ ${fmt(barra(e.oneRm), 1)} kg` : ""}</div>` : ""}</div>
    ${notes.length ? `<div class="note" style="margin-top:10px">${notes.join("<br>")}</div>` : ""}${fatNote}${camNote}${failAsk}
    ${pl.status === "estancado" || pl.status === "baja" ? `<div class="note warn" style="margin-top:10px"><b>${esc(pl.text)}</b> ${esc((pl.tips || [])[0] || "")}</div>` : ""}
    <div class="sets" style="margin-top:14px">${rows.join("")}${cur}${todo.join("")}</div>
    ${complete && !e.extra ? `<div class="empty" style="padding:14px 0 0">${ICON.check.replace("<svg", '<svg width="22" height="22"')}<br>Ejercicio completado</div>` : ""}
    <div class="chips" style="margin-top:14px"><button class="chip" data-w="tech">Técnica</button>${!n ? '<button class="chip" data-w="swap">Cambiar ejercicio</button>' : ""}${complete && !e.extra ? '<button class="chip" data-w="extra">+ Serie extra</button>' : ""}${!complete ? `<button class="chip" data-w="skip">Saltar</button>` : ""}<button class="chip" data-w="rest">Descanso</button></div>
    <div class="stack" style="margin-top:18px">${nextIdx >= 0 ? `<button class="btn ${complete ? "" : "sec"} block" data-w="go" data-i="${nextIdx}">Siguiente: ${esc(d.ex[nextIdx].ex)} ${ICON.chev.replace("<svg", '<svg width="18" height="18"')}</button>` : ""}
      ${!anyLeft ? `<button class="btn block" data-w="finish">Terminar y guardar</button>` : ""}</div>`;
}

// ── Interacción ──
document.addEventListener("click", async (ev) => {
  const b = ev.target.closest("#wk [data-w]"); if (!b || !S.draft) return;
  const d = S.draft; const e = d.ex[d.cur]; const w = b.dataset.w;
  if (w === "min") return closeWk();
  if (w === "go") { d.cur = Number(b.dataset.i); await saveDraft(); return drawWk(true); }
  if (w === "kg") { e.inp.kg = A.stepDb(e.inp.kg, S.cfg, Number(b.dataset.d)); $("#inKg").textContent = kgn(e.inp.kg); vibrate(8); return saveDraft(); }
  if (w === "reps") { e.inp.reps = A.clamp(e.inp.reps + Number(b.dataset.d), 1, 50); $("#inReps").textContent = e.inp.reps; vibrate(8); return saveDraft(); }
  if (w === "rir") { e.inp.rir = Number(b.dataset.v); $$('#curSet [data-w="rir"]').forEach((x) => x.setAttribute("aria-pressed", String(x === b))); return saveDraft(); }
  if (w === "warm") { const j = Number(b.dataset.j); e.warm.includes(j) ? e.warm.splice(e.warm.indexOf(j), 1) : e.warm.push(j); vibrate(10); await saveDraft(); return drawWk(); }
  if (w === "log") return logSet(d, d.cur);
  if (w === "editset") return editSet(d, d.cur, Number(b.dataset.j));
  if (w === "extra") { e.extra = true; e.inp = { kg: e.done.length ? e.done[e.done.length - 1].kg : e.inp.kg, reps: e.tgt, rir: e.rir }; await saveDraft(); return drawWk(); }
  if (w === "skip") { e.skip = true; const nx = d.ex.findIndex((x, j) => j > d.cur && left(x)); if (nx >= 0) d.cur = nx; await saveDraft(); return drawWk(true); }
  if (w === "tech") return techSheet(e.ex);
  if (w === "rest") return startRest(e.rest, d.cur);
  if (w === "swap") { const inf = info(e.ex) || []; const ex = await pickExercise({ title: "Cambiar ejercicio", group: inf[1], exclude: [e.ex] }); if (!ex) return; d.ex[d.cur] = mk({ ...defRow(ex), series: e.series, rmin: e.rmin, rmax: e.rmax, rir: e.rir, prog: e.model === "plan" ? "auto" : e.model, restS: e.rest, link: e.link }, e.lbl, d.mult); await saveDraft(); return drawWk(true); }
  if (w === "add") { const ex = await pickExercise({ title: "Añadir al entreno" }); if (!ex) return; d.ex.push(mk(defRow(ex), String(d.ex.length + 1), d.mult)); d.cur = d.ex.length - 1; await saveDraft(); return drawWk(true); }
  if (w === "finish") return finishSheet();
  if (w === "cam") return openCamera({ ex: e.ex, rirTarget: e.rir, kg: e.inp.kg, candidates: d.ex.map((x) => x.ex), onDone: async (res) => {
    if (!res || !res.reps.length) return; const sc = setCurve(res.reps, profile(e.ex, S.extra).demanda); const reg = sc ? Object.entries(sc.hist).sort((a, b) => b[1] - a[1])[0] : null;
    // Datos de cada repetición para los algoritmos (y para exportar): velocidad, fuerza, potencia, tempo y recorrido.
    const R = (k, f = 100) => res.reps.map((r) => (r[k] == null || !isFinite(r[k]) ? null : Math.round(r[k] * f) / f));
    e.cam = { vl: Math.round(res.metrics.vl * 100) / 100, mcv: R("mcv"), mpv: R("mpv"), pv: R("pv"), rom: res.reps.map((r) => Math.round(r.rom * 100)), deg: R("romDeg", 1), con: R("conDur"), ecc: R("eccDur"), pausa: R("pausaAbajo"),
      fMed: R("fMean", 1), fPk: R("fPeak", 1), pMed: R("pMean", 1), pPk: R("pPeak", 1), faltas: res.reps.map((r) => (r.faltas || []).map((f) => f.k)), masa: res.masa ? Math.round(res.masa.masa * 10) / 10 : null, rpe: res.rpe,
      rir: res.rir != null ? Math.round(res.rir * 10) / 10 : null, q: res.calidad, cam: res.camara, det: res.deteccion ? { p: res.deteccion.pattern, c: res.deteccion.conf } : null, stick: reg && reg[1] > 0 ? reg[0] : null, tec: ((res.tecnica && res.tecnica.list) || []).map((f) => ({ k: f.k, n: f.n })), prec: res.medida ? res.medida.precision : null };
    e.camFull = res; e.inp.reps = res.reps.length; if (res.rir != null) e.inp.rir = A.clamp(Math.round(res.rir), 0, 4);
    await saveDraft(); drawWk();
  } });
  if (w === "fail") { await recordVision(e.ex, null, 0, null, b.dataset.r); e.askFail = false; await saveDraft(); toast(`Anotado: fallo ${REGION_DONDE[b.dataset.r]}.`); return drawWk(); }
});

async function logSet(d, i) {
  // RPE automático: escala basada en RIR (10 − RIR); con cámara, el RIR estimado por la velocidad.
  const e = d.ex[i]; const s = { kg: e.inp.kg, reps: e.inp.reps, rir: e.inp.rir, rpe: rpeFromRir(e.inp.rir) };
  let vbtTip = "";
  if (e.cam) {
    s.v = e.cam; const full = e.camFull;
    if (full) {
      const first = e.done.find((x) => x.v); const firstV = first && first.v.mcv.length ? Math.max(...first.v.mcv.slice(0, 3)) : null;
      const adv = vbtAfter(full, { rmin: e.rmin, rmax: e.rmax, rirTarget: e.rir, firstRepSet1: firstV, personal: vbtOf(e.ex) || {} }); vbtTip = adv.tips.join(" ");
      if (!e.done.length) { const rv = readinessFromVel(e.ex, s.kg, full.metrics.best); if (rv && Math.abs(rv.delta) >= 0.04) vbtTip = rv.texto + " " + vbtTip; }
      recordVision(e.ex, full, s.kg, s.rir);
    }
    e.cam = null; e.camFull = null; e.askFail = false;
  } else e.askFail = s.rir === 0;
  e.done.push(s); e.justLogged = Date.now(); vibrate(25);
  if (e.extra) e.extra = false;
  const prev = e.next; e.next = A.nextSetLoad(pObj(e, d), e.done, S.cfg);
  e.adj = e.next && prev && e.next !== prev ? (e.next < prev ? `Bajo a <b>${kg(e.next)}</b>: la serie costó más de lo previsto.` : `Subo a <b>${kg(e.next)}</b>: te sobró fuerza.`) : e.next && !prev ? `Calibrado con esta serie: la siguiente con <b>${kg(e.next)}</b>.` : "";
  if (vbtTip) e.adj = (e.adj ? e.adj + "<br>" : "") + `<b>Velocidad:</b> ${esc(vbtTip)}`;
  e.inp = { kg: e.next || s.kg, reps: e.tgt, rir: e.rir };
  const best = Math.max(0, ...sets().filter((x) => x.ex === e.ex && x.fecha < d.fecha).map((x) => x.e));
  const mine = A.e1rm(s.kg, s.reps, s.rir);
  if (best > 0 && mine > best * 1.005 && !e.pr) { e.pr = true; toast(`<b>¡Récord!</b> ${esc(e.ex)}: 1RM estimado ${kg(Math.round(mine * 10) / 10)}`); vibrate([40, 60, 40]); }
  const nx = nextTarget(d, i);
  if (nx.idx >= 0 && nx.idx !== i && nx.rest === 0) { d.cur = nx.idx; toast(`Superserie: ahora <b>${esc(d.ex[nx.idx].ex)}</b>`, 2200); }
  else if (nx.idx >= 0) { d.cur = nx.idx; if (S.cfg.descansoAuto) startRest(nx.rest, nx.idx); }
  else if (nx.idx < 0) toast("<b>Todo hecho.</b> Pulsa «Terminar y guardar».");
  await saveDraft(); drawWk(nx.idx !== i); render();
}
function nextTarget(d, i) {
  const ex = d.ex; let a = i; while (a > 0 && ex[a].link) a--; let b = i; while (b + 1 < ex.length && ex[b + 1].link) b++;
  if (b > a) { for (let j = i + 1; j <= b; j++) if (left(ex[j])) return { idx: j, rest: 0 }; const r = Math.max(...ex.slice(a, b + 1).map((x) => x.rest)); for (let j = a; j <= b; j++) if (left(ex[j])) return { idx: j, rest: r }; }
  else if (left(ex[i])) return { idx: i, rest: ex[i].rest };
  let nx = ex.findIndex((x, j) => j > b && left(x)); if (nx < 0) nx = ex.findIndex(left);
  return { idx: nx, rest: nx >= 0 ? ex[i].rest : 0 };
}
function editSet(d, i, j) {
  const e = d.ex[i]; const s = { ...e.done[j] };
  openSheet(`<div class="shead"><h2>Serie ${j + 1}</h2><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div><p class="muted sm" style="margin:4px 0 0">${esc(e.ex)}</p>
    <div class="stack" style="margin-top:14px"><div class="stepper"><button data-k="-1" aria-label="Menos peso">−</button><div class="v"><b id="eKg">${kgn(s.kg)}</b><small>kg por mancuerna</small></div><button data-k="1" aria-label="Más peso">+</button></div>
    <div class="stepper"><button data-r="-1" aria-label="Menos repeticiones">−</button><div class="v"><b id="eR">${s.reps}</b><small>repeticiones</small></div><button data-r="1" aria-label="Más repeticiones">+</button></div>
    <div class="rirs">${[0, 1, 2, 3, 4].map((v) => `<button data-rir="${v}" aria-pressed="${v === s.rir}">${v}${v === 4 ? "+" : ""}</button>`).join("")}</div>
    <button class="btn block" id="eOk">Guardar</button><button class="btn ghost block" id="eDel">${ICON.trash} Borrar serie</button></div>`, { onOpen: (sh) => sh.addEventListener("click", async (ev) => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.k) { s.kg = A.stepDb(s.kg, S.cfg, Number(b.dataset.k)); $("#eKg", sh).textContent = kgn(s.kg); }
    if (b.dataset.r) { s.reps = A.clamp(s.reps + Number(b.dataset.r), 1, 50); $("#eR", sh).textContent = s.reps; }
    if (b.dataset.rir) { s.rir = Number(b.dataset.rir); $$("[data-rir]", sh).forEach((x) => x.setAttribute("aria-pressed", String(x === b))); }
    if (b.id === "eOk" || b.id === "eDel") {
      if (b.id === "eOk") { if (s.rir !== e.done[j].rir) s.rpe = rpeFromRir(s.rir); e.done[j] = s; } else e.done.splice(j, 1);
      e.next = e.done.length ? A.nextSetLoad(pObj(e, d), e.done, S.cfg) : e.kg; e.adj = ""; e.inp = { kg: e.next || s.kg, reps: e.tgt, rir: e.rir };
      closeSheet(); await saveDraft(); drawWk(); render();
    }
  }) });
}
export function techSheet(ex) {
  const i = info(ex) || []; const st = (n) => "★".repeat(n || 0) + "☆".repeat(5 - (n || 0));
  openSheet(`<div class="shead"><h2>${esc(ex)}</h2><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div>
    <div class="row wrap" style="gap:6px;margin-top:10px"><span class="pill">${esc(i[1] || "")}</span>${i[2] ? `<span class="pill grey">${esc(i[2])}</span>` : ""}<span class="pill grey">${esc(i[3] || "")}</span>${i[4] ? `<span class="pill grey">Banco ${esc(i[4]).toLowerCase()}</span>` : ""}<span class="pill grey">${i[5] === 1 ? "1 mancuerna" : "2 mancuernas"}</span></div>
    <div class="grid3" style="margin-top:14px"><div class="kpi"><span class="label">Reps</span><b>${esc(i[6] || "—")}</b></div><div class="kpi"><span class="label">Estabilidad</span><span class="stars">${st(i[7])}</span></div><div class="kpi"><span class="label">Hipertrofia</span><span class="stars">${st(i[8])}</span></div></div>
    ${i[9] ? `<h3 style="margin:18px 0 6px;font-size:15px">Por qué funciona</h3><p class="muted sm" style="line-height:1.55;margin:0">${esc(i[9])}</p>` : ""}
    ${i[10] ? `<h3 style="margin:16px 0 6px;font-size:15px">Técnica</h3><p class="sm" style="line-height:1.55;margin:0">${esc(i[10])}</p>` : ""}
    <button class="btn sec block" style="margin-top:18px" data-sheet-close>Cerrar</button>`);
}

// ── Descanso ──
let tickT = 0, doneT = 0;
function startRest(secs, idx) {
  const d = S.draft; if (!d || !secs) return; const e = d.ex[idx] || d.ex[d.cur];
  d.rest = { end: Date.now() + secs * 1000, total: secs, label: `${e.ex} · ${e.done.length < e.series ? "serie " + (e.done.length + 1) : "serie extra"} · ${e.next ? kg(e.next) : "prueba"} × ${e.tgt}`, notified: false };
  saveDraft(); drawRest();
}
export function drawRest() {
  let host = $("#rest"); if (!host) { host = document.createElement("div"); host.id = "rest"; document.body.appendChild(host); }
  clearTimeout(tickT); const r = S.draft && S.draft.rest; document.body.classList.toggle("resting", !!r);
  if (!r) { host.innerHTML = ""; return; }
  host.innerHTML = `<div class="restbar ${S.ui.wk ? "" : "docked"}" role="timer" aria-label="Descanso"><div class="tm" id="rTm">0:00</div><div class="nx">Siguiente<b>${esc(r.label)}</b></div>
    <div class="ctl"><button data-r="-15" aria-label="Quitar 15 segundos">−15</button><button data-r="15" aria-label="Añadir 15 segundos">+15</button><button class="go" data-r="skip">Ya</button></div><div class="bar"><i id="rBar"></i></div></div>`;
  tick();
}
function tick() {
  clearTimeout(tickT); const r = S.draft && S.draft.rest; if (!r) return;
  const leftS = Math.max(0, Math.ceil((r.end - Date.now()) / 1000));
  const t = $("#rTm"); if (t) t.textContent = mmss(leftS);
  const bar = $("#rBar"); if (bar) bar.style.width = `${(1 - leftS / r.total) * 100}%`;
  if (leftS <= 0) return restDone();
  tickT = setTimeout(tick, 250);
}
function restDone() {
  const r = S.draft && S.draft.rest; if (!r) return;
  if (S.cfg.vibrar) vibrate([300, 120, 300, 120, 300]);
  beep();
  if (document.hidden && !r.notified && navigator.serviceWorker && navigator.serviceWorker.controller && "Notification" in window && Notification.permission === "granted") { navigator.serviceWorker.controller.postMessage({ type: "rest-done", body: r.label }); r.notified = true; }
  S.draft.rest = null; saveDraft(); document.body.classList.remove("resting");
  const host = $("#rest"); if (host) host.innerHTML = `<div class="restbar go-now ${S.ui.wk ? "" : "docked"}" role="status"><div class="tm">¡Vamos!</div><div class="nx">Toca serie<b>${esc(r.label)}</b></div><div class="ctl"><button class="go" data-r="close">OK</button></div></div>`;
  clearTimeout(doneT); doneT = setTimeout(() => { if (!(S.draft && S.draft.rest)) { const h = $("#rest"); if (h) h.innerHTML = ""; } }, 6000);
  if (S.ui.wk) drawWk();
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("#rest [data-r]"); if (!b) return; const v = b.dataset.r; const r = S.draft && S.draft.rest;
  if (v === "close") { $("#rest").innerHTML = ""; return; }
  if (!r) return;
  if (v === "skip") { S.draft.rest = null; saveDraft(); $("#rest").innerHTML = ""; document.body.classList.remove("resting"); return; }
  r.end += Number(v) * 1000; r.total = Math.max(1, r.total + Number(v)); saveDraft(); tick();
});
let actx = null;
function beep() { try { actx ||= new (window.AudioContext || window.webkitAudioContext)(); [0, 0.22, 0.44].forEach((t) => { const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(0.0001, actx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.25, actx.currentTime + t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + t + 0.16); o.connect(g).connect(actx.destination); o.start(actx.currentTime + t); o.stop(actx.currentTime + t + 0.18); }); } catch (e) { /* sin audio */ } }
document.addEventListener("visibilitychange", () => { if (!document.hidden) { if (S.draft && S.draft.rest) tick(); if (S.ui.wk) wakeLock(true); } });
let wake = null;
async function wakeLock(onOff) {
  try { if (onOff && S.cfg.pantallaEncendida && "wakeLock" in navigator && !document.hidden) { if (!wake || wake.released) wake = await navigator.wakeLock.request("screen"); } else if (!onOff && wake) { await wake.release(); wake = null; } } catch (e) { /* sin bloqueo de pantalla */ }
}
async function askNotify() { try { if (S.cfg.descansoAuto && "Notification" in window && Notification.permission === "default") await Notification.requestPermission(); } catch (e) { /* sin notificaciones */ } }

// ── Terminar ──
function finishSheet() {
  const d = S.draft; const pend = d.ex.filter(left).reduce((a, e) => a + (e.series - e.done.length), 0); const n = d.ex.reduce((a, e) => a + e.done.length, 0);
  // RPE de la sesión (escala CR-10, método de Foster): preseleccionado con la media de tus series; un toque para cambiarlo.
  const rp = []; d.ex.forEach((e) => e.done.forEach((s) => { const v = s.rpe ?? (s.rir != null ? 10 - s.rir : null); if (v != null) rp.push(v); }));
  let srpe = rp.length ? Math.max(1, Math.min(10, Math.round(rp.reduce((a, b) => a + b, 0) / rp.length))) : 7;
  const LBL = { 3: "suave", 5: "dura", 7: "muy dura", 9: "casi máxima", 10: "máxima" };
  openSheet(`<div class="shead"><h2>Terminar entreno</h2><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div>
    <p class="muted sm" style="line-height:1.5;margin:6px 0 0">${n} series registradas en ${Math.round((Date.now() - d.inicio) / 60000)} min.${pend ? ` Quedan ${pend} series sin hacer: no pasa nada, se guarda lo hecho.` : " Lo has completado todo."}</p>
    <div class="field" style="margin-top:16px"><span>¿Cómo de dura fue la sesión? (RPE de la sesión)</span><div class="srpe" role="group" aria-label="RPE de la sesión">${[3, 4, 5, 6, 7, 8, 9, 10].map((v) => `<button data-srpe="${v}" aria-pressed="${v === srpe}" title="${LBL[v] || ""}">${v}</button>`).join("")}</div><span class="xs dim" id="fLbl">${esc(LBL[srpe] || "")} · con esto calculo tu carga de la semana (RPE × minutos)</span></div>
    <div class="stack" style="margin-top:16px"><button class="btn block" id="fOk"${n ? "" : " disabled"}>Guardar entreno</button><button class="btn sec block" data-sheet-close>Seguir entrenando</button><button class="btn ghost block" id="fDel">Descartar sin guardar</button></div>`, { onOpen: (sh) => sh.addEventListener("click", (ev) => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.srpe) { srpe = Number(b.dataset.srpe); $$("[data-srpe]", sh).forEach((x) => x.setAttribute("aria-pressed", String(x === b))); const l = $("#fLbl", sh); if (l) l.textContent = (LBL[srpe] || `RPE ${srpe}`) + " · con esto calculo tu carga de la semana (RPE × minutos)"; return; }
    if (b.id === "fOk") { closeSheet(true); finish(srpe); }
    if (b.id === "fDel") confirmSheet("¿Descartar el entreno?", "Se borrarán las series de esta sesión. No se puede deshacer.", "Descartar", async () => { S.draft = null; await saveDraft(); wakeLock(false); closeWk(); drawRest(); toast("Entreno descartado."); }, true);
  }) });
}
async function finish(srpe = null) {
  const d = S.draft; const done = d.ex.filter((e) => e.done.length); if (!done.length) return;
  const benchBefore = kf(BANCA);
  const prev = sets().filter((s) => s.fecha <= d.fecha); const prs = [];
  const setsOut = done.map((e) => {
    const best = Math.max(0, ...prev.filter((s) => s.ex === e.ex).map((s) => s.e)); const mine = Math.max(...e.done.map((s) => A.e1rm(s.kg, s.reps, s.rir)));
    if (best > 0 && mine > best + 0.01) prs.push({ ex: e.ex, e: mine, d: mine - best });
    return { ex: e.ex, series: e.done.map((s) => ({ kg: s.kg, reps: s.reps, rir: s.rir, rpe: s.rpe ?? rpeFromRir(s.rir), ...(s.v ? { v: s.v } : {}) })) };
  });
  const vol = setsOut.reduce((a, s) => a + s.series.reduce((x, y) => x + y.kg * y.reps, 0) * A.mult(s.ex, S.extra), 0);
  const fin = Date.now();
  const ses = { id: `${d.fecha}_${fin}`, fecha: d.fecha, dia: d.dia, sets: setsOut, prs: prs.length, vol: Math.round(vol), duracion: Math.round((fin - d.inicio) / 60000), srpe, carga: srpe ? srpe * Math.min(180, Math.round((fin - d.inicio) / 60000)) : null, readiness: d.readiness, deload: !!d.deload, fin };
  await db.put("sesiones", ses); S.draft = null; await saveDraft(); wakeLock(false); S.ui.pl = {};
  await load(); S.dayIdx = null; closeWk(); drawRest();
  const benchAfter = kf(BANCA); const nSets = setsOut.reduce((a, s) => a + s.series.length, 0);
  openSheet(`<div style="text-align:center"><div class="xl" style="font-size:40px">${ICON.check.replace("<svg", '<svg width="44" height="44"')}</div><h2 style="margin-top:6px">Entreno guardado</h2><p class="muted sm" style="margin:6px 0 0">${esc(ses.dia)} · ${ses.duracion} min</p></div>
    <div class="grid3" style="margin-top:16px"><div class="card kpi"><span class="label">Series</span><span class="mid">${nSets}</span></div><div class="card kpi"><span class="label">Volumen</span><span class="mid">${fmt(vol / 1000, 1)}<span class="unit">t</span></span></div><div class="card kpi"><span class="label">Récords</span><span class="mid">${prs.length}</span></div></div>
    ${prs.length ? `<div class="stack" style="margin-top:12px">${prs.map((p) => `<div class="note"><b>Récord en ${esc(p.ex)}</b>: 1RM estimado ${kg(Math.round(p.e * 10) / 10)} (${sign(p.d, 1, " kg")})</div>`).join("")}</div>` : ""}
    ${benchAfter && setsOut.some((s) => s.ex === BANCA) ? `<div class="card" style="margin-top:12px"><div class="label">Press banca · barra equivalente</div><div class="between" style="margin-top:6px"><span class="big">${fmt(barra(benchAfter.level), 1)}<span class="unit">kg</span></span><span class="sm">${benchBefore ? sign(barra(benchAfter.level - benchBefore.level), 1, " kg") + " hoy" : ""} · meta ${S.cfg.objetivoBarra}</span></div></div>` : ""}
    <button class="btn block" style="margin-top:16px" data-sheet-close>Listo</button>`);
}
// Al abrir la app con un entreno reciente a medias, vuelve directamente a él.
export function resumeIfRecent() { if (S.draft && Date.now() - S.draft.inicio < 4 * 3600e3) openWk(); else drawRest(); }
