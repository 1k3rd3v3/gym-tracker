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
  const m = document.getElementById("themeColor"); if (m) m.content = dark ? "#060607" : "#ECECEE";
  return dark;
}
export const isDark = () => cssVar("color-scheme") === "dark";

// ── Movimiento ──
// Respeta «Reducir movimiento» del sistema y la opción de la app (Perfil › Accesibilidad).
export const motionOk = () => !matchMedia("(prefers-reduced-motion: reduce)").matches && document.documentElement.dataset.motion !== "off";
// Números que cuentan desde 0 (cifras clave al entrar en una pantalla). Respeta el formato español (coma decimal, «k»).
export function countUp(root, sel = ".stat .v, .tile .mid, .goalc .mid, .block .mid") {
  root.querySelectorAll(sel).forEach((el) => {
    const tn = [...el.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim()); if (!tn) return;
    const m = tn.textContent.trim().match(/^(−?)([\d.]*\d)(,(\d+))?(k?)$/); if (!m) return;
    const dec = m[4] ? m[4].length : 0; const target = Number(m[2].replace(/\./g, "") + (m[4] ? "." + m[4] : "")); if (!(target > 0)) return;
    const t0 = performance.now(), dur = 650; const fmtN = (x) => m[1] + x.toLocaleString("es-ES", { minimumFractionDigits: dec, maximumFractionDigits: dec }) + m[5];
    const step = (now) => { const u = Math.min(1, (now - t0) / dur); const e = 1 - Math.pow(1 - u, 3); tn.textContent = fmtN(target * e); if (u < 1 && tn.isConnected) requestAnimationFrame(step); };
    tn.textContent = fmtN(0); requestAnimationFrame(step);
  });
}

// ── Hoja inferior ──
let onClose = null, skipPop = 0, pendingPush = false;
export function openSheet(html, { onOpen, close } = {}) {
  const layer = $("#layer"); const had = !!layer.querySelector(".sheet");
  closeSheet(true);
  layer.innerHTML = `<div class="backdrop" data-sheet-close></div><section class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</section>`;
  onClose = close || null;
  const sh = $(".sheet", layer); if (onOpen) onOpen(sh); dragToClose(sh, layer);
  const f = sh.querySelector("[autofocus]"); if (f) setTimeout(() => f.focus(), 60);
  // Si aún está pendiente el «atrás» de la hoja anterior, la entrada de historial se añade cuando llegue.
  if (!had) { if (skipPop > 0) pendingPush = true; else if (!(history.state && history.state.sheet)) history.pushState({ sheet: 1 }, ""); }
  return sh;
}
export function closeSheet(silent) {
  const layer = $("#layer"); const sh = layer.querySelector(".sheet"); if (!sh) return;
  // Salida animada solo cuando la cierra el usuario (si se sustituye por otra hoja, cambio inmediato).
  if (!silent && motionOk()) { const bd = layer.querySelector(".backdrop"); sh.classList.add("closing"); if (bd) bd.classList.add("closing"); setTimeout(() => { if (layer.contains(sh)) layer.innerHTML = ""; }, 200); }
  else layer.innerHTML = "";
  const f = onClose; onClose = null;
  if (pendingPush) pendingPush = false;
  else if (!silent && history.state && history.state.sheet) { skipPop++; history.back(); }
  if (f) f();
}
window.addEventListener("popstate", () => { if (skipPop > 0) { skipPop--; if (!skipPop && pendingPush && $("#layer .sheet")) { pendingPush = false; history.pushState({ sheet: 1 }, ""); } return; } if ($("#layer .sheet")) { const f = onClose; onClose = null; $("#layer").innerHTML = ""; if (f) f(); } });
document.addEventListener("click", (e) => { if (e.target.closest("[data-sheet-close]")) closeSheet(); });
// Arrastrar la hoja hacia abajo para cerrarla (móvil). En ordenador las hojas son ventanas centradas.
function dragToClose(sh, layer) {
  if (matchMedia("(min-width: 1024px)").matches) return;
  let y0 = null, dy = 0, t0 = 0; const bd = layer.querySelector(".backdrop");
  sh.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse" && e.button !== 0) return; const top = sh.getBoundingClientRect().top; if (sh.scrollTop > 0 || e.clientY - top > 64 || e.target.closest("input, textarea, select, button:not(.grab)")) return; y0 = e.clientY; t0 = performance.now(); dy = 0; sh.style.transition = "none"; });
  sh.addEventListener("pointermove", (e) => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); sh.style.transform = `translate(-50%, ${dy}px)`; if (bd) bd.style.opacity = String(Math.max(0, 1 - dy / 400)); });
  const end = () => { if (y0 == null) return; const v = dy / Math.max(1, performance.now() - t0); y0 = null; sh.style.transition = ""; if (dy > 110 || v > 0.7) { sh.style.transform = `translate(-50%, 100%)`; if (bd) bd.style.opacity = "0"; setTimeout(() => closeSheet(), 160); } else { sh.style.transform = ""; if (bd) bd.style.opacity = ""; } };
  sh.addEventListener("pointerup", end); sh.addEventListener("pointercancel", end);
}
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
        const c = ch.ctx, red = cssVar("--accent"), rgb = cssVar("--accent-rgb");
        c.save(); c.beginPath(); c.arc(p.x, p.y, 10, 0, 7); c.fillStyle = `rgba(${rgb},0.22)`; c.fill();
        c.beginPath(); c.arc(p.x, p.y, 5, 0, 7); c.fillStyle = cssVar("--card"); c.fill(); c.lineWidth = 3; c.strokeStyle = red; c.stroke(); c.restore();
      });
    },
  });
}
function themeDefaults() {
  const C = window.Chart; if (!C) return;
  C.defaults.color = cssVar("--muted");
  Object.assign(C.defaults.plugins.tooltip, { backgroundColor: cssVar("--text"), titleColor: cssVar("--bg"), bodyColor: cssVar("--bg") });
}
export const col = () => ({ red: cssVar("--accent"), rgb: cssVar("--accent-rgb"), ink: cssVar("--chart-line"), inkRgb: cssVar("--chart-fill"), red2: cssVar("--dim"), grid: cssVar("--grid"), muted: cssVar("--muted"), dim: cssVar("--dim"), text: cssVar("--text"), track: cssVar("--track"), card3: cssVar("--card-3") });
export const grad = (a = 0.25) => (ctx) => { const { chart } = ctx; const ar = chart.chartArea; if (!ar) return "transparent"; const rgb = cssVar("--chart-fill"); const g = chart.ctx.createLinearGradient(0, ar.top, 0, ar.bottom); g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`); return g; };
export const line = (data, o = {}) => { const c = col(); return Object.assign({ data, borderColor: c.ink, borderWidth: 2.5, tension: 0.38, cubicInterpolationMode: "monotone", pointRadius: 0, pointHoverRadius: 5, spanGaps: true, halo: true, fill: false }, o); };
export const axY = (u = "", o = {}) => Object.assign({ grid: { color: cssVar("--grid"), drawTicks: false }, border: { display: false }, ticks: { padding: 8, maxTicksLimit: 5, callback: (v) => fmt(v, Number.isInteger(v) ? 0 : 1) + u } }, o);
export const axX = (o = {}) => Object.assign({ grid: { display: false }, border: { display: false }, ticks: { maxTicksLimit: 5, maxRotation: 0, autoSkipPadding: 14 } }, o);
export function chart(id, cfg) {
  setup(); themeDefaults();
  if (charts.has(id)) { charts.get(id).destroy(); charts.delete(id); }
  const cv = document.getElementById(id); if (!cv || !window.Chart) return null;
  const c = new window.Chart(cv, cfg); charts.set(id, c); return c;
}
export function destroyCharts() { charts.forEach((c) => c.destroy()); charts.clear(); }
export function ring(pct, size = 150, stroke = 12, inner = "", color = "var(--fill)", track = "var(--track)") {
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
  clock: I('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'), layers: I('<path d="M12 3.5 3.5 8 12 12.5 20.5 8z"/><path d="M3.5 12.5 12 17l8.5-4.5"/><path d="M3.5 16.5 12 21l8.5-4.5"/>', 1.8),
  kgw: I('<path d="M7 9h10l2 11H5z"/><circle cx="12" cy="6" r="2.5"/>'), person: I('<circle cx="12" cy="7" r="3.2"/><path d="M12 10.5v5M8 13l4-2 4 2M9.5 21l2.5-5.5 2.5 5.5"/>'),
  cam: I('<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.8l1.6-2h4.2l1.6 2h1.8A2.5 2.5 0 0 1 20 8.5v9A2.5 2.5 0 0 1 17.5 20h-11A2.5 2.5 0 0 1 4 17.5z"/><circle cx="12" cy="12.8" r="3.6"/>'),
  sync: I('<path d="M20 11a8 8 0 0 0-14.3-4.9L4 8"/><path d="M4 3.5V8h4.5"/><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16"/><path d="M20 20.5V16h-4.5"/>'),
  bolt: I('<path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z"/>'), joint: I('<circle cx="12" cy="12" r="3"/><path d="M12 3v6M12 15v6M5 7l5 3.2M14 13.8 19 17"/>'),
  muscle: I('<path d="M4 15c2-5 5-8 8-8 2 0 3 1.5 3 3 2.5-1 5.5 0 5.5 3.5S17 19 12.5 19H6c-1.4 0-2.5-1.6-2-4z"/>'), brain: I('<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V5a2.5 2.5 0 0 0-3-1zM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1"/>', 1.8),
  trend: I('<path d="M4 18 10 12l3.5 3.5L20 8"/><path d="M15 8h5v5"/>'), curve: I('<path d="M3.5 19c3-11 6-14 8.5-14s5.5 3 8.5 14"/><path d="M3.5 19h17" stroke-dasharray="2 3"/>'),
  eye: I('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>'), a11y: I('<circle cx="12" cy="4.5" r="2"/><path d="M5 8.5l7 1.5 7-1.5M12 10v5M9 21l3-6 3 6"/>'),
  vol: I('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>'), mute: I('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
  phone: I('<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>'), scale: I('<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M8 10a5 5 0 0 1 8 0l-2 2.5h-4z"/>'),
};
