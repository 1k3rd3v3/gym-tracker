// Inicio: próximo entreno, indicadores clave y estado del mesociclo.
import { TEMPLATES, DEFAULT_CFG, BANCA } from "./data.js";
import * as A from "./algo.js";
import { db } from "./db.js";
import { makeDemo } from "./demo.js";
import { S, hoy, sets, kf, meso, days, view, on, go, render, appbar, section, hasDemo, barra, load, saveCfg, kcache, info } from "./core.js";
import { $, $$, esc, fmt, kg, kgn, sign, date, openSheet, closeSheet, toast, ring, ICON } from "./ui.js";

const saludo = () => { const h = new Date().getHours(); return h < 6 ? "Buenas noches" : h < 13 ? "Buenos días" : h < 21 ? "Buenas tardes" : "Buenas noches"; };

export function todayPlan(dayIdx) {
  const ds = days(); const m = meso();
  if (dayIdx == null || dayIdx >= ds.length) dayIdx = A.nextDayIndex(ds, S.sesiones);
  const day = ds[dayIdx];
  const pres = (day.rows || []).map((r) => A.prescribe(r, { sets: sets(), hoy: hoy(), cfg: S.cfg, extra: S.extra, meso: m, kcache: kcache() }));
  return { ds, day, dayIdx, pres, meso: m, mins: Math.round(pres.reduce((a, p) => a + p.series * (p.rest + 40), 0) / 60) };
}

view("inicio", () => {
  if (!S.cfg.inicio) return welcome();
  const tp = todayPlan(S.dayIdx); S.dayIdx = tp.dayIdx;
  const m = tp.meso; const wk = A.planWeek(hoy(), S.cfg);
  const k = kf(BANCA); const cur = k ? barra(k.level) : null; const goal = S.cfg.objetivoBarra;
  const fechas = new Set(S.sesiones.map((s) => s.fecha)); const lunes = A.monday(hoy()); const plan = new Set(S.cfg.dias || []);
  let hechas = 0; const week = ["L", "M", "X", "J", "V", "S", "D"].map((n, i) => { const d = A.addDays(lunes, i); const on = fechas.has(d); if (on) hechas++; return `<div class="d"><span>${n}</span><i class="${on ? "on" : plan.has(i + 1) ? "plan" : ""} ${d === hoy() ? "today" : ""}">${A.parse(d).getDate()}</i></div>`; }).join("");
  // Series duras hechas esta semana frente a las previstas (con el ajuste del mesociclo).
  const totDone = sets().filter((s) => s.fecha >= lunes && s.fecha <= hoy() && s.rir <= 4).length;
  const totPlan = Math.round(tp.ds.reduce((a, d) => a + (d.veces || 1) * (d.rows || []).reduce((b, r) => { const g = (info(r.ex) || [])[1]; return b + (Number(r.series) || 0) * (m.deload ? 0.5 : m.mult[g] || 1); }, 0), 0));
  const tr = A.weightTrend(S.cuerpo); const rate = A.weightRate(tr);
  const draft = S.draft;
  const prs = S.sesiones.filter((s) => s.prs).slice(-3).reverse();
  const hero = draft ? `<button class="card hero tap" data-act="train">
      <div class="hero-top"><div><div class="label">Entreno en curso</div><div class="big" style="font-size:28px;margin-top:6px">${esc(draft.dia)}</div></div><span class="pill w dot">${Math.round((Date.now() - draft.inicio) / 60000)} min</span></div>
      <div class="hero-list">${draft.ex.slice(0, 4).map((e) => `<div class="it"><span>${esc(e.ex)}</span><b>${Math.min(e.done.length, e.series)}/${e.series}</b></div>`).join("")}</div>
      <span class="btn light block" style="position:relative;z-index:1">Continuar</span></button>`
    : `<div class="card hero">
      <div class="hero-top"><div><div class="label">Próximo entreno</div><div class="big" style="font-size:28px;margin-top:6px">${esc(tp.day.name)}</div><div class="muted sm" style="margin-top:6px">${tp.pres.length} ejercicios · ~${tp.mins} min</div></div>
        <span class="pill w">${m.deload ? "Descarga" : "Meso · sem " + m.semana}</span></div>
      <div class="hero-list">${tp.pres.slice(0, 4).map((p) => `<div class="it"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.ex)}</span><b>${p.series} × ${p.tgt} · ${p.kg ? kg(p.kg) : "prueba"}</b></div>`).join("")}${tp.pres.length > 4 ? `<div class="it muted"><span>y ${tp.pres.length - 4} más</span></div>` : ""}</div>
      <button class="btn light block" data-act="train" style="position:relative;z-index:1">${ICON.play} Empezar</button></div>
      <div class="chips">${tp.ds.map((d, i) => `<button class="chip" data-act="pickday" data-i="${i}" aria-pressed="${i === tp.dayIdx}">${esc(d.name)}</button>`).join("")}</div>`;
  const html = `${appbar(saludo() + (S.cfg.nombre ? ", " + S.cfg.nombre : ""), esc(date(hoy(), { weekday: "long", day: "numeric", month: "long" })))}
  ${hasDemo() ? `<div class="note" style="margin-bottom:8px">Estás viendo <b>datos de ejemplo</b>. Bórralos en Más › Copia de seguridad cuando empieces.</div>` : ""}
  <section class="section">${hero}</section>
  ${section("Tu semana", `<div class="grid2">
    <button class="card tap tile" data-go="plan"><span class="label">Press banca</span>
      <div class="row" style="gap:12px">${ring(cur ? cur / goal : 0, 58, 7, `<b style="font-size:11px">${cur ? Math.round((cur / goal) * 100) + "%" : "—"}</b>`)}<div><div class="mid">${cur ? fmt(cur, 1) : "—"}<span class="unit">kg</span></div><div class="xs muted">de ${goal} con barra</div></div></div>
      <span class="xs foot ${k && k.trend > 0 ? "accent b" : "muted"}">${k ? sign(barra(k.trend), 2, " kg/sem") : "Registra un press"}</span></button>
    <div class="card tile"><span class="label">Sesiones</span><div class="mid">${hechas}<span class="unit">/ ${S.cfg.dps}</span></div><div class="week7" style="gap:3px;margin-top:2px">${week}</div></div>
    <button class="card tap tile" data-go="progreso/volumen"><span class="label">Volumen</span><div class="mid">${fmt(totDone, 0)}<span class="unit">/ ${fmt(totPlan, 0)} series</span></div><div class="progress foot"><i style="width:${Math.min(100, (totDone / Math.max(1, totPlan)) * 100)}%"></i></div></button>
    <button class="card tap tile" data-go="progreso/cuerpo"><span class="label">Peso</span><div class="mid">${tr.length ? fmt(tr[tr.length - 1].trend, 1) : "—"}<span class="unit">kg</span></div><span class="xs foot ${rate ? "accent b" : "muted"}">${rate ? sign(rate.kgWk, 2, " kg/sem") : "Añade pesajes"}</span></button>
  </div>`)}
  ${section("Mesociclo", `<button class="card tap" data-go="plan/meso"><div class="between"><div><h3>${m.deload ? "Semana de descarga" : "Semana " + m.semana + " de acumulación"}</h3><div class="muted sm" style="margin-top:4px">${m.deload ? "Mitad de series y 2 reps más en reserva: " + esc(m.motivo || "toca recuperar") + "." : "El volumen se ajusta solo según cómo progresa cada músculo. Bloque 100 kg: semana " + wk.semana + "/12 · " + esc(wk.fase) + "."}</div></div><span class="dim">${ICON.chev}</span></div></button>`)}
  ${prs.length ? section("Récords recientes", `<div class="listg">${prs.map((s) => `<div class="li"><span class="ic">${ICON.dumb}</span><span class="t">${esc(s.dia)}<small>${esc(date(s.fecha, { weekday: "short", day: "numeric", month: "short" }))}</small></span><span class="tr accent">${s.prs} PR</span></div>`).join("")}</div>`) : ""}
  ${backupNudge()}`;
  return { html };
});
function backupNudge() {
  if (hasDemo() || S.sesiones.length < 3) return "";
  const last = S.meta.lastBackup; const dd = last ? A.daysBetween(last.slice(0, 10), hoy()) : 999;
  return dd > 14 ? section("Copia de seguridad", `<button class="card tap" data-go="mas/copia"><div class="between"><div><h3>Guarda una copia</h3><div class="muted sm" style="margin-top:4px">${last ? "Última hace " + dd + " días" : "Aún no has hecho ninguna"}. Tus datos solo viven en este móvil.</div></div><span class="dim">${ICON.chev}</span></div></button>`) : "";
}
on("pickday", (el) => { S.dayIdx = Number(el.dataset.i); render(); });

// ── Bienvenida y configuración inicial ──
function welcome() {
  return { html: `${appbar("Gym Tracker", "Mancuernas, banco y un objetivo: 100 kg en press de banca.")}
  <section class="section"><div class="card hero"><div class="row" style="gap:16px;position:relative;z-index:1">${ring(0.72, 84, 9, "", "#fff", "rgba(255,255,255,.25)")}
    <div><h3 style="font-size:19px">Tu entrenador de bolsillo</h3><p class="muted sm" style="line-height:1.5;margin:6px 0 0">Calcula la carga de cada serie, la ajusta según cómo te salga y planifica tu volumen y tu camino a los 100 kg.</p></div></div></div></section>
  <section class="section"><button class="btn block" data-act="setup">Empezar</button><button class="btn sec block" data-act="demo">Ver con datos de ejemplo</button>
  <p class="muted xs" style="text-align:center;line-height:1.5">Tus datos se guardan solo en este móvil. Puedes exportar una copia cuando quieras.</p></section>` };
}
on("setup", () => {
  let tpl = "tp"; const dias = new Set(TEMPLATES.tp.dias);
  const dayBtns = () => ["L", "M", "X", "J", "V", "S", "D"].map((d, i) => `<button class="chip" data-d="${i + 1}" aria-pressed="${dias.has(i + 1)}">${d}</button>`).join("");
  openSheet(`<div class="shead"><h2>Tu plan</h2><button class="icon-btn" data-sheet-close aria-label="Cerrar">${ICON.close}</button></div><p class="muted sm">Todo se puede cambiar después.</p>
    <div class="stack" style="margin-top:14px">
      <div class="field"><span>Rutina</span><div class="seg" id="stTpl"><button data-t="tp" aria-pressed="true">Torso/Pierna</button><button data-t="fb" aria-pressed="false">Full Body</button><button data-t="ppl" aria-pressed="false">PPL</button></div></div>
      <div class="field"><span>Días que entrenas</span><div class="chips" id="stDias">${dayBtns()}</div></div>
      <div class="grid2"><label class="field"><span>Salto entre mancuernas</span><input class="in" id="stInc" type="number" inputmode="decimal" step="0.5" value="2"></label><label class="field"><span>Mancuerna máxima</span><input class="in" id="stMax" type="number" inputmode="decimal" value="50"></label></div>
      <div class="field"><span>Tu mejor serie reciente de press banca con mancuernas</span><div class="grid2"><input class="in" id="stKg" type="number" inputmode="decimal" placeholder="kg por mancuerna"><input class="in" id="stReps" type="number" inputmode="numeric" placeholder="repeticiones"></div>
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
      await load(); closeSheet(); S.dayIdx = null; render(true); toast("<b>Plan creado.</b> Pulsa Empezar cuando estés en el gimnasio.");
    }
  }) });
});
on("demo", async () => {
  const d = makeDemo(hoy()); await db.putMany("sesiones", d.sesiones); await db.putMany("cuerpo", d.cuerpo);
  if (!S.cfg.inicio) { await db.setKv("config", { ...DEFAULT_CFG, tema: S.cfg.tema || "auto", inicio: d.inicio, planInicio: d.inicio, mesoInicio: d.inicio, fechaObjetivo: A.addDays(A.monday(hoy()), 7 * 40) }); await db.setKv("rutina", { days: structuredClone(TEMPLATES.tp.days) }); }
  await load(); S.dayIdx = null; go("inicio"); render(true); toast("<b>Datos de ejemplo cargados.</b> Bórralos en Más › Copia de seguridad.");
});
