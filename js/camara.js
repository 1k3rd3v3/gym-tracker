// Pantalla de cámara: guía de colocación (regla de nivel, encuadre, vista, luz), serie con figura, fase y consejo en
// vivo, y resumen con velocidad por repetición, técnica, precisión de la medida y ejercicio reconocido (que aprende).
import { S, saveCfg, saveMeta } from "./core.js";
import { $, esc, fmt, ICON, vibrate } from "./ui.js";
import { VisionSession } from "./vision/session.js";
import { recommend } from "./vision/placement.js";
import { profile, PATTERNS } from "./science/profiles.js";
import { REGION_LABEL, setCurve } from "./science/curves.js";
import { afterSet, vlStopFor } from "./science/vbt.js";
import { vbtOf, learnVision } from "./engine.js";
import { weightTrend } from "./algo.js";
import { FASE, COLOR } from "./vision/phases.js";

let cur = null;
const host = () => $("#cam");
const say = (t) => { try { if (!t || S.cfg.voz === false || !("speechSynthesis" in window)) return; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = "es-ES"; u.rate = 1.08; speechSynthesis.speak(u); } catch (e) { /* sin voz */ } };
const dec = (x, d = 1) => (x == null || !isFinite(x) ? "—" : Number(x).toFixed(d).replace(".", ","));

// Dibujo de colocación: figura según la postura y móvil a la distancia y altura recomendadas.
function placementSvg(rec) {
  const lying = rec.orientacion === "horizontal"; const lateral = rec.vista === "lateral";
  const body = lying ? `<line x1="52" y1="56" x2="96" y2="56"/><circle cx="102" cy="52" r="5"/><line x1="52" y1="56" x2="46" y2="72"/><rect x="48" y="60" width="44" height="4" rx="2" fill="currentColor" stroke="none" opacity=".35"/>`
    : `<circle cx="80" cy="16" r="6"/><line x1="80" y1="22" x2="80" y2="50"/><line x1="80" y1="50" x2="74" y2="74"/><line x1="80" y1="50" x2="86" y2="74"/><line x1="80" y1="30" x2="${lateral ? 88 : 68}" y2="42"/><line x1="80" y1="30" x2="${lateral ? 90 : 92}" y2="42"/>`;
  const ph = lying ? `<rect x="8" y="50" width="16" height="10" rx="2.5"/>` : `<rect x="12" y="38" width="10" height="16" rx="2.5"/>`;
  return `<svg viewBox="0 0 120 84" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">${body}${ph}<line x1="28" y1="${lying ? 55 : 46}" x2="${lying ? 44 : 64}" y2="${lying ? 55 : 46}" stroke-dasharray="3 4" stroke-width="1.6"/><line x1="4" y1="80" x2="116" y2="80" stroke-width="1.2" opacity=".5"/></svg>`;
}

export function openCamera({ ex, standalone = false, rirTarget = 1, kg = null, onDone = null, candidates = [] } = {}) {
  if (cur) return;
  const p = profile(ex || "", S.extra); const rec = recommend(p.pattern); const last = (S.meta.camara || {})[ex]; const vlStop = (vbtOf(ex) || {}).vlStop || vlStopFor(p, rirTarget);
  document.body.style.overflow = "hidden";
  const el = host(); el.className = "cam"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Cámara");
  el.innerHTML = `<div class="top"><button class="icon-btn" data-c="close" aria-label="Cerrar cámara">${ICON.close}</button><div class="ttl"><b>${esc(ex || "Ejercicio")}</b><span id="cSt">Colocación del móvil</span></div><button class="icon-btn" data-c="voz" aria-label="Avisos por voz" aria-pressed="${S.cfg.voz !== false}">${S.cfg.voz === false ? ICON.mute : ICON.vol}</button></div>
    <div class="stage"><canvas id="cCan" aria-label="Figura de tu cuerpo"></canvas><video id="cVid" playsinline muted></video><div class="hud" id="cHud"></div></div>
    <div class="bottom" id="cBot"></div>`;
  const hud = $("#cHud"), bot = $("#cBot"), stEl = $("#cSt");
  const intro = () => {
    hud.innerHTML = `<div></div><div class="advice" style="margin-bottom:6px"><div class="place">${placementSvg(rec)}<div><b style="font-size:18px">Coloca el móvil</b><span style="display:block;margin-top:4px">${esc(rec.texto)}</span></div></div>
      <span style="display:block;margin-top:10px;font-size:13px">Solo verás una figura de líneas: la imagen no se muestra, no se guarda y no sale del móvil. Antes de empezar quédate quieto 2 s en la posición inicial: así mido tus segmentos y el ruido de la cámara para afinar la velocidad.${last ? ` La última vez: ${esc(last.orientacion)}, vista ${esc(last.vista || "—")}, inclinación ${last.inclinacion}°${last.distancia ? `, ~${fmt(last.distancia, 1)} m` : ""}.` : ""}</span></div>`;
    bot.innerHTML = `<button class="btn block" data-c="start">${ICON.cam} Abrir cámara</button>`;
  };
  intro();
  let lastLvl = null, lastVoice = 0, cueT = 0;
  // Peso corporal para la masa del sistema: tendencia de tus pesajes o, si no hay, una estimación por tu altura.
  const tr = weightTrend(S.cuerpo || []); const bw = tr.length ? tr[tr.length - 1].trend : S.cfg.altura ? 23.5 * S.cfg.altura ** 2 : 75;
  const speak = (t) => { const now = Date.now(); if (now - lastVoice < 3500) return; lastVoice = now; say(t); };
  const cue = (txt, cls = "") => { const c = $("#cCue"); if (!c) return; c.className = "cue show " + cls; c.textContent = txt; clearTimeout(cueT); cueT = setTimeout(() => { const d = $("#cCue"); if (d) d.className = "cue"; }, 1600); };
  const sess = new VisionSession({ ex, extra: S.extra, rirTarget, candidates: [ex, ...candidates].filter(Boolean), personal: vbtOf(ex) || {}, modelo: (S.vision || {}).modelo || null, altura: S.cfg.altura || 1.75, calidad: S.cfg.visionCalidad || "full", kg: kg || 0, bw, on: {
    stage: (s) => {
      stEl.textContent = { cargando: "Cargando el modelo…", colocar: "Colocación del móvil", listo: "Listo: empieza cuando quieras", serie: "Serie en curso", fin: "Serie terminada" }[s] || "";
      if (s === "cargando") { hud.innerHTML = `<div></div><div class="advice"><b>Cargando…</b><span>La primera vez descarga el modelo de pose (unos 14 MB); después funciona sin conexión.</span></div>`; bot.innerHTML = ""; }
      if (s === "listo") { vibrate([30, 60, 30]); say("Listo. Empieza cuando quieras."); drawLive(); bot.innerHTML = `<button class="btn sec block" data-c="end">Terminar serie</button>`; }
      if (s === "serie") { drawLive(); bot.innerHTML = `<button class="btn block" data-c="end">Terminar serie</button>`; }
    },
    status: (st) => { if (sess.stage === "colocar") drawPlace(st); },
    model: (q) => { const n = $("#cModel"); if (n) n.textContent = q === "lite" ? "Modelo rápido (tu móvil iba lento)" : "Modelo preciso"; },
    // Tiempo real (~11 veces por segundo): fase con su color, tempo de la bajada y velocidad en vivo.
    tick: (ph) => {
      const e = $("#cPh"); if (!e || !ph.fase) return; const col = COLOR[ph.fase] || "#8E8E93";
      e.style.setProperty("--pc", col); e.innerHTML = `<i></i><b>${FASE[ph.fase] || ""}</b><span>${dec(ph.t || 0)} s</span>`;
      const tb = $("#cTempo"); if (tb) { const ecc = ph.fase === "excentrica"; tb.hidden = !ecc; if (ecc) { const u = Math.min(1, (ph.t || 0) / (ph.eccTarget || 2)); tb.firstElementChild.style.width = u * 100 + "%"; tb.classList.toggle("ok", (ph.t || 0) >= 1.5); } }
      const v = $("#cV"); if (v) v.textContent = ph.fase === "concentrica" ? fmt(Math.abs(ph.v || 0), 2) : sess.reps.length ? fmt(sess.reps[sess.reps.length - 1].mcv, 2) : "—";
      const vl = $("#cVl"); if (vl) vl.textContent = ph.fase === "concentrica" ? "m/s ahora" : "m/s media";
      const dp = $("#cDepth"); if (dp && ph.depth != null) dp.style.height = Math.min(100, ph.depth * 100) + "%";
    },
    // Regulación del movimiento: profundidad alcanzada, recorrido corto y bajada demasiado rápida.
    cue: (e) => {
      if (e.k === "profundidad") { vibrate(12); cue("✓ Profundidad", "ok"); }
      if (e.k === "corto") { cue(`Baja más · ${Math.round(e.depth * 100)} %`, "warn"); speak("Más abajo"); }
      if (e.k === "rapida") { cue(`Controla la bajada · ${dec(e.dur)} s`, "warn"); speak("Más lento al bajar"); }
    },
    rep: (rep, se) => {
      vibrate(15); const a = se.advice;
      if (a && a.nivel !== "seguir" && a.nivel !== lastLvl) say(a.voz); else if (S.cfg.contarVoz !== false) say(String(se.reps.length));
      lastLvl = a ? a.nivel : null; if (a && a.nivel === "parar") vibrate([200, 80, 200]); drawLive();
    },
    end: (res) => summary(res),
    error: (e) => console.warn(e),
  } });
  cur = sess;
  function drawPlace(st) {
    const lv = st.level || {}; const x = Math.max(-1, Math.min(1, (lv.roll || 0) / 15)), y = Math.max(-1, Math.min(1, (lv.tilt || 0) / 25));
    const chk = (ok, t, s) => `<div class="chk ${ok ? "ok" : ""}"><i>${ok ? "✓" : "·"}</i><div>${esc(t)}${s ? `<small>${esc(s)}</small>` : ""}</div></div>`;
    hud.innerHTML = `<div class="row" style="justify-content:flex-end"><span class="cam-chip" id="cModel">${st.modelo === "lite" ? "Modelo rápido" : "Modelo preciso"}${st.fps ? ` · ${st.fps} fps` : ""}</span></div><div class="checks">
      <div class="level ${lv.ok ? "ok" : ""}" role="img" aria-label="Nivel: giro ${Math.round(lv.roll || 0)} grados, inclinación ${Math.round(lv.tilt || 0)} grados"><span class="ln"></span><span class="tgt"></span><span class="bub" style="transform:translate(${x * 120}px, ${y * 16}px)"></span><span class="rd">giro ${Math.round(lv.roll || 0)}°<br>inclinación ${Math.round(lv.tilt || 0)}°</span></div>
      ${chk(lv.ok, lv.texto || "Nivel", lv.sinSensor ? "" : "Objetivo: giro 0° ±4, inclinación 0° ±12")}
      ${chk(st.framing && st.framing.ok, st.framing ? st.framing.texto : "Buscando tu cuerpo…", st.dist ? `Distancia estimada ~${fmt(st.dist, 1)} m (ideal ${rec.distancia[0]}–${rec.distancia[1]} m)` : "")}
      ${chk(st.vistaOk !== false && !!st.vista, st.vista ? `Vista ${st.vista}` : "Vista", `Recomendada: ${rec.vista}`)}
      ${chk(st.still !== false, st.still === false ? "Deja el móvil quieto" : "Móvil estable", "")}
      ${st.luz && st.luz.luma != null ? chk(st.luz.ok, st.luz.texto, "") : ""}</div>`;
    bot.innerHTML = `<button class="btn sec block" data-c="skip">Empezar igualmente</button>`;
  }
  function drawLive() {
    const m = sess.reps.length ? sess.reps[sess.reps.length - 1] : null; const a = sess.advice; const vl = a ? a.vl || 0 : 0;
    const faults = m && m.faltas && m.faltas.length ? m.faltas : [];
    hud.innerHTML = `<div class="stack" style="gap:8px"><div class="big3"><div><b>${sess.reps.length}</b><span>reps</span></div><div><b id="cV">${m ? fmt(m.mcv, 2) : "—"}</b><span id="cVl">m/s media</span></div><div><b>${sess.reps.length > 1 ? "−" + Math.round(vl * 100) + "%" : "—"}</b><span>pérdida vel.</span></div></div>
      <div class="vlbar" role="img" aria-label="Pérdida de velocidad ${Math.round(vl * 100)} % de un corte en ${Math.round(vlStop * 100)} %"><i style="width:${Math.min(100, (vl / Math.max(0.05, vlStop)) * 100)}%" class="${vl >= vlStop ? "hi" : vl >= 0.65 * vlStop ? "mid" : ""}"></i><span>corte ${Math.round(vlStop * 100)} %</span></div>
      <div class="phrow"><div class="phase" id="cPh" role="status" aria-live="off"><i></i><b>${sess.reps.length ? "Pausa" : "Empieza cuando quieras"}</b></div><div class="tempo" id="cTempo" hidden aria-hidden="true"><i></i><span>2 s</span></div></div>
      <div class="cue" id="cCue" role="status" aria-live="polite"></div></div>
      <div class="depth" aria-hidden="true"><i id="cDepth"></i><span></span></div>
      <div class="stack" style="gap:8px">${faults.length ? `<div class="faults">${faults.map((f) => `<span class="${f.sev >= 2 ? "s2" : ""}">${esc(f.txt)}</span>`).join("")}</div>` : ""}
      ${a ? `<div class="advice ${a.nivel}" role="status" aria-live="assertive"><b>${esc(a.titulo)}</b><span>${esc(a.detalle)}</span></div>` : `<div class="advice" role="status"><b>${sess.stage === "listo" ? "Empieza" : "Sigue"}</b><span>Azul: bajando · blanco: estiramiento · rojo: subiendo. Mido la velocidad de ${p.track === "muneca" ? "la muñeca" : p.track === "cadera" ? "la cadera" : p.track === "tobillo" ? "el tobillo" : "los hombros"}, el recorrido, el tempo y la técnica.</span></div>`}</div>`;
  }
  function summary(res) {
    say(res.reps.length ? `${res.reps.length} repeticiones` : "");
    const m = res.metrics; const sc = res.reps.length ? setCurve(res.reps, p.demanda) : null; const reg = sc ? Object.entries(sc.hist).sort((a, b) => b[1] - a[1])[0] : null;
    const adv = afterSet(res, { rmin: 6, rmax: 12, rirTarget, personal: vbtOf(ex) || {} });
    const det = res.deteccion; const other = det && det.ex && det.ex !== ex && det.conf >= 0.45 && det.pattern !== p.pattern;
    const maxV = Math.max(0.01, ...res.reps.map((r) => r.mcv)); const tec = res.tecnica || { list: [] }; const md = res.medida || {};
    const k = res.cinetica; const N = (x) => (x == null || !isFinite(x) ? "—" : Math.round(x).toLocaleString("es-ES"));
    hud.innerHTML = `<div class="big3"><div><b>${res.reps.length}</b><span>reps</span></div><div><b>${res.rpe != null ? dec(res.rpe, res.rpe % 1 ? 1 : 0) : "—"}</b><span>RPE estimado</span></div><div><b>${m.n > 1 ? "−" + Math.round(m.vl * 100) + "%" : "—"}</b><span>pérdida vel.</span></div></div>
      <div class="advice sum">
        ${k ? `<div class="kin"><div><b>${fmt(k.mpv, 2)}</b><span>m/s propulsiva</span></div><div><b>${N(k.pMedia)}</b><span>W media</span></div><div><b>${N(k.fPico)}</b><span>N pico</span></div><div><b>${dec(k.ecc)}/${dec(k.con)}</b><span>s baja/sube</span></div></div>` : ""}
        <div class="wkbars" style="height:78px;margin:0 0 10px" role="img" aria-label="Velocidad por repetición">${res.reps.map((r, i) => `<div class="b"><em>${fmt(r.mcv, 2)}</em><i class="on${(r.faltas || []).some((f) => f.sev >= 2) ? " flt" : ""}" style="height:${Math.max(6, (r.mcv / maxV) * 46)}px"></i><small>${i + 1}</small></div>`).join("")}</div>
        ${tec.list.length ? `<div class="tec"><b>Técnica · ${tec.limpias}/${res.reps.length} limpias</b>${tec.list.slice(0, 3).map((f) => `<span>${esc(f.txt.replace(/\s*\(.*\)$/, ""))} · ${f.n} ${f.n > 1 ? "reps" : "rep"}</span>`).join("")}${tec.consejo ? `<small>${esc(tec.consejo)}</small>` : ""}</div>` : res.reps.length ? `<div class="tec"><b>Técnica limpia</b><small>Sin compensaciones detectadas en el recorrido medido.</small></div>` : ""}
        <span>${reg && reg[1] > 0 ? `Zona de frenada: <b>${esc(REGION_LABEL[reg[0]].toLowerCase())}</b>. ` : ""}${adv.tips.map(esc).join(" ")}${res.calidad < 0.6 ? " Calidad de seguimiento baja: tómalo como orientativo." : ""}</span>
        ${other ? `<div class="detq"><span>Parece <b>${esc(det.ex)}</b> (${Math.round(det.conf * 100)} %). ¿Qué hiciste?</span><div class="grid2"><button class="btn sm sec" data-c="was" data-p="${esc(det.pattern)}">${esc(PATTERNS[det.pattern].label)}</button><button class="btn sm sec" data-c="was" data-p="${esc(p.pattern)}">${esc(ex)}</button></div></div>` : det && det.conf >= 0.45 ? `<span class="xs" style="display:block;margin-top:8px;opacity:.8">Reconocido: ${esc(PATTERNS[det.pattern].label.toLowerCase())} (${Math.round(det.conf * 100)} %${det.personal ? ", con tu historial" : ""}).</span>` : ""}
        ${res.reps.length && res.reps[0].pMean != null ? `<details class="reptab"><summary>Datos por repetición</summary><table><thead><tr><th>#</th><th>m/s</th><th>W</th><th>N pico</th><th>baja</th><th>sube</th><th>cm</th></tr></thead><tbody>${res.reps.map((r, i) => `<tr><td>${i + 1}</td><td>${fmt(r.mcv, 2)}</td><td>${N(r.pMean)}</td><td>${N(r.fPeak)}</td><td>${r.eccDur != null ? dec(r.eccDur) : "—"}</td><td>${dec(r.conDur)}</td><td>${Math.round(r.rom * 100)}</td></tr>`).join("")}</tbody></table><small>Masa del sistema ${fmt(res.masa ? res.masa.masa : null, 1)} kg (carga ${fmt(res.masa ? res.masa.externa : null, 1)} + cuerpo ${fmt(res.masa ? res.masa.cuerpo : null, 1)}). Fuerza = m·(g + a); potencia = F·v.</small></details>` : ""}
        <span class="meas">Precisión ${md.precision != null ? "±" + Math.round(md.precision * 100) + " %" : "—"} · ruido ${md.sigmaMm != null ? dec(md.sigmaMm, 1) + " mm" : "—"} · ${res.fps} fps${md.k ? ` · imagen ${Math.round((md.wImg || 0) * 100)} %` : " · solo 3D"}</span></div>`;
    bot.innerHTML = res.reps.length ? `<button class="btn block" data-c="use">${standalone ? "Guardar medición" : `Usar: ${res.reps.length} reps${res.rir != null ? ` · RIR ${Math.min(4, Math.round(res.rir))} · RPE ${dec(res.rpe, res.rpe % 1 ? 1 : 0)}` : ""}`}</button><button class="btn sec block" data-c="again">Repetir</button>` : `<button class="btn sec block" data-c="again">No detecté repeticiones · Repetir</button>`;
    if (res.camara) saveMeta({ camara: { ...(S.meta.camara || {}), [ex]: res.camara } }); cur._res = res; cur._label = other ? null : p.pattern;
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
    if (c === "was") { cur._label = b.dataset.p; const q = b.closest(".detq"); if (q) q.innerHTML = `<span>Anotado: aprendo cómo haces ${esc(PATTERNS[b.dataset.p].label.toLowerCase())}.</span>`; return; }
    if (c === "use") { const r = cur && cur._res; if (r && r.deteccion && r.deteccion.F && cur._label) learnVision(r.deteccion.F, cur._label); return close(r); }
    if (c === "again") { const o = { ex, standalone, rirTarget, kg, onDone, candidates }; close(null); setTimeout(() => openCamera(o), 50); }
  };
}
export const cameraOpen = () => !!cur;
