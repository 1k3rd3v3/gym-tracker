// Núcleo: estado, datos, cachés del motor, navegación, acciones y tema.
import { LIB, TEMPLATES, DEFAULT_CFG, BANCA } from "./data.js";
import * as A from "./algo.js";
import { db } from "./db.js";
import { $, $$, esc, destroyCharts, applyTheme, ICON, motionOk, countUp } from "./ui.js";

export const S = {
  cfg: { ...DEFAULT_CFG }, rutina: null, extra: [], sesiones: [], cuerpo: [], diario: [], draft: null, meta: {}, fatCal: null, vbt: {}, curvas: {}, vision: {},
  view: "hoy", tab: {}, sub: null, dayIdx: null, ui: {}, installEvt: null,
  _sets: null, _k: {}, _meso: null, _ev: null, _fat: null, _plat: null,
};
export const hoy = () => A.todayIso();
export const sets = () => (S._sets ||= A.flatSets(S.sesiones, S.extra));
export const kcache = () => S._k;
export const kf = (ex) => (S._k[ex] !== undefined ? S._k[ex] : (S._k[ex] = A.kalman(ex, sets(), hoy(), (S.cfg.semillas || {})[ex])));
// El mesociclo respeta la descarga que haya programado el predictor de mesetas (salvo que la canceles).
export const mesoCfg = () => { const d = S.meta.descargaPrevista; const ok = d && d.lunes && S.meta.descargaCancelada !== d.lunes; return { ...S.cfg, descargaPrevista: ok ? d.lunes : null, descargaPrevistaMotivo: ok ? "el predictor anticipó una meseta (" + d.motivo + ")" : null }; };
export const meso = () => (S._meso ||= A.mesoState(sets(), mesoCfg(), days(), hoy(), S.extra, {}));
export const info = (ex) => A.libInfo(ex, S.extra);
export const allLib = () => LIB.concat(S.extra);
export const hasDemo = () => S.sesiones.some((s) => s.demo) || S.cuerpo.some((c) => c.demo);
export const barra = (e) => e * 2 * S.cfg.factor;
export const BENCH = BANCA;

// Normaliza filas antiguas (v1) al formato nuevo.
function normRow(r) {
  const o = { ...r };
  if (!o.prog) o.prog = o.plan ? "plan" : "auto";
  if (o.restS == null) o.restS = A.restSeconds(o.rest);
  if (o.link == null) o.link = /^[A-Z]\d$/.test(o.block || "") && !String(o.block).endsWith("1");
  delete o.plan; delete o.block; delete o.rest;
  return o;
}
export function days() {
  const ds = S.rutina && S.rutina.days && S.rutina.days.length ? S.rutina.days : TEMPLATES.tp.days;
  return ds.map((d) => ({ ...d, rows: (d.rows || []).map(normRow) }));
}
export async function load() {
  S.cfg = { ...DEFAULT_CFG, ...((await db.getKv("config")) || {}) };
  S.rutina = await db.getKv("rutina");
  S.extra = (await db.getKv("biblioteca")) || [];
  // El entreno en curso vive en memoria y se guarda en cada cambio: una lectura concurrente (p. ej. al sincronizar)
  // no debe sustituirlo por una copia anterior. Los flujos que borran datos ponen S.draft = null antes de llamar a load().
  const dr = await db.getKv("draft"); if (!S.draft || (dr && dr.inicio !== S.draft.inicio)) S.draft = dr;
  S.meta = (await db.getKv("meta")) || {};
  S.fatCal = await db.getKv("fatigaCal");
  S.vbt = (await db.getKv("vbt")) || {};
  S.curvas = (await db.getKv("curvas")) || {};
  S.vision = (await db.getKv("vision")) || {};
  S.sesiones = (await db.live("sesiones")).sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.fin || 0) - (b.fin || 0)));
  S.cuerpo = (await db.live("cuerpo")).sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  S.diario = (await db.live("diario")).sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  invalidate();
}
export function invalidate() { S._sets = null; S._k = {}; S._meso = null; S._ev = null; S._fat = null; S._plat = null; S.ui.pl = {}; }
export const saveCfg = async (patch) => { S.cfg = { ...S.cfg, ...patch }; await db.setKv("config", S.cfg); invalidate(); };
export const saveMeta = async (patch) => { S.meta = { ...S.meta, ...patch }; await db.setKv("meta", S.meta); invalidate(); };
export const saveRutina = async (ds) => { S.rutina = { days: ds }; await db.setKv("rutina", S.rutina); invalidate(); };
export const saveDraft = async () => { if (S.draft) await db.setKv("draft", S.draft); else await db.delKv("draft"); };

// ── Vistas y acciones ──
const VIEWS = {}; const ACTS = {};
const LEGACY = { inicio: "hoy", progreso: "analisis", plan: "entreno", mas: "perfil" };
export const view = (name, fn) => (VIEWS[name] = fn);
export const on = (name, fn) => (ACTS[name] = fn);
// Lanza una acción registrada desde código (p. ej. «Empezar este entreno» desde una hoja).
export const act = (name, el = document.body, ds = {}) => (ACTS[name] ? ACTS[name](el, ds) : null);
export function route() {
  let [v, sub] = (location.hash.slice(1) || "hoy").split("/");
  if (LEGACY[v]) { v = LEGACY[v]; history.replaceState(null, "", "#" + v + (sub ? "/" + sub : "")); }
  S.view = VIEWS[v] ? v : "hoy"; S.sub = sub || null;
  $$(".tabbar .t").forEach((b) => (b.dataset.go === S.view ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  // Transición entre pantallas (View Transitions: Chrome/Edge 111+, Safari 18+, Firefox 144+); sin ella, cambio directo.
  const run = () => render(true);
  if (S._shown && document.startViewTransition && motionOk()) { const vt = document.startViewTransition(run); [vt.ready, vt.finished, vt.updateCallbackDone].forEach((p) => p && p.catch(() => {})); } else run(); // una transición saltada por otra no es un error
  S._shown = true;
}
export function go(v) { const [a, ...b] = v.split("/"); v = [LEGACY[a] || a, ...b].join("/"); if (location.hash !== "#" + v) location.hash = v; else route(); }
let renderId = 0;
export function render(top) {
  destroyCharts();
  const out = VIEWS[S.view](); const id = ++renderId;
  const app = $("#app"); app.innerHTML = out.html;
  // Entrada escalonada de las tarjetas y números que cuentan, solo al llegar a una pantalla (no en cada actualización).
  if (top && motionOk()) {
    const items = [...app.children].flatMap((el) => (el.matches(".dash, .plangrid") ? [...el.querySelectorAll(":scope > *, :scope > .pcol > *")] : [el]));
    items.slice(0, 16).forEach((el, i) => el.style.setProperty("--i", Math.min(i, 10)));
    app.classList.remove("enter"); void app.offsetWidth; app.classList.add("enter"); clearTimeout(S._enterT); S._enterT = setTimeout(() => app.classList.remove("enter"), 1000);
    countUp(app);
  }
  // Solo si no se ha vuelto a pintar otra vista entretanto.
  if (out.after) requestAnimationFrame(() => { if (id === renderId) out.after(); });
  if (top) window.scrollTo(0, 0);
  const live = $("#fabLive"); if (live) { live.hidden = !S.draft; if (S.draft) { const n = S.draft.ex.reduce((a, e) => a + Math.min(e.done.length, e.series), 0); live.textContent = n || "•"; live.title = n ? n + " series hechas" : "Entreno empezado"; } }
}
export function appbar(title, sub, { back, actions = "" } = {}) {
  const t = S.cfg.tema || "auto"; const ic = t === "dark" ? ICON.moon : t === "light" ? ICON.sun : ICON.auto;
  return `<header class="appbar"><div class="row" style="min-width:0">${back ? `<button class="icon-btn" data-back aria-label="Volver">${ICON.back}</button>` : ""}<div class="ttl"><h1>${esc(title)}</h1>${sub ? `<div class="sub">${sub}</div>` : ""}</div></div>
    <div class="acts">${actions}<button class="icon-btn" data-act="theme" aria-label="Tema: ${t === "dark" ? "oscuro" : t === "light" ? "claro" : "automático"}. Cambiar" title="Cambiar tema">${ic}</button></div></header>`;
}
export const section = (title, body, action = "") => `<section class="section">${title ? `<div class="section-h"><h2>${esc(title)}</h2>${action}</div>` : ""}${body}</section>`;

// Tema: auto → claro → oscuro
on("theme", async () => { const order = ["auto", "light", "dark"]; const t = order[(order.indexOf(S.cfg.tema || "auto") + 1) % 3]; applyTheme(t); await saveCfg({ tema: t }); render(); if (S.draft && $("#wk").innerHTML) document.dispatchEvent(new CustomEvent("wk:render")); });
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if ((S.cfg.tema || "auto") === "auto") { applyTheme("auto"); render(); } });

// Delegación global de clics
document.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-act], [data-go], [data-back]"); if (!el) return;
  if (el.closest(".sheet") && !el.dataset.global) return; // las hojas gestionan sus propios clics
  if (el.closest("#cam")) return;
  if (el.dataset.go) return go(el.dataset.go);
  if (el.hasAttribute("data-back")) return history.length > 1 ? history.back() : go(S.view);
  const fn = ACTS[el.dataset.act]; if (fn) { e.preventDefault(); await fn(el, el.dataset, e); }
});
window.addEventListener("hashchange", route);
