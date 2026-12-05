// Plan: semana, bloque, objetivo y rutina (resumen) + páginas de detalle (rutina, bloque y volumen, objetivo).
import { PLAN_12, FASE_COLOR, GRUPOS, VOL } from "./data.js";
import * as A from "./algo.js";
import { S, hoy, sets, meso, days, view, on, act, render, appbar, section, saveCfg, barra } from "./core.js";
import { $, $$, esc, fmt, kg, sign, date, openSheet, closeSheet, confirmSheet, toast, chart, line, grad, axY, axX, col, ring, ICON } from "./ui.js";
import { rutinaTab } from "./editor.js";
import { todayPlan, syncDot } from "./hoy.js";
import { openCamera } from "./camara.js";
import { loadWeeks, loadReading } from "./science/load.js";

// Plan, de un vistazo: qué toca cada día de esta semana, en qué punto del bloque estás (y qué cambia), cómo vas hacia
// tu objetivo y tu rutina. Lo complejo (mesociclo autorregulado, predictor de mesetas, fatiga, Kalman) trabaja detrás;
// el detalle está a un toque: Rutina, Bloque y volumen, Objetivo.
const SUB = { rutina: ["Rutina", "Días, ejercicios y progresión"], meso: ["Bloque y volumen", "Cómo se ajusta tu volumen cada semana"], objetivo: ["Objetivo", "Proyección de tu press de banca"] };
view("entreno", () => {
  if (SUB[S.sub]) { const body = S.sub === "objetivo" ? objetivo() : S.sub === "meso" ? mesoTab() : rutinaTab(); return { html: `${appbar(SUB[S.sub][0], SUB[S.sub][1], { back: true })}${body.html}`, after: body.after }; }
  if (!S.cfg.inicio) return { html: `${appbar("Plan", "")}<section class="section"><div class="card empty">Crea tu plan en Hoy para ver aquí tu semana, tu bloque y tu objetivo.</div></section>` };
  return overview();
});
const DOW = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
// Semana actual día a día: hecho, saltado, hoy, previsto o descanso. Los días previstos siguen el orden de tu rutina.
export function weekSchedule() {
  const ds = days(); const H = hoy(); const lunes = A.monday(H); const plan = new Set(S.cfg.dias || []);
  const byDate = {}; S.sesiones.forEach((x) => { if (x.fecha >= lunes) (byDate[x.fecha] ||= []).push(x); });
  let rot = A.nextDayIndex(ds, S.sesiones);
  return DOW.map((_, i) => {
    const d = A.addDays(lunes, i); const done = byDate[d]; const planned = plan.has(A.dow(d));
    if (done) return { d, estado: "hecho", nombre: done.map((x) => x.dia).join(" + "), min: done.reduce((a, x) => a + (x.duracion || 0), 0), series: done.reduce((a, x) => a + (x.sets || []).reduce((b, e) => b + (e.series || []).length, 0), 0) };
    if (d < H) return { d, estado: planned ? "saltado" : "descanso" };
    if (!planned) return { d, estado: "descanso", hoy: d === H };
    const idx = d === H && S.dayIdx != null ? S.dayIdx : rot; rot = (idx + 1) % ds.length;
    return { d, estado: d === H ? "hoy" : "previsto", nombre: ds[idx] ? ds[idx].name : "", idx };
  });
}
function overview() {
  const ds = days(); const wk = weekSchedule(); const m = meso(); const max = S.cfg.mesoMax || 6; const H = hoy();
  const hechos = wk.filter((x) => x.estado === "hecho").length, previstos = wk.filter((x) => x.estado !== "descanso").length;
  // Bloque: semanas del mesociclo, descarga prevista (predictor de mesetas o máximo de semanas) y qué cambia ahora.
  const ini = m.inicio || A.monday(S.cfg.mesoInicio || S.cfg.inicio || H); const dp = S.meta.descargaPrevista && S.meta.descargaCancelada !== S.meta.descargaPrevista.lunes ? S.meta.descargaPrevista : null;
  const dW = dp && dp.lunes >= A.monday(H) ? Math.floor(A.daysBetween(ini, dp.lunes) / 7) + 1 : null; const nW = dW ? Math.max(dW, m.semana || 1) : Math.max(max, m.semana || 1);
  const segs = Array.from({ length: nW }, (_, i) => { const w = i + 1; const cls = m.deload && w === (m.semana || w) ? "cur d" : w < (m.semana || 1) ? "past" : w === (m.semana || 1) ? "cur" : ""; return `<i class="${cls}${w === dW ? " d" : ""}" title="Semana ${w}${w === dW ? " · descarga prevista" : ""}">${w === dW ? "D" : w}</i>`; }).join("");
  const ups = Object.entries(m.mult || {}).filter(([, x]) => x > 1).map(([g]) => g), downs = Object.entries(m.mult || {}).filter(([, x]) => x < 1).map(([g]) => g);
  const few = (l) => (l.length > 3 ? `${l.slice(0, 3).join(", ")} y ${l.length - 3} más` : l.join(", ")).toLowerCase();
  const cambio = m.deload ? `Semana de descarga: mitad de series y 2 repeticiones más en reserva${m.motivo ? ` (${esc(m.motivo)})` : ""}.` : ups.length || downs.length ? `${ups.length ? `Más series en <b>${esc(few(ups))}</b>` : ""}${ups.length && downs.length ? " · " : ""}${downs.length ? `menos en <b>${esc(few(downs))}</b>` : ""}: así responde tu fuerza.` : "Volumen estable: sigues progresando con lo que haces.";
  const nextDl = m.deload ? "" : dW ? `Descarga prevista la semana ${dW}${dp && dp.motivo ? ` · ${esc(dp.motivo)}` : ""}.` : `Descarga como muy tarde en la semana ${max}, o antes si tu fuerza deja de subir.`;
  // Carga de la semana (sRPE) frente a tu habitual: el termómetro del bloque.
  const lr = loadReading(loadWeeks(S.sesiones, H, 6)); const carga = lr.cur.total > 0 ? `<button class="loadline" data-go="analisis/recuperacion"><span>Carga esta semana</span><b>${fmt(lr.cur.total, 0)} UA${lr.base ? ` · habitual ${fmt(lr.base, 0)}` : ""}</b></button>` : "";
  // Objetivo
  const pr = A.benchProjection(sets(), S.cfg, H); const goal = S.cfg.objetivoBarra; const pw = A.planWeek(H, S.cfg); const p12 = PLAN_12[pw.idx];
  const objetivoCard = `<button class="card tap goalc" data-go="entreno/objetivo" aria-label="Objetivo de press de banca">
      <div class="row" style="gap:16px">${ring(pr.k ? pr.cur / goal : 0, 72, 8, `<b style="font-size:13px">${pr.k ? Math.min(100, Math.round((pr.cur / goal) * 100)) + "%" : "—"}</b>`)}
        <div style="min-width:0;flex:1"><div class="label">Objetivo · press banca</div><div class="mid" style="margin-top:4px">${pr.k ? fmt(pr.cur, 1) : "—"}<span class="unit">/ ${goal} kg</span></div>
          <div class="xs muted" style="margin-top:4px;line-height:1.45">${pr.k ? (pr.cur >= goal ? "¡Objetivo alcanzado!" : pr.eta ? `Llegada estimada: ${esc(date(pr.eta, { month: "long", year: "numeric" }))}${pr.prob != null ? ` · ${Math.round(pr.prob * 100)} % para tu fecha` : ""}` : "Aún sin fecha estimada") : "Registra un press de banca para estimarlo"}</div></div>
        <span class="chev dim">${ICON.chev}</span></div>
      <div class="planline"><span>Plan de press · semana ${pw.semana} de 12</span><b>${esc(p12[0])} · ${p12[1]} × ${p12[2]}${p12[3] > p12[2] ? "–" + p12[3] : ""} a RIR ${p12[4]}</b></div></button>`;
  // Volumen de la semana (resumen)
  const base = A.plannedSets(ds, S.extra, m); const done = A.muscleSets(sets(), A.monday(H), H, S.extra);
  const groups = GRUPOS.filter((g) => base[g] > 0).sort((a, b) => base[b] - base[a]).slice(0, 6);
  const volCard = groups.length ? `<button class="card tap" data-go="entreno/meso" aria-label="Series por músculo esta semana"><div class="ch"><span class="t">Series por músculo · esta semana</span><span class="chev">${ICON.chev}</span></div>
      <div class="vmini">${groups.map((g) => { const pct = Math.min(1, (done[g] || 0) / Math.max(1, base[g])); return `<div><span>${esc(g)}</span><div class="meter"><i style="width:${pct * 100}%"></i></div><b>${fmt(done[g] || 0, (done[g] || 0) % 1 ? 1 : 0)}<small>/${fmt(base[g], 0)}</small></b></div>`; }).join("")}</div></button>` : "";
  const rutinaCard = `<div class="card"><div class="ch"><span class="t">Tu rutina · ${ds.length} días</span></div>
      <div class="rdays">${ds.map((d, i) => { const n = (d.rows || []).length, sr = (d.rows || []).reduce((a, r) => a + (Number(r.series) || 0), 0); return `<button class="rday" data-act="pday" data-i="${i}"><b>${esc(String(d.name).split(" · ")[0])}</b><span>${n} ejercicios · ${sr} series</span></button>`; }).join("")}</div>
      <div class="grid2" style="margin-top:12px"><button class="btn sec sm" data-go="entreno/rutina">${ICON.edit} Editar rutina</button><button class="btn sec sm" data-act="camtest">${ICON.cam} Cámara</button></div></div>`;
  const html = `${appbar("Plan", `${hechos} de ${previstos} entrenos esta semana`, { actions: syncDot() })}
    <div class="plangrid"><div class="pcol"><section class="section"><div class="section-h"><h2>Esta semana</h2><span class="xs muted">${esc(date(A.monday(H), { day: "numeric", month: "short" }))} – ${esc(date(A.addDays(A.monday(H), 6), { day: "numeric", month: "short" }))}</span></div>
      <div class="week">${wk.map((x, i) => `<button class="wday ${x.estado}${x.hoy ? " hoy" : ""}" ${x.idx != null ? `data-act="pday" data-i="${x.idx}"` : x.estado === "hecho" ? 'data-go="analisis/historial"' : "disabled"} aria-label="${DOW[i]}: ${x.estado === "descanso" ? "descanso" : esc(x.nombre || "")} (${x.estado})">
        <span class="dn">${DOW[i].slice(0, 3)}<small>${A.parse(x.d).getDate()}</small></span>
        <span class="nm">${x.estado === "descanso" ? (x.hoy ? "Hoy descansas<small>Recuperar también es entrenar</small>" : "Descanso") : x.estado === "saltado" ? "No entrenaste" : esc(String(x.nombre || "").split(" · ")[0])}${x.estado === "hecho" ? `<small>${x.series} series · ${x.min} min</small>` : x.estado === "hoy" ? "<small>Toca hoy</small>" : ""}</span>
        <span class="st">${x.estado === "hecho" ? ICON.check : x.estado === "hoy" ? `<em>Hoy</em>` : x.estado === "previsto" ? ICON.chev : ""}</span></button>`).join("")}</div></section></div>
    <div class="pcol"><section class="section"><div class="section-h"><h2>Tu bloque</h2><button class="link" data-go="entreno/meso">Detalle</button></div>
      <div class="card block"><div class="between"><div><div class="mid">${m.deload ? "Descarga" : `Semana ${m.semana || 1} de ${dW || max}`}</div><div class="xs muted" style="margin-top:4px">${nextDl}</div></div></div>
        <div class="segs" role="img" aria-label="Semanas del bloque">${segs}</div>
        <p class="sm" style="margin:12px 0 0;line-height:1.5">${cambio}</p>${carga}</div></section>
    <section class="section"><div class="section-h"><h2>Objetivo</h2></div>${objetivoCard}</section>
    ${volCard ? `<section class="section">${volCard}</section>` : ""}
    <section class="section">${rutinaCard}</section></div></div>`;
  return { html };
}
// Detalle de un día: lo que harás (ya ajustado a tu fatiga) y botón para empezarlo.
on("pday", (el) => {
  const i = Number(el.dataset.i); const tp = todayPlan(i); const d = tp.day;
  openSheet(`<div class="shead"><div><h2>${esc(String(d.name).split(" · ")[0])}</h2><p class="muted sm" style="margin:4px 0 0">${tp.pres.length} ejercicios · ~${tp.mins} min${tp.ajustes ? ` · ${tp.ajustes} ajustes por fatiga` : ""}</p></div><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div>
    <div class="plist">${tp.pres.map((p) => `<div class="pit"><div><b>${esc(p.ex)}</b><span>${p.series} series · ${p.rmin}${p.rmax > p.rmin ? "–" + p.rmax : ""} reps · RIR ${p.rir} · ${Math.floor(p.rest / 60)}:${String(Math.round(p.rest % 60)).padStart(2, "0")} descanso</span>${(p.ajustes || []).length ? `<small>${esc(p.ajustes[0].texto)}</small>` : ""}</div><em>${p.kg ? kg(p.kg) : "prueba"}</em></div>`).join("")}</div>
    <button class="btn block" id="pdGo" style="margin-top:14px">${ICON.play} ${S.draft ? "Continuar el entreno en curso" : "Empezar este entreno"}</button>`, { onOpen: (sh) => $("#pdGo", sh).addEventListener("click", () => { if (!S.draft) S.dayIdx = i; closeSheet(true); act("train"); }) });
});
on("camtest", () => { const tp = todayPlan(S.dayIdx); openCamera({ ex: tp.pres[0] ? tp.pres[0].ex : "Press banca plano con mancuernas", standalone: true, candidates: tp.pres.map((p) => p.ex) }); });

// ── Objetivo ──
function objetivo() {
  const pr = A.benchProjection(sets(), S.cfg, hoy()); const goal = S.cfg.objetivoBarra; const wk = A.planWeek(hoy(), S.cfg);
  if (!pr.k) return { html: `<section class="section"><div class="card empty">Registra una sesión con <b>press banca plano con mancuernas</b> (o tu mejor serie en la configuración inicial) y aquí verás cuándo llegarás a ${goal} kg y con qué probabilidad.</div></section>${bloque(wk)}` };
  const prob = pr.prob; const done = pr.cur >= goal;
  const etaTxt = done ? "¡Objetivo alcanzado!" : pr.eta ? esc(date(pr.eta, { month: "long", year: "numeric" })) : "Sin fecha aún";
  const rangeTxt = !done && pr.etaMin && pr.etaMax ? `entre ${esc(date(pr.etaMin, { month: "short", year: "2-digit" }))} y ${esc(date(pr.etaMax, { month: "short", year: "2-digit" }))}` : !done && pr.etaMin ? `desde ${esc(date(pr.etaMin, { month: "short", year: "2-digit" }))}` : "";
  const html = `<section class="section"><div class="card">
      <div class="between" style="align-items:flex-start"><div><div class="label">Press banca · barra equivalente</div><div class="xl" style="margin-top:8px">${fmt(pr.cur, 1)}<span class="unit">kg</span></div>
        <div class="sm muted" style="margin-top:6px">±${fmt(1.64 * pr.curSd, 1)} kg · ${sign(pr.rate, 2, " kg/sem")}</div></div>
        ${ring(pr.cur / goal, 86, 9, `<b style="font-size:15px">${Math.min(100, Math.round((pr.cur / goal) * 100))}%</b><span class="muted" style="font-size:10px">de ${goal}</span>`)}</div>
      <div class="today" style="margin-top:14px"><div class="rows"><div class="it"><span>Llegada estimada</span><b>${etaTxt}</b></div>${rangeTxt ? `<div class="it"><span>Rango probable</span><b>${rangeTxt}</b></div>` : ""}
        ${prob != null ? `<div class="it"><span>Probabilidad para el ${esc(date(S.cfg.fechaObjetivo, { day: "numeric", month: "short", year: "numeric" }))}</span><b>${Math.round(prob * 100)} %</b></div>` : ""}
        ${pr.needed ? `<div class="it"><span>Ritmo necesario</span><b>${sign(pr.needed, 2, " kg/sem")}</b></div>` : ""}</div></div>
      <button class="btn block" data-act="goal">Ajustar objetivo</button></div></section>
    ${section("Proyección", `<div class="card"><div class="chart"><canvas id="cProj" aria-label="Proyección del press banca"></canvas></div>
      <p class="xs muted" style="margin:10px 0 0;line-height:1.5">Línea: tu fuerza estimada (filtro de Kalman sobre cada sesión). Banda: el 80 % de los futuros probables, con rendimientos decrecientes. Línea discontinua: la meta.</p></div>`)}
    ${bloque(wk)}`;
  const after = () => {
    const c = col(); const hist = pr.history.filter((h) => h.fecha >= A.addDays(hoy(), -182)); const fan = pr.fan;
    const labels = [...hist.map((h) => h.fecha), ...fan.slice(1).map((f) => f.fecha)];
    const nH = hist.length; const pad = (arr, before) => [...Array(before).fill(null), ...arr];
    chart("cProj", { type: "line", data: { labels, datasets: [
      line(pad(fan.map((f) => f.hi), nH - 1), { borderWidth: 0, fill: "+1", backgroundColor: `rgba(${c.inkRgb},0.1)`, glow: null, halo: false, tension: 0.3 }),
      line(pad(fan.map((f) => f.lo), nH - 1), { borderWidth: 0, fill: false, glow: null, halo: false, tension: 0.3 }),
      line(pad(fan.map((f) => f.v), nH - 1), { borderDash: [5, 5], borderWidth: 2, glow: null, halo: false }),
      line(hist.map((h) => h.v), { fill: true, backgroundColor: grad(0.22) }),
      line(labels.map(() => goal), { borderColor: c.red, borderWidth: 1.5, borderDash: [3, 4], glow: null, halo: false, pointRadius: 0 }),
    ] }, options: { interaction: { mode: "index", intersect: false }, scales: { y: axY(" kg", { suggestedMax: goal + 2 }), x: axX({ ticks: { maxTicksLimit: 5, maxRotation: 0, callback(v, i, t) { const m = date(this.getLabelForValue(v), { month: "short" }); return i && date(this.getLabelForValue(t[i - 1].value), { month: "short" }) === m ? "" : m; } } }) },
      plugins: { tooltip: { filter: (i) => i.datasetIndex === 2 || i.datasetIndex === 3, callbacks: { title: (it) => date(it[0].label, { day: "numeric", month: "short", year: "2-digit" }), label: (i) => (i.datasetIndex === 3 ? "Estimado " : "Proyección ") + fmt(i.raw, 1) + " kg" } } } } });
  };
  return { html, after };
}
function bloque(wk) {
  const p = PLAN_12[wk.idx];
  return section("Bloque de 12 semanas", `<div class="card"><div class="weeks12">${PLAN_12.map((x, i) => `<i class="${i === wk.idx ? "cur" : ""}" style="background:${FASE_COLOR[x[0]]};color:${x[0] === "Descarga" ? "#111" : "#fff"};box-shadow:inset 0 0 0 1px var(--line-2)" title="${esc(x[0])}">${i + 1}</i>`).join("")}</div>
    <div class="between" style="margin-top:14px"><div><div class="label">Semana ${wk.semana} · bloque ${wk.bloque}</div><h3 style="margin-top:4px">${esc(p[0])}: ${p[1]} × ${p[2]}${p[3] > p[2] ? "–" + p[3] : ""} a RIR ${p[4]}</h3></div></div>
    <p class="muted sm" style="margin:6px 0 0;line-height:1.5">${esc(p[5])} Se aplica a los ejercicios marcados como «Plan 100» en tu rutina.</p>
    <div class="row wrap" style="gap:10px;margin-top:12px">${Object.entries(FASE_COLOR).map(([k, v]) => `<span class="xs muted row" style="gap:5px"><i style="width:10px;height:10px;border-radius:3px;background:${v}"></i>${esc(k)}</span>`).join("")}</div></div>`,
    `<button class="link" data-act="replan">Reiniciar</button>`);
}
on("goal", () => {
  let g = S.cfg.objetivoBarra; const f = S.cfg.fechaObjetivo || A.addDays(hoy(), 7 * 40);
  openSheet(`<div class="shead"><h2>Objetivo</h2><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div>
    <div class="stack" style="margin-top:14px"><div class="field"><span>Press banca con barra (kg)</span><div class="stepper"><button data-g="-2.5" aria-label="Menos">−</button><div class="v"><b id="gV">${fmt(g, g % 1 ? 1 : 0)}</b><small>kg con barra</small></div><button data-g="2.5" aria-label="Más">+</button></div></div>
    <label class="field"><span>Fecha objetivo</span><input class="in" id="gF" type="date" value="${esc(f)}"></label>
    <label class="field"><span>Factor mancuernas → barra</span><input class="in" id="gK" type="number" inputmode="decimal" step="0.05" value="${S.cfg.factor}"><span class="xs dim" style="line-height:1.45">Barra ≈ 2 × mancuerna × factor. Con mancuernas sueles mover un 20-25 % menos que con barra (1,25 por defecto).</span></label>
    <button class="btn block" id="gOk">Guardar</button></div>`, { onOpen: (sh) => sh.addEventListener("click", async (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.g) { g = A.clamp(g + Number(b.dataset.g), 20, 300); $("#gV", sh).textContent = fmt(g, g % 1 ? 1 : 0); }
    if (b.id === "gOk") { await saveCfg({ objetivoBarra: g, fechaObjetivo: $("#gF", sh).value || null, factor: A.clamp(Number($("#gK", sh).value) || 1.25, 1, 1.6) }); closeSheet(); render(); }
  }) });
});
on("replan", () => confirmSheet("¿Reiniciar el bloque?", "La semana 1 del bloque de 12 semanas pasa a ser esta.", "Reiniciar", async () => { await saveCfg({ planInicio: A.monday(hoy()) }); render(); toast("Bloque reiniciado: semana 1."); }));

// ── Mesociclo ──
function mesoTab() {
  const m = meso(); const ds = days(); const base = A.plannedSets(ds, S.extra, null); const adj = A.plannedSets(ds, S.extra, m);
  const groups = GRUPOS.filter((g) => base[g] > 0);
  const lunes = A.monday(hoy()); const done = A.muscleSets(sets(), lunes, hoy(), S.extra);
  const st = { sube: ["Progresa", "b"], igual: ["Estable", "muted"], baja: ["Retrocede", "accent b"] };
  const weeks = m.log.filter((l) => l.tipo !== "semana").slice(-6).reverse();
  const max = Math.max(26, ...groups.map((g) => Math.max(adj[g], done[g])));
  const html = `<section class="section"><div class="card ${m.deload ? "soft" : ""}">
      <div class="between"><div><div class="label">${m.deload ? "Esta semana" : "Mesociclo actual"}</div><div class="big" style="margin-top:6px">${m.deload ? "Descarga" : "Semana " + m.semana}</div></div>
        ${ring(m.deload ? 1 : Math.min(1, m.semana / (S.cfg.mesoMax || 6)), 64, 7, `<b style="font-size:12px">${m.deload ? "D" : m.semana + "/" + (S.cfg.mesoMax || 6)}</b>`)}</div>
      <p class="muted sm" style="margin:10px 0 0;line-height:1.5">${m.deload ? `Mitad de series y 2 reps más en reserva (${esc(m.motivo || "toca recuperar")}). La semana que viene empieza un mesociclo nuevo.` : `Cada lunes miro cómo ha cambiado tu fuerza en cada músculo: si progresa, +10 % de series; si retrocede, −10 %. La descarga llega sola si 2 músculos retroceden, si cae el press o al llegar a ${S.cfg.mesoMax || 6} semanas.`}</p>
      <div class="grid2" style="margin-top:14px"><button class="btn sec sm" data-act="deload"${m.deload ? " disabled" : ""}>Descargar esta semana</button><button class="btn sec sm" data-act="newmeso">Nuevo mesociclo</button></div></div></section>
    ${section("Series por músculo esta semana", `<div class="card"><div class="bars">${groups.map((g) => { const mult = m.mult[g] || 1; const s = m.status[g]; return `<div class="b" style="grid-template-columns:86px 1fr 64px"><span>${esc(g)}${s ? `<small class="xs ${st[s][1]}" style="display:block">${st[s][0]}</small>` : ""}</span><div class="tr"><div class="zone" style="left:${(VOL.min / max) * 100}%;width:${((VOL.max - VOL.min) / max) * 100}%"></div><i style="width:${Math.min(100, (done[g] / max) * 100)}%"></i></div><span class="n">${fmt(done[g], done[g] % 1 ? 1 : 0)}<span class="muted" style="font-weight:600">/${fmt(adj[g], 0)}</span>${mult !== 1 ? `<small class="xs ${mult > 1 ? "b" : "accent"}" style="display:block">${mult > 1 ? "+" : "−"}${Math.round(Math.abs(mult - 1) * 100)} %</small>` : ""}</span></div>`; }).join("")}</div>
      <p class="xs muted" style="margin:12px 0 0;line-height:1.5">Hechas / previstas con el ajuste del mesociclo. Franja clara: ${VOL.min}-${VOL.max} series, la zona útil para la mayoría.</p></div>`)}
    ${section("Ajustes de duración", `<div class="card between"><div><h3>Semanas máximas por mesociclo</h3><div class="muted xs" style="margin-top:4px">Después toca descarga aunque todo vaya bien.</div></div><div class="stepper sm" style="width:136px"><button data-act="mesomax" data-d="-1" aria-label="Menos">−</button><div class="v"><b>${S.cfg.mesoMax || 6}</b></div><button data-act="mesomax" data-d="1" aria-label="Más">+</button></div></div>`)}
    ${weeks.length ? section("Historial", `<div class="listg">${weeks.map((l) => `<div class="li"><span class="ic">${l.tipo === "descarga" ? ICON.check : ICON.cal}</span><span class="t">${esc(l.texto)}<small>Semana del ${esc(date(l.semana, { day: "numeric", month: "short" }))}</small></span></div>`).join("")}</div>`) : ""}`;
  return { html };
}
on("deload", () => confirmSheet("¿Descargar esta semana?", "Mitad de series y 2 reps más en reserva hasta el domingo. Útil si vas cansado, con molestias o de viaje.", "Descargar", async () => { await saveCfg({ descargaManual: hoy() }); render(); toast("Semana de descarga activada."); }));
on("newmeso", () => confirmSheet("¿Empezar un mesociclo nuevo?", "El volumen vuelve al de tu rutina y la cuenta de semanas empieza hoy.", "Empezar", async () => { await saveCfg({ mesoInicio: A.monday(hoy()), descargaManual: null }); render(); toast("Mesociclo nuevo: semana 1."); }));
on("mesomax", async (el) => { await saveCfg({ mesoMax: A.clamp((S.cfg.mesoMax || 6) + Number(el.dataset.d), 3, 10) }); render(); });
