// Auditorías para el asistente de Sebastián: enlace privado (con clave larga) que devuelve las últimas
// auditorías de cada obra en texto y en PDF, sin iniciar sesión. Misma base que NEXO 2 (nexo2_estado).
//
//  GET  /api/auditoria?k=CLAVE                                  → listado (texto) de las últimas actas de cada obra
//  GET  /api/auditoria?k=CLAVE&obra=puentes246                  → PDF de la última acta de esa obra
//  GET  /api/auditoria?k=CLAVE&obra=puentes246&acta=SUP-2026-057 → PDF de esa acta
//  GET  ...&f=texto | f=json                                    → mismo contenido en texto / JSON
//  GET  ...&plan=1                                              → Plan 90 días del edificio (texto)
//  POST {k:CLAVE, op:"plan_obj_add"|"plan_obj_hecho"|"plan_contacto_add", ...} → agrega al Plan 90 días (no borra)
//  POST {op:"link", cod:<código de Dirección>}                  → devuelve el enlace con la clave
//  POST {op:"rotar", cod:<código de Dirección>}                 → anula la clave anterior y devuelve el enlace nuevo
// La clave sale del código de Dirección + un número de versión (se guarda solo el número, no la clave).

import crypto from "crypto";
import { leerCfg, cfgDeFilas } from "./_cfg.js";
import zlib from "zlib";
import PDFDocument from "pdfkit";

const URL_BASE = process.env.SUPABASE_URL || "https://qaubkwiwtszebdgfrizr.supabase.co";
const norm = (t) => String(t || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const nrm = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const headers = (sk) => ({ apikey: sk, Authorization: "Bearer " + sk, "Content-Type": "application/json" });

async function leer(H, clave) {
  const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=valor&clave=eq.${encodeURIComponent(clave)}`, { headers: H });
  if (!r.ok) throw new Error("db " + r.status);
  const rows = await r.json();
  return rows[0] ? rows[0].valor : null;
}
async function escribir(H, clave, valor) {
  const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?on_conflict=clave`, {
    method: "POST", headers: { ...H, Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ clave, valor, actualizado: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error("db " + r.status);
}
async function dirCode(H) {
  let v = await leer(H, "codigos");
  if (v && typeof v.v === "string") { try { v = JSON.parse(v.v); } catch { v = null; } }
  return (v && v.dir) || process.env.NEXO_DIR_CODE || process.env.NEXO2_DIR_CODE || "";
}
const claveDe = (dir, rev) => crypto.createHmac("sha256", norm(dir)).update("asistente-auditorias-" + rev).digest("hex").slice(0, 40);
const iguales = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

function paras(t) {
  const out = []; let cur = "";
  String(t == null ? "" : t).split(/\r?\n/).forEach((raw) => { const l = raw.trim(); if (!l) { if (cur) out.push(cur); cur = ""; return; } if (cur && (/^(\d+[.)]|[-•*–])\s/.test(l) || /[.!?:;]$/.test(cur))) { out.push(cur); cur = l; } else cur = cur ? cur + " " + l : l; });
  if (cur) out.push(cur); return out;
}
const lat = (s) => String(s == null ? "" : s).replace(/•/g, "-").replace(/[→⇒]/g, "->").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, "-").replace(/…/g, "...").replace(/[^\u0000-ÿ]/g, "");
const fechaLarga = (t) => { const d = new Date((t || 0) - 3 * 3600e3); return String(d.getUTCDate()).padStart(2, "0") + "/" + String(d.getUTCMonth() + 1).padStart(2, "0") + "/" + d.getUTCFullYear(); };
const TIPO = { sup: "Acta de supervisión de obra", rev: "Informe de revisión de documentación", cert: "Certificado de etapa ejecutada" };

async function cargarObras(H) {
  const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave,valor&clave=like.audreg_*`, { headers: H });
  if (!r.ok) throw new Error("db " + r.status);
  const regs = await r.json();
  const rs = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave,valor&clave=like.snap_*`, { headers: H });
  const nombres = {};
  if (rs.ok) for (const s of await rs.json()) nombres[String(s.clave).slice(5)] = (s.valor && s.valor.nombre) || "";
  return regs.map((x) => {
    const nid = String(x.clave).slice(7);
    const items = ((x.valor && x.valor.items) || []).filter((a) => a && a.id && a.tipo).slice().sort((p, q) => (q.fecha || 0) - (p.fecha || 0) || String(q.num).localeCompare(String(p.num), "es", { numeric: true }));
    return { nid, nombre: nombres[nid] || nid, items };
  }).filter((o) => o.items.length);
}
const buscarObra = (obras, q) => { const n = nrm(q); if (!n) return null; return obras.find((o) => nrm(o.nid) === n) || obras.find((o) => nrm(o.nombre) === n) || obras.find((o) => nrm(o.nombre).includes(n) || n.includes(nrm(o.nombre))) || null; };

function resumenTexto(o, a) {
  const D = a.data || {}; const L = [];
  L.push(`${TIPO[a.tipo] || a.tipo} ${a.num} · ${o.nombre} · ${fechaLarga(a.fecha)}${a.resultado ? " · Resultado: " + a.resultado : ""}`);
  if (D.periodo) L.push("Período: " + D.periodo);
  if (D.presentes) L.push("Presentes: " + D.presentes);
  if (D.etapa) L.push("Etapa: " + D.etapa);
  (D.obs || []).forEach((x, i) => { L.push(`${i + 1}. ${paras(x.desc).join(" ")}${x.sector ? " [" + x.sector + "]" : ""}${x.crit ? " (" + x.crit + ")" : ""}`); if (x.sol) L.push("   Posible solución: " + paras(x.sol).join(" ")); });
  if (!(D.obs || []).length && a.tipo !== "cert") L.push("Sin observaciones.");
  (D.interf || []).forEach((x) => L.push("Interferencia: " + paras(x).join(" ")));
  if (D.directiva) L.push("Directiva: " + paras(D.directiva).join(" "));
  if (D.conclusion) L.push("Conclusión: " + paras(D.conclusion).join(" "));
  return L.join("\n");
}

async function bajar(u) {
  try {
    if (/^data:image\/(png|jpe?g);base64,/i.test(u)) { const d = Buffer.from(u.split(",")[1], "base64"); return imagenValida(d) ? d : null; }
    if (!/^https:\/\//.test(u)) return null;
    const r = await fetch(u, { signal: AbortSignal.timeout(12000) });
    if (!r.ok) return null;
    const b = Buffer.from(await r.arrayBuffer());
    if (b.length > 8e6) return null;
    return imagenValida(b) ? b : null;
  } catch { return null; }
}
// pdfkit se cae con imágenes dañadas o PNG entrelazados: se comprueban antes de usarlas
function imagenValida(b) {
  try {
    if (b[0] === 0xff && b[1] === 0xd8) return b[b.length - 2] === 0xff && b[b.length - 1] === 0xd9 && b.includes(Buffer.from([0xff, 0xc0])) || b.includes(Buffer.from([0xff, 0xc2]));
    if (b[0] === 0x89 && b[1] === 0x50) {
      let p = 8, idat = [], inter = 0, ct = 0;
      while (p + 12 <= b.length) { const len = b.readUInt32BE(p), t = b.toString("latin1", p + 4, p + 8); if (t === "IHDR") { ct = b[p + 8 + 9]; inter = b[p + 8 + 12]; } if (t === "IDAT") idat.push(b.subarray(p + 8, p + 8 + len)); if (t === "IEND") break; p += 12 + len; }
      if (inter !== 0 || !idat.length) return false;
      return !!zlibOk(Buffer.concat(idat));
    }
  } catch { /* inválida */ }
  return false;
}
function zlibOk(buf) { try { return zlib.inflateSync(buf).length > 0; } catch { return false; } }

async function pdfActa(o, a) {
  const D = a.data || {};
  const doc = new PDFDocument({ size: "A4", margins: { top: 64, bottom: 64, left: 48, right: 48 }, bufferPages: true, info: { Title: `${a.num} · ${o.nombre}`, Author: "Belfast / V+V" } });
  const chunks = []; doc.on("data", (c) => chunks.push(c));
  const fin = new Promise((res) => doc.on("end", () => res(Buffer.concat(chunks))));
  const W = doc.page.width - 96, X = 48;
  const INK = "#1b1b1b", MUT = "#6b665c", GOLD = "#a67c2a", LINE = "#d9d3c7";
  doc.rect(0, 0, doc.page.width, 8).fill(GOLD);
  doc.fillColor(MUT).font("Helvetica").fontSize(8.5).text("BELFAST · AUDITORÍA DE OBRA", X, 30, { characterSpacing: 1.2 });
  doc.fillColor(INK).font("Helvetica-Bold").fontSize(19).text(lat(TIPO[a.tipo] || "Acta"), X, 48, { width: W });
  doc.moveDown(0.3).font("Helvetica").fontSize(10).fillColor(MUT).text(lat(`${a.num} · ${o.nombre} · ${fechaLarga(a.fecha)}`));
  doc.moveDown(0.8);
  const campo = (k, v) => { if (!v) return; doc.font("Helvetica-Bold").fontSize(9).fillColor(MUT).text(lat(k).toUpperCase(), X, doc.y, { width: W, characterSpacing: 0.6 }); doc.font("Helvetica").fontSize(10.5).fillColor(INK).text(lat(v), X, doc.y + 1, { width: W }); doc.moveDown(0.5); };
  campo("Obra", o.nombre); campo("Resultado", a.resultado);
  campo("Período", D.periodo); campo("Presentes", D.presentes); campo("Etapa", D.etapa); campo("Ejecutado por", D.ejecutado); campo("Plano de referencia", D.plano); campo("Versión / revisión", D.rev);
  const hd = (t) => { if (doc.y > doc.page.height - 140) doc.addPage(); doc.moveDown(0.5); doc.font("Helvetica-Bold").fontSize(12).fillColor(INK).text(lat(t), X, doc.y, { width: W }); doc.moveTo(X, doc.y + 2).lineTo(X + W, doc.y + 2).strokeColor(LINE).lineWidth(0.8).stroke(); doc.moveDown(0.6); };
  const obs = D.obs || [];
  if (a.tipo === "rev" && (D.docs || []).length) { hd("Documentos revisados"); D.docs.forEach((x) => doc.font("Helvetica").fontSize(10.5).fillColor(INK).text(lat(`• ${x.nombre}${x.rev ? " · rev. " + x.rev : ""}`), X, doc.y, { width: W })); doc.moveDown(0.4); }
  if (a.tipo === "cert" && D.directiva) { hd("Directiva de la Jefatura de Obra"); paras(D.directiva).forEach((p) => doc.font("Helvetica").fontSize(10.5).fillColor(INK).text(lat(p), X, doc.y, { width: W, align: "left" }).moveDown(0.4)); }
  hd(a.tipo === "sup" ? "Observaciones de la supervisión" : "Observaciones");
  if (!obs.length) doc.font("Helvetica-Oblique").fontSize(10.5).fillColor(MUT).text("Sin observaciones.", X, doc.y, { width: W });
  obs.forEach((x, i) => {
    if (doc.y > doc.page.height - 120) doc.addPage();
    doc.font("Helvetica-Bold").fontSize(10.5).fillColor(GOLD).text(`${i + 1}.  ${lat([x.sector, x.crit].filter(Boolean).join(" · ")) || "Observación"}`, X, doc.y, { width: W });
    paras(x.desc).forEach((p) => doc.font("Helvetica").fontSize(10.5).fillColor(INK).text(lat(p), X + 14, doc.y + 1, { width: W - 14 }));
    if (x.sol) { doc.font("Helvetica-Bold").fontSize(9).fillColor(MUT).text("Posible solución", X + 14, doc.y + 3, { width: W - 14 }); paras(x.sol).forEach((p) => doc.font("Helvetica").fontSize(10.5).fillColor(INK).text(lat(p), X + 14, doc.y + 1, { width: W - 14 })); }
    doc.moveDown(0.7);
  });
  if ((D.interf || []).length) { hd("Interferencias detectadas"); D.interf.forEach((x) => doc.font("Helvetica").fontSize(10.5).fillColor(INK).text(lat("• " + paras(x).join(" ")), X, doc.y, { width: W }).moveDown(0.3)); }
  if (D.conclusion) { hd("Conclusión"); paras(D.conclusion).forEach((p) => doc.font("Helvetica").fontSize(10.5).fillColor(INK).text(lat(p), X, doc.y, { width: W }).moveDown(0.4)); }
  // fotos y adjuntos (JPG/PNG)
  const imgs = [];
  for (const u of (D.fotos || []).slice(0, 12)) imgs.push({ u, n: "" });
  for (const x of (D.adjuntos || []).slice(0, 20)) if (x && x.u) imgs.push({ u: x.u, n: x.n || "" });
  const bufs = await Promise.all(imgs.map((x) => bajar(x.u)));
  const ok = imgs.map((x, i) => ({ ...x, b: bufs[i] })).filter((x) => x.b);
  if (ok.length) {
    hd("Fotos y adjuntos");
    const cw = (W - 12) / 2, ch = 150; let col = 0, y0 = doc.y;
    for (const x of ok) {
      if (col === 0 && y0 + ch + 16 > doc.page.height - 70) { doc.addPage(); y0 = doc.y; }
      const px = X + col * (cw + 12);
      try { doc.image(x.b, px, y0, { fit: [cw, ch], align: "center", valign: "center" }); } catch { /* imagen no soportada */ }
      if (x.n) doc.font("Helvetica").fontSize(8).fillColor(MUT).text(lat(x.n).slice(0, 60), px, y0 + ch + 2, { width: cw });
      if (col === 1) { y0 += ch + 18; col = 0; } else col = 1;
    }
    doc.y = col === 1 ? y0 + ch + 18 : y0;
  }
  const F = D.firma;
  if (F && F.png) {
    const b = await bajar(F.png);
    if (b) { if (doc.y > doc.page.height - 150) doc.addPage(); doc.moveDown(1); const y = doc.y; try { doc.image(b, X + W / 2 - 80, y, { fit: [160, 60] }); } catch { /* firma no soportada */ } doc.moveTo(X + W / 2 - 100, y + 66).lineTo(X + W / 2 + 100, y + 66).strokeColor(INK).lineWidth(0.6).stroke(); doc.font("Helvetica").fontSize(9.5).fillColor(INK).text(lat(F.nombre || ""), X, y + 70, { width: W, align: "center" }); if (F.at) doc.fillColor(MUT).fontSize(8.5).text(lat(fechaLarga(F.at)), X, doc.y, { width: W, align: "center" }); }
  }
  const n = doc.bufferedPageRange().count;
  for (let i = 0; i < n; i++) { doc.switchToPage(i); doc.page.margins.bottom = 0; doc.font("Helvetica").fontSize(8).fillColor(MUT).text(lat(`${a.num} · ${o.nombre}`), X, doc.page.height - 40, { width: W / 2, lineBreak: false }); doc.text(`Página ${i + 1} de ${n}`, X + W / 2, doc.page.height - 40, { width: W / 2, align: "right", lineBreak: false }); }
  doc.end();
  return fin;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  const sk = process.env.SUPABASE_SERVICE_KEY;
  if (!sk) { res.status(500).json({ error: "Falta SUPABASE_SERVICE_KEY en Vercel." }); return; }
  const H = headers(sk);
  try {
    const dir = await dirCode(H);
    const cfg = (await leer(H, "asist_cfg")) || { rev: 0 };
    const rev = Number(cfg.rev) || 0;
    const base = (req.headers && (req.headers["x-forwarded-host"] || req.headers.host)) || "nexoentorno.vercel.app";
    const enlace = (r) => `https://${base}/api/auditoria?k=${claveDe(dir, r)}`;
    if (req.method === "POST") {
      let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } } b = b || {};
      // El asistente (con el enlace privado) puede AGREGAR objetivos/contactos al Plan 90 días y tildar objetivos; nunca borra.
      if (b.k && String(b.op || "").startsWith("plan_")) {
        if (!dir || !iguales(b.k, claveDe(dir, rev))) { await pausa(700); res.status(403).json({ error: "Enlace no válido." }); return; }
        const cur = await leer(H, "edif_proyecto");
        const data = cur && cur.data;
        if (!data || data.v !== 2 || !data.plan || !Array.isArray(data.plan.obj)) { res.status(409).json({ error: "El Plan 90 días todavía no está guardado en la nube: abrilo una vez en la app Edificio propio." }); return; }
        const tx = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
        const ymd = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");
        const id = () => "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        const AREAS = ["Contactos", "Mi prima", "Primo y socio", "Edificio", "Dinero", "Para mí"];
        const P = data.plan; let out;
        if (b.op === "plan_obj_add") {
          const t = tx(b.t, 300); if (!t) { res.status(400).json({ error: "Falta el texto (t)." }); return; }
          const fecha = ymd(b.fecha); const ini = Date.parse((P.inicio || "2026-10-30") + "T00:00:00-03:00");
          const mes = [1, 2, 3].includes(Number(b.mes)) ? Number(b.mes) : fecha ? Math.min(3, Math.max(1, Math.ceil((Date.parse(fecha + "T00:00:00-03:00") - ini + 864e5) / (30 * 864e5)))) : 1;
          if (P.obj.length >= 200) { res.status(400).json({ error: "Demasiados objetivos." }); return; }
          const o = { id: id(), mes, area: AREAS.includes(b.area) ? b.area : "Contactos", t, fecha, hecha: false, nota: tx(b.nota, 300) };
          P.obj.push(o); out = o;
        } else if (b.op === "plan_obj_hecho") {
          const o = P.obj.find((x) => x.id === b.id); if (!o) { res.status(404).json({ error: "No existe ese objetivo." }); return; }
          o.hecha = b.hecha !== false; out = o;
        } else if (b.op === "plan_contacto_add") {
          const n = tx(b.n, 120); if (!n) { res.status(400).json({ error: "Falta el nombre (n)." }); return; }
          if ((P.contactos || []).length >= 500) { res.status(400).json({ error: "Demasiados contactos." }); return; }
          const c = { id: id(), n, d: tx(b.d, 200), f: ymd(b.f) || new Date(Date.now() - 108e5).toISOString().slice(0, 10), q: tx(b.q, 300), r: ymd(b.r) };
          P.contactos = P.contactos || []; P.contactos.unshift(c); out = c;
        } else { res.status(400).json({ error: "Operación inválida" }); return; }
        await escribir(H, "edif_proyecto", { t: Date.now(), data });
        res.status(200).json({ ok: true, agregado: out }); return;
      }
      if (!dir || norm(b.cod) !== norm(dir)) { await pausa(700); res.status(403).json({ error: "Código incorrecto." }); return; }
      if (b.op === "rotar") { await escribir(H, "asist_cfg", { rev: rev + 1, t: Date.now() }); res.status(200).json({ ok: true, enlace: enlace(rev + 1) }); return; }
      if (b.op === "link") { res.status(200).json({ ok: true, enlace: enlace(rev) }); return; }
      res.status(400).json({ error: "Operación inválida" }); return;
    }
    if (req.method !== "GET") { res.status(405).send("GET"); return; }
    const q = { ...(req.query || Object.fromEntries(new URL(req.url, "https://x").searchParams)) };
    // Atajo para lectores web que solo respetan k: la vista va pegada a la clave (k=<clave>-barracas, -paseo, -casa; -json para JSON)
    if (typeof q.k === "string" && /^[0-9a-f]{20,}[-_.]/i.test(q.k)) {
      const [kk, ...ext] = q.k.split(/[-_.]/); q.k = kk;
      for (const e of ext.map((x) => x.toLowerCase())) { if (e === "obrasnx") q.nx = "obras"; else if (e === "json") q.f = "json"; else if (["barracas", "paseo", "paseocolon", "casa", "terralagos", "canning"].includes(e)) q.costos = e; else if (e === "todo") q.todo = "1"; else if (e === "plan") q.plan = "1"; else if (e === "hoy") q.hoy = "1"; }
    }
    if (!dir || !q.k || !iguales(q.k, claveDe(dir, rev))) { await pausa(700); res.status(403).send("Enlace no válido."); return; }
    const obras = await cargarObras(H);
    const f = String(q.f || "");
    if (q.nx === "obras") {
      // diagnóstico (solo lectura): qué obras de NEXO 2 hay en la nube, en las fotos de cada obra y en las copias diarias
      const L = []; const res1 = (v, tag) => { try { const C = JSON.parse(v.v); L.push(`${tag} · t=${v.t ? new Date(Number(v.t) - 108e5).toISOString().slice(0, 16).replace("T", " ") : "?"}`); L.push("  mod: " + Object.entries(C.mod || {}).map(([id, m]) => id + (m.nombre ? "=" + m.nombre : "") + (m.cero ? "(cero)" : "")).join(", ")); L.push("  nuevas: " + (C.nuevas || []).map((x) => x.id + "=" + (x.nombre || "?") + "[" + (x.constructora || "") + "]").join(", ")); L.push("  del: " + JSON.stringify(C.del || [])); } catch (e) { L.push(tag + " · ilegible"); } };
      const cfg = await leerCfg({ leer, H, URL_BASE }); if (cfg) res1(cfg, "NUBE ACTUAL");
      const rs = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave,valor&clave=like.snap_*`, { headers: H });
      if (rs.ok) { L.push("", "FOTOS DE OBRA (snap_):"); for (const x of await rs.json()) L.push("  " + String(x.clave).slice(5) + " = " + ((x.valor && x.valor.nombre) || "?") + " · " + (x.valor && x.valor.t ? fechaLarga(Number(x.valor.t)) : "")); }
      const lb = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave&clave=like.bk_*&order=clave.desc`, { headers: H });
      if (lb.ok) for (const x of (await lb.json()).slice(0, 10)) {
        const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=valor&clave=eq.${x.clave}`, { headers: H }); const j = r.ok ? await r.json() : [];
        const f = { valor: cfgDeFilas((j[0] && j[0].valor && j[0].valor.filas) || []) }; L.push(""); if (f && f.valor) res1(f.valor, "COPIA " + x.clave); else L.push("COPIA " + x.clave + " · sin cfg");
      }
      res.setHeader("Content-Type", "text/plain; charset=utf-8"); res.status(200).send(L.join("\n")); return;
    }
    if (q.plan !== undefined) {
      const cur = await leer(H, "edif_proyecto"); const P = cur && cur.data && cur.data.plan;
      if (!P) { res.status(404).send("El Plan 90 días todavía no está guardado en la nube (abrilo una vez en la app Edificio propio)."); return; }
      const L = ["PLAN 90 DÍAS (Edificio propio) · inicio " + P.inicio, ""];
      [1, 2, 3].forEach((m) => { L.push("MES " + m); P.obj.filter((x) => x.mes === m).sort((x, y) => String(x.fecha || "9").localeCompare(String(y.fecha || "9"))).forEach((x) => L.push(`- [${x.hecha ? "x" : " "}] ${x.fecha || "sin fecha"} · ${x.area} · ${x.t}  (id ${x.id})`)); L.push(""); });
      L.push("CONTACTOS NUEVOS"); (P.contactos || []).forEach((c) => L.push(`- ${c.n} · ${c.d} · ${c.f} · ${c.q}${c.r ? " · retomar " + c.r : ""}`));
      L.push("", "Para agregar: POST a este mismo /api/auditoria con JSON {k:<clave del enlace>, op:'plan_obj_add', t:'texto', fecha:'aaaa-mm-dd', area:'Contactos|Mi prima|Primo y socio|Edificio|Dinero|Para mí'}; op:'plan_obj_hecho' {id}; op:'plan_contacto_add' {n,d,f,q,r}. No borra nada.");
      res.setHeader("Content-Type", "text/plain; charset=utf-8"); res.status(200).send(L.join("\n")); return;
    }
    // vistas de las otras apps para el asistente externo (misma consulta que los conectores de Claude), por ruta: /ver/<vista>/<clave>
    const VISTAS = { reclamos: ["contratistas", "reclamos", { cantidad: 60 }], contratistas: ["contratistas", "reclamos", { cantidad: 60 }], sinrespuesta: ["contratistas", "reclamos", { solo_sin_respuesta: true, cantidad: 60 }],
      nexo: ["nexo2", "novedades", { dias: 7 }], novedades: ["nexo2", "novedades", { dias: 7 }], obras: ["nexo2", "obras", {}], finanzas: ["finanzas", "resumen", {}], certificados: ["finanzas", "certificados", { cantidad: 40 }],
      seguimiento: ["seguimiento", "novedades", { dias: 7 }], tareas: ["seguimiento", "tareas", {}], visitas: ["barracas", "visitas", { cantidad: 5 }] };
    if (q.costos !== undefined && VISTAS[String(q.costos).toLowerCase()]) {
      const [app, consulta, args] = VISTAS[String(q.costos).toLowerCase()];
      const tx = app === "nexo2" ? await (await import("./mcp-nexo.js")).correrNexo(consulta, args) : await (await import("./mcp-apps.js")).correrApp(app, consulta, args);
      let out = String(tx || ""); try { out = JSON.stringify(JSON.parse(out), null, 1); } catch { }
      res.setHeader("Content-Type", "text/plain; charset=utf-8"); res.status(200).send(`${String(q.costos).toUpperCase()} (datos reales, solo lectura, actualizado ${fechaLarga(Date.now())})\n\n` + out); return;
    }
    if (q.costos !== undefined) {
      // resumen en texto (liviano) del presupuesto, compras y pagos de las apps de costos
      const APPS = { barracas: "barracas_db", paseo: "paseocolon_db", paseocolon: "paseocolon_db", casa: "casa_db", terralagos: "casa_db", canning: "casa_db" };
      const k = APPS[String(q.costos || "barracas").toLowerCase()] || "barracas_db";
      const cur = await leer(H, k); let D = null; try { D = cur && (typeof cur.v === "string" ? JSON.parse(cur.v) : cur.v); } catch { D = null; }
      const obrasC = (D && Array.isArray(D.obras)) ? D.obras : [];
      if (!obrasC.length) { res.status(404).send("No hay datos guardados en " + k + "."); return; }
      const N = (v) => typeof v === "number" ? Math.round(v) || 0 : Math.round(Number(String(v ?? 0).replace(/\./g, "").replace(",", ".")) || 0);
      const $ = (v) => "$" + N(v).toLocaleString("es-AR");
      const KES = { p: "Pendiente", z: "Cotizando", o: "Pedido", c: "Comprado", t: "En tránsito", r: "Recibido en obra" };
      const kTot = (x) => (x.var && x.var.length) ? x.var.reduce((a, v) => a + N(v.q) * N(v.pu), 0) : N(x.q) * N(x.pu);
      const L = ["COSTOS · " + k.replace("_db", "").toUpperCase() + " · TODA LA APP (solo lectura) · actualizado " + (cur.t ? fechaLarga(Number(cur.t)) : "?"), ""];
      const J = [];
      // Descripción con IA de cada foto de visita (el asistente externo no puede ver imágenes): se guarda y se reutiliza
      const fdesc = (await leer(H, "fotodesc").catch(() => null)) || {};
      const absU = (u) => (/^https?:/.test(u) ? u : "https://" + base + (u.startsWith("/") ? "" : "/") + u);
      const VTg = { d: "Se demuele", m: "Se mantiene", n: "No va / se retira", t: "Técnico", o: "Otro" };
      const pend = [];
      for (const o of obrasC) for (const v of (Array.isArray(o.vis) ? o.vis : [])) for (const x of (Array.isArray(v.fotos) ? v.fotos : [])) {
        const u = String((x && x.u) || ""); if (!u || /^data:/.test(u)) continue;
        if (!fdesc[absU(u)]) pend.push({ u: absU(u), ctx: `Obra: ${o.nombre || ""}. Visita del ${v.f || ""}${v.lugar ? " en " + v.lugar : ""}. Etiqueta: ${VTg[x.tag] || "sin etiqueta"}.${x.n ? " Nota: " + x.n : ""}` });
      }
      let faltan = 0;
      if (pend.length && process.env.ANTHROPIC_API_KEY) {
        const t0 = Date.now(); let i = 0, nuevas = 0;
        const una = async (p) => {
          try {
            const r = await fetch(p.u); if (!r.ok) return;
            const ct = (r.headers.get("content-type") || "image/jpeg").split(";")[0]; if (!/^image\/(jpeg|png|webp|gif)$/.test(ct)) return;
            const b64 = Buffer.from(await r.arrayBuffer()).toString("base64");
            const ai = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
              body: JSON.stringify({ model: "claude-sonnet-5", max_tokens: 400, messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: ct, data: b64 } }, { type: "text", text: p.ctx + "\nDescribí en español, en 2 a 4 oraciones concretas, qué se ve en esta foto de obra: elementos, materiales, estado, daños o problemas visibles y textos legibles. Sin introducción." }] }] }) });
            const j = await ai.json(); const t = ((j.content || []).find((c) => c.type === "text") || {}).text;
            if (t) { fdesc[p.u] = t.trim(); nuevas++; }
          } catch { }
        };
        const trabajador = async () => { while (i < pend.length && Date.now() - t0 < 40000) await una(pend[i++]); };
        await Promise.all(Array.from({ length: 6 }, trabajador));
        faltan = pend.filter((p) => !fdesc[p.u]).length;
        if (nuevas) await escribir(H, "fotodesc", fdesc).catch(() => { });
      } else faltan = pend.length;
      if (faltan) L.push(`(Hay ${faltan} fotos que todavía no se pudieron describir: volvé a abrir el link en un minuto.)`, "");
      for (const o of obrasC) {
        const rub = Array.isArray(o.rub) ? o.rub : [], comp = Array.isArray(o.compras) ? o.compras : [];
        L.push("=== OBRA: " + (o.nombre || "sin nombre") + " ===" + (o.cot ? " · cotización U$s " + N(o.cot).toLocaleString("es-AR") : ""));
        let totMat = 0, totMo = 0, pagMo = 0;
        L.push("", "PRESUPUESTO POR RUBRO (materiales = suma de Compras de ese rubro):");
        const jr = [];
        for (const r of rub) {
          const mat = comp.filter((x) => x.r === r.n).reduce((a, x) => a + kTot(x), 0), mo = N(r.e);
          const pg = Array.isArray(r.pg) ? r.pg : [], pag = pg.reduce((a, z) => a + (z.ok ? N(z.m) : 0), 0);
          totMat += mat; totMo += mo; pagMo += pag;
          L.push(`- ${r.n}: materiales ${$(mat)} · mano de obra ${$(mo)}${r.ct ? " (" + r.ct + ")" : ""} · total ${$(mat + mo)} · MO pagada ${$(pag)} · saldo MO ${$(mo - pag)}`);
          pg.forEach((z) => L.push(`    · pago MO: ${z.c || ""} · ${z.f || "sin fecha"} · ${$(z.m)} · ${z.ok ? "pagado" : "a pagar"}`));
          jr.push({ rubro: r.n, materiales: mat, mano_de_obra: mo, contratista: r.ct || "", mo_pagada: pag, pagos_mo: pg.map((z) => ({ concepto: z.c || "", fecha: z.f || "", monto: N(z.m), pagado: !!z.ok })) });
        }
        const sinR = comp.filter((x) => !rub.some((r) => r.n === x.r)).reduce((a, x) => a + kTot(x), 0);
        if (sinR) L.push(`- Compras sin rubro: ${$(sinR)}`);
        L.push(`TOTAL: materiales ${$(totMat + sinR)} · mano de obra ${$(totMo)} · total ${$(totMat + sinR + totMo)} · MO pagada ${$(pagMo)}`, "");
        L.push("COMPRAS (" + comp.length + "):");
        const jc = comp.map((x, i) => {
          const t = kTot(x);
          L.push(`${i + 1}. ${x.n || "?"} · ${x.q || 0} ${x.u || ""} · rubro ${x.r || "-"} · ${t ? $(t) : "sin precio"} · ${KES[x.es || "p"] || x.es} · proveedor ${x.prov || "-"} · en obra ${x.fn || "-"} · pago ${x.fp || "-"} · ${x.pg === "1" ? "PAGADO" : "no pagado"}`);
          (x.var || []).forEach((v) => L.push(`     ${v.d || "modelo"}: ${v.q || 0} × ${$(v.pu)} = ${$(N(v.q) * N(v.pu))}`));
          return { item: x.n, cantidad: x.q || 0, unidad: x.u || "", rubro: x.r || "", total: t, estado: KES[x.es || "p"] || x.es, proveedor: x.prov || "", necesario_en_obra: x.fn || "", fecha_pago: x.fp || "", pagado: x.pg === "1", variantes: (x.var || []).map((v) => ({ modelo: v.d, cantidad: v.q, precio_unit: N(v.pu) })) };
        });
        if (!comp.length) L.push("(sin compras cargadas)");
        L.push("");
        // VISITAS (lo que se carga en Visitas de obra, con las transcripciones de los audios)
        const vis = Array.isArray(o.vis) ? o.vis : [];
        L.push("VISITAS (" + vis.length + "):");
        vis.forEach((v, i) => {
          L.push(`--- Visita ${i + 1} · ${v.f || "sin fecha"}${v.lugar ? " · " + v.lugar : ""} ---`);
          [["Asistentes", v.pres], ["Qué hay que hacer", v.tar], ["Qué se demuele", v.dem], ["Qué se conserva", v.cons], ["Datos técnicos", v.tec], ["Otras notas", v.notas]].forEach(([n, t]) => { if (t) L.push(n + ": " + String(t)); });
          (Array.isArray(v.aud) ? v.aud : []).forEach((au, j) => { if (au && au.tx) L.push(`Transcripción audio ${j + 1}: ${String(au.tx).slice(0, 12000)}`); });
          const VT = { d: "Se demuele", m: "Se mantiene", n: "No va / se retira", t: "Técnico", o: "Otro" };
          const fotos = Array.isArray(v.fotos) ? v.fotos : [];
          if (fotos.length) { L.push(`Fotos (${fotos.length}) — cada link abre la foto:`); fotos.forEach((x, j) => { const u = String((x && x.u) || ""); if (!u || /^data:/.test(u)) return; L.push(`  Foto ${j + 1} [${VT[x.tag] || x.tag || "sin etiqueta"}]${x.n ? " " + x.n : ""}: ${absU(u)}`); if (fdesc[absU(u)]) L.push(`    Qué se ve: ${fdesc[absU(u)]}`); }); }
          const vids = Array.isArray(v.videos) ? v.videos : [];
          if (vids.length) { L.push(`Videos (${vids.length}) — cada link abre el video:`); vids.forEach((x, j) => { if (!x || !x.u) return; const P = Array.isArray(x.partes) && x.partes.length > 1 ? x.partes : [x.u]; P.forEach((u, k) => L.push(`  Video ${j + 1}${P.length > 1 ? " (parte " + (k + 1) + " de " + P.length + ")" : ""}${x.n ? " · " + x.n : ""}: ${absU(String(u))}`)); }); }
          if (v.inf) {
            const inf = v.inf, txt = (y) => (typeof y === "string" ? y : JSON.stringify(y));
            L.push(`Informe IA de la visita (${inf.ts ? fechaLarga(Number(inf.ts)) : ""}):`);
            if (Array.isArray(inf.f) && inf.f.length) { L.push("  Lo que se ve en cada foto (análisis de la IA):"); inf.f.forEach((d, j) => L.push("  - " + txt(d).slice(0, 1500))); }
            if (inf.b) L.push("  " + txt(inf.b).slice(0, 20000));
          }
        });
        if (!vis.length) L.push("(sin visitas cargadas)");
        L.push("");
        // EL RESTO DE LA APP (cronograma, cash flow, documentos, etc.), tal cual está guardado
        const resto = {}; Object.keys(o).forEach((x) => { if (!["rub", "compras", "vis"].includes(x)) resto[x] = o[x]; });
        const limpio = JSON.stringify(resto, (kk, x) => (typeof x === "string" ? (/^data:/.test(x) ? "[imagen embebida]" : x.length > 6000 ? x.slice(0, 6000) + "…" : x) : x));
        L.push("RESTO DE LOS DATOS DE ESTA OBRA (JSON: cronograma, cash flow, documentos, fotos, etc.):", limpio.length > 300000 ? limpio.slice(0, 300000) + "…(cortado)" : limpio, "");
        J.push({ obra: o.nombre, cotizacion_usd: o.cot || null, rubros: jr, compras: jc, totales: { materiales: totMat + sinR, mano_de_obra: totMo, total: totMat + sinR + totMo, mo_pagada: pagMo } });
      }
      if (f === "json") { res.status(200).json({ base: k, obras: J }); return; }
      res.setHeader("Content-Type", "text/plain; charset=utf-8"); res.status(200).send(L.join("\n")); return;
    }
    if (q.todo !== undefined) {
      // acceso de lectura a todo el entorno (solo consulta): índice, una sección completa o búsqueda de texto
      const PROHIBIDO = /^(codigos|cfg|asist_cfg|seg_cfg|seg_flags|fotodesc)$|^devped_|^enstok|^cid_|^audfot_|^audtrash_|^cad_google|^bk_|token|hash|sesion/i;
      const limpiarB64 = (v) => JSON.parse(JSON.stringify(v, (k, x) => (typeof x === "string" && /^data:/.test(x) ? "[imagen embebida omitida]" : x)));
      const rs = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave,actualizado&limit=2000&order=clave`, { headers: H });
      if (!rs.ok) throw new Error("db " + rs.status);
      const claves = (await rs.json()).filter((r) => !PROHIBIDO.test(r.clave));
      if (q.s) {
        const k = String(q.s);
        if (PROHIBIDO.test(k) || !claves.some((r) => r.clave === k)) { res.status(404).send("Esa sección no existe. Pedí el índice con &todo=1"); return; }
        let v0 = await leer(H, k);
        // las apps de costos (barracas_db, paseocolon_db, casa_db, milanocasa_db) guardan el documento como texto JSON: se devuelve ya abierto
        if (v0 && typeof v0.v === "string" && /_db$/.test(k)) { try { v0 = { ...v0, v: JSON.parse(v0.v) }; } catch { } }
        const v = limpiarB64(v0);
        const txt = JSON.stringify(v);
        if (f === "json" || txt.length > 0) { res.setHeader("Content-Type", "application/json; charset=utf-8"); res.status(200).send(txt.length > 900000 ? txt.slice(0, 900000) + '"…(cortado)"' : txt); return; }
      }
      if (q.q) {
        const buscado = nrm(q.q);
        if (buscado.length < 2) { res.status(400).send("Búsqueda muy corta"); return; }
        const rr = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave,valor&limit=2000&clave=not.like.audfot_*&clave=not.like.devped_*&clave=not.like.enstok*&clave=not.like.cid_*`, { headers: H });
        if (!rr.ok) throw new Error("db " + rr.status);
        const hits = [];
        for (const r of await rr.json()) {
          if (PROHIBIDO.test(r.clave)) continue;
          const items = Array.isArray(r.valor && r.valor.items) ? r.valor.items : [r.valor];
          for (const it of items) { const t = JSON.stringify(limpiarB64(it)); if (nrm(t).includes(buscado)) hits.push({ seccion: r.clave, item: t.length > 700 ? t.slice(0, 700) + "…" : t }); if (hits.length >= 40) break; }
          if (hits.length >= 40) break;
        }
        res.setHeader("Content-Type", "application/json; charset=utf-8"); res.status(200).send(JSON.stringify({ busqueda: q.q, resultados: hits }, null, 1)); return;
      }
      const L = ["ENTORNO COMPLETO (solo lectura)\n", "Cada sección se pide con: " + enlace(rev) + "&todo=1&s=<sección>", "Buscar texto en todo: " + enlace(rev) + "&todo=1&q=<palabra>\n",
        "Guía: RESUMEN LIVIANO de costos: &costos=barracas | &costos=paseo | &costos=casa (agregá &f=json si lo querés en JSON). barracas_db = app de costos de Barracas (presupuesto, compras, cash flow, obras); paseocolon_db = Paseo Colón; casa_db = Terralagos Canning (casa). seg_obras, seg_tareas, seg_personal, seg_gastos, seg_sueldos, seg_agenda, seg_hitos, seg_registros, seg_adicionales = app de Seguimiento. snap_<obra> = estado de Livella (avance, tarjetas, planos). informes_<obra> = informes semanales y avances. audreg_<obra> = actas de auditoría. gestion_<obra> = registros de gestión de Livella. adic_<obra> = certificados de tareas adicionales. edif_proyecto = edificio propio.\n", "SECCIONES:"];
      claves.forEach((r) => L.push(`- ${r.clave} (actualizado ${fechaLarga(Date.parse(r.actualizado))})`));
      L.push("\nTambién: &costos=barracas (presupuesto, compras y pagos en texto), &plan=1 (Plan 90 días del edificio, con permiso para agregar objetivos y contactos), &hoy=1 (lo cargado hoy), &obra=<nombre> (PDF de acta).");
      res.setHeader("Content-Type", "text/plain; charset=utf-8"); res.status(200).send(L.join("\n")); return;
    }
    if (q.hoy !== undefined || q.fecha) {
      const ymd = /^\d{4}-\d{2}-\d{2}$/.test(String(q.fecha || "")) ? String(q.fecha) : new Date(Date.now() - 108e5).toISOString().slice(0, 10);
      const d0 = Date.parse(ymd + "T00:00:00-03:00"), d1 = d0 + 864e5;
      const en = (...ts) => ts.some((t) => Number(t) >= d0 && Number(t) < d1);
      const col = async (c) => { const v = await leer(H, "seg_" + c); return (v && Array.isArray(v.items) && v.items) || []; };
      const [sObras, sRegs, sAdic] = await Promise.all([col("obras"), col("registros"), col("adicionales")]);
      const nom = (id) => (sObras.find((x) => x.id === id) || {}).nombre || id;
      const money = (n) => "$" + Math.round(Number(n) || 0).toLocaleString("es-AR");
      const out = [];
      const [dd, mm, aa] = [ymd.slice(8), ymd.slice(5, 7), ymd.slice(0, 4)];
      const L = ["CARGADO EL " + dd + "/" + mm + "/" + aa + " (todas las obras)\n"];
      for (const o of obras) for (const a of o.items) if (en(a.fecha, a.editado)) out.push({ obra: o.nombre, tipo: "Acta", texto: `${TIPO[a.tipo] || a.tipo} ${a.num}${a.resultado ? " · " + a.resultado : ""}`, link: `${enlace(rev)}&obra=${encodeURIComponent(o.nid)}&acta=${encodeURIComponent(a.num)}` });
      for (const r of sRegs) if (en(r.fecha, r.creado, r.editado)) out.push({ obra: nom(r.obra), tipo: r.tipo === "retraso" ? "Registro (retraso)" : "Registro", texto: `${r.titulo || "Registro"}${r.causa ? " · " + r.causa : ""}${r.costo ? " · " + money(r.costo) : ""}${(r.fotos || []).length ? " · " + r.fotos.length + " foto(s)" : ""}\n   ${String(r.desc || "").replace(/\s+/g, " ").slice(0, 600)}` });
      for (const x of sAdic) if (en(x.fecha, x.creado, x.editado)) out.push({ obra: nom(x.obra), tipo: "Adicional", texto: `${x.titulo} · ${money(x.monto)} · ${x.estado}` });
      if (f === "json") { res.status(200).json({ fecha: ymd, items: out }); return; }
      if (!out.length) L.push("No hay nada cargado en esa fecha.");
      const por = {}; out.forEach((i) => (por[i.obra] = por[i.obra] || []).push(i));
      Object.keys(por).forEach((k) => { L.push("== " + k + " =="); por[k].forEach((i) => L.push(`- [${i.tipo}] ${i.texto}${i.link ? "\n   PDF: " + i.link : ""}`)); L.push(""); });
      res.setHeader("Content-Type", "text/plain; charset=utf-8"); res.status(200).send(L.join("\n")); return;
    }
    if (!q.obra) {
      const L = ["AUDITORÍAS DE OBRA (más recientes primero)\n"];
      L.push("Lo cargado hoy (todas las obras): " + enlace(rev) + "&hoy=1\n");
      for (const o of obras) {
        L.push(`== ${o.nombre} ==`);
        o.items.slice(0, 5).forEach((a, i) => L.push(`- ${a.num} · ${fechaLarga(a.fecha)} · ${TIPO[a.tipo] || a.tipo}${a.resultado ? " · " + a.resultado : ""}${i === 0 ? "  <- última" : ""}`));
        L.push(`  PDF de la última: ${enlace(rev)}&obra=${encodeURIComponent(o.nid)}\n`);
      }
      if (!obras.length) L.push("No hay actas cargadas.");
      if (f === "json") { res.status(200).json(obras.map((o) => ({ obra: o.nombre, id: o.nid, actas: o.items.slice(0, 10).map((a) => ({ num: a.num, tipo: a.tipo, fecha: fechaLarga(a.fecha), resultado: a.resultado || "" })) }))); return; }
      res.setHeader("Content-Type", "text/plain; charset=utf-8"); res.status(200).send(L.join("\n")); return;
    }
    const o = buscarObra(obras, q.obra);
    if (!o) { res.status(404).send("No encontré esa obra. Disponibles: " + obras.map((x) => x.nombre).join(", ")); return; }
    let items = o.items; if (q.tipo) items = items.filter((a) => a.tipo === q.tipo);
    const a = !q.acta || q.acta === "ultima" ? items[0] : items.find((x) => norm(x.num) === norm(q.acta) || x.id === q.acta);
    if (!a) { res.status(404).send("No encontré esa acta."); return; }
    if (f === "texto") { res.setHeader("Content-Type", "text/plain; charset=utf-8"); res.status(200).send(resumenTexto(o, a)); return; }
    if (f === "json") { res.status(200).json({ obra: o.nombre, num: a.num, tipo: a.tipo, fecha: fechaLarga(a.fecha), resultado: a.resultado || "", texto: resumenTexto(o, a) }); return; }
    const buf = await pdfActa(o, a);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${String(a.num).replace(/[^A-Za-z0-9_-]/g, "")}.pdf"`);
    res.status(200).send(buf);
  } catch (e) { res.status(500).json({ error: String(e.message || e).slice(0, 160) }); }
}
