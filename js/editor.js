// Editor de rutina y ejercicios: buscador con filtros, ficha de ejercicio con vista previa en vivo,
// superseries, arrastrar para ordenar, días y plantillas.
import { LIB, GRUPOS, TEMPLATES, PLAN_12, MODELOS, VOL } from "./data.js";
import * as A from "./algo.js";
import { db } from "./db.js";
import { S, hoy, sets, meso, days, on, render, saveRutina, saveCfg, info, allLib, kcache } from "./core.js";
import { $, $$, esc, fmt, kg, openSheet, closeSheet, confirmSheet, toast, vibrate, ICON } from "./ui.js";

const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const stars = (n) => "★".repeat(n || 0) + "☆".repeat(5 - (n || 0));
const MODEL_TXT = {
  auto: "La carga sale de tu 1RM estimado (filtro de Kalman) y se reajusta serie a serie según las reps en reserva que marques.",
  doble: "Mismo peso hasta completar todas las series en el máximo de reps; entonces sube un escalón. Si bajas del mínimo, baja uno.",
  plan: "Series, reps y RIR los marca el bloque de 12 semanas hacia los 100 kg. Pensado para el press de banca.",
};
const BANCOS = ["Plano", "Inclinado 30°", "Inclinado 45°", "Declinado", "Sin banco"];
const RESTS = [60, 90, 120, 150, 180, 240];
const defRow = (ex) => { const i = info(ex) || []; const [a, b] = String(i[6] || "8-12").split("-").map(Number); return { ex, series: 3, rmin: a || 8, rmax: b || a || 12, rir: 1, prog: "auto", link: false, restS: i[3] === "Compuesto" ? 150 : 90, nota: "" }; };
const fixLinks = (rows) => { if (rows[0]) rows[0].link = false; return rows; };

// ── Buscador de ejercicios ──
export function libRows(list, { selectable = true } = {}) {
  return list.map((e) => `<button ${selectable ? `data-pick="${esc(e[0])}"` : `data-info="${esc(e[0])}"`}><span class="nm">${esc(e[0])}</span><span class="stars" aria-label="Hipertrofia ${e[8]} de 5">${stars(e[8])}</span>
    <span class="mt">${esc(e[1])} · ${esc(e[3])}${e[4] && e[4] !== "Sin banco" ? " · banco " + esc(e[4]).toLowerCase() : ""} · ${esc(e[6])} reps${e.custom ? " · propio" : ""}</span></button>`).join("");
}
export function filterLib(q, g, exclude = []) {
  const n = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const words = n(q || "").split(/\s+/).filter(Boolean);
  return allLib().filter((e) => !exclude.includes(e[0]) && (!g || e[1] === g) && words.every((w) => n(e[0] + " " + e[1] + " " + e[2] + " " + e[4]).includes(w)))
    .sort((a, b) => b[8] - a[8] || b[7] - a[7] || a[0].localeCompare(b[0]));
}
export function pickExercise({ title = "Elegir ejercicio", group = null, exclude = [] } = {}) {
  return new Promise((resolve) => {
    let done = false; const fin = (v) => { if (!done) { done = true; resolve(v); } };
    let g = group, q = "", creating = false;
    const draw = (sh) => { $("#pkList", sh).innerHTML = libRows(filterLib(q, g, exclude)) || `<div class="empty">Nada coincide. Crea tu propio ejercicio abajo.</div>`; $$("#pkG .chip", sh).forEach((c) => c.setAttribute("aria-pressed", String((c.dataset.g || null) === g))); };
    openSheet(`<div class="shead"><h2>${esc(title)}</h2><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div>
      <input class="in" id="pkQ" type="search" placeholder="Buscar: inclinado, remo, tríceps…" style="margin-top:12px" enterkeyhint="search" autocomplete="off">
      <div class="chips" id="pkG" style="margin-top:10px"><button class="chip" data-g="">Todos</button>${GRUPOS.map((x) => `<button class="chip" data-g="${esc(x)}">${esc(x)}</button>`).join("")}</div>
      <div class="pick" id="pkList"></div>
      <button class="btn sec block" id="pkNew" style="margin-top:10px">${ICON.plus} Crear ejercicio propio</button>`, {
      close: () => { if (!creating) fin(null); },
      onOpen: (sh) => {
        draw(sh);
        $("#pkQ", sh).addEventListener("input", (e) => { q = e.target.value; draw(sh); });
        sh.addEventListener("click", async (e) => {
          const b = e.target.closest("button"); if (!b) return;
          if (b.dataset.g !== undefined) { g = b.dataset.g || null; draw(sh); }
          if (b.dataset.pick) { const v = b.dataset.pick; fin(v); closeSheet(); }
          if (b.id === "pkNew") { creating = true; const v = await createExercise(q, g); fin(v); }
        });
      },
    });
  });
}
// Ejercicio propio
export function createExercise(name = "", group = null) {
  return new Promise((resolve) => {
    let done = false; const fin = (v) => { if (!done) { done = true; resolve(v); } };
    const st = { tipo: "Compuesto", m: 2 };
    openSheet(`<div class="shead"><h2>Ejercicio propio</h2><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div>
      <div class="stack" style="margin-top:14px">
        <label class="field"><span>Nombre</span><input class="in" id="ceN" value="${esc(name)}" placeholder="Ej.: Press Svend en banco"></label>
        <div class="grid2"><label class="field"><span>Músculo principal</span><select class="in" id="ceG">${GRUPOS.map((x) => `<option${x === group ? " selected" : ""}>${esc(x)}</option>`).join("")}</select></label>
          <label class="field"><span>Banco</span><select class="in" id="ceB">${BANCOS.map((x) => `<option>${esc(x)}</option>`).join("")}</select></label></div>
        <div class="field"><span>Tipo</span><div class="seg" id="ceT"><button data-t="Compuesto" aria-pressed="true">Compuesto</button><button data-t="Aislamiento" aria-pressed="false">Aislamiento</button></div></div>
        <div class="field"><span>Mancuernas</span><div class="seg" id="ceM"><button data-m="2" aria-pressed="true">Dos</button><button data-m="1" aria-pressed="false">Una</button></div></div>
        <div class="grid2"><label class="field"><span>Reps mín.</span><input class="in" id="ceR1" type="number" inputmode="numeric" value="8"></label><label class="field"><span>Reps máx.</span><input class="in" id="ceR2" type="number" inputmode="numeric" value="12"></label></div>
        <label class="field"><span>Músculos secundarios (opcional)</span><input class="in" id="ceS" placeholder="Ej.: Tríceps, Hombro"></label>
        <label class="field"><span>Técnica (opcional)</span><textarea class="in" id="ceTx"></textarea></label>
        <button class="btn block" id="ceOk">Guardar ejercicio</button></div>`, {
      close: () => fin(null),
      onOpen: (sh) => sh.addEventListener("click", async (e) => {
        const b = e.target.closest("button"); if (!b) return;
        if (b.dataset.t) { st.tipo = b.dataset.t; $$("#ceT button", sh).forEach((x) => x.setAttribute("aria-pressed", String(x === b))); }
        if (b.dataset.m) { st.m = Number(b.dataset.m); $$("#ceM button", sh).forEach((x) => x.setAttribute("aria-pressed", String(x === b))); }
        if (b.id === "ceOk") {
          const n = $("#ceN", sh).value.trim(); if (!n) return toast("Ponle un nombre.");
          if (allLib().some((x) => x[0].toLowerCase() === n.toLowerCase())) return toast("Ya existe un ejercicio con ese nombre.");
          const r1 = Number($("#ceR1", sh).value) || 8, r2 = Math.max(r1, Number($("#ceR2", sh).value) || 12);
          const sec = $("#ceS", sh).value.split(",").map((x) => x.trim()).filter((x) => GRUPOS.includes(x)).join(", ");
          const row = [n, $("#ceG", sh).value, sec, st.tipo, $("#ceB", sh).value, st.m, `${r1}-${r2}`, 3, 3, "Ejercicio añadido por ti.", $("#ceTx", sh).value.trim()];
          S.extra = [...S.extra, row]; await db.setKv("biblioteca", S.extra.map((x) => [...x]));
          toast(`<b>${esc(n)}</b> añadido a tu biblioteca.`); fin(n); closeSheet();
        }
      }),
    });
  });
}

// ── Rutina (pestaña de Plan) ──
export function rutinaTab() {
  const ds = days(); if (S.ui.day == null || S.ui.day >= ds.length) S.ui.day = 0;
  const di = S.ui.day; const d = ds[di]; const rows = d.rows; const lbl = A.blockLabels(rows);
  const mins = Math.round(rows.reduce((a, r) => a + (Number(r.series) || 0) * ((r.restS || 90) + 40), 0) / 60);
  const pl = A.plannedSets(ds, S.extra, null);
  const groups = GRUPOS.filter((g) => pl[g] > 0 || ["Pecho", "Espalda", "Hombro", "Cuádriceps", "Isquios"].includes(g));
  const html = `<div class="chips">${ds.map((x, i) => `<button class="chip" data-act="ed-day" data-i="${i}" aria-pressed="${i === di}">${esc(x.name)}</button>`).join("")}<button class="chip" data-act="ed-addday" aria-label="Añadir día">${ICON.plus.replace("<svg", '<svg width="16" height="16" style="vertical-align:-3px"')} Día</button></div>
  <div class="card" style="margin-top:10px"><div class="between"><div style="min-width:0"><h3>${esc(d.name)}</h3><div class="muted xs" style="margin-top:4px">${rows.length} ejercicios · ${rows.reduce((a, r) => a + (Number(r.series) || 0), 0)} series · ~${mins} min${(d.veces || 1) > 1 ? ` · ${d.veces}× por semana` : ""}</div></div>
    <button class="icon-btn" data-act="ed-daymenu" aria-label="Opciones del día">${ICON.edit}</button></div></div>
  <div class="rlist" id="rlist" style="margin-top:10px">${rows.length ? rows.map((r, i) => ritem(r, i, lbl[i], rows[i + 1] && rows[i + 1].link)).join("") : `<div class="card empty">Este día no tiene ejercicios todavía.</div>`}</div>
  <button class="btn sec block" data-act="ed-add" style="margin-top:10px">${ICON.plus} Añadir ejercicio</button>
  <p class="xs dim" style="text-align:center;margin:8px 0 0">Arrastra ${ICON.grip.replace("<svg", '<svg width="14" height="14" style="vertical-align:-3px"')} para reordenar · toca un ejercicio para editarlo</p>
  <section class="section"><div class="section-h"><h2>Volumen semanal planificado</h2><span class="xs muted">${VOL.min}–${VOL.max} series</span></div>
    <div class="card"><div class="bars">${groups.map((g) => { const n = pl[g]; const z = A.volZone(n); return `<div class="b"><span>${esc(g)}</span><div class="tr"><div class="zone" style="left:${(VOL.min / 26) * 100}%;width:${((VOL.max - VOL.min) / 26) * 100}%"></div><i class="${z === "bajo" ? "lo" : z === "alto" ? "hi" : ""}" style="width:${Math.min(100, (n / 26) * 100)}%"></i></div><span class="n">${fmt(n, n % 1 ? 1 : 0)}</span></div>`; }).join("")}</div>
    <p class="xs muted" style="margin:12px 0 0;line-height:1.5">Series duras por semana contando los músculos secundarios como media serie. La franja clara es la zona útil para la mayoría; el mesociclo la ajusta cada semana.</p></div></section>
  <section class="section"><button class="btn sec block" data-act="ed-tpl">${ICON.rut} Cambiar de plantilla</button></section>`;
  return { html, after: bindDrag };
}
function ritem(r, i, lbl, nextLinked) {
  const tags = [r.prog === "plan" ? "Plan 100" : r.prog === "doble" ? "Doble" : ""].filter(Boolean);
  return `<div class="ritem ${r.link ? "linked" : ""} ${nextLinked ? "haslink" : ""}" data-i="${i}">
    <button class="grip" aria-label="Arrastrar ${esc(r.ex)}">${ICON.grip}</button>
    <button class="body" data-act="ed-row" data-i="${i}"><div class="nm">${esc(r.ex)}</div><div class="mt"><span class="tg">${esc(lbl)}</span>${r.prog === "plan" ? "Bloque 12 semanas" : `${r.series} × ${r.rmin}${r.rmax > r.rmin ? "–" + r.rmax : ""} · RIR ${r.rir}`} · ${mmss(r.restS || 90)}${tags.map((t) => ` <span class="tg grey">${t}</span>`).join("")}${r.link ? ` <span class="accent" title="Superserie">${ICON.link.replace("<svg", '<svg width="13" height="13" style="vertical-align:-2px"')}</span>` : ""}</div></button>
    <span class="dim">${ICON.chev}</span></div>`;
}
function bindDrag() {
  const list = $("#rlist"); if (!list) return;
  list.addEventListener("pointerdown", (ev) => {
    const g = ev.target.closest(".grip"); if (!g) return;
    const item = g.closest(".ritem"); const items = $$(".ritem", list); const from = items.indexOf(item);
    ev.preventDefault(); try { g.setPointerCapture(ev.pointerId); } catch (e) { /* sin captura */ }
    const y0 = ev.clientY; const rects = items.map((x) => x.getBoundingClientRect()); const h = rects[from].height + 8; let to = from;
    item.classList.add("dragging"); vibrate(8);
    const move = (e) => {
      const dy = e.clientY - y0; item.style.transform = `translateY(${dy}px) scale(1.02)`; const cy = rects[from].top + rects[from].height / 2 + dy; to = from;
      rects.forEach((r, k) => { const mid = r.top + r.height / 2; if (k < from && cy < mid) to = Math.min(to, k); if (k > from && cy > mid) to = Math.max(to, k); });
      items.forEach((x, k) => { if (k === from) return; const s = from < to && k > from && k <= to ? -h : from > to && k < from && k >= to ? h : 0; x.style.transform = s ? `translateY(${s}px)` : ""; });
    };
    const up = async () => {
      g.removeEventListener("pointermove", move); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up);
      if (to !== from) { const ds = days(); const rows = ds[S.ui.day].rows; const [r] = rows.splice(from, 1); if (!r.link && rows[from] && rows[from].link) rows[from].link = false; r.link = false; rows.splice(to, 0, r); fixLinks(rows); await saveRutina(ds); vibrate(12); }
      render();
    };
    g.addEventListener("pointermove", move); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
  });
}
on("ed-day", (el) => { S.ui.day = Number(el.dataset.i); render(); });
on("ed-addday", async () => { const ds = days(); ds.push({ name: "Día " + (ds.length + 1), rows: [] }); await saveRutina(ds); S.ui.day = ds.length - 1; render(); daySheet(); });
on("ed-daymenu", () => daySheet());
on("ed-row", (el) => rowSheet(S.ui.day, Number(el.dataset.i)));
on("ed-add", async () => { const ex = await pickExercise({ title: "Añadir ejercicio" }); if (ex) rowSheet(S.ui.day, null, defRow(ex)); });
on("ed-tpl", () => {
  openSheet(`<div class="shead"><h2>Plantillas</h2><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div><p class="muted sm" style="margin:6px 0 0;line-height:1.5">Sustituye tu rutina actual. Tu historial no se toca.</p>
    <div class="listg" style="margin-top:14px">${Object.entries(TEMPLATES).map(([k, t]) => `<button class="li" data-t="${k}"><span class="ic">${ICON.rut}</span><span class="t">${esc(t.name)}<small>${t.days.map((d) => esc(d.name)).join(" · ")}</small></span><span class="tr">${ICON.chev}</span></button>`).join("")}</div>`, { onOpen: (sh) => sh.addEventListener("click", (e) => {
    const b = e.target.closest("[data-t]"); if (!b) return; const t = TEMPLATES[b.dataset.t];
    confirmSheet(`¿Usar «${t.name}»?`, "Tu rutina actual se reemplaza por esta plantilla. Podrás editarla igual.", "Usar plantilla", async () => { await saveRutina(structuredClone(t.days)); await saveCfg({ dias: t.dias, dps: t.dps }); S.ui.day = 0; S.dayIdx = null; render(); toast("Plantilla aplicada."); });
  }) });
});

function daySheet() {
  const ds = days(); const di = S.ui.day; const d = ds[di]; let veces = d.veces || 1;
  openSheet(`<div class="shead"><h2>Día de entreno</h2><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div>
    <div class="stack" style="margin-top:14px"><label class="field"><span>Nombre</span><input class="in" id="dyN" value="${esc(d.name)}" maxlength="40"></label>
    <div class="field"><span>Veces por semana que se repite (para calcular el volumen)</span><div class="stepper sm"><button data-v="-1" aria-label="Menos">−</button><div class="v"><b id="dyV">${veces}</b></div><button data-v="1" aria-label="Más">+</button></div></div>
    <button class="btn block" id="dyOk">Guardar</button>
    <div class="grid2"><button class="btn sec" id="dyDup">${ICON.copy} Duplicar</button><button class="btn sec" id="dyDel"${ds.length < 2 ? " disabled" : ""}>${ICON.trash} Eliminar</button></div>
    <div class="grid2"><button class="btn ghost" id="dyL"${di === 0 ? " disabled" : ""}>${ICON.back} Antes</button><button class="btn ghost" id="dyR"${di === ds.length - 1 ? " disabled" : ""}>Después ${ICON.chev}</button></div></div>`, { onOpen: (sh) => sh.addEventListener("click", async (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.v) { veces = A.clamp(veces + Number(b.dataset.v), 1, 3); $("#dyV", sh).textContent = veces; return; }
    if (b.id === "dyOk") { d.name = $("#dyN", sh).value.trim() || d.name; d.veces = veces; await saveRutina(ds); closeSheet(); render(); }
    if (b.id === "dyDup") { const c = structuredClone(d); c.name = d.name + " (copia)"; ds.splice(di + 1, 0, c); await saveRutina(ds); S.ui.day = di + 1; closeSheet(); render(); toast("Día duplicado."); }
    if (b.id === "dyDel") confirmSheet(`¿Eliminar «${d.name}»?`, "Se quita de tu rutina. Las sesiones ya guardadas se conservan.", "Eliminar día", async () => { ds.splice(di, 1); await saveRutina(ds); S.ui.day = Math.max(0, di - 1); S.dayIdx = null; render(); }, true);
    if (b.id === "dyL" || b.id === "dyR") { const j = di + (b.id === "dyL" ? -1 : 1); [ds[di], ds[j]] = [ds[j], ds[di]]; await saveRutina(ds); S.ui.day = j; closeSheet(); render(); }
  }) });
}

// Ficha de un ejercicio de la rutina con vista previa de la carga y del volumen.
function rowSheet(di, ri, fresh) {
  const ds = days(); const rows = ds[di].rows; const isNew = ri == null;
  const r = { ...defRow((fresh || rows[ri]).ex), ...(fresh || rows[ri]) };
  const lbl = isNew ? String(rows.length + 1) : A.blockLabels(rows)[ri];
  const draw = (sh) => {
    const inf = info(r.ex) || []; const plan = r.prog === "plan"; const pw = A.planWeek(hoy(), S.cfg); const pp = PLAN_12[pw.idx];
    const p = A.prescribe(r, { sets: sets(), hoy: hoy(), cfg: S.cfg, extra: S.extra, meso: meso(), kcache: kcache() });
    const dsNew = structuredClone(ds); if (isNew) dsNew[di].rows.push({ ...r }); else dsNew[di].rows[ri] = { ...r };
    const g = inf[1]; const before = g ? A.plannedSets(ds, S.extra, null)[g] : 0, after = g ? A.plannedSets(dsNew, S.extra, null)[g] : 0;
    const st = (k, v, min, max, label, dis) => `<div class="field"><span>${label}</span><div class="stepper sm"${dis ? ' style="opacity:.45;pointer-events:none"' : ""}><button data-s="${k}" data-d="-1" aria-label="Menos ${label}">−</button><div class="v"><b>${v}</b></div><button data-s="${k}" data-d="1" aria-label="Más ${label}">+</button></div></div>`;
    $("#rs", sh).innerHTML = `<div class="shead"><div style="min-width:0"><div class="label">${isNew ? "Nuevo ejercicio" : "Ejercicio " + esc(lbl)}</div><h2 style="margin-top:4px">${esc(r.ex)}</h2></div><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div>
      <div class="row wrap" style="gap:6px;margin-top:10px"><span class="pill">${esc(inf[1] || "")}</span><span class="pill grey">${esc(inf[3] || "")}</span>${inf[4] ? `<span class="pill grey">${esc(inf[4])}</span>` : ""}<button class="pill grey" data-x="change" style="border:0">${ICON.swap.replace("<svg", '<svg width="13" height="13"')} Cambiar</button></div>
      ${inf[10] || inf[9] ? `<details class="tech"><summary>Técnica y por qué funciona</summary>${inf[10] ? `<p>${esc(inf[10])}</p>` : ""}${inf[9] ? `<p class="muted">${esc(inf[9])}</p>` : ""}</details>` : ""}
      <div class="card soft" style="margin-top:14px;display:grid;gap:6px"><span class="label" style="color:var(--red)">Si entrenaras hoy</span>
        <div class="mid">${p.series} × ${p.tgt}${p.rmax > p.tgt ? "–" + p.rmax : ""} <span class="muted" style="font-size:15px">con</span> ${p.kg ? kg(p.kg) : "carga de prueba"}</div>
        <div class="xs muted" style="line-height:1.45">${p.fase ? `<b>${esc(p.fase)}</b> · ` : ""}${!plan && p.series !== Number(r.series) ? `${r.series} series de base, ${p.series > r.series ? "más" : "menos"} por el mesociclo · ` : ""}${esc(p.motivo || "Sin datos todavía: la primera sesión calibra la carga.")}</div>
        ${g ? `<div class="xs" style="line-height:1.45">${esc(g)}: <b>${fmt(before, before % 1 ? 1 : 0)} → ${fmt(after, after % 1 ? 1 : 0)}</b> series por semana <span class="${A.volZone(after) === "optimo" ? "muted" : "accent b"}">(${A.volZone(after) === "bajo" ? "por debajo de " + VOL.min : A.volZone(after) === "alto" ? "por encima de " + VOL.max : "zona útil"})</span></div>` : ""}</div>
      <div class="field" style="margin-top:16px"><span>Cómo progresa</span><div class="seg">${Object.entries(MODELOS).map(([k, v]) => `<button data-m="${k}" aria-pressed="${r.prog === k}">${k === "auto" ? "Auto (RIR)" : k === "doble" ? "Doble" : "Plan 100"}</button>`).join("")}</div><span class="xs muted" style="line-height:1.45">${esc(MODEL_TXT[r.prog])}</span></div>
      ${plan ? `<div class="note" style="margin-top:12px">Esta semana (${pw.semana}/12, ${esc(pp[0])}): <b>${pp[1]} × ${pp[2]}–${pp[3]} a RIR ${pp[4]}</b>. ${esc(pp[5])}</div>` : ""}
      <div class="grid3" style="margin-top:14px">${st("series", r.series, 1, 8, "Series", plan)}${st("rmin", r.rmin, 1, 30, "Reps mín.", plan)}${st("rmax", r.rmax, 1, 30, "Reps máx.", plan)}</div>
      <div class="field" style="margin-top:12px${plan ? ";opacity:.45;pointer-events:none" : ""}"><span>Reps en reserva (RIR) objetivo</span><div class="rirs">${[0, 1, 2, 3, 4].map((v) => `<button data-rir="${v}" aria-pressed="${v === Number(r.rir)}">${v}</button>`).join("")}</div></div>
      <div class="field" style="margin-top:12px"><span>Descanso</span><div class="chips">${RESTS.map((s) => `<button class="chip" data-rest="${s}" aria-pressed="${s === r.restS}">${mmss(s)}</button>`).join("")}</div></div>
      <div class="between" style="margin-top:12px;padding:12px 14px;border-radius:16px;background:var(--surface-solid);border:1px solid var(--stroke)"><div><b class="sm">Superserie con el anterior</b><div class="xs muted" style="margin-top:2px">Se alternan sin descanso entre ellos.</div></div><button class="switch" role="switch" data-x="link" aria-checked="${!!r.link}" aria-label="Superserie con el anterior"${(isNew ? rows.length : ri) === 0 ? " disabled" : ""}></button></div>
      <label class="field" style="margin-top:12px"><span>Nota (se ve durante el entreno)</span><input class="in" id="rsNote" value="${esc(r.nota || "")}" placeholder="Ej.: agarre neutro, pausa abajo" maxlength="90"></label>
      <div class="stack" style="margin-top:16px"><button class="btn block" data-x="save">${isNew ? "Añadir a " + esc(ds[di].name) : "Guardar cambios"}</button>
        ${isNew ? "" : `<div class="grid2"><button class="btn sec" data-x="dup">${ICON.copy} Duplicar</button><button class="btn sec" data-x="del">${ICON.trash} Quitar</button></div>`}</div>`;
  };
  openSheet(`<div id="rs"></div>`, { onOpen: (sh) => {
    draw(sh);
    sh.addEventListener("input", (e) => { if (e.target.id === "rsNote") r.nota = e.target.value; });
    sh.addEventListener("click", async (e) => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.s) { const k = b.dataset.s; const lim = { series: [1, 8], rmin: [1, 30], rmax: [1, 30] }[k]; r[k] = A.clamp(Number(r[k]) + Number(b.dataset.d), ...lim); if (k === "rmin" && r.rmax < r.rmin) r.rmax = r.rmin; if (k === "rmax" && r.rmin > r.rmax) r.rmin = r.rmax; vibrate(6); return draw(sh); }
      if (b.dataset.m) { r.prog = b.dataset.m; return draw(sh); }
      if (b.dataset.rir) { r.rir = Number(b.dataset.rir); return draw(sh); }
      if (b.dataset.rest) { r.restS = Number(b.dataset.rest); return draw(sh); }
      const x = b.dataset.x; if (!x) return;
      if (x === "link") { r.link = !r.link; return draw(sh); }
      if (x === "change") { const ex = await pickExercise({ title: "Cambiar ejercicio", group: (info(r.ex) || [])[1] }); if (ex) { r.ex = ex; } return rowSheet(di, ri, { ...r }); }
      if (x === "save") { const out = { ex: r.ex, series: r.series, rmin: r.rmin, rmax: r.rmax, rir: r.rir, prog: r.prog, link: !!r.link, restS: r.restS, nota: (r.nota || "").trim() }; if (isNew) rows.push(out); else rows[ri] = out; fixLinks(rows); await saveRutina(ds); closeSheet(); S.dayIdx = null; render(); toast(isNew ? "Ejercicio añadido." : "Cambios guardados."); }
      if (x === "dup") { rows.splice(ri + 1, 0, { ...rows[ri], link: false }); await saveRutina(ds); closeSheet(); render(); toast("Ejercicio duplicado."); }
      if (x === "del") confirmSheet(`¿Quitar «${r.ex}»?`, "Se quita de este día. Su historial se conserva.", "Quitar", async () => { const gone = rows.splice(ri, 1)[0]; if (!gone.link && rows[ri] && rows[ri].link) rows[ri].link = false; fixLinks(rows); await saveRutina(ds); render(); }, true);
    });
  } });
}
