// Núcleo: estado, datos, cachés del motor, navegación, acciones y tema.
import { LIB, TEMPLATES, DEFAULT_CFG, BANCA } from "./data.js";
import * as A from "./algo.js";
import { db } from "./db.js";
import { $, $$, esc, destroyCharts, applyTheme, ICON } from "./ui.js";

export const S = {
  cfg: { ...DEFAULT_CFG }, rutina: null, extra: [], sesiones: [], cuerpo: [], draft: null, meta: {},
  view: "inicio", tab: {}, sub: null, dayIdx: null, ui: {}, installEvt: null,
  _sets: null, _k: {}, _meso: null,
};
export const hoy = () => A.todayIso();
export const sets = () => (S._sets ||= A.flatSets(S.sesiones, S.extra));
export const kcache = () => S._k;
export const kf = (ex) => (S._k[ex] !== undefined ? S._k[ex] : (S._k[ex] = A.kalman(ex, sets(), hoy(), (S.cfg.semillas || {})[ex])));
export const meso = () => (S._meso ||= A.mesoState(sets(), S.cfg, days(), hoy(), S.extra, {}));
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
  S.draft = await db.getKv("draft");
  S.meta = (await db.getKv("meta")) || {};
  S.sesiones = (await db.all("sesiones")).sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.fin || 0) - (b.fin || 0)));
  S.cuerpo = (await db.all("cuerpo")).sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  invalidate();
}
export function invalidate() { S._sets = null; S._k = {}; S._meso = null; }
export const saveCfg = async (patch) => { S.cfg = { ...S.cfg, ...patch }; await db.setKv("config", S.cfg); invalidate(); };
export const saveRutina = async (ds) => { S.rutina = { days: ds }; await db.setKv("rutina", S.rutina); invalidate(); };
export const saveDraft = async () => { if (S.draft) await db.setKv("draft", S.draft); else await db.delKv("draft"); };

// ── Vistas y acciones ──
const VIEWS = {}; const ACTS = {};
export const view = (name, fn) => (VIEWS[name] = fn);
export const on = (name, fn) => (ACTS[name] = fn);
export function route() {
  const [v, sub] = (location.hash.slice(1) || "inicio").split("/");
  S.view = VIEWS[v] ? v : "inicio"; S.sub = sub || null;
  $$(".tabbar .t").forEach((b) => (b.dataset.go === S.view ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  render(true);
}
export function go(v) { if (location.hash !== "#" + v) location.hash = v; else route(); }
let renderId = 0;
export function render(top) {
  destroyCharts();
  const out = VIEWS[S.view](); const id = ++renderId;
  $("#app").innerHTML = out.html;
  // Solo si no se ha vuelto a pintar otra vista entretanto.
  if (out.after) requestAnimationFrame(() => { if (id === renderId) out.after(); });
  if (top) window.scrollTo(0, 0);
  const live = $("#fabLive"); if (live) { live.hidden = !S.draft; if (S.draft) live.textContent = S.draft.ex.reduce((a, e) => a + Math.min(e.done.length, e.series), 0); }
}
export function appbar(title, sub, { back, actions = "" } = {}) {
  const t = S.cfg.tema || "auto"; const ic = t === "dark" ? ICON.moon : t === "light" ? ICON.sun : ICON.auto;
  return `<header class="appbar"><div class="row" style="min-width:0">${back ? `<button class="icon-btn" data-back aria-label="Volver">${ICON.back}</button>` : ""}<div class="ttl"><h1>${esc(title)}</h1>${sub ? `<div class="sub">${sub}</div>` : ""}</div></div>
    <div class="acts">${actions}<button class="icon-btn" data-act="theme" aria-label="Tema: ${t === "dark" ? "oscuro" : t === "light" ? "claro" : "automático"}" title="Cambiar tema">${ic}</button></div></header>`;
}
export const section = (title, body, action = "") => `<section class="section"><div class="section-h"><h2>${esc(title)}</h2>${action}</div>${body}</section>`;

// Tema: auto → claro → oscuro
on("theme", async () => { const order = ["auto", "light", "dark"]; const t = order[(order.indexOf(S.cfg.tema || "auto") + 1) % 3]; applyTheme(t); await saveCfg({ tema: t }); render(); if (S.draft && $("#wk").innerHTML) document.dispatchEvent(new CustomEvent("wk:render")); });
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if ((S.cfg.tema || "auto") === "auto") { applyTheme("auto"); render(); } });

// Delegación global de clics
document.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-act], [data-go], [data-back]"); if (!el) return;
  if (el.closest(".sheet") && !el.dataset.global) return; // las hojas gestionan sus propios clics
  if (el.dataset.go) return go(el.dataset.go);
  if (el.hasAttribute("data-back")) return history.length > 1 ? history.back() : go(S.view);
  const fn = ACTS[el.dataset.act]; if (fn) { e.preventDefault(); await fn(el, el.dataset, e); }
});
window.addEventListener("hashchange", route);
