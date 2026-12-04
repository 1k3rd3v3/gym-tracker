// Entreno: rutina (editor), mesociclo autorregulado y objetivo 100 kg (proyección con incertidumbre).
import { PLAN_12, FASE_COLOR, GRUPOS, VOL } from "./data.js";
import * as A from "./algo.js";
import { S, hoy, sets, meso, days, view, on, render, appbar, section, saveCfg, barra } from "./core.js";
import { $, $$, esc, fmt, kg, sign, date, openSheet, closeSheet, confirmSheet, toast, chart, line, grad, axY, axX, col, ring, ICON } from "./ui.js";
import { rutinaTab } from "./editor.js";
import { todayPlan, syncDot } from "./hoy.js";
import { openCamera } from "./camara.js";

const TABS = [["rutina", "Rutina"], ["meso", "Mesociclo"], ["objetivo", "Objetivo"]];
view("entreno", () => {
  const t = TABS.some(([k]) => k === S.sub) ? S.sub : (S.tab.plan || "rutina"); S.tab.plan = t;
  const body = t === "objetivo" ? objetivo() : t === "meso" ? mesoTab() : rutinaTab();
  const tp = S.cfg.inicio ? todayPlan(S.dayIdx) : null;
  const cta = tp ? `<section class="section"><div class="grid2"><button class="btn" data-act="train"><span class="sq">${ICON.play}</span>${S.draft ? "Continuar" : "Empezar"}</button><button class="btn sec" data-act="camtest">${ICON.cam} Probar cámara</button></div></section>` : "";
  return { html: `${appbar("Entreno", t === "rutina" ? "Edita días, ejercicios y progresión" : t === "meso" ? "Volumen que se ajusta solo" : "Camino a los " + S.cfg.objetivoBarra + " kg en press banca", { actions: syncDot() })}${cta}
    <div class="tabs" role="tablist" aria-label="Secciones de entreno">${TABS.map(([k, v]) => `<button role="tab" data-act="ptab" data-t="${k}" aria-selected="${k === t}">${v}</button>`).join("")}</div>${body.html}`, after: body.after };
});
on("ptab", (el) => { S.tab.plan = el.dataset.t; S.sub = null; history.replaceState(null, "", "#entreno/" + el.dataset.t); render(); });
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
