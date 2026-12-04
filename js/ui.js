// Interfaz común: formato, tema, hojas inferiores, avisos, gráficos e iconos.
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const fmt = (x, d = 1) => (x == null || !isFinite(x)) ? "—" : Number(x).toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d });
export const kgn = (x) => (x == null || !isFinite(x)) ? "—" : fmt(x, x % 1 ? 1 : 0);
export const kg = (x) => (x == null || !isFinite(x)) ? "—" : kgn(x) + " kg";
export const sign = (x, d = 1, u = "") => (x == null || !isFinite(x)) ? "" : (x > 0 ? "+" : x < 0 ? "−" : "±") + fmt(Math.abs(x), d) + u;
export const date = (s, o = { day: "numeric", month: "short" }) => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString("es-ES", o); };
export const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

// ── Tema: auto | light | dark ──
export function applyTheme(mode) {
  const root = document.documentElement;
  if (mode === "light" || mode === "dark") root.dataset.theme = mode; else delete root.dataset.theme;
  try { localStorage.setItem("gym100-theme", mode || "auto"); } catch (e) { /* sin almacenamiento */ }
  const dark = mode === "dark" || (mode !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  const m = document.getElementById("themeColor"); if (m) m.content = dark ? "#0C0A0B" : "#F7F2F1";
  return dark;
}
export const isDark = () => cssVar("color-scheme") === "dark";

// ── Hoja inferior ──
let onClose = null, skipPop = 0, pendingPush = false;
export function openSheet(html, { onOpen, close } = {}) {
  const layer = $("#layer"); const had = !!layer.querySelector(".sheet");
  closeSheet(true);
  layer.innerHTML = `<div class="backdrop" data-sheet-close></div><section class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</section>`;
  onClose = close || null;
  const sh = $(".sheet", layer); if (onOpen) onOpen(sh);
  const f = sh.querySelector("[autofocus]"); if (f) setTimeout(() => f.focus(), 60);
  // Si aún está pendiente el «atrás» de la hoja anterior, la entrada de historial se añade cuando llegue.
  if (!had) { if (skipPop > 0) pendingPush = true; else if (!(history.state && history.state.sheet)) history.pushState({ sheet: 1 }, ""); }
  return sh;
}
export function closeSheet(silent) {
  const layer = $("#layer"); if (!layer.querySelector(".sheet")) return;
  layer.innerHTML = ""; const f = onClose; onClose = null;
  if (pendingPush) pendingPush = false;
  else if (!silent && history.state && history.state.sheet) { skipPop++; history.back(); }
  if (f) f();
}
window.addEventListener("popstate", () => { if (skipPop > 0) { skipPop--; if (!skipPop && pendingPush && $("#layer .sheet")) { pendingPush = false; history.pushState({ sheet: 1 }, ""); } return; } if ($("#layer .sheet")) { const f = onClose; onClose = null; $("#layer").innerHTML = ""; if (f) f(); } });
document.addEventListener("click", (e) => { if (e.target.closest("[data-sheet-close]")) closeSheet(); });
export function confirmSheet(title, text, okLabel, onOk, danger) {
  openSheet(`<h2>${esc(title)}</h2><p class="muted sm" style="line-height:1.55;margin:8px 0 0">${esc(text)}</p><div class="stack" style="margin-top:18px"><button class="btn block" id="cfOk"${danger ? ' style="background:var(--text);color:var(--bg);box-shadow:none"' : ""}>${esc(okLabel)}</button><button class="btn sec block" data-sheet-close>Cancelar</button></div>`,
    { onOpen: (sh) => sh.querySelector("#cfOk").addEventListener("click", async () => { closeSheet(); await onOk(); }) });
}
let tt = 0;
export function toast(html, ms = 3800) {
  let t = $(".toast"); if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
  t.innerHTML = html; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => (t.hidden = true), ms);
}
export const vibrate = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { /* sin vibración */ } };

// ── Gráficos con colores del tema ──
const charts = new Map(); let ready = false;
function setup() {
  if (ready || !window.Chart) return; ready = true;
  const C = window.Chart;
  C.defaults.font.family = "'Plus Jakarta Sans', system-ui, sans-serif"; C.defaults.font.size = 11; C.defaults.font.weight = 600;
  C.defaults.plugins.legend.display = false; C.defaults.maintainAspectRatio = false; C.defaults.animation.duration = 450;
  Object.assign(C.defaults.plugins.tooltip, { padding: 10, cornerRadius: 12, displayColors: false, titleFont: { weight: 700 }, bodyFont: { weight: 600 } });
  C.register({
    id: "glow",
    beforeDatasetDraw(ch, a) { const ds = ch.data.datasets[a.index]; if (ds.glow) { ch.ctx.save(); ch.ctx.shadowColor = ds.glow; ch.ctx.shadowBlur = 12; ch.ctx.shadowOffsetY = 4; } },
    afterDatasetDraw(ch, a) { if (ch.data.datasets[a.index].glow) ch.ctx.restore(); },
    afterDatasetsDraw(ch) {
      ch.data.datasets.forEach((ds, i) => {
        if (!ds.halo) return; const pts = ch.getDatasetMeta(i).data.filter((p, j) => ds.data[j] != null); const p = pts[pts.length - 1]; if (!p) return;
        const c = ch.ctx, red = cssVar("--red"), rgb = cssVar("--red-rgb");
        c.save(); c.beginPath(); c.arc(p.x, p.y, 10, 0, 7); c.fillStyle = `rgba(${rgb},0.22)`; c.fill();
        c.beginPath(); c.arc(p.x, p.y, 5, 0, 7); c.fillStyle = cssVar("--surface-solid"); c.fill(); c.lineWidth = 3; c.strokeStyle = red; c.stroke(); c.restore();
      });
    },
  });
}
function themeDefaults() {
  const C = window.Chart; if (!C) return;
  C.defaults.color = cssVar("--muted");
  Object.assign(C.defaults.plugins.tooltip, { backgroundColor: cssVar("--text"), titleColor: cssVar("--bg"), bodyColor: cssVar("--bg") });
}
export const col = () => ({ red: cssVar("--red"), rgb: cssVar("--red-rgb"), red2: cssVar("--red-2"), grid: cssVar("--grid"), muted: cssVar("--muted"), dim: cssVar("--dim"), text: cssVar("--text"), track: cssVar("--track") });
export const grad = (a = 0.25) => (ctx) => { const { chart } = ctx; const ar = chart.chartArea; if (!ar) return "transparent"; const rgb = cssVar("--red-rgb"); const g = chart.ctx.createLinearGradient(0, ar.top, 0, ar.bottom); g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`); return g; };
export const line = (data, o = {}) => { const c = col(); return Object.assign({ data, borderColor: c.red, borderWidth: 3, tension: 0.38, cubicInterpolationMode: "monotone", pointRadius: 0, pointHoverRadius: 5, spanGaps: true, glow: `rgba(${c.rgb},0.35)`, halo: true, fill: false }, o); };
export const axY = (u = "", o = {}) => Object.assign({ grid: { color: cssVar("--grid"), drawTicks: false }, border: { display: false }, ticks: { padding: 8, maxTicksLimit: 5, callback: (v) => fmt(v, Number.isInteger(v) ? 0 : 1) + u } }, o);
export const axX = (o = {}) => Object.assign({ grid: { display: false }, border: { display: false }, ticks: { maxTicksLimit: 5, maxRotation: 0, autoSkipPadding: 14 } }, o);
export function chart(id, cfg) {
  setup(); themeDefaults();
  if (charts.has(id)) { charts.get(id).destroy(); charts.delete(id); }
  const cv = document.getElementById(id); if (!cv || !window.Chart) return null;
  const c = new window.Chart(cv, cfg); charts.set(id, c); return c;
}
export function destroyCharts() { charts.forEach((c) => c.destroy()); charts.clear(); }
export function ring(pct, size = 150, stroke = 12, inner = "", color = "var(--red)", track = "var(--track)") {
  const r = (size - stroke) / 2, C = 2 * Math.PI * r, off = C * (1 - Math.max(0, Math.min(1, pct)));
  return `<div class="ringwrap" style="width:${size}px;height:${size}px"><svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" style="transform:rotate(-90deg)" aria-hidden="true">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${track}" stroke-width="${stroke}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${off}" style="transition:stroke-dashoffset .6s"/></svg><div class="t">${inner}</div></div>`;
}
const I = (d, w = 2) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
export const ICON = {
  back: I('<path d="M15 5l-7 7 7 7"/>'), chev: I('<path d="M9 5l7 7-7 7"/>'), close: I('<path d="M6 6l12 12M18 6 6 18"/>'),
  sun: I('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>'),
  moon: I('<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>'), auto: I('<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17" /><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor"/>'),
  grip: I('<circle cx="9" cy="7" r="1.2"/><circle cx="15" cy="7" r="1.2"/><circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><circle cx="9" cy="17" r="1.2"/><circle cx="15" cy="17" r="1.2"/>', 1.6),
  check: I('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 2.6), plus: I('<path d="M12 5v14M5 12h14"/>'), edit: I('<path d="M4 20h4L18.5 9.5a2.8 2.8 0 0 0-4-4L4 16z"/>'),
  link: I('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  rut: I('<rect x="5" y="4" width="14" height="17" rx="3"/><path d="M9 9h6M9 13h6M9 17h3"/>'), lib: I('<path d="M5 4h4v16H5zM10 4h4v16h-4zM15.5 5l3.5 1-3 14-3.5-1z"/>'),
  cal: I('<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/>'), cfg: I('<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>'),
  save: I('<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>'), inst: I('<rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M12 7v7M9 11l3 3 3-3"/>'),
  help: I('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.5v.7M12 17h.01"/>'), body: I('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.5 10a4.5 4.5 0 0 1 7 0l-1.8 2.2h-3.4z"/>'),
  trash: I('<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>'), copy: I('<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>'),
  swap: I('<path d="M7 4 4 7l3 3M4 7h13M17 20l3-3-3-3M20 17H7"/>'), up: I('<path d="M12 19V5M6 11l6-6 6 6"/>'), down: I('<path d="M12 5v14M6 13l6 6 6-6"/>'),
  play: I('<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>'), dumb: I('<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/>'),
};
