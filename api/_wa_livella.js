// Livella por WhatsApp (pedido #105): los jefes de obra y Dirección le escriben al número de Livella y la IA contesta con datos reales.
// Secretos en Vercel (nunca acá): LIVELLA_WA_TOKEN, LIVELLA_WA_PHONE_ID, ANTHROPIC_API_KEY. Opcional: LIVELLA_WA_APP_SECRET (firma de Meta).
// Confidencial: Presupuesto, Compras y Cash Flow NUNCA se le dan a un jefe de obra (la IA de jefes no tiene herramientas que los lean).
import crypto from "crypto";
import { correrNexo } from "./mcp-nexo.js";

const URL_BASE = "https://qaubkwiwtszebdgfrizr.supabase.co";
const GRAPH = "https://graph.facebook.com/v25.0";
// huella (SHA-256) del token de verificación del webhook; el token en sí solo está en la configuración de Meta
const VERIFY_HUELLA = "dab3c6c2cb4c3666ea0d934b1bac44166cf5e292e71813c89dff53eb1b5b6690";
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");

async function leer(H, clave) {
  const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=valor&clave=eq.${encodeURIComponent(clave)}`, { headers: H });
  if (!r.ok) throw new Error("db " + r.status); const x = await r.json(); return x[0] ? x[0].valor : null;
}
async function escribir(H, clave, valor) {
  const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?on_conflict=clave`, { method: "POST", headers: { ...H, Prefer: "resolution=merge-duplicates" }, body: JSON.stringify({ clave, valor, actualizado: new Date().toISOString() }) });
  if (!r.ok) throw new Error("db " + r.status);
}
async function nuevo(H, clave, valor) {
  const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?on_conflict=clave`, { method: "POST", headers: { ...H, Prefer: "resolution=ignore-duplicates,return=representation" }, body: JSON.stringify({ clave, valor, actualizado: new Date().toISOString() }) });
  if (!r.ok) return false; const x = await r.json(); return Array.isArray(x) && x.length > 0;
}
// 5491123456789 (para comparar): saca el 9 de celular y el 15
export const telClave = (v) => { let d = String(v || "").replace(/\D/g, ""); d = d.replace(/^00/, ""); if (d.startsWith("54")) d = d.slice(2); d = d.replace(/^9/, "").replace(/^0/, ""); d = d.replace(/^(\d{2,4})15(\d{6,8})$/, "$1$2"); return d.slice(-10); };

export function verificar(q) {
  const tok = String((q && q["hub.verify_token"]) || "");
  if ((q && q["hub.mode"]) !== "subscribe" || !tok) return null;
  const h = crypto.createHash("sha256").update("livella-wa:" + tok).digest("hex");
  try { if (h.length === VERIFY_HUELLA.length && crypto.timingSafeEqual(Buffer.from(h), Buffer.from(VERIFY_HUELLA))) return String(q["hub.challenge"] || ""); } catch { }
  return null;
}

export async function enviar(para, texto) {
  const tk = process.env.LIVELLA_WA_TOKEN, id = process.env.LIVELLA_WA_PHONE_ID;
  if (!tk || !id) return { ok: false, error: "Falta LIVELLA_WA_TOKEN o LIVELLA_WA_PHONE_ID" };
  const r = await fetch(`${GRAPH}/${id}/messages`, { method: "POST", headers: { Authorization: "Bearer " + tk, "Content-Type": "application/json" }, body: JSON.stringify({ messaging_product: "whatsapp", to: String(para).replace(/\D/g, ""), type: "text", text: { body: String(texto).slice(0, 3800), preview_url: false } }) });
  const d = await r.json().catch(() => ({})); return { ok: r.ok, status: r.status, error: r.ok ? "" : (d.error && d.error.message) || "error" };
}

export async function enviarArchivo(para, url, nombre) {
  const tk = process.env.LIVELLA_WA_TOKEN, pid = process.env.LIVELLA_WA_PHONE_ID; if (!tk || !pid) return { ok: false, error: "sin credenciales" };
  const pdf = /\.pdf(\?|$)/i.test(url), vid = /\.mp4(\?|$)/i.test(url);
  const body = pdf ? { type: "document", document: { link: url, filename: (nombre || "documento").replace(/[^A-Za-z0-9._ -]/g, "").slice(0, 60) + ".pdf" } } : vid ? { type: "video", video: { link: url } } : { type: "image", image: { link: url } };
  const r = await fetch("https://graph.facebook.com/v25.0/" + pid + "/messages", { method: "POST", headers: { Authorization: "Bearer " + tk, "Content-Type": "application/json" }, body: JSON.stringify({ messaging_product: "whatsapp", to: para, ...body }) });
  const d = await r.json().catch(() => ({})); return { ok: r.ok, error: r.ok ? "" : (d.error && d.error.message) || "error" };
}

const TOOLS_DIR = [
  { name: "obras", description: "Cartera de obras con avance, etapa, jefe, entrega prevista, desvío y tarjetas vencidas.", input_schema: { type: "object", properties: {} } },
  { name: "obra", description: "Detalle de una obra: estado, últimos registros, actas, reclamos, último informe y semana.", input_schema: { type: "object", properties: { nombre: { type: "string" } }, required: ["nombre"] } },
  { name: "novedades", description: "Las «Novedades» del Inicio de Dirección, exactamente la misma lista (y la misma cantidad) que ve Sebastián en la app. Usala siempre para 'novedades'. Devuelve cantidad y la lista completa.", input_schema: { type: "object", properties: { obra: { type: "string", description: "opcional: filtrar por obra" } } } },
  { name: "para_resolver", description: "Lo que «espera una acción» de Dirección en el Inicio: adicionales, avisos de contratistas, tarjetas vencidas, definiciones. La misma lista que ve Sebastián.", input_schema: { type: "object", properties: { obra: { type: "string" } } } },
  { name: "cronograma", description: "Cronograma de una obra: cada tarea con fecha de inicio y fin vigentes, plan base y avance. Usalo SIEMPRE para preguntas de fechas (hormigón, platea, losa, etc.). Filtrá con texto, ej. platea.", input_schema: { type: "object", properties: { obra: { type: "string" }, texto: { type: "string" } }, required: ["obra"] } },
  { name: "archivos", description: "Fotos y PDF cargados en una obra (informes, actas de auditoría, avances, planos, remitos, adicionales). Devuelve lista con url, tipo y de qué es. Filtrá con texto (ej. losa, informe, acta) o tipo (foto|pdf). Si el usuario pide ver fotos o un PDF, buscalos con esto y mandáselos con mandar_archivo.", input_schema: { type: "object", properties: { obra: { type: "string" }, texto: { type: "string" }, tipo: { type: "string", enum: ["foto", "pdf"] } }, required: ["obra"] } },
  { name: "ver_fotos", description: "Mirá vos mismo hasta 4 fotos guardadas en Livella (urls que salen de archivos) para compararlas con la foto que mandó el usuario o con lo que reportan los registros. Usalo cuando haya que decidir si una foto es de una obra o si el avance coincide.", input_schema: { type: "object", properties: { urls: { type: "array", items: { type: "string" } } }, required: ["urls"] } },
  { name: "cargar_fotos_en_registro", description: "Carga en el REGISTRO de una obra las fotos que la persona mandó por este WhatsApp en la última hora (hasta 10). Usala cuando pida cargar, subir o guardar la foto en una obra. OBLIGATORIO: antes de llamarla, confirmá con la persona en una línea («¿La cargo en <obra>, en Registro? Respondé sí») y llamala recién cuando conteste sí. Solo agrega: no borra ni cambia nada. 'texto' = descripción corta opcional. Si te pide Auditoría, decile que por ahora solo se puede cargar en el Registro y ofrecé hacerlo ahí.", input_schema: { type: "object", properties: { obra: { type: "string" }, texto: { type: "string" } }, required: ["obra"] } },
  { name: "mandar_archivo", description: "Manda por este WhatsApp una foto o un PDF que salió de la herramienta archivos (pasá su url exacta). Hasta 5 por vez. Después contale en una línea qué le mandaste.", input_schema: { type: "object", properties: { urls: { type: "array", items: { type: "string" } } }, required: ["urls"] } },
  { name: "reclamos", description: "Reclamos y auditorías de contratistas.", input_schema: { type: "object", properties: { obra: { type: "string" }, solo_sin_respuesta: { type: "boolean" } } } },
  { name: "revision_planos", description: "Revisión de planos de una obra.", input_schema: { type: "object", properties: { obra: { type: "string" } }, required: ["obra"] } },
  { name: "buscar", description: "Busca una palabra en los datos de Livella.", input_schema: { type: "object", properties: { texto: { type: "string" } }, required: ["texto"] } },
];
// el jefe de obra NO tiene "buscar" ni "novedades" (leen todas las obras y datos internos): solo lo de SUS obras
const TOOLS_JEFE = TOOLS_DIR.filter((t) => ["obra", "reclamos", "revision_planos", "cronograma", "cargar_fotos_en_registro"].includes(t.name));

function permitida(rol, obras, nombre, argObra) {
  if (rol === "dir") return true;
  const q = norm(argObra || nombre); if (!q) return false;
  return (obras || []).some((o) => { const n = norm(o); return n && (n === q || n.includes(q) || q.includes(n)); });
}


const fAR = (t) => { const d = new Date((t || 0) - 108e5); return String(d.getUTCDate()).padStart(2, "0") + "/" + String(d.getUTCMonth() + 1).padStart(2, "0") + " " + String(d.getUTCHours()).padStart(2, "0") + ":" + String(d.getUTCMinutes()).padStart(2, "0"); };
// la misma lista que muestra el Inicio de Dirección (la app la guarda en "dir_inicio" cada vez que se abre)
async function listaInicio(H, que, a) {
  const S = await leer(H, "dir_inicio");
  if (!S || !Array.isArray(S.nov)) return que === "novedades" ? String(await correrNexo("novedades", { dias: 30 })).slice(0, 24000) : "Todavía no tengo esa lista: abrí la app de Livella una vez para que se actualice.";
  let L = (que === "novedades" ? S.nov : S.res) || [];
  const q = norm(a && a.obra); if (q) L = L.filter((x) => norm(x.obra).includes(q));
  const items = L.map((x) => ({ cuando: x.f ? fAR(x.f) : "", obra: x.obra, de: x.og, tipo: x.ty, que: x.t, detalle: x.sec || (x.tags || []).join(" · "), estado: x.est || undefined }));
  return JSON.stringify({ lista: que === "novedades" ? "Novedades del Inicio" : "Para resolver", actualizada: fAR(S.t), cantidad: items.length, items });
}

// foto que manda la persona por WhatsApp: se baja de Meta y se le muestra a la IA
async function bajarImagen(id) {
  const tk = process.env.LIVELLA_WA_TOKEN; if (!tk || !id) return null;
  try {
    const r = await fetch("https://graph.facebook.com/v25.0/" + encodeURIComponent(id), { headers: { Authorization: "Bearer " + tk } }); const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.url) return null;
    const f = await fetch(d.url, { headers: { Authorization: "Bearer " + tk } }); if (!f.ok) return null;
    const buf = Buffer.from(await f.arrayBuffer()); if (buf.length > 4.5e6) return null;
    const tipo = /^image\/(jpeg|png|webp|gif)$/.test(d.mime_type || "") ? d.mime_type : "image/jpeg";
    return { tipo, b64: buf.toString("base64") };
  } catch { return null; }
}

// nota de voz de WhatsApp: se baja de Meta y se pasa a texto con Whisper (OPENAI_API_KEY, la misma de la app)
async function transcribirAudio(id) {
  const tk = process.env.LIVELLA_WA_TOKEN, ok = process.env.OPENAI_API_KEY; if (!tk || !ok || !id) return "";
  try {
    const r = await fetch("https://graph.facebook.com/v25.0/" + encodeURIComponent(id), { headers: { Authorization: "Bearer " + tk } }); const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.url) return "";
    const f = await fetch(d.url, { headers: { Authorization: "Bearer " + tk } }); if (!f.ok) return "";
    const buf = Buffer.from(await f.arrayBuffer()); if (!buf.length || buf.length > 20e6) return "";
    const fd = new FormData(); fd.append("file", new Blob([buf], { type: "audio/ogg" }), "nota.ogg"); fd.append("model", "whisper-1"); fd.append("language", "es");
    fd.append("prompt", "Consulta por WhatsApp sobre obras en Argentina: Golf 274, Castores 475, Los Puentes, Saenz Peña, platea, losa, hormigón, cronograma, novedades, reclamos, Livella, V+V, Belfast.");
    const t = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { Authorization: "Bearer " + ok }, body: fd }); const j = await t.json().catch(() => ({}));
    return t.ok ? String(j.text || "").trim().slice(0, 1500) : "";
  } catch { return ""; }
}

// guarda fotos en el Registro de la obra (avances_<obra>): solo agrega un renglón, nunca borra ni pisa nada
export async function guardarEnRegistro(H, obraId, autor, texto, fotos) {
  const urls = [];
  for (const f of fotos) {
    const ext = f.tipo === "image/png" ? "png" : f.tipo === "image/webp" ? "webp" : "jpg", path = `${obraId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const r = await fetch(`${URL_BASE}/storage/v1/object/nexo2-fotos/${path}`, { method: "POST", headers: { apikey: H.apikey, Authorization: H.Authorization, "Content-Type": f.tipo, "x-upsert": "true" }, body: Buffer.from(f.b64, "base64") });
    if (r.ok) urls.push(`${URL_BASE}/storage/v1/object/public/nexo2-fotos/${path}`);
  }
  if (!urls.length) return { ok: false, n: 0 };
  const clave = "avances_" + obraId, v = await leer(H, clave);
  const item = { id: "av" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), fecha: Date.now(), sector: "", txt: String(texto || "").slice(0, 2000), autor: String(autor || "WhatsApp").slice(0, 80), fotos: urls, man: true };
  await escribir(H, clave, { items: [...((v && v.items) || []), item].slice(-500) });
  return { ok: true, n: urls.length, item };
}
async function cargarDesdeWhatsApp(H, aut, de, a) {
  let O = []; try { O = JSON.parse(await correrNexo("obras", {})).obras || []; } catch { }
  const q = norm(a.obra), o = O.find((x) => norm(x.nombre) === q || norm(x.id) === q) || O.find((x) => norm(x.nombre).includes(q) || (q.length > 3 && q.includes(norm(x.nombre))));
  if (!o) return "No encontré esa obra. Las obras son: " + O.map((x) => x.nombre).join(", ") + ".";
  const pk = "wa_foto_" + telClave(de), P = (await leer(H, pk)) || {}, ids = (P.ids || []).filter((x) => x && Date.now() - (x.t || 0) < 36e5).slice(-10);
  if (!ids.length) return "No tengo ninguna foto tuya de la última hora. Mandala de nuevo y la cargo.";
  const fotos = []; for (const x of ids) { const g = await bajarImagen(x.id); if (g) fotos.push(g); }
  if (!fotos.length) return "No pude abrir las fotos. Mandalas de nuevo.";
  const r = await guardarEnRegistro(H, o.id, (aut.nombre || "WhatsApp") + " · por WhatsApp", a.texto, fotos);
  if (!r.ok) return "No se pudo guardar la foto. Probá de nuevo.";
  try { await escribir(H, pk, { ids: [] }); } catch { }
  return `Listo: cargué ${r.n} foto(s) en el Registro de ${o.nombre}.`;
}

async function preguntarIA(H, aut, texto, hist, img, de) {
  const key = process.env.ANTHROPIC_API_KEY; if (!key) return "Livella todavía no tiene la IA conectada. Probá más tarde.";
  const rol = aut.rol === "dir" ? "dir" : "jefe";
  const tools = rol === "dir" ? TOOLS_DIR : TOOLS_JEFE;
  const hoy = new Date(Date.now() - 108e5).toISOString().slice(0, 10);
  const system = `Sos Livella, la asistente de obra de V+V Construcciones / Belfast (Argentina). Hablás con ${aut.nombre || "un usuario autorizado"} por WhatsApp (${rol === "dir" ? "Dirección: ve todas las obras" : "Jefatura de obra: solo ve sus obras: " + (aut.obras || []).join(", ")}). Hoy es ${hoy}. Respondé en español rioplatense (vos), corto, claro, pensado para leer en el celular: sin títulos, sin tablas, pocas viñetas. Montos en pesos ($) sin decimales y con separador de miles (1.500.000). Los porcentajes sin decimales. Nunca uses la palabra "cosas": decí "ítems". Usá las herramientas para traer datos reales y no inventes nada: si no lo encontrás, decilo. ${rol === "dir" ? "" : "Si te piden presupuesto, compras, cash flow, costos o datos de otras obras, decí que eso lo ve Dirección. "}Los datos pueden tener una fecha de guardado: si el dato es viejo, avisalo. No hagas cambios en la app; solo consultás.`;
  const msgs = (hist || []).slice(-10).concat([{ role: "user", content: img ? [{ type: "image", source: { type: "base64", media_type: img.tipo, data: img.b64 } }, { type: "text", text: texto }] : texto }]);
  for (let vuelta = 0; vuelta < 5; vuelta++) {
    const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" }, body: JSON.stringify({ model: "claude-sonnet-5", max_tokens: 900, system, tools, messages: msgs }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.content) return "No pude consultar en este momento. Probá de nuevo en un rato.";
    const usos = d.content.filter((c) => c.type === "tool_use");
    if (!usos.length || d.stop_reason !== "tool_use") { const t = d.content.filter((c) => c.type === "text").map((c) => c.text).join("\n").trim(); return t || "No tengo una respuesta para eso."; }
    msgs.push({ role: "assistant", content: d.content });
    const res = [];
    for (const u of usos) {
      let out;
      try {
        const a = u.input || {};
        if (!tools.some((t) => t.name === u.name)) out = "No tenés acceso a esa información.";
        else if (rol !== "dir" && !permitida(rol, aut.obras, a.nombre, a.obra)) out = "Esa obra no es una de las tuyas. Solo podés consultar: " + (aut.obras || []).join(", ") + ".";
        else if (u.name === "cargar_fotos_en_registro") out = await cargarDesdeWhatsApp(H, aut, de, a);
        else if (u.name === "ver_fotos") {
          const L = (Array.isArray(a.urls) ? a.urls : []).map(String).filter((x) => /^https:\/\/[a-z0-9.-]+\.supabase\.co\/storage\/v1\/object\/public\/.+\.(jpe?g|png|webp)(\?|$)/i.test(x)).slice(0, 4); const blocks = [];
          for (const x of L) { try { const f = await fetch(x); if (!f.ok) continue; const buf = Buffer.from(await f.arrayBuffer()); if (buf.length > 3.5e6) continue; const ct = /png/i.test(x) ? "image/png" : /webp/i.test(x) ? "image/webp" : "image/jpeg"; blocks.push({ type: "image", source: { type: "base64", media_type: ct, data: buf.toString("base64") } }); } catch { } }
          out = blocks.length ? blocks.concat([{ type: "text", text: "Esas son las " + blocks.length + " foto(s), en el mismo orden de las urls." }]) : "No pude abrir esas fotos.";
        }
        else if (u.name === "mandar_archivo") {
          const L = (Array.isArray(a.urls) ? a.urls : []).map(String).filter((x) => /^https:\/\/[a-z0-9.-]+\.supabase\.co\/storage\/v1\/object\/public\//i.test(x)).slice(0, 5); let n = 0, fal = 0;
          for (const x of L) { const e = await enviarArchivo(de, x, "Livella"); if (e.ok) n++; else fal++; }
          out = L.length ? `Mandé ${n} archivo(s)${fal ? "; " + fal + " no se pudo(ieron) enviar" : ""}.` : "Esas direcciones no son archivos de Livella.";
        }
        else if (u.name === "novedades" || u.name === "para_resolver") out = await listaInicio(H, u.name, a);
        else out = String(await correrNexo(u.name, a)).slice(0, 24000);
      } catch (e) { out = "No se pudo: " + (e.message || "error"); }
      res.push({ type: "tool_result", tool_use_id: u.id, content: out });
    }
    msgs.push({ role: "user", content: res });
  }
  return "La consulta quedó muy larga. Probá preguntar por una obra o un tema a la vez.";
}

async function log(H, e) {
  try { const L = (await leer(H, "wa_livella_log")) || { items: [] }; L.items = [{ t: Date.now(), ...e }].concat(L.items || []).slice(0, 300); await escribir(H, "wa_livella_log", L); } catch { }
}

// POST de Meta: cada mensaje de texto de un número autorizado se contesta (dentro de las 24 h, mensaje libre)
export async function recibir(H, body, firma, crudo) {
  const sec = process.env.LIVELLA_WA_APP_SECRET;
  if (sec) { const h = "sha256=" + crypto.createHmac("sha256", sec).update(crudo || JSON.stringify(body)).digest("hex"); let ok = false; try { ok = h.length === String(firma || "").length && crypto.timingSafeEqual(Buffer.from(h), Buffer.from(String(firma))); } catch { } if (!ok) return { status: 403 }; }
  const autL = ((await leer(H, "wa_autorizados")) || {}).items || [];
  for (const en of body.entry || []) for (const ch of en.changes || []) {
    const v = ch.value || {};
    for (const m of v.messages || []) {
      if (!m.id || !(await nuevo(H, "wa_msg_" + m.id, { t: Date.now() }))) continue;
      const de = String(m.from || ""), aut = autL.find((x) => x && x.activo !== false && telClave(x.tel) === telClave(de));
      if (!aut) { await log(H, { de, tipo: "no_autorizado" }); await enviar(de, "Este número todavía no está habilitado en Livella. Pedile a Dirección que te dé de alta."); continue; }
      let img = null, txt;
      if (m.type === "image" && m.image) {
        try { const pk = "wa_foto_" + telClave(de), P0 = (await leer(H, pk)) || {}; await escribir(H, pk, { ids: (P0.ids || []).filter((x) => Date.now() - (x.t || 0) < 36e5).concat([{ id: m.image.id, t: Date.now() }]).slice(-10) }); } catch { }
        img = await bajarImagen(m.image.id);
        if (!img) { await enviar(de, "No pude abrir esa foto. Probá mandarla de nuevo."); continue; }
        txt = String(m.image.caption || "").slice(0, 1500) || "Mirá esta imagen y decime qué ves. Si es de una obra y no me dije cuál, NO adivines por el paisaje: buscá fotos recientes de las obras con archivos, mirá algunas con ver_fotos y compará; si no podés estar seguro, decime qué obras se le parecen y preguntame de cuál es. Si es de la app de Livella, compará con los datos reales y avisame si algo no coincide.";
      } else if ((m.type === "audio" || m.type === "voice") && m.audio) {
        txt = await transcribirAudio(m.audio.id);
        if (!txt) { await enviar(de, "No pude entender el audio. Probá mandarlo de nuevo o escribime la consulta."); continue; }
      } else if (m.type === "text" && m.text) txt = String(m.text.body || "").slice(0, 1500);
      else { await enviar(de, "Puedo leer texto, notas de voz y fotos. Escribime o mandame un audio o una imagen."); continue; }
      // memoria de la charla: los últimos mensajes de esta persona (hasta 12 h), para que no pierda de qué obra hablan
      const hk = "wa_hist_" + telClave(de); let hist = []; try { const h0 = await leer(H, hk); if (h0 && Date.now() - (h0.t || 0) < 432e5) hist = (h0.items || []).slice(-10); } catch { }
      let resp; try { resp = await preguntarIA(H, aut, txt, hist, img, de); } catch (e) { resp = "No pude consultar en este momento."; }
      try { await escribir(H, hk, { t: Date.now(), items: hist.concat([{ role: "user", content: (img ? "[mandó una foto] " : "") + txt }, { role: "assistant", content: resp }]).slice(-10) }); } catch { }
      const env = await enviar(de, resp);
      await log(H, { de, nombre: aut.nombre, rol: aut.rol, p: (img ? "[foto] " : m.type === "audio" ? "[audio] " : "") + txt.slice(0, 290), r: resp.slice(0, 300), env: env.ok ? "ok" : env.error });
    }
  }
  return { status: 200 };
}

// administración de números autorizados (solo Dirección): [{tel, nombre, rol:"dir"|"jefe", obras:[nombres], activo}]
export async function autGet(H) { return ((await leer(H, "wa_autorizados")) || {}).items || []; }
export async function autSet(H, items) {
  const L = (Array.isArray(items) ? items : []).slice(0, 60).map((x) => ({ tel: String(x.tel || "").replace(/[^\d+]/g, "").slice(0, 20), nombre: String(x.nombre || "").slice(0, 60), rol: x.rol === "dir" ? "dir" : "jefe", obras: (Array.isArray(x.obras) ? x.obras : []).map((o) => String(o).slice(0, 60)).slice(0, 40), activo: x.activo !== false })).filter((x) => telClave(x.tel).length >= 8);
  await escribir(H, "wa_autorizados", { items: L, t: Date.now() }); return L;
}
export async function logGet(H) { return ((await leer(H, "wa_livella_log")) || {}).items || []; }
