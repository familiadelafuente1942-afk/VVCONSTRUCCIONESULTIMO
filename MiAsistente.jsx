import React, { useState, useEffect, useRef } from "react";

// ════════════════════════════════════════════════════════════════════
// MI ASISTENTE — Asistente personal privado de Sebastián.
// Protegido con PIN. Lee TODOS los datos de V+V y puede consultar a la IA de V+V.
// Mismo backend (Supabase) y misma API (Anthropic) que el resto — costo cero extra.
// ════════════════════════════════════════════════════════════════════

const SUPA_URL = "https://bxhjgxzvayszfqwlwinq.supabase.co";
const SUPA_KEY = "sb_publishable_13lg1fm-zw7UHvCkVPdFFQ_07TSH4i5";
const SH = () => ({ "Content-Type": "application/json", "apikey": SUPA_KEY, "Authorization": "Bearer " + SUPA_KEY });
const storage = {
  set: async (key, value) => { try { localStorage.setItem(key, value); } catch { } try { await fetch(SUPA_URL + "/rest/v1/bco_storage", { method: "POST", headers: { ...SH(), "Prefer": "resolution=merge-duplicates" }, body: JSON.stringify({ key, value }) }); } catch { } return { value }; },
  get: async (key) => { try { const r = await fetch(SUPA_URL + "/rest/v1/bco_storage?key=eq." + encodeURIComponent(key) + "&select=value&limit=1", { headers: SH(), mode: "cors" }); if (r.ok) { const d = await r.json(); if (d && d.length) return { value: d[0].value }; } } catch { } try { const v = localStorage.getItem(key); return v ? { value: v } : null; } catch { return null; } },
};
// Keys que Mi Asistente ya lee de forma específica en otro lado — se excluyen
// del índice genérico de "otras apps" para no duplicar ni ensuciarle el prompt a la IA.
const KEYS_YA_LEIDAS = new Set([
  "miasistente_pin", "sebastian_pagos", "sebastian_cobros", "sebastian_cierres", "sebastian_archivos", "sebastian_agenda", "sebastian_gastos", "sebastian_caja",
  "sebastian_contactos", "sebastian_entreno", "sebastian_suplementos", "sebastian_cfg", "sebastian_perfil",
  "sebastian_chat", "sebastian_modelos", "sebastian_google_token",
  "vv_obras", "vv_personal", "vv_pedidos", "vv_matpedidos", "vv_mensajes", "vv_formularios", "vv_documentacion", "vv_camaras",
]);
// Trae un índice liviano (nombre + primeros caracteres) de TODO lo demás que haya
// guardado en el mismo backend — así Tita puede "ver" datos de otras apps propias
// (que usen este mismo proyecto de Supabase) sin que haya que programarlas una por una.
async function listarIndiceApps() {
  try {
    const r = await fetch(SUPA_URL + "/rest/v1/bco_storage?select=key,value&order=key.asc&limit=500", { headers: SH(), mode: "cors" });
    if (!r.ok) return [];
    const rows = await r.json();
    return rows
      .filter(row => row.key && !KEYS_YA_LEIDAS.has(row.key))
      .map(row => { const v = String(row.value || ""); return { key: row.key, preview: v.slice(0, 220).replace(/\s+/g, " ") }; })
      .slice(0, 60);
  } catch { return []; }
}
const uid = () => Math.random().toString(36).slice(2, 9);
const hoyStr = () => { const d = new Date(); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getFullYear()).slice(2)}`; };
// Convierte "DD/MM", "DD/MM/AA" o "DD/MM/AAAA" a un timestamp real para poder
// ordenar cronológicamente. Si falta el año, asume el año actual (o el que
// viene si esa fecha ya pasó este año — ej: cargás "3/1" en diciembre, es de enero que viene).
function fechaAOrden(fecha, hora) {
  const p = String(fecha || "").split("/").map(s => parseInt(s, 10));
  if (!p[0] || !p[1] || isNaN(p[0]) || isNaN(p[1])) return Number.MAX_SAFE_INTEGER;
  let [d, m, y] = p;
  const hoy = new Date();
  if (y == null || isNaN(y)) {
    y = hoy.getFullYear();
    const prueba = new Date(y, m - 1, d);
    if (prueba < new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())) y += 1;
  } else if (y < 100) y += 2000;
  const [hh, mm] = String(hora || "00:00").split(":").map(n => parseInt(n, 10) || 0);
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0).getTime();
}
const BUCKET = "bco-media";
const MESES_LARGOS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
// Clave de mes "MM/AA" a partir de una fecha "D/M/AA" o "DD/MM/AA" (tolera días/meses sin cero y años de 4 cifras).
function mesKeyDe(fecha) {
  const p = String(fecha || "").split("/").map(n => parseInt(n, 10));
  if (!p[0] || !p[1]) return "";
  let y = p[2]; if (y == null || isNaN(y)) y = new Date().getFullYear() % 100; else if (y >= 100) y = y % 100;
  return `${String(p[1]).padStart(2, "0")}/${String(y).padStart(2, "0")}`;
}
// Nombre de obra normalizado (sin tildes, mayúsculas, espacios de más) para comparar sin errores de tipeo.
const normObra = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
// Unifica los nombres de obra de pagos/cobros que son "el mismo" pero escritos distinto (espacios, mayúsculas, tildes):
// usa el nombre de la obra cargada en Obras si existe, y si no, la primera variante vista.
function canonizarObras(lista, obras) {
  const nom = new Map(); (obras || []).forEach(o => { const k = normObra(o && o.nombre); if (k && !nom.has(k)) nom.set(k, String(o.nombre).replace(/\s+/g, " ").trim()); });
  let cambio = false;
  const out = (lista || []).map(x => { if (!x || !x.obra) return x; const k = normObra(x.obra); if (!nom.has(k)) nom.set(k, String(x.obra).replace(/\s+/g, " ").trim()); const n = nom.get(k); if (n !== x.obra) { cambio = true; return { ...x, obra: n }; } return x; });
  return { out, cambio };
}
const esTerralagos = (obra) => normObra(obra).startsWith("terralagos");
// Agrupa una lista (gastos o pagos) por mes calendario a partir de "fecha" (DD/MM/AA).
// Devuelve del mes más nuevo al más viejo, con el total de "campoMonto" de cada uno.
function agruparPorMes(lista, campoMonto) {
  const grupos = {};
  (lista || []).forEach(item => {
    const p = String(item.fecha || "").split("/").map(n => parseInt(n, 10));
    if (!p[0] || !p[1]) return;
    let y = p[2]; if (y == null || isNaN(y)) y = new Date().getFullYear() % 100; else if (y >= 100) y = y % 100;
    const key = `${String(p[1]).padStart(2, "0")}/${String(y).padStart(2, "0")}`;
    if (!grupos[key]) grupos[key] = { key, mes: p[1], anio: y, total: 0, items: [] };
    grupos[key].total += Number(item[campoMonto]) || 0;
    grupos[key].items.push(item);
  });
  return Object.values(grupos).sort((a, b) => (b.anio * 100 + b.mes) - (a.anio * 100 + a.mes));
}
async function subirBucket(dataUrl, nombre) {
  if (!dataUrl) return null;
  if (String(dataUrl).startsWith("http")) return dataUrl;
  try {
    const [meta, b64] = dataUrl.split(",");
    const mime = (meta.match(/data:(.*?);/) || [])[1] || "application/octet-stream";
    const bin = atob(b64); const arr = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    const path = `sebastian/${Date.now()}_${(nombre || "archivo").replace(/[^\w.\-]+/g, "_")}`;
    const r = await fetch(`${SUPA_URL}/storage/v1/object/${BUCKET}/${path}`, { method: "POST", headers: { "apikey": SUPA_KEY, "Authorization": "Bearer " + SUPA_KEY, "Content-Type": mime, "x-upsert": "true" }, body: arr });
    if (r.ok) return `${SUPA_URL}/storage/v1/object/public/${BUCKET}/${path}`;
  } catch { }
  return null;
}
function fileToDataUrl(f) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); }); }


// Datos de "Seguimiento V+V" (obras, cronogramas, fechas clave, tareas, personal, agenda Nordelta, gastos, sueldo de Nicolás)
// y lo que nos deben según NEXO 2. Solo lectura: se arma como texto para que el asistente responda con datos reales.
async function segResumen() {
  try {
    const post = (b) => fetch("/api/seguimiento", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...b, quien: "Sebastián" }) }).then(r => r.ok ? r.json() : null).catch(() => null);
    const [d, nx] = await Promise.all([post({ op: "todo" }), post({ op: "nexo" })]);
    if (!d || !d.ok) return "";
    const n = new Date(); const HOY = Date.UTC(n.getFullYear(), n.getMonth(), n.getDate());
    const f = t => { if (!t) return "—"; const x = new Date(t); return `${String(x.getUTCDate()).padStart(2, "0")}/${String(x.getUTCMonth() + 1).padStart(2, "0")}/${x.getUTCFullYear()}`; };
    const $ = v => "$" + Math.round(v || 0).toLocaleString("es-AR");
    const obN = id => (d.obras.find(o => o.id === id) || {}).nombre || "";
    const est = t => t.estado === "hecha" ? "hecha" : (t.fin && t.fin < HOY) ? "ATRASADA" : t.estado === "curso" ? "en curso" : "pendiente";
    const L = [];
    L.push("SEGUIMIENTO INTERNO V+V (app privada de Sebastián y Nicolás; datos al día de hoy " + f(HOY) + "):");
    for (const o of d.obras) {
      const T = d.tareas.filter(t => t.ambito === "obra:" + o.id).sort((a, b) => (a.inicio || 9e12) - (b.inicio || 9e12));
      const gente = d.personal.filter(p => p.obra === o.id && p.activo !== false);
      const prox = T.filter(t => t.estado === "pend" && t.inicio).sort((a, b) => a.inicio - b.inicio).find(t => t.inicio >= HOY);
      const hit = d.hitos.filter(h => h.obra === o.id).sort((a, b) => a.fecha - b.fecha);
      const N = nx && nx.nexo && nx.nexo[o.id];
      L.push(`\n▸ ${o.nombre} — etapa actual: ${o.etapa || (T.filter(t => t.estado === "curso").map(t => t.titulo).join(", ")) || "sin definir"}; próxima tarea a arrancar: ${prox ? prox.titulo + " (" + f(prox.inicio) + ")" : "—"}; ${gente.length} obreros`);
      if (T.length) L.push("  Tareas: " + T.map(t => `${t.titulo} [${est(t)}, ${f(t.inicio)}→${f(t.fin)}${t.resp ? ", " + t.resp : ""}]`).join("; "));
      if (hit.length) L.push("  Fechas clave: " + hit.map(h => `${h.titulo} plan ${f(h.fecha)}${h.hecho ? " ✓cumplido" : h.prevista && h.prevista !== h.fecha ? ` → ahora ${f(h.prevista)} (${h.prevista > h.fecha ? "se demora " + Math.round((h.prevista - h.fecha) / 864e5) + " d" : "se adelanta " + Math.round((h.fecha - h.prevista) / 864e5) + " d"})${h.motivo ? " por " + h.motivo : ""}` : ""}`).join("; "));
      if (gente.length) L.push("  Personal: " + gente.map(p => `${p.nombre}${p.rol ? " (" + p.rol + ")" : ""}${p.haciendo ? " haciendo: " + p.haciendo : ""}`).join("; "));
      const bi = (d.registros || []).filter(x => x.obra === o.id).sort((a, b) => (b.fecha || 0) - (a.fecha || 0)).slice(0, 6);
      if (bi.length) L.push("  Registros (últimos; retrasos y hechos): " + bi.map(x => `${f(x.fecha)} ${x.tipo === "retraso" ? "RETRASO" : "hecho"} ${x.titulo}${x.causa ? " (" + x.causa + ")" : ""}: ${(x.desc || "").replace(/\s+/g, " ").slice(0, 160)}`).join(" | "));
      const ad = (d.adicionales || []).filter(x => x.obra === o.id);
      if (ad.length) L.push("  Adicionales: " + ad.map(x => `${x.titulo} ${$(x.monto)} [${x.estado}]`).join("; "));
      if (N) {
        if (N.cards.length) L.push("  NEXO 2 — nos deben: " + N.cards.map(c => `${c.tipo === "mat" ? "materiales" : "documentación"} para "${c.tarea}" (${c.color}, arranca ${f(c.limite)}): ${c.pend.map(i => i.txt + (i.resp ? " [debe " + i.resp + "]" : "")).join(", ")}`).join(" | "));
        if (N.frenadas.length) L.push("  NEXO 2 — tareas frenadas en el último informe: " + N.frenadas.map(t => `${t.name} (${t.causa}${t.causaTxt ? ": " + t.causaTxt : ""})`).join("; "));
      }
    }
    const gen = d.tareas.filter(t => t.ambito === "general" && t.estado !== "hecha");
    L.push("\nTAREAS PENDIENTES GENERALES: " + (gen.length ? gen.map(t => `${t.titulo}${t.fin ? " (límite " + f(t.fin) + ")" : ""}${t.resp ? " [" + t.resp + "]" : ""}${t.prio === "alta" ? " ‼" : ""}`).join("; ") : "ninguna"));
    const nex = d.tareas.filter(t => t.ambito === "nexo");
    if (nex.length) L.push("NEXO ENTORNO APP (etapas): " + nex.map(t => `${t.titulo} [${est(t)}]`).join("; "));
    const ag = d.agenda.filter(a => a.fecha >= HOY - 86400000).sort((a, b) => a.fecha - b.fecha).slice(0, 20);
    L.push("AGENDA NORDELTA (quién va): " + (ag.length ? ag.map(a => `${f(a.fecha)}${a.hora ? " " + a.hora + "hs" : ""} ${a.quien}${a.obra ? " (" + obN(a.obra) + ")" : ""}${a.motivo ? " — " + a.motivo : ""}`).join("; ") : "sin visitas cargadas"));
    const mes = f(HOY).slice(3).split("/").reverse().join("-");
    const gm = d.gastos.filter(g => { const x = new Date(g.fecha); return x.getUTCFullYear() + "-" + String(x.getUTCMonth() + 1).padStart(2, "0") === mes; });
    L.push(`GASTOS del mes: ${$(gm.reduce((a, g) => a + g.monto, 0))}` + (gm.length ? " — " + gm.slice(0, 15).map(g => `${g.concepto} ${$(g.monto)} (${g.de})`).join("; ") : ""));
    const sl = d.sueldos.sort((a, b) => b.mes.localeCompare(a.mes)).slice(0, 4);
    L.push("SUELDO DE NICOLÁS: " + (sl.length ? sl.map(s => `${s.mes} ${$(s.monto)} ${s.pagado ? "pagado" : "PENDIENTE"}`).join("; ") : "sin pagos cargados"));
    return "\n\n" + L.join("\n") + "\n(Si Sebastián pregunta por obras, cronogramas, qué falta, quién va a Nordelta, personal, qué nos deben o gastos, respondé con estos datos exactos.)";
  } catch { return ""; }
}

async function callAI(msgs, sys, apiKey, useSearch) {
  msgs = (msgs || []).map(m => ({ role: m.role, content: m.content }));
  const body = { model: "claude-sonnet-5", max_tokens: 4096, thinking: { type: "disabled" }, messages: msgs };
  if (sys) body.system = sys;
  if (useSearch) body.tools = [
    { type: "web_search_20250305", name: "web_search", max_uses: 5 },
    { type: "web_fetch_20250910", name: "web_fetch", max_uses: 5 },
  ];
  async function doFetch(b) {
    try { const rp = await fetch("/api/claude", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }); if (rp.ok) return { ok: true, data: await rp.json() }; if (rp.status !== 404) { try { const e = await rp.json(); return { ok: false, err: e.error?.message || `Error ${rp.status}` }; } catch { return { ok: false, err: `Error ${rp.status}` }; } } } catch { }
    if (!apiKey) return { ok: false, err: "⚠ La IA no está disponible (falta crédito o configuración en Vercel)." };
    const headers = { "Content-Type": "application/json", "anthropic-dangerous-direct-browser-access": "true", "anthropic-version": "2023-06-01", "x-api-key": apiKey };
    if (useSearch) headers["anthropic-beta"] = "web-fetch-2025-09-10";
    const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers, body: JSON.stringify(b) });
    if (!r.ok) { let m = "Error de conexión."; try { const d = await r.json(); m = d.error?.message || `Error ${r.status}`; } catch { } return { ok: false, err: m }; }
    return { ok: true, data: await r.json() };
  }
  try {
    const res = await doFetch(body); if (!res.ok) return res.err;
    let d = res.data; if (d.error) return `Error: ${d.error.message || "Sin respuesta."}`;
    let g = 0; while (d.stop_reason === "pause_turn" && g < 4) { g++; const c = await doFetch({ ...body, messages: [...msgs, { role: "assistant", content: d.content }] }); if (!c.ok || c.data?.error) break; d = c.data; }
    return (d.content || []).filter(b => b.type === "text").map(b => b.text).join("\n").trim() || "Sin respuesta.";
  } catch (e) { return `Error de conexión: ${e.message || ""}`; }
}

const T = { navy: "#1B1A16", accent: "#22463A", al: "#ECF0EC", bg: "#F4F2EC", card: "#FFFFFF", border: "#E5E1D6", text: "#1A1813", sub: "#6E695E", muted: "#A49D8D", rsm: 10, serif: "'Iowan Old Style','Palatino Linotype',Palatino,'Book Antiqua',Georgia,serif", sans: "'Inter',-apple-system,'SF Pro Text',system-ui,sans-serif" };
let BRASS = "#A17C3E";
const GLASS_CSS = `
*,*::before,*::after{font-family:"Playfair Display",Georgia,"Times New Roman",serif!important}
html,body{background:#000;color-scheme:dark}
input,select,textarea{border-radius:14px!important;color-scheme:dark}
input[type=date],input[type=time]{min-height:44px}
.gbar{background:rgba(18,19,23,.66)!important;-webkit-backdrop-filter:blur(22px) saturate(1.8);backdrop-filter:blur(22px) saturate(1.8);box-shadow:inset 0 -1px 0 rgba(255,255,255,.08)}
.gbar>div:nth-child(2){display:grid!important;grid-template-columns:repeat(6,minmax(0,1fr));gap:2px!important;margin-top:8px!important;padding-bottom:4px}.tabg{min-width:0;padding:5px 0 6px;font-size:10px}.tabg .gem{width:34px;height:34px;border-radius:12px}
.tabg{position:relative;display:flex;flex-direction:column;align-items:center;gap:4px;min-width:62px;background:none;border:0;padding:6px 6px 8px;border-radius:16px;cursor:pointer;font-size:10.5px;letter-spacing:.01em;white-space:nowrap}
.tabg .gem{width:38px;height:38px;border-radius:13px;display:flex;align-items:center;justify-content:center;color:#fff;position:relative;overflow:hidden;background:linear-gradient(160deg,#3a3a40,#1d1d21);box-shadow:inset 0 1px 0 rgba(255,255,255,.35),inset 0 -7px 11px rgba(0,0,0,.45),0 8px 14px -8px rgba(0,0,0,.8)}
.tabg .gem::before{content:"";position:absolute;left:3px;right:3px;top:2px;height:46%;border-radius:11px 11px 20px 20px;background:linear-gradient(180deg,rgba(255,255,255,.42),rgba(255,255,255,0));pointer-events:none}
.tabg.on .gem{background:linear-gradient(160deg,#e0b870,#b0864a);box-shadow:inset 0 1px 0 rgba(255,255,255,.55),inset 0 -7px 11px rgba(120,80,20,.35),0 9px 16px -7px rgba(176,134,74,.75)}
.pill{display:inline-flex;align-items:center;gap:7px;background:rgba(255,255,255,.07);border:0;border-radius:999px;padding:4px 12px 4px 5px;color:#d6d6d6;font-size:11.5px;font-weight:600;cursor:pointer;box-shadow:inset 0 1px 0 rgba(255,255,255,.28),inset 0 0 0 .5px rgba(255,255,255,.1)}
.pill.on{color:#fff;box-shadow:inset 0 1px 0 rgba(255,255,255,.4),inset 0 0 0 1px #D8B06A}
.gem.sm{width:26px;height:26px;border-radius:9px;display:flex;align-items:center;justify-content:center;color:#fff;position:relative;overflow:hidden;background:linear-gradient(160deg,#3a3a40,#1d1d21);box-shadow:inset 0 1px 0 rgba(255,255,255,.35),inset 0 -5px 8px rgba(0,0,0,.45)}
.pill.on .gem.sm,.gbtn.send .gem.sm{background:linear-gradient(160deg,#e0b870,#b0864a);box-shadow:inset 0 1px 0 rgba(255,255,255,.55),inset 0 -5px 8px rgba(120,80,20,.35)}
.gem.sm::before,.gem.big::before{content:"";position:absolute;left:2px;right:2px;top:1px;height:46%;border-radius:9px 9px 16px 16px;background:linear-gradient(180deg,rgba(255,255,255,.42),rgba(255,255,255,0));pointer-events:none}
.gbtn{display:flex;align-items:center;justify-content:center;gap:8px;border:0;border-radius:16px;padding:0 12px;background:rgba(255,255,255,.07);color:#fff;font-weight:700;font-size:14px;cursor:pointer;box-shadow:inset 0 1px 0 rgba(255,255,255,.3),inset 0 0 0 .5px rgba(255,255,255,.1)}
.gbtn.mic.rec,.gbtn.mic:active{box-shadow:inset 0 0 0 1px #DC2626}
.gbtn:disabled{opacity:.45}
.ptt{width:100%;display:flex;align-items:center;gap:14px;border:0;border-radius:22px;padding:10px 16px;margin-bottom:10px;background:linear-gradient(160deg,rgba(216,176,106,.22),rgba(255,255,255,.06));color:#fff;cursor:pointer;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;box-shadow:inset 0 1px 0 rgba(255,255,255,.4),inset 0 0 0 1px rgba(216,176,106,.55),0 12px 24px -14px rgba(0,0,0,.9)}
.ptt .gem.big{width:58px;height:58px;border-radius:20px;display:flex;align-items:center;justify-content:center;flex:none;position:relative;overflow:hidden;color:#fff;background:linear-gradient(160deg,#e0b870,#b0864a);box-shadow:inset 0 1px 0 rgba(255,255,255,.55),inset 0 -9px 14px rgba(120,80,20,.35),0 10px 18px -8px rgba(176,134,74,.8)}
.ptt .pt{font-size:15px;font-weight:700;text-align:left;line-height:1.25}
.ptt.rec{box-shadow:inset 0 0 0 2px #EF4444,0 0 0 4px rgba(239,68,68,.25)}
.ptt.rec .gem.big{background:linear-gradient(160deg,#f87171,#b91c1c);animation:pul 1.1s ease-in-out infinite}
@keyframes pul{50%{transform:scale(1.08)}}
.tabg.on{background:rgba(255,255,255,.07);box-shadow:inset 0 1px 0 rgba(255,255,255,.3),inset 0 0 0 .5px rgba(255,255,255,.08)}
.tabg .gem,.tabg.on .gem{width:34px;height:30px;border-radius:0;background:none;box-shadow:none;overflow:visible;color:inherit}
.tabg .gem::before,.gem.sm::before{display:none}
.tabg.on .gem{color:#D8B06A}
.tabg.on{background:rgba(255,255,255,.08);border-radius:999px;box-shadow:inset 0 1px 0 rgba(255,255,255,.32),inset 0 0 0 .5px rgba(255,255,255,.1)}
.gem.sm,.pill.on .gem.sm,.gbtn.send .gem.sm{width:24px;height:24px;border-radius:0;background:none;box-shadow:none;color:#D8B06A;overflow:visible}

.tema-seg{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.tema-seg .tb{display:flex;flex-direction:column;align-items:center;gap:6px;border:0;border-radius:16px;padding:14px 4px;background:rgba(128,128,128,.12);color:#ddd;font-size:13px;font-weight:600;cursor:pointer;box-shadow:inset 0 0 0 .5px rgba(128,128,128,.25)}
.tema-seg .tb.on{background:rgba(216,176,106,.2);color:#D8B06A;box-shadow:inset 0 0 0 1px #D8B06A,inset 0 1px 0 rgba(255,255,255,.3)}
html,body{background:radial-gradient(120% 46% at 92% -4%,rgba(184,145,90,.16),transparent 62%),radial-gradient(90% 40% at 0% 38%,rgba(70,110,190,.12),transparent 70%),#0d0e10!important;background-attachment:fixed!important}
.rootapp{background:transparent!important;box-shadow:none!important}
[style*="background: rgba(255, 255, 255, 0.07)"]{background:linear-gradient(158deg,rgba(255,255,255,.17),rgba(255,255,255,.035) 50%,rgba(255,255,255,.075))!important;-webkit-backdrop-filter:blur(20px) saturate(1.6);backdrop-filter:blur(20px) saturate(1.6);box-shadow:inset 0 1.5px 1px rgba(255,255,255,.55),inset 0 0 0 1px rgba(255,255,255,.26)!important;border:0!important}
.gbar{border-bottom:1px solid rgba(255,255,255,.08)!important;padding-bottom:12px!important}
.bnav{padding:6px 12px calc(12px + env(safe-area-inset-bottom,0px));flex:none}
.bnav .in{display:flex;gap:2px;padding:6px;border-radius:999px;background:linear-gradient(158deg,rgba(255,255,255,.17),rgba(255,255,255,.035));-webkit-backdrop-filter:blur(24px) saturate(1.8);backdrop-filter:blur(24px) saturate(1.8);box-shadow:inset 0 1.5px 1px rgba(255,255,255,.55),inset 0 0 0 1px rgba(255,255,255,.26),0 14px 30px -10px rgba(0,0,0,.5)}
.bnav .tabg{flex:1;min-width:0;font-size:10.5px;padding:7px 2px 6px;border-radius:999px;color:#f6f3ec;font-weight:600;text-shadow:0 1px 2px rgba(0,0,0,.55);position:relative}
.bnav .tabg.on{color:#ecc98a}
.bnav .tabg .gem{width:30px;height:26px}
.bdg.c{background:#B98A41}.bdg{position:absolute;top:2px;right:10px;background:#EF4444;color:#fff;border-radius:9px;min-width:15px;height:15px;font-size:8.5px;font-weight:800;display:flex;align-items:center;justify-content:center;padding:0 3px}
.masov{position:fixed;inset:0;z-index:30;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;padding:0 12px 100px}
.massheet{width:100%;max-width:640px;display:grid;grid-template-columns:repeat(4,1fr);gap:6px;padding:14px;border-radius:24px;background:linear-gradient(158deg,rgba(255,255,255,.2),rgba(255,255,255,.06));-webkit-backdrop-filter:blur(26px) saturate(1.8);backdrop-filter:blur(26px) saturate(1.8);box-shadow:inset 0 1.5px 1px rgba(255,255,255,.55),inset 0 0 0 1px rgba(255,255,255,.26)}
.masit{display:flex;flex-direction:column;align-items:center;gap:5px;border:0;background:none;color:#f6f3ec;font-size:11px;font-weight:600;padding:10px 2px;border-radius:16px;cursor:pointer}
.masit .gem{display:flex;color:inherit}
.masit.on{background:rgba(255,255,255,.1);color:#D8B06A}
.rail{display:none}
@media (min-width:900px){
  .bnav,.masov{display:none!important}
  .rail{display:flex;flex-direction:column;gap:4px;position:fixed;left:12px;top:50%;transform:translateY(-50%);z-index:20;padding:8px 6px;width:84px;max-height:calc(100vh - 24px);overflow-y:auto;border-radius:28px;background:linear-gradient(158deg,rgba(255,255,255,.17),rgba(255,255,255,.035));-webkit-backdrop-filter:blur(24px) saturate(1.8);backdrop-filter:blur(24px) saturate(1.8);box-shadow:inset 0 1.5px 1px rgba(255,255,255,.55),inset 0 0 0 1px rgba(255,255,255,.26),0 14px 30px -10px rgba(0,0,0,.5);scrollbar-width:none}
  .rail::-webkit-scrollbar{display:none}
  .rail .tabg{width:100%;min-width:0;border-radius:18px;padding:8px 0 7px;font-size:10px;color:#f6f3ec;font-weight:600;text-shadow:0 1px 2px rgba(0,0,0,.55);position:relative}
  .rail .tabg.on{color:#ecc98a}
  .rail .bdg.c{background:#B98A41;right:6px}
  .rootapp{margin:0 auto 0 108px!important;max-width:1100px!important}
}
.tswitch{position:relative;width:62px;height:32px;border:0;border-radius:999px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:space-between;padding:0 9px;color:#cfcfcf;background:rgba(0,0,0,.55);box-shadow:inset 0 1px 3px rgba(0,0,0,.7),inset 0 0 0 1px rgba(255,255,255,.18)}
.tswitch svg{position:relative;z-index:1}
.tswitch .ts-k{position:absolute;top:3px;left:33px;width:26px;height:26px;border-radius:50%;background:linear-gradient(160deg,#f5f5f5,#9a9a9a);box-shadow:0 2px 6px rgba(0,0,0,.5),inset 0 1px 0 #fff;transition:left .22s}
.tswitch .ts-m{color:#111}
.tswitch.claro{background:rgba(255,255,255,.7);color:#555;box-shadow:inset 0 1px 3px rgba(0,0,0,.25),inset 0 0 0 1px rgba(0,0,0,.15)}
.tswitch.claro .ts-k{left:3px;background:linear-gradient(160deg,#fff,#d4d4d4)}
.tswitch.claro .ts-m{color:#555}.tswitch.claro .ts-s{color:#B98A41}
`;

const GLASS_CLARO = `
html,body{background:#eee!important;color-scheme:light}
input,select,textarea{color-scheme:light}
.gbar{background:rgba(244,245,250,.72)!important;color:#1a1a1a!important;box-shadow:inset 0 -1px 0 rgba(0,0,0,.08)}
.gbar button.tabg{color:#4a4a4a!important}
.gbar button:not(.tabg){color:#333!important;border-color:rgba(0,0,0,.3)!important}
.gbar button.tabg.on{color:#1a1a1a!important;background:rgba(255,255,255,.7);box-shadow:inset 0 1px 0 #fff,inset 0 0 0 .5px rgba(0,0,0,.1)}
.gbar button.tabg.on .gem{color:#A8782F}
.pill{background:rgba(255,255,255,.7);color:#333;box-shadow:inset 0 1px 0 #fff,inset 0 0 0 .5px rgba(0,0,0,.1)}
.pill.on{color:#111}
.gem.sm,.pill.on .gem.sm,.gbtn.send .gem.sm{color:#A8782F}
.gbtn{background:rgba(255,255,255,.7);color:#222;box-shadow:inset 0 1px 0 #fff,inset 0 0 0 .5px rgba(0,0,0,.1)}
.ptt{color:#1a1a1a;background:linear-gradient(160deg,rgba(185,138,65,.2),rgba(255,255,255,.7))}
.tema-seg .tb{color:#333}
html,body{background:radial-gradient(120% 46% at 92% -4%,rgba(184,145,90,.2),transparent 62%),radial-gradient(90% 40% at 0% 38%,rgba(110,150,225,.2),transparent 70%),#eceef3!important}
[style*="background: rgba(255, 255, 255, 0.7)"]{background:linear-gradient(158deg,rgba(255,255,255,.95),rgba(255,255,255,.55))!important;-webkit-backdrop-filter:blur(20px) saturate(1.6);backdrop-filter:blur(20px) saturate(1.6);box-shadow:inset 0 1.5px 1px #fff,inset 0 0 0 1px rgba(0,0,0,.08)!important;border:0!important}
.bnav .in,.massheet{background:linear-gradient(158deg,rgba(255,255,255,.95),rgba(255,255,255,.6));box-shadow:inset 0 1.5px 1px #fff,inset 0 0 0 1px rgba(0,0,0,.08),0 14px 30px -10px rgba(40,40,70,.25)}
.bnav .tabg{color:#15171c;text-shadow:none}.bnav .tabg.on{color:#8a5f1e}.masit{color:#15171c}
@media (min-width:900px){.rail{background:linear-gradient(158deg,rgba(255,255,255,.95),rgba(255,255,255,.6));box-shadow:inset 0 1.5px 1px #fff,inset 0 0 0 1px rgba(0,0,0,.08),0 14px 30px -10px rgba(40,40,70,.25)}.rail .tabg{color:#15171c;text-shadow:none}.rail .tabg.on{color:#8a5f1e}}
`;

// Montos: se escriben con separador de miles (1.500.000) y se leen tanto así como en formato simple.
function numMonto(v) { if (typeof v === "number") return isFinite(v) ? v : 0; let t = String(v == null ? "" : v).replace(/[^\d.,-]/g, ""); if (!t) return 0; const neg = t.startsWith("-"); t = t.replace(/-/g, "");
  if (t.includes(",") && t.includes(".")) t = t.replace(/\./g, "").replace(",", "."); else if (t.includes(",")) t = t.replace(/\./g, "").replace(",", "."); else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const n = Number(t); return isFinite(n) ? (neg ? -n : n) : 0; }
function miles(v) { const d = String(v == null ? "" : v).replace(/\D/g, ""); return d ? Number(d).toLocaleString("es-AR") : ""; }

const FONTS = {
  inter: { n: "Inter (moderna)", sans: "'Inter',-apple-system,'SF Pro Text',system-ui,sans-serif", serif: "'Iowan Old Style','Palatino Linotype',Palatino,Georgia,serif" },
  sistema: { n: "Sistema", sans: "-apple-system,system-ui,'Segoe UI',Roboto,sans-serif", serif: "Georgia,'Times New Roman',serif" },
  redondeada: { n: "Redondeada", sans: "'SF Pro Rounded','Varela Round',ui-rounded,system-ui,sans-serif", serif: "'Iowan Old Style',Georgia,serif" },
  elegante: { n: "Elegante", sans: "'Optima','Avenir Next',Avenir,system-ui,sans-serif", serif: "'Didot','Playfair Display','Times New Roman',serif" },
  tecnica: { n: "Técnica (mono)", sans: "'SF Mono','JetBrains Mono',Menlo,Consolas,monospace", serif: "'Courier New',monospace" },
};
const ESQUINAS = [{ n: "Rectas", v: 4 }, { n: "Suaves", v: 10 }, { n: "Redondeadas", v: 18 }];

// ════════════════════════════════════════════════════════════════════
// PLAN DE ENTRENAMIENTO — estabilización lumbar / core / glúteos.
// Pensado para hernia de disco: nada de flexión de columna cargada,
// nada de abdominales clásicos ni giros con peso. Progresión de 6 semanas,
// 3 sesiones por semana (día por medio), con series/tiempos crecientes.
// IMPORTANTE: esto es un plan general, no reemplaza la indicación de un
// traumatólogo o kinesiólogo que conozca el caso puntual.
// ════════════════════════════════════════════════════════════════════
const EJ = {
  respiracion: { n: "Respiración diafragmática 90/90", desc: "Acostado, piernas apoyadas en una silla a 90°. Inhalá por la nariz llevando el aire a las costillas (no al pecho), exhalá largo activando el abdomen bajo. Sin arquear la espalda.", nota: "Es la base de todo: activa el core sin cargar la columna." },
  catcow: { n: "Gato-camello (movilidad)", desc: "En cuatro apoyos, alterná arquear y redondear la espalda suave y lento, siguiendo la respiración.", nota: "Movilidad, no fuerza. Rango cómodo, sin dolor." },
  birddog: { n: "Bird-dog (perro de caza)", desc: "En cuatro apoyos, extendé brazo y pierna opuestos manteniendo la columna neutra (sin hundir la zona lumbar). Sostené 2-3 segundos y volvé.", nota: "El ejercicio más recomendado en rehabilitación lumbar (McGill)." },
  deadbug: { n: "Dead bug", desc: "Acostado boca arriba, rodillas a 90°. Bajá un brazo y la pierna opuesta hacia el piso sin despegar la zona lumbar del suelo, volvé y alterná.", nota: "Si se despega la lumbar del piso, reducí el rango." },
  puentegluteo: { n: "Puente de glúteos", desc: "Acostado, rodillas flexionadas, pies apoyados. Elevá la cadera apretando glúteos (no empujando con la zona lumbar), sostené arriba y bajá controlado.", nota: "Clave para vos: fortalece glúteos, que sostienen la zona lumbar." },
  puenteunilateral: { n: "Puente de glúteos a una pierna", desc: "Igual que el puente, pero con una pierna extendida en el aire.", nota: "Progresión del anterior, más exigente." },
  almeja: { n: "Almeja (clamshell)", desc: "De costado, rodillas flexionadas y juntas. Abrí la rodilla de arriba como una almeja, sin rotar la cadera hacia atrás, y volvé.", nota: "Glúteo medio — estabiliza cadera y pelvis." },
  plancha: { n: "Plancha frontal (rodillas o pies)", desc: "Apoyo en antebrazos, cuerpo en línea recta, abdomen y glúteos apretados. Empezá apoyado en rodillas si hace falta.", nota: "Sin hundir ni levantar la cadera. Cortá si aparece dolor lumbar." },
  planchalateral: { n: "Plancha lateral (rodillas o pies)", desc: "Apoyo en un antebrazo, cuerpo alineado, cadera elevada. Sostené el tiempo indicado y cambiá de lado.", nota: "Oblicuos y glúteo medio, sin flexionar la columna." },
  mcgillcurl: { n: "McGill curl-up", desc: "Acostado, una pierna flexionada y otra extendida, manos bajo la zona lumbar. Levantá apenas los hombros del piso (no la espalda completa), como una foto, sostené y bajá.", nota: "Reemplaza a la abdominal clásica — mucho más seguro para hernia." },
  sentadillapared: { n: "Sentadilla isométrica en pared", desc: "Espalda apoyada en la pared, bajá hasta rodillas a 90° (o el ángulo cómodo) y sostené.", nota: "Fortalece piernas y glúteos sin cargar la columna." },
  hipthrust: { n: "Hip thrust (banco o piso)", desc: "Espalda apoyada en un banco/sillón, pies firmes en el piso. Empujá la cadera hacia arriba apretando glúteos.", nota: "El ejercicio de glúteo más efectivo, muy seguro para la espalda." },
  caminata: { n: "Caminata", desc: "Caminar a paso firme, postura erguida.", nota: "El mejor ejercicio de base para la espalda — hacelo todos los días que puedas, no solo los días de sesión." },
  estiramientocadera: { n: "Estiramiento de flexores de cadera (psoas)", desc: "En posición de estocada baja, empujá la cadera suave hacia adelante sin arquear la zona lumbar.", nota: "Indicado por tu traumatólogo — cadera tensa sobrecarga la zona lumbar." },
  estiramientopiriforme: { n: "Estiramiento de piriforme/glúteo", desc: "Acostado, cruzá un tobillo sobre la rodilla opuesta y llevá la pierna hacia el pecho.", nota: "Alivia si tenés dolor irradiado a la pierna." },
  movilidadcadera90: { n: "Movilidad de cadera 90/90", desc: "Sentado en el piso, una pierna flexionada 90° adelante y la otra 90° al costado. Rotá de un lado al otro despacio, sin forzar.", nota: "Indicado por tu traumatólogo — moviliza la cadera sin cargar la columna." },
  movilidadcaderacirculos: { n: "Círculos de cadera en cuadrupedia", desc: "En cuatro apoyos, llevá una rodilla en círculos amplios (como marcando el número 10 con la rodilla), ambos sentidos.", nota: "Moviliza sin cargar la zona lumbar." },
  estiramientoisquios: { n: "Elongación de isquiotibiales", desc: "Acostado boca arriba, levantá una pierna estirada sujetándola con una toalla o banda detrás del muslo, sin despegar la zona lumbar del piso.", nota: "Indicado por tu traumatólogo — isquios tensos tironean de la pelvis y sobrecargan la lumbar." },
  estiramientogemelos: { n: "Elongación de gemelos", desc: "Parado frente a una pared, un pie atrás con el talón apoyado y la pierna estirada, inclinate hacia la pared.", nota: "Indicado por tu traumatólogo." },
};
function semanaPlan(sem) {
  // sem: 1-6. Devuelve la sesión A y B de esa semana con los "tiempos" (seg/reps) según progresión.
  // Sigue al pie la indicación del traumatólogo (Dr. Miranda, Fund. Favaloro):
  // 1) Fortalecimiento isométrico del core y glúteos, 2) Movilidad de caderas,
  // 3) Elongación de psoas, isquiotibiales y gemelos. Las dos sesiones (A y B)
  // cubren los 3 puntos siempre, alternando qué ejercicio de fuerza usan.
  const prog = Math.min(sem, 6);
  const holdCore = [15, 18, 20, 25, 30, 35][prog - 1];      // seg de plancha/lateral
  const repsBird = [6, 8, 8, 10, 10, 12][prog - 1];          // reps por lado bird-dog/deadbug
  const repsPuente = [10, 12, 12, 15, 15, 15][prog - 1];
  const unilateral = sem >= 3;                                 // puente a una pierna desde semana 3
  return {
    A: [
      { ...EJ.respiracion, series: "2 min" },
      { ...EJ.catcow, series: "10 reps" },
      // 1) Fortalecimiento isométrico core + glúteos
      { ...EJ.birddog, series: `3 series x ${repsBird} por lado` },
      { ...EJ.puentegluteo, series: unilateral ? undefined : `3 series x ${repsPuente}` },
      ...(unilateral ? [{ ...EJ.puenteunilateral, series: `3 series x ${Math.max(6, repsPuente - 4)} por lado` }] : []),
      { ...EJ.plancha, series: `3 series x ${holdCore}s` },
      // 2) Movilidad de caderas
      { ...EJ.movilidadcadera90, series: "8 rotaciones por lado" },
      // 3) Elongación psoas / isquios / gemelos
      { ...EJ.estiramientocadera, series: "30s por lado" },
      { ...EJ.estiramientoisquios, series: "30s por lado" },
    ].filter(x => x.series !== undefined),
    B: [
      { ...EJ.respiracion, series: "2 min" },
      // 1) Fortalecimiento isométrico core + glúteos
      { ...EJ.deadbug, series: `3 series x ${repsBird} por lado` },
      { ...EJ.almeja, series: `3 series x ${repsPuente} por lado` },
      { ...EJ.planchalateral, series: `2 series x ${holdCore}s por lado` },
      { ...EJ.mcgillcurl, series: "2 series x 8 por lado" },
      { ...(sem >= 4 ? EJ.hipthrust : EJ.sentadillapared), series: sem >= 4 ? "3 series x 12" : `3 series x ${holdCore}s` },
      // 2) Movilidad de caderas
      { ...EJ.movilidadcaderacirculos, series: "8 círculos por lado, cada sentido" },
      // 3) Elongación psoas / isquios / gemelos
      { ...EJ.estiramientopiriforme, series: "30s por lado" },
      { ...EJ.estiramientogemelos, series: "30s por lado" },
    ],
  };
}
function fmtFechaCorta(d) { const dias = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"]; const meses = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"]; return `${dias[d.getDay()]} ${d.getDate()} ${meses[d.getMonth()]}`; }

// ── Frase motivadora del día ──────────────────────────────────────────
// Cambia una vez por día (siempre la misma en el mismo día, calculada por
// la fecha, no al azar en cada apertura). Algunas son fijas, otras toman
// el progreso real del plan para que se sientan personales.
const FRASES_FIJAS = [
  "Cada sesión de hoy es una vértebra menos preocupada mañana. Vamos.",
  "No es sobre entrenar duro, es sobre entrenar todos los días que puedas. La constancia le gana a la intensidad.",
  "Tu espalda no necesita un héroe un día — necesita a alguien confiable 3 veces por semana.",
  "51 años con la disciplina de cuidarte es más fuerte que 25 sin ella.",
  "El core fuerte de hoy es la espalda sin dolor de dentro de 5 años.",
  "No tenés que sentir ganas. Solo tenés que aparecer 15 minutos.",
  "Cada bird-dog que hacés bien es una neurona más que le enseña a tu cuerpo a proteger la columna.",
  "Los glúteos fuertes son el mejor seguro que le podés dar a tu zona lumbar.",
  "Progreso, no perfección. Una sesión hecha vale más que la sesión perfecta que nunca hacés.",
  "Hoy elegís entre 15 minutos de ejercicio o el riesgo de perder mucho más tiempo después. Fácil.",
  "No estás entrenando para verte mejor. Estás entrenando para poder jugar con quien quieras, sin miedo, por muchos años más.",
  "Tu yo de 60 años te va a agradecer lo que hagas hoy a los 51.",
];
function fraseDelDia(hechasCount, totalCount, proxima) {
  const hoyN = Math.floor(Date.now() / 86400000); // día "juliano" simple, cambia una vez cada 24hs
  if (totalCount > 0 && hechasCount === totalCount) return "🎉 Completaste las 18 sesiones del plan. Sos vos quien decidió cuidarse — y se nota. Hablale a tu asistente para armar la siguiente etapa.";
  if (hechasCount === 0) return "Arranca hoy. La primera sesión siempre es la más difícil de las 18 — después el hábito tira solo.";
  const racha = hechasCount;
  if (racha >= 3 && racha % 6 === 0) return `Van ${racha} sesiones hechas. Eso no es suerte, es disciplina — seguí así.`;
  return FRASES_FIJAS[hoyN % FRASES_FIJAS.length];
}
function generarCalendarioPlan(inicioISO) {
  // 3 sesiones por semana (lun/mié/vie), alternando sesión A y B, durante 6 semanas = 18 sesiones.
  const inicio = inicioISO ? new Date(inicioISO + "T00:00:00") : new Date();
  // arranca el próximo lunes (o hoy si ya es lunes)
  const d0 = new Date(inicio); const dow = d0.getDay(); const offset = dow === 0 ? 1 : dow === 1 ? 0 : 8 - dow; d0.setDate(d0.getDate() + offset);
  const dias = [0, 2, 4]; // lun, mié, vie relativo a la semana
  const sesiones = [];
  for (let sem = 1; sem <= 6; sem++) {
    const pl = semanaPlan(sem);
    dias.forEach((offDia, i) => {
      const f = new Date(d0); f.setDate(f.getDate() + (sem - 1) * 7 + offDia);
      sesiones.push({ id: `s${sem}-${i}`, semana: sem, fecha: f.toISOString().slice(0, 10), tipo: i % 2 === 0 ? "A" : "B", ejercicios: i % 2 === 0 ? pl.A : pl.B });
    });
  }
  return sesiones;
}

function obraNom(obras, id) { return (obras || []).find(o => o.id === id)?.nombre || "—"; }

export default function MiAsistente() {
  const [pinOk, setPinOk] = useState(false);
  const [pinStored, setPinStored] = useState(null);
  const [pinInput, setPinInput] = useState("");
  const [pinNew, setPinNew] = useState(false);
  const [trust, setTrust] = useState(true);
  const [db, setDb] = useState({ obras: [], personal: [], pedidos: [], matpedidos: [], mensajes: [], formularios: [], documentacion: [] });
  const [pagos, setPagos] = useState([]);
  const [proyectos, setProyectos] = useState([]); const proyRef = useRef([]); const proyWrite = useRef(0); const obrasLimpias = useRef(false); const [proySel, setProySel] = useState(null);
  const [cobros, setCobros] = useState([]);
  const [filtroObraCobro, setFiltroObraCobro] = useState("");
  const [perfil, setPerfil] = useState("");
  const [gastos, setGastos] = useState([]);
  const [caja, setCaja] = useState([]); const cajaWrite = useRef(0);
  const [cierres, setCierres] = useState({});
  const cierresWrite = useRef(0);
  const gastosWrite = useRef(0);
  const chatWrite = useRef(0);
  const [archivos, setArchivos] = useState([]);
  const [contactos, setContactos] = useState([]);
  const [camaras, setCamaras] = useState([]);
  const [entrenoInicio, setEntrenoInicio] = useState("");
  const [suplSel, setSuplSel] = useState([]);
  const [suplTomados, setSuplTomados] = useState({});
  const [entrenoHechas, setEntrenoHechas] = useState({});
  const [ultimasFotos, setUltimasFotos] = useState([]);
  const [adjPend, setAdjPend] = useState([]);
  const [agenda, setAgenda] = useState([]);
  const [subiendoArch, setSubiendoArch] = useState(false);
  const [catArch, setCatArch] = useState("Presupuestos");
  const [obraEdit, setObraEdit] = useState(null);
  const archRef = useRef(null);
  const [modelos, setModelos] = useState([]);
  const [modeloSel, setModeloSel] = useState("");
  const modeloRef = useRef(null);
  const chatFileRef = useRef(null);
  const modelo = (modelos || []).find(m => m.id === modeloSel) || null;
  const CFG_DEF = { titulo: "Mi Asistente", eyebrow: "Privado · Sebastián", accent: "#22463A", navy: "#1B1A16", bg: "#F4F2EC", card: "#FFFFFF", text: "#1A1813", brass: "#A17C3E", borde: "#E5E1D6", sub: "#6E695E", rsm: 10, fontId: "inter", fondoUrl: "", fondoOp: 14, serif: true, escala: 100, iconoUrl: "", iconoColor: "#22463A" };
  const LOOK_N2 = { look: "n2", accent: "#B98A41", navy: "#17171A", bg: "#000000", card: "rgba(255,255,255,.07)", text: "#F2F2F2", brass: "#D8B06A", borde: "rgba(255,255,255,.12)", sub: "#B8B8B8", iconoColor: "#B98A41" };
  const [cfg, setCfg] = useState(() => { try { const g = JSON.parse(localStorage.getItem("sebastian_cfg") || "{}"); return { ...CFG_DEF, ...g, ...(g.look === "n2" ? {} : LOOK_N2) }; } catch { return { ...CFG_DEF, ...LOOK_N2 }; } });
  const iconRef = useRef(null); const fondoRef = useRef(null);
  // Aplica la personalización al tema (colores) en vivo.
  T.al = "rgba(216,176,106,.16)"; T.muted = "#8c8c8c"; T.accent = cfg.accent || "#22463A"; T.navy = cfg.navy || "#1B1A16"; T.bg = cfg.bg || "#F4F2EC"; T.card = cfg.card || "#FFFFFF"; T.text = cfg.text || "#1A1813";
  T.border = cfg.borde || "#E5E1D6"; T.sub = cfg.sub || "#6E695E"; T.rsm = (cfg.rsm != null ? cfg.rsm : 10); BRASS = cfg.brass || "#A17C3E";
  { const F = FONTS[cfg.fontId] || FONTS.inter; T.sans = F.sans; T.serif = F.serif; }
  const [sysClaro, setSysClaro] = useState(() => { try { return window.matchMedia("(prefers-color-scheme: light)").matches; } catch { return false; } });
  useEffect(() => { // link de conexión con las otras apps: mi-asistente.html#conectar=LLAVE (queda guardada solo en este equipo)
    try { const m = (location.hash || "").match(/conectar=([0-9a-f]{20,})/i); if (m) { localStorage.setItem("miasistente_llave_apps", m[1]); history.replaceState(null, "", location.pathname + location.search); window.__conectadoApps = true; } } catch { }
  }, []);
  useEffect(() => { let mq; try { mq = window.matchMedia("(prefers-color-scheme: light)"); const f = () => setSysClaro(mq.matches); mq.addEventListener("change", f); return () => mq.removeEventListener("change", f); } catch { } }, []);
  const [masAbierto, setMasAbierto] = useState(false);
  const NAV_PRINC = [["chat", "Chat"], ["pagos", "Pagos"], ["agenda", "Agenda"], ["caja", "Caja"]];
  const NAV_MAS = [["cobros", "Cobros"], ["gastos", "Gastos"], ["resultados", "Resultados"], ["obras", "Obras"], ["proyectos", "Proyectos"], ["reuniones", "Reuniones"], ["ajustes", "Ajustes"]];
  const cntDe = (id) => id === "agenda" ? (agenda || []).filter(e => String(e.fecha || "") === hoyStr()).length : 0; // el globo solo cuenta lo agendado para hoy
  const claro = cfg.tema === "claro" || (cfg.tema === "auto" && sysClaro);
  if (claro) { Object.assign(T, { accent: "#B98A41", navy: "#2A2A2E", bg: "#EEEEEE", card: "rgba(255,255,255,.7)", text: "#1A1A1A", sub: "#4A4A4A", muted: "#7a7a7a", border: "rgba(0,0,0,.12)", al: "rgba(185,138,65,.18)" }); BRASS = "#A8782F"; }
  else { Object.assign(T, { accent: "#B98A41", navy: "#17171A", bg: "#000000", card: "rgba(255,255,255,.07)", text: "#F2F2F2", sub: "#B8B8B8", muted: "#8c8c8c", border: "rgba(255,255,255,.12)", al: "rgba(216,176,106,.16)" }); BRASS = "#D8B06A"; }
  function saveCfg(next) { setCfg(next); try { localStorage.setItem("sebastian_cfg", JSON.stringify(next)); } catch { } storage.set("sebastian_cfg", JSON.stringify(next)).catch(() => { }); }
  function setC(k, v) { saveCfg({ ...cfg, [k]: v }); }
  useEffect(() => {
    // Ícono en la pantalla de inicio (apple-touch-icon) + favicon, best-effort.
    try {
      if (cfg.iconoUrl) {
        let l = document.querySelector("link[rel='apple-touch-icon']"); if (!l) { l = document.createElement("link"); l.rel = "apple-touch-icon"; document.head.appendChild(l); } l.href = cfg.iconoUrl;
        let f = document.querySelector("link[rel='icon']"); if (!f) { f = document.createElement("link"); f.rel = "icon"; document.head.appendChild(f); } f.href = cfg.iconoUrl;
      }
    } catch { }
  }, [cfg.iconoUrl]);
  function hexA(hex, a) { try { const h = (hex || "#000").replace("#", ""); const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16); return `rgba(${r},${g},${b},${a})`; } catch { return `rgba(0,0,0,${a})`; } }
  async function subirIcono(e) { const f = e.target.files[0]; if (!f) return; e.target.value = ""; const data = await fileToDataUrl(f); setC("iconoUrl", data); }
  async function subirFondo(e) { const f = e.target.files[0]; if (!f) return; e.target.value = ""; const data = await fileToDataUrl(f); const url = await subirBucket(data, f.name) || data; setC("fondoUrl", url); }
  const [vista, setVista] = useState("chat");
  const chatSeen = useRef(0);
  const [chatUnread, setChatUnread] = useState(0);
  const [filtroObra, setFiltroObra] = useState("");
  const pagosWrite = useRef(0);
  const cobrosWrite = useRef(0);
  const [msgs, setMsgs] = useState([{ role: "assistant", content: "Hola Sebastián 👋 Soy tu asistente personal. Tengo acceso a todos los datos de V+V. Preguntame lo que quieras: un DNI, el estado de una obra, la última foto de Castores, un plano, o pedime que le consulte algo a la IA de V+V." }]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [useSearch, setUseSearch] = useState(false);
  const [escuchando, setEscuchando] = useState(false);
  const [vozOn, setVozOnRaw] = useState(() => { try { return localStorage.getItem("sebastian_voz") !== "0"; } catch { return true; } }); // siempre contesta hablando (salvo que la apague)
  const setVozOn = (f) => setVozOnRaw(v => { const n = typeof f === "function" ? f(v) : f; try { localStorage.setItem("sebastian_voz", n ? "1" : "0"); } catch { } return n; });
  const audioCompartido = useRef(null);
  useEffect(() => { // iPhone/iPad: destraba el audio con el primer toque para que después pueda hablar solo
    const destrabar = () => { try { if (!audioCompartido.current) audioCompartido.current = new Audio(); const a = audioCompartido.current; if (!a.src || a.paused) { a.src = "data:audio/wav;base64,UklGRrQBAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YZABAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA"; a.play().catch(() => { }); } } catch { } };
    document.addEventListener("pointerdown", destrabar, { capture: true }); document.addEventListener("touchend", destrabar, { capture: true });
    return () => { document.removeEventListener("pointerdown", destrabar, { capture: true }); document.removeEventListener("touchend", destrabar, { capture: true }); };
  }, []);
  const recRef = useRef(null);
  const lastSpokeRef = useRef(-1);
  const currentAudioRef = useRef(null);
  const vozHablandoRef = useRef(false); const [vozHablando, setVozHablandoS] = useState(false);
  const apiKey = "";
  const scrollRef = useRef(null);
  const iaWait = useRef(null);
  const inputRef = useRef(null);
  function autoAlturaInput(el) { if (!el) return; el.style.height = "auto"; el.style.height = Math.min(el.scrollHeight, 140) + "px"; }
  useEffect(() => { autoAlturaInput(inputRef.current); }, [input]);
  const [googleConectado, setGoogleConectado] = useState(false);
  const [appsIndex, setAppsIndex] = useState([]);

  // Índice de "otras apps": lee qué más hay guardado en el mismo backend de
  // Supabase (otras apps tuyas que compartan este proyecto), para que Tita
  // sepa que existen y pueda ir a buscar el detalle completo cuando lo pidas.
  useEffect(() => {
    if (!pinOk) return;
    let alive = true;
    async function cargar() { const idx = await listarIndiceApps(); if (alive) setAppsIndex(idx); }
    cargar(); const iv = setInterval(cargar, 60000);
    return () => { alive = false; clearInterval(iv); };
  }, [pinOk]);

  useEffect(() => { (async () => { const r = await storage.get("miasistente_pin"); if (r?.value) { setPinStored(r.value); try { if (localStorage.getItem("miasistente_trust") === "1") { setPinOk(true); return; } } catch { } } else setPinNew(true); })(); }, []);

  // Google Calendar: chequea si ya está conectado, y si viene de volver del
  // consentimiento de Google (?google=ok / ?google=error) muestra el resultado.
  async function refrescarGoogle() { try { const r = await storage.get("sebastian_google_token"); setGoogleConectado(!!(r && r.value)); } catch { setGoogleConectado(false); } }
  useEffect(() => {
    refrescarGoogle();
    try {
      const qs = new URLSearchParams(window.location.search);
      if (qs.get("google") === "ok") { alert("✅ Conectaste tu Google Calendar. Ya te puedo agendar cosas ahí cuando me lo pidas."); refrescarGoogle(); }
      else if (qs.get("google") === "error") { alert("No se pudo conectar Google Calendar. Probá de nuevo desde Ajustes."); }
      if (qs.has("google")) { qs.delete("google"); const clean = window.location.pathname + (qs.toString() ? "?" + qs.toString() : ""); window.history.replaceState({}, "", clean); }
    } catch { }
  }, []);

  useEffect(() => {
    if (!pinOk) return;
    let alive = true;
    async function pull() {
      const keys = ["vv_obras", "vv_personal", "vv_pedidos", "vv_matpedidos", "vv_mensajes", "vv_formularios", "vv_documentacion"];
      const res = await Promise.all(keys.map(k => storage.get(k)));
      if (!alive) return;
      const parse = (r) => { try { return r?.value ? JSON.parse(r.value) : []; } catch { return []; } };
      let obrasRaw = parse(res[0]); if (!Array.isArray(obrasRaw)) obrasRaw = [];
      { const m = new Map(); obrasRaw.forEach(o => { if (o && o.id != null) m.set(o.id, o); }); const peso = (o) => ["fotos", "videos", "planos", "informes", "tareas"].reduce((a, k) => a + ((o[k] || []).length), 0);
        const pn = new Map(); Array.from(m.values()).forEach(o => { const k = normObra(o.nombre); if (!k) { pn.set("id:" + o.id, o); return; } const ya = pn.get(k); if (!ya || peso(o) >= peso(ya)) pn.set(k, o); });
        if (pn.size < obrasRaw.length) { const lim = Array.from(pn.values()); if (!obrasLimpias.current) { obrasLimpias.current = true; try { localStorage.setItem("vv_obras", JSON.stringify(lim)); } catch { } storage.set("vv_obras", JSON.stringify(lim)).catch(() => { }); } obrasRaw = lim; } }
      setDb({ obras: obrasRaw, personal: parse(res[1]), pedidos: parse(res[2]), matpedidos: parse(res[3]), mensajes: parse(res[4]), formularios: parse(res[5]), documentacion: parse(res[6]) });
      if (Date.now() - proyWrite.current > 4000) {
        const rpy = await storage.get("sebastian_proyectos"); if (!alive) return;
        let py = parse(rpy); if (!Array.isArray(py)) py = [];
        const antes = py.length; py = py.filter(p => p && (p.tipo !== "obra" || (p.diario || []).length || p.resumen)); const ch = py.length !== antes;
        proyRef.current = py; setProyectos(prev => JSON.stringify(py) !== JSON.stringify(prev) ? py : prev);
        if (ch) { proyWrite.current = Date.now(); storage.set("sebastian_proyectos", JSON.stringify(py)).catch(() => { }); }
      }
      if (Date.now() - pagosWrite.current > 4000) { const rp = await storage.get("sebastian_pagos"); if (!alive) return; let pg = parse(rp); { const c = canonizarObras(pg, obrasRaw); if (c.cambio) { pg = c.out; storage.set("sebastian_pagos", JSON.stringify(pg)).catch(() => { }); } } { const mm = new Map(); pg.forEach(x => { if (x && x.id != null) mm.set(x.id, x); }); if (mm.size < pg.length) { pg = Array.from(mm.values()); storage.set("sebastian_pagos", JSON.stringify(pg)).catch(() => { }); } } setPagos(prev => JSON.stringify(pg) !== JSON.stringify(prev) ? pg : prev); }
      if (Date.now() - cobrosWrite.current > 4000) { const rcb = await storage.get("sebastian_cobros"); if (!alive) return; let cb = parse(rcb); { const c = canonizarObras(cb, obrasRaw); if (c.cambio) { cb = c.out; storage.set("sebastian_cobros", JSON.stringify(cb)).catch(() => { }); } } { const mm = new Map(); cb.forEach(x => { if (x && x.id != null) mm.set(x.id, x); }); if (mm.size < cb.length) { cb = Array.from(mm.values()); storage.set("sebastian_cobros", JSON.stringify(cb)).catch(() => { }); } } setCobros(prev => JSON.stringify(cb) !== JSON.stringify(prev) ? cb : prev); }
      if (Date.now() - cierresWrite.current > 4000) { const rci = await storage.get("sebastian_cierres"); if (!alive) return; let ci = {}; try { ci = rci?.value ? JSON.parse(rci.value) : {}; } catch { ci = {}; } if (Array.isArray(ci)) ci = {}; setCierres(prev => JSON.stringify(ci) !== JSON.stringify(prev) ? ci : prev); }
      const [ra, rag, rg, rcon, rcam, rent, rsup, rcaja] = await Promise.all([storage.get("sebastian_archivos"), storage.get("sebastian_agenda"), storage.get("sebastian_gastos"), storage.get("sebastian_contactos"), storage.get("vv_camaras"), storage.get("sebastian_entreno"), storage.get("sebastian_suplementos"), storage.get("sebastian_caja")]);
      if (alive) { const av = parse(ra); setArchivos(prev => JSON.stringify(av) !== JSON.stringify(prev) ? av : prev); const ag = parse(rag); setAgenda(prev => JSON.stringify(ag) !== JSON.stringify(prev) ? ag : prev); if (Date.now() - cajaWrite.current > 4000) { const cj = parse(rcaja); setCaja(prev => JSON.stringify(cj) !== JSON.stringify(prev) ? cj : prev); } if (Date.now() - gastosWrite.current > 4000) { const gg = parse(rg); setGastos(prev => JSON.stringify(gg) !== JSON.stringify(prev) ? gg : prev); } const cc = parse(rcon); setContactos(prev => JSON.stringify(cc) !== JSON.stringify(prev) ? cc : prev); const cm = parse(rcam); setCamaras(prev => JSON.stringify(cm) !== JSON.stringify(prev) ? cm : prev); if (rent?.value) { try { const ed = JSON.parse(rent.value); setEntrenoInicio(prev => ed.inicio || prev); setEntrenoHechas(prev => JSON.stringify(ed.hechas || {}) !== JSON.stringify(prev) ? (ed.hechas || {}) : prev); } catch { } } if (rsup?.value) { try { const sd = JSON.parse(rsup.value); setSuplSel(prev => JSON.stringify(sd.sel || []) !== JSON.stringify(prev) ? (sd.sel || []) : prev); setSuplTomados(prev => JSON.stringify(sd.tomados || {}) !== JSON.stringify(prev) ? (sd.tomados || {}) : prev); } catch { } } }
      if (!modelos.length) { const rmod = await storage.get("sebastian_modelos"); if (alive && rmod?.value) { try { const arr = JSON.parse(rmod.value); setModelos(arr); if (arr.length && !modeloSel) setModeloSel(arr[0].id); } catch { } } }
      const rc = await storage.get("sebastian_cfg"); if (alive && rc?.value) { try { const c = JSON.parse(rc.value); const m = { ...CFG_DEF, ...c, ...(c.look === "n2" ? {} : LOOK_N2) }; if (c.look !== "n2") { try { localStorage.setItem("sebastian_cfg", JSON.stringify(m)); } catch { } storage.set("sebastian_cfg", JSON.stringify(m)).catch(() => { }); } setCfg(prev => JSON.stringify(m) !== JSON.stringify(prev) ? m : prev); } catch { } }
    }
    pull(); const iv = setInterval(pull, 5000); const onVis = () => { if (document.visibilityState === "visible") pull(); }; document.addEventListener("visibilitychange", onVis); window.addEventListener("focus", pull); return () => { alive = false; clearInterval(iv); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("focus", pull); };
  }, [pinOk]);

  const scrollBottom = () => { const el = scrollRef.current; if (el) el.scrollTop = el.scrollHeight + 99999; };
  const scrollBottomHard = () => { try { requestAnimationFrame(scrollBottom); } catch { } [0, 60, 160, 320, 600, 1000].forEach(d => setTimeout(scrollBottom, d)); };
  useEffect(() => { scrollBottomHard(); }, [msgs, busy]);
  useEffect(() => { if (vista === "chat") scrollBottomHard(); }, [vista]);
  useEffect(() => {
    const h = () => { if (document.visibilityState !== "hidden") scrollBottomHard(); };
    document.addEventListener("visibilitychange", h); window.addEventListener("focus", h); window.addEventListener("pageshow", h); window.addEventListener("resize", h);
    return () => { document.removeEventListener("visibilitychange", h); window.removeEventListener("focus", h); window.removeEventListener("pageshow", h); window.removeEventListener("resize", h); };
  }, []);
  // Voz: leer en voz alta las respuestas nuevas cuando está activado.
  useEffect(() => { if (vozOn) { lastSpokeRef.current = msgs.length - 1; } else { pararVoz(); } }, [vozOn]);
  useEffect(() => { if (window.__conectadoApps && pinOk) { window.__conectadoApps = false; setMsgs(prev => [...prev, { role: "assistant", content: "✅ Listo: quedé conectada a NEXO 2, Barracas, Finanzas, Seguimiento y Contratistas en este equipo. Preguntame lo que quieras de esas apps." }]); } }, [pinOk]);
  useEffect(() => { if (!vozOn) return; const i = msgs.length - 1; const last = msgs[i]; if (last && last.role === "assistant" && i > lastSpokeRef.current && msgs[i - 1] && msgs[i - 1].role === "user") { lastSpokeRef.current = i; hablar(last.content); } }, [msgs, vozOn]);

  // Memoria persistente: carga el historial del chat y el perfil al abrir.
  useEffect(() => {
    if (!pinOk) return;
    (async () => {
      try { const r = await storage.get("sebastian_chat"); if (r?.value) { const arr = JSON.parse(r.value); if (Array.isArray(arr) && arr.length) { lastSpokeRef.current = Math.max(lastSpokeRef.current, arr.length - 1); setMsgs(arr); } } } catch { }
      try { const rp = await storage.get("sebastian_perfil"); if (rp?.value) setPerfil(rp.value); } catch { }
    })();
  }, [pinOk]);
  // Guarda el historial del chat cada vez que cambia (así no se pierde al cerrar).
  useEffect(() => {
    if (!pinOk) return;
    const t = setTimeout(() => { try { localStorage.setItem("sebastian_chat", JSON.stringify(msgs.slice(-120))); } catch { } storage.set("sebastian_chat", JSON.stringify(msgs.slice(-120))).catch(() => { }); }, 700);
    return () => clearTimeout(t);
  }, [msgs, pinOk]);

  // Globito rojo en Chat: mensajes nuevos del asistente mientras estás en otra solapa.
  useEffect(() => { if (vista === "chat") { chatSeen.current = msgs.length; setChatUnread(0); } else { const u = msgs.slice(chatSeen.current).filter(m => m.role === "assistant").length; setChatUnread(u); } }, [msgs, vista]);
  // Recordatorio: avisa en el chat por los eventos de mañana (un día antes).
  useEffect(() => {
    if (!pinOk) return;
    function parseFecha(f) { const p = String(f || "").split("/"); if (p.length < 3) return null; let [d, m, y] = p.map(n => parseInt(n, 10)); if (y < 100) y += 2000; if (!d || !m || !y) return null; return new Date(y, m - 1, d); }
    async function chequear() {
      const man = new Date(); man.setDate(man.getDate() + 1); man.setHours(0, 0, 0, 0);
      let arr = []; try { const r = await storage.get("sebastian_agenda"); if (r?.value) arr = JSON.parse(r.value); } catch { }
      const paraAvisar = arr.filter(e => { const fe = parseFecha(e.fecha); return fe && fe.getFullYear() === man.getFullYear() && fe.getMonth() === man.getMonth() && fe.getDate() === man.getDate() && !e.recordado; });
      if (!paraAvisar.length) return;
      setMsgs(prev => [...prev, ...paraAvisar.map(e => ({ role: "assistant", content: e.tipo === "pago" ? `🔔💰 Recordatorio: MAÑANA (${e.fecha}) tenés que pagarle a → ${e.titulo}${e.monto ? ` — $${e.monto.toLocaleString("es-AR")}` : ""}${e.nota ? `\n${e.nota}` : ""}` : `🔔 Recordatorio: MAÑANA (${e.fecha}${e.hora ? " " + e.hora : ""}) tenés → ${e.titulo}${e.nota ? `\n${e.nota}` : ""}` }))]);
      const next = arr.map(e => paraAvisar.some(x => x.id === e.id) ? { ...e, recordado: true } : e);
      setAgenda(next); try { localStorage.setItem("sebastian_agenda", JSON.stringify(next)); } catch { } await storage.set("sebastian_agenda", JSON.stringify(next)).catch(() => { });
    }
    const t = setTimeout(chequear, 3000); const iv = setInterval(chequear, 60 * 60 * 1000);
    return () => { clearTimeout(t); clearInterval(iv); };
  }, [pinOk]);

  // Recordatorios del día: una vez por día, al abrir el chat — junta entrenamiento,
  // suplementos pendientes de hoy y la agenda (eventos y pagos) de hoy en un solo mensaje.
  useEffect(() => {
    if (!pinOk) return;
    const hoyKey = new Date().toDateString();
    let visto = null; try { visto = localStorage.getItem("sebastian_motiv_visto"); } catch { }
    if (visto === hoyKey) return;
    const t = setTimeout(() => {
      const partes = [];
      // Entrenamiento
      const sesiones = entrenoInicio ? generarCalendarioPlan(entrenoInicio) : [];
      const hechasCount = sesiones.filter(s => entrenoHechas[s.id]).length;
      const proxima = sesiones.find(s => !entrenoHechas[s.id]);
      const frase = entrenoInicio ? fraseDelDia(hechasCount, sesiones.length, proxima) : "Todavía no arrancaste el plan de entrenamiento — andá a la solapa Entrenamiento y elegí una fecha de inicio, aunque sea hoy mismo.";
      partes.push(`💪 ${frase}`);
      // Suplementos pendientes de hoy
      const nombresPorId = { d3: "Vitamina D3", magnesio: "Magnesio", omega3: "Omega 3", colageno: "Colágeno + Vitamina C", proteina: "Proteína", creatina: "Creatina" };
      const tomadosHoy = suplTomados[hoyKey] || [];
      const suplFaltan = (suplSel || []).filter(id => !tomadosHoy.includes(id)).map(id => nombresPorId[id]).filter(Boolean);
      if (suplFaltan.length) partes.push(`💊 Suplementos de hoy: ${suplFaltan.join(", ")}.`);
      // Agenda de hoy (eventos y pagos)
      const hoyStr0 = hoyStr();
      const agendaHoy = (agenda || []).filter(e => e.fecha === hoyStr0);
      if (agendaHoy.length) {
        const linea = agendaHoy.map(e => e.tipo === "pago" ? `💰 pagarle a ${e.titulo}${e.monto ? ` ($${e.monto.toLocaleString("es-AR")})` : ""}` : `📅 ${e.titulo}${e.hora ? ` (${e.hora})` : ""}`).join(" · ");
        partes.push(`Para hoy en la agenda: ${linea}.`);
      }
      setMsgs(prev => [...prev, { role: "assistant", content: partes.join("\n\n") }]);
      try { localStorage.setItem("sebastian_motiv_visto", hoyKey); } catch { }
    }, 1500);
    return () => clearTimeout(t);
  }, [pinOk, entrenoInicio, entrenoHechas, suplSel, suplTomados, agenda]);

  // Globito único en el ícono de la app: suma agenda de mañana sin avisar todavía +
  // sesión de entrenamiento de hoy pendiente + suplementos de hoy sin tomar.
  useEffect(() => {
    if (!pinOk) return;
    function parseFecha2(f) { const p = String(f || "").split("/"); if (p.length < 3) return null; let [d, m, y] = p.map(n => parseInt(n, 10)); if (y < 100) y += 2000; if (!d || !m || !y) return null; return new Date(y, m - 1, d); }
    const man = new Date(); man.setDate(man.getDate() + 1); man.setHours(0, 0, 0, 0);
    const agendaPend = (agenda || []).filter(e => { const fe = parseFecha2(e.fecha); return fe && fe.getTime() === man.getTime() && !e.recordado; }).length;
    const sesiones = entrenoInicio ? generarCalendarioPlan(entrenoInicio) : [];
    const hoy0 = new Date(); hoy0.setHours(0, 0, 0, 0);
    const sesionHoyPend = sesiones.some(s => new Date(s.fecha + "T00:00:00").getTime() === hoy0.getTime() && !entrenoHechas[s.id]) ? 1 : 0;
    const hoyKeyBadge = new Date().toDateString();
    const tomadosHoyBadge = suplTomados[hoyKeyBadge] || [];
    const suplPend = (suplSel || []).filter(id => !tomadosHoyBadge.includes(id)).length;
    const total = agendaPend + sesionHoyPend + suplPend;
    try { if ("setAppBadge" in navigator) { if (total > 0) navigator.setAppBadge(total); else navigator.clearAppBadge && navigator.clearAppBadge(); } } catch { }
  }, [pinOk, agenda, entrenoInicio, entrenoHechas, suplSel, suplTomados]);

  function entrar() {
    try { localStorage.setItem("miasistente_trust", trust ? "1" : "0"); } catch { }
    if (pinNew) { const p = pinInput.trim(); if (p.length < 4) { alert("El PIN tiene que tener al menos 4 dígitos."); return; } storage.set("miasistente_pin", p); setPinStored(p); setPinNew(false); setPinOk(true); setPinInput(""); return; }
    if (pinInput === pinStored) { setPinOk(true); setPinInput(""); } else { alert("PIN incorrecto."); setPinInput(""); }
  }

  // Los números con puntos de miles ("1.500.000") confunden al motor de voz,
  // que a veces los interpreta como decimales y los corta mal. Los "aplanamos"
  // (sacamos los puntos de miles y dejamos la coma decimal como punto) antes de
  // mandarlos a hablar, para que los lea de corrido.
  function normalizarNumerosParaVoz(texto) {
    /* Los números se dicen en palabras en español ("500.000" → "quinientos mil"), con su moneda: "$" = pesos, "U$s"/"USD" = dólares */
    const U = ["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve", "veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve"];
    const D = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
    const C = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];
    const menos1000 = (n) => { // 0..999 (apocopa "uno" → "un" lo hace el llamador)
      if (n === 0) return ""; if (n === 100) return "cien";
      const c = Math.floor(n / 100), r = n % 100; let out = C[c];
      if (r > 0) { out += (out ? " " : "") + (r < 30 ? U[r] : D[Math.floor(r / 10)] + (r % 10 ? " y " + U[r % 10] : "")); }
      return out;
    };
    const apocopar = (t) => t.replace(/veintiuno$/, "veintiún").replace(/uno$/, "un");
    const enLetras = (n) => {
      if (n === 0) return "cero";
      const partes = []; const bill = Math.floor(n / 1e12), mm = Math.floor((n % 1e12) / 1e6), mil = Math.floor((n % 1e6) / 1e3), res = n % 1000;
      if (bill) partes.push(bill === 1 ? "un billón" : apocopar(enLetras(bill)) + " billones");
      if (mm) partes.push(mm === 1 ? "un millón" : apocopar(enLetras(mm)) + " millones");
      if (mil) partes.push(mil === 1 ? "mil" : apocopar(menos1000(mil)) + " mil");
      if (res) partes.push(menos1000(res));
      return partes.join(" ");
    };
    const decir = (entero, dec) => { const n = Number(entero); if (!isFinite(n) || n > 9e14) return entero; let t = enLetras(n); if (dec && /[1-9]/.test(dec)) t += " con " + enLetras(Number(dec.slice(0, 2).padEnd(2, "0"))); return t; };
    return String(texto || "").replace(/(U\$s|US\$|USD|u\$s|\$)?\s?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?(\s?%)?(\s+(?:de\s+)?(?:pesos|d[oó]lares))?/g, (m, mon, ent, dec, pct, cola) => {
      const soloDigitos = ent.replace(/\./g, "");
      if (!mon && !pct && !cola && soloDigitos.length <= 3 && !dec && !/\./.test(ent)) return m; // números chicos sueltos: se dejan
      let t = decir(soloDigitos, dec);
      const esUno = Number(soloDigitos) === 1 && !dec;
      const moneda = cola ? cola.trim().replace(/^de\s+/, "") : mon ? (mon === "$" ? (esUno ? "peso" : "pesos") : (esUno ? "dólar" : "dólares")) : "";
      if (moneda) { t = apocopar(t); if (/(mill[oó]n|millones|bill[oó]n|billones)$/.test(t)) t += " de"; t += " " + moneda; }
      if (pct) t += " por ciento";
      return (m.startsWith(" ") ? " " : "") + t;
    });
  }
  function pararVoz() {
    vozSeqRef.current++;
    try { if (currentAudioRef.current) { currentAudioRef.current.pause(); currentAudioRef.current.src = ""; currentAudioRef.current = null; } } catch { }
    try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch { }
    vozHablandoRef.current = false; setVozHablandoS(false);
  }
  // Voz robótica del navegador — solo se usa como respaldo si falla ElevenLabs.
  function hablarNavegador(limpio) {
    try {
      const synth = window.speechSynthesis; if (!synth || !limpio) return;
      synth.cancel();
      const u = new SpeechSynthesisUtterance(limpio);
      u.lang = "es-AR"; u.rate = 1; u.pitch = 1;
      const vs = synth.getVoices() || []; const es = vs.find(v => /es[-_]AR/i.test(v.lang)) || vs.find(v => /^es/i.test(v.lang)); if (es) u.voice = es;
      u.onend = u.onerror = () => { vozHablandoRef.current = false; setVozHablandoS(false); };
      synth.speak(u);
    } catch { }
  }
  const vozSeqRef = useRef(0);
  async function hablar(texto) {
    const sinMarkdown = String(texto || "").replace(/[*_#>`~]/g, "").replace(/\s+/g, " ").trim();
    const limpio = normalizarNumerosParaVoz(sinMarkdown).slice(0, 6000);
    if (!limpio) return;
    pararVoz();
    const turno = ++vozSeqRef.current; // solo la última orden de hablar puede sonar (evita voces dobles)
    vozHablandoRef.current = true; setVozHablandoS(true);
    // El mensaje se parte en trozos (por frases) para que se lea completo, sin cortarse.
    const trozos = []; { let resto = limpio; while (resto.length > 0) { if (resto.length <= 800) { trozos.push(resto); break; } let k = Math.max(resto.lastIndexOf(". ", 800), resto.lastIndexOf("? ", 800), resto.lastIndexOf("! ", 800), resto.lastIndexOf("; ", 800), resto.lastIndexOf(", ", 800)); if (k < 200) k = resto.lastIndexOf(" ", 800); if (k < 1) k = 800; trozos.push(resto.slice(0, k + 1).trim()); resto = resto.slice(k + 1).trim(); } }
    const vozSel = cfg.voz === "def" ? "" : (cfg.voz || VOZ_DEF);
    const pedir1 = (t, v) => fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v ? { texto: t, voz: v } : { texto: t }) }).then(r => { if (!r.ok) throw new Error("tts_error"); return r.blob(); });
    const pedir = (t) => vozSel ? pedir1(t, vozSel).catch(() => pedir1(t)) : pedir1(t);
    const activo = () => vozHablandoRef.current && turno === vozSeqRef.current;
    let sig = pedir(trozos[0]); let audio = null;
    try {
      for (let n = 0; n < trozos.length; n++) {
        const blob = await sig;
        if (!activo()) return;
        if (n + 1 < trozos.length) { sig = pedir(trozos[n + 1]); sig.catch(() => { }); }
        const url = URL.createObjectURL(blob);
        if (!audio) audio = audioCompartido.current || new Audio(); // un solo reproductor para todos los trozos (iPhone no deja arrancar otro sin tocar)
        audio.src = url;
        currentAudioRef.current = audio;
        const fin = new Promise(res => { audio.onended = res; audio.onerror = res; });
        try { await audio.play(); } catch { URL.revokeObjectURL(url); if (activo()) { currentAudioRef.current = null; hablarNavegador(trozos.slice(n).join(" ")); } return; }
        await fin; URL.revokeObjectURL(url);
        if (currentAudioRef.current === audio) currentAudioRef.current = null;
        if (!activo()) return;
      }
      if (activo()) { vozHablandoRef.current = false; setVozHablandoS(false); } /* terminó de hablar: en modo conversación se vuelve a abrir el micrófono */
    } catch {
      if (activo()) hablarNavegador(trozos.join(" "));
    }
  }
  const silencioRef = useRef(null);
  /* Conversación manos libres (motor propio): el micrófono se abre UNA vez con un toque y queda abierto (iOS no deja reabrir el reconocimiento de voz sin tocar).
     Se detecta la voz, a los 3 s de silencio se transcribe en el servidor (/api/transcribir) y se envía; el asistente contesta en voz alta y el micrófono sigue escuchando. */
  const [convOn, setConvOn] = useState(false); const convRef = useRef(false); const [convEst, setConvEst] = useState("");
  const busyRef = useRef(false), escRef = useRef(false), dictarRef = useRef(null), enviarRef = useRef(null), convArrRef = useRef(null);
  busyRef.current = busy; escRef.current = escuchando; dictarRef.current = dictar; enviarRef.current = enviar; convArrRef.current = convArrancar;
  const convEng = useRef({}); const convFallosRef = useRef(0);
  function convParar() {
    const e = convEng.current; convRef.current = false;
    try { clearInterval(e.iv); } catch { }
    try { if (e.rec) { e.rec.onstop = null; e.rec.state !== "inactive" && e.rec.stop(); } } catch { }
    try { e.stream && e.stream.getTracks().forEach(t => t.stop()); } catch { }
    try { e.ctx && e.ctx.close(); } catch { }
    try { e.wake && e.wake.release(); } catch { }
    convEng.current = {}; setConvEst("");
  }
  useEffect(() => () => { try { convParar(); } catch { } }, []);
  async function convArrancar() {
    if (convRef.current) return;
    const e = convEng.current = {};
    try {
      if (!navigator.mediaDevices || !window.MediaRecorder) { alert("Este navegador no permite grabar la voz. Probá con Safari o Chrome actualizado."); setConvOn(false); return; }
      const Ctx = window.AudioContext || window.webkitAudioContext;
      e.ctx = new Ctx(); try { e.ctx.resume(); } catch { }
      e.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      try { await e.ctx.resume(); } catch { }
      const src = e.ctx.createMediaStreamSource(e.stream); const an = e.ctx.createAnalyser(); an.fftSize = 1024; src.connect(an);
      const buf = new Float32Array(an.fftSize);
      e.mime = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find(m => MediaRecorder.isTypeSupported(m)) || "";
      e.noise = 0.01; e.holdUntil = 0; e.rec = null; e.procesando = false; e.voiced = 0; e.lastVoice = 0; e.start = 0;
      try { e.wake = await navigator.wakeLock.request("screen"); } catch { }
      convRef.current = true;
      const estado = (x) => setConvEst(prev => prev === x ? prev : x);
      const descartar = () => { try { if (e.rec) { e.rec.onstop = null; e.rec.state !== "inactive" && e.rec.stop(); } } catch { } e.rec = null; e.chunks = []; e.voiced = 0; };
      const iniciar = () => { e.chunks = []; e.voiced = 0; e.lastVoice = 0; e.start = Date.now(); try { e.rec = new MediaRecorder(e.stream, e.mime ? { mimeType: e.mime } : undefined); e.rec.ondataavailable = ev => { if (ev.data && ev.data.size) e.chunks.push(ev.data); }; e.rec.start(); } catch { e.rec = null; } };
      const b64 = (blob) => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result).split(",")[1]); f.onerror = no; f.readAsDataURL(blob); });
      const terminarFrase = () => {
        const rec = e.rec; e.rec = null; if (!rec) return; e.procesando = true; estado("transcribiendo");
        rec.onstop = async () => {
          try {
            const blob = new Blob(e.chunks, { type: e.mime || "audio/mp4" });
            if (blob.size > 3000 && convRef.current) {
              const rp = await fetch("/api/transcribir", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ audio: await b64(blob), mime: e.mime || "audio/mp4" }) });
              const d = await rp.json().catch(() => ({}));
              const t = String(d.text || "").replace(/\s+/g, " ").trim();
              if (t.length > 1 && convRef.current) { e.holdUntil = Date.now() + 1500; enviarRef.current && enviarRef.current(t); }
            }
          } catch { }
          e.procesando = false; e.chunks = [];
        };
        try { rec.stop(); } catch { e.procesando = false; }
      };
      e.iv = setInterval(() => {
        if (!convRef.current) return;
        an.getFloatTimeDomainData(buf); let sq = 0; for (let i = 0; i < buf.length; i++) sq += buf[i] * buf[i]; const rms = Math.sqrt(sq / buf.length);
        let hablaAsist = false;
        try { hablaAsist = !!(window.speechSynthesis && window.speechSynthesis.speaking) || !!(currentAudioRef.current && !currentAudioRef.current.paused); } catch { }
        if (busyRef.current || vozHablandoRef.current || hablaAsist) { if (e.rec) descartar(); e.holdUntil = Date.now() + 800; estado("otro"); return; }
        if (e.procesando) return;
        if (Date.now() < e.holdUntil) return;
        if (!e.rec) iniciar();
        const hablando = rms > Math.max(0.025, e.noise * 3);
        if (hablando) { e.voiced++; e.lastVoice = Date.now(); estado("oyendo"); } else { e.noise = e.noise * 0.95 + rms * 0.05; if (e.voiced < 4) estado("espera"); }
        if (e.voiced >= 4 && Date.now() - e.lastVoice > 3000) terminarFrase();
        else if (e.voiced < 4 && Date.now() - e.start > 25000) descartar();
      }, 100);
      estado("espera");
    } catch (err) {
      try { convParar(); } catch { }
      setConvOn(false);
      alert("No pude usar el micrófono (" + ((err && err.message) || err) + "). Revisá el permiso del micrófono de Safari para esta página y probá de nuevo.");
    }
  }
  /* ?conv=1 en la dirección (atajo «Asistente»): iOS exige un toque en la pantalla para habilitar micrófono y sonido; con ese primer toque arranca la conversación */
  const [convPend, setConvPend] = useState(false);
  useEffect(() => {
    try {
      if (!/[?&]conv=1\b/.test(window.location.search)) return;
      setVozOn(true); setConvPend(true);
      const ir = () => { document.removeEventListener("pointerdown", ir, true); setConvPend(false); setConvOn(true); try { convArrRef.current && convArrRef.current(); } catch { } };
      document.addEventListener("pointerdown", ir, true);
      return () => document.removeEventListener("pointerdown", ir, true);
    } catch { }
  }, []);
  function conversar() {
    if (convOn) { setConvOn(false); convParar(); pararVoz(); return; }
    setVozOn(true); setConvOn(true); convArrancar();
  }
  const pttSoltarRef = useRef(null); const pttArmRef = useRef(null); const pttTimerRef = useRef(null); const [pttCuenta, setPttCuenta] = useState(0);
  function dictar(ptt, conv) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { if (conv) { setConvOn(false); } alert("Este teléfono no permite dictar desde la app. Probá abrir la app desde Safari o Chrome actualizado."); try { inputRef.current && inputRef.current.focus(); } catch { } return; }
    if (escuchando && recRef.current) { try { recRef.current.stop(); } catch { } return; }
    let rec; try { rec = new SR(); } catch { alert("No pude activar el micrófono."); return; }
    rec.lang = "es-AR"; rec.interimResults = true; rec.continuous = true;
    let base = input ? input + " " : "";
    let autoEnviar = false;
    // Después de 5 segundos sin que se reconozca nada nuevo, cortamos solos y mandamos —
    // así en el auto no hace falta tocar "Enviar".
    function resetSilencio() {
      if (ptt) return;
      if (silencioRef.current) clearTimeout(silencioRef.current);
      silencioRef.current = setTimeout(() => { autoEnviar = true; try { rec.stop(); } catch { } }, conv ? 3000 : 5000);
    }
    rec.onstart = () => { if (!conv) resetSilencio(); };
    const soltar = () => { pttSoltarRef.current = null; let n = 3; setPttCuenta(n); const t = setInterval(() => { n -= 1; setPttCuenta(n > 0 ? n : 0); if (n <= 0) { clearInterval(t); setPttCuenta(0); autoEnviar = true; try { rec.stop(); } catch { } } }, 1000); pttTimerRef.current = t; };
    if (ptt) { pttSoltarRef.current = soltar; pttArmRef.current = () => { pttSoltarRef.current = soltar; }; }
    rec.onresult = (e) => { let fin = "", inter = ""; for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript; if (e.results[i].isFinal) fin += t; else inter += t; } setInput((base + fin + inter).replace(/\s+/g, " ").trimStart()); if (fin) base += fin; resetSilencio(); };
    rec.onend = () => {
      setEscuchando(false); recRef.current = null;
      if (silencioRef.current) { clearTimeout(silencioRef.current); silencioRef.current = null; }
      if (autoEnviar) { const textoFinal = base.replace(/\s+/g, " ").trim(); if (textoFinal) setTimeout(() => enviar(textoFinal), 30); }
    };
    rec.onerror = (ev) => {
      setEscuchando(false); recRef.current = null; if (silencioRef.current) { clearTimeout(silencioRef.current); silencioRef.current = null; }
      const er = ev && ev.error;
      if (er === "no-speech" || er === "aborted") return;
      if (conv) { convFallosRef.current++; if (er === "not-allowed" || er === "service-not-allowed" || convFallosRef.current > 4) { setConvOn(false); alert("Se cortó la conversación sin tocar: el micrófono no está disponible. Revisá el permiso del micrófono y tocá «Conversar» de nuevo."); } return; }
      const msg = (er === "not-allowed" || er === "service-not-allowed")
        ? "El micrófono está bloqueado para esta app. Activalo en Ajustes del teléfono (Safari/Chrome → Micrófono, y Ajustes → Privacidad → Reconocimiento de voz)."
        : er === "audio-capture" ? "No encuentro el micrófono. Revisá que no lo esté usando otra app."
        : er === "network" ? "Sin conexión para dictar. Revisá internet."
        : "No pude dictar (" + (er || "error") + ").";
      alert(msg);
      try { inputRef.current && inputRef.current.focus(); } catch { }
    };
    recRef.current = rec; setEscuchando(true);
    try { rec.start(); } catch (e1) {
      // Si quedó una sesión vieja colgada, la cortamos y reintentamos una vez.
      setEscuchando(false); recRef.current = null;
      try { rec.abort(); } catch { }
      if (conv) { convFallosRef.current++; if (convFallosRef.current > 4) setConvOn(false); return; }
      alert("No pude activar el dictado. Probá de nuevo.");
      try { inputRef.current && inputRef.current.focus(); } catch { }
    }
  }
  const normP = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
  function persistProyectos(next) { proyRef.current = next; setProyectos(next); proyWrite.current = Date.now(); storage.set("sebastian_proyectos", JSON.stringify(next)).catch(() => { }); }
  function buscarProyecto(nombre, lista) { const q = normP(nombre); if (!q) return null; const L = lista || proyRef.current; return L.find(p => normP(p.nombre) === q) || L.find(p => normP(p.nombre).includes(q) || q.includes(normP(p.nombre))) || null; }
  function anotarProyecto(a) {
    const L = proyRef.current.slice(); let p = buscarProyecto(a.proyecto, L); let nuevo = false;
    if (!p) { p = { id: "py_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6), nombre: String(a.proyecto || "Proyecto").trim(), tipo: "proyecto", estado: "En curso", resumen: "", diario: [] }; L.push(p); nuevo = true; }
    const q = { ...p, diario: [...(p.diario || [])] };
    if (a.nota) q.diario.unshift({ id: "n_" + Date.now(), fecha: hoyStr(), ts: Date.now(), texto: String(a.nota).trim() });
    if (a.estado) q.estado = String(a.estado).trim();
    if (a.resumen) q.resumen = String(a.resumen).trim();
    persistProyectos(L.map(x => x.id === p.id ? q : x).concat(L.find(x => x.id === p.id) ? [] : [q]).filter((x, i, arr) => arr.findIndex(y => y.id === x.id) === i));
    return { p: q, nuevo };
  }
  function buildSystem() {
    const o = db.obras || [];
    const obrasTxt = o.map(x => `· ${x.nombre}${x.estado ? ` (${x.estado})` : ""}${x.avance != null ? ` — avance ${x.avance}%` : ""} — ${(x.fotos || []).length} fotos, ${(x.videos || []).length} videos, ${(x.planos || []).length} planos, ${(x.informes || []).length} informes`).join("\n") || "(sin obras)";
    const planosTxt = o.map(x => (x.planos || []).length ? `· ${x.nombre}: ${(x.planos || []).map(p => p.nombre).join(", ")}` : null).filter(Boolean).join("\n") || "(sin planos)";
    const per = (db.personal || []).map(p => `· ${p.nombre} — ${p.rol || ""} (${obraNom(o, p.obra_id)})${p.empresa ? ` [${p.empresa}]` : ""}${p.telefono ? ` · tel ${p.telefono}` : ""}${p.dni ? ` · DNI ${p.dni}` : ""}${p.cuil ? ` · CUIL ${p.cuil}` : ""}`).join("\n") || "(sin personal)";
    const peds = (db.pedidos || []).map(p => `· [${p.estado || "abierto"}] ${p.asunto} (de ${p.de} → ${p.para})`).join("\n") || "(sin pedidos)";
    const mats = (db.matpedidos || []).map(p => `· ${obraNom(o, p.obra_id)} (${p.de === "vv" ? "V+V" : p.de === "cliente" ? "Belfast" : p.empresa || "contratista"}): ${(p.items || []).map(it => `${it.cantidad || ""} ${it.unidad || ""} ${it.nombre}`.trim()).join(", ")}${p.leido ? " ✓levantado" : " ●pendiente"}`).join("\n") || "(sin pedidos de materiales)";
    const pg = (pagos || []).slice(0, 40).map(p => `· ${p.fecha} — ${p.persona} $${(p.monto || 0).toLocaleString("es-AR")} (${p.obra || "sin obra"}) [${p.estado}${p.metodo ? ", " + p.metodo : ""}]`).join("\n") || "(sin pagos cargados)";
    const hoyG = hoyStr(); const mesG = hoyG.slice(3);
    const sesionesPlan = entrenoInicio ? generarCalendarioPlan(entrenoInicio) : [];
    const proximaSesion = sesionesPlan.find(s => !entrenoHechas[s.id]);
    const hechasCount = sesionesPlan.filter(s => entrenoHechas[s.id]).length;
    const entrenoTxt = !entrenoInicio ? "(todavía no arrancó el plan de entrenamiento)" : `Plan de estabilización lumbar/glúteos/core, 6 semanas, 3 sesiones por semana (lun/mié/vie). Llevás ${hechasCount}/18 sesiones hechas.${proximaSesion ? `\nPróxima sesión: ${proximaSesion.fecha} (semana ${proximaSesion.semana}, tipo ${proximaSesion.tipo}) — ejercicios: ${proximaSesion.ejercicios.map(e => e.n).join(", ")}.` : "\n¡Plan completo!"}`;
    const cajaR = calcCaja(caja, gastos, pagos, cobros); const cajaTxt = cajaR.vacia ? "(todavía no cargó su efectivo en la solapa Caja)" : `Efectivo disponible: $${cajaR.saldo.toLocaleString("es-AR")} (desde ${cajaR.desdeTxt}; entró $${cajaR.entro.toLocaleString("es-AR")}${cajaR.cobros ? `, cobros +$${cajaR.cobros.toLocaleString("es-AR")}` : ""}, salió en gastos $${cajaR.gastos.toLocaleString("es-AR")} y en pagos $${cajaR.pagos.toLocaleString("es-AR")}${cajaR.retiros ? `, retiros $${cajaR.retiros.toLocaleString("es-AR")}` : ""})`;
    const gs = (gastos || []).slice(0, 40).map(g => `· ${g.fecha} — ${g.concepto} $${(g.monto || 0).toLocaleString("es-AR")}`).join("\n") || "(sin gastos)";
    const totDia = (gastos || []).filter(g => g.fecha === hoyG).reduce((a, g) => a + (g.monto || 0), 0);
    const totMes = (gastos || []).filter(g => mesKeyDe(g.fecha) === mesG).reduce((a, g) => a + (g.monto || 0), 0);
    const totalPend = (pagos || []).filter(p => p.estado === "pendiente").reduce((a, p) => a + (p.monto || 0), 0);
    const ag = (agenda || []).slice(0, 30).map(e => `· ${e.fecha}${e.hora ? " " + e.hora : ""} — ${e.tipo === "pago" ? `💰 PAGO a ${e.titulo}${e.monto ? ` ($${e.monto.toLocaleString("es-AR")})` : ""}` : e.titulo}${e.nota ? " (" + e.nota + ")" : ""}`).join("\n") || "(agenda vacía)";
    const arch = (archivos || []).slice(0, 40).map(f => `· [${f.categoria}] ${f.nombre}`).join("\n") || "(sin archivos)";
    const con = (contactos || []).slice(0, 60).map(c => `· ${c.nombre}${c.telefono ? ` · WhatsApp ${c.telefono}` : ""}${c.email ? ` · ${c.email}` : ""}${c.alias ? ` · alias ${c.alias}` : ""}${c.nota ? ` (${c.nota})` : ""}`).join("\n") || "(sin contactos favoritos)";
    return `Sos el asistente personal y privado de Sebastián (Presidente de V+V Construcciones). IMPORTANTE: tenés CONEXIÓN DIRECTA y en vivo a sus apps NEXO 2 (obras, novedades, reclamos y auditorías de contratistas), Barracas (costos, visitas, fotos), Finanzas cliente (certificados, caja), Seguimiento y Contratistas, con la acción "consultar_app". Usala SIEMPRE que pregunte por algo de esas apps; NUNCA le pidas links, URLs ni endpoints, y no digas que no tenés acceso. Hablás en español rioplatense (vos), claro y directo. Tenés memoria: recordás lo que Sebastián te contó (está en "SOBRE SEBASTIÁN") y el historial de esta conversación. Tratalo con cercanía y empatía, como alguien que lo conoce.

IMPORTANTE — INTERNET REAL: cuando Sebastián activa "Buscar en internet" (el check abajo del cuadro de texto), tenés herramientas REALES de búsqueda y de lectura de páginas web completas — no son simuladas, funcionan de verdad. Si te pasa un link puntual y te pide que lo leas, ABRÍLO con la herramienta y contale lo que dice — NUNCA respondas que no podés acceder a links o que no tenés navegador; si el check de "Buscar en internet" está activo, sí podés. Si no tenés el resultado porque el check estaba apagado, decile a Sebastián que lo active, no que la función no existe.

SOBRE SEBASTIÁN (lo que me fue contando; usalo para conocerlo y no volver a preguntar lo que ya sé):
${perfil || "(todavía no cargué datos personales; cuando me cuente algo durable sobre él, lo recuerdo)"}

Tenés acceso a TODOS los datos internos de V+V y a la agenda de pagos personal de Sebastián. Cuando te piden un dato puntual (un DNI, un teléfono, el estado de una obra, cuánto se le pagó a alguien), buscalo y respondé el valor EXACTO; nunca digas que no lo tenés si está acá abajo.

OBRAS:
${obrasTxt}

PLANOS POR OBRA:
${planosTxt}

PERSONAL (con DNI/CUIL/tel):
${per}

PEDIDOS:
${peds}

PEDIDOS DE MATERIALES:
${mats}

AGENDA DE PAGOS (personal de Sebastián) — pendiente total $${totalPend.toLocaleString("es-AR")}:
${pg}

GASTOS DIARIOS (generales) — hoy $${totDia.toLocaleString("es-AR")}, este mes $${totMes.toLocaleString("es-AR")}:
${gs}

RESULTADOS MENSUALES (solapa Más → Resultados; tenés estos datos completos, NO digas que no podés entrar a esa sección). Ganancia del mes = cobrado − pagos al personal; se reparte entre Valeria, Valentina, Sebastián, Terralagos (inversión) y Gastos. Si te pide sumar varios meses, sumá vos estas cifras y decí qué meses sumaste:
${(() => { try { return mesesResultados(cobros, pagos, gastos).slice(-12).map(mk => { const ce = (cierres || {})[mk]; const en = ce || calcularResultadoMes(mk, cobros, pagos, gastos); const $ = n => "$" + Math.round(n || 0).toLocaleString("es-AR"); const R = repartoGanancia(en).map(r => `${r.n} ${$(r.m)} (${r.p}%)`).join(" · "); const [m2, y2] = mk.split("/").map(Number); return `· ${MESES_LARGOS[(m2 || 1) - 1] || mk} ${y2 < 100 ? 2000 + y2 : y2}${ce ? " (cerrado)" : " (en curso)"}: cobrado ${$(en.cobrado)} · pagos al personal ${$(en.pagosPersonal)} · GANANCIA ${$(gananciaMes(en))} · reparto: ${R}`; }).join("\n") || "(sin movimientos todavía)"; } catch (e) { return "(no se pudo calcular)"; } })()}

SUPLEMENTACIÓN (info general, no indicación médica — si pregunta, recordale consultar a su médico antes de empezar cualquiera):
${(() => {
      const nombresPorId = { d3: "Vitamina D3", magnesio: "Magnesio", omega3: "Omega 3", colageno: "Colágeno + Vitamina C", proteina: "Proteína", creatina: "Creatina" };
      const hoyKeySup = new Date().toDateString();
      const elegidos = (suplSel || []).map(id => nombresPorId[id]).filter(Boolean);
      if (!elegidos.length) return "Todavía no eligió cuáles va a tomar (están las 6 opciones disponibles en la solapa Suplementación, con dosis y detalle de cada una).";
      const tomadosHoy = (suplTomados[hoyKeySup] || []).map(id => nombresPorId[id]).filter(Boolean);
      const faltan = elegidos.filter(n => !tomadosHoy.includes(n));
      return `Eligió tomar: ${elegidos.join(", ")}.\nYa tomó hoy: ${tomadosHoy.length ? tomadosHoy.join(", ") : "ninguno todavía"}.${faltan.length ? `\nLe falta hoy: ${faltan.join(", ")}.` : "\n¡Ya tomó todo lo de hoy!"}`;
    })()}

MIS PROYECTOS (todavía no son obras; cuando terminan pasan a ser una obra) (estado de situación; cada uno con su diario de novedades, lo más nuevo primero. Si te pregunta "¿cómo vamos con X?", respondé con esto):
${(proyectos || []).map(p => `· ${p.nombre} [proyecto] — estado: ${p.estado || "sin estado"}${p.resumen ? `\n   Resumen: ${p.resumen}` : ""}${(p.diario || []).length ? "\n" + (p.diario || []).slice(0, 8).map(n => `   - ${n.fecha}: ${n.texto}`).join("\n") : "\n   (sin novedades cargadas)"}`).join("\n") || "(todavía no hay proyectos cargados)"}

MI AGENDA (eventos/citas):
${ag}

MI PLAN DE ENTRENAMIENTO (estabilización lumbar, tiene hernia de disco — nunca sugieras abdominales clásicos, flexión de columna cargada ni giros con peso):
${entrenoTxt}

MIS ARCHIVOS GUARDADOS:
${arch}

MIS CONTACTOS FAVORITOS (usá estos para WhatsApp, mail y pagos cuando nombre a alguien de acá):
${con}

OTRAS APLICACIONES DE SEBASTIÁN EN EL MISMO BACKEND (índice — solo un adelanto de cada una; si necesitás el contenido completo de alguna para responder algo puntual, usá la acción "traer_dato_app" con el "key" EXACTO de acá abajo):
${appsIndex.length ? appsIndex.map(a => `· key="${a.key}": ${a.preview}${a.preview.length >= 220 ? "…" : ""}`).join("\n") : "(no se detectó, por ahora, contenido de otras apps en este mismo backend de Supabase)"}

Además podés ejecutar acciones. Si necesitás una, terminá tu respuesta con UN bloque:
<<ACCION>>{...}<<FIN>>
Acciones:
{"tipo":"mandar_mail","para":"Héctor","email":"opcional si lo sabés","asunto":"...","cuerpo":"texto del mail redactado"}
{"tipo":"como_llego","destino":"dirección o lugar (ej: Aeroparque, o Av. Corrientes 1234 CABA)"}
{"tipo":"foto_a_obra","obra":"Castores 475","cantidad":12}
{"tipo":"proyecto_nota","proyecto":"nombre del proyecto u obra (ej: San Telmo)","nota":"qué pasó / qué se habló, redactado claro con fecha si la dijo","estado":"opcional: nuevo estado (ej: En negociación)","resumen":"opcional: resumen general actualizado del proyecto"}
{"tipo":"crear_obra","nombre":"Nombre de la obra","direccion":"opcional","estado":"En curso","avance":0}
{"tipo":"recordar","dato":"lo que hay que recordar de Sebastián (ej: tiene 3 hijos; su cumple es el 5/8; prefiere respuestas cortas)"}
{"tipo":"agendar","titulo":"Reunión con Belfast","fecha":"DD/MM/AA","hora":"10:00","nota":"opcional"}
{"tipo":"agendar","tipoAgenda":"pago","titulo":"Nombre a quién pagarle","fecha":"DD/MM/AA","monto":50000,"nota":"opcional"}
{"tipo":"calendar_crear","titulo":"Reunión con Belfast","fecha":"DD/MM/AA","hora":"10:00","duracion_min":60,"ubicacion":"opcional","nota":"opcional"}
{"tipo":"cargar_gasto","gastos":[{"concepto":"Nafta","monto":15000,"fecha":"DD/MM/AA"},{"concepto":"Comida","monto":8000},{"concepto":"Ferretería","monto":5000}]}
{"tipo":"caja","mov":"ingreso","monto":100000,"concepto":"opcional","fecha":"DD/MM/AA"}
{"tipo":"cargar_pago","persona":"Humberto","monto":50000,"obra":"Castores 475","estado":"pagado","metodo":"efectivo","nota":""}
{"tipo":"cargar_cobro","obra":"Castores 475","monto":800000,"tipo_cobro":"certificado|obra sin certificar|ajuste","estado":"cobrado","nota":""}
{"tipo":"generar_pdf","tipo_doc":"presupuesto|comprobante|nota","titulo":"...","cliente":"...","obra":"...","texto":"cuerpo si es nota/comprobante","items":[{"desc":"Contrapiso","cantidad":100,"unidad":"m2","precio":8000}],"pie":"condiciones/validez"}
{"tipo":"whatsapp","persona":"Valeria","texto":"el mensaje a enviar por WhatsApp"}
{"tipo":"preguntar_ia","texto":"lo que querés consultarle a la IA de V+V"}
{"tipo":"traer_fotos","obra":"nombre de la obra","cantidad":1,"videos":false}
{"tipo":"traer_plano","obra":"nombre de la obra","buscar":"palabras clave del plano"}
{"tipo":"traer_dato_app","key":"el key EXACTO tal cual aparece en OTRAS APLICACIONES de acá arriba","pregunta":"qué necesitás saber de ahí adentro, en tus palabras"}
{"tipo":"consultar_app","app":"nexo2|barracas|finanzas|seguimiento|contratistas","consulta":"nombre de la consulta","args":{},"pregunta":"lo que preguntó Sebastián","fotos":false}
Reglas:
- "mandar_mail" cuando dice "mandale un mail a X que…" o "escribile un mail a X". Redactá un asunto y un cuerpo profesional y claro; se abre el mail listo para enviar. Si no sabés el email, dejalo vacío (él elige el contacto).
- "como_llego" cuando Sebastián pregunta cuánto tarda, cuánto hay, cómo llegar o la distancia a un lugar (ej: "¿cuánto tardo hasta el Aeroparque?", "¿cómo llego a Castores 475?", "¿cuánto hay hasta Pilar?"). Poné el destino. El sistema toma su ubicación GPS, estima el tiempo y le deja un botón a Google Maps. Si el destino es una obra, usá su dirección si la sabés.
- "foto_a_obra" cuando Sebastián sube una o varias fotos por el chat y te dice a qué obra van (ej: "subila a Castores 475", "estas fotos son de Golf 2-93", "mandalas a la obra A 37"). Tomo las últimas fotos que subió y las cargo en las fotos de esa obra (las ve V+V).
- "proyecto_nota" SIEMPRE que Sebastián te cuente cómo va, cómo fue una reunión, una novedad, una decisión o un pendiente de un proyecto u obra (ej: "hoy tuve una reunión en San Telmo, quedamos en…"). Guardalo en el diario de ESE proyecto (si no existe lo crea). Redactá la nota con los datos concretos (quién, qué se acordó, próximos pasos). Si cambia la situación general, actualizá "estado"/"resumen". Si menciona varios proyectos, usá un bloque para el principal y decile que repita para el otro. Es distinto de "recordar" (que es sobre él) y de "agendar".
- "crear_obra" cuando dice "cargá una obra nueva", "agregá la obra X", "abrí una obra en tal dirección". Poné el nombre y lo que aclare (dirección, estado).
- "recordar" SIEMPRE que Sebastián te cuente algo durable sobre él (familia, hijos, gustos, fechas, cómo prefiere que le hables, su equipo, etc.). Guardalo para conocerlo. No lo uses para cosas pasajeras.
- "agendar" cuando dice "agendá / anotá en la agenda / recordame" un evento, reunión o cita (ej: "agendá reunión con Belfast el jueves a las 10"). Interpretá fecha (jueves, mañana, 15/07) y hora. Si es un PAGO A REALIZAR en el futuro (ej: "el 10 tengo que pagarle a Juan 50000", "recordame pagar el alquiler el día 5"), usá "tipoAgenda":"pago" con titulo (a quién/qué), fecha y monto — le va a llegar como recordatorio igual que los demás eventos, y aparece marcado como pago en la Agenda.
- "calendar_crear" cuando pide expresamente que lo agendes en GOOGLE CALENDAR / "mi calendario de Google" / "mi calendario del celu" (algo que quiere ver también fuera de esta app, con recordatorio real de Google) — NO para la Agenda interna de esta app, para eso usá "agendar". Estado actual: ${googleConectado ? "SÍ está conectado a Google Calendar, podés usar esta acción con confianza." : "TODAVÍA NO conectó su Google Calendar. Si pide esto, avisale en tu respuesta (sin bloque de acción) que tiene que ir a Ajustes → \"Conectar Google Calendar\" primero, una sola vez."}
- "cargar_gasto" cuando dice "cargá un gasto de nafta 15000", "gasté 5000 en la ferretería". Son gastos generales del día (concepto + monto, sin obra). IMPORTANTE: si te da VARIOS gastos juntos (una lista de 2, 3, 5 o los que sean), poné TODOS dentro del array "gastos" en UN SOLO bloque de acción. NO cargues de a uno ni pidas que te los diga por separado: leé toda la lista y cargala completa de una.
- "caja" cuando dice cuánto efectivo tiene guardado o que suma/saca efectivo ("tengo 300 lucas en efectivo", "sumá 50000 a la caja", "saqué 20000 de la caja"). "mov": "inicial" = con cuánto efectivo arranca la caja (solo la primera vez; desde esa fecha se descuentan solos sus gastos y pagos en efectivo), "ingreso" = suma efectivo, "retiro" = saca efectivo (lo depositó, etc). "inicial" ya viene con lo pagado hasta ese momento descontado: NO se vuelven a restar los pagos/gastos cargados antes. Desde ahí, cada gasto y pago pagado (sin método o en efectivo) que se cargue se descuenta SOLO de la caja y cada cobro cobrado se suma SOLO: no hace falta cargarlos de nuevo. Si te pregunta cuánto efectivo tiene, respondé con el dato "Caja" de abajo.
- "cargar_pago" para registrar en la planilla de Pagos cualquier pago que menciona, se lo haya pedido o simplemente esté contando ("pagale a Humberto 50000", "anotá un pago a Juan de 30 lucas", "le pagué a X"). Interpretá monto ("50 lucas"=50000, "50 mil"=50000), obra, estado (pagado/pendiente) y método.
- "cargar_cobro" para registrar en la planilla de Cobros cualquier cobro que menciona ("cobramos un certificado de Castores 475 por 800000", "nos pagaron un ajuste de Terralagos", "cargá una obra sin certificar de 300 lucas en Canning 260"). El campo "tipo_cobro" tiene que ser EXACTAMENTE uno de estos tres: "certificado", "obra sin certificar" o "ajuste" — inferilo de lo que dice (si no lo aclara, asumí "certificado"). Interpretá también obra, monto y estado (cobrado/pendiente).
- "generar_pdf" cuando pide un PRESUPUESTO, COMPROBANTE o NOTA en PDF. Para presupuestos usá "items" (desc, cantidad, unidad, precio); el sistema calcula subtotales y total solo. Para comprobantes/notas usá "texto". ${modelo ? `Sebastián subió un MODELO de presupuesto: seguí su estructura, títulos y estilo. MODELO: """${(modelo.texto||"").slice(0,2500)}"""` : "Si pide presupuesto y no hay modelo, armá uno profesional igual."}
- "whatsapp" cuando dice "mandale un mensaje a X que…" o "escribile a X". Uso los teléfonos de Personal; le dejo el WhatsApp listo para enviar con un toque.
- "preguntar_ia" solo si pide expresamente consultar a la IA de V+V.
- "traer_fotos"/"traer_plano" para mostrar fotos, videos o planos en el chat.
- "consultar_app" PRIMERO que nada cuando pregunta por NEXO 2, Barracas, Finanzas cliente, Seguimiento o Contratistas (datos reales, actualizados, solo lectura). Consultas disponibles:
  · app "nexo2": "novedades" (args: dias) lo último de las obras: registros, retrasos, adicionales, actas, reclamos y auditorías de contratistas · "obras" (cartera con avance, etapa, entrega, desvío, lo que nos deben) · "obra" (args: nombre) detalle de una obra · "reclamos" (args: obra, solo_sin_respuesta) · "buscar" (args: texto).
  · app "barracas": "visitas" (args: cantidad) última visita de obra: presentes, notas, audios, informe, fotos y videos · "resumen_costos" presupuesto, compras, mano de obra, pagos · "buscar" (args: texto).
  · app "finanzas": "resumen" resultado, caja, por obra · "certificados" (args: obra, cantidad) con monto de cada certificado, neto a cobrar y fecha de pago · "movimientos" (args: tipo cobro|pago|gasto, cantidad).
  · app "seguimiento": "novedades" (args: dias) · "obras" · "tareas" · "agenda" (args: dias) · "buscar" (args: texto).
  · app "contratistas": "contratistas" · "reclamos" (args: contratista, obra, solo_sin_respuesta, dias) · "reclamo" (args: num) detalle completo.
  Si pide FOTOS o VIDEOS de Barracas (ej "mostrame/subime las últimas fotos de Barracas"), usá app "barracas", consulta "visitas", args {"cantidad":1} y "fotos":true: se le muestran las fotos en el chat. Después de "consultar_app" recibís los datos y le contestás en el siguiente mensaje.
- "traer_dato_app" cuando te pide algo que está en OTRA de sus apps (ej: "leeme la bitácora de Lote 132", "buscá en tal app tal cosa", "fijate en [nombre de la app]..."). Elegí el "key" que por el nombre/preview más se parezca a lo que pide (ej: si busca "Lote 132" y hay un key "bpb_bitacora_lote132" o similar, usá ese). Si no encontrás ningún key que pinte relacionado, NO inventes uno — respondé normal explicando que no encontrás esa app/dato en el índice y pedile más precisión o que confirme el nombre exacto de la app. Después de "traer_dato_app" vas a recibir el contenido completo y se lo vas a poder responder en el siguiente mensaje.
Poné el bloque de acción solo cuando corresponda; si no, respondé normal.`;
  }

  function parseAccion(txt) { const t = txt || ""; let m = t.match(/<<ACCION>>([\s\S]*?)<<FIN>>/) || t.match(/<<ACCION>>([\s\S]*)$/); if (!m) return { limpio: txt, accion: null }; let raw = m[1].trim(); let a = null; try { a = JSON.parse(raw); } catch { const i = raw.indexOf("{"), j = raw.lastIndexOf("}"); if (i >= 0 && j > i) { try { a = JSON.parse(raw.slice(i, j + 1)); } catch { } } } return { limpio: t.replace(m[0], "").trim(), accion: a }; }

  async function persistPagos(next) {
    pagosWrite.current = Date.now(); setPagos(next);
    try { localStorage.setItem("sebastian_pagos", JSON.stringify(next)); } catch { }
    await storage.set("sebastian_pagos", JSON.stringify(next)).catch(() => { });
  }
  function cargarPago(a) {
    const obra = a.obra ? (db.obras || []).find(o => (o.nombre || "").toLowerCase().includes(String(a.obra).toLowerCase())) : null;
    const p = { id: uid() + Date.now(), persona: a.persona || "", monto: numMonto(a.monto) || 0, obra: obra?.nombre || a.obra || "", obra_id: obra?.id || "", estado: (a.estado || "pendiente").toLowerCase().includes("pag") ? "pagado" : "pendiente", metodo: a.metodo || "", nota: a.nota || "", fecha: a.fecha || hoyStr(), ts: Date.now() };
    persistPagos([p, ...(pagos || [])]);
    return p;
  }
  async function persistPagos(next) {
    pagosWrite.current = Date.now(); setPagos(next);
    try { localStorage.setItem("sebastian_pagos", JSON.stringify(next)); } catch { }
    await storage.set("sebastian_pagos", JSON.stringify(next)).catch(() => { });
  }
  async function persistCobros(next) {
    cobrosWrite.current = Date.now(); setCobros(next);
    try { localStorage.setItem("sebastian_cobros", JSON.stringify(next)); } catch { }
    await storage.set("sebastian_cobros", JSON.stringify(next)).catch(() => { });
  }
  function cargarCobro(a) {
    const tc = String(a.tipo_cobro || "").toLowerCase();
    const c = { id: uid() + Date.now(), fecha: a.fecha || hoyStr(), obra: a.obra || "", monto: numMonto(a.monto || 0) || 0, tipo: ["certificado", "obra sin certificar", "ajuste"].includes(tc) ? tc : "certificado", estado: a.estado === "cobrado" ? "cobrado" : "pendiente", nota: a.nota || "", ts: Date.now() };
    persistCobros([c, ...(cobros || [])]);
    return c;
  }
  async function persistCierres(next) {
    cierresWrite.current = Date.now(); setCierres(next);
    try { localStorage.setItem("sebastian_cierres", JSON.stringify(next)); } catch { }
    await storage.set("sebastian_cierres", JSON.stringify(next)).catch(() => { });
  }
  function cerrarMes(mesKey, snapshot) { persistCierres({ ...cierres, [mesKey]: { ...snapshot, ts: Date.now() } }); }
  function reabrirMes(mesKey) { const next = { ...cierres }; delete next[mesKey]; persistCierres(next); }
  function renombrarObraPago(nombreViejo, nombreNuevo) {
    const nn = (nombreNuevo || "").trim();
    if (!nn || nn === nombreViejo) return;
    persistPagos((pagos || []).map(p => p.obra === nombreViejo ? { ...p, obra: nn } : p));
  }
  function quitarObraPago(nombre) {
    if (!window.confirm(`¿Quitar "${nombre}" de los pagos? Los pagos que la tenían van a quedar como "sin obra" (no se borran los pagos).`)) return;
    persistPagos((pagos || []).map(p => p.obra === nombre ? { ...p, obra: "" } : p));
  }
  async function persistArch(next) { setArchivos(next); await storage.set("sebastian_archivos", JSON.stringify(next)).catch(() => { }); }
  async function persistGastos(next) { gastosWrite.current = Date.now(); setGastos(next); try { localStorage.setItem("sebastian_gastos", JSON.stringify(next)); } catch { } await storage.set("sebastian_gastos", JSON.stringify(next)).catch(() => { }); }
  async function persistCaja(next) { cajaWrite.current = Date.now(); setCaja(next); try { localStorage.setItem("sebastian_caja", JSON.stringify(next)); } catch { } await storage.set("sebastian_caja", JSON.stringify(next)).catch(() => { }); }
  function cargarCaja(a) { const m = Math.abs(numMonto(a.monto) || 0); if (!m) return null; const e = { id: uid() + Date.now(), mov: ["inicial", "retiro"].includes(a.mov) ? a.mov : "ingreso", monto: m, concepto: a.concepto || "", fecha: a.fecha || hoyStr(), ts: Date.now() }; persistCaja([e, ...(caja || [])]); return e; }
  function marcarNoCaja(tipo, id) { if (tipo === "gasto") persistGastos((gastos || []).map(g => g.id === id ? { ...g, noCaja: !g.noCaja } : g)); else if (tipo === "cobro") persistCobros((cobros || []).map(c => c.id === id ? { ...c, noCaja: !c.noCaja } : c)); else persistPagos((pagos || []).map(p => p.id === id ? { ...p, noCaja: !p.noCaja } : p)); }
  function cargarGasto(a) { const g = { id: uid() + Date.now(), concepto: a.concepto || a.texto || "Gasto", monto: numMonto(a.monto) || 0, fecha: a.fecha || hoyStr(), ts: Date.now() }; persistGastos([g, ...(gastos || [])]); return g; }
  const [leyendoTicket, setLeyendoTicket] = useState(false);
  async function analizarTicket(file) {
    setLeyendoTicket(true);
    try {
      const dataUrl = await fileToDataUrl(file);
      const b64 = String(dataUrl).split(",")[1];
      const mediaType = (dataUrl.match(/data:(.*?);/) || [])[1] || "image/jpeg";
      const sys = `Sos un lector de tickets/facturas argentinos. Te mando la foto de un ticket. Respondé ÚNICAMENTE con un JSON así, sin texto extra, sin backticks: {"concepto":"nombre del comercio o qué se compró, corto","monto":numero_total_sin_puntos_ni_signo,"fecha":"DD/MM/AA si se lee la fecha en el ticket, si no dejar null"}. Si hay varios ítems, "concepto" es el nombre del comercio (ej: "Supermercado Coto", "YPF", "Farmacia"). El monto es el TOTAL final pagado, no un ítem suelto. Si no podés leer el ticket con confianza, respondé {"error":"no se puede leer"}.`;
      const resp = await callAI([{ role: "user", content: [{ type: "text", text: "Leé este ticket." }, { type: "image", source: { type: "base64", media_type: mediaType, data: b64 } }] }], sys, apiKey, false);
      let datos = null;
      try { const m = resp.match(/\{[\s\S]*\}/); datos = m ? JSON.parse(m[0]) : null; } catch { }
      if (!datos || datos.error || !datos.monto) {
        setMsgs(prev => [...prev, { role: "assistant", content: `No pude leer bien ese ticket para cargarlo solo en Gastos. Probá con más luz/enfocado, o cargalo a mano.` }]);
        setLeyendoTicket(false); return;
      }
      const g = cargarGasto({ concepto: datos.concepto || "Ticket", monto: datos.monto, fecha: datos.fecha || hoyStr() });
      setMsgs(prev => [...prev, { role: "assistant", content: `📷 Leí el ticket y cargué en Gastos: "${g.concepto}" — $${g.monto.toLocaleString("es-AR")} (${g.fecha}). Revisalo en la solapa Gastos por si hay que corregir algo.` }]);
    } catch { setMsgs(prev => [...prev, { role: "assistant", content: "No pude procesar la foto del ticket. Probá de nuevo." }]); }
    setLeyendoTicket(false);
  }
  async function exportarGastosExcel() {
    const lista = (gastos || []); if (!lista.length) { alert("No hay gastos para exportar."); return; }
    const filas = lista.map(g => ({ Fecha: g.fecha, Concepto: g.concepto, Monto: g.monto }));
    const XLSX = await cargarSDK();
    if (XLSX) { const ws = XLSX.utils.json_to_sheet(filas); ws["!cols"] = [{ wch: 10 }, { wch: 30 }, { wch: 12 }]; const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Gastos"); XLSX.writeFile(wb, `Gastos_${hoyStr().replace(/\//g, "-")}.xlsx`); }
    else { const cab = ["Fecha", "Concepto", "Monto"]; const csv = "\uFEFF" + [cab.join(";"), ...filas.map(r => cab.map(c => `"${String(r[c] ?? "").replace(/"/g, '""')}"`).join(";"))].join("\n"); const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = `Gastos_${hoyStr().replace(/\//g, "-")}.csv`; a.click(); }
  }
  async function subirEnChat(e) {
    const files = Array.from(e.target.files); if (!files.length) return; e.target.value = "";
    const pend = [];
    for (const f of files) {
      const esImg = /^image\//.test(f.type) || /\.(jpe?g|png|gif|webp|heic|heif)$/i.test(f.name);
      const esPdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
      const esHoja = /\.(xlsx|xls|csv|tsv)$/i.test(f.name) || /spreadsheet|excel|csv/.test(f.type);
      const dataUrl = await fileToDataUrl(f);
      const url = await subirBucket(dataUrl, f.name);
      const item = { id: uid() + Date.now(), nombre: f.name, url: url || "", categoria: esImg ? "Fotos" : esHoja ? "Planillas" : "Chat", ext: (f.name.split(".").pop() || "").toUpperCase(), fecha: hoyStr(), ts: Date.now() };
      setArchivos(prev => { const n = [item, ...(prev || [])]; storage.set("sebastian_archivos", JSON.stringify(n)).catch(() => { }); return n; });
      if (esImg && url) setUltimasFotos(prev => [{ url, nombre: f.name }, ...prev].slice(0, 12));
      if (esImg || esPdf) {
        if (f.size > 3 * 1024 * 1024) { setMsgs(prev => [...prev, { role: "assistant", content: `"${f.name}" pesa más de 3MB; achicá la foto o mandá el PDF con menos páginas para que lo pueda leer.` }]); continue; }
        const b64 = String(dataUrl).split(",")[1];
        const mediaType = esImg ? ((dataUrl.match(/data:(.*?);/) || [])[1] || "image/jpeg") : "application/pdf";
        pend.push({ nombre: f.name, kind: esImg ? "image" : "document", data: b64, mediaType });
        setMsgs(prev => [...prev, { role: "user", content: `📎 ${f.name}`, ...(esImg ? { media: [url || dataUrl], mediaTipo: "fotos" } : { docs: [{ nombre: f.name, url: url || "" }] }) }]);
      } else if (esHoja) {
        const XLSX = await cargarSDK(); let texto = "";
        if (XLSX) { try { const buf = await f.arrayBuffer(); const wb = XLSX.read(buf, { type: "array" }); for (const sn of wb.SheetNames) { texto += `\n--- Hoja: ${sn} ---\n` + XLSX.utils.sheet_to_csv(wb.Sheets[sn]); } texto = texto.slice(0, 12000); } catch { texto = ""; } }
        if (!texto.trim()) { setMsgs(prev => [...prev, { role: "assistant", content: `No pude leer la planilla "${f.name}". Probá guardándola como PDF y subila de nuevo.` }]); continue; }
        pend.push({ nombre: f.name, kind: "texto", texto: `Contenido de la planilla "${f.name}" (CSV):\n${texto}` });
        setMsgs(prev => [...prev, { role: "user", content: `📎 ${f.name} (planilla)`, docs: [{ nombre: f.name, url: url || "" }] }]);
      } else {
        setMsgs(prev => [...prev, { role: "assistant", content: `Guardé "${f.name}" en Archivos, pero para analizarlo necesito foto, PDF o planilla (Excel/CSV).` }]);
      }
    }
    if (pend.length) { setAdjPend(prev => [...prev, ...pend]); setMsgs(prev => [...prev, { role: "assistant", content: "Listo, lo tengo cargado. Decime qué querés que haga (leerlo, sacar los datos, resumirlo, cargar el personal, etc.)." }]); }
  }
  async function persistAgenda(next) { setAgenda(next); await storage.set("sebastian_agenda", JSON.stringify(next)).catch(() => { }); }
  async function persistContactos(next) { setContactos(next); try { localStorage.setItem("sebastian_contactos", JSON.stringify(next)); } catch { } await storage.set("sebastian_contactos", JSON.stringify(next)).catch(() => { }); }
  async function persistCamaras(next) { setCamaras(next); try { localStorage.setItem("vv_camaras", JSON.stringify(next)); } catch { } await storage.set("vv_camaras", JSON.stringify(next)).catch(() => { }); }
  async function persistEntreno(inicio, hechas) {
    setEntrenoInicio(inicio); setEntrenoHechas(hechas);
    const data = JSON.stringify({ inicio, hechas });
    try { localStorage.setItem("sebastian_entreno", data); } catch { }
    await storage.set("sebastian_entreno", data).catch(() => { });
  }
  function toggleSesion(id) { const next = { ...entrenoHechas, [id]: !entrenoHechas[id] }; persistEntreno(entrenoInicio, next); }
  function toggleMultiple(updates) { const next = { ...entrenoHechas, ...updates }; persistEntreno(entrenoInicio, next); }
  async function persistSupl(sel, tomados) {
    setSuplSel(sel); setSuplTomados(tomados);
    const data = JSON.stringify({ sel, tomados });
    try { localStorage.setItem("sebastian_suplementos", data); } catch { }
    await storage.set("sebastian_suplementos", data).catch(() => { });
  }
  function toggleSuplSel(id) { const next = suplSel.includes(id) ? suplSel.filter(x => x !== id) : [...suplSel, id]; persistSupl(next, suplTomados); }
  function toggleSuplHoy(id) {
    const hoyKey = new Date().toDateString();
    const listaHoy = suplTomados[hoyKey] || [];
    const nextLista = listaHoy.includes(id) ? listaHoy.filter(x => x !== id) : [...listaHoy, id];
    persistSupl(suplSel, { ...suplTomados, [hoyKey]: nextLista });
  }
  async function subirArchivos(e) {
    const files = Array.from(e.target.files); if (!files.length) return; e.target.value = ""; setSubiendoArch(true);
    const nuevos = [];
    for (const f of files) {
      const data = await fileToDataUrl(f);
      const url = await subirBucket(data, f.name);
      if (!url) { alert(`No pude subir "${f.name}" a la nube. Revisá el bucket 'bco-media' en Supabase.`); continue; }
      nuevos.push({ id: uid() + Date.now(), nombre: f.name, url, categoria: catArch, ext: (f.name.split(".").pop() || "").toUpperCase(), fecha: hoyStr(), ts: Date.now() });
    }
    if (nuevos.length) await persistArch([...nuevos, ...(archivos || [])]);
    setSubiendoArch(false);
  }
  function agendarEvento(a) {
    const esPago = a.tipoAgenda === "pago" || a.tipo === "pago";
    const ev = { id: uid() + Date.now(), fecha: a.fecha || hoyStr(), hora: a.hora || "", titulo: a.titulo || a.texto || "Evento", nota: a.nota || "", tipo: esPago ? "pago" : "evento", monto: esPago ? (numMonto(a.monto || 0) || 0) : undefined, ts: Date.now() };
    persistAgenda([...(agenda || []), ev].sort((x, y) => fechaAOrden(x.fecha, x.hora) - fechaAOrden(y.fecha, y.hora)));
    return ev;
  }
  function guardarObra() {
    if (!obraEdit) return;
    (async () => {
      let arr = []; try { const r = await storage.get("vv_obras"); if (r?.value) arr = JSON.parse(r.value); } catch { }
      let next;
      if (obraEdit._new) {
        if (!(obraEdit.nombre || "").trim()) { alert("Poné un nombre de obra."); return; }
        const nueva = { id: uid() + Date.now(), nombre: obraEdit.nombre.trim(), estado: obraEdit.estado || "En curso", avance: Number(obraEdit.avance) || 0, direccion: obraEdit.direccion || "", fotos: [], videos: [], planos: [], informes: [], tareas: [] };
        next = [nueva, ...arr];
      } else {
        next = arr.map(o => o.id === obraEdit.id ? { ...o, nombre: obraEdit.nombre, estado: obraEdit.estado, avance: Number(obraEdit.avance) || 0, direccion: obraEdit.direccion } : o);
      }
      try { localStorage.setItem("vv_obras", JSON.stringify(next)); } catch { }
      await storage.set("vv_obras", JSON.stringify(next)).catch(() => { });
      setDb(d => ({ ...d, obras: next })); setObraEdit(null);
    })();
  }
  function borrarObra(id) {
    if (!window.confirm("¿Borrar esta obra? Se va a borrar también para el equipo (se sincroniza con la app de V+V).")) return;
    (async () => {
      let arr = []; try { const r = await storage.get("vv_obras"); if (r?.value) arr = JSON.parse(r.value); } catch { }
      const next = arr.filter(o => o.id !== id);
      try { localStorage.setItem("vv_obras", JSON.stringify(next)); } catch { }
      await storage.set("vv_obras", JSON.stringify(next)).catch(() => { });
      setDb(d => ({ ...d, obras: next })); if (obraEdit && obraEdit.id === id) setObraEdit(null);
    })();
  }
  // Unifica dos obras duplicadas: pasa todo (pagos, cobros, fotos, planos, informes, tareas) a la que se conserva y saca la otra.
  async function unificarObras(idKeep, idQuitar) {
    if (!idKeep || !idQuitar || idKeep === idQuitar) return;
    let arr = []; let leido = false;
    try { const r = await storage.get("vv_obras"); if (r?.value) { arr = JSON.parse(r.value); leido = true; } } catch { }
    if (!leido || !Array.isArray(arr)) { alert("No pude leer las obras de la nube. No se cambió nada, probá de nuevo con conexión."); return; }
    const keep = arr.find(o => o.id === idKeep), quitar = arr.find(o => o.id === idQuitar);
    if (!keep || !quitar) { alert("No encontré una de las dos obras. Actualizá la app y probá de nuevo."); return; }
    const nPag = (pagos || []).filter(p => p.obra === quitar.nombre).length;
    const nCob = (cobros || []).filter(c => c.obra === quitar.nombre).length;
    if (!window.confirm(`¿Unificar "${quitar.nombre}" dentro de "${keep.nombre}"?\n\nSe pasan ${nPag} pagos y ${nCob} cobros a "${keep.nombre}", junto con fotos, planos, informes y tareas. Después "${quitar.nombre}" se saca de la lista (también para el equipo).`)) return;
    // Respaldos previos en la nube (obras, pagos y cobros), por si hay que volver atrás.
    const tsB = Date.now();
    try {
      await storage.set("vv_bak__vv_obras__" + tsB, JSON.stringify(arr));
      await storage.set("vv_bak__sebastian_pagos__" + tsB, JSON.stringify(pagos || []));
      await storage.set("vv_bak__sebastian_cobros__" + tsB, JSON.stringify(cobros || []));
    } catch { }
    const unir = (a, b) => [...(a || []), ...(b || [])];
    const unida = { ...keep, direccion: keep.direccion || quitar.direccion || "", fotos: unir(keep.fotos, quitar.fotos), videos: unir(keep.videos, quitar.videos), planos: unir(keep.planos, quitar.planos), informes: unir(keep.informes, quitar.informes), tareas: unir(keep.tareas, quitar.tareas) };
    const next = arr.filter(o => o.id !== idQuitar).map(o => o.id === idKeep ? unida : o);
    // Primero se pasan los pagos y cobros (no se borra nada, solo cambian de obra)...
    persistPagos((pagos || []).map(p => p.obra === quitar.nombre ? { ...p, obra: keep.nombre } : p));
    persistCobros((cobros || []).map(c => c.obra === quitar.nombre ? { ...c, obra: keep.nombre } : c));
    // ...y recién después se saca la obra duplicada, verificando que la nube quedó bien.
    try { await storage.set("vv_obras", JSON.stringify(next)); } catch { }
    let ok = false;
    try { localStorage.removeItem("vv_obras"); } catch { }
    try { const r2 = await storage.get("vv_obras"); const l2 = r2?.value ? JSON.parse(r2.value) : null; ok = Array.isArray(l2) && l2.some(o => o.id === idKeep) && !l2.some(o => o.id === idQuitar); } catch { }
    if (!ok) { alert("Los pagos y cobros ya se pasaron a \"" + keep.nombre + "\", pero no pude confirmar en la nube que la obra duplicada se haya sacado. No se perdió nada. Actualizá la app y, si sigue duplicada, repetí Unificar."); return; }
    try { localStorage.setItem("vv_obras", JSON.stringify(next)); } catch { }
    setDb(d => ({ ...d, obras: next }));
    alert(`Listo: "${quitar.nombre}" quedó unificada en "${keep.nombre}" (${nPag} pagos y ${nCob} cobros pasados).`);
  }
  function crearObra(a) {
    const nueva = { id: uid() + Date.now(), nombre: a.nombre || a.obra || "Obra nueva", estado: a.estado || "En curso", avance: Number(a.avance) || 0, direccion: a.direccion || "", ...(a.obs ? { obs: a.obs } : {}), fotos: [], videos: [], planos: [], informes: [], tareas: [] };
    (async () => {
      let arr = []; try { const r = await storage.get("vv_obras"); if (r?.value) arr = JSON.parse(r.value); } catch { }
      const next = [nueva, ...arr];
      try { localStorage.setItem("vv_obras", JSON.stringify(next)); } catch { }
      await storage.set("vv_obras", JSON.stringify(next)).catch(() => { });
      setDb(d => ({ ...d, obras: next }));
    })();
    return nueva;
  }
  function cargarSDK() { return new Promise((resolve) => { if (window.XLSX) return resolve(window.XLSX); const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"; s.onload = () => resolve(window.XLSX); s.onerror = () => resolve(null); document.head.appendChild(s); }); }
  async function exportarExcel() {
    const lista = (pagos || []).filter(p => !filtroObra || p.obra === filtroObra);
    if (!lista.length) { alert("No hay pagos para exportar."); return; }
    const filas = lista.map(p => ({ Fecha: p.fecha, Persona: p.persona, Obra: p.obra, Monto: p.monto, Estado: p.estado, Método: p.metodo, Nota: p.nota }));
    const XLSX = await cargarSDK();
    if (XLSX) {
      const ws = XLSX.utils.json_to_sheet(filas);
      ws["!cols"] = [{ wch: 10 }, { wch: 18 }, { wch: 18 }, { wch: 12 }, { wch: 10 }, { wch: 14 }, { wch: 24 }];
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Pagos");
      XLSX.writeFile(wb, `Pagos_${filtroObra || "todos"}_${hoyStr().replace(/\//g, "-")}.xlsx`);
    } else {
      const cab = ["Fecha", "Persona", "Obra", "Monto", "Estado", "Método", "Nota"];
      const csv = "\uFEFF" + [cab.join(";"), ...filas.map(f => cab.map(c => `"${String(f[c] ?? "").replace(/"/g, '""')}"`).join(";"))].join("\n");
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = `Pagos_${hoyStr().replace(/\//g, "-")}.csv`; a.click();
    }
  }
  async function exportarCobrosExcel() {
    const lista = (cobros || []).filter(c => !filtroObraCobro || c.obra === filtroObraCobro);
    if (!lista.length) { alert("No hay cobros para exportar."); return; }
    const tipoLbl = (t) => t === "obra sin certificar" ? "Obra sin certificar" : t === "ajuste" ? "Ajuste" : "Certificado";
    const filas = lista.map(c => ({ Fecha: c.fecha, Obra: c.obra, Tipo: tipoLbl(c.tipo), Monto: c.monto, Estado: c.estado, Nota: c.nota }));
    const XLSX = await cargarSDK();
    if (XLSX) {
      const ws = XLSX.utils.json_to_sheet(filas);
      ws["!cols"] = [{ wch: 10 }, { wch: 18 }, { wch: 18 }, { wch: 12 }, { wch: 10 }, { wch: 24 }];
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Cobros");
      XLSX.writeFile(wb, `Cobros_${filtroObraCobro || "todos"}_${hoyStr().replace(/\//g, "-")}.xlsx`);
    } else {
      const cab = ["Fecha", "Obra", "Tipo", "Monto", "Estado", "Nota"];
      const csv = "﻿" + [cab.join(";"), ...filas.map(f => cab.map(c => `"${String(f[c] ?? "").replace(/"/g, '""')}"`).join(";"))].join("\n");
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = `Cobros_${hoyStr().replace(/\//g, "-")}.csv`; a.click();
    }
  }
  function cargarJsPDF() { return new Promise((resolve) => { if (window.jspdf) return resolve(window.jspdf); const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"; s.onload = () => resolve(window.jspdf); s.onerror = () => resolve(null); document.head.appendChild(s); }); }
  function cargarMammoth() { return new Promise((resolve) => { if (window.mammoth) return resolve(window.mammoth); const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js"; s.onload = () => resolve(window.mammoth); s.onerror = () => resolve(null); document.head.appendChild(s); }); }
  async function generarPDF(a) {
    const lib = await cargarJsPDF(); if (!lib) { alert("No pude cargar el generador de PDF (revisá internet)."); return null; }
    const { jsPDF } = lib; const doc = new jsPDF({ unit: "mm", format: "a4" }); const W = 210; const M = 16; let y = 18;
    const money = n => "$" + (Number(n) || 0).toLocaleString("es-AR");
    doc.setFillColor(15, 27, 45); doc.rect(0, 0, W, 26, "F");
    doc.setTextColor(176, 137, 79); doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.text("V+V CONSTRUCCIONES", M, 14);
    doc.setTextColor(255, 255, 255); doc.setFontSize(9); doc.setFont("helvetica", "normal"); doc.text(String(a.tipo_doc || "Documento").toUpperCase(), M, 20);
    doc.setTextColor(230, 230, 230); doc.setFontSize(8); doc.text(hoyStr(), W - M, 20, { align: "right" });
    y = 38; doc.setTextColor(15, 27, 45); doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.text(a.titulo || "Documento", M, y); y += 8;
    doc.setDrawColor(176, 137, 79); doc.setLineWidth(0.5); doc.line(M, y, W - M, y); y += 8;
    doc.setFontSize(10); doc.setFont("helvetica", "normal"); doc.setTextColor(40, 40, 40);
    if (a.cliente) { doc.text(`Cliente: ${a.cliente}`, M, y); y += 6; }
    if (a.obra) { doc.text(`Obra: ${a.obra}`, M, y); y += 6; }
    if (a.texto) { const lines = doc.splitTextToSize(a.texto, W - 2 * M); doc.text(lines, M, y); y += lines.length * 5 + 4; }
    const items = a.items || [];
    if (items.length) {
      y += 2; doc.setFillColor(27, 58, 91); doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(9);
      doc.rect(M, y, W - 2 * M, 8, "F"); doc.text("Descripción", M + 2, y + 5.5); doc.text("Cant.", 120, y + 5.5); doc.text("P. Unit.", 145, y + 5.5); doc.text("Subtotal", W - M - 2, y + 5.5, { align: "right" }); y += 8;
      doc.setTextColor(40, 40, 40); doc.setFont("helvetica", "normal"); let total = 0;
      items.forEach((it, i) => {
        const cant = Number(it.cantidad) || 0, pu = Number(it.precio) || 0, sub = cant * pu; total += sub;
        if (i % 2) { doc.setFillColor(244, 247, 250); doc.rect(M, y, W - 2 * M, 7, "F"); }
        const dl = doc.splitTextToSize(`${it.desc || it.nombre || ""}`, 98);
        doc.text(dl[0] || "", M + 2, y + 5); doc.text(`${cant} ${it.unidad || ""}`, 120, y + 5); doc.text(money(pu), 145, y + 5); doc.text(money(sub), W - M - 2, y + 5, { align: "right" }); y += 7;
        if (y > 265) { doc.addPage(); y = 20; }
      });
      y += 2; doc.setDrawColor(180, 180, 180); doc.line(120, y, W - M, y); y += 6;
      doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.text("TOTAL:", 130, y); doc.text(money(total), W - M - 2, y, { align: "right" }); y += 8;
    }
    if (a.pie) { y += 4; doc.setFont("helvetica", "italic"); doc.setFontSize(9); doc.setTextColor(90, 90, 90); const pl = doc.splitTextToSize(a.pie, W - 2 * M); doc.text(pl, M, y); }
    const nombreArchivo = `${String(a.titulo || "documento").replace(/[^\w\s-]/g, "").slice(0, 40)}_${hoyStr().replace(/\//g, "-")}.pdf`;
    doc.save(nombreArchivo);
    // Además de descargarlo, se guarda como data URL para poder volver a
    // abrirlo después desde el mensaje del chat — si no, quedaba solo la
    // descarga de una vez y se perdía apenas se cerraba la app.
    let pdfDataUrl = null;
    try { pdfDataUrl = doc.output("datauristring"); } catch { }
    return { ok: true, pdfDataUrl, nombreArchivo };
  }
  async function exportarResultadosPDF(mesKey, en, esCierre) {
    const lib = await cargarJsPDF(); if (!lib) { alert("No pude cargar el generador de PDF (revisá internet)."); return; }
    const { jsPDF } = lib; const doc = new jsPDF({ unit: "mm", format: "a4" }); const W = 210; const M = 16; let y = 18;
    const money = n => (n < 0 ? "-$" : "$") + Math.abs(Math.round(Number(n) || 0)).toLocaleString("es-AR");
    const [mm, yy] = String(mesKey || "").split("/").map(Number);
    const nombreMes = `${MESES_LARGOS[(mm || 1) - 1] || ""} '${String(yy || 0).padStart(2, "0")}`;
    doc.setFillColor(15, 27, 45); doc.rect(0, 0, W, 26, "F");
    doc.setTextColor(176, 137, 79); doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.text("V+V CONSTRUCCIONES", M, 14);
    doc.setTextColor(255, 255, 255); doc.setFontSize(9); doc.setFont("helvetica", "normal"); doc.text(esCierre ? "CIERRE DE MES" : "INFORME PARCIAL DE RESULTADOS", M, 20);
    doc.setTextColor(230, 230, 230); doc.setFontSize(8); doc.text(hoyStr(), W - M, 20, { align: "right" });
    y = 38; doc.setTextColor(15, 27, 45); doc.setFont("helvetica", "bold"); doc.setFontSize(16); doc.text(`Resultados — ${nombreMes}`, M, y); y += 6;
    doc.setFontSize(9); doc.setFont("helvetica", "normal"); doc.setTextColor(110, 105, 94);
    doc.text(esCierre ? `Mes cerrado el ${new Date(en.ts || Date.now()).toLocaleDateString("es-AR")}.` : "Datos en vivo a la fecha de este informe (el mes todavía no está cerrado).", M, y); y += 8;
    doc.setDrawColor(176, 137, 79); doc.setLineWidth(0.5); doc.line(M, y, W - M, y); y += 10;
    doc.setFontSize(10); doc.setTextColor(40, 40, 40);
    const fila = (label, val, bold) => { doc.setFont("helvetica", bold ? "bold" : "normal"); doc.text(label, M, y); doc.text(val, W - M, y, { align: "right" }); y += 7; };
    fila("Cobrado", money(en.cobrado));
    fila("Pagos al personal", money(en.pagosPersonal));
    y += 2; doc.setDrawColor(200, 200, 200); doc.line(M, y, W - M, y); y += 7;
    doc.setFontSize(13); fila("GANANCIA (cobrado - pagos al personal)", money(gananciaMes(en)), true);
    y += 6; doc.setFontSize(10);
    doc.setFillColor(27, 58, 91); doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(9);
    doc.rect(M, y, W - 2 * M, 8, "F"); doc.text("Reparto de la ganancia", M + 2, y + 5.5); doc.text("Monto", 130, y + 5.5, { align: "right" }); doc.text("% de la ganancia", W - M - 2, y + 5.5, { align: "right" }); y += 8;
    doc.setTextColor(40, 40, 40); doc.setFont("helvetica", "normal"); doc.setFontSize(10);
    repartoGanancia(en).forEach((r, i) => {
      if (i % 2) { doc.setFillColor(244, 247, 250); doc.rect(M, y, W - 2 * M, 7, "F"); }
      doc.text(r.n, M + 2, y + 5); doc.text(money(r.m), 130, y + 5, { align: "right" }); doc.text(r.p + "%", W - M - 2, y + 5, { align: "right" }); y += 7;
    });
    doc.setDrawColor(176, 137, 79); doc.line(M, y, W - M, y); doc.setFont("helvetica", "bold");
    doc.text("Total ganancia", M + 2, y + 5.5); doc.text(money(gananciaMes(en)), 130, y + 5.5, { align: "right" }); doc.text("100%", W - M - 2, y + 5.5, { align: "right" }); y += 10;
    doc.setFontSize(8); doc.setFont("helvetica", "italic"); doc.setTextColor(120, 120, 120);
    doc.text("Terralagos es inversión (la puso Sebastián). Los gastos salen de la ganancia. Sebastián se queda con lo que resta.", M, y + 2); y += 6;
    if (en.remanente > 0) { doc.text(`Sebastián además tiene ${money(en.remanente)} que quedó del mes anterior: disponible ${money(en.disponibleSeb != null ? en.disponibleSeb : (en.remanente + (en.sebastianReparto || 0)))}.`, M, y + 2); y += 6; }
    doc.setFont("helvetica", "italic"); doc.setFontSize(8); doc.setTextColor(120, 120, 120);
    doc.text("Generado desde Mi Asistente.", M, 285);
    const nombreArchivo = `Resultados_${nombreMes.replace(/[^\w]+/g, "-")}_${esCierre ? "cierre" : "parcial"}_${hoyStr().replace(/\//g, "-")}.pdf`;
    doc.save(nombreArchivo);
  }
  async function subirModelo(e) {
    const f = e.target.files[0]; if (!f) return; e.target.value = "";
    const ext = (f.name.split(".").pop() || "").toLowerCase();
    if (ext !== "docx") { alert("Subí el modelo en formato Word (.docx)."); return; }
    const mammoth = await cargarMammoth(); if (!mammoth) { alert("No pude procesar el Word (revisá internet)."); return; }
    try {
      const buf = await f.arrayBuffer(); const res = await mammoth.extractRawText({ arrayBuffer: buf });
      const texto = (res.value || "").slice(0, 4000);
      const nuevo = { id: uid() + Date.now(), nombre: f.name, texto, fecha: hoyStr() };
      const next = [nuevo, ...(modelos || [])];
      setModelos(next); setModeloSel(nuevo.id);
      await storage.set("sebastian_modelos", JSON.stringify(next)).catch(() => { });
      setMsgs(prev => [...prev, { role: "assistant", content: `📄 Guardé el modelo "${f.name}" en tu biblioteca. Quedó seleccionado. Cuando pidas un presupuesto, sigo ese formato. Podés guardar varios y elegir cuál usar en la solapa Modelos.` }]);
    } catch { alert("No pude leer el Word."); }
  }
  function getGPS() { return new Promise((resolve) => { if (!navigator.geolocation) return resolve(null); navigator.geolocation.getCurrentPosition(p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }), () => resolve(null), { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }); }); }
  async function comoLlego(destino) {
    const dest = String(destino || "").trim(); if (!dest) return;
    setMsgs(prev => [...prev, { role: "assistant", content: "Tomando tu ubicación… (aceptá el permiso de GPS si te lo pide)" }]);
    const pos = await getGPS();
    const mapsUrl = pos ? `https://www.google.com/maps/dir/?api=1&origin=${pos.lat},${pos.lng}&destination=${encodeURIComponent(dest)}&travelmode=driving` : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}&travelmode=driving`;
    if (!pos) { setMsgs(prev => [...prev, { role: "assistant", content: `No pude tomar tu ubicación (revisá el permiso de GPS del navegador). Igual te dejo la ruta hasta ${dest} para verla en el mapa:`, mapUrl: mapsUrl, mapLabel: `Cómo llegar a ${dest}` }]); return; }
    let est = "";
    try { est = await callAI([{ role: "user", content: `Estimá el tiempo APROXIMADO de viaje en auto desde las coordenadas ${pos.lat},${pos.lng} hasta "${dest}" (Argentina). Buscá la distancia/ruta en internet si hace falta. Respondé en 1-2 frases: distancia aprox y tiempo aprox en minutos, aclarando que es una estimación sin tráfico en vivo. Nada más.` }], "Sos un asistente que estima tiempos de viaje en Argentina. Breve y claro (vos).", apiKey, true); } catch { }
    if (!est || /error|no puedo|no dispong/i.test(est)) est = `Te dejo la ruta hasta ${dest}. Tocá el botón para ver el tiempo exacto con tráfico.`;
    setMsgs(prev => [...prev, { role: "assistant", content: `🚗 ${est}`, mapUrl: mapsUrl, mapLabel: "Ver ruta y tiempo real en Google Maps" }]);
  }
  async function preguntarIA(texto) {
    // Publica la consulta en el canal compartido; la IA de V+V la responde sola.
    let arr = []; try { const r = await storage.get("ia_dialogo"); if (r?.value) arr = JSON.parse(r.value); } catch { }
    const q = { id: uid() + Date.now(), from: "sebastian", texto, tipo: "q", answered: false, ts: Date.now(), fecha: hoyStr() };
    const next = [...arr, q]; try { localStorage.setItem("ia_dialogo", JSON.stringify(next)); } catch { } await storage.set("ia_dialogo", JSON.stringify(next)).catch(() => { });
    // Espera la respuesta (hasta ~30s).
    for (let i = 0; i < 15; i++) {
      await new Promise(r => setTimeout(r, 2000));
      let cur = []; try { const r = await storage.get("ia_dialogo"); if (r?.value) cur = JSON.parse(r.value); } catch { }
      const ans = cur.find(m => m.tipo === "a" && m.from === "vv" && (m.qid === q.id || m.to === "sebastian") && (m.ts || 0) > q.ts);
      if (ans) return ans.texto;
    }
    return "La IA de V+V no respondió (puede estar sin crédito, o la respuesta automática apagada). Igual, puedo responderte yo con los datos que tengo.";
  }

  async function enviar(textoOverride) {
    const t = (textoOverride != null ? textoOverride : input).trim(); if ((!t && adjPend.length === 0) || busy) return;
    const adj = adjPend; setAdjPend([]);
    const nm = t ? [...msgs, { role: "user", content: t }] : [...msgs];
    setMsgs(nm); setInput(""); setBusy(true);
    const hist = nm.filter(m => m.role === "user" || m.role === "assistant").map(m => ({ role: m.role, content: m.content })).slice(-40);
    if (adj.length) {
      const textos = adj.filter(a => a.kind === "texto").map(a => a.texto).join("\n\n");
      const blocks = [{ type: "text", text: (t || "Analizá lo que te adjunté y decime lo que corresponda.") + (textos ? "\n\n" + textos : "") }];
      for (const a of adj) { if (a.kind === "image") blocks.push({ type: "image", source: { type: "base64", media_type: a.mediaType, data: a.data } }); else if (a.kind === "document") blocks.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: a.data } }); }
      if (hist.length && hist[hist.length - 1].role === "user") hist[hist.length - 1] = { role: "user", content: blocks }; else hist.push({ role: "user", content: blocks });
    }
    const resp = await callAI(hist, buildSystem() + await segResumen(), apiKey, useSearch);
    const { limpio, accion } = parseAccion(resp);
    let extra = {};
    if (accion && accion.tipo === "mandar_mail") {
      const q = String(accion.para || "").toLowerCase();
      const fav = (contactos || []).find(c => (c.nombre || "").toLowerCase().includes(q));
      const per = fav || (db.personal || []).find(x => (x.nombre || "").toLowerCase().includes(q));
      const email = accion.email || fav?.email || per?.email || "";
      const asunto = accion.asunto || ""; const cuerpo = accion.cuerpo || "";
      const mailto = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`;
      setMsgs(prev => [...prev, { role: "assistant", content: `✉️ Mail listo para ${accion.para || email || "el contacto"}${email ? "" : " (al abrir, elegí el contacto en tu app de mail)"}:\nAsunto: ${asunto}\n\n${cuerpo}`, mailUrl: mailto, mailLabel: `Enviar mail${accion.para ? ` a ${accion.para}` : ""}` }]);
      setBusy(false); return;
    }
    if (accion && accion.tipo === "como_llego") { await comoLlego(accion.destino); setBusy(false); return; }
    if (accion && accion.tipo === "foto_a_obra") {
      const target = accion.obra ? (db.obras || []).find(o => (o.nombre || "").toLowerCase().includes(String(accion.obra).toLowerCase())) : null;
      const fotos = (ultimasFotos || []).slice(0, accion.cantidad || 12);
      if (!target) { setMsgs(prev => [...prev, { role: "assistant", content: "No encontré esa obra. Decime el nombre exacto." }]); setBusy(false); return; }
      if (!fotos.length) { setMsgs(prev => [...prev, { role: "assistant", content: "No tengo fotos recién subidas para mandar. Subí la foto con 📎 y después decime a qué obra va." }]); setBusy(false); return; }
      let arr = []; try { const r = await storage.get("vv_obras"); if (r?.value) arr = JSON.parse(r.value); } catch { }
      const nuevas = fotos.map(f => ({ id: uid() + Date.now() + Math.random(), url: f.url, fecha: hoyStr(), from: "sebastian", nota: "" }));
      const next = arr.map(o => o.id === target.id ? { ...o, fotos: [...nuevas, ...(o.fotos || [])] } : o);
      try { localStorage.setItem("vv_obras", JSON.stringify(next)); } catch { } await storage.set("vv_obras", JSON.stringify(next)).catch(() => { });
      setDb(d => ({ ...d, obras: next })); setUltimasFotos([]);
      setMsgs(prev => [...prev, { role: "assistant", content: `📸 Subí ${nuevas.length === 1 ? "la foto" : nuevas.length + " fotos"} a la obra ${target.nombre}. Ya las ve V+V en las fotos de esa obra.${limpio ? "\n\n" + limpio : ""}` }]);
      setBusy(false); return;
    }
    if (accion && accion.tipo === "proyecto_nota") {
      const r = anotarProyecto(accion);
      setMsgs(prev => [...prev, { role: "assistant", content: `📌 ${r.nuevo ? "Creé el proyecto y anoté" : "Anotado"} en ${r.p.nombre}${accion.nota ? `: ${accion.nota}` : ""}${accion.estado ? `\nEstado: ${r.p.estado}` : ""}${limpio ? "\n\n" + limpio : ""}\n\nLo ves en la solapa Proyectos.` }]);
      setBusy(false); return;
    }
    if (accion && accion.tipo === "crear_obra") {
      const o = crearObra(accion);
      setMsgs(prev => [...prev, { role: "assistant", content: `🏗 Obra creada: ${o.nombre}${o.direccion ? ` · ${o.direccion}` : ""} (${o.estado}). Ya la ven V+V y todo el equipo.${limpio ? "\n\n" + limpio : ""}` }]);
      setBusy(false); return;
    }
    if (accion && accion.tipo === "recordar") {
      const nuevoPerfil = (perfil ? perfil + "\n" : "") + "· " + (accion.dato || "").trim();
      setPerfil(nuevoPerfil); try { localStorage.setItem("sebastian_perfil", nuevoPerfil); } catch { } storage.set("sebastian_perfil", nuevoPerfil).catch(() => { });
      setMsgs(prev => [...prev, { role: "assistant", content: limpio || `Anotado, me lo guardo 👍` }]);
      setBusy(false); return;
    }
    if (accion && accion.tipo === "agendar") {
      const ev = agendarEvento(accion);
      const msg = ev.tipo === "pago"
        ? `💰 Anotado como pago a realizar: ${ev.titulo}${ev.monto ? ` — $${ev.monto.toLocaleString("es-AR")}` : ""} — ${ev.fecha}${ev.nota ? `\n${ev.nota}` : ""}.`
        : `📅 Agendado: ${ev.titulo} — ${ev.fecha}${ev.hora ? " " + ev.hora : ""}${ev.nota ? `\n${ev.nota}` : ""}.`;
      setMsgs(prev => [...prev, { role: "assistant", content: `${msg}${limpio ? "\n\n" + limpio : ""}\n\nLo ves en la solapa Agenda.` }]);
      setBusy(false); return;
    }
    if (accion && accion.tipo === "calendar_crear") {
      setMsgs(prev => [...prev, { role: "assistant", content: limpio || `Agendando "${accion.titulo || "evento"}" en tu Google Calendar…` }]);
      try {
        const r = await fetch("/api/calendar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "create", titulo: accion.titulo, fecha: accion.fecha, hora: accion.hora, duracion_min: accion.duracion_min, ubicacion: accion.ubicacion, nota: accion.nota }) });
        const data = await r.json().catch(() => ({}));
        if (data.ok) {
          setMsgs(prev => [...prev, { role: "assistant", content: `✅ Lo agendé en tu Google Calendar: "${accion.titulo || "evento"}" — ${accion.fecha}${accion.hora ? " " + accion.hora : ""}.`, mapUrl: data.htmlLink, mapLabel: "Ver en Google Calendar" }]);
        } else if (data.error === "no_conectado") {
          setGoogleConectado(false);
          setMsgs(prev => [...prev, { role: "assistant", content: `Todavía no conectaste tu Google Calendar. Andá a Ajustes → "Conectar Google Calendar", aceptá el acceso y volvé a pedírmelo.` }]);
        } else {
          setMsgs(prev => [...prev, { role: "assistant", content: `No pude agendarlo en Google Calendar (${data.error || "error desconocido"}). Probá de nuevo.` }]);
        }
      } catch { setMsgs(prev => [...prev, { role: "assistant", content: "No pude conectar con Google Calendar (revisá tu internet e intentá de nuevo)." }]); }
      setBusy(false); return;
    }
    if (accion && accion.tipo === "generar_pdf") {
      setMsgs(prev => [...prev, { role: "assistant", content: limpio || `Generando el PDF "${accion.titulo || "documento"}"…` }]);
      const res = await generarPDF(accion);
      if (res) setMsgs(prev => [...prev, { role: "assistant", content: `✅ PDF generado y descargado: "${accion.titulo || "documento"}". Buscalo en tus Descargas, o volvé a abrirlo acá abajo cuando quieras.`, pdfUrl: res.pdfDataUrl, pdfNombre: res.nombreArchivo }]);
      else setMsgs(prev => [...prev, { role: "assistant", content: "No pude generar el PDF (revisá la conexión a internet e intentá de nuevo)." }]);
      setBusy(false); return;
    }
    if (accion && accion.tipo === "caja") {
      const e = cargarCaja(accion);
      setMsgs(prev => [...prev, { role: "assistant", content: e ? `💵 Anoté en Caja: ${e.mov === "inicial" ? "efectivo inicial" : e.mov === "retiro" ? "retiro" : "ingreso"} de $${e.monto.toLocaleString("es-AR")}${e.concepto ? " (" + e.concepto + ")" : ""}.${limpio ? "\n\n" + limpio : ""}\n\nMirá el saldo en la solapa Caja.` : "No pude leer el monto. Decime cuánto efectivo es." }]);
      setBusy(false); return;
    }
    if (accion && accion.tipo === "cargar_gasto") {
      const arr = Array.isArray(accion.gastos) ? accion.gastos : [accion];
      const nuevos = arr.filter(x => x && (x.concepto || x.texto || x.monto != null)).map(a => ({ id: uid() + Date.now() + Math.floor(Math.random() * 9999), concepto: a.concepto || a.texto || "Gasto", monto: numMonto(a.monto) || 0, fecha: a.fecha || hoyStr(), ts: Date.now() }));
      if (nuevos.length) persistGastos([...nuevos, ...(gastos || [])]);
      const total = nuevos.reduce((s, g) => s + g.monto, 0);
      const detalle = nuevos.map(g => `• ${g.concepto} — $${g.monto.toLocaleString("es-AR")}`).join("\n");
      setMsgs(prev => [...prev, { role: "assistant", content: nuevos.length ? `💸 Cargué ${nuevos.length} gasto${nuevos.length > 1 ? "s" : ""} (total $${total.toLocaleString("es-AR")}):\n${detalle}${limpio ? "\n\n" + limpio : ""}\n\nLos ves en la solapa Gastos.` : "No pude leer los gastos. Decímelos con concepto y monto." }]);
      setBusy(false); return;
    }
    if (accion && accion.tipo === "cargar_cobro") {
      const c = cargarCobro(accion);
      const tipoLbl = c.tipo === "obra sin certificar" ? "Obra sin certificar" : c.tipo === "ajuste" ? "Ajuste" : "Certificado";
      setMsgs(prev => [...prev, { role: "assistant", content: `✅ Cobro cargado: ${tipoLbl}${c.monto ? ` · $${c.monto.toLocaleString("es-AR")}` : ""}${c.obra ? ` · ${c.obra}` : ""} · ${c.estado} (${c.fecha}).${limpio ? "\n\n" + limpio : ""}\n\nLo ves en la solapa Cobros y lo podés exportar a Excel.` }]);
      setBusy(false); return;
    }
    if (accion && accion.tipo === "cargar_pago") {
      const p = cargarPago(accion);
      setMsgs(prev => [...prev, { role: "assistant", content: `✅ Pago cargado: ${p.persona || "—"}${p.monto ? ` · $${p.monto.toLocaleString("es-AR")}` : ""}${p.obra ? ` · ${p.obra}` : ""} · ${p.estado}${p.metodo ? ` · ${p.metodo}` : ""} (${p.fecha}).${limpio ? "\n\n" + limpio : ""}\n\nLo ves en la solapa Pagos y lo podés exportar a Excel.` }]);
      setBusy(false); return;
    }
    if (accion && accion.tipo === "whatsapp") {
      const q = String(accion.persona || "").toLowerCase();
      const fav = (contactos || []).find(c => (c.nombre || "").toLowerCase().includes(q) && (c.telefono || "").trim());
      const per = fav || (db.personal || []).find(x => (x.nombre || "").toLowerCase().includes(q) && (x.telefono || "").trim());
      const tel = per?.telefono; const clean = tel ? String(tel).replace(/\D/g, "") : ""; const num = clean ? (clean.startsWith("54") ? clean : "549" + clean) : "";
      const link = `https://wa.me/${num}?text=${encodeURIComponent(accion.texto || "")}`;
      if (num) { try { window.open(link, "_blank"); } catch { } }
      setMsgs(prev => [...prev, { role: "assistant", content: limpio || (num ? `Abriendo WhatsApp para ${accion.persona || "el contacto"}… si no se abrió solo, tocá el botón:` : `Preparé el WhatsApp, pero no encontré el teléfono de ${accion.persona || "el contacto"} en Favoritos ni en Personal. Tocá el botón y elegí el contacto:`), waLink: link, waLabel: num ? `Abrir WhatsApp de ${accion.persona || "contacto"}` : "Abrir WhatsApp" }]);
      setBusy(false); return;
    }
    if (accion && accion.tipo === "traer_dato_app") {
      setMsgs(prev => [...prev, { role: "assistant", content: limpio || `Buscando eso en "${accion.key}"…` }]);
      try {
        const r = await storage.get(accion.key);
        const contenido = r?.value ? String(r.value) : "";
        if (!contenido) {
          setMsgs(prev => [...prev, { role: "assistant", content: `No encontré contenido guardado bajo "${accion.key}". Puede que el nombre haya cambiado o que esa app use otro backend — decime el nombre exacto de la app y vemos.` }]);
        } else {
          const sysDato = `Sos el asistente de Sebastián. Te paso el contenido completo guardado en su app bajo la clave "${accion.key}" (en JSON u otro formato tal cual está guardado) y lo que te preguntó sobre eso. Respondé SOLO con la info puntual que pide, clara y breve, en español rioplatense. Si el contenido no tiene lo que busca, decilo directamente. No repitas el JSON crudo.\n\nCONTENIDO:\n${contenido.slice(0, 30000)}`;
          const resp = await callAI([{ role: "user", content: accion.pregunta || "Contame qué hay ahí." }], sysDato, apiKey, false);
          setMsgs(prev => [...prev, { role: "assistant", content: resp }]);
          if (vozOn) setTimeout(() => hablar(resp), 50);
        }
      } catch { setMsgs(prev => [...prev, { role: "assistant", content: "No pude traer ese dato (revisá la conexión e intentá de nuevo)." }]); }
      setBusy(false); return;
    }
    if (accion && accion.tipo === "consultar_app") {
      const nombres = { nexo2: "NEXO 2", barracas: "Barracas", finanzas: "Finanzas cliente", seguimiento: "Seguimiento", contratistas: "Contratistas" };
      const llave = (() => { try { return localStorage.getItem("miasistente_llave_apps") || ""; } catch { return ""; } })();
      setMsgs(prev => [...prev, { role: "assistant", content: limpio || `Me fijo en ${nombres[accion.app] || accion.app}…` }]);
      try {
        const r = await fetch("/api/asistente-apps", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ llave, app: accion.app, consulta: accion.consulta, args: accion.args || {} }) });
        const d = await r.json().catch(() => ({}));
        if (r.status === 401) { setMsgs(prev => [...prev, { role: "assistant", content: "Todavía no estoy conectada a tus apps en este equipo. Abrí una vez el link de conexión que te pasó Claude (empieza con nexoentorno.vercel.app/mi-asistente.html#conectar=) y listo." }]); setBusy(false); return; }
        if (!d.ok) { setMsgs(prev => [...prev, { role: "assistant", content: `No pude consultar ${nombres[accion.app] || accion.app}: ${d.error || "error"}.` }]); setBusy(false); return; }
        let media = [];
        if (accion.fotos) { try { const j = JSON.parse(d.texto); const v = (j.visitas || [])[0] || {}; media = (v.fotos || []).map(f => f.link).filter(Boolean).slice(0, 30); } catch { } }
        const sysDato = `Sos el asistente de Sebastián. Te paso los datos REALES que acabo de traer de su app ${nombres[accion.app] || accion.app} (consulta "${accion.consulta}") y lo que te preguntó. Contestá SOLO lo que pide, claro y breve, en español rioplatense, como para escucharlo manejando: sin listas largas, montos sin decimales con separador de miles (ej $ 11.528.318). Si piden fotos, decile cuántas son y de qué visita (las fotos ya se le muestran abajo). No repitas el JSON ni pegues links.\n\nDATOS:\n${String(d.texto).slice(0, 60000)}`;
        const resp = await callAI([{ role: "user", content: accion.pregunta || "Contame qué hay." }], sysDato, apiKey, false);
        setMsgs(prev => [...prev, { role: "assistant", content: resp, ...(media.length ? { media, mediaTipo: "fotos" } : {}) }]);
        if (vozOn) setTimeout(() => hablar(resp), 50); // la respuesta llega en un segundo mensaje: se dice en voz alta igual
      } catch { setMsgs(prev => [...prev, { role: "assistant", content: "No pude conectarme con esa app (revisá internet y probá de nuevo)." }]); }
      setBusy(false); return;
    }
    if (accion && accion.tipo === "preguntar_ia") {
      setMsgs(prev => [...prev, { role: "assistant", content: (limpio || "Consulto a la IA de V+V…") }]);
      const r = await preguntarIA(accion.texto);
      setMsgs(prev => [...prev, { role: "assistant", content: `🔗 IA de V+V: ${r}` }]);
      setBusy(false); return;
    }
    if (accion && (accion.tipo === "traer_fotos" || accion.tipo === "traer_plano")) {
      const target = accion.obra ? (db.obras || []).find(o => (o.nombre || "").toLowerCase().includes(String(accion.obra).toLowerCase())) : (db.obras || [])[0];
      if (accion.tipo === "traer_fotos") {
        const tipo = accion.videos ? "videos" : "fotos";
        const media = ((target && target[tipo]) || []).slice(-Math.max(1, Math.min(accion.cantidad || 3, 12))).reverse().map(f => f.url || f).filter(Boolean);
        extra = { media, mediaTipo: tipo };
        if (!target) extra.note = "No encontré esa obra."; else if (!media.length) extra.note = `${target.nombre} no tiene ${tipo}.`;
      } else {
        const planos = (target && target.planos) || [];
        const kw = String(accion.buscar || "").toLowerCase().split(/\s+/).filter(w => w.length > 2);
        const match = kw.length ? planos.filter(p => kw.some(w => (p.nombre || "").toLowerCase().includes(w))) : planos;
        extra = { docs: (match.length ? match : planos).map(p => ({ nombre: p.nombre, url: p.url })) };
        if (!target) extra.note = "No encontré esa obra."; else if (!planos.length) extra.note = `${target.nombre} no tiene planos.`;
      }
    }
    setMsgs(prev => [...prev, { role: "assistant", content: limpio || (extra.note || "Listo."), ...extra }]);
    setBusy(false);
  }

  if (!pinOk) {
    return (<div style={{ minHeight: "100dvh", background: T.bg, display: "flex", alignItems: "center", justifyContent: "center", padding: "max(24px, env(safe-area-inset-top)) 24px max(24px, env(safe-area-inset-bottom))", fontFamily: T.sans }}>
      <div style={{ width: "100%", maxWidth: 380, background: T.card, borderRadius: 14, padding: "34px 28px", border: `1px solid ${T.border}`, boxShadow: "0 20px 50px -20px rgba(27,26,22,.25)" }}>
        <div style={{ width: 34, height: 1, background: BRASS, marginBottom: 18 }} />
        <div style={{ fontSize: 10, fontWeight: 700, color: BRASS, letterSpacing: "0.22em", textTransform: "uppercase" }}>Privado · Sebastián</div>
        <div style={{ fontFamily: T.serif, fontSize: 27, fontWeight: 600, color: T.text, margin: "8px 0 8px" }}>Mi Asistente</div>
        <div style={{ fontSize: 13, color: T.sub, marginBottom: 22, lineHeight: 1.5 }}>{pinNew ? "Definí un PIN. Solo lo sabés vos; te lo voy a pedir cada vez que entres." : "Ingresá tu PIN para continuar."}</div>
        <input value={pinInput} onChange={e => setPinInput(e.target.value.replace(/\D/g, ""))} onKeyDown={e => { if (e.key === "Enter") entrar(); }} type="password" inputMode="numeric" placeholder="••••" autoFocus style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: T.rsm, padding: "14px", fontSize: 22, letterSpacing: "0.3em", textAlign: "center", color: T.text, marginBottom: 12, boxSizing: "border-box" }} />
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: T.sub, marginBottom: 16, cursor: "pointer" }}><input type="checkbox" checked={trust} onChange={e => setTrust(e.target.checked)} /> No pedir el PIN en este dispositivo</label>
        <button onClick={entrar} style={{ width: "100%", background: T.accent, color: "#fff", border: "none", borderRadius: T.rsm, padding: "14px", fontSize: 13.5, fontWeight: 600, letterSpacing: "0.04em", cursor: "pointer" }}>{pinNew ? "Crear PIN y entrar" : "Entrar"}</button>
      </div>
    </div>);
  }

  return (<div className="rootapp" style={{ height: "100dvh", maxHeight: "100vh", background: false ? `linear-gradient(${hexA(cfg.bg, 1 - (cfg.fondoOp || 14) / 100)}, ${hexA(cfg.bg, 1 - (cfg.fondoOp || 14) / 100)}), url(${cfg.fondoUrl}) center/cover fixed` : T.bg, display: "flex", flexDirection: "column", fontFamily: T.sans, color: T.text, maxWidth: 900, margin: "0 auto", overflowX: "hidden", width: "100%", boxShadow: "0 0 60px -30px rgba(27,26,22,.2)" }}>
    <style>{GLASS_CSS + (claro ? GLASS_CLARO : "")}</style>
    <div className="gbar" style={{ background: T.navy, color: "#fff", padding: "16px 18px 0", paddingTop: "max(16px, env(safe-area-inset-top))", borderBottom: `1px solid ${BRASS}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div><div style={{ fontSize: 9.5, fontWeight: 700, color: BRASS, letterSpacing: "0.22em", textTransform: "uppercase" }}>{cfg.eyebrow || "Privado"} · v27 · agenda-orden</div><div style={{ fontFamily: cfg.serif ? T.serif : T.sans, fontSize: 22, fontWeight: 600, letterSpacing: "0.01em", marginTop: 2 }}>{cfg.titulo || "Mi Asistente"}</div></div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <button className={"tswitch" + (claro ? " claro" : "")} role="switch" aria-checked={claro} aria-label="Modo claro u oscuro" title={claro ? "Pasar a oscuro" : "Pasar a claro"} onClick={() => saveCfg({ ...cfg, tema: claro ? "oscuro" : "claro" })}>
          <svg className="ts-s" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" /></svg>
          <svg className="ts-m" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" /></svg>
          <span className="ts-k" />
        </button>
        {vista === "chat" && <button onClick={() => setMsgs(msgs.slice(0, 1))} style={{ background: "transparent", border: "1px solid rgba(255,255,255,.22)", color: "rgba(255,255,255,.85)", borderRadius: 7, padding: "6px 12px", fontSize: 11, fontWeight: 600, letterSpacing: "0.03em", cursor: "pointer" }}>Limpiar</button>}
        </div>
      </div>

    </div>
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflowX: "hidden", zoom: (cfg.escala || 100) / 100 }}>
    {vista === "pagos" && <PagosBody pagos={pagos} obras={db.obras} filtroObra={filtroObra} setFiltroObra={setFiltroObra} exportar={exportarExcel} borrar={(id) => persistPagos((pagos || []).filter(p => p.id !== id))} onAdd={cargarPago} renombrarObra={renombrarObraPago} quitarObra={quitarObraPago} />}
    {vista === "cobros" && <CobrosBody cobros={cobros} obras={db.obras} filtroObra={filtroObraCobro} setFiltroObra={setFiltroObraCobro} exportar={exportarCobrosExcel} borrar={(id) => persistCobros((cobros || []).filter(c => c.id !== id))} onAdd={cargarCobro} onEditarFecha={(id, fecha) => persistCobros((cobros || []).map(c => c.id === id ? { ...c, fecha } : c))} />}
    {vista === "gastos" && <GastosBody gastos={gastos} onAdd={cargarGasto} exportar={exportarGastosExcel} borrar={(id) => persistGastos((gastos || []).filter(g => g.id !== id))} onFotoTicket={analizarTicket} leyendo={leyendoTicket} />}
    {vista === "caja" && <CajaBody caja={caja} gastos={gastos} pagos={pagos} cobros={cobros} onAdd={cargarCaja} borrar={(id) => persistCaja((caja || []).filter(c => c.id !== id))} marcar={marcarNoCaja} />}
    {vista === "resultados" && <ResultadosBody cobros={cobros} pagos={pagos} gastos={gastos} cierres={cierres} onCerrar={cerrarMes} onReabrir={reabrirMes} exportarPDF={exportarResultadosPDF} onSaldo={(mk, v) => { const n = { ...cierres }; if (v == null) delete n["saldo_" + mk]; else n["saldo_" + mk] = { valor: v, ts: Date.now() }; persistCierres(n); }} />}
    {vista === "proyectos" && <ProyectosBody proyectos={proyectos} sel={proySel} setSel={setProySel} guardar={persistProyectos} hablar={(n) => { setVista("chat"); setInput(`Sobre ${n}: `); }} pasarAObra={(p, obs) => { crearObra({ nombre: p.nombre, estado: "En curso", obs }); persistProyectos(proyRef.current.filter(x => x.id !== p.id)); setProySel(null); setVista("obras"); }} />}
    {vista === "reuniones" && <ReunionesBody proyectos={proyectos} guardarProyectos={persistProyectos} cargarJsPDF={cargarJsPDF} />}
    {vista === "obras" && <ObrasBody obras={db.obras} obraEdit={obraEdit} setObraEdit={setObraEdit} guardar={guardarObra} onNueva={() => setObraEdit({ _new: true, nombre: "", estado: "En curso", avance: 0, direccion: "" })} borrar={borrarObra} onUnificar={unificarObras} />}
    {vista === "contactos" && <ContactosBody contactos={contactos} onSave={persistContactos} />}
    {vista === "agenda" && <AgendaBody agenda={agenda} onAdd={agendarEvento} onDel={(id) => persistAgenda((agenda || []).filter(e => e.id !== id))} />}
    {vista === "entrenamiento" && <EntrenamientoBody inicio={entrenoInicio} hechas={entrenoHechas} onSetInicio={(f) => persistEntreno(f, entrenoHechas)} onToggle={toggleSesion} onToggleMultiple={toggleMultiple} />}
    {vista === "suplementos" && <SuplementosBody sel={suplSel} tomados={suplTomados} onToggleSel={toggleSuplSel} onToggleHoy={toggleSuplHoy} />}
    {vista === "ajustes" && <AjustesBody cfg={cfg} saveCfg={saveCfg} />}

    <div style={{ display: vista === "chat" ? "flex" : "none", flexDirection: "column", flex: 1, minHeight: 0 }}>
    <div ref={scrollRef} style={{ flex: 1, overflowY: "auto", overflowX: "hidden", padding: "16px 16px 8px" }}>
      {/* pantalla de inicio solo por voz: no se muestran textos escritos, solo el estado y los botones de acción (WhatsApp, PDF, mapa, mail, archivos) del asistente */}
      <div style={{ textAlign: "center", padding: "28px 10px 22px" }}>
        <div style={{ fontFamily: "'Playfair Display',serif", fontSize: 30, fontWeight: 700, color: T.text }}>Mi asistente</div>
        <div style={{ marginTop: 10, fontSize: 18, fontWeight: 700, color: convOn ? T.accent : T.muted }}>{convPend ? "👆 Tocá la pantalla una vez para empezar" : (escuchando || (convOn && convEst === "oyendo")) ? "🎙 Te escucho…" : (convOn && convEst === "transcribiendo") ? "✍️ Entendiendo…" : busy ? "💭 Pensando…" : vozHablando ? "🔊 Hablando…" : convOn ? "👂 Hablame, te escucho" : "Tocá y hablame"}</div>
      </div>
      {msgs.filter(m => m.role === "assistant" && (m.waLink || m.pdfUrl || m.mapUrl || m.mailUrl || (m.docs && m.docs.length) || (m.media && m.media.length))).slice(-3).map((m, i) => (<div key={i} style={{ display: "flex", justifyContent: "flex-start", marginBottom: 12 }}>
        <div style={{ maxWidth: "88%", minWidth: 0 }}>
          {m.waLink && <a href={m.waLink} target="_blank" rel="noreferrer" style={{ display: "inline-block", marginTop: 8, background: "#25D366", color: "#fff", borderRadius: 10, padding: "9px 14px", fontSize: 12.5, fontWeight: 700, textDecoration: "none" }}>📲 {m.waLabel || "Enviar por WhatsApp"}</a>}
          {m.pdfUrl && <a href={m.pdfUrl} download={m.pdfNombre || "documento.pdf"} style={{ display: "inline-block", marginTop: 8, background: "#B0894F", color: "#fff", borderRadius: 10, padding: "9px 14px", fontSize: 12.5, fontWeight: 700, textDecoration: "none" }}>📄 Ver / descargar PDF</a>}
          {m.mapUrl && <a href={m.mapUrl} target="_blank" rel="noreferrer" style={{ display: "inline-block", marginTop: 8, background: "#1A73E8", color: "#fff", borderRadius: 10, padding: "9px 14px", fontSize: 12.5, fontWeight: 700, textDecoration: "none" }}>🗺 {m.mapLabel || "Ver en Google Maps"}</a>}
          {m.mailUrl && <a href={m.mailUrl} style={{ display: "inline-block", marginTop: 8, background: "#EA4335", color: "#fff", borderRadius: 10, padding: "9px 14px", fontSize: 12.5, fontWeight: 700, textDecoration: "none" }}>✉️ {m.mailLabel || "Enviar mail"}</a>}
          {m.docs && m.docs.length > 0 && <div style={{ marginTop: 8 }}>{m.docs.map((d, j) => <a key={j} href={d.url} target="_blank" rel="noreferrer" download={d.nombre} style={{ display: "flex", alignItems: "center", gap: 9, background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, padding: "10px 12px", marginBottom: 6, textDecoration: "none" }}><span style={{ width: 30, height: 30, borderRadius: 7, background: T.al, color: T.text, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }}>📐</span><span style={{ flex: 1, minWidth: 0, fontSize: 12.5, fontWeight: 700, color: T.text, wordBreak: "break-word" }}>{d.nombre}</span><span style={{ color: BRASS, fontWeight: 700, fontSize: 11.5 }}>Abrir ↗</span></a>)}</div>}
          {m.media && m.media.length > 0 && <div style={{ marginTop: 8 }}>{m.mediaTipo === "videos" ? m.media.map((u, j) => <video key={j} src={u} controls playsInline style={{ width: "100%", borderRadius: 10, marginBottom: 8, background: "#000" }} />) : <div style={{ display: "grid", gridTemplateColumns: m.media.length === 1 ? "1fr" : "1fr 1fr", gap: 6 }}>{m.media.map((u, j) => <a key={j} href={u} target="_blank" rel="noreferrer" download><img src={u} alt="" onLoad={scrollBottom} style={{ width: "100%", borderRadius: 10, border: `1px solid ${T.border}`, display: "block" }} /></a>)}</div>}</div>}
        </div>
      </div>))}
    </div>

    <div style={{ padding: "10px 14px 14px", paddingBottom: "max(14px, env(safe-area-inset-bottom))", borderTop: `1px solid ${T.border}`, background: T.bg }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8, flexWrap: "wrap" }}>
        <button className={"pill" + (useSearch ? " on" : "")} onClick={() => setUseSearch(v => !v)}><span className="gem sm"><Icono n="buscar" size={15} /></span>Buscar en internet</button>
        <input ref={chatFileRef} type="file" accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.dwg,.dxf" multiple onChange={subirEnChat} style={{ display: "none" }} />
        <button className="pill" onClick={() => chatFileRef.current && chatFileRef.current.click()}><span className="gem sm"><Icono n="clip" size={15} /></span>Foto / archivo</button>
        <input ref={modeloRef} type="file" accept=".docx" onChange={subirModelo} style={{ display: "none" }} />
        <button className="pill" onClick={() => modeloRef.current && modeloRef.current.click()}><span className="gem sm"><Icono n="modelos" size={15} /></span>Subir modelo</button>
        <button className={"pill" + (vozOn ? " on" : "")} onClick={() => setVozOn(v => !v)}><span className="gem sm"><Icono n="altavoz" size={15} /></span>Voz {vozOn ? "activada" : ""}</button>
        {modelo && <span style={{ fontSize: 10.5, color: T.muted }}>Modelo activo: {modelo.nombre}</span>}
      </div>
      {adjPend.length > 0 && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>{adjPend.map((a, i) => <span key={i} style={{ background: T.al, borderRadius: 7, padding: "5px 9px", fontSize: 11, color: T.accent, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 5 }}>{a.kind === "image" ? "🖼" : a.kind === "texto" ? "📊" : "📄"} {a.nombre.slice(0, 22)} <span onClick={() => setAdjPend(p => p.filter((_, j) => j !== i))} style={{ cursor: "pointer", color: T.muted }}>✕</span></span>)}</div>}
      <button onClick={conversar} className={"ptt" + (convOn ? " rec" : "")} style={{ marginBottom: 8 }} title="Conversación manos libres: hablás, a los 3 segundos se envía solo, contesta en voz alta y vuelve a escucharte">
        <span className="gem big"><Icono n="altavoz" size={28} /></span>
        <span className="pt">{convOn ? "Conversación activa: hablá y a los 3 s se envía (tocá para terminar)" : "Conversar sin tocar nada"}</span>
      </button>
      <button className={"ptt" + (escuchando ? " rec" : "") + (pttCuenta ? " cnt" : "")} title="Tocá para empezar a hablar y tocá de nuevo cuando termines"
        onClick={() => {
          if (pttTimerRef.current) { clearInterval(pttTimerRef.current); pttTimerRef.current = null; setPttCuenta(0); if (recRef.current && pttArmRef.current) pttArmRef.current(); return; } // tocó durante la cuenta: sigue grabando
          if (escuchando) { if (pttSoltarRef.current) pttSoltarRef.current(); else if (recRef.current) { try { recRef.current.stop(); } catch { } } return; } // terminó de hablar: cuenta de 3 s y envía
          dictar(true);
        }}>
        <span className="gem big"><Icono n="mic" size={28} /></span>
        <span className="pt">{pttCuenta ? `Enviando en ${pttCuenta}… (tocá para seguir hablando)` : escuchando ? "Escuchando… tocá cuando termines" : "Tocá para hablar"}</span>
      </button>
      {adjPend.length > 0 && <button className="gbtn send" onClick={() => enviar()} disabled={busy} style={{ padding: "12px 16px", width: "100%" }}><span className="gem sm"><Icono n="enviar" size={15} /></span>Enviar lo adjuntado</button>}
    </div>
    </div>
    </div>
    {masAbierto && <div className="masov" onClick={() => setMasAbierto(false)}><div className="massheet" onClick={e => e.stopPropagation()}>
      {NAV_MAS.map(([id, lb]) => { const c = cntDe(id); return <button key={id} className={"masit" + (vista === id ? " on" : "")} onClick={() => { setVista(id); if (id === "proyectos") setProySel(null); setMasAbierto(false); }}><span className="gem"><Icono n={id} size={22} /></span><span className="tl">{lb}</span></button>; })}
    </div></div>}
    <nav className="rail" aria-label="Secciones">
      {[...NAV_PRINC, ...NAV_MAS].map(([id, lb]) => { const c = cntDe(id); return <button key={id} className={"tabg" + (vista === id ? " on" : "")} aria-current={vista === id ? "page" : "false"} onClick={() => { setVista(id); if (id === "proyectos") setProySel(null); }} style={{ color: (id === "chat" && chatUnread > 0) ? "#FF6B6B" : undefined }}>{id === "chat" && chatUnread > 0 && <span className="bdg">{chatUnread > 99 ? "99+" : chatUnread}</span>}{c ? <span className="bdg c">{c}</span> : null}<span className="gem"><Icono n={id} size={22} /></span><span className="tl">{lb}</span></button>; })}
    </nav>
    <nav className="bnav"><div className="in">
      {NAV_PRINC.map(([id, lb]) => { const c = cntDe(id); return <button key={id} className={"tabg" + (vista === id ? " on" : "")} aria-current={vista === id ? "page" : "false"} onClick={() => { setVista(id); if (id === "proyectos") setProySel(null); }} style={{ color: (id === "chat" && chatUnread > 0) ? "#FF6B6B" : undefined }}>{id === "chat" && chatUnread > 0 && <span className="bdg">{chatUnread > 99 ? "99+" : chatUnread}</span>}<span className="gem"><Icono n={id} size={22} /></span>{c ? <span className="bdg c">{c}</span> : null}<span className="tl">{lb}</span></button>; })}
      <button className={"tabg" + (NAV_MAS.some(x => x[0] === vista) ? " on" : "")} onClick={() => setMasAbierto(v => !v)}><span className="gem"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></svg></span><span className="tl">Más</span></button>
    </div></nav>
  </div>);
}

function Icono({ n, size = 20 }) {
  const p = {
    chat: <path d="M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7A8.38 8.38 0 0 1 4 11.5 8.5 8.5 0 0 1 12.5 3 8.38 8.38 0 0 1 21 11.5z" />,
    pagos: <React.Fragment><line x1="12" y1="2" x2="12" y2="22" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></React.Fragment>,
    gastos: <React.Fragment><polyline points="23 18 13.5 8.5 8.5 13.5 1 6" /><polyline points="17 18 23 18 23 12" /></React.Fragment>,
    agenda: <React.Fragment><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></React.Fragment>,
    archivos: <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />,
    modelos: <React.Fragment><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></React.Fragment>,
    obras: <path d="M4 21V9l8-5 8 5v12M9 21v-6h6v6" />,
    ajustes: <React.Fragment><line x1="4" y1="21" x2="4" y2="14" /><line x1="4" y1="10" x2="4" y2="3" /><line x1="12" y1="21" x2="12" y2="12" /><line x1="12" y1="8" x2="12" y2="3" /><line x1="20" y1="21" x2="20" y2="16" /><line x1="20" y1="12" x2="20" y2="3" /><line x1="1" y1="14" x2="7" y2="14" /><line x1="9" y1="8" x2="15" y2="8" /><line x1="17" y1="16" x2="23" y2="16" /></React.Fragment>,
    contactos: <React.Fragment><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></React.Fragment>,
    cobros: <React.Fragment><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6 10v.01M18 14v.01" /></React.Fragment>,
    caja: <React.Fragment><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M16 3H8l-1 4h10z" /><path d="M12 11v5M10 13h4" /></React.Fragment>,
    resultados: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
    proyectos: <React.Fragment><rect x="3" y="4" width="8" height="7" rx="1.5" /><rect x="13" y="4" width="8" height="7" rx="1.5" /><rect x="3" y="13" width="8" height="7" rx="1.5" /><rect x="13" y="13" width="8" height="7" rx="1.5" /></React.Fragment>,
    reuniones: <React.Fragment><path d="M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" /><path d="M19 10v1a7 7 0 0 1-14 0v-1" /><line x1="12" y1="18" x2="12" y2="22" /></React.Fragment>,
    buscar: <React.Fragment><circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.5" y2="16.5" /></React.Fragment>,
    clip: <path d="M21.4 11.1l-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5" />,
    altavoz: <React.Fragment><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" /><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" /></React.Fragment>,
    mic: <React.Fragment><path d="M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" /><path d="M19 10v1a7 7 0 0 1-14 0v-1" /><line x1="12" y1="18" x2="12" y2="22" /></React.Fragment>,
    enviar: <React.Fragment><line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" /></React.Fragment>,
    camaras: <React.Fragment><path d="M23 7l-7 5 7 5V7z" /><rect x="1" y="5" width="15" height="14" rx="2" ry="2" /></React.Fragment>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ display: "block" }}>{p[n] || null}</svg>;
}

function PagosBody({ pagos, obras, filtroObra, setFiltroObra, exportar, borrar, onAdd, renombrarObra, quitarObra }) {
  const [form, setForm] = useState(null);
  const [editandoObras, setEditandoObras] = useState(false);
  const [nombresEdit, setNombresEdit] = useState({});
  const mesActual = hoyStr().slice(3);
  const [mesVer, setMesVer] = useState(mesActual);
  const listaObra = (pagos || []).filter(p => !filtroObra || p.obra === filtroObra).sort((a, b) => (b.ts || 0) - (a.ts || 0));
  const lista = listaObra.filter(p => mesKeyDe(p.fecha) === mesVer);
  const obrasUnicas = [...new Set((pagos || []).map(p => p.obra).filter(Boolean))];
  const totalPend = lista.filter(p => p.estado === "pendiente").reduce((a, p) => a + (p.monto || 0), 0);
  const totalPag = lista.filter(p => p.estado === "pagado").reduce((a, p) => a + (p.monto || 0), 0);
  const meses = agruparPorMes(listaObra, "monto");
  const grupoVer = meses.find(m => m.key === mesVer);
  function guardar() {
    if (!form.persona?.trim()) { alert("Poné al menos a quién le pagaste."); return; }
    onAdd({ persona: form.persona.trim(), monto: form.monto, obra: form.obra || "", estado: form.estado || "pendiente", metodo: form.metodo || "", nota: form.nota || "", fecha: form.fecha || undefined });
    setForm(null);
  }
  return (<div style={{ flex: 1, overflowY: "auto", padding: "14px 16px 24px" }}>
    {!form && <button onClick={() => setForm({ persona: "", monto: "", obra: "", estado: "pendiente", metodo: "", nota: "" })} style={{ width: "100%", background: T.accent, color: "#fff", border: "none", borderRadius: 11, padding: "13px", fontSize: 14, fontWeight: 700, cursor: "pointer", marginBottom: 14 }}>＋ Cargar pago a mano</button>}
    {form && <div style={{ background: T.card, border: `1px solid ${BRASS}`, borderRadius: 12, padding: 13, marginBottom: 14 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 9 }}>Nuevo pago</div>
      <input value={form.persona} onChange={e => setForm({ ...form, persona: e.target.value })} placeholder="¿A quién? (ej: Humberto)" style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text, marginBottom: 8, boxSizing: "border-box" }} />
      <input value={form.monto} onChange={e => setForm({ ...form, monto: miles(e.target.value) })} placeholder="Monto" inputMode="numeric" style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text, marginBottom: 8, boxSizing: "border-box" }} />
      <div style={{ fontSize: 10.5, color: T.sub, fontWeight: 700, textTransform: "uppercase", marginBottom: 6 }}>Fecha de pago</div>
      <input type="date" value={fechaAIso(form.fecha) || fechaAIso(hoyStr())} onChange={e => setForm({ ...form, fecha: isoAFecha(e.target.value) })} style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text, marginBottom: 8, boxSizing: "border-box" }} />
      {(() => {
        const extras = ["Valeria", "Valentina"];
        const nombresObras = (obras || []).map(o => o.nombre).filter(Boolean);
        const opciones = [...nombresObras, ...extras.filter(e => !nombresObras.includes(e))];
        return (<select value={form.obra} onChange={e => setForm({ ...form, obra: e.target.value })} style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text, marginBottom: 8, boxSizing: "border-box" }}>
          <option value="">Obra (opcional)</option>
          {opciones.map(nombre => <option key={nombre} value={nombre}>{nombre}</option>)}
        </select>);
      })()}
      <div style={{ display: "flex", gap: 7, marginBottom: 8 }}>
        {[["pendiente", "Pendiente"], ["pagado", "Pagado"]].map(([k, l]) => <button key={k} onClick={() => setForm({ ...form, estado: k })} style={{ flex: 1, background: form.estado === k ? T.navy : T.bg, color: form.estado === k ? "#fff" : T.sub, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>{l}</button>)}
      </div>
      <input value={form.metodo} onChange={e => setForm({ ...form, metodo: e.target.value })} placeholder="Método (ej: efectivo, transferencia)" style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text, marginBottom: 8, boxSizing: "border-box" }} />
      <input value={form.nota} onChange={e => setForm({ ...form, nota: e.target.value })} placeholder="Nota (opcional)" style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text, marginBottom: 10, boxSizing: "border-box" }} />
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={() => setForm(null)} style={{ flex: 1, background: "none", color: T.sub, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Cancelar</button>
        <button onClick={guardar} style={{ flex: 2, background: T.accent, color: "#fff", border: "none", borderRadius: 9, padding: "11px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Guardar</button>
      </div>
    </div>}
    <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
      <select value={filtroObra} onChange={e => setFiltroObra(e.target.value)} style={{ flex: 1, background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, padding: "10px 12px", fontSize: 16, color: T.text }}>
        <option value="">Todas las obras</option>
        {obrasUnicas.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
      <button onClick={exportar} style={{ background: T.accent, color: "#fff", border: "none", borderRadius: T.rsm, padding: "0 16px", fontSize: 12.5, fontWeight: 600, letterSpacing: "0.03em", cursor: "pointer", whiteSpace: "nowrap" }}>Exportar Excel</button>
    </div>
    {obrasUnicas.length > 0 && <button onClick={() => setEditandoObras(v => !v)} style={{ background: "none", border: "none", color: T.sub, fontSize: 12, fontWeight: 600, cursor: "pointer", padding: 0, marginBottom: 12, textDecoration: "underline" }}>{editandoObras ? "Cerrar edición de obras" : "✎ Editar / borrar nombres de obra"}</button>}
    {editandoObras && <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 11, padding: 12, marginBottom: 14 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 8 }}>Nombres de obra usados en Pagos</div>
      {obrasUnicas.map(o => (<div key={o} style={{ display: "flex", gap: 6, marginBottom: 7 }}>
        <input defaultValue={o} onChange={e => setNombresEdit(prev => ({ ...prev, [o]: e.target.value }))} style={{ flex: 1, background: T.bg, border: `1px solid ${T.border}`, borderRadius: 8, padding: "9px 10px", fontSize: 14, color: T.text, minWidth: 0 }} />
        <button onClick={() => { renombrarObra(o, nombresEdit[o] != null ? nombresEdit[o] : o); }} style={{ background: T.al, color: T.text, border: "none", borderRadius: 8, padding: "0 12px", fontSize: 12, fontWeight: 700, cursor: "pointer", flexShrink: 0 }}>Guardar</button>
        <button onClick={() => quitarObra(o)} style={{ background: "none", color: "#B03A3A", border: "1px solid #B03A3A", borderRadius: 8, padding: "0 12px", fontSize: 12, fontWeight: 700, cursor: "pointer", flexShrink: 0 }}>Borrar</button>
      </div>))}
      <div style={{ fontSize: 10.5, color: T.muted, marginTop: 4, lineHeight: 1.5 }}>"Guardar" cambia el nombre en todos los pagos que lo usan (sirve para corregir errores de tipeo o unificar duplicados). "Borrar" saca ese nombre; los pagos quedan sin obra, no se borran.</div>
    </div>}
    <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
      <div style={{ flex: 1, background: T.card, border: `1px solid ${T.border}`, borderRadius: T.rsm, padding: "12px 14px" }}><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.1em" }}>Pendiente {mesVer === mesActual ? "(este mes)" : ""}</div><div style={{ fontFamily: T.serif, fontSize: 21, fontWeight: 600, color: "#9A6B1E", marginTop: 3 }}>${totalPend.toLocaleString("es-AR")}</div></div>
      <div style={{ flex: 1, background: T.card, border: `1px solid ${T.border}`, borderRadius: T.rsm, padding: "12px 14px" }}><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.1em" }}>Pagado {mesVer === mesActual ? "(este mes)" : ""}</div><div style={{ fontFamily: T.serif, fontSize: 21, fontWeight: 600, color: T.accent, marginTop: 3 }}>${totalPag.toLocaleString("es-AR")}</div></div>
    </div>

    {meses.length > 0 && <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 8 }}>Historial por mes</div>
      <div style={{ display: "flex", gap: 7, overflowX: "auto", paddingBottom: 4 }}>
        {meses.map(m => { const activo = m.key === mesVer; const nombreMes = MESES_LARGOS[m.mes - 1]?.slice(0, 3) || m.mes; return (<button key={m.key} onClick={() => setMesVer(m.key)} style={{ flexShrink: 0, background: activo ? T.navy : T.card, color: activo ? "#fff" : T.text, border: `1px solid ${activo ? T.navy : T.border}`, borderRadius: 10, padding: "9px 12px", cursor: "pointer", textAlign: "left" }}>
          <div style={{ fontSize: 11, fontWeight: 700 }}>{nombreMes} '{String(m.anio).padStart(2, "0")}</div>
          <div style={{ fontSize: 12.5, fontWeight: 800, marginTop: 2 }}>${m.total.toLocaleString("es-AR")}</div>
        </button>); })}
      </div>
    </div>}

    <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 8 }}>{mesVer === mesActual ? "Este mes" : `${MESES_LARGOS[(grupoVer?.mes || 1) - 1]} '${String(grupoVer?.anio || 0).padStart(2, "0")}`}{grupoVer ? ` · ${grupoVer.items.length}` : ""}</div>
    {lista.length === 0 && <div style={{ textAlign: "center", color: T.muted, fontSize: 13, padding: "40px 18px", lineHeight: 1.6 }}>{mesVer === mesActual ? <>Todavía no cargaste pagos este mes.<br />Desde el Chat, decime por ejemplo:<br /><span style={{ color: T.sub }}>"cargá un pago a Humberto en Castores 475 de 50000 en efectivo"</span></> : "Sin pagos ese mes."}</div>}
    {lista.map(p => (<div key={p.id} style={{ background: T.card, border: `1px solid ${T.border}`, borderLeft: `2px solid ${p.estado === "pagado" ? T.accent : "#B98A2E"}`, borderRadius: T.rsm, padding: "12px 14px", marginBottom: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: T.text }}>{p.persona || "—"} · <span style={{ fontFamily: T.serif, fontWeight: 600 }}>${(p.monto || 0).toLocaleString("es-AR")}</span></div>
          <div style={{ fontSize: 12, color: T.sub, marginTop: 3 }}>{p.obra || "sin obra"} · {p.fecha}{p.metodo ? ` · ${p.metodo}` : ""}{p.nota ? ` · ${p.nota}` : ""}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
          <span style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: p.estado === "pagado" ? T.accent : "#B98A2E", border: `1px solid ${p.estado === "pagado" ? T.accent : "#B98A2E"}`, borderRadius: 5, padding: "2px 7px" }}>{p.estado}</span>
          <button onClick={() => borrar(p.id)} style={{ background: "none", border: "none", color: T.muted, fontSize: 12, cursor: "pointer" }}>✕</button>
        </div>
      </div>
    </div>))}
  </div>);
}

function AgendaBody({ agenda, onAdd, onDel }) {
  const [f, setF] = useState({ fecha: "", hora: "", titulo: "", nota: "", tipo: "evento", monto: "" });
  // Ordena por fecha/hora REALES (no como texto) — así el más próximo va primero
  // sin importar si tiene año, o si un evento lejano en el tiempo pero con
  // números de día/mes más chicos quedaba antes por error.
  const lista = (agenda || []).slice().sort((a, b) => fechaAOrden(a.fecha, a.hora) - fechaAOrden(b.fecha, b.hora));
  return (<div style={{ flex: 1, overflowY: "auto", padding: "14px 16px 24px" }}>
    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 12, padding: 13, marginBottom: 14 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 9 }}>Nuevo evento</div>
      <div style={{ display: "flex", gap: 7, marginBottom: 8 }}>
        {[["evento", "📅 Evento"], ["pago", "💰 Pago a realizar"]].map(([k, l]) => <button key={k} onClick={() => setF({ ...f, tipo: k })} style={{ flex: 1, background: f.tipo === k ? T.navy : T.bg, color: f.tipo === k ? "#fff" : T.sub, border: `1px solid ${T.border}`, borderRadius: 9, padding: "9px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>{l}</button>)}
      </div>
      <div style={{ display: "flex", gap: 7, marginBottom: 8 }}>
        <input type="date" value={fechaAIso(f.fecha)} onChange={e => setF({ ...f, fecha: isoAFecha(e.target.value) })} aria-label="Fecha" style={{ flex: 1, background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px", fontSize: 16, color: T.text }} />
        {f.tipo === "evento" && <input type="time" value={f.hora || ""} onChange={e => setF({ ...f, hora: e.target.value })} aria-label="Hora" style={{ width: 78, background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px", fontSize: 16, color: T.text }} />}
      </div>
      <input value={f.titulo} onChange={e => setF({ ...f, titulo: e.target.value })} placeholder={f.tipo === "pago" ? "¿A quién le tenés que pagar?" : "Título (ej: Reunión con Belfast)"} style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px", fontSize: 16, color: T.text, marginBottom: 8, boxSizing: "border-box" }} />
      {f.tipo === "pago" && <input value={f.monto} onChange={e => setF({ ...f, monto: miles(e.target.value) })} placeholder="Monto" inputMode="numeric" style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px", fontSize: 16, color: T.text, marginBottom: 8, boxSizing: "border-box" }} />}
      <input value={f.nota} onChange={e => setF({ ...f, nota: e.target.value })} placeholder="Nota (opcional)" style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px", fontSize: 16, color: T.text, marginBottom: 10, boxSizing: "border-box" }} />
      <button onClick={() => { if (!f.titulo.trim()) { alert(f.tipo === "pago" ? "Poné a quién." : "Poné un título."); return; } onAdd({ ...f, fecha: f.fecha || hoyStr() }); setF({ fecha: "", hora: "", titulo: "", nota: "", tipo: f.tipo, monto: "" }); }} style={{ width: "100%", background: T.navy, color: "#fff", border: `1px solid ${BRASS}`, borderRadius: 9, padding: "11px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>＋ {f.tipo === "pago" ? "Agendar pago" : "Agendar"}</button>
    </div>
    {lista.length === 0 && <div style={{ textAlign: "center", color: T.muted, fontSize: 13, padding: "30px 18px", lineHeight: 1.6 }}>Agenda vacía.<br />Desde el Chat podés decir: <span style={{ color: T.sub }}>"agendá reunión con Belfast el jueves a las 10"</span></div>}
    {lista.map(e => (<div key={e.id} style={{ background: T.card, border: `1px solid ${T.border}`, borderLeft: `3px solid ${e.tipo === "pago" ? "#9A6B1E" : BRASS}`, borderRadius: 10, padding: "11px 13px", marginBottom: 8, display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 11, fontWeight: 800, color: e.tipo === "pago" ? "#9A6B1E" : BRASS }}>{e.fecha}{e.hora ? ` · ${e.hora}` : ""}{e.tipo === "pago" ? " · PAGO" : ""}</div>
        <div style={{ fontSize: 14, fontWeight: 700, color: T.text, marginTop: 2 }}>{e.tipo === "pago" ? `💰 ${e.titulo}${e.monto ? ` — $${Number(e.monto).toLocaleString("es-AR")}` : ""}` : e.titulo}</div>
        {e.nota && <div style={{ fontSize: 12, color: T.sub, marginTop: 2 }}>{e.nota}</div>}
      </div>
      <button onClick={() => onDel(e.id)} style={{ background: "none", border: "none", color: T.muted, fontSize: 13, cursor: "pointer" }}>✕</button>
    </div>))}
  </div>);
}

function EntrenamientoBody({ inicio, hechas, onSetInicio, onToggle, onToggleMultiple }) {
  const [expandida, setExpandida] = useState(null);
  const sesiones = React.useMemo(() => generarCalendarioPlan(inicio), [inicio]);
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const totalHechas = sesiones.filter(s => hechas[s.id]).length;
  const proxima = sesiones.find(s => !hechas[s.id]);
  return (<div style={{ flex: 1, overflowY: "auto", padding: "14px 16px 24px" }}>
    <div style={{ background: T.navy, borderRadius: 12, padding: "14px 16px", marginBottom: 12, fontFamily: T.serif, fontSize: 14.5, fontWeight: 600, color: "#fff", lineHeight: 1.5 }}>
      💪 {fraseDelDia(totalHechas, sesiones.length, proxima)}
    </div>
    <div style={{ background: "rgba(180,80,40,.08)", border: "1px solid rgba(180,80,40,.35)", borderRadius: 12, padding: 13, marginBottom: 14, fontSize: 12, lineHeight: 1.6, color: T.text }}>
      ⚠️ <b>Antes de arrancar:</b> plan armado siguiendo tu indicación de Ortopedia (Dr. Miranda, Fund. Favaloro): fortalecimiento isométrico de core y glúteos, movilidad de caderas, y elongación de psoas/isquiotibiales/gemelos. No reemplaza el seguimiento en persona. Si algún ejercicio te genera dolor (no solo cansancio), paralo y consultá.
    </div>

    <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
      <div style={{ flex: 1, background: T.card, border: `1px solid ${T.border}`, borderRadius: T.rsm, padding: "12px 14px" }}>
        <div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.1em" }}>Progreso</div>
        <div style={{ fontFamily: T.serif, fontSize: 21, fontWeight: 600, color: T.accent, marginTop: 3 }}>{totalHechas}/18</div>
      </div>
      <div style={{ flex: 1.6, background: T.card, border: `1px solid ${T.border}`, borderRadius: T.rsm, padding: "12px 14px" }}>
        <div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.1em" }}>Próxima sesión</div>
        <div style={{ fontSize: 14, fontWeight: 700, color: T.text, marginTop: 3 }}>{proxima ? `${fmtFechaCorta(new Date(proxima.fecha + "T00:00:00"))} · Semana ${proxima.semana} · Sesión ${proxima.tipo}` : "¡Plan completo! 🎉"}</div>
      </div>
    </div>

    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 12, padding: 13, marginBottom: 16 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 8 }}>Empezar el plan</div>
      <div style={{ fontSize: 11.5, color: T.muted, marginBottom: 8, lineHeight: 1.5 }}>3 sesiones por semana (lunes / miércoles / viernes), alternando A y B, durante 6 semanas. Elegí desde cuándo arrancar:</div>
      <input type="date" value={inicio || ""} onChange={e => onSetInicio(e.target.value)} style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px", fontSize: 16, color: T.text, boxSizing: "border-box" }} />
    </div>

    {[1, 2, 3, 4, 5, 6].map(sem => (<div key={sem} style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 11, fontWeight: 800, color: BRASS, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>Semana {sem}</div>
      {sesiones.filter(s => s.semana === sem).map(s => {
        const hecha = !!hechas[s.id];
        const fSes = new Date(s.fecha + "T00:00:00");
        const esHoy = fSes.getTime() === hoy.getTime();
        const abierta = expandida === s.id;
        const exHechos = s.ejercicios.filter((e, i) => hechas[`${s.id}-ex${i}`]).length;
        function toggleEjercicio(i) {
          const key = `${s.id}-ex${i}`;
          const nuevoValor = !hechas[key];
          const updates = { [key]: nuevoValor };
          const totalConEste = s.ejercicios.filter((e, j) => j === i ? nuevoValor : hechas[`${s.id}-ex${j}`]).length;
          updates[s.id] = totalConEste === s.ejercicios.length;
          onToggleMultiple(updates);
        }
        function toggleSesionCompleta() {
          const nuevoValor = !hecha;
          const updates = { [s.id]: nuevoValor };
          s.ejercicios.forEach((e, i) => { updates[`${s.id}-ex${i}`] = nuevoValor; });
          onToggleMultiple(updates);
        }
        return (<div key={s.id} style={{ background: T.card, border: `1px solid ${hecha ? T.accent : (esHoy ? BRASS : T.border)}`, borderLeft: `3px solid ${hecha ? T.accent : BRASS}`, borderRadius: 10, padding: "11px 13px", marginBottom: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, cursor: "pointer" }} onClick={() => setExpandida(abierta ? null : s.id)}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: hecha ? T.accent : T.text }}>{fmtFechaCorta(fSes)}{esHoy ? " · HOY" : ""} · Sesión {s.tipo}</div>
              <div style={{ fontSize: 10.5, color: T.muted, marginTop: 1 }}>{exHechos}/{s.ejercicios.length} ejercicios{hecha ? " · ✓ hecha" : ""}</div>
            </div>
            <button onClick={(ev) => { ev.stopPropagation(); toggleSesionCompleta(); }} style={{ flexShrink: 0, width: 30, height: 30, borderRadius: "50%", border: `2px solid ${hecha ? T.accent : T.border}`, background: hecha ? T.accent : "none", color: "#fff", fontSize: 15, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>{hecha ? "✓" : ""}</button>
          </div>
          {abierta && <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${T.border}` }}>
            {s.ejercicios.map((e, i) => { const exKey = `${s.id}-ex${i}`; const exHecho = !!hechas[exKey]; return (<div key={i} style={{ display: "flex", gap: 9, marginBottom: 12 }}>
              <button onClick={() => toggleEjercicio(i)} style={{ flexShrink: 0, width: 22, height: 22, marginTop: 1, borderRadius: 6, border: `2px solid ${exHecho ? T.accent : T.border}`, background: exHecho ? T.accent : "none", color: "#fff", fontSize: 13, fontWeight: 800, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", padding: 0 }}>{exHecho ? "✓" : ""}</button>
              <div style={{ opacity: exHecho ? 0.55 : 1 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: T.text, textDecoration: exHecho ? "line-through" : "none" }}>{e.n} {e.series ? <span style={{ color: BRASS, fontWeight: 700 }}>· {e.series}</span> : null}</div>
                <div style={{ fontSize: 11.5, color: T.sub, marginTop: 2, lineHeight: 1.5 }}>{e.desc}</div>
                {e.nota && <div style={{ fontSize: 10.5, color: T.muted, marginTop: 2, fontStyle: "italic" }}>{e.nota}</div>}
              </div>
            </div>); })}
          </div>}
        </div>);
      })}
    </div>))}
  </div>);
}

const SUPLEMENTOS = [
  { id: "d3", n: "Vitamina D3", para: "Salud ósea y de los discos, absorción de calcio, función muscular.", dosis: "1000-2000 UI/día es un rango habitual — pero esta es la que MÁS conviene pedir por análisis de sangre antes, porque la dosis correcta depende de tu nivel actual (muchos adultos de 51+ están con déficit sin saberlo).", nota: "La más recomendable de pedir a un médico con un análisis primero." },
  { id: "magnesio", n: "Magnesio (citrato o glicinato)", para: "Relajación muscular, calambres, calidad de sueño — útil si entrenás y tenés tensión lumbar.", dosis: "300-400 mg/día, tomado a la noche.", nota: "El glicinato se tolera mejor que el óxido (menos efecto laxante)." },
  { id: "omega3", n: "Omega 3 (EPA/DHA)", para: "Efecto antiinflamatorio general, salud articular y cardiovascular.", dosis: "1-2 g/día combinados de EPA+DHA, con las comidas.", nota: "Si tomás anticoagulantes, consultá antes — puede potenciarlos." },
  { id: "colageno", n: "Colágeno hidrolizado + Vitamina C", para: "El disco intervertebral y los tendones son en gran parte colágeno — hay estudios que asocian esta combinación con mejor salud del tejido conectivo.", dosis: "10-15 g de colágeno + vitamina C, idealmente 30-60 min antes de entrenar.", nota: "Evidencia todavía moderada, pero es de bajo riesgo." },
  { id: "proteina", n: "Proteína (whey o vegetal)", para: "Mantener masa muscular a los 51 (a partir de esta edad se pierde masa muscular más rápido si no se refuerza), recuperación después de entrenar.", dosis: "20-30 g por toma, 1-2 tomas al día según cuánta proteína ya comés en las comidas.", nota: "No es un reemplazo de comida, es un complemento." },
  { id: "creatina", n: "Creatina monohidratada", para: "Fuerza y rendimiento muscular — uno de los suplementos con más evidencia científica, seguro para adultos sanos.", dosis: "3-5 g/día, cualquier momento del día (no hace falta 'carga').", nota: "Tomar con buena hidratación." },
];
function SuplementosBody({ sel, tomados, onToggleSel, onToggleHoy }) {
  const hoyKey = new Date().toDateString();
  const listaHoy = tomados[hoyKey] || [];
  const seleccionados = SUPLEMENTOS.filter(s => sel.includes(s.id));
  return (<div style={{ flex: 1, overflowY: "auto", padding: "14px 16px 24px" }}>
    <div style={{ background: "rgba(180,80,40,.08)", border: "1px solid rgba(180,80,40,.35)", borderRadius: 12, padding: 13, marginBottom: 14, fontSize: 12, lineHeight: 1.6, color: T.text }}>
      ⚠️ Esto es información general, no una indicación médica. Antes de empezar cualquier suplemento, sobre todo si tomás alguna medicación, consultá con tu médico o un nutricionista — algunos (como el Omega 3) pueden interactuar con otros tratamientos.
    </div>

    {seleccionados.length > 0 && <div style={{ background: T.navy, borderRadius: 12, padding: "14px 16px", marginBottom: 16 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: BRASS, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 10 }}>Hoy tenés que tomar</div>
      {seleccionados.map(s => { const tomado = listaHoy.includes(s.id); return (<div key={s.id} onClick={() => onToggleHoy(s.id)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderBottom: `1px solid rgba(255,255,255,.1)`, cursor: "pointer" }}>
        <div style={{ flexShrink: 0, width: 22, height: 22, borderRadius: 6, border: `2px solid ${tomado ? BRASS : "rgba(255,255,255,.3)"}`, background: tomado ? BRASS : "none", color: "#1B1A16", fontSize: 13, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>{tomado ? "✓" : ""}</div>
        <span style={{ fontSize: 14, fontWeight: 700, color: "#fff", textDecoration: tomado ? "line-through" : "none", opacity: tomado ? 0.55 : 1 }}>{s.n}</span>
      </div>); })}
      {listaHoy.length === seleccionados.length && <div style={{ fontSize: 12, color: BRASS, fontWeight: 700, marginTop: 10 }}>✓ Ya tomaste todo lo de hoy.</div>}
    </div>}
    {seleccionados.length === 0 && <div style={{ textAlign: "center", color: T.muted, fontSize: 12.5, padding: "10px 4px 20px", lineHeight: 1.6 }}>Todavía no elegiste cuáles vas a tomar. Tocá "＋ Lo voy a tomar" en los que decidas, y te van a aparecer acá arriba como recordatorio diario.</div>}

    <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 9 }}>Todos los suplementos</div>
    {SUPLEMENTOS.map((s) => { const elegido = sel.includes(s.id); return (<div key={s.id} style={{ background: T.card, border: `1px solid ${elegido ? BRASS : T.border}`, borderLeft: `3px solid ${BRASS}`, borderRadius: 10, padding: "13px 14px", marginBottom: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 6 }}>
        <div style={{ fontSize: 14.5, fontWeight: 800, color: T.text }}>{s.n}</div>
        <button onClick={() => onToggleSel(s.id)} style={{ flexShrink: 0, background: elegido ? BRASS : "none", color: elegido ? "#1B1A16" : T.sub, border: `1px solid ${elegido ? BRASS : T.border}`, borderRadius: 8, padding: "6px 10px", fontSize: 11, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>{elegido ? "✓ Lo tomo" : "＋ Lo voy a tomar"}</button>
      </div>
      <div style={{ fontSize: 12, color: T.sub, marginBottom: 6, lineHeight: 1.5 }}>{s.para}</div>
      <div style={{ fontSize: 12, color: T.text, marginBottom: 4 }}><b style={{ color: BRASS }}>Dosis orientativa:</b> {s.dosis}</div>
      <div style={{ fontSize: 11, color: T.muted, fontStyle: "italic" }}>{s.nota}</div>
    </div>); })}
  </div>);
}

function ArchivosBody({ archivos, cat, setCat, archRef, subir, subiendo, borrar }) {
  const CATS = ["Presupuestos", "Contratos", "Comprobantes", "Planos", "Facturas", "Otros"];
  const usadas = [...new Set((archivos || []).map(a => a.categoria).filter(Boolean))];
  const all = [...CATS, ...usadas.filter(c => !CATS.includes(c))];
  const porCat = all.map(c => ({ c, items: (archivos || []).filter(a => a.categoria === c) })).filter(g => g.items.length);
  return (<div style={{ flex: 1, overflowY: "auto", padding: "14px 16px 24px" }}>
    <input ref={archRef} type="file" multiple onChange={subir} style={{ display: "none" }} />
    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 12, padding: 13, marginBottom: 14 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 9 }}>Subir archivo (Excel, PDF, Word, foto…)</div>
      <div style={{ display: "flex", gap: 7 }}>
        <select value={cat} onChange={e => { if (e.target.value === "__new__") { const n = prompt("Nombre de la carpeta:"); if (n && n.trim()) setCat(n.trim()); } else setCat(e.target.value); }} style={{ flex: 1, background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px", fontSize: 16, color: T.text }}>
          {all.map(c => <option key={c} value={c}>{c}</option>)}
          <option value="__new__">＋ Nueva carpeta…</option>
        </select>
        <button onClick={() => archRef.current && archRef.current.click()} disabled={subiendo} style={{ background: T.navy, color: "#fff", border: `1px solid ${BRASS}`, borderRadius: 9, padding: "0 16px", fontSize: 13, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>{subiendo ? "Subiendo…" : "＋ Subir"}</button>
      </div>
      <div style={{ fontSize: 10.5, color: T.muted, marginTop: 8 }}>Se guardan en la carpeta “{cat}”. Solo los ves vos.</div>
    </div>
    {porCat.length === 0 && <div style={{ textAlign: "center", color: T.muted, fontSize: 13, padding: "30px 18px" }}>Todavía no subiste archivos.</div>}
    {porCat.map(g => (<div key={g.c} style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 11, fontWeight: 800, color: BRASS, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 8 }}>{g.c} ({g.items.length})</div>
      {g.items.map(a => (<div key={a.id} style={{ display: "flex", alignItems: "center", gap: 10, background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, padding: "10px 12px", marginBottom: 7 }}>
        <span style={{ width: 34, height: 34, borderRadius: 8, background: T.al, color: T.text, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 800, flexShrink: 0 }}>{a.ext || "•"}</span>
        <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 13, fontWeight: 700, color: T.text, wordBreak: "break-word" }}>{a.nombre}</div><div style={{ fontSize: 10.5, color: T.muted }}>{a.fecha}</div></div>
        <a href={a.url} target="_blank" rel="noreferrer" download={a.nombre} style={{ color: BRASS, fontWeight: 700, fontSize: 12, textDecoration: "none", flexShrink: 0 }}>Abrir ↗</a>
        <button onClick={() => borrar(a.id)} style={{ background: "none", border: "none", color: T.muted, fontSize: 13, cursor: "pointer", flexShrink: 0 }}>✕</button>
      </div>))}
    </div>))}
  </div>);
}

function ObrasBody({ obras, obraEdit, setObraEdit, guardar, onNueva, borrar, onUnificar }) {
  const [unif, setUnif] = useState(null);   // { id, destino }
  return (<div style={{ flex: 1, overflowY: "auto", padding: "14px 16px 24px" }}>
    {obraEdit && obraEdit._new && <div style={{ background: T.card, border: `1px solid ${BRASS}`, borderRadius: 11, padding: "13px", marginBottom: 12 }}>
      <div style={{ fontSize: 11, fontWeight: 800, color: BRASS, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 10 }}>Nueva obra</div>
      <input value={obraEdit.nombre || ""} onChange={e => setObraEdit({ ...obraEdit, nombre: e.target.value })} placeholder="Nombre de la obra" style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text, marginBottom: 8, boxSizing: "border-box" }} />
      <input value={obraEdit.direccion || ""} onChange={e => setObraEdit({ ...obraEdit, direccion: e.target.value })} placeholder="Dirección (opcional)" style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text, marginBottom: 8, boxSizing: "border-box" }} />
      <div style={{ display: "flex", gap: 7, marginBottom: 10 }}>
        <input value={obraEdit.estado || ""} onChange={e => setObraEdit({ ...obraEdit, estado: e.target.value })} placeholder="Estado" style={{ flex: 1, background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text }} />
        <input value={obraEdit.avance != null ? obraEdit.avance : ""} onChange={e => setObraEdit({ ...obraEdit, avance: e.target.value })} placeholder="Avance %" type="number" style={{ width: 100, background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text }} />
      </div>
      <div style={{ display: "flex", gap: 7 }}>
        <button onClick={() => setObraEdit(null)} style={{ flex: 1, background: "none", color: T.sub, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Cancelar</button>
        <button onClick={guardar} style={{ flex: 1.4, background: T.accent, color: "#fff", border: "none", borderRadius: 9, padding: "11px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Crear obra</button>
      </div>
    </div>}
    {!(obraEdit && obraEdit._new) && <button onClick={onNueva} style={{ width: "100%", background: T.accent, color: "#fff", border: "none", borderRadius: 11, padding: "13px", fontSize: 13.5, fontWeight: 700, cursor: "pointer", marginBottom: 14 }}>＋ Cargar nueva obra</button>}
    {(obras || []).length === 0 && <div style={{ textAlign: "center", color: T.muted, fontSize: 13, padding: "30px 18px" }}>No hay obras cargadas.</div>}
    {(obras || []).map(o => (<div key={o.id} style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 11, padding: "13px", marginBottom: 9 }}>
      {obraEdit && obraEdit.id === o.id ? (<div>
        <input value={obraEdit.nombre || ""} onChange={e => setObraEdit({ ...obraEdit, nombre: e.target.value })} placeholder="Nombre" style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px", fontSize: 16, color: T.text, marginBottom: 8, boxSizing: "border-box" }} />
        <input value={obraEdit.direccion || ""} onChange={e => setObraEdit({ ...obraEdit, direccion: e.target.value })} placeholder="Dirección" style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px", fontSize: 16, color: T.text, marginBottom: 8, boxSizing: "border-box" }} />
        <div style={{ display: "flex", gap: 7, marginBottom: 10 }}>
          <input value={obraEdit.estado || ""} onChange={e => setObraEdit({ ...obraEdit, estado: e.target.value })} placeholder="Estado" style={{ flex: 1, background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px", fontSize: 16, color: T.text }} />
          <input value={obraEdit.avance != null ? obraEdit.avance : ""} onChange={e => setObraEdit({ ...obraEdit, avance: e.target.value })} placeholder="Avance %" type="number" style={{ width: 90, background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px", fontSize: 16, color: T.text }} />
        </div>
        <div style={{ display: "flex", gap: 7 }}>
          <button onClick={() => setObraEdit(null)} style={{ flex: 1, background: "none", color: T.sub, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Cancelar</button>
          <button onClick={guardar} style={{ flex: 1, background: T.accent, color: "#fff", border: "none", borderRadius: 9, padding: "10px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>Guardar</button>
        </div>
      </div>) : (<div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14.5, fontWeight: 800, color: T.text }}>{o.nombre}</div>
          <div style={{ fontSize: 12, color: T.sub, marginTop: 2 }}>{o.estado || "sin estado"}{o.avance != null ? ` · ${o.avance}% avance` : ""}{o.direccion ? ` · ${o.direccion}` : ""}</div>
          <div style={{ fontSize: 10.5, color: T.muted, marginTop: 3 }}>{(o.fotos || []).length} fotos · {(o.planos || []).length} planos · {(o.informes || []).length} informes</div>
        </div>
        <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
          <button onClick={() => setObraEdit({ id: o.id, nombre: o.nombre, estado: o.estado || "", avance: o.avance != null ? o.avance : "", direccion: o.direccion || "" })} style={{ background: T.al, color: T.text, border: "none", borderRadius: 8, padding: "8px 13px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>Editar</button>
          {(obras || []).length > 1 && <button onClick={() => setUnif(unif && unif.id === o.id ? null : { id: o.id, destino: "" })} style={{ background: "none", color: T.text, border: `1px solid ${T.border}`, borderRadius: 8, padding: "8px 13px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>Unificar</button>}
          <button onClick={() => borrar(o.id)} style={{ background: "none", color: "#B03A3A", border: "1px solid #B03A3A", borderRadius: 8, padding: "8px 13px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>Borrar</button>
        </div>
      </div>)}
      {unif && unif.id === o.id && !(obraEdit && obraEdit.id === o.id) && <div style={{ marginTop: 11, paddingTop: 11, borderTop: `1px solid ${T.border}` }}>
        <div style={{ fontSize: 12, color: T.sub, marginBottom: 7, lineHeight: 1.45 }}>Pasar todo de <b style={{ color: T.text }}>{o.nombre}</b> (pagos, cobros, fotos, planos…) a esta otra obra, que es la que se conserva:</div>
        <select value={unif.destino} onChange={e => setUnif({ ...unif, destino: e.target.value })} style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px", fontSize: 16, color: T.text, marginBottom: 8 }}>
          <option value="">Elegí la obra que queda…</option>
          {(obras || []).filter(x => x.id !== o.id).map(x => <option key={x.id} value={x.id}>{x.nombre}</option>)}
        </select>
        <div style={{ display: "flex", gap: 7 }}>
          <button onClick={() => setUnif(null)} style={{ flex: 1, background: "none", color: T.sub, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Cancelar</button>
          <button disabled={!unif.destino} onClick={async () => { await onUnificar(unif.destino, o.id); setUnif(null); }} style={{ flex: 1.4, background: unif.destino ? T.accent : T.border, color: "#fff", border: "none", borderRadius: 9, padding: "10px", fontSize: 13, fontWeight: 700, cursor: unif.destino ? "pointer" : "default" }}>Unificar</button>
        </div>
      </div>}
    </div>))}
    <div style={{ fontSize: 10.5, color: T.muted, marginTop: 6, lineHeight: 1.5 }}>⚠ Los cambios en obras se sincronizan con la app de V+V (los ve tu equipo).</div>
  </div>);
}

function ModelosBody({ modelos, sel, setSel, subir, borrar }) {
  return (<div style={{ flex: 1, overflowY: "auto", padding: "14px 16px 24px" }}>
    <button onClick={subir} style={{ width: "100%", background: T.navy, color: "#fff", border: `1px solid ${BRASS}`, borderRadius: 11, padding: "13px", fontSize: 13.5, fontWeight: 700, cursor: "pointer", marginBottom: 14 }}>＋ Subir modelo de Word (.docx)</button>
    {(modelos || []).length === 0 && <div style={{ textAlign: "center", color: T.muted, fontSize: 13, padding: "30px 18px", lineHeight: 1.6 }}>No tenés modelos guardados.<br />Subí tus modelos de presupuesto (Word) y elegí cuál usar. Cuando pidas un presupuesto, sigo el que esté seleccionado.</div>}
    {(modelos || []).map(m => (<div key={m.id} onClick={() => setSel(m.id)} style={{ background: T.card, border: `1px solid ${sel === m.id ? BRASS : T.border}`, borderLeft: `3px solid ${sel === m.id ? BRASS : T.border}`, borderRadius: 10, padding: "12px 13px", marginBottom: 8, cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 700, color: T.text, wordBreak: "break-word" }}>📄 {m.nombre}</div>
        <div style={{ fontSize: 10.5, color: T.muted, marginTop: 2 }}>Guardado {m.fecha}{sel === m.id ? " · ✓ En uso" : ""}</div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        {sel === m.id ? <span style={{ fontSize: 10, fontWeight: 800, color: "#fff", background: BRASS, borderRadius: 5, padding: "3px 8px" }}>EN USO</span> : <span style={{ fontSize: 11, fontWeight: 700, color: T.sub }}>Usar</span>}
        <button onClick={(e) => { e.stopPropagation(); if (confirm("¿Eliminar este modelo?")) borrar(m.id); }} style={{ background: "none", border: "none", color: T.muted, fontSize: 13, cursor: "pointer" }}>✕</button>
      </div>
    </div>))}
  </div>);
}

// Voces femeninas colombianas de ElevenLabs (la primera es la que usa por defecto).
const VOCES = [["KoIf2KgeJA8uoGcgKIao", "Marcela · alegre y melódica"], ["SmgKjOvC1aIujLWcMzqq", "Alisson · cálida, acento suave"], ["J4vZAFDEcpenkMp3f3R9", "Valentina · alegre, de amiga"], ["86V9x9hrQds83qf7zaGn", "Marcela · joven y natural"], ["VmejBeYhbrcTPwDniox7", "Lina · fresca"], ["b2htR0pMe28pYwCY9gnP", "Sofía · conversada"], ["def", "Voz anterior"]];
const VOZ_DEF = VOCES[0][0];
function AjustesBody({ cfg, saveCfg }) {
  const t = cfg.tema || "oscuro";
  const icoRef = React.useRef(null); const [icoPrev, setIcoPrev] = React.useState(""); const [icoMsg, setIcoMsg] = React.useState(""); const [icoT] = React.useState(Date.now());
  function subirIco(e) {
    const f = e.target.files && e.target.files[0]; e.target.value = ""; if (!f) return;
    setIcoMsg("...");
    const img = new Image(); const u = URL.createObjectURL(f);
    img.onload = async () => {
      try {
        const c = document.createElement("canvas"); c.width = 180; c.height = 180; const x = c.getContext("2d");
        const l = Math.min(img.width, img.height); x.drawImage(img, (img.width - l) / 2, (img.height - l) / 2, l, l, 0, 0, 180, 180);
        const data = c.toDataURL("image/png"); URL.revokeObjectURL(u);
        const r = await fetch(SUPA_URL + "/rest/v1/bco_storage", { method: "POST", headers: { ...SH(), "Prefer": "resolution=merge-duplicates" }, body: JSON.stringify({ key: "sebastian_icono", value: data }) });
        if (!r.ok) throw new Error("db");
        setIcoPrev(data); setIcoMsg("Listo. Ahora borrá el ícono del escritorio y agregalo de nuevo desde Safari (Compartir → Agregar a pantalla de inicio).");
      } catch { setIcoMsg("No pude guardar la foto. Probá de nuevo."); }
    };
    img.onerror = () => { URL.revokeObjectURL(u); setIcoMsg("No pude leer esa imagen."); };
    img.src = u;
  }
  const op = [["auto", "Automático", <React.Fragment><circle cx="12" cy="12" r="8" /><path d="M12 4v16" /><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" /></React.Fragment>], ["claro", "Claro", <React.Fragment><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" /></React.Fragment>], ["oscuro", "Oscuro", <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />]];
  const vozAct = cfg.voz || VOZ_DEF; const [vozMsg, setVozMsg] = React.useState(""); const vozAud = React.useRef(null);
  async function probarVoz(v) {
    saveCfg({ ...cfg, voz: v }); setVozMsg("Probando…");
    try { if (vozAud.current) vozAud.current.pause(); } catch { }
    try {
      const r = await fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v === "def" ? { texto: "Hola Sebastián, ¿cómo vas? Acá estoy para lo que necesités." } : { texto: "Hola Sebastián, ¿cómo vas pues? Acá estoy para lo que necesités.", voz: v }) });
      if (!r.ok) throw new Error("x");
      const resp = r.headers.get("X-Voz") === "openai-respaldo";
      const a = new Audio(URL.createObjectURL(await r.blob())); vozAud.current = a; await a.play();
      setVozMsg(resp ? (r.headers.get("X-Voz-Motivo") === "sin-creditos-elevenlabs" ? "Se terminaron los créditos de ElevenLabs de este mes: mientras tanto hablo con una voz de respaldo (colombiana, de OpenAI). Cuando renueves o amplíes el plan de ElevenLabs vuelve sola la voz elegida." : "ElevenLabs no respondió: hablo con la voz de respaldo.") : "");
    } catch { setVozMsg("Esta voz no respondió. Si sigue así, agregala a \"My Voices\" en tu cuenta de ElevenLabs o elegí otra. Mientras tanto el asistente habla con la voz anterior."); }
  }
  return (<div style={{ flex: 1, overflowY: "auto", padding: 16 }}>
    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 18, padding: 16, marginBottom: 14 }}>
      <div style={{ fontSize: 10.5, color: BRASS, fontWeight: 700, letterSpacing: "0.18em", textTransform: "uppercase" }}>Voz del asistente</div>
      <div style={{ fontSize: 13, color: T.sub, margin: "6px 0 12px", lineHeight: 1.4 }}>Voces de mujer colombianas. Tocá una para escucharla y queda elegida.</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>{VOCES.map(([id, n]) => (<button key={id} className="gbtn" aria-pressed={vozAct === id} onClick={() => probarVoz(id)} style={{ padding: "12px 14px", textAlign: "left", display: "flex", justifyContent: "space-between", alignItems: "center", border: vozAct === id ? `2px solid ${BRASS}` : undefined }}><span>{n}</span><span style={{ fontSize: 12, color: vozAct === id ? BRASS : T.sub }}>{vozAct === id ? "✓ Elegida" : "▶ Probar"}</span></button>))}</div>
      {vozMsg && <div style={{ fontSize: 12.5, color: T.sub, marginTop: 10, lineHeight: 1.4 }}>{vozMsg}</div>}
    </div>
    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 18, padding: 16 }}>
      <div style={{ fontSize: 10.5, color: BRASS, fontWeight: 700, letterSpacing: "0.18em", textTransform: "uppercase" }}>Aspecto</div>
      <div style={{ fontSize: 13, color: T.sub, margin: "6px 0 12px", lineHeight: 1.4 }}>Elegí cómo se ve la app. Automático sigue el modo de tu teléfono.</div>
      <div className="tema-seg">{op.map(([k, n, ic]) => (<button key={k} className={"tb" + (t === k ? " on" : "")} aria-pressed={t === k} onClick={() => saveCfg({ ...cfg, tema: k })}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{ic}</svg>{n}</button>))}</div>
    </div>
    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 18, padding: 16, marginTop: 14 }}>
      <div style={{ fontSize: 10.5, color: BRASS, fontWeight: 700, letterSpacing: "0.18em", textTransform: "uppercase" }}>Ícono del escritorio</div>
      <div style={{ fontSize: 13, color: T.sub, margin: "6px 0 12px", lineHeight: 1.4 }}>Elegí una foto para el ícono de la pantalla de inicio. Después borrá el ícono viejo y agregalo de nuevo desde Safari: Compartir → Agregar a pantalla de inicio.</div>
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <img src={icoPrev || "/api/icono-asistente?t=" + icoT} alt="" width="64" height="64" style={{ borderRadius: 14, objectFit: "cover", background: "rgba(128,128,128,.2)" }} />
        <button className="gbtn" style={{ padding: "12px 16px" }} onClick={() => icoRef.current && icoRef.current.click()}>{icoMsg === "..." ? "Guardando…" : "Elegir foto"}</button>
        <input ref={icoRef} type="file" accept="image/*" style={{ display: "none" }} onChange={subirIco} />
      </div>
      {icoMsg && icoMsg !== "..." && <div style={{ fontSize: 12.5, color: T.sub, marginTop: 10, lineHeight: 1.4 }}>{icoMsg}</div>}
    </div>
  </div>);
}

const TIPOS_COBRO = [["certificado", "Certificado"], ["obra sin certificar", "Obra sin certificar"], ["ajuste", "Ajuste"]];

function fechaAIso(f) { const [d, m, a] = String(f || "").split("/"); if (!d || !m || !a) return ""; const anio4 = a.length === 2 ? "20" + a : a; return `${anio4}-${m}-${d}`; }
function isoAFecha(iso) { const [a, m, d] = String(iso || "").split("-"); return a && m && d ? `${d}/${m}/${a.slice(-2)}` : ""; }

function CobrosBody({ cobros, obras, filtroObra, setFiltroObra, exportar, borrar, onAdd, onEditarFecha }) {
  const [form, setForm] = useState(null);
  const mesActual = hoyStr().slice(3);
  const [mesVer, setMesVer] = useState(mesActual);
  const [editandoFechaId, setEditandoFechaId] = useState(null);
  const [fechaTmp, setFechaTmp] = useState("");
  const listaObra = (cobros || []).filter(c => !filtroObra || c.obra === filtroObra).sort((a, b) => (b.ts || 0) - (a.ts || 0));
  const lista = listaObra.filter(c => mesKeyDe(c.fecha) === mesVer);
  const obrasUnicas = [...new Set((cobros || []).map(c => c.obra).filter(Boolean))];
  const totalPend = lista.filter(c => c.estado === "pendiente").reduce((a, c) => a + (c.monto || 0), 0);
  const totalCob = lista.filter(c => c.estado === "cobrado").reduce((a, c) => a + (c.monto || 0), 0);
  const meses = agruparPorMes(listaObra, "monto");
  const grupoVer = meses.find(m => m.key === mesVer);
  const tipoLbl = (t) => (TIPOS_COBRO.find(([k]) => k === t) || TIPOS_COBRO[0])[1];
  function guardar() {
    if (!form.monto) { alert("Poné al menos el monto."); return; }
    onAdd({ monto: form.monto, obra: form.obra || "", tipo_cobro: form.tipo || "certificado", estado: form.estado || "pendiente", nota: form.nota || "", fecha: form.fecha || undefined });
    setForm(null);
  }
  return (<div style={{ flex: 1, overflowY: "auto", padding: "14px 16px 24px" }}>
    {!form && <button onClick={() => setForm({ monto: "", obra: "", tipo: "certificado", estado: "pendiente", nota: "" })} style={{ width: "100%", background: T.accent, color: "#fff", border: "none", borderRadius: 11, padding: "13px", fontSize: 14, fontWeight: 700, cursor: "pointer", marginBottom: 14 }}>＋ Cargar cobro a mano</button>}
    {form && <div style={{ background: T.card, border: `1px solid ${BRASS}`, borderRadius: 12, padding: 13, marginBottom: 14 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 9 }}>Nuevo cobro</div>
      <input value={form.monto} onChange={e => setForm({ ...form, monto: miles(e.target.value) })} placeholder="Monto" inputMode="numeric" style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text, marginBottom: 8, boxSizing: "border-box" }} />
      <div style={{ fontSize: 10.5, color: T.sub, fontWeight: 700, textTransform: "uppercase", marginBottom: 6 }}>Fecha del cobro</div>
      <input type="date" value={fechaAIso(form.fecha) || fechaAIso(hoyStr())} onChange={e => setForm({ ...form, fecha: isoAFecha(e.target.value) })} style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text, marginBottom: 8, boxSizing: "border-box" }} />
      {obras && obras.length > 0 ? (<select value={form.obra} onChange={e => setForm({ ...form, obra: e.target.value })} style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text, marginBottom: 8, boxSizing: "border-box" }}>
        <option value="">Obra (opcional)</option>
        {obras.map(o => <option key={o.id} value={o.nombre}>{o.nombre}</option>)}
      </select>) : (<input value={form.obra} onChange={e => setForm({ ...form, obra: e.target.value })} placeholder="Obra (opcional)" style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text, marginBottom: 8, boxSizing: "border-box" }} />)}
      <div style={{ fontSize: 10.5, color: T.sub, fontWeight: 700, textTransform: "uppercase", marginBottom: 6 }}>Tipo de cobro</div>
      <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
        {TIPOS_COBRO.map(([k, l]) => <button key={k} onClick={() => setForm({ ...form, tipo: k })} style={{ flex: 1, background: form.tipo === k ? T.navy : T.bg, color: form.tipo === k ? "#fff" : T.sub, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px 4px", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}>{l}</button>)}
      </div>
      <div style={{ display: "flex", gap: 7, marginBottom: 8 }}>
        {[["pendiente", "Pendiente"], ["cobrado", "Cobrado"]].map(([k, l]) => <button key={k} onClick={() => setForm({ ...form, estado: k })} style={{ flex: 1, background: form.estado === k ? T.navy : T.bg, color: form.estado === k ? "#fff" : T.sub, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>{l}</button>)}
      </div>
      <input value={form.nota} onChange={e => setForm({ ...form, nota: e.target.value })} placeholder="Nota (opcional)" style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text, marginBottom: 10, boxSizing: "border-box" }} />
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={() => setForm(null)} style={{ flex: 1, background: "none", color: T.sub, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Cancelar</button>
        <button onClick={guardar} style={{ flex: 2, background: T.accent, color: "#fff", border: "none", borderRadius: 9, padding: "11px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Guardar</button>
      </div>
    </div>}
    <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
      <select value={filtroObra} onChange={e => setFiltroObra(e.target.value)} style={{ flex: 1, background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, padding: "10px 12px", fontSize: 16, color: T.text }}>
        <option value="">Todas las obras</option>
        {obrasUnicas.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
      <button onClick={exportar} style={{ background: T.accent, color: "#fff", border: "none", borderRadius: T.rsm, padding: "0 16px", fontSize: 12.5, fontWeight: 600, letterSpacing: "0.03em", cursor: "pointer", whiteSpace: "nowrap" }}>Exportar Excel</button>
    </div>
    <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
      <div style={{ flex: 1, background: T.card, border: `1px solid ${T.border}`, borderRadius: T.rsm, padding: "12px 14px" }}><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.1em" }}>Pendiente {mesVer === mesActual ? "(este mes)" : ""}</div><div style={{ fontFamily: T.serif, fontSize: 21, fontWeight: 600, color: "#9A6B1E", marginTop: 3 }}>${totalPend.toLocaleString("es-AR")}</div></div>
      <div style={{ flex: 1, background: T.card, border: `1px solid ${T.border}`, borderRadius: T.rsm, padding: "12px 14px" }}><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.1em" }}>Cobrado {mesVer === mesActual ? "(este mes)" : ""}</div><div style={{ fontFamily: T.serif, fontSize: 21, fontWeight: 600, color: T.accent, marginTop: 3 }}>${totalCob.toLocaleString("es-AR")}</div></div>
    </div>

    {meses.length > 0 && <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 8 }}>Historial por mes</div>
      <div style={{ display: "flex", gap: 7, overflowX: "auto", paddingBottom: 4 }}>
        {meses.map(m => { const activo = m.key === mesVer; const nombreMes = MESES_LARGOS[m.mes - 1]?.slice(0, 3) || m.mes; return (<button key={m.key} onClick={() => setMesVer(m.key)} style={{ flexShrink: 0, background: activo ? T.navy : T.card, color: activo ? "#fff" : T.text, border: `1px solid ${activo ? T.navy : T.border}`, borderRadius: 10, padding: "9px 12px", cursor: "pointer", textAlign: "left" }}>
          <div style={{ fontSize: 11, fontWeight: 700 }}>{nombreMes} '{String(m.anio).padStart(2, "0")}</div>
          <div style={{ fontSize: 12.5, fontWeight: 800, marginTop: 2 }}>${m.total.toLocaleString("es-AR")}</div>
        </button>); })}
      </div>
    </div>}

    <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 8 }}>{mesVer === mesActual ? "Este mes" : `${MESES_LARGOS[(grupoVer?.mes || 1) - 1]} '${String(grupoVer?.anio || 0).padStart(2, "0")}`}{grupoVer ? ` · ${grupoVer.items.length}` : ""}</div>
    {lista.length === 0 && <div style={{ textAlign: "center", color: T.muted, fontSize: 13, padding: "40px 18px", lineHeight: 1.6 }}>{mesVer === mesActual ? <>Todavía no cargaste cobros este mes.<br />Desde el Chat, decime por ejemplo:<br /><span style={{ color: T.sub }}>"cobramos un certificado de Castores 475 por 800000"</span></> : "Sin cobros ese mes."}</div>}
    {lista.map(c => (<div key={c.id} style={{ background: T.card, border: `1px solid ${T.border}`, borderLeft: `2px solid ${c.estado === "cobrado" ? T.accent : "#B98A2E"}`, borderRadius: T.rsm, padding: "12px 14px", marginBottom: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: T.text }}>{tipoLbl(c.tipo)} · <span style={{ fontFamily: T.serif, fontWeight: 600 }}>${(c.monto || 0).toLocaleString("es-AR")}</span></div>
          <div style={{ fontSize: 12, color: T.sub, marginTop: 3, display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
            <span>{c.obra || "sin obra"} ·</span>
            {editandoFechaId === c.id ? (<>
              <input type="date" value={fechaAIso(fechaTmp)} onChange={e => setFechaTmp(isoAFecha(e.target.value))} style={{ background: T.bg, border: `1px solid ${T.border}`, borderRadius: 6, padding: "3px 6px", fontSize: 12, color: T.text }} />
              <button onClick={() => { if (fechaTmp && onEditarFecha) onEditarFecha(c.id, fechaTmp); setEditandoFechaId(null); }} style={{ background: T.accent, color: "#fff", border: "none", borderRadius: 6, padding: "3px 8px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>OK</button>
              <button onClick={() => setEditandoFechaId(null)} style={{ background: "none", border: `1px solid ${T.border}`, color: T.sub, borderRadius: 6, padding: "3px 8px", fontSize: 11, cursor: "pointer" }}>Cancelar</button>
            </>) : (<>
              <span>{c.fecha}</span>
              <button onClick={() => { setEditandoFechaId(c.id); setFechaTmp(c.fecha); }} title="Editar fecha" style={{ background: "none", border: "none", color: T.muted, fontSize: 12, cursor: "pointer", padding: 0 }}>✎</button>
            </>)}
            {c.nota ? <span>· {c.nota}</span> : null}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
          <span style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: c.estado === "cobrado" ? T.accent : "#B98A2E", border: `1px solid ${c.estado === "cobrado" ? T.accent : "#B98A2E"}`, borderRadius: 5, padding: "2px 7px" }}>{c.estado}</span>
          <button onClick={() => borrar(c.id)} style={{ background: "none", border: "none", color: T.muted, fontSize: 12, cursor: "pointer" }}>✕</button>
        </div>
      </div>
    </div>))}
  </div>);
}


// ===== Caja: efectivo guardado. El "efectivo inicial" ya viene con todo lo cargado hasta ese momento descontado:
// desde que lo cargás, cada gasto y pago en efectivo que cargues resta, y cada cobro cobrado que cargues suma. =====
function fechaTs(f) { const p = String(f || "").split("/").map(n => parseInt(n, 10)); if (!p[0] || !p[1]) return 0; let y = p[2]; if (y == null || isNaN(y)) y = new Date().getFullYear() % 100; if (y < 100) y += 2000; return new Date(y, p[1] - 1, p[0]).getTime(); }
// momento en que se cargó el ítem en la app (ts, o los 13 dígitos finales del id)
function cargadoTs(x) { if (x && x.ts) return x.ts; const m = String((x && x.id) || "").match(/(1[5-9]\d{11})$/); return m ? Number(m[1]) : 0; }
const pagoEnEfectivo = (p) => p.estado === "pagado" && !p.noCaja && (!String(p.metodo || "").trim() || /efectiv|cash/i.test(p.metodo));
const cobroEnEfectivo = (c) => c.estado === "cobrado" && !c.noCaja && (!String(c.metodo || "").trim() || /efectiv|cash/i.test(c.metodo));
function calcCaja(caja, gastos, pagos, cobros) {
  const L = (caja || []).filter(c => c && c.monto);
  if (!L.length) return { vacia: true, saldo: 0 };
  const ini = L.filter(c => c.mov === "inicial");
  const desde = Math.min(...(ini.length ? ini : L).map(c => c.ts || fechaTs(c.fecha) || 0));
  const nuevo = (x) => cargadoTs(x) > desde;
  const entro = L.filter(c => c.mov !== "retiro").reduce((a, c) => a + c.monto, 0);
  const retiros = L.filter(c => c.mov === "retiro").reduce((a, c) => a + c.monto, 0);
  const gs = (gastos || []).filter(g => !g.noCaja && nuevo(g));
  const ps = (pagos || []).filter(p => pagoEnEfectivo(p) && nuevo(p));
  const cs = (cobros || []).filter(c => cobroEnEfectivo(c) && nuevo(c));
  const tg = gs.reduce((a, g) => a + (g.monto || 0), 0), tp = ps.reduce((a, p) => a + (p.monto || 0), 0), tc = cs.reduce((a, c) => a + (c.monto || 0), 0);
  const d = new Date(desde);
  return { vacia: false, saldo: entro + tc - retiros - tg - tp, entro, cobros: tc, retiros, gastos: tg, pagos: tp, desde, nuevo, desdeTxt: `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getFullYear()).slice(2)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` };
}
function CajaBody({ caja, gastos, pagos, cobros, onAdd, borrar, marcar }) {
  const [f, setF] = React.useState({ mov: "ingreso", monto: "", concepto: "" });
  const R = calcCaja(caja, gastos, pagos, cobros);
  const money = (n) => "$" + Math.abs(Number(n) || 0).toLocaleString("es-AR");
  const hayInicial = (caja || []).some(c => c.mov === "inicial");
  const movs = [
    ...(caja || []).map(c => ({ k: "c" + c.id, tipo: "caja", id: c.id, t: fechaTs(c.fecha) || c.ts, ts: c.ts || 0, fecha: c.fecha, txt: c.mov === "inicial" ? "Efectivo inicial" : c.mov === "retiro" ? "Retiro" : "Ingreso", sub: c.concepto, monto: c.mov === "retiro" ? -c.monto : c.monto })),
    ...(R.vacia ? [] : [
      ...(gastos || []).filter(R.nuevo).map(g => ({ k: "g" + g.id, tipo: "gasto", id: g.id, t: fechaTs(g.fecha), ts: cargadoTs(g), fecha: g.fecha, txt: "Gasto", sub: g.concepto, monto: -(g.monto || 0), fuera: !!g.noCaja })),
      ...(pagos || []).filter(p => p.estado === "pagado" && R.nuevo(p)).map(p => ({ k: "p" + p.id, tipo: "pago", id: p.id, t: fechaTs(p.fecha), ts: cargadoTs(p), fecha: p.fecha, txt: "Pago", sub: [p.persona, p.obra].filter(Boolean).join(" · ") + (p.metodo ? " · " + p.metodo : ""), monto: -(p.monto || 0), fuera: !pagoEnEfectivo(p), motivo: p.noCaja ? "" : "pagado por " + p.metodo })),
      ...(cobros || []).filter(c => c.estado === "cobrado" && R.nuevo(c)).map(c => ({ k: "c2" + c.id, tipo: "cobro", id: c.id, t: fechaTs(c.fecha), ts: cargadoTs(c), fecha: c.fecha, txt: "Cobro", sub: c.obra + (c.metodo ? " · " + c.metodo : ""), monto: c.monto || 0, fuera: !cobroEnEfectivo(c), motivo: c.noCaja ? "" : "cobrado por " + c.metodo })),
    ]),
  ].sort((a, b) => (b.t - a.t) || (b.ts - a.ts));
  const inp = { width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text, boxSizing: "border-box" };
  return (<div style={{ flex: 1, overflowY: "auto", padding: "14px 16px 24px" }}>
    <div style={{ background: T.navy, borderRadius: 14, padding: "18px 18px 16px", marginBottom: 14, color: "#fff" }}>
      <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", opacity: .65 }}>Efectivo disponible</div>
      {R.vacia ? <div style={{ fontSize: 14, lineHeight: 1.6, marginTop: 8, opacity: .9 }}>Cargá abajo el efectivo que te quedó hoy (ya con lo pagado hasta ahora descontado). Desde ese momento, cada pago o gasto en efectivo que cargues resta y cada cobro que cargues suma.</div> : <>
        <div style={{ fontFamily: T.serif, fontSize: 34, fontWeight: 600, marginTop: 4, color: R.saldo < 0 ? "#FF8A80" : "#fff" }}>{R.saldo < 0 ? "−" : ""}{money(R.saldo)}</div>
        <div style={{ fontSize: 12, opacity: .75, marginTop: 8, lineHeight: 1.7 }}>Desde que cargaste el efectivo inicial ({R.desdeTxt}): entró {money(R.entro)}{R.cobros ? ` · cobros +${money(R.cobros)}` : ""} · gastos −{money(R.gastos)} · pagos −{money(R.pagos)}{R.retiros ? ` · retiros −${money(R.retiros)}` : ""}</div>
        {R.saldo < 0 && <div style={{ fontSize: 12, color: "#FF8A80", marginTop: 6 }}>El saldo da negativo: falta cargar efectivo que entró, o algún gasto/pago no salió de la caja (tocá "no fue efectivo" abajo).</div>}</>}
    </div>
    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 12, padding: 13, marginBottom: 14 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 9 }}>Mover efectivo</div>
      <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
        {[["ingreso", "Sumar"], ["retiro", "Sacar"], ["inicial", hayInicial ? "Nuevo inicial" : "Efectivo inicial"]].map(([v, lb]) => (<button key={v} onClick={() => setF({ ...f, mov: v })} style={{ flex: 1, background: f.mov === v ? T.navy : T.bg, color: f.mov === v ? "#fff" : T.text, border: `1px solid ${f.mov === v ? T.navy : T.border}`, borderRadius: 9, padding: "9px 4px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>{lb}</button>))}
      </div>
      <input value={f.concepto} onChange={e => setF({ ...f, concepto: e.target.value })} placeholder="Concepto (opcional: cobré en mano, depósito…)" style={{ ...inp, marginBottom: 8 }} />
      <div style={{ display: "flex", gap: 7 }}>
        <input value={f.monto} onChange={e => setF({ ...f, monto: miles(e.target.value) })} placeholder="Monto" inputMode="numeric" style={{ ...inp, flex: 1, width: "auto" }} />
        <button onClick={() => { if (!f.monto) { alert("Poné el monto."); return; } if (f.mov === "inicial" && hayInicial && !confirm("Ya hay un efectivo inicial. Si cargás otro, la caja cuenta desde la fecha más vieja. ¿Seguir?")) return; if (!onAdd(f)) { alert("No pude leer el monto."); return; } setF({ ...f, monto: "", concepto: "" }); }} style={{ background: T.accent, color: "#fff", border: "none", borderRadius: 9, padding: "0 18px", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>＋</button>
      </div>
    </div>
    <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 8 }}>Movimientos{movs.length ? ` · ${movs.length}` : ""}</div>
    {movs.length === 0 && <div style={{ textAlign: "center", color: T.muted, fontSize: 13, padding: "26px 18px", lineHeight: 1.6 }}>Todavía no hay movimientos.<br />Desde el Chat: <span style={{ color: T.sub }}>"tengo 300 mil en efectivo"</span></div>}
    {movs.map(m => (<div key={m.k} style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: T.rsm, padding: "11px 13px", marginBottom: 8, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, opacity: m.fuera ? .55 : 1 }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: m.monto < 0 ? T.text : T.accent, textDecoration: m.fuera ? "line-through" : "none" }}>{m.txt}{m.sub ? " · " + m.sub : ""} · <span style={{ fontFamily: T.serif, fontWeight: 600 }}>{m.monto < 0 ? "−" : "+"}{money(m.monto)}</span></div>
        <div style={{ fontSize: 11.5, color: T.sub, marginTop: 2 }}>{m.fecha}{m.fuera ? " · no descuenta de la caja" + (m.motivo ? " (" + m.motivo + ")" : "") : ""}</div>
      </div>
      {m.tipo === "caja" ? <button onClick={() => borrar(m.id)} style={{ background: "none", border: "none", color: T.muted, fontSize: 13, cursor: "pointer", flexShrink: 0 }}>✕</button>
        : (/(pagado|cobrado) por/.test(m.motivo || "") ? null : <button onClick={() => marcar(m.tipo, m.id)} style={{ background: "none", border: `1px solid ${T.border}`, borderRadius: 8, color: T.sub, fontSize: 11, padding: "6px 8px", cursor: "pointer", flexShrink: 0 }}>{m.fuera ? "Sí fue efectivo" : "No fue efectivo"}</button>)}
    </div>))}
  </div>);
}
function GastosBody({ gastos, onAdd, exportar, borrar, onFotoTicket, leyendo }) {
  const [f, setF] = React.useState({ concepto: "", monto: "" });
  const ticketRef = React.useRef(null);
  const hoy = hoyStr(); const mesActual = hoy.slice(3);
  const [mesVer, setMesVer] = React.useState(mesActual);
  const lista = (gastos || []).slice().sort((a, b) => (b.ts || 0) - (a.ts || 0));
  const totDia = lista.filter(g => g.fecha === hoy).reduce((a, g) => a + (g.monto || 0), 0);
  const totMes = lista.filter(g => mesKeyDe(g.fecha) === mesActual).reduce((a, g) => a + (g.monto || 0), 0);
  const meses = agruparPorMes(lista, "monto");
  const listaMesVer = lista.filter(g => mesKeyDe(g.fecha) === mesVer);
  const grupoVer = meses.find(m => m.key === mesVer);
  return (<div style={{ flex: 1, overflowY: "auto", padding: "14px 16px 24px" }}>
    <input ref={ticketRef} type="file" accept="image/*" capture="environment" onChange={e => { const file = e.target.files && e.target.files[0]; e.target.value = ""; if (file && onFotoTicket) onFotoTicket(file); }} style={{ display: "none" }} />
    <button onClick={() => ticketRef.current && ticketRef.current.click()} disabled={leyendo} style={{ width: "100%", background: leyendo ? T.border : BRASS, color: leyendo ? T.sub : "#1B1A16", border: "none", borderRadius: 12, padding: "14px", fontSize: 14.5, fontWeight: 700, cursor: "pointer", marginBottom: 14, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>{leyendo ? "Leyendo el ticket…" : "📷 Sacar foto a un ticket"}</button>
    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 12, padding: 13, marginBottom: 14 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 9 }}>Nuevo gasto (a mano)</div>
      <input value={f.concepto} onChange={e => setF({ ...f, concepto: e.target.value })} placeholder="Concepto (nafta, comida, ferretería…)" style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text, marginBottom: 8, boxSizing: "border-box" }} />
      <div style={{ display: "flex", gap: 7 }}>
        <input value={f.monto} onChange={e => setF({ ...f, monto: miles(e.target.value) })} placeholder="Monto" inputMode="numeric" style={{ flex: 1, background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text }} />
        <button onClick={() => { if (!f.concepto.trim() || !f.monto) { alert("Poné concepto y monto."); return; } onAdd({ concepto: f.concepto, monto: f.monto }); setF({ concepto: "", monto: "" }); }} style={{ background: T.accent, color: "#fff", border: "none", borderRadius: 9, padding: "0 18px", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>＋</button>
      </div>
    </div>
    <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
      <div style={{ flex: 1, background: T.card, border: `1px solid ${T.border}`, borderRadius: T.rsm, padding: "12px 14px" }}><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.1em" }}>Hoy</div><div style={{ fontFamily: T.serif, fontSize: 20, fontWeight: 600, color: T.text, marginTop: 3 }}>${totDia.toLocaleString("es-AR")}</div></div>
      <div style={{ flex: 1, background: T.card, border: `1px solid ${T.border}`, borderRadius: T.rsm, padding: "12px 14px" }}><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.1em" }}>Este mes</div><div style={{ fontFamily: T.serif, fontSize: 20, fontWeight: 600, color: T.accent, marginTop: 3 }}>${totMes.toLocaleString("es-AR")}</div></div>
    </div>
    <button onClick={exportar} style={{ width: "100%", background: "none", color: T.accent, border: `1px solid ${T.accent}`, borderRadius: 10, padding: "11px", fontSize: 13, fontWeight: 700, cursor: "pointer", marginBottom: 14 }}>Exportar Excel</button>

    {meses.length > 0 && <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 8 }}>Historial por mes</div>
      <div style={{ display: "flex", gap: 7, overflowX: "auto", paddingBottom: 4 }}>
        {meses.map(m => { const activo = m.key === mesVer; const nombreMes = MESES_LARGOS[m.mes - 1]?.slice(0, 3) || m.mes; return (<button key={m.key} onClick={() => setMesVer(m.key)} style={{ flexShrink: 0, background: activo ? T.navy : T.card, color: activo ? "#fff" : T.text, border: `1px solid ${activo ? T.navy : T.border}`, borderRadius: 10, padding: "9px 12px", cursor: "pointer", textAlign: "left" }}>
          <div style={{ fontSize: 11, fontWeight: 700 }}>{nombreMes} '{String(m.anio).padStart(2, "0")}</div>
          <div style={{ fontSize: 12.5, fontWeight: 800, marginTop: 2 }}>${m.total.toLocaleString("es-AR")}</div>
        </button>); })}
      </div>
    </div>}

    <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 8 }}>{mesVer === mesActual ? "Este mes" : `${MESES_LARGOS[(grupoVer?.mes || 1) - 1]} '${String(grupoVer?.anio || 0).padStart(2, "0")}`}{grupoVer ? ` · ${grupoVer.items.length}` : ""}</div>
    {listaMesVer.length === 0 && <div style={{ textAlign: "center", color: T.muted, fontSize: 13, padding: "26px 18px", lineHeight: 1.6 }}>{mesVer === mesActual ? <>Sin gastos este mes.<br />Desde el Chat: <span style={{ color: T.sub }}>"cargá un gasto de nafta de 15000"</span></> : "Sin gastos ese mes."}</div>}
    {listaMesVer.map(g => (<div key={g.id} style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: T.rsm, padding: "11px 13px", marginBottom: 8, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
      <div style={{ minWidth: 0 }}><div style={{ fontSize: 14, fontWeight: 700, color: T.text }}>{g.concepto} · <span style={{ fontFamily: T.serif, fontWeight: 600 }}>${(g.monto || 0).toLocaleString("es-AR")}</span></div><div style={{ fontSize: 11.5, color: T.sub, marginTop: 2 }}>{g.fecha}</div></div>
      <button onClick={() => borrar(g.id)} style={{ background: "none", border: "none", color: T.muted, fontSize: 13, cursor: "pointer", flexShrink: 0 }}>✕</button>
    </div>))}
  </div>);
}

function mesesResultados(cobros, pagos, gastos) {
  const set = new Set();
  (cobros || []).forEach(c => { if (c.fecha) set.add(mesKeyDe(c.fecha)); });
  (pagos || []).forEach(p => { if (p.fecha) set.add(mesKeyDe(p.fecha)); });
  (gastos || []).forEach(g => { if (g.fecha) set.add(mesKeyDe(g.fecha)); });
  return [...set].sort((a, b) => { const [ma, ya] = a.split("/").map(Number); const [mb, yb] = b.split("/").map(Number); return (yb * 100 + mb) - (ya * 100 + ma); });
}
function calcularResultadoMes(mesKey, cobros, pagos, gastos) {
  const cobrado = (cobros || []).filter(c => c.estado === "cobrado" && mesKeyDe(c.fecha) === mesKey).reduce((a, c) => a + (c.monto || 0), 0);
  const cobradoPend = (cobros || []).filter(c => c.estado === "pendiente" && mesKeyDe(c.fecha) === mesKey).reduce((a, c) => a + (c.monto || 0), 0);
  const pagado = (pagos || []).filter(p => p.estado === "pagado" && mesKeyDe(p.fecha) === mesKey).reduce((a, p) => a + (p.monto || 0), 0);
  const pagadoPend = (pagos || []).filter(p => p.estado === "pendiente" && mesKeyDe(p.fecha) === mesKey).reduce((a, p) => a + (p.monto || 0), 0);
  const gastosTot = (gastos || []).filter(g => mesKeyDe(g.fecha) === mesKey).reduce((a, g) => a + (g.monto || 0), 0);
  const valeria = (pagos || []).filter(p => normObra(p.obra) === "valeria" && p.estado === "pagado" && mesKeyDe(p.fecha) === mesKey).reduce((a, p) => a + (p.monto || 0), 0);
  const valentina = (pagos || []).filter(p => normObra(p.obra) === "valentina" && p.estado === "pagado" && mesKeyDe(p.fecha) === mesKey).reduce((a, p) => a + (p.monto || 0), 0);
  // Lo pagado a la obra "Terralagos" es una inversión (no un gasto real): salió de la
  // ganancia pero se convirtió en un activo, así que se suma de vuelta a la utilidad
  // en vez de restarla (que es lo que pasaría si solo se dejara adentro de "pagado").
  const terralagos = (pagos || []).filter(p => esTerralagos(p.obra) && p.estado === "pagado" && mesKeyDe(p.fecha) === mesKey).reduce((a, p) => a + (p.monto || 0), 0);
  const sebastian = cobrado - pagado - gastosTot + terralagos;
  // "Pagado" mezcla pagos reales a personal/contratistas con los retiros de Valeria y
  // Valentina y con lo invertido en Terralagos. "Pagos al personal" es solo la parte que
  // de verdad es un costo operativo, sacando esos tres conceptos.
  const pagosPersonal = pagado - valeria - valentina - terralagos;
  // "sebastian" (con Terralagos sumado de vuelta) es el que arma el Total Empresa: la
  // inversión no le resta valor a la empresa en conjunto. Pero Terralagos la pagó Sebastián
  // de su propio bolsillo/cuenta, así que en el reparto individual SÍ tiene que verse
  // restada de su parte — por eso "sebastianReparto" es el mismo cálculo sin sumarla.
  const sebastianReparto = sebastian - terralagos;
  return { cobrado, cobradoPend, pagado, pagadoPend, pagosPersonal, gastos: gastosTot, valeria, valentina, terralagos, sebastian, sebastianReparto, resultado: sebastian, totalEmpresa: sebastian + valeria + valentina };
}
// Remanente de Sebastián: lo que le quedó (si quedó plata) de los meses anteriores y arrastra al mes
// siguiente, para que al cargar gastos del mes en curso no le dé negativo antes de que entren los cobros.
function remanenteHasta(mesKey, cobros, pagos, gastos, cierres) {
  const [mm0, yy0] = mesKey.split("/").map(Number); const tope = yy0 * 100 + mm0;
  const previos = mesesResultados(cobros, pagos, gastos).filter(mk => { const [m, y] = mk.split("/").map(Number); return y * 100 + m < tope; }).reverse();
  let carry = 0;
  const ov = (k) => { const o = (cierres || {})["saldo_" + k]; return o && o.valor != null && !isNaN(o.valor) ? Number(o.valor) : null; };
  if (ov(mesKey) != null) return ov(mesKey);
  previos.forEach(mk => { if (ov(mk) != null) carry = ov(mk); const en = (cierres || {})[mk] || calcularResultadoMes(mk, cobros, pagos, gastos); carry = Math.max(0, carry + (en.sebastianReparto || 0)); });
  return carry;
}
// Ganancia del mes = lo cobrado menos los pagos al personal. Se reparte entre Valeria, Valentina, Sebastián,
// la inversión en Terralagos y los gastos: cada parte como % de la ganancia, sin decimales y sumando siempre 100.
function gananciaMes(en) { return (en.cobrado || 0) - (en.pagosPersonal || 0); }
function repartoGanancia(en) {
  const filas = [["Valeria", en.valeria || 0], ["Valentina", en.valentina || 0], ["Sebastián", en.sebastianReparto || 0], ["Terralagos", en.terralagos || 0], ["Gastos", en.gastos || 0]];
  const tot = gananciaMes(en);
  if (!tot) return filas.map(([n, m]) => ({ n, m: Math.round(m), p: 0 }));
  const raw = filas.map(([n, m]) => ({ n, m: Math.round(m), x: m / tot * 100 }));
  const base = raw.map(r => Math.floor(r.x)); let falta = 100 - base.reduce((a, b) => a + b, 0);
  raw.map((r, i) => [r.x - Math.floor(r.x), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (falta > 0) { base[i]++; falta--; } });
  return raw.map((r, i) => ({ n: r.n, m: r.m, p: base[i] }));
}
function pct(valor, total) { if (!total) return "0"; return Math.round((valor || 0) / total * 100).toLocaleString("es-AR"); }
function ResultadosBody({ cobros, pagos, gastos, cierres, onCerrar, onReabrir, exportarPDF, onSaldo }) {
  const mesActual = hoyStr().slice(3);
  const [mesVer, setMesVer] = useState(mesActual);
  const meses = mesesResultados(cobros, pagos, gastos);
  const cerrado = (cierres || {})[mesVer];
  const en = cerrado ? cerrado : calcularResultadoMes(mesVer, cobros, pagos, gastos);
  const [mm, yy] = mesVer.split("/").map(Number);
  const nombreMes = `${MESES_LARGOS[(mm || 1) - 1]} '${String(yy || 0).padStart(2, "0")}`;
  const remanente = remanenteHasta(mesVer, cobros, pagos, gastos, cierres);
  const disponibleSeb = remanente + (en.sebastianReparto || 0);
  const colorRes = disponibleSeb >= 0 ? T.accent : "#C0392B";
  return (<div style={{ flex: 1, overflowY: "auto", padding: "14px 16px 24px" }}>
    <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 8 }}>Resultado del mes</div>
    <div style={{ background: T.card, border: `2px solid ${cerrado ? BRASS : T.border}`, borderRadius: 14, padding: "16px 16px", marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>{nombreMes}</div>
        {cerrado && <span style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: BRASS, border: `1px solid ${BRASS}`, borderRadius: 5, padding: "2px 7px" }}>Cerrado</span>}
      </div>
      {cerrado && <div style={{ fontSize: 11, color: T.muted, marginTop: 2 }}>Mes cerrado el {new Date(cerrado.ts || Date.now()).toLocaleDateString("es-AR")}</div>}

      {(() => {
        const money = n => "$" + Math.abs(n || 0).toLocaleString("es-AR");
        const subtotal = remanente + (en.cobrado || 0);
        const menos = (en.gastos || 0) + (en.pagado || 0);
        const fila = (txt, val, neg, bold) => (<div style={{ display: "flex", justifyContent: "space-between", fontSize: bold ? 13 : 12, fontWeight: bold ? 700 : 500, color: bold ? T.text : T.sub, padding: "2px 0" }}><span>{txt}</span><span>{neg ? "− " : ""}{money(val)}</span></div>);
        return (<div style={{ marginTop: 12, background: T.bg, border: `1px solid ${colorRes}`, borderRadius: 10, padding: "10px 12px" }}>
          <div style={{ fontSize: 10.5, color: T.sub, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>Total a hoy de la empresa</div>
          <div onClick={() => { if (!onSaldo) return; const t = window.prompt(`Saldo anterior de ${nombreMes} (solo números; 0 si ya se gastó; vacío = volver al cálculo automático)`, String(remanente)); if (t === null) return; const lim = t.replace(/[^\d-]/g, ""); onSaldo(mesVer, lim === "" ? null : parseInt(lim, 10)); }} style={{ cursor: "pointer" }}>{fila("Saldo anterior ✎" + ((cierres || {})["saldo_" + mesVer] ? " (ajustado)" : ""), remanente)}</div>
          {fila("Más lo cobrado", en.cobrado)}
          {fila("Menos lo pagado", en.pagado, true)}
          {fila("Menos los gastos", en.gastos, true)}
          <div style={{ height: 1, background: T.border, margin: "6px 0" }} />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}><span style={{ fontSize: 12, color: T.sub, fontWeight: 700 }}>Total resultado</span><span style={{ fontFamily: T.serif, fontSize: 26, fontWeight: 700, color: colorRes }}>{disponibleSeb < 0 ? "−" : ""}{money(disponibleSeb)}</span></div>
        </div>);
      })()}

      <div style={{ height: 1, background: T.border, margin: "14px 0" }} />

      <div style={{ fontSize: 10.5, color: T.sub, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 8 }}>Reparto de la ganancia · ${Math.round(gananciaMes(en)).toLocaleString("es-AR")}</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {repartoGanancia(en).map(r => (<div key={r.n} style={{ flex: "1 1 40%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 10, padding: "10px 8px", textAlign: "center" }}>
          <div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.05em" }}>{r.n}</div>
          <div style={{ fontFamily: T.serif, fontSize: 16.5, fontWeight: 700, color: r.m < 0 ? "#C0392B" : T.text, marginTop: 3 }}>{r.m < 0 ? "−" : ""}${Math.abs(r.m).toLocaleString("es-AR")}</div>
          <div style={{ fontSize: 13, color: T.accent, fontWeight: 800, marginTop: 2 }}>{r.p}%</div>
          {r.n === "Sebastián" && remanente > 0 && <div style={{ fontSize: 10, color: T.muted, marginTop: 4 }}>+ ${Math.round(remanente).toLocaleString("es-AR")} del mes anterior · disponible ${Math.round(disponibleSeb).toLocaleString("es-AR")}</div>}
          {r.n === "Terralagos" && <div style={{ fontSize: 10, color: T.muted, marginTop: 4 }}>inversión · la puso Sebastián</div>}
        </div>))}
      </div>
      <div style={{ fontSize: 10.5, color: T.muted, textAlign: "center", marginTop: 6 }}>Ganancia = cobrado − pagos al personal. Entre los cinco suman el 100%.</div>

      <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
        <div style={{ flex: 1 }}><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.08em" }}>Cobrado</div><div style={{ fontSize: 15, fontWeight: 700, color: T.text, marginTop: 2 }}>${(en.cobrado || 0).toLocaleString("es-AR")}</div>{en.cobradoPend > 0 && <div style={{ fontSize: 10.5, color: "#B98A2E", marginTop: 1 }}>+${en.cobradoPend.toLocaleString("es-AR")} pend.</div>}</div>
        <div style={{ flex: 1 }}><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.08em" }}>Pagos al personal</div><div style={{ fontSize: 15, fontWeight: 700, color: T.text, marginTop: 2 }}>${(en.pagosPersonal || 0).toLocaleString("es-AR")}</div>{en.pagadoPend > 0 && <div style={{ fontSize: 10.5, color: "#B98A2E", marginTop: 1 }}>+${en.pagadoPend.toLocaleString("es-AR")} pend.</div>}</div>
        <div style={{ flex: 1 }}><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.08em" }}>Gastos</div><div style={{ fontSize: 15, fontWeight: 700, color: T.text, marginTop: 2 }}>${(en.gastos || 0).toLocaleString("es-AR")}</div></div>
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
        <button onClick={() => exportarPDF && exportarPDF(mesVer, { ...en, remanente, disponibleSeb: cerrado && cerrado.disponibleSeb != null ? cerrado.disponibleSeb : disponibleSeb }, !!cerrado)} style={{ flex: 1, background: "none", color: T.accent, border: `1px solid ${T.accent}`, borderRadius: 9, padding: "11px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>📄 Exportar PDF{cerrado ? " (cierre)" : " parcial"}</button>
      </div>
      <div style={{ marginTop: 8 }}>
        {cerrado ? (
          <button onClick={() => { if (window.confirm("¿Reabrir este mes? El resultado va a volver a calcularse en vivo con los datos actuales.")) onReabrir(mesVer); }} style={{ width: "100%", background: "none", color: T.sub, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Reabrir mes</button>
        ) : (
          <button onClick={() => { if (window.confirm(`¿Cerrar ${nombreMes} con este resultado? Vas a poder reabrirlo después si necesitás corregir algo.`)) { onCerrar(mesVer, { ...en, remanente, disponibleSeb }); if (exportarPDF) exportarPDF(mesVer, { ...en, remanente, disponibleSeb }, true); } }} style={{ width: "100%", background: T.accent, color: "#fff", border: "none", borderRadius: 9, padding: "11px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Cerrar mes</button>
        )}
      </div>
    </div>

    {meses.length > 0 && <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 8 }}>Historial por mes</div>
      <div style={{ display: "flex", gap: 7, overflowX: "auto", paddingBottom: 4 }}>
        {meses.map(mk => { const activo = mk === mesVer; const [m2, y2] = mk.split("/").map(Number); const nm = MESES_LARGOS[(m2 || 1) - 1]?.slice(0, 3) || m2; const cerradoM = (cierres || {})[mk]; return (<button key={mk} onClick={() => setMesVer(mk)} style={{ flexShrink: 0, background: activo ? T.navy : T.card, color: activo ? "#fff" : T.text, border: `1px solid ${cerradoM ? BRASS : (activo ? T.navy : T.border)}`, borderRadius: 10, padding: "9px 12px", cursor: "pointer", textAlign: "left" }}>
          <div style={{ fontSize: 11, fontWeight: 700 }}>{nm} '{String(y2).padStart(2, "0")}{cerradoM ? " 🔒" : ""}</div>
        </button>); })}
      </div>
    </div>}
    <div style={{ textAlign: "center", color: T.muted, fontSize: 12, padding: "6px 18px", lineHeight: 1.6 }}>Este número se calcula solo con Cobrado, Pagado y Gastos de {nombreMes}. Lo pendiente no se resta ni se suma todavía.</div>
  </div>);
}

function ContactosBody({ contactos, onSave }) {
  const [form, setForm] = React.useState(null);
  const lista = (contactos || []).slice().sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
  function guardar() { if (!form.nombre?.trim()) { alert("Poné al menos el nombre."); return; } const arr = form.id ? lista.map(c => c.id === form.id ? form : c) : [...lista, { ...form, id: uid() + Date.now() }]; onSave(arr); setForm(null); }
  function borrar(id) { if (confirm("¿Borrar este contacto?")) onSave(lista.filter(c => c.id !== id)); }
  const waLink = (c) => { const clean = String(c.telefono || "").replace(/\D/g, ""); const num = clean.startsWith("54") ? clean : "549" + clean; return `https://wa.me/${num}`; };
  return (<div style={{ flex: 1, overflowY: "auto", padding: "14px 16px 24px" }}>
    {!form && <button onClick={() => setForm({ nombre: "", telefono: "", email: "", alias: "", nota: "" })} style={{ width: "100%", background: T.accent, color: "#fff", border: "none", borderRadius: 11, padding: "12px", fontSize: 14, fontWeight: 700, cursor: "pointer", marginBottom: 14 }}>＋ Nuevo contacto favorito</button>}
    {form && <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 12, padding: 13, marginBottom: 14 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 9 }}>{form.id ? "Editar contacto" : "Nuevo contacto"}</div>
      {[["nombre", "Nombre y apellido"], ["telefono", "WhatsApp (ej: 1145678900)"], ["email", "Email (opcional)"], ["alias", "Alias/CVU Mercado Pago (opcional)"], ["nota", "Nota (ej: proveedor de hierro)"]].map(([k, ph]) => <input key={k} value={form[k] || ""} onChange={e => setForm({ ...form, [k]: e.target.value })} placeholder={ph} inputMode={k === "telefono" ? "tel" : "text"} style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text, marginBottom: 8, boxSizing: "border-box" }} />)}
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={() => setForm(null)} style={{ flex: 1, background: "none", color: T.sub, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Cancelar</button>
        <button onClick={guardar} style={{ flex: 2, background: T.accent, color: "#fff", border: "none", borderRadius: 9, padding: "11px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Guardar</button>
      </div>
    </div>}
    {lista.length === 0 && !form && <div style={{ textAlign: "center", color: T.muted, fontSize: 13, padding: "26px 18px", lineHeight: 1.6 }}>Sin contactos favoritos.<br />Cargalos y después decime: <span style={{ color: T.sub }}>"mandale un WhatsApp a Enrico"</span>.</div>}
    {lista.map(c => (<div key={c.id} style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: T.rsm, padding: "11px 13px", marginBottom: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: T.text }}>{c.nombre}</div>
          <div style={{ fontSize: 11.5, color: T.sub, marginTop: 2, lineHeight: 1.5 }}>{c.telefono ? `📲 ${c.telefono}` : ""}{c.email ? `${c.telefono ? " · " : ""}✉️ ${c.email}` : ""}{c.alias ? ` · 💳 ${c.alias}` : ""}{c.nota ? <div style={{ color: T.muted }}>{c.nota}</div> : null}</div>
        </div>
        <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
          {c.telefono && <a href={waLink(c)} target="_blank" rel="noreferrer" style={{ background: "#25D366", color: "#fff", borderRadius: 8, padding: "6px 9px", fontSize: 12, fontWeight: 700, textDecoration: "none" }}>WA</a>}
          <button onClick={() => setForm(c)} style={{ background: "none", border: `1px solid ${T.border}`, color: T.sub, borderRadius: 8, padding: "6px 9px", fontSize: 12, cursor: "pointer" }}>✎</button>
          <button onClick={() => borrar(c.id)} style={{ background: "none", border: "none", color: T.muted, fontSize: 13, cursor: "pointer" }}>✕</button>
        </div>
      </div>
    </div>))}
  </div>);
}

function CamaraMini({ cam }) {
  const [tick, setTick] = React.useState(0);
  const [err, setErr] = React.useState(false);
  React.useEffect(() => { setErr(false); if (cam.tipo !== "snapshot") return; const iv = setInterval(() => setTick(t => t + 1), 5000); return () => clearInterval(iv); }, [cam.tipo, cam.url]);
  const src = cam.tipo === "snapshot" ? (cam.url + (cam.url.includes("?") ? "&" : "?") + "_t=" + tick) : cam.url;
  return (<div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 12, overflow: "hidden", marginBottom: 12 }}>
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "9px 12px", background: "#12100C" }}>
      <div style={{ fontSize: 12.5, fontWeight: 700, color: "#fff" }}>● {cam.nombre || "Cámara"}</div>
      {cam.url && <a href={cam.url} target="_blank" rel="noreferrer" style={{ fontSize: 11, color: "#fff", opacity: .75, textDecoration: "none" }}>Abrir ↗</a>}
    </div>
    <div style={{ position: "relative", width: "100%", aspectRatio: "16/9", background: "#0a0f17" }}>
      {cam.tipo === "iframe" ? <iframe src={cam.url} title={cam.nombre} style={{ width: "100%", height: "100%", border: "none" }} allow="autoplay; fullscreen" />
        : cam.tipo === "hls" ? <video src={cam.url} controls playsInline muted style={{ width: "100%", height: "100%", objectFit: "cover", background: "#000" }} onError={() => setErr(true)} />
          : cam.url ? <img src={src} alt={cam.nombre} style={{ width: "100%", height: "100%", objectFit: "cover", display: err ? "none" : "block" }} onError={() => setErr(true)} onLoad={() => setErr(false)} /> : null}
      {(err || !cam.url) && <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: "rgba(255,255,255,.6)", fontSize: 11.5, textAlign: "center", padding: 16, gap: 6 }}><div style={{ fontSize: 22 }}>📹</div><div>No se pudo mostrar la cámara acá.<br />Tocá "Abrir ↗" para verla, o revisá la URL en la app de V+V.</div></div>}
    </div>
  </div>);
}

function CamarasBody({ camaras, onSave }) {
  const lista = camaras || [];
  const [form, setForm] = React.useState(null);
  function guardar() { if (!form.nombre?.trim() || !form.url?.trim()) { alert("Poné un nombre y la URL de la cámara."); return; } const arr = form.id ? lista.map(c => c.id === form.id ? form : c) : [...lista, { ...form, id: uid() + Date.now() }]; onSave(arr); setForm(null); }
  function borrar(id) { if (confirm("¿Borrar esta cámara?")) onSave(lista.filter(c => c.id !== id)); }
  return (<div style={{ flex: 1, overflowY: "auto", padding: "14px 16px 24px" }}>
    {!form && <button onClick={() => setForm({ nombre: "", url: "", tipo: "snapshot" })} style={{ width: "100%", background: T.accent, color: "#fff", border: "none", borderRadius: 11, padding: "12px", fontSize: 14, fontWeight: 700, cursor: "pointer", marginBottom: 14 }}>＋ Agregar cámara</button>}
    {form && <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 12, padding: 13, marginBottom: 14 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 9 }}>{form.id ? "Editar cámara" : "Nueva cámara"}</div>
      <input value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} placeholder="Nombre (ej: Castores - Frente)" style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text, marginBottom: 8, boxSizing: "border-box" }} />
      <input value={form.url} onChange={e => setForm({ ...form, url: e.target.value })} placeholder="URL del stream o embed (https://…)" style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text, marginBottom: 8, boxSizing: "border-box" }} />
      <select value={form.tipo} onChange={e => setForm({ ...form, tipo: e.target.value })} style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text, marginBottom: 10 }}>
        <option value="snapshot">Foto que se refresca (JPG/snapshot)</option>
        <option value="hls">Video en vivo (HLS .m3u8)</option>
        <option value="iframe">Página / embed web (iframe)</option>
        <option value="mjpeg">MJPEG</option>
      </select>
      <div style={{ fontSize: 11, color: T.muted, lineHeight: 1.5, marginBottom: 10 }}>Necesitás una URL web de la cámara (snapshot JPG, HLS .m3u8 o embed). Las que solo andan por RTSP o por la app del fabricante no se pueden mostrar acá.</div>
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={() => setForm(null)} style={{ flex: 1, background: "none", color: T.sub, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Cancelar</button>
        <button onClick={guardar} style={{ flex: 2, background: T.accent, color: "#fff", border: "none", borderRadius: 9, padding: "11px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Guardar</button>
      </div>
    </div>}
    {lista.length === 0 && !form && <div style={{ textAlign: "center", color: T.muted, fontSize: 13, padding: "26px 18px", lineHeight: 1.7 }}>No hay cámaras todavía.<br />Tocá "＋ Agregar cámara" y pegá la URL del stream.</div>}
    {lista.map(c => <div key={c.id} style={{ position: "relative" }}><CamaraMini cam={c} /><div style={{ position: "absolute", top: 8, right: 10, display: "flex", gap: 6 }}><button onClick={() => setForm(c)} style={{ background: "rgba(0,0,0,.5)", border: "none", color: "#fff", borderRadius: 7, padding: "4px 8px", fontSize: 11, cursor: "pointer" }}>✎</button><button onClick={() => borrar(c.id)} style={{ background: "rgba(0,0,0,.5)", border: "none", color: "#fff", borderRadius: 7, padding: "4px 8px", fontSize: 11, cursor: "pointer" }}>✕</button></div></div>)}
  </div>);
}

function ProyectosBody({ proyectos, sel, setSel, guardar, hablar, pasarAObra }) {
  const [nuevo, setNuevo] = useState(""); const [nota, setNota] = useState(""); const [edNota, setEdNota] = useState(null);
  const inp = { width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text, marginBottom: 8, boxSizing: "border-box", fontFamily: "inherit" };
  const p = (proyectos || []).find(x => x.id === sel);
  const upd = (patch) => guardar(proyectos.map(x => x.id === p.id ? { ...x, ...patch } : x));
  if (p) return (<div style={{ flex: 1, overflowY: "auto", padding: "14px 16px 24px" }}>
    <button onClick={() => { setSel(null); setEdNota(null); }} style={{ background: T.accent, border: 0, color: "#fff", fontSize: 14, fontWeight: 800, padding: "11px 18px", borderRadius: 10, cursor: "pointer", marginBottom: 12 }}>← Volver a todos los proyectos</button>
    <input value={p.nombre} onChange={e => upd({ nombre: e.target.value })} style={{ ...inp, fontFamily: T.serif, fontSize: 20, fontWeight: 700 }} />
    <div style={{ display: "flex", gap: 7 }}><input value={p.estado || ""} onChange={e => upd({ estado: e.target.value })} placeholder="Estado (ej: En negociación)" style={{ ...inp, flex: 1 }} />
</div>
    <textarea value={p.resumen || ""} onChange={e => upd({ resumen: e.target.value })} placeholder="Resumen general: dónde estamos parados" rows={3} style={{ ...inp, resize: "vertical" }} />
    <button onClick={() => { if (!window.confirm(`¿Pasar "${p.nombre}" a obra?\n\nSe crea la obra en la solapa Obras (con el resumen y las novedades en sus observaciones) y el proyecto sale de esta lista.`)) return; const obs = [p.resumen ? "Resumen del proyecto: " + p.resumen : "", ...(p.diario || []).slice().reverse().map(n => `${n.fecha}: ${n.texto}`)].filter(Boolean).join("\n"); pasarAObra(p, obs); }} style={{ width: "100%", background: "none", color: T.accent, border: `1px solid ${T.accent}`, borderRadius: 11, padding: "12px", fontSize: 13.5, fontWeight: 700, cursor: "pointer", marginBottom: 8 }}>🏗 Pasar a obra (terminó como proyecto)</button>
    <button onClick={() => hablar(p.nombre)} style={{ width: "100%", background: T.accent, color: "#fff", border: "none", borderRadius: 11, padding: "12px", fontSize: 13.5, fontWeight: 700, cursor: "pointer", marginBottom: 14 }}>💬 Hablar con Tita sobre este proyecto</button>
    <div style={{ fontSize: 11, fontWeight: 800, color: BRASS, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 8 }}>Diario de novedades</div>
    <textarea value={nota} onChange={e => setNota(e.target.value)} placeholder="Escribí una novedad (o contale a Tita y ella la anota)" rows={2} style={{ ...inp, resize: "vertical" }} />
    <button onClick={() => { const t = nota.trim(); if (!t) return; upd({ diario: [{ id: "n_" + Date.now(), fecha: hoyStr(), ts: Date.now(), texto: t }, ...(p.diario || [])] }); setNota(""); }} style={{ background: T.accent, color: "#fff", border: "none", borderRadius: 9, padding: "10px 16px", fontSize: 13, fontWeight: 700, cursor: "pointer", marginBottom: 12 }}>Agregar novedad</button>
    {(p.diario || []).length === 0 && <div style={{ color: T.muted, fontSize: 13, padding: "10px 2px" }}>Todavía no hay novedades.</div>}
    {(p.diario || []).map(n => (<div key={n.id} style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 11, padding: "11px 13px", marginBottom: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: T.muted, marginBottom: 4 }}><span>{n.fecha}</span><span><button onClick={() => setEdNota(edNota === n.id ? null : n.id)} style={{ background: "none", border: 0, color: T.sub, cursor: "pointer", fontSize: 11 }}>{edNota === n.id ? "Listo" : "Editar"}</button> · <button onClick={() => { if (confirm("¿Borrar esta novedad?")) upd({ diario: p.diario.filter(x => x.id !== n.id) }); }} style={{ background: "none", border: 0, color: "#C0392B", cursor: "pointer", fontSize: 11 }}>Borrar</button></span></div>
      {edNota === n.id ? <textarea value={n.texto} onChange={e => upd({ diario: p.diario.map(x => x.id === n.id ? { ...x, texto: e.target.value } : x) })} rows={3} style={{ ...inp, marginBottom: 0 }} /> : <div style={{ fontSize: 13.5, lineHeight: 1.55, whiteSpace: "pre-wrap", color: T.text }}>{n.texto}</div>}
    </div>))}
    <button onClick={() => { setSel(null); setEdNota(null); }} style={{ display: "block", width: "100%", marginTop: 16, background: "none", border: `1px solid ${T.accent}`, color: T.accent, fontSize: 14, fontWeight: 800, padding: "12px", borderRadius: 10, cursor: "pointer" }}>← Volver a todos los proyectos</button>
    <button onClick={() => { if (confirm("¿Borrar el proyecto y todo su diario?")) { guardar(proyectos.filter(x => x.id !== p.id)); setSel(null); } }} style={{ marginTop: 14, background: "none", border: `1px solid ${T.border}`, color: "#C0392B", borderRadius: 9, padding: "9px 14px", fontSize: 12, cursor: "pointer" }}>Borrar proyecto</button>
  </div>);
  return (<div style={{ flex: 1, overflowY: "auto", padding: "14px 16px 24px" }}>
    <div style={{ display: "flex", gap: 7, marginBottom: 14 }}><input value={nuevo} onChange={e => setNuevo(e.target.value)} placeholder="Nuevo proyecto (ej: San Telmo)" style={{ ...inp, flex: 1, marginBottom: 0 }} />
      <button onClick={() => { const n = nuevo.trim(); if (!n) return; const id = "py_" + Date.now(); guardar([...(proyectos || []), { id, nombre: n, tipo: "proyecto", estado: "En curso", resumen: "", diario: [] }]); setNuevo(""); setSel(id); }} style={{ background: T.accent, color: "#fff", border: "none", borderRadius: 9, padding: "0 16px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>＋</button></div>
    {(proyectos || []).length === 0 && <div style={{ textAlign: "center", color: T.muted, fontSize: 13, padding: "30px 18px" }}>Todavía no hay proyectos. Creá uno o contale a Tita cómo va.</div>}
    {(proyectos || []).map(x => { const u = (x.diario || [])[0]; return (<div key={x.id} onClick={() => setSel(x.id)} style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 11, padding: "13px", marginBottom: 9, cursor: "pointer" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}><div style={{ fontSize: 14.5, fontWeight: 800, color: T.text }}>{x.nombre}</div><div style={{ fontSize: 11, fontWeight: 700, color: T.accent, whiteSpace: "nowrap" }}>{x.estado || ""}</div></div>
      <div style={{ fontSize: 12.5, color: T.sub, marginTop: 4, lineHeight: 1.5 }}>{u ? <><b>{u.fecha}:</b> {u.texto.length > 140 ? u.texto.slice(0, 140) + "…" : u.texto}</> : (x.resumen || "Sin novedades cargadas.")}</div>
      <div style={{ fontSize: 10.5, color: T.muted, marginTop: 4 }}>{(x.diario || []).length} novedades</div></div>); })}
  </div>);
}


function ReunionesBody({ proyectos, guardarProyectos, cargarJsPDF }) {
  const [titulo, setTitulo] = useState(""); const [proy, setProy] = useState(""); const [partic, setPartic] = useState("");
  const [estado, setEstado] = useState("idle"); // idle | grabando | pausa | procesando | listo
  const [seg, setSeg] = useState(0); const [partes, setPartes] = useState([]); const [texto, setTexto] = useState("");
  const [msg, setMsg] = useState(""); const [lista, setLista] = useState([]); const [abierta, setAbierta] = useState(null); const [guardarDiario, setGuardarDiario] = useState(true);
  const rec = useRef({ stream: null, mr: null, timer: null, seg: null, activo: false, idx: 0, mime: "", wake: null, res: {}, pend: 0 });
  const inp = { width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 16, color: T.text, marginBottom: 8, boxSizing: "border-box", fontFamily: "inherit" };
  const btn = (bg, col) => ({ background: bg, color: col || "#fff", border: bg === "none" ? `1px solid ${T.border}` : "none", borderRadius: 11, padding: "13px", fontSize: 14, fontWeight: 700, cursor: "pointer" });
  useEffect(() => { storage.get("sebastian_reuniones").then(r => { try { setLista(r?.value ? JSON.parse(r.value) : []); } catch { } }).catch(() => { }); try { const b = localStorage.getItem("reunion_borrador"); if (b) { const d = JSON.parse(b); if (d.texto) { setTexto(d.texto); setTitulo(d.titulo || ""); setEstado("listo"); setMsg("Recuperé una grabación que quedó sin guardar."); } } } catch { } return () => limpiar(); }, []);
  const persistLista = (n) => { setLista(n); storage.set("sebastian_reuniones", JSON.stringify(n)).catch(() => { }); };
  function limpiar() { const r = rec.current; r.activo = false; try { clearInterval(r.timer); clearTimeout(r.seg); } catch { } try { r.mr && r.mr.state !== "inactive" && r.mr.stop(); } catch { } try { r.stream && r.stream.getTracks().forEach(t => t.stop()); } catch { } try { r.wake && r.wake.release(); } catch { } }
  const fmt = (n) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
  function b64(blob) { return new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result).split(",")[1]); f.onerror = no; f.readAsDataURL(blob); }); }
  async function transcribir(i, blob, mime) {
    const r = rec.current; r.pend++; setPartes(p => { const n = p.slice(); n[i] = { ok: false, blob, mime, txt: "", est: "subiendo" }; return n; });
    try {
      const a = await b64(blob);
      const rp = await fetch("/api/transcribir", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ audio: a, mime }) });
      const d = await rp.json().catch(() => ({})); if (!rp.ok) throw new Error(d.error?.message || "Error " + rp.status);
      r.res[i] = d.text || ""; setPartes(p => { const n = p.slice(); n[i] = { ...n[i], ok: true, txt: d.text || "", est: "ok", blob: null }; return n; });
      try { localStorage.setItem("reunion_borrador", JSON.stringify({ titulo, texto: Object.keys(r.res).sort((x, y) => x - y).map(k => r.res[k]).join("\n\n") })); } catch { }
    } catch (e) { setPartes(p => { const n = p.slice(); n[i] = { ...n[i], ok: false, est: "error: " + (e.message || e) }; return n; }); setMsg("Un tramo no se pudo transcribir (" + (e.message || e) + "). Tocá Reintentar abajo."); }
    r.pend--;
  }
  function arrancarTramo() {
    const r = rec.current; if (!r.activo) return;
    const mr = new MediaRecorder(r.stream, { mimeType: r.mime || undefined, audioBitsPerSecond: 32000 }); const trozos = []; const i = r.idx++;
    mr.ondataavailable = e => { if (e.data && e.data.size) trozos.push(e.data); };
    mr.onstop = () => { const blob = new Blob(trozos, { type: r.mime || "audio/webm" }); if (blob.size > 1500) transcribir(i, blob, r.mime || "audio/webm"); };
    mr.start(); r.mr = mr; r.seg = setTimeout(() => { try { mr.stop(); } catch { } arrancarTramo(); }, 120000);
  }
  async function grabar() {
    setMsg("");
    try {
      if (!navigator.mediaDevices || !window.MediaRecorder) { setMsg("Este navegador no permite grabar. Probá con Safari o Chrome actualizado."); return; }
      const r = rec.current; r.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      r.mime = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find(m => MediaRecorder.isTypeSupported(m)) || "";
      r.activo = true; r.idx = 0; r.res = {}; setPartes([]); setTexto(""); setSeg(0); setEstado("grabando");
      try { r.wake = await navigator.wakeLock.request("screen"); } catch { }
      r.timer = setInterval(() => setSeg(s => s + 1), 1000); arrancarTramo();
    } catch (e) { setMsg("No pude usar el micrófono: " + (e.message || e) + ". Revisá el permiso del navegador."); }
  }
  function pausar() { const r = rec.current; if (estado === "grabando") { r.activo = false; clearInterval(r.timer); clearTimeout(r.seg); try { r.mr.stop(); } catch { } setEstado("pausa"); } else { r.activo = true; r.timer = setInterval(() => setSeg(s => s + 1), 1000); arrancarTramo(); setEstado("grabando"); } }
  async function terminar() {
    const r = rec.current; r.activo = false; clearInterval(r.timer); clearTimeout(r.seg); try { r.mr && r.mr.state !== "inactive" && r.mr.stop(); } catch { } try { r.stream.getTracks().forEach(t => t.stop()); } catch { } try { r.wake && r.wake.release(); } catch { }
    setEstado("procesando"); setMsg("Transcribiendo lo último…");
    for (let k = 0; k < 120 && (r.pend > 0 || k < 3); k++) await new Promise(ok => setTimeout(ok, 500));
    unir(); setEstado("listo"); setMsg("");
  }
  function unir() { const r = rec.current; setTexto(Object.keys(r.res).sort((x, y) => x - y).map(k => r.res[k]).join("\n\n").trim()); }
  async function reintentar() { const r = rec.current; const fall = partes.map((p, i) => ({ p, i })).filter(x => x.p && !x.p.ok && x.p.blob); for (const x of fall) { r.pend++; await transcribir(x.i, x.p.blob, x.p.mime); r.pend--; } await new Promise(ok => setTimeout(ok, 300)); unir(); setMsg(""); }
  async function subirArchivo(e) { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (!f) return; if (f.size > 3e6) { setMsg("Ese audio pesa " + (f.size / 1e6).toFixed(1) + " MB; el límite por archivo es 3 MB. Grabá directo desde acá, que lo parte solo."); return; } setEstado("procesando"); setMsg("Transcribiendo el audio…"); const r = rec.current; r.res = {}; r.pend = 0; await transcribir(0, f, f.type || "audio/mp4"); await new Promise(ok => setTimeout(ok, 300)); unir(); setEstado("listo"); setMsg(""); }
  async function resumirIA(txt) {
    const prompt = `Sos el asistente de Sebastián (presidente de V+V Construcciones). Te paso la transcripción de una reunión. Armá el acta. Respondé SOLO un JSON válido, sin texto antes ni después, con esta forma:\n{"titulo":"título corto","resumen":"3 a 5 líneas con lo esencial","temas":[{"tema":"nombre del tema","detalle":"qué se dijo, 1 a 3 oraciones"}],"decisiones":["..."],"pendientes":[{"quien":"responsable o 'sin asignar'","que":"tarea","cuando":"plazo o 'sin fecha'"}],"proximos_pasos":["..."]}\nSolo incluí lo que realmente se dijo; no inventes nombres, números ni fechas. Si algo no se entiende, omitilo. Español rioplatense, claro y directo.\n\nTítulo dado por el usuario: ${titulo || "(sin título)"}\nParticipantes: ${partic || "(no indicados)"}\n\nTRANSCRIPCIÓN:\n"""${txt.slice(0, 90000)}"""`;
    const out = await callAI([{ role: "user", content: prompt }], "Devolvés únicamente JSON válido.", "", false);
    const i = out.indexOf("{"), j = out.lastIndexOf("}"); if (i < 0 || j < i) throw new Error(out.slice(0, 200));
    return JSON.parse(out.slice(i, j + 1));
  }
  async function pdfActa(a) {
    const lib = await cargarJsPDF(); if (!lib) { alert("No pude cargar el generador de PDF (revisá internet)."); return; }
    const { jsPDF } = lib; const doc = new jsPDF({ unit: "mm", format: "a4" }); const W = 210, M = 16; let y = 0;
    const nueva = (h) => { if (y + h > 280) { doc.addPage(); y = 18; } };
    doc.setFillColor(27, 26, 22); doc.rect(0, 0, W, 26, "F"); doc.setTextColor(176, 137, 79); doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.text("ACTA DE REUNIÓN", M, 14);
    doc.setTextColor(230, 230, 230); doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.text(a.fecha || hoyStr(), W - M, 14, { align: "right" }); doc.text("Mi Asistente · Sebastián", M, 21);
    y = 38; doc.setTextColor(27, 26, 22); doc.setFont("helvetica", "bold"); doc.setFontSize(16); const tl = doc.splitTextToSize(a.titulo || "Reunión", W - 2 * M); doc.text(tl, M, y); y += tl.length * 7;
    doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(110, 105, 94);
    if (a.proyecto) { doc.text("Proyecto: " + a.proyecto, M, y); y += 5; } if (a.participantes) { const pl = doc.splitTextToSize("Participantes: " + a.participantes, W - 2 * M); doc.text(pl, M, y); y += pl.length * 5; }
    y += 2; doc.setDrawColor(176, 137, 79); doc.setLineWidth(0.5); doc.line(M, y, W - M, y); y += 8;
    const sec = (t) => { nueva(14); doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(161, 124, 62); doc.text(t.toUpperCase(), M, y); y += 6; doc.setTextColor(40, 40, 40); };
    const par = (t, bold, ind) => { doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(10); const l = doc.splitTextToSize(String(t || ""), W - 2 * M - (ind || 0)); l.forEach(x => { nueva(5.2); doc.text(x, M + (ind || 0), y); y += 5; }); };
    if (a.resumen) { sec("Resumen"); par(a.resumen); y += 4; }
    if ((a.temas || []).length) { sec("Temas tratados"); a.temas.forEach(t => { par("• " + t.tema, true); if (t.detalle) par(t.detalle, false, 4); y += 1.5; }); y += 3; }
    if ((a.decisiones || []).length) { sec("Decisiones"); a.decisiones.forEach(d => par("- " + d, false)); y += 3; }
    if ((a.pendientes || []).length) { sec("Pendientes"); a.pendientes.forEach(p => { par("[  ] " + p.que, true); par("Responsable: " + (p.quien || "sin asignar") + "  ·  Plazo: " + (p.cuando || "sin fecha"), false, 5); y += 1.5; }); y += 3; }
    if ((a.proximos_pasos || []).length) { sec("Próximos pasos"); a.proximos_pasos.forEach(d => par("> " + d, false)); }
    const pgs = doc.getNumberOfPages(); for (let i = 1; i <= pgs; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(150); doc.text(`${i}/${pgs}`, W - M, 290, { align: "right" }); }
    doc.save(`Acta_${String(a.titulo || "reunion").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "_").slice(0, 40)}_${(a.fecha || hoyStr()).replace(/\//g, "-")}.pdf`);
  }
  async function generar() {
    if (!texto.trim()) { setMsg("No hay texto para resumir."); return; }
    setEstado("procesando"); setMsg("Armando el acta…");
    try {
      const a = await resumirIA(texto); const pn = (proyectos || []).find(p => p.id === proy);
      const reg = { id: "r_" + Date.now(), fecha: hoyStr(), ts: Date.now(), titulo: titulo.trim() || a.titulo || "Reunión", participantes: partic.trim(), proyecto: pn ? pn.nombre : "", proyectoId: proy || "", transcripcion: texto, acta: a };
      persistLista([reg, ...lista]);
      if (pn && guardarDiario) { const nota = `Reunión "${reg.titulo}": ${a.resumen || ""}${(a.decisiones || []).length ? "\nDecisiones: " + a.decisiones.join("; ") : ""}${(a.pendientes || []).length ? "\nPendientes: " + a.pendientes.map(p => `${p.que} (${p.quien || "sin asignar"}, ${p.cuando || "sin fecha"})`).join("; ") : ""}`; guardarProyectos((proyectos || []).map(p => p.id === pn.id ? { ...p, diario: [{ id: "n_" + Date.now(), fecha: hoyStr(), ts: Date.now(), texto: nota }, ...(p.diario || [])] } : p)); }
      try { localStorage.removeItem("reunion_borrador"); } catch { }
      await pdfActa({ ...a, titulo: reg.titulo, fecha: reg.fecha, proyecto: reg.proyecto, participantes: reg.participantes });
      setEstado("idle"); setTexto(""); setTitulo(""); setPartic(""); setPartes([]); setAbierta(reg.id); setMsg("Listo: bajé el PDF y quedó guardada la reunión abajo.");
    } catch (e) { setEstado("listo"); setMsg("No pude armar el acta: " + (e.message || e) + ". La transcripción sigue acá, probá de nuevo."); }
  }
  const hayError = partes.some(p => p && !p.ok && p.blob);
  return (<div style={{ flex: 1, overflowY: "auto", padding: "14px 16px 24px" }}>
    {(estado === "idle" || estado === "grabando" || estado === "pausa") && <>
      <input value={titulo} onChange={e => setTitulo(e.target.value)} placeholder="Título (ej: Reunión San Telmo)" style={inp} disabled={estado !== "idle"} />
      <select value={proy} onChange={e => setProy(e.target.value)} style={inp} disabled={estado !== "idle"}><option value="">Proyecto (opcional)</option>{(proyectos || []).map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select>
      <input value={partic} onChange={e => setPartic(e.target.value)} placeholder="Participantes (opcional)" style={inp} disabled={estado !== "idle"} />
    </>}
    {estado === "idle" && <><button onClick={grabar} style={{ ...btn("#C0392B"), width: "100%", fontSize: 16, padding: "16px" }}>🎙 Empezar a grabar</button>
      <label style={{ display: "block", textAlign: "center", color: T.sub, fontSize: 12.5, marginTop: 10, cursor: "pointer" }}>o <u>subir un audio corto</u> (hasta 3 MB)<input type="file" accept="audio/*" onChange={subirArchivo} style={{ display: "none" }} /></label>
      <div style={{ fontSize: 11.5, color: T.muted, marginTop: 10, lineHeight: 1.5 }}>Dejá la pantalla prendida y la app abierta mientras grabás. Se transcribe cada 2 minutos; cuando terminás, se arma el acta en PDF.</div></>}
    {(estado === "grabando" || estado === "pausa") && <div style={{ textAlign: "center", padding: "10px 0" }}>
      <div style={{ fontFamily: T.serif, fontSize: 46, fontWeight: 700, color: estado === "grabando" ? "#C0392B" : T.sub }}>{estado === "grabando" ? "● " : "❚❚ "}{fmt(seg)}</div>
      <div style={{ fontSize: 12, color: T.sub, marginBottom: 14 }}>{estado === "grabando" ? "Grabando… no cierres la app" : "En pausa"}</div>
      <div style={{ display: "flex", gap: 8 }}><button onClick={pausar} style={{ ...btn("none", T.text), flex: 1 }}>{estado === "grabando" ? "Pausar" : "Seguir"}</button><button onClick={terminar} style={{ ...btn(T.accent), flex: 1.4 }}>Terminar y armar acta</button></div>
    </div>}
    {estado === "procesando" && <div style={{ textAlign: "center", color: T.sub, padding: "30px 10px", fontSize: 14 }}>⏳ {msg || "Procesando…"}</div>}
    {estado === "listo" && <>
      <div style={{ fontSize: 11, fontWeight: 800, color: BRASS, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 6 }}>Transcripción (podés corregirla)</div>
      <textarea value={texto} onChange={e => setTexto(e.target.value)} rows={10} style={{ ...inp, resize: "vertical", fontSize: 14, lineHeight: 1.5 }} />
      <input value={titulo} onChange={e => setTitulo(e.target.value)} placeholder="Título de la reunión" style={inp} />
      <select value={proy} onChange={e => setProy(e.target.value)} style={inp}><option value="">Proyecto (opcional)</option>{(proyectos || []).map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select>
      <input value={partic} onChange={e => setPartic(e.target.value)} placeholder="Participantes (opcional)" style={inp} />
      {proy && <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12.5, color: T.sub, marginBottom: 10 }}><input type="checkbox" checked={guardarDiario} onChange={e => setGuardarDiario(e.target.checked)} />Anotar el resumen en el diario del proyecto</label>}
      {hayError && <button onClick={reintentar} style={{ ...btn("none", "#C0392B"), width: "100%", marginBottom: 8 }}>Reintentar tramos que fallaron</button>}
      <div style={{ display: "flex", gap: 8 }}><button onClick={() => { if (confirm("¿Descartar esta grabación?")) { setEstado("idle"); setTexto(""); setPartes([]); try { localStorage.removeItem("reunion_borrador"); } catch { } } }} style={{ ...btn("none", T.sub), flex: 1 }}>Descartar</button><button onClick={generar} style={{ ...btn(T.accent), flex: 2 }}>📄 Generar acta en PDF</button></div>
    </>}
    {msg && estado !== "procesando" && <div style={{ fontSize: 12.5, color: T.sub, margin: "10px 0", lineHeight: 1.5 }}>{msg}</div>}
    {estado === "idle" && lista.length > 0 && <div style={{ marginTop: 20 }}>
      <div style={{ fontSize: 11, fontWeight: 800, color: BRASS, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 8 }}>Reuniones anteriores</div>
      {lista.map(r => <div key={r.id} style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 11, padding: "12px 13px", marginBottom: 9 }}>
        <div onClick={() => setAbierta(abierta === r.id ? null : r.id)} style={{ cursor: "pointer" }}><div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><div style={{ fontSize: 14, fontWeight: 800 }}>{r.titulo}</div><div style={{ fontSize: 11, color: T.muted }}>{r.fecha}</div></div>
          <div style={{ fontSize: 12, color: T.sub, marginTop: 3 }}>{r.proyecto ? r.proyecto + " · " : ""}{r.acta && r.acta.resumen ? r.acta.resumen.slice(0, 110) + (r.acta.resumen.length > 110 ? "…" : "") : ""}</div></div>
        {abierta === r.id && <div style={{ marginTop: 10 }}>
          {r.acta && r.acta.resumen && <div style={{ fontSize: 13, lineHeight: 1.55, marginBottom: 8 }}>{r.acta.resumen}</div>}
          {((r.acta && r.acta.temas) || []).map((t, i) => <div key={i} style={{ fontSize: 12.5, marginBottom: 4 }}><b>{t.tema}:</b> {t.detalle}</div>)}
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}><button onClick={() => pdfActa({ ...r.acta, titulo: r.titulo, fecha: r.fecha, proyecto: r.proyecto, participantes: r.participantes })} style={{ ...btn(T.accent), flex: 1, padding: "10px" }}>📄 PDF</button>
            <button onClick={() => { if (confirm("¿Borrar esta reunión?")) persistLista(lista.filter(x => x.id !== r.id)); }} style={{ ...btn("none", "#C0392B"), padding: "10px 14px" }}>Borrar</button></div>
        </div>}
      </div>)}
    </div>}
  </div>);
}
