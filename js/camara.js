// Pantalla de cámara: guía de colocación (regla de nivel + encuadre), serie con figura y consejo en vivo, resumen.
import { S, saveCfg, saveMeta } from "./core.js";
import { $, esc, fmt, ICON, vibrate } from "./ui.js";
import { VisionSession } from "./vision/session.js";
import { recommend } from "./vision/placement.js";
import { profile, PATTERNS } from "./science/profiles.js";
import { REGION_LABEL, setCurve } from "./science/curves.js";
import { afterSet } from "./science/vbt.js";
import { vbtOf } from "./engine.js";

let cur = null;
const host = () => $("#cam");
const say = (t) => { try { if (!t || S.cfg.voz === false || !("speechSynthesis" in window)) return; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = "es-ES"; u.rate = 1.08; speechSynthesis.speak(u); } catch (e) { /* sin voz */ } };

// Dibujo de colocación: figura según la postura y móvil a la distancia y altura recomendadas.
function placementSvg(rec, pattern) {
  const lying = rec.orientacion === "horizontal"; const lateral = rec.vista === "lateral";
  const body = lying ? `<line x1="52" y1="56" x2="96" y2="56"/><circle cx="102" cy="52" r="5"/><line x1="52" y1="56" x2="46" y2="72"/><rect x="48" y="60" width="44" height="4" rx="2" fill="currentColor" stroke="none" opacity=".35"/>`
    : `<circle cx="80" cy="16" r="6"/><line x1="80" y1="22" x2="80" y2="50"/><line x1="80" y1="50" x2="74" y2="74"/><line x1="80" y1="50" x2="86" y2="74"/><line x1="80" y1="30" x2="${lateral ? 88 : 68}" y2="42"/><line x1="80" y1="30" x2="${lateral ? 90 : 92}" y2="42"/>`;
  const ph = lying ? `<rect x="8" y="50" width="16" height="10" rx="2.5"/>` : `<rect x="12" y="38" width="10" height="16" rx="2.5"/>`;
  return `<svg viewBox="0 0 120 84" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">${body}${ph}<line x1="28" y1="${lying ? 55 : 46}" x2="${lying ? 44 : 64}" y2="${lying ? 55 : 46}" stroke-dasharray="3 4" stroke-width="1.6"/><line x1="4" y1="80" x2="116" y2="80" stroke-width="1.2" opacity=".5"/></svg>`;
}

export function openCamera({ ex, standalone = false, rirTarget = 1, kg = null, onDone = null, candidates = [] } = {}) {
  if (cur) return;
  const p = profile(ex || "", S.extra); const rec = recommend(p.pattern); const last = (S.meta.camara || {})[ex];
  document.body.style.overflow = "hidden";
  const el = host(); el.className = "cam"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Cámara");
  el.innerHTML = `<div class="top"><button class="icon-btn" data-c="close" aria-label="Cerrar cámara">${ICON.close}</button><div class="ttl"><b>${esc(ex || "Ejercicio")}</b><span id="cSt">Colocación del móvil</span></div><button class="icon-btn" data-c="voz" aria-label="Avisos por voz" aria-pressed="${S.cfg.voz !== false}">${S.cfg.voz === false ? ICON.mute : ICON.vol}</button></div>
    <div class="stage"><canvas id="cCan" aria-label="Figura de tu cuerpo"></canvas><video id="cVid" playsinline muted></video><div class="hud" id="cHud"></div></div>
    <div class="bottom" id="cBot"></div>`;
  const hud = $("#cHud"), bot = $("#cBot"), stEl = $("#cSt");
  const intro = () => {
    hud.innerHTML = `<div></div><div class="advice" style="margin-bottom:6px"><div class="place">${placementSvg(rec, p.pattern)}<div><b style="font-size:18px">Coloca el móvil</b><span style="display:block;margin-top:4px">${esc(rec.texto)}</span></div></div>
      <span style="display:block;margin-top:10px;font-size:13px">Solo verás una figura de líneas: la imagen no se muestra, no se guarda y no sale del móvil.${last ? ` La última vez: ${last.orientacion}, vista ${last.vista || "—"}, inclinación ${last.inclinacion}°${last.distancia ? `, ~${fmt(last.distancia, 1)} m` : ""}.` : ""}</span></div>`;
    bot.innerHTML = `<button class="btn block" data-c="start">${ICON.cam} Abrir cámara</button>`;
  };
  intro();
  const sess = new VisionSession({ ex, extra: S.extra, rirTarget, candidates: [ex, ...candidates].filter(Boolean), personal: vbtOf(ex) || {}, altura: S.cfg.altura || 1.75, calidad: S.cfg.visionCalidad || "full", on: {
    stage: (s) => {
      stEl.textContent = { cargando: "Cargando el modelo…", colocar: "Colocación del móvil", listo: "Listo: empieza cuando quieras", serie: "Serie en curso", fin: "Serie terminada" }[s] || "";
      if (s === "cargando") { hud.innerHTML = `<div></div><div class="advice"><b>Cargando…</b><span>La primera vez descarga el modelo de pose (unos 14 MB); después funciona sin conexión.</span></div>`; bot.innerHTML = ""; }
      if (s === "listo") { vibrate([30, 60, 30]); say("Listo. Empieza cuando quieras."); drawLive(); bot.innerHTML = `<button class="btn sec block" data-c="end">Terminar serie</button>`; }
      if (s === "serie") { drawLive(); bot.innerHTML = `<button class="btn block" data-c="end">Terminar serie</button>`; }
    },
    status: (st) => { if (sess.stage === "colocar") drawPlace(st); },
    rep: (rep, se) => { vibrate(15); const a = se.advice; if (a && a.nivel !== "seguir" && a.nivel !== lastLvl) say(a.voz); else if (S.cfg.contarVoz !== false) say(String(se.reps.length)); lastLvl = a ? a.nivel : null; if (a && a.nivel === "parar") vibrate([200, 80, 200]); drawLive(); },
    end: (res) => summary(res),
    error: (e) => console.warn(e),
  } });
  let lastLvl = null; cur = sess;
  function drawPlace(st) {
    const lv = st.level || {}; const x = Math.max(-1, Math.min(1, (lv.roll || 0) / 15)), y = Math.max(-1, Math.min(1, (lv.tilt || 0) / 25));
    const chk = (ok, t, s) => `<div class="chk ${ok ? "ok" : ""}"><i>${ok ? "✓" : "·"}</i><div>${esc(t)}${s ? `<small>${esc(s)}</small>` : ""}</div></div>`;
    hud.innerHTML = `<div></div><div class="checks">
      <div class="level ${lv.ok ? "ok" : ""}" role="img" aria-label="Nivel: giro ${Math.round(lv.roll || 0)} grados, inclinación ${Math.round(lv.tilt || 0)} grados"><span class="ln"></span><span class="tgt"></span><span class="bub" style="transform:translate(${x * 120}px, ${y * 16}px)"></span><span class="rd">giro ${Math.round(lv.roll || 0)}°<br>inclinación ${Math.round(lv.tilt || 0)}°</span></div>
      ${chk(lv.ok, lv.texto || "Nivel", lv.sinSensor ? "" : "Objetivo: giro 0° ±4, inclinación 0° ±12")}
      ${chk(st.framing && st.framing.ok, st.framing ? st.framing.texto : "Buscando tu cuerpo…", st.dist ? `Distancia estimada ~${fmt(st.dist, 1)} m (ideal ${rec.distancia[0]}–${rec.distancia[1]} m)` : "")}
      ${chk(st.vistaOk !== false && !!st.vista, st.vista ? `Vista ${st.vista}` : "Vista", `Recomendada: ${rec.vista}`)}
      ${chk(st.still !== false, st.still === false ? "Deja el móvil quieto" : "Móvil estable", "")}</div>`;
    bot.innerHTML = `<button class="btn sec block" data-c="skip">Empezar igualmente</button>`;
  }
  function drawLive() {
    const m = sess.reps.length ? sess.reps[sess.reps.length - 1] : null; const a = sess.advice; const vl = a ? Math.round(a.vl * 100) : 0;
    const romRef = sess.reps.length ? Math.max(...sess.reps.slice(0, 3).map((r) => r.rom)) : 0;
    hud.innerHTML = `<div class="big3"><div><b>${sess.reps.length}</b><span>reps</span></div><div><b>${m ? fmt(m.mcv, 2) : "—"}</b><span>m/s media</span></div><div><b>${sess.reps.length > 1 ? "−" + vl + "%" : "—"}</b><span>pérdida vel.</span></div></div>
      ${a ? `<div class="advice ${a.nivel}" role="status" aria-live="assertive"><b>${esc(a.titulo)}</b><span>${esc(a.detalle)}</span></div>` : `<div class="advice" role="status"><b>${sess.stage === "listo" ? "Empieza" : "Sigue"}</b><span>Cuento las repeticiones y mido la velocidad de ${p.track === "muneca" ? "la muñeca" : p.track === "cadera" ? "la cadera" : p.track === "tobillo" ? "el tobillo" : "los hombros"}. ${m && romRef ? `Recorrido ${Math.round(m.rom * 100)} cm.` : ""}</span></div>`}`;
  }
  function summary(res) {
    say(res.reps.length ? `${res.reps.length} repeticiones` : "");
    const m = res.metrics; const sc = res.reps.length ? setCurve(res.reps, p.demanda) : null; const reg = sc ? Object.entries(sc.hist).sort((a, b) => b[1] - a[1])[0] : null;
    const adv = afterSet(res, { rmin: 6, rmax: 12, rirTarget, personal: vbtOf(ex) || {} });
    const det = res.deteccion; const detTxt = det ? (det.ex && det.ex !== ex && det.conf >= 0.45 ? `Parece <b>${esc(det.ex)}</b> (${Math.round(det.conf * 100)} %), no ${esc(ex)}.` : det.conf >= 0.45 ? `Ejercicio reconocido: ${esc(PATTERNS[det.pattern].label.toLowerCase())} (${Math.round(det.conf * 100)} %).` : "") : "";
    const maxV = Math.max(0.01, ...res.reps.map((r) => r.mcv));
    hud.innerHTML = `<div class="big3"><div><b>${res.reps.length}</b><span>reps</span></div><div><b>${m.n > 1 ? "−" + Math.round(m.vl * 100) + "%" : "—"}</b><span>pérdida vel.</span></div><div><b>${res.rir != null ? "~" + Math.round(res.rir) : "—"}</b><span>RIR estimado</span></div></div>
      <div class="advice" style="max-height:52vh;overflow:auto"><div class="wkbars" style="height:70px;margin:0 0 10px" role="img" aria-label="Velocidad por repetición">${res.reps.map((r, i) => `<div class="b"><em style="color:#fff">${fmt(r.mcv, 2)}</em><i class="on" style="height:${Math.max(6, (r.mcv / maxV) * 44)}px;background:#F4F4F5"></i><small>${i + 1}</small></div>`).join("")}</div>
        <span>${reg && reg[1] > 0 ? `Zona de frenada: <b>${esc(REGION_LABEL[reg[0]].toLowerCase())}</b>. ` : ""}${adv.tips.map(esc).join(" ")} ${detTxt}${res.calidad < 0.6 ? " Calidad de seguimiento baja: tómalo como orientativo." : ""}</span></div>`;
    bot.innerHTML = res.reps.length ? `<button class="btn block" data-c="use">${standalone ? "Guardar medición" : `Usar: ${res.reps.length} reps${res.rir != null ? ` · RIR ${Math.min(4, Math.round(res.rir))}` : ""}`}</button><button class="btn sec block" data-c="again">Repetir</button>` : `<button class="btn sec block" data-c="again">No detecté repeticiones · Repetir</button>`;
    if (res.camara) saveMeta({ camara: { ...(S.meta.camara || {}), [ex]: res.camara } }); cur._res = res;
  }
  const close = (res) => {
    sess.stop(); cur = null; el.className = ""; el.innerHTML = ""; el.removeAttribute("role"); document.body.style.overflow = S.ui.wk ? "hidden" : ""; try { speechSynthesis.cancel(); } catch (e) { /* sin voz */ }
    if (onDone) onDone(res || null, kg);
  };
  el.onclick = async (e) => {
    const b = e.target.closest("[data-c]"); if (!b) return; const c = b.dataset.c;
    if (c === "close") return close(null);
    if (c === "voz") { S.cfg.voz = S.cfg.voz === false; b.innerHTML = S.cfg.voz === false ? ICON.mute : ICON.vol; b.setAttribute("aria-pressed", String(S.cfg.voz !== false)); saveCfg({ voz: S.cfg.voz }); return; }
    if (c === "start") { b.disabled = true; try { await sess.start($("#cVid"), $("#cCan")); } catch (err) { hud.innerHTML = `<div></div><div class="advice parar"><b>No puedo abrir la cámara</b><span>${esc(err && err.name === "NotAllowedError" ? "Permiso denegado: actívalo en los ajustes del navegador para este sitio." : (err && err.message) || String(err))}</span></div>`; bot.innerHTML = `<button class="btn sec block" data-c="close">Cerrar</button>`; } return; }
    if (c === "skip") return sess.skipPlacement();
    if (c === "end") { if (sess.reps.length) sess.finish(); else { hud.innerHTML = ""; close(null); } return; }
    if (c === "use") return close(cur && cur._res);
    if (c === "again") { const o = { ex, standalone, rirTarget, kg, onDone, candidates }; close(null); setTimeout(() => openCamera(o), 50); }
  };
}
export const cameraOpen = () => !!cur;
