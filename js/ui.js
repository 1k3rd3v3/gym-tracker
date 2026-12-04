// Utilidades de interfaz: formato, hojas inferiores, avisos y gráficos.
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const fmt = (x, d = 1) => (x == null || !isFinite(x)) ? "—" : Number(x).toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d });
export const kg = (x) => (x == null || !isFinite(x)) ? "—" : fmt(x, x % 1 ? 1 : 0) + " kg";
export const sign = (x, d = 1, u = "") => (x == null || !isFinite(x)) ? "" : (x > 0 ? "+" : x < 0 ? "−" : "±") + fmt(Math.abs(x), d) + u;
export const date = (s, o = { day: "numeric", month: "short" }) => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString("es-ES", o); };

// ── Hoja inferior (una a la vez) ──
let onClose = null;
let skipPop = 0;
export function openSheet(html, { onOpen, close } = {}) {
  const layer = $("#layer");
  const had = !!layer.querySelector(".sheet");
  closeSheet(true);
  layer.innerHTML = `<div class="backdrop" data-sheet-close></div><section class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</section>`;
  onClose = close || null;
  const sh = $(".sheet", layer);
  if (onOpen) onOpen(sh);
  const f = sh.querySelector("[autofocus]"); if (f) f.focus();
  if (!had && !(history.state && history.state.sheet)) history.pushState({ sheet: 1 }, "");
  return sh;
}
export function closeSheet(silent) {
  const layer = $("#layer"); if (!layer.querySelector(".sheet")) return;
  layer.innerHTML = ""; const f = onClose; onClose = null;
  if (!silent && history.state && history.state.sheet) { skipPop++; history.back(); }
  if (f) f();
}
window.addEventListener("popstate", () => { if (skipPop > 0) { skipPop--; return; } if ($("#layer .sheet")) { const f = onClose; onClose = null; $("#layer").innerHTML = ""; if (f) f(); } });
document.addEventListener("click", (e) => { if (e.target.closest("[data-sheet-close]")) closeSheet(); });

export function confirmSheet(title, text, okLabel, onOk) {
  openSheet(`<h2>${esc(title)}</h2><p class="muted small" style="line-height:1.5">${esc(text)}</p><div class="stack" style="margin-top:14px"><button class="btn block" id="cfOk">${esc(okLabel)}</button><button class="btn ghost block" data-sheet-close>Cancelar</button></div>`,
    { onOpen: (sh) => sh.querySelector("#cfOk").addEventListener("click", async () => { closeSheet(); await onOk(); }) });
}

let tt = 0;
export function toast(html, ms = 3800) {
  let t = $(".toast"); if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
  t.innerHTML = html; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => (t.hidden = true), ms);
}
export const vibrate = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { /* sin vibración */ } };

// ── Gráficos (Chart.js cargado en local) ──
const charts = new Map();
let chartReady = false;
function setupChart() {
  if (chartReady || !window.Chart) return; chartReady = true;
  const C = window.Chart;
  C.defaults.font.family = "Montserrat, system-ui, sans-serif"; C.defaults.font.size = 10.5; C.defaults.color = "#9A9194";
  C.defaults.plugins.legend.display = false; C.defaults.maintainAspectRatio = false; C.defaults.animation.duration = 500;
  Object.assign(C.defaults.plugins.tooltip, { backgroundColor: "rgba(20,12,14,0.95)", borderColor: "rgba(255,107,110,0.4)", borderWidth: 1, padding: 10, cornerRadius: 10, displayColors: false });
  C.register({
    id: "glow",
    beforeDatasetDraw(ch, a) { const ds = ch.data.datasets[a.index]; if (ds.glow) { ch.ctx.save(); ch.ctx.shadowColor = ds.glow; ch.ctx.shadowBlur = 14; ch.ctx.shadowOffsetY = 3; } },
    afterDatasetDraw(ch, a) { if (ch.data.datasets[a.index].glow) ch.ctx.restore(); },
    afterDatasetsDraw(ch) {
      ch.data.datasets.forEach((ds, i) => {
        if (!ds.halo) return; const pts = ch.getDatasetMeta(i).data.filter((p, j) => ds.data[j] != null); const p = pts[pts.length - 1]; if (!p) return;
        const c = ch.ctx; c.save(); c.beginPath(); c.arc(p.x, p.y, 10, 0, 7); c.fillStyle = "rgba(229,56,59,0.3)"; c.fill();
        c.beginPath(); c.arc(p.x, p.y, 5, 0, 7); c.fillStyle = "#fff"; c.fill(); c.lineWidth = 2.5; c.strokeStyle = "#E5383B"; c.stroke(); c.restore();
      });
    },
  });
}
export const grad = (a = 0.3) => (ctx) => { const { chart } = ctx; const ar = chart.chartArea; if (!ar) return "transparent"; const g = chart.ctx.createLinearGradient(0, ar.top, 0, ar.bottom); g.addColorStop(0, `rgba(229,56,59,${a})`); g.addColorStop(1, "rgba(229,56,59,0)"); return g; };
export const line = (data, o = {}) => Object.assign({ data, borderColor: "#E5383B", borderWidth: 3, tension: 0.4, cubicInterpolationMode: "monotone", pointRadius: 0, pointHoverRadius: 5, pointHoverBackgroundColor: "#fff", spanGaps: true, glow: "rgba(229,56,59,0.7)", halo: true, fill: false }, o);
export const axY = (u = "", o = {}) => Object.assign({ grid: { color: "rgba(255,255,255,0.05)", drawTicks: false }, border: { display: false }, ticks: { padding: 6, maxTicksLimit: 5, callback: (v) => fmt(v, Number.isInteger(v) ? 0 : 1) + u } }, o);
export const axX = (o = {}) => Object.assign({ grid: { display: false }, border: { color: "rgba(255,255,255,0.08)" }, ticks: { maxTicksLimit: 5, maxRotation: 0, autoSkipPadding: 14 } }, o);
export function chart(id, cfg) {
  setupChart();
  if (charts.has(id)) { charts.get(id).destroy(); charts.delete(id); }
  const cv = document.getElementById(id); if (!cv || !window.Chart) return null;
  const c = new window.Chart(cv, cfg); charts.set(id, c); return c;
}
export function destroyCharts() { charts.forEach((c) => c.destroy()); charts.clear(); }
export function ringSvg(pct, size = 150, stroke = 12, label = "") {
  const r = (size - stroke) / 2, C = 2 * Math.PI * r, off = C * (1 - Math.max(0, Math.min(1, pct)));
  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" style="transform:rotate(-90deg)" aria-hidden="true">
    <defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF6B6E"/><stop offset="1" stop-color="#B3141B"/></linearGradient>
    <filter id="rgl" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4"/></filter></defs>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="${stroke}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#E5383B" stroke-opacity=".6" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${off}" filter="url(#rgl)"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="url(#rg)" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${off}"/></svg>${label}`;
}
export const ICON = {
  back: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  chev: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 5l7 7-7 7"/></svg>',
  rut: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><rect x="5" y="4" width="14" height="17" rx="3"/><path d="M9 9h6M9 13h6M9 17h3"/></svg>',
  lib: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M5 4h4v16H5zM10 4h4v16h-4zM15.5 5l3.5 1-3 14-3.5-1z"/></svg>',
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/></svg>',
  cfg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/></svg>',
  save: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>',
  inst: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M12 7v7M9 11l3 3 3-3"/></svg>',
  help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.5v.7M12 17h.01"/></svg>',
};
