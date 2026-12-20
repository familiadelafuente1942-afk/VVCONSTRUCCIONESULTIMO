// Conectores de Claude (servidores MCP "Streamable HTTP" sin sesión) para las apps de Sebastián. Todo es de lectura,
// salvo Contratistas: "responder_informe" carga la respuesta al informe de la jefatura (con PDF) en nombre del contratista.
//   /mcp/barracas/<clave>      Barracas (Correo Argentino · Sucursal N°10): costos, compras, pagos y visitas de obra
//   /mcp/finanzas/<clave>      Finanzas cliente (V+V): certificados, cobros, gastos y resultado
//   /mcp/seguimiento/<clave>   Seguimiento V+V (Sebastián y Nicolás): obras, registros, tareas, agenda, personal, gastos
//   /mcp/contratistas/<clave>  Contratistas: quiénes son, sus obras, reclamos y auditorías
//   /mcp/cotizador/<clave>     Cotizador Belfast (Casa Pits): precios A/B, ítems, check interno y CAD Check
// Cada link lleva su propia clave; acá solo se guarda la huella (SHA-256).
import crypto from "crypto";
import auditoria from "./auditoria.js";
import { calcCert } from "./_fincalc.js";
import nexo2, { credToken } from "./nexo2.js";
import { correrNexo } from "./mcp-nexo.js";
import { nombrePdf, docAvisoPdf, urlDescarga } from "./_pdfnombre.js";
const pdfDe = (x, obraN) => (x && x.pdf ? urlDescarga(x.pdf, nombrePdf(docAvisoPdf(x, obraN))) : "");
import PDFDocument from "pdfkit";

const NX = process.env.SUPABASE_URL || "https://qaubkwiwtszebdgfrizr.supabase.co";
const BCO = "https://bxhjgxzvayszfqwlwinq.supabase.co", BCO_KEY = "sb_publishable_13lg1fm-zw7UHvCkVPdFFQ_07TSH4i5";
const HUELLAS = { barracas: "561e17712ad3ead64d53ea5f861f1d2201ddebc8e394555a015a243d66023c41", finanzas: "10a3995de887f9aa2f89ee538fb63801c31650bc07fef021ecaa5a259007bcb5", seguimiento: "995743aaa829744b3f4b9a52420fb7e684b63641f14f62fe7c606d7edcad3423", contratistas: "6b8988264c0ca1cacf2489c817a62e662de4982b3ba24cad5d14624cddf7ab74", cotizador: "fd7c7f431e993ea01747635001e558322b4ebd1407c4c6f0ad9e641e45484d62" };
const nrm = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
// Nombre de obra flexible: "Puentes 246" encuentra "Los puentes Lote 246" (ignora los/lote/casa/obra/barrio/nro y el orden).
const SOBRA = /\b(los|las|el|la|de|del|lote|lt|casa|obra|barrio|nro|n|numero|nº|no)\b/g;
const tok = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(SOBRA, " ").split(/\s+/).filter(Boolean);
const coincide = (nombre, q) => { if (!q) return true; if (nrm(nombre).includes(nrm(q))) return true; const tq = tok(q), tn = tok(nombre); return tq.length > 0 && tq.every((t) => tn.some((w) => w === t || (t.length > 3 && w.startsWith(t)))); };
const pesos = (n) => "$ " + Math.round(Number(n) || 0).toLocaleString("es-AR");
const fl = (t) => { if (!t) return ""; if (typeof t === "string" && /^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(8, 10) + "/" + t.slice(5, 7) + "/" + t.slice(0, 4); const d = new Date(Number(t) - 108e5); return isNaN(d) ? String(t) : String(d.getUTCDate()).padStart(2, "0") + "/" + String(d.getUTCMonth() + 1).padStart(2, "0") + "/" + d.getUTCFullYear(); };
const ts = (v) => { if (!v) return 0; if (typeof v === "number") return v; const p = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v + "T12:00:00-03:00" : v); return isNaN(p) ? 0 : p; };
const corta = (s, n) => { s = String(s == null ? "" : s); return s.length > n ? s.slice(0, n) + "…" : s; };
const sinB64 = (v) => JSON.parse(JSON.stringify(v, (k, x) => (typeof x === "string" && /^data:/.test(x) ? "[imagen]" : x)));
const EST = { avanza: "se puede avanzar", material: "falta material", definicion: "falta definición", otro: "otro motivo", terminado: "terminado" };

let H = null;
async function filas(filtro) { const r = await fetch(`${NX}/rest/v1/nexo2_estado?select=clave,valor&limit=3000&${filtro}`, { headers: H }); if (!r.ok) throw new Error("No pude leer la base (" + r.status + ")"); return r.json(); }
async function leer(clave) { const x = await filas("clave=eq." + encodeURIComponent(clave)); return x[0] ? x[0].valor : null; }
async function bco(key) { const r = await fetch(`${BCO}/rest/v1/bco_storage?key=eq.${encodeURIComponent(key)}&select=value&limit=1`, { headers: { apikey: BCO_KEY, Authorization: "Bearer " + BCO_KEY } }); if (!r.ok) throw new Error("No pude leer (" + r.status + ")"); const d = await r.json(); return d[0] ? d[0].value : null; }
const items = async (clave) => { const v = await leer(clave); return (v && Array.isArray(v.items) && v.items) || []; };

// usa la vista que ya arma el enlace privado de auditorías (misma clave interna que ChatGPT)
async function vistaAuditoria(q) {
  let c = await leer("codigos"); if (c && typeof c.v === "string") { try { c = JSON.parse(c.v); } catch { c = null; } }
  const dir = (c && c.dir) || process.env.NEXO_DIR_CODE || process.env.NEXO2_DIR_CODE || ""; const rev = Number(((await leer("asist_cfg")) || {}).rev) || 0;
  const k = crypto.createHmac("sha256", String(dir).toUpperCase().replace(/[^A-Z0-9]/g, "")).update("asistente-auditorias-" + rev).digest("hex").slice(0, 40);
  let out = ""; const res = { setHeader() { return this; }, status() { return this; }, send(x) { out = String(x); }, json(x) { out = JSON.stringify(x); }, end() { } };
  await auditoria({ method: "GET", query: { ...q, k }, headers: { host: "nexoentorno.vercel.app" } }, res); return out;
}

/* ---------------- BARRACAS ---------------- */
async function docBarracas() { const v = await leer("barracas_db"); if (!v || !v.v) throw new Error("Barracas todavía no está en la nube"); return JSON.parse(v.v); }
const visTxt = (v) => ({ fecha: fl(v.f), lugar: v.lugar, presentes: v.pres, notas: corta(v.notas, 3000), demoliciones: corta(v.dem, 1500), construccion: corta(v.cons, 1500), tecnico: corta(v.tec, 1500), tareas: corta(v.tar, 1500), audios: (v.aud || []).map((a) => corta(a.tx, 1500)).filter(Boolean), fotos: (v.fotos || []).map((f) => ({ link: f.u, tipo: ({ d: "Se demuele", m: "Se mantiene", n: "No va / se retira", t: "Técnico", o: "Otro" })[f.tag] || "Otro", descripcion: f.n || "" })).filter((f) => /^https:/.test(f.link || "")), videos: (v.videos || []).map((x) => ({ link: x.u || (x.partes && x.partes[0]), partes: (x.partes || []).length || undefined, descripcion: x.n || "" })).filter((x) => /^https:/.test(x.link || "")), informe: v.inf && v.inf.b ? corta(typeof v.inf.b === "string" ? v.inf.b : JSON.stringify(v.inf.b), 3000) : "" });
const BARRACAS = {
  tools: [
    { name: "resumen_costos", description: "Costos de la obra de Barracas (Correo Argentino, Sucursal N°10 Herrera): presupuesto por rubro, compras, mano de obra, pagos y totales.", inputSchema: { type: "object", properties: {} } },
    { name: "visitas", description: "Visitas de obra de Barracas: fecha, presentes, notas, demoliciones, construcción, técnico, tareas, lo dicho en los audios y las fotos.", inputSchema: { type: "object", properties: { cantidad: { type: "number", description: "Cuántas (las más recientes primero), por defecto 3" } } } },
    { name: "buscar", description: "Busca una palabra en todos los datos de Barracas.", inputSchema: { type: "object", properties: { texto: { type: "string" } }, required: ["texto"] } },
  ],
  async run(n, a) {
    if (n === "resumen_costos") return corta(await vistaAuditoria({ costos: "barracas" }), 60000);
    const d = await docBarracas();
    if (n === "visitas") { const V = (d.obras || []).flatMap((o) => o.vis || []).sort((p, q) => String(q.f).localeCompare(String(p.f))); return JSON.stringify({ total: V.length, visitas: V.slice(0, Math.min(10, Number(a.cantidad) || 3)).map(visTxt) }); }
    if (n === "buscar") return buscarEn(sinB64(d), a.texto);
  },
};

/* ---------------- FINANZAS CLIENTE ---------------- */
const FINANZAS = {
  tools: [
    { name: "resumen", description: "Resumen financiero de V+V Construcciones (Finanzas cliente): facturado, costo directo, imprevistos, gastos, cobros, pagos, resultado por obra y total. Información privada de Sebastián.", inputSchema: { type: "object", properties: {} } },
    { name: "certificados", description: "Certificados cargados, los más recientes primero, con su número, fecha de pago, avance acumulado, monto del período, redeterminación, total, descuento de anticipo, neto a cobrar, costo y margen (misma cuenta que la app).", inputSchema: { type: "object", properties: { obra: { type: "string" }, cantidad: { type: "number" } } } },
    { name: "detalle_certificado", description: "Detalle por rubro de los certificados de una obra: peso de cada rubro, % acumulado cargado en cada certificado, % del período y monto por rubro (misma cuenta que la app).", inputSchema: { type: "object", properties: { obra: { type: "string" } }, required: ["obra"] } },
    { name: "movimientos", description: "Cobros, pagos y gastos cargados en Finanzas (los más recientes primero).", inputSchema: { type: "object", properties: { tipo: { type: "string", enum: ["cobro", "pago", "gasto"] }, cantidad: { type: "number" } } } },
  ],
  async run(n, a) {
    if (n === "resumen") { const r = await bco("vv_finanzas_resumen"); if (r) return corta(r, 60000); }
    const raw = await bco("vv_finanzas"); if (!raw) return "Todavía no hay datos de Finanzas en la nube."; const d = JSON.parse(raw);
    const obra = (id) => ((d.obras || []).find((o) => o.id === id) || {}).nombre || id;
    if (n === "resumen") return JSON.stringify(sinB64({ obras: (d.obras || []).map((o) => o.nombre), certificados: (d.certs || []).length }));
    if (n === "certificados") {
      // montos calculados con la misma cuenta que la app (avance del período, redeterminación, anticipo, costo y margen)
      let C = (d.certs || []).slice().sort((p, q) => String(q.fecha).localeCompare(String(p.fecha)) || (q.ts || 0) - (p.ts || 0)); if (a.obra) C = C.filter((c) => coincide(obra(c.obraId), a.obra));
      const cac = d.cacMensual || {}, de = (id) => (d.certs || []).filter((c) => c.obraId === id).sort((p, q) => (p.fecha < q.fecha ? -1 : p.fecha > q.fecha ? 1 : (p.ts || 0) - (q.ts || 0)));
      return JSON.stringify(C.slice(0, Math.min(60, Number(a.cantidad) || 20)).map((c) => { const o = (d.obras || []).find((x) => x.id === c.obraId); const L = de(c.obraId), nro = L.findIndex((x) => x.id === c.id) + 1; let r = null; try { r = o ? calcCert(c, o, L, cac) : null; } catch { }
        return { obra: obra(c.obraId), certificado_n: nro, fecha: fl(c.fecha), fecha_de_pago: fl(c.fechaPago), avance_acumulado: r ? Math.round(r.avanceAcum) + "%" : "", monto_del_periodo: r ? pesos(r.bruto) : "", redeterminacion: r ? pesos(r.ajuste) + (r.provisorio ? " (provisoria)" : "") : "", total_certificado: r ? pesos(r.ajustado) : "", descuento_anticipo: r && r.amort ? pesos(r.amort) : "", neto_a_cobrar: r ? pesos(r.neto) : "", costo_de_obra_del_periodo: r ? pesos(r.costo) : "", margen: r ? pesos(r.margen) + " (" + Math.round(r.margenPct) + "%)" : "", fotos: (c.adjuntos || []).length }; }));
    }
    if (n === "detalle_certificado") {
      const o = (d.obras || []).find((x) => coincide(x.nombre, a.obra || "")); if (!o) return "No encontré esa obra.";
      const pc = 0;
      const L = (d.certs || []).filter((c) => c.obraId === o.id).sort((p, q) => (p.fecha < q.fecha ? -1 : p.fecha > q.fecha ? 1 : (p.ts || 0) - (q.ts || 0)));
      return JSON.stringify({ obra: o.nombre, obraCampos: Object.fromEntries(Object.entries(o).filter(([k, v]) => typeof v !== "object" && !String(v).startsWith("data:"))), rubros: (o.rubros || []).map((r) => ({ id: r.id, nombre: r.nombre || r.n || r.t, peso: r.pct })), certs: L.map((c, i) => ({ n: i + 1, fecha: c.fecha, cantidades: c.cantidades, calc: (() => { try { const r = calcCert(c, o, L, d.cacMensual || {}); return { pc: Math.round(r.pc), bruto: Math.round(r.bruto), avanceAcum: r.avanceAcum }; } catch (e) { return String(e); } })() })) });
    }
    if (n === "movimientos") { let M = [...(d.movimientos || []).map((m) => ({ ...m, clase: m.tipo })), ...(d.gastos || []).map((g) => ({ ...g, clase: "gasto" }))]; if (a.tipo) M = M.filter((m) => m.clase === a.tipo); M.sort((p, q) => ts(q.fecha) - ts(p.fecha) || (q.ts || 0) - (p.ts || 0)); return JSON.stringify(M.slice(0, Math.min(80, Number(a.cantidad) || 30)).map((m) => sinB64({ ...m, obra: m.obraId ? obra(m.obraId) : m.obra }))); }
  },
};

/* ---------------- SEGUIMIENTO V+V ---------------- */
const SEGUIMIENTO = {
  tools: [
    { name: "novedades", description: "Lo último del Seguimiento V+V (Sebastián y Nicolás): registros y retrasos, hitos, adicionales, gastos y visitas de los últimos días.", inputSchema: { type: "object", properties: { dias: { type: "number", description: "Por defecto 3" } } } },
    { name: "obras", description: "Obras del Seguimiento con etapa, capataz, nota, personal asignado y próximos hitos.", inputSchema: { type: "object", properties: {} } },
    { name: "tareas", description: "Tareas pendientes o en curso (con responsable, prioridad y fechas).", inputSchema: { type: "object", properties: { todas: { type: "boolean", description: "true para incluir las terminadas" } } } },
    { name: "agenda", description: "Agenda de visitas (quién va, dónde, motivo), próximas y recientes.", inputSchema: { type: "object", properties: { dias: { type: "number", description: "Por defecto 14 para adelante" } } } },
    { name: "buscar", description: "Busca una palabra en todo el Seguimiento.", inputSchema: { type: "object", properties: { texto: { type: "string" } }, required: ["texto"] } },
  ],
  async run(n, a) {
    const O = await items("seg_obras"); const nom = (id) => (O.find((o) => o.id === id) || {}).nombre || "";
    if (n === "novedades") { const d0 = Date.now() - Math.max(1, Math.min(30, Number(a.dias) || 3)) * 864e5; const en = (...t) => t.some((x) => ts(x) >= d0);
      const [R, Hi, Ad, G, Ag] = await Promise.all(["registros", "hitos", "adicionales", "gastos", "agenda"].map((c) => items("seg_" + c))); const out = [];
      R.filter((r) => en(r.fecha, r.creado, r.editado)).forEach((r) => out.push({ t: ts(r.fecha || r.creado), obra: nom(r.obra), que: (r.tipo === "retraso" ? "Retraso: " : "Registro: ") + r.titulo + (r.causa ? " (" + r.causa + ")" : "") + (r.dias ? " · " + r.dias + " días" : "") + (r.costo ? " · " + pesos(r.costo) : "") + (r.desc ? " — " + corta(r.desc, 400) : "") }));
      Hi.filter((h) => en(h.fecha, h.creado, h.editado)).forEach((h) => out.push({ t: ts(h.fecha), obra: nom(h.obra), que: "Hito " + (h.hecho ? "hecho" : "previsto") + ": " + h.titulo }));
      Ad.filter((x) => en(x.fecha, x.creado, x.editado)).forEach((x) => out.push({ t: ts(x.fecha), obra: nom(x.obra), que: "Adicional: " + x.titulo + " " + pesos(x.monto) + " (" + x.estado + ")" }));
      G.filter((g) => en(g.fecha, g.creado)).forEach((g) => out.push({ t: ts(g.fecha), obra: nom(g.obra), que: "Gasto: " + g.concepto + " " + pesos(g.monto) + " (" + g.de + ")" }));
      Ag.filter((v) => en(v.fecha, v.creado, v.editado)).forEach((v) => out.push({ t: ts(v.fecha), obra: nom(v.obra), que: "Visita " + (v.hecho ? "hecha" : "agendada") + ": " + v.quien + " a " + (v.lugar || nom(v.obra)) + (v.motivo ? " — " + corta(v.motivo, 200) : "") }));
      out.sort((p, q) => q.t - p.t); return JSON.stringify({ novedades: out.slice(0, 80).map((x) => ({ fecha: fl(x.t), obra: x.obra, que: x.que })) }); }
    if (n === "obras") { const [P, Hi] = await Promise.all([items("seg_personal"), items("seg_hitos")]); return JSON.stringify(O.map((o) => ({ obra: o.nombre, etapa: o.etapa, capataz: o.capataz, nota: o.nota, personal: P.filter((p) => p.obra === o.id && p.activo !== false).map((p) => p.nombre + (p.rol ? " (" + p.rol + ")" : "") + (p.haciendo ? ": " + p.haciendo : "")), proximos_hitos: Hi.filter((h) => h.obra === o.id && !h.hecho).sort((p, q) => (p.fecha || 0) - (q.fecha || 0)).slice(0, 5).map((h) => fl(h.fecha) + " " + h.titulo) }))); }
    if (n === "tareas") { const T = (await items("seg_tareas")).filter((t) => a.todas || !/^(ok|hecha|terminada|fin)/i.test(t.estado || "")); return JSON.stringify(T.sort((p, q) => (p.fin || 9e15) - (q.fin || 9e15)).slice(0, 80).map((t) => ({ titulo: t.titulo, ambito: t.ambito, estado: t.estado, resp: t.resp, prioridad: t.prio, inicio: fl(t.inicio), fin: fl(t.fin), nota: corta(t.nota, 300) }))); }
    if (n === "agenda") { const A = await items("seg_agenda"), d0 = Date.now() - 3 * 864e5, d1 = Date.now() + (Number(a.dias) || 14) * 864e5; return JSON.stringify(A.filter((v) => v.fecha >= d0 && v.fecha <= d1).sort((p, q) => p.fecha - q.fecha).map((v) => ({ fecha: fl(v.fecha), quien: v.quien, lugar: v.lugar || nom(v.obra), motivo: v.motivo, hecho: v.hecho }))); }
    if (n === "buscar") { const R = await filas("clave=like.seg_*"); return buscarEn(R.filter((r) => !/^seg_(cfg|flags)$/.test(r.clave)).map((r) => ({ seccion: r.clave, ...r.valor })), a.texto); }
  },
};

/* ---------------- CONTRATISTAS ---------------- */
async function obrasNombres() { const S = await filas("clave=like.snap_*"); const m = {}; S.forEach((s) => (m[String(s.clave).slice(5)] = (s.valor && s.valor.nombre) || "")); return m; }
const audTxt = (a) => a ? `Personal: ${a.personal || 0}${a.ociosos ? " (" + a.ociosos + " sin tarea)" : ""}. ` + (a.items || []).map((i) => `${i.n ? i.n + ". " : ""}${i.tarea}: ${i.cumplida ? "cumplida" : a.inf ? (TXE[i.est] || i.est).toLowerCase() : (EST[i.est] || i.est)}${i.est === "avanza" && (i.gente || i.fin) ? " (" + (i.gente || "?") + " personas, termina " + fl(i.fin) + ")" : ""}${i.falta ? " — falta " + i.falta : ""}${i.nota ? " — " + i.nota : ""}`).join("; ") + (a.concl ? ". Conclusión: " + a.concl : "") + (a.inf ? " (respuesta al informe " + (a.inf.semana || "") + ")" : "") : "";
// llama a la API de Livella en el mismo proceso (misma lógica y permisos que la app de Contratistas)
async function nx2(body) { let out = null, st = 200; const res = { setHeader() { return this; }, status(x) { st = x; return this; }, json(x) { out = x; return this; }, send(x) { out = x; return this; }, end() { return this; } }; await nexo2({ method: "POST", body, query: {}, headers: { host: "nexoentorno.vercel.app" } }, res); if (st >= 400 || !out || out.ok === false) throw new Error((out && out.error) || "No se pudo (" + st + ")"); return out; }
const hoyAR = () => new Date(Date.now() - 108e5).toISOString().slice(0, 10);
const fAR = (f) => (/^\d{4}-\d{2}-\d{2}/.test(f || "") ? f.slice(8, 10) + "/" + f.slice(5, 7) + "/" + f.slice(0, 4) : f || "—");
const diasDesdeAR = (f) => { const t = Date.parse((f || "") + "T12:00:00-03:00"); return t ? Math.max(0, Math.floor((Date.now() - t) / 864e5)) : 0; };
async function buscarCt(obra, quien) {
  const reg = (await leer("ctcods")) || {}; const L = Array.isArray(reg.items) ? reg.items : []; const ON = await obrasNombres();
  const q = nrm(quien || "V+V");
  const mios = L.filter((c) => nrm(c.nombre).includes(q) || q.includes(nrm(c.nombre)));
  const x = mios.find((c) => coincide(c.obraNombre || ON[c.obra] || c.obra, obra));
  if (!x) throw new Error(`No encontré a ${quien || "V+V"} como contratista en la obra "${obra}". Obras de ${quien || "V+V"}: ${mios.map((c) => c.obraNombre || ON[c.obra]).join(", ") || "ninguna"}`);
  return { ...x, obraN: x.obraNombre || ON[x.obra] || x.obra };
}
// SEM-01: en las obras que ya publicaron un plan, el informe de la jefatura es la Semana de obra del contratista
const CAUSAS_CT = ["Contratista", "Jefatura", "Corralón / proveedor", "Estudio", "Comitente", "Clima", "Otro gremio"];
const dmU = (t) => { const x = new Date(t); return String(x.getUTCDate()).padStart(2, "0") + "/" + String(x.getUTCMonth() + 1).padStart(2, "0") + "/" + x.getUTCFullYear(); };
async function semanaCtCruda(obra, quien) {
  let ct; try { ct = await buscarCt(obra, quien); } catch (e) { return null; }
  const d = await nx2({ op: "ct_sem_mine", cred: { rol: "ct", codigo: ct.cod } }); const L = ((d && d.semanas) || []).filter((w) => w.obra === ct.obra);
  return L.length ? { ct, w: L[0] } : null;
}
async function semanaCt(obra, quien) {
  const x = await semanaCtCruda(obra, quien); if (!x) return null; const { ct, w } = x; const cerr = w.est === "cerrada";
  const f = (t) => new Date(t).toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  return { obra: ct.obraN, contratista: ct.nombre, semana_de_obra: "N° " + (w.n || "") + " · lunes " + dmU(w.desde) + " al viernes " + dmU(w.desde + 4 * 864e5), estado: cerr ? "cerrada" : "en curso",
    como_responder: cerr ? "En cada tarea parcial o no cumplida: de acuerdo o no con la causa de la jefatura (si no, su causa y una línea). Usá responder_informe con 'respuestas'." : "La semana está en curso: son los compromisos. No hay nada para responder hasta el cierre.",
    vence: cerr && w.vence ? f(w.vence) : undefined,
    tareas: w.tareas.map((t) => ({ tarea: t.txt, sector: t.sec, objetivo: t.extra ? "no estaba en el plan" : t.obj === "ter" ? "terminar" : t.obj === "emp" ? "empezar" : "avanzar hasta " + (t.objPct || 0) + " %", dias: [0, 1, 2, 3, 4].filter((k) => (t.dias || {})[k]).map((k) => ["lunes", "martes", "miércoles", "jueves", "viernes"][k]).join(", "),
      ...(cerr ? { resultado: t.res === "ok" ? "cumplida" : t.res === "par" ? "parcial " + (t.pct || 0) + " %" : t.res === "no" ? "no cumplida" : "", causa_jefatura: t.causa || undefined, detalle: t.causaTxt || undefined, tu_respuesta: t.rta ? (t.rta.de === "ok" ? "de acuerdo" : "no de acuerdo: " + t.rta.causa + (t.rta.txt ? " · " + t.rta.txt : "")) : undefined, responsable_final: t.final ? t.final.causa : undefined, falta_responder: (t.res === "par" || t.res === "no") && !t.rta && !t.final && Date.now() < w.vence } : {}) })),
    avisos_de_la_semana: (w.avisos || []).map((a) => f(a.t) + ": " + (a.txt || a.tipo) + (a.res ? " (resuelto)" : " (sin resolver)")) };
}
async function responderSemana(a, x) {
  const { ct, w } = x; if (w.est !== "cerrada") return "La Semana de obra N° " + (w.n || "") + " de " + ct.obraN + " todavía está en curso: se responde cuando la jefatura la cierra.";
  const R = (Array.isArray(a.respuestas) ? a.respuestas : []).map((r) => { const t = w.tareas.find((t) => nrm(t.txt) === nrm(r.tarea)) || w.tareas.find((t) => nrm(t.txt).includes(nrm(r.tarea)) || nrm(r.tarea).includes(nrm(t.txt))); const causa = CAUSAS_CT.find((c) => nrm(c).includes(nrm(r.causa || "")) && r.causa) || ""; return { t, tarea: String(r.tarea || ""), de: r.de_acuerdo === false ? "no" : "ok", causa, txt: String(r.nota || "").slice(0, 300) }; });
  const pend = w.tareas.filter((t) => (t.res === "par" || t.res === "no") && !t.rta && !t.final);
  if (!R.length) return "En " + ct.obraN + " la jefatura cerró la Semana de obra N° " + (w.n || "") + ". Pasá 'respuestas' con cada tarea: " + (pend.map((t) => `"${t.txt}" (${t.res === "par" ? "parcial " + (t.pct || 0) + " %" : "no cumplida"}, causa de la jefatura: ${t.causa || "sin causa"})`).join("; ") || "no queda ninguna por responder") + ".";
  const mal = R.find((r) => !r.t); if (mal) return `No encontré la tarea "${mal.tarea}" entre las de ${ct.nombre} esa semana: ${w.tareas.map((t) => t.txt).join("; ")}.`;
  const sc = R.find((r) => r.de === "no" && !r.causa); if (sc) return `En "${sc.t.txt}" falta la causa. Opciones: ${CAUSAS_CT.join(", ")}.`;
  const resumen = `${ct.nombre} · ${ct.obraN} · Semana de obra N° ${w.n || ""}\n` + R.map((r) => `- ${r.t.txt}: ${r.de === "ok" ? "de acuerdo con la jefatura" : "NO de acuerdo · causa: " + r.causa + (r.txt ? " — " + r.txt : "")}`).join("\n");
  if (!a.confirmado) return "TODAVÍA NO SE CARGÓ. Leele esto a Sebastián y preguntale si lo cargás (si dice que sí, llamá de nuevo con confirmado=true y los mismos datos):\n" + resumen;
  const out = []; for (const r of R) { const d = await nx2({ op: "ct_sem_resp", cred: { rol: "ct", codigo: ct.cod }, obra: ct.obra, sem: w.id, tarea: r.t.id, de: r.de, causa: r.causa, txt: r.txt }); out.push(r.t.txt + ": " + (d && d.ok ? "cargada" : "NO se cargó (" + ((d && d.error) || "error") + ")")); }
  return "Respuestas a la Semana de obra N° " + (w.n || "") + ":\n" + out.join("\n") + "\nLas que no estás de acuerdo las define Dirección.";
}
async function informeJefatura(a) {
  const ON = await obrasNombres(); const id = Object.keys(ON).find((k) => coincide(ON[k], a.obra)); if (!id) return "No encontré esa obra.";
  const sw = await semanaCt(ON[id], a.contratista); if (sw) return JSON.stringify(sw);
  const v = await leer("informes_" + id); const I = ((v && v.items) || []).slice().sort((p, q) => (Number(q.fecha) || 0) - (Number(p.fecha) || 0));
  if (!I.length) return `La obra ${ON[id]} no tiene informes de la jefatura cargados en Livella. Pedile a Sebastián que te dicte los puntos.`;
  return JSON.stringify({ obra: ON[id], informes: I.slice(0, 2).map((x) => ({ fecha: fl(x.fecha), autor: x.autor, texto: corta(x.resumen || x.txt || "", 6000) })) });
}
// cumplimiento semanal: cada pedido del informe queda cumplido o no cumplido (y por qué)
const TXE = { avanza: "NO CUMPLIDA · SIGUE EN CURSO", material: "NO CUMPLIDA: FALTA MATERIAL", definicion: "NO CUMPLIDA: FALTA DEFINICIÓN / PLANO", otro: "NO CUMPLIDA: OTRO MOTIVO", terminado: "CUMPLIDA", parcial: "CUMPLIMIENTO PARCIAL" };
const COLE = { avanza: "#CD7D3C", material: "#C8463E", definicion: "#CD7D3C", otro: "#CD7D3C", terminado: "#1F8A4C", parcial: "#CD7D3C" };
const resumenCu = (its) => { const cu = its.filter((x) => x.est === "terminado").length, pa = its.filter((x) => x.est === "parcial").length, no = its.length - cu - pa; return cu + (cu === 1 ? " cumplida" : " cumplidas") + (pa ? ", " + pa + (pa === 1 ? " parcial" : " parciales") : "") + (no ? ", " + no + " no" : ""); };
function conclusionAud(personal, its) {
  const bl = its.filter((x) => x.est === "material"), def = its.filter((x) => x.est === "definicion" || x.est === "otro"), av = its.filter((x) => x.est === "avanza");
  let t = `Hoy hay ${personal || "—"} personas en obra.`;
  if (bl.length) t += ` ${bl.length} tarea${bl.length > 1 ? "s no se pueden" : " no se puede"} avanzar por FALTA DE MATERIAL: ` + bl.map((x) => x.tarea + (x.falta ? ` (falta ${x.falta}${x.pedido ? ", pedido hace " + diasDesdeAR(x.pedido) + " días" : ""})` : "")).join("; ") + ".";
  if (def.length) t += ` Frenadas por otro motivo: ` + def.map((x) => x.tarea + (x.nota ? ` (${x.nota})` : "")).join("; ") + ".";
  { const ter = its.filter((x) => x.est === "terminado"); if (ter.length) t += ` Cumplidas: ` + ter.map((x) => x.tarea).join(", ") + "."; const par = its.filter((x) => x.est === "parcial"); if (par.length) t += ` Cumplimiento parcial: ` + par.map((x) => `${x.tarea} (${x.pct || 50}% hecho)`).join(", ") + "."; }
  if (av.length) t += ` No cumplidas, siguen en curso: ` + av.map((x) => `${x.tarea} (${x.gente || "?"} personas, termina el ${fAR(x.fin)})`).join(", ") + ".";
  if (bl.length && av.length) t += " La falta de avance en esas tareas no es por falta de mano de obra: hay personal disponible y lo que falta es el material.";
  return t;
}
function pdfAud({ num, obraN, ctNombre, rubro, fecha, personal, inf, its, concl }) {
  return new Promise((ok, ko) => {
    const d = new PDFDocument({ size: "A4", margin: 42 }); const ch = []; d.on("data", (c) => ch.push(c)); d.on("end", () => ok(Buffer.concat(ch))); d.on("error", ko);
    const W = d.page.width - 84;
    d.rect(0, 0, d.page.width, 70).fill("#111111"); d.rect(0, 70, d.page.width, 4).fill("#B0894F");
    d.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(13).text(`CUMPLIMIENTO SEMANAL N° ${num}`, 42, 22, { width: W });
    d.fillColor("#D9B26E").fontSize(11).text(String(obraN || "").toUpperCase(), 42, 44);
    d.fillColor("#17181C").moveDown(0); d.y = 92;
    const cs = (k) => its.filter((x) => (k === "otro" ? x.est === "otro" || x.est === "terminado" : x.est === k)).length;
    d.font("Helvetica-Bold").fontSize(12).text(`Cumplimiento semanal${inf.semana ? " · " + inf.semana.replace(/\..*$/, "") : ""} · ${resumenCu(its)}`);
    d.moveDown(0.4); d.font("Helvetica").fontSize(9.5).fillColor("#333");
    [["Informe", inf.semana || "—"], ["Responsable", inf.resp || "—"], ["Responde", `${ctNombre}${rubro ? " (" + rubro + ")" : ""}`], ["Fecha", fAR(fecha)], ["Personas en obra", String(personal || "—")]].forEach(([k, v]) => { const y = d.y; d.font("Helvetica-Bold").text(k, 42, y, { width: 120 }); d.font("Helvetica").text(v, 165, y, { width: W - 123 }); });
    d.moveDown(0.6); let y = d.y;
    [["CUMPLIDAS", its.filter((x) => x.est === "terminado").length, "#1F8A4C"], ["PARCIALES", its.filter((x) => x.est === "parcial").length, "#CD7D3C"], ["SIGUEN EN CURSO", its.filter((x) => x.est === "avanza").length, "#96783C"], ["FRENADAS", its.filter((x) => ["material", "definicion", "otro"].includes(x.est)).length, "#C8463E"]].forEach(([t, n, c], i) => { const x = 42 + i * (W / 4); d.roundedRect(x, y, W / 4 - 6, 42, 5).fill(c); d.fillColor("#fff").font("Helvetica-Bold").fontSize(16).text(String(n), x + 8, y + 6); d.fontSize(7.5).text(t, x + 8, y + 28); });
    d.y = y + 56; d.fillColor("#17181C").font("Helvetica-Bold").fontSize(12).text("Estado de cada tarea", 42); d.moveDown(0.3);
    its.forEach((x) => {
      if (d.y > 740) d.addPage();
      const y0 = d.y; d.rect(42, y0, 2.5, 12).fill(COLE[x.est] || "#777");
      d.fillColor("#1E1E1E").font("Helvetica-Bold").fontSize(10.5).text((x.n ? x.n + ". " : "") + x.tarea, 50, y0, { width: W - 170 });
      const yA = d.y; d.fillColor(COLE[x.est] || "#777").fontSize(8).text((x.est === "parcial" ? `PARCIAL · ${x.pct || 50}% HECHO` : TXE[x.est] || x.est), 42 + W - 160, y0 + 1, { width: 160, align: "right" }); d.y = Math.max(yA, y0 + 12);
      d.fillColor("#3C3C3C").font("Helvetica").fontSize(9.2);
      if (x.est === "avanza") d.text(`Gente asignada: ${x.gente || "—"} · Termina el ${fAR(x.fin)}`, 50, d.y, { width: W - 8 });
      if (x.est === "material" && x.falta) d.text(`Falta: ${x.falta}${x.pedido ? " · pedido el " + fAR(x.pedido) + " (hace " + diasDesdeAR(x.pedido) + " días)" : " · sin fecha de pedido"}`, 50, d.y, { width: W - 8 });
      if (x.nota) d.text(x.nota, 50, d.y, { width: W - 8 });
      d.moveDown(0.6);
    });
    if (d.y > 680) d.addPage();
    d.moveDown(0.4); const yc = d.y; d.font("Helvetica-Bold").fontSize(10).fillColor("#17181C").text("CONCLUSIÓN", 50, yc + 8); d.font("Helvetica").fontSize(9.5).fillColor("#333").text(concl, 50, d.y + 2, { width: W - 16 }); const yf = d.y + 8; d.rect(42, yc, W, yf - yc).lineWidth(0.8).stroke("#B0894F");
    d.y = yf + 16; d.fontSize(8).fillColor("#888").text(`Generado el ${new Date(Date.now() - 108e5).toISOString().slice(0, 16).replace("T", " ")}`, 42, d.y, { width: W });
    d.end();
  });
}
async function responderInforme(a) {
  { const x = await semanaCtCruda(a.obra, a.contratista); if (x) return responderSemana(a, x); }
  const its = (Array.isArray(a.tareas) ? a.tareas : []).map((t, i) => ({ n: Number(t.n) || undefined, tarea: String(t.tarea || "").trim(), est: ["avanza", "material", "definicion", "otro", "terminado", "parcial"].includes(t.estado) ? t.estado : "", pct: t.estado === "parcial" ? Math.min(95, Math.max(5, Math.round(Number(t.porcentaje) || 50))) : undefined, gente: Number(t.gente) || 0, fin: /^\d{4}-\d{2}-\d{2}$/.test(t.termina || "") ? t.termina : "", falta: String(t.falta || ""), pedido: /^\d{4}-\d{2}-\d{2}$/.test(t.pedido || "") ? t.pedido : "", nota: String(t.nota || ""), fotos: [] })).filter((x) => x.tarea);
  if (!its.length) return "Faltan las tareas: dictame cada punto y qué pasa con él.";
  const sinE = its.find((x) => !x.est); if (sinE) return `Falta decir qué pasa con: "${sinE.tarea}" (cumplida, parcial con qué porcentaje, sigue en curso, falta material, falta definición u otro motivo).`;
  const sinD = its.find((x) => x.est === "avanza" && (!x.gente || !x.fin)); if (sinD) return `En "${sinD.tarea}" falta ${!sinD.gente ? "cuánta gente asignás" : "cuándo queda terminada (fecha)"}.`;
  const ct = await buscarCt(a.obra, a.contratista);
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(a.fecha || "") ? a.fecha : hoyAR(), personal = Number(a.personal) || 0;
  const inf = { semana: String(a.semana || ""), resp: String(a.responsable || ""), obraTxt: ct.obraN };
  const concl = String(a.conclusion || "").trim() || conclusionAud(personal, its);
  const bl = its.filter((x) => x.est !== "avanza" && x.est !== "terminado" && x.est !== "parcial");
  const titulo = `Cumplimiento semanal${inf.semana ? " · " + inf.semana.replace(/\..*$/, "") : ""} · ${resumenCu(its)}`;
  const resumen = `${ct.nombre} · ${ct.obraN}${inf.semana ? " · " + inf.semana : ""} · ${personal || "?"} personas en obra.\n` + its.map((x) => `${x.n ? x.n + ". " : ""}${x.tarea}: ${TXE[x.est].toLowerCase()}${x.est === "avanza" ? `, ${x.gente} personas, termina el ${fAR(x.fin)}` : ""}${x.est === "material" && x.falta ? `, falta ${x.falta}${x.pedido ? " (pedido el " + fAR(x.pedido) + ")" : ""}` : ""}${x.nota ? " — " + x.nota : ""}`).join("\n") + `\nConclusión: ${concl}`;
  if (!a.confirmado) return "TODAVÍA NO SE CARGÓ. Leele esto a Sebastián y preguntale si lo cargás (si dice que sí, llamá de nuevo con confirmado=true y los mismos datos):\n" + resumen;
  const desc = `Cumplimiento semanal del informe de la jefatura${inf.semana ? " (" + inf.semana + ")" : ""}${inf.resp ? " · Responsable: " + inf.resp : ""}\nFecha: ${fAR(fecha)} · Personas en obra: ${personal || "—"}\n` + its.map((x) => `- ${x.tarea}: ${TXE[x.est].toLowerCase()}${x.est === "avanza" ? ` — ${x.gente} persona${x.gente === 1 ? "" : "s"} asignada${x.gente === 1 ? "" : "s"}, termina el ${fAR(x.fin)}` : ""}${x.est === "material" && x.falta ? " — falta " + x.falta + (x.pedido ? " (pedido el " + fAR(x.pedido) + ", hace " + diasDesdeAR(x.pedido) + " días)" : "") : ""}${x.nota ? " — " + x.nota : ""}`).join("\n") + `\n\nConclusión: ${concl}`;
  const cred = { rol: "ct", codigo: ct.cod };
  const d = await nx2({ op: "ct_new", cred, obra: ct.obra, rec: { tipo: "auditoria", titulo, desc, archivos: [], fotos: [], aud: { fecha, personal, ociosos: 0, concl, items: its, reclamos: [], fotosP: [], inf } } });
  let pdfU = "";
  try {
    const buf = await pdfAud({ num: d.rec.num, obraN: ct.obraN, ctNombre: ct.nombre, rubro: ct.rubro, fecha, personal, inf, its, concl });
    const u = await nx2({ op: "ct_up_url", cred, obra: ct.obra, name: "respuesta-informe.pdf", type: "application/pdf", size: buf.length });
    const up = await fetch(u.up, { method: "PUT", headers: { "Content-Type": "application/pdf" }, body: buf }); if (!up.ok) throw new Error("subida");
    await nx2({ op: "ct_pdf", cred, obra: ct.obra, id: d.rec.id, url: u.pub }); pdfU = u.pub;
  } catch (e) { pdfU = ""; }
  return `CARGADO ✓ Cumplimiento semanal N° ${d.rec.num} · ${ct.obraN} · ${titulo}. Le llegó a la Dirección y a la Jefatura.${pdfU ? " PDF: " + pdfU : " (El PDF no se pudo armar ahora: se arma solo al abrir el reclamo en la app de Contratistas.)"}`;
}
// ---- cargar un reclamo como el contratista (desde el conector general de Sebastián o desde el link personal de cada contratista) ----
const TIPO_R = { material: "Falta material", definicion: "Falta definición o plano", retraso: "Retraso", adicional: "Adicional", otro: "Otro" };
const tipoR = (t) => { const x = nrm(t); if (TIPO_R[t]) return t; if (/material/.test(x)) return "material"; if (/defin|plano|document|nivel|medida|pase/.test(x)) return "definicion"; if (/retras|parad|demor/.test(x)) return "retraso"; if (/adicion|extra/.test(x)) return "adicional"; return "otro"; };
async function cargarReclamo(a, ct) {
  // ct: { cod, nombre, obra, obraN }
  const titulo = String(a.que_pasa || "").trim().slice(0, 200);
  if (!titulo) return "Falta decir qué pasa (ej: falta de niveles de piso terminado).";
  const tipo = tipoR(a.tipo || titulo), det = String(a.detalle || "").trim().slice(0, 3000), tarea = String(a.tarea || "").trim().slice(0, 200), dias = Math.max(0, Math.min(999, Math.round(Number(a.dias_retraso) || 0)));
  const monto = tipo === "adicional" ? Math.max(0, Math.round(Number(a.monto) || 0)) : 0;
  const res = `${ct.obraN} · ${TIPO_R[tipo]} · "${titulo}"${tarea ? " · Tarea: " + tarea : ""}${det ? " · Detalle: " + det : ""}${dias ? " · " + dias + " días de retraso" : ""}${monto ? " · Monto $ " + monto.toLocaleString("es-AR") : ""} · Lo manda: ${ct.nombre}`;
  if (!a.confirmado) return "TODAVÍA NO SE CARGÓ. Leele esto al usuario y preguntale si lo enviás (solo con un sí explícito volvé a llamar con confirmado=true y los mismos datos):\n" + res;
  const d = await nx2({ op: "ct_new", cred: { rol: "ct", codigo: ct.cod }, obra: ct.obra, rec: { tipo, titulo, desc: det, tarea, diasRetraso: dias, monto, fotos: [], archivos: [], via: "claude" } });
  return `ENVIADO ✓ Reclamo N° ${d.rec.num} · ${ct.obraN} · ${TIPO_R[tipo]}: ${titulo}. ${d.rec.apr ? "Le llegó primero a la Jefatura de la obra (sin el monto) para que lo apruebe; después le llega a la Dirección con el monto." : "Ya le llegó a la Jefatura y a la Dirección en Livella."}`;
}
const CONTRATISTAS = {
  tools: [
    { name: "contratistas", description: "Lista de contratistas dados de alta (empresa, rubro y obras), sin códigos de acceso.", inputSchema: { type: "object", properties: {} } },
    { name: "reclamos", description: "Reclamos, presupuestos, listados de materiales y auditorías que mandaron los contratistas, con estado y si Dirección respondió. Filtros por contratista, obra o solo sin respuesta.", inputSchema: { type: "object", properties: { contratista: { type: "string" }, obra: { type: "string" }, solo_sin_respuesta: { type: "boolean" }, dias: { type: "number", description: "Solo los de los últimos N días" }, cantidad: { type: "number" } } } },
    { name: "reclamo", description: "Detalle completo de un reclamo o auditoría por número (ej 0004): pedido por pedido, historial y respuestas.", inputSchema: { type: "object", properties: { num: { type: "string" } }, required: ["num"] } },
    { name: "informe_jefatura", description: "Último informe de la jefatura de obra (Livella) de una obra, con su texto, para ir leyéndole a Sebastián los puntos uno por uno antes de responderlos. En las obras que ya usan la Semana de obra devuelve los compromisos del contratista y, con la semana cerrada, el resultado de cada tarea con la causa que puso la jefatura.", inputSchema: { type: "object", properties: { obra: { type: "string" }, contratista: { type: "string", description: "Por defecto V+V" } }, required: ["obra"] } },
    { name: "cargar_reclamo", description: "CARGA un reclamo en la app de Contratistas en nombre del contratista (por defecto V+V Construcciones): le llega a la Jefatura y a la Dirección. Ej: 'cargame en jefatura del lote 246 un reclamo por falta de niveles de piso terminado'. Primero llamala con confirmado=false: devuelve el resumen; leéselo y preguntale si lo enviás. Solo con un sí explícito volvé a llamarla igual con confirmado=true. Tipos: material (falta material), definicion (falta definición, plano, documentación, niveles o medidas), retraso, adicional (trabajo extra), otro.", inputSchema: { type: "object", properties: { obra: { type: "string", description: "Como lo diga el usuario: 'lote 246', 'Puentes 246'" }, contratista: { type: "string", description: "Por defecto V+V" }, tipo: { type: "string", enum: ["material", "definicion", "retraso", "adicional", "otro"] }, que_pasa: { type: "string", description: "Título corto del reclamo" }, detalle: { type: "string" }, tarea: { type: "string" }, dias_retraso: { type: "number" }, monto: { type: "number", description: "Solo adicional, en pesos" }, confirmado: { type: "boolean" } }, required: ["obra", "que_pasa"] } },
    { name: "responder_informe", description: "CARGA en la app de Contratistas la respuesta al informe de la jefatura (como el contratista, por defecto V+V Construcciones) y arma el PDF, igual que si se hiciera desde la app: le llega a la Dirección y a la Jefatura. Uso: Sebastián dicta cada punto y qué pasa con él. Primero llamala con confirmado=false: devuelve el resumen; leéselo y preguntale si lo cargás. Solo con un sí explícito volvé a llamarla igual con confirmado=true. Estados: avanza (se puede avanzar: pedir cuánta gente y cuándo termina), material (falta material: qué falta y desde cuándo está pedido), definicion (falta definición/plano), otro (otro motivo, en nota), parcial (cumplimiento parcial: pedir qué porcentaje se hizo), terminado. En las obras que ya usan la Semana de obra (informe_jefatura lo indica) se responde con respuestas: de acuerdo o no con la causa de la jefatura; ahí tareas no hace falta.", inputSchema: { type: "object", properties: { respuestas: { type: "array", description: "Solo en obras con Semana de obra cerrada: una por tarea parcial o no cumplida", items: { type: "object", properties: { tarea: { type: "string" }, de_acuerdo: { type: "boolean" }, causa: { type: "string", description: "Si no está de acuerdo: Contratista, Jefatura, Corralón / proveedor, Estudio, Comitente, Clima u Otro gremio" }, nota: { type: "string" } }, required: ["tarea", "de_acuerdo"] } },
      obra: { type: "string" }, contratista: { type: "string", description: "Por defecto V+V" }, semana: { type: "string", description: "Ej: Semana 70. Del 23 al 27 de Noviembre" }, responsable: { type: "string", description: "Jefe de obra que firmó el informe" }, fecha: { type: "string", description: "YYYY-MM-DD, por defecto hoy" }, personal: { type: "number", description: "Personas en obra" },
      tareas: { type: "array", items: { type: "object", properties: { n: { type: "number" }, tarea: { type: "string" }, estado: { type: "string", enum: ["avanza", "material", "definicion", "otro", "terminado", "parcial"] }, porcentaje: { type: "number", description: "solo si estado=parcial: qué porcentaje quedó hecho" }, gente: { type: "number" }, termina: { type: "string", description: "YYYY-MM-DD" }, falta: { type: "string" }, pedido: { type: "string", description: "YYYY-MM-DD en que se pidió el material" }, nota: { type: "string" } }, required: ["tarea", "estado"] } },
      conclusion: { type: "string" }, confirmado: { type: "boolean" } }, required: ["obra", "tareas"] } },
  ],
  async run(n, a) {
    if (n === "informe_jefatura") return informeJefatura(a);
    if (n === "responder_informe") return responderInforme(a);
    if (n === "cargar_reclamo") { const ct = await buscarCt(a.obra, a.contratista); return cargarReclamo(a, ct); }
    const [reg, R, ON] = await Promise.all([leer("ctcods"), filas("clave=like.ctrec_*"), obrasNombres()]);
    const L = (reg && reg.items) || [];
    if (n === "contratistas") { const por = {}; L.forEach((c) => { const k = nrm(c.nombre); (por[k] = por[k] || { empresa: c.nombre, rubro: c.rubro, obras: [] }).obras.push(c.obraNombre || ON[c.obra] || c.obra); }); return JSON.stringify(Object.values(por)); }
    let X = R.flatMap((r) => ((r.valor && r.valor.items) || []).map((x) => ({ ...x, obraN: x.obraNombre || ON[x.obra || String(r.clave).slice(6)] || x.obra }))).sort((p, q) => (q.creado || 0) - (p.creado || 0));
    const resp = (x) => (x.hist || []).some((h) => h.por === "dir");
    if (n === "reclamo") { const x = X.find((y) => nrm(y.num) === nrm(a.num) || String(Number(y.num)) === String(Number(a.num))); if (!x) return "No encontré ese número."; return JSON.stringify({ pdf: pdfDe(x, x.obraN) || "Todavía no tiene PDF guardado (se arma al abrirlo o enviarlo desde la app de Contratistas)", num: x.num, obra: x.obraN, contratista: x.ctNombre, rubro: x.rubro, tipo: x.tipo, titulo: x.titulo, estado: x.estado, fecha: fl(x.creado), detalle: x.tipo === "auditoria" ? audTxt(x.aud) : corta(x.desc, 3000), monto: x.monto ? pesos(x.monto) : undefined, fotos: (x.fotos || []).length, historial: (x.hist || []).map((h) => fl(h.t) + " " + (h.por === "dir" ? "Dirección" : h.nom || "Contratista") + ": " + corta(h.tx, 500)) }); }
    if (a.contratista) X = X.filter((x) => nrm(x.ctNombre).includes(nrm(a.contratista)));
    if (a.obra) X = X.filter((x) => coincide(x.obraN, a.obra));
    if (a.dias) X = X.filter((x) => (x.creado || 0) >= Date.now() - Number(a.dias) * 864e5);
    if (a.solo_sin_respuesta) X = X.filter((x) => !resp(x) && !/resuelto|cerrado/.test(x.estado || ""));
    return JSON.stringify({ cantidad: X.length, items: X.slice(0, Math.min(60, Number(a.cantidad) || 20)).map((x) => ({ num: x.num, fecha: fl(x.creado), obra: x.obraN, contratista: x.ctNombre, tipo: x.tipo, titulo: x.titulo, estado: x.estado, respondido: resp(x), resumen: x.tipo === "auditoria" ? corta(audTxt(x.aud), 600) : corta(x.desc, 300) })) });
  },
};

function buscarEn(data, texto) {
  const b = nrm(texto); if (b.length < 3) return "Decime al menos 3 letras."; const hits = [];
  const rec = (v, camino) => { if (hits.length >= 25 || v == null) return; if (Array.isArray(v)) { v.forEach((x, i) => rec(x, camino)); return; } if (typeof v === "object") { const t = JSON.stringify(v); if (t.length < 1500 && nrm(t).includes(b)) { hits.push({ donde: camino, dato: t }); return; } Object.entries(v).forEach(([k, x]) => rec(x, camino ? camino + "." + k : k)); return; } if (nrm(v).includes(b)) hits.push({ donde: camino, dato: corta(v, 600) }); };
  rec(data, ""); return JSON.stringify({ busqueda: texto, resultados: hits });
}

// ---- link personal de cada persona (/mcp/u/<clave>): Dirección, jefatura, contratista, estudio, auditoría o propietario ----
const ROL_N = { dir: "Dirección", jefe: "Jefatura de obra", ct: "Contratista", est: "Estudio de arquitectura", aud: "Auditoría", prop: "Propietario" };
async function personal(k) {
  if (!/^[A-Za-z0-9_-]{20,60}$/.test(k)) return null;
  const h = crypto.createHash("sha256").update("u:" + k).digest("hex");
  const tk = (await leer("mcptok")) || {}; const z = (tk.items || []).find((y) => y.h && y.h.length === h.length && crypto.timingSafeEqual(Buffer.from(y.h), Buffer.from(h)));
  if (!z) return null;
  const c = await credToken(H, z); if (!c) return null;
  if (Date.now() - (z.ult || 0) > 36e5) { z.ult = Date.now(); try { await fetch(`${NX}/rest/v1/nexo2_estado?on_conflict=clave`, { method: "POST", headers: { ...H, Prefer: "resolution=merge-duplicates" }, body: JSON.stringify({ clave: "mcptok", valor: tk }) }); } catch (e) {} }
  return { ...c, nombre: z.rol === "ct" ? c.ct.nombre : z.nombre || ROL_N[z.rol], rubro: c.ct && c.ct.rubro };
}
const CONF = "Primero llamala con confirmado=false: devuelve el resumen; leéselo al usuario y preguntale si lo cargás. Solo con un sí explícito volvé a llamarla igual con confirmado=true.";
const T = {
  mis_obras: { name: "mis_obras", description: "Las obras de Livella (V+V Construcciones) a las que tiene acceso esta persona, con avance, etapa, entrega prevista y lo que falta (materiales o documentación).", inputSchema: { type: "object", properties: {} } },
  estado_obra: { name: "estado_obra", description: "Estado de una obra: avance, etapa, jefe, entrega, desvío, tarjetas vencidas, definiciones, lo que falta y, según el rol, sus reclamos o constancias.", inputSchema: { type: "object", properties: { obra: { type: "string", description: "Como lo diga el usuario: 'lote 246', 'Golf 293'" } }, required: ["obra"] } },
  reclamos: { name: "reclamos", description: "Reclamos de contratistas de las obras de esta persona, del último al primero, con estado y si ya se respondió. Filtros: obra, solo sin respuesta.", inputSchema: { type: "object", properties: { obra: { type: "string" }, solo_sin_respuesta: { type: "boolean" }, cantidad: { type: "number" } } } },
  reclamo: { name: "reclamo", description: "Detalle de un reclamo por número (ej 0021): qué pide, historial y respuestas.", inputSchema: { type: "object", properties: { num: { type: "string" } }, required: ["num"] } },
  responder_reclamo: { name: "responder_reclamo", description: "RESPONDE un reclamo de contratista por número y, si se pide, le cambia el estado (gestion = en gestión, resuelto, rechazado = no corresponde, abierto). El contratista lo ve en su app. " + CONF, inputSchema: { type: "object", properties: { num: { type: "string" }, respuesta: { type: "string" }, estado: { type: "string", enum: ["gestion", "resuelto", "rechazado", "abierto"] }, confirmado: { type: "boolean" } }, required: ["num"] } },
  cargar_avance: { name: "cargar_avance", description: "CARGA un avance de obra (texto, con sector opcional) en una obra: queda en Avances de Livella con fecha y autor. " + CONF, inputSchema: { type: "object", properties: { obra: { type: "string" }, texto: { type: "string" }, sector: { type: "string", description: "Ej: planta baja, losa, fachada" }, confirmado: { type: "boolean" } }, required: ["obra", "texto"] } },
  cargar_reclamo: { name: "cargar_reclamo", description: "CARGA un reclamo de contratista en una obra: le llega a la Jefatura y a la Dirección. Ej: 'cargame en jefatura del lote 246 un reclamo por falta de niveles de piso terminado'. " + CONF + " Tipos: material (falta material), definicion (falta definición, plano, documentación, niveles o medidas), retraso, adicional (trabajo extra), otro.", inputSchema: { type: "object", properties: { obra: { type: "string" }, contratista: { type: "string", description: "Solo Dirección: a nombre de qué contratista (por defecto V+V)" }, tipo: { type: "string", enum: ["material", "definicion", "retraso", "adicional", "otro"] }, que_pasa: { type: "string", description: "Título corto del reclamo" }, detalle: { type: "string" }, tarea: { type: "string" }, dias_retraso: { type: "number" }, monto: { type: "number", description: "Solo adicional, en pesos" }, confirmado: { type: "boolean" } }, required: ["obra", "que_pasa"] } },
  constancias: { name: "constancias", description: "Constancias de tarea no convencional / mayor tiempo de las obras de esta persona.", inputSchema: { type: "object", properties: { obra: { type: "string" } } } },
};
const TOOLS_ROL = {
  dir: ["mis_obras", "estado_obra", "reclamos", "reclamo", "responder_reclamo", "cargar_avance", "cargar_reclamo", "novedades", "buscar", "revision_planos"],
  jefe: ["mis_obras", "estado_obra", "reclamos", "reclamo", "responder_reclamo", "cargar_avance"],
  ct: ["mis_obras", "estado_obra", "reclamos", "reclamo", "cargar_reclamo"],
  est: ["mis_obras", "estado_obra"],
  aud: ["mis_obras", "estado_obra", "constancias"],
  prop: ["mis_obras", "estado_obra", "constancias"],
};
const T_NEXO = { revision_planos: { name: "revision_planos", description: "CAD Check: la última revisión de planos de una obra (documentación que falta, faltantes en los planos, inconsistencias, cómputo preliminar y pedido al estudio).", inputSchema: { type: "object", properties: { obra: { type: "string" } }, required: ["obra"] } }, novedades: { name: "novedades", description: "Lo último que pasó en todas las obras (registros, adicionales, actas, reclamos). Parámetro opcional dias.", inputSchema: { type: "object", properties: { dias: { type: "number" } } } }, buscar: { name: "buscar", description: "Busca una palabra en todos los datos de Livella.", inputSchema: { type: "object", properties: { texto: { type: "string" } }, required: ["texto"] } } };
function personalApp(me) {
  const tools = TOOLS_ROL[me.rol].map((n) => T[n] || T_NEXO[n]);
  const cartera = async () => { const O = JSON.parse(await correrNexo("obras", {})).obras || []; if (me.rol === "dir") return O; if (me.rol === "ct") { const d = await nx2({ op: "ct_mine", cred: me.cred }); const ids = new Set((d.obras || []).map((o) => o.id)); return O.filter((o) => ids.has(o.id)); } return O.filter((o) => (me.obras || []).includes(o.id)); };
  const unaObra = async (q) => { const O = await cartera(); const m = O.filter((o) => coincide(o.nombre, q)); if (!m.length) return { err: me.rol === "dir" ? `No encontré "${q}" entre tus obras: ${O.map((o) => o.nombre).join(", ") || "ninguna"}. Preguntale cuál es.` : "No tengo acceso a esa obra." }; const ex = m.find((o) => nrm(o.nombre) === nrm(q)); if (m.length > 1 && !ex) return { err: `"${q}" puede ser ${m.map((o) => o.nombre).join(" o ")}. Preguntale cuál.` }; return { o: ex || m[0] }; };
  const recDe = async (O) => { // reclamos visibles para esta persona
    if (me.rol === "ct") { const d = await nx2({ op: "ct_mine", cred: me.cred }); return (d.items || []).map((x) => ({ ...x, obraN: x.obraNombre })); }
    const L = await Promise.all(O.map(async (o) => { try { const d = await nx2({ op: "ct_list_obra", cred: me.cred, obra: o.id }); return (d.items || []).map((x) => ({ ...x, obra: o.id, obraN: o.nombre })); } catch (e) { return []; } }));
    return L.flat();
  };
  const corto = (x) => ({ num: x.num, fecha: fl(x.creado), obra: x.obraN, contratista: x.ctNombre, tipo: TIPO_R[x.tipo] || x.tipo, titulo: x.titulo, estado: x.estado, respondido: (x.hist || []).some((h) => h.por !== "ct"), ultima: corta(((x.hist || []).slice(-1)[0] || {}).tx || "", 200) });
  return {
    nombre: "Livella · " + ROL_N[me.rol], tools,
    async run(n, a) {
      if (!TOOLS_ROL[me.rol].includes(n)) throw new Error("Esta acción no está habilitada para " + ROL_N[me.rol]);
      if (n === "novedades" || n === "buscar" || n === "revision_planos") return correrNexo(n, a);
      if (n === "mis_obras") return JSON.stringify({ persona: me.nombre, rol: ROL_N[me.rol], obras: await cartera() });
      if (n === "estado_obra") {
        const { o, err } = await unaObra(a.obra); if (err) return err;
        if (me.rol === "dir") return correrNexo("obra", { nombre: o.nombre });
        const out = { obra: o };
        if (me.rol === "jefe" || me.rol === "ct") out.reclamos = (await recDe([o])).filter((x) => me.rol !== "ct" || x.obraN === o.nombre).sort((p, q) => (q.creado || 0) - (p.creado || 0)).slice(0, 10).map(corto);
        if (me.rol === "aud" || me.rol === "prop") out.constancias = (await recDe([o])).map(corto).slice(0, 10);
        return JSON.stringify(out);
      }
      if (n === "reclamos" || n === "constancias" || n === "reclamo") {
        let O = await cartera(); if (a.obra && n !== "reclamo") { const { o, err } = await unaObra(a.obra); if (err) return err; O = [o]; }
        let X = (await recDe(O)).sort((p, q) => (q.creado || 0) - (p.creado || 0));
        if (n === "reclamo") { const x = X.find((y) => String(Number(y.num)) === String(Number(a.num))); if (!x) return "No encontré el reclamo N° " + a.num + " en tus obras."; return JSON.stringify({ ...corto(x), pdf: pdfDe(x, x.obraN) || "sin PDF guardado todavía", detalle: corta(x.desc || "", 2000), tarea: x.tarea, dias_retraso: x.diasRetraso, historial: (x.hist || []).filter((h) => !h.interno).map((h) => `${fl(h.t)} ${h.nom || h.por}: ${h.tx || ""}${h.estado ? " [" + h.estado + "]" : ""}`) }); }
        if (n === "reclamos") X = X.filter((x) => x.tipo !== "noconv");
        if (a.solo_sin_respuesta) X = X.filter((x) => !(x.hist || []).some((h) => h.por !== "ct") && !/resuelto|cerrado/.test(x.estado || ""));
        return JSON.stringify({ cantidad: X.length, items: X.slice(0, Math.min(30, Number(a.cantidad) || 10)).map(corto) });
      }
      if (n === "responder_reclamo") {
        const O = await cartera(); const x = (await recDe(O)).find((y) => String(Number(y.num)) === String(Number(a.num)));
        if (!x) return "No encontré el reclamo N° " + a.num + " en tus obras.";
        const tx = String(a.respuesta || "").trim().slice(0, 2000), est = ["gestion", "resuelto", "rechazado", "abierto"].includes(a.estado) ? a.estado : "";
        if (!tx && !est) return "Falta la respuesta o el estado nuevo.";
        if (est === "rechazado" && !tx) return "Para marcarlo como que no corresponde hay que explicar por qué.";
        const EN = { gestion: "en gestión", resuelto: "resuelto", rechazado: "no corresponde", abierto: "reabierto" };
        const res = `Reclamo N° ${x.num} · ${x.obraN} · ${x.ctNombre}: ${x.titulo}${tx ? "\nRespuesta de " + ROL_N[me.rol] + ": " + tx : ""}${est ? "\nEstado nuevo: " + EN[est] : ""}`;
        if (!a.confirmado) return "TODAVÍA NO SE CARGÓ. Leele esto al usuario y preguntale si lo cargás (solo con un sí explícito volvé a llamar con confirmado=true y los mismos datos):\n" + res;
        await nx2({ op: "ct_cmt", cred: me.cred, obra: x.obra, id: x.id, txt: tx, estado: est || undefined });
        return `CARGADO ✓ Respuesta al reclamo N° ${x.num} (${x.obraN}). El contratista ya la ve en su app.`;
      }
      if (n === "cargar_avance") {
        return "Los avances ya no se cargan sueltos: salen solos del cierre de la Semana de obra en Livella (fotos y lo que se hizo). Decile al usuario que lo cargue en la pestaña Semana de obra.";
        const { o, err } = await unaObra(a.obra); if (err) return err;
        const tx = String(a.texto || "").trim().slice(0, 2000); if (!tx) return "Falta el texto del avance.";
        const sec = String(a.sector || "").trim().slice(0, 120);
        const res = `Avance en ${o.nombre}${sec ? " · " + sec : ""}: ${tx} · Autor: ${me.nombre}`;
        if (!a.confirmado) return "TODAVÍA NO SE CARGÓ. Leele esto al usuario y preguntale si lo cargás (solo con un sí explícito volvé a llamar con confirmado=true y los mismos datos):\n" + res;
        await nx2({ op: "av_add", cred: me.cred, obra: o.id, item: { txt: tx, sector: sec, autor: me.nombre + " (por Claude)", fotos: [] } });
        return `CARGADO ✓ Avance en ${o.nombre}. Ya está en Avances de Livella.`;
      }
      if (n === "cargar_reclamo") {
        if (me.rol === "dir") { const ct = await buscarCt(a.obra, a.contratista); return cargarReclamo(a, ct); }
        const { o, err } = await unaObra(a.obra); if (err) return err;
        return cargarReclamo(a, { cod: me.cred.codigo, nombre: me.nombre, obra: o.id, obraN: o.nombre });
      }
      throw new Error("Consulta desconocida");
    },
  };
}
/* ---------------- COTIZADOR BELFAST (Casa Pits) ---------------- */
const nfm = (v) => Math.round(Number(v) || 0).toLocaleString("es-AR");
async function obrasCotiz() { const v = await leer("belfast_cotiz_idx"); return ((v && v.data && v.data.obras) || []).filter((o) => o && o.id); }
async function docCotiz(obra) {
  const q = String(obra || "").toLowerCase().trim();
  if (q && !/pit/.test(q)) { // otra obra del cotizador (ej. Pantano)
    const o = (await obrasCotiz()).find((x) => String(x.nombre || "").toLowerCase().includes(q)); if (!o) throw new Error("No hay una obra con ese nombre en el cotizador");
    const w = await leer("belfast_cotiz_" + o.id); const T = w && w.data; if (!T || !Array.isArray(T.items)) throw new Error("Esa obra todavía no tiene presupuesto en la nube");
    T.__nube = true; T.nombre = T.nombre || o.nombre; T.__otra = true; return T;
  }
  const v = await leer("belfast_cotiz_pits"); let S = v && v.data; if (S) S.__nube = true;
  if (!S || !Array.isArray(S.items)) { // sin nube: lo que trae la app publicada
    const h = await (await fetch("https://nexoentorno.vercel.app/belfast-cotizador.html")).text(); const m = h.match(/const DATA=(\{.*?\});const REND=/s);
    const D = m ? JSON.parse(m[1]) : null; if (!D) throw new Error("El cotizador todavía no está en la nube");
    S = { nombre: "Casa Pits", ubic: "Lote 122 · Bº La Providencia", tc: D.tc, sup: D.med && D.med.sup && D.med.sup.cub, pct: { gg: 10, ben: 12, imp: 5, iva: 21 }, ivaOn: false, items: D.items };
  }
  return S;
}
function calcCotiz(S, alc) {
  const it = S.items.filter((i) => alc !== "B" || i.g).map((i) => ({ ...i, mt: (Number(i.q) || 0) * (Number(i.pm) || 0), mot: (Number(i.q) || 0) * (Number(i.pmo) || 0) }));
  const R = {}; it.forEach((i) => { (R[i.r] = R[i.r] || { mat: 0, mo: 0 }); R[i.r].mat += i.mt; R[i.r].mo += i.mot; });
  const p = S.pct || { gg: 10, ben: 12, imp: 5, iva: 21 }, mat = it.reduce((a, i) => a + i.mt, 0), mo = it.reduce((a, i) => a + i.mot, 0), dir = mat + mo;
  const gg = dir * p.gg / 100, ben = (dir + gg) * p.ben / 100, imp = dir * p.imp / 100, sub = dir + gg + ben + imp, iva = S.ivaOn ? sub * p.iva / 100 : 0;
  return { it, R, mat, mo, dir, sub, iva, tot: sub + iva };
}
async function obsCotiz() {
  const h = await (await fetch("https://nexoentorno.vercel.app/belfast-cotizador.html")).text(); const m = h.match(/const OBS=\[([\s\S]*?\])\];/);
  if (!m) return [];
  return [...m[1].matchAll(/\['(rojo|naranja|amarillo|verde)','((?:[^'\\]|\\.)*)','((?:[^'\\]|\\.)*)'\]/g)].map((x) => ({ nivel: x[1], titulo: x[2], detalle: x[3] }));
}
const COTIZADOR = {
  tools: [
    { name: "resumen", description: "Cotización de Casa Pits (Lote 122, Bº La Providencia) en el Cotizador Belfast: obra gruesa con instalaciones, durlock y pintura (materiales parciales); precio total, costo directo, materiales, mano de obra, $ y U$s por m², y total por rubro. Con «obra» da lo mismo de otra obra del cotizador (ej. Pantano), con su ficha y superficies, y lista las obras cargadas.", inputSchema: { type: "object", properties: { obra: { type: "string", description: "Nombre de la obra (ej. Pantano). Sin nombre: Casa Pits." } } } },
    { name: "items", description: "Ítems del presupuesto del cotizador (cantidad, unidad, precio de material y mano de obra, total, fuente y nota). Se puede filtrar por rubro o por texto.", inputSchema: { type: "object", properties: { texto: { type: "string", description: "Rubro o palabra (ej. hormigón, mampostería, 07 Pisos)" }, obra: { type: "string", description: "Nombre de la obra (ej. Pantano). Sin nombre: Casa Pits." } } } },
    { name: "check_interno", description: "Lo que no cierra o falta en la documentación de Casa Pits según el check que se hizo al cotizar (Claude + ChatGPT). Con «obra» da las observaciones de otra obra (ej. Pantano).", inputSchema: { type: "object", properties: { obra: { type: "string", description: "Nombre de la obra (ej. Pantano). Sin nombre: Casa Pits." } } } },
    { name: "cad_check", description: "Revisión de planos de Casa Pits en CAD Check: planos, observaciones, documentación que falta, cómputo y la comparación con el check interno.", inputSchema: { type: "object", properties: {} } },
  ],
  async run(n, a) {
    if (n === "check_interno") { if (a && a.obra && !/pit/i.test(a.obra)) { const T = await docCotiz(a.obra); const D = T.det || {}; return JSON.stringify({ obra: T.nombre, etapa: D.etapa || "", observaciones: (D.obs || []).map((x) => ({ nivel: x[0], titulo: x[1], detalle: x[2] })), como_se_calculo: D.calc || "" }); } return JSON.stringify({ observaciones: await obsCotiz() }); }
    if (n === "cad_check") {
      const txt = await correrNexo("revision_planos", { obra: "Casa pit" });
      const idx = (await leer("cad_idx")) || { items: [] }; const P = (idx.items || []).find((x) => /pit/i.test(x.nombre || "")); const v = P ? await leer("cad_" + P.id) : null;
      return JSON.stringify({ revision: txt, planos_cargados: v ? (v.docs || []).length : 0, comparacion_con_check_interno: v && v.ext ? { resumen: v.ext.resumen, internos: v.ext.internos, cantidades: v.ext.computo } : "Todavía no se compararon los dos checks" });
    }
    const S = await docCotiz(a && a.obra); const sup = Number(S.sup) || 1, tc = Number(S.tc) || 1;
    if (n === "resumen") {
      const op = (k) => { const C = calcCotiz(S, k); return { precio_total: "$ " + nfm(C.tot), por_m2: "$ " + nfm(C.tot / sup) + " · U$s " + nfm(C.tot / sup / tc), en_dolares: "U$s " + nfm(C.tot / tc), costo_directo: "$ " + nfm(C.dir), materiales: "$ " + nfm(C.mat), mano_de_obra: "$ " + nfm(C.mo), iva: S.ivaOn ? "incluido" : "sin IVA", rubros: Object.entries(C.R).map(([r, x]) => ({ rubro: r, total: "$ " + nfm(x.mat + x.mo) })) }; };
      const D = S.det || {}; const extra = S.__otra ? { etapa: D.etapa || "", plantas: D.plantas || "", superficies_del_legajo: ((D.sup || {}).filas || []).map((f) => f.join(" · ")), ficha: (D.ficha || []).map((f) => f[0] + ": " + f[1]), nota: "Cantidades y precios estimados por m² con el modelo de Casa Pits" } : {}; const obras = ["Casa Pits", ...(await obrasCotiz()).filter((o) => o.id !== "pits").map((o) => o.nombre)];
      return JSON.stringify({ obra: S.nombre, obras_en_el_cotizador: obras, ...extra, ubicacion: S.ubic, estudio: S.__otra ? (S.estudio || "") : "Leone Loray", superficie_m2: nfm(sup), dolar: "$ " + nfm(tc), porcentajes: S.pct, iva_incluido: !!S.ivaOn, guardado_en_nube: !!S.__nube, alcance: "Obra gruesa, instalaciones eléctrica, sanitaria y de gas, durlock y pintura, con materiales", cotizacion: op("B") });
    }
    if (n === "items") {
      const q = String(a.texto || "").toLowerCase(); const C = calcCotiz(S, "B");
      const L = C.it.filter((i) => !q || (i.r + " " + i.i + " " + (i.n || "")).toLowerCase().includes(q));
      return corta(JSON.stringify({ total: L.length, items: L.slice(0, 80).map((i) => ({ rubro: i.r, item: i.i, cantidad: nfm(i.q) + " " + i.u, material_unitario: "$ " + nfm(i.pm), mano_de_obra_unitaria: "$ " + nfm(i.pmo), total: "$ " + nfm(i.mt + i.mot), fuente: i.f, nota: i.n })) }), 60000);
    }
  },
};
const APPS = { barracas: { ...BARRACAS, nombre: "Barracas" }, finanzas: { ...FINANZAS, nombre: "Finanzas cliente" }, seguimiento: { ...SEGUIMIENTO, nombre: "Seguimiento V+V" }, contratistas: { ...CONTRATISTAS, nombre: "Contratistas" }, cotizador: { ...COTIZADOR, nombre: "Cotizador Belfast" } };
// para MiAsistente (api/asistente-apps.js): misma consulta, sin pasar por el protocolo MCP
export async function correrApp(app, name, args) {
  const A = APPS[app]; if (!A || !A.tools.some((t) => t.name === name)) throw new Error("Consulta desconocida");
  const sk = process.env.SUPABASE_SERVICE_KEY; H = { apikey: sk, Authorization: "Bearer " + sk, "Content-Type": "application/json" };
  return A.run(name, args || {});
}
export const CATALOGO = Object.fromEntries(Object.entries(APPS).map(([k, A]) => [k, A.tools.map((t) => ({ name: t.name, description: t.description, args: Object.keys((t.inputSchema && t.inputSchema.properties) || {}) }))]));
const ok = (id, result) => ({ jsonrpc: "2.0", id, result });
async function rpc(m, A, me) {
  const id = m.id ?? null;
  if (m.method === "initialize") return ok(id, { protocolVersion: (m.params && m.params.protocolVersion) || "2025-06-18", capabilities: { tools: { listChanged: false } }, serverInfo: { name: A.nombre, version: "1.0.0" }, instructions: me ? `Livella de V+V Construcciones (Argentina) para ${me.nombre} (${ROL_N[me.rol]}). Solo ve y hace lo de sus obras. Suele hablar manejando: contestá corto y hablado. Antes de cargar o responder algo, leéle siempre el resumen y esperá un sí explícito. Montos en pesos sin decimales con separador de miles.` : A === APPS.contratistas ? `Datos reales de la app Contratistas de Sebastián (V+V Construcciones, Argentina). Suele preguntar manejando: contestá corto y hablado, montos sin decimales con separador de miles. Lectura, salvo cargar_reclamo y responder_informe, que cargan en nombre del contratista solo después de leerle el resumen y recibir un sí explícito.` : `Datos reales de la app ${A.nombre} de Sebastián (V+V Construcciones, Argentina). Suele preguntar manejando: contestá corto y hablado, montos sin decimales con separador de miles. Solo lectura.` });
  if (m.method === "ping") return ok(id, {});
  if (m.method === "tools/list") return ok(id, { tools: A.tools });
  if (m.method === "tools/call") { const p = m.params || {}; try { if (!A.tools.some((t) => t.name === p.name)) throw new Error("Herramienta desconocida"); const tx = await A.run(p.name, p.arguments || {}, me); return ok(id, { content: [{ type: "text", text: tx || "Sin datos." }] }); } catch (e) { return ok(id, { content: [{ type: "text", text: "No se pudo: " + (e.message || "error") }], isError: true }); } }
  if (m.method === "resources/list") return ok(id, { resources: [] });
  if (m.method === "prompts/list") return ok(id, { prompts: [] });
  if (String(m.method || "").startsWith("notifications/")) return null;
  return { jsonrpc: "2.0", id, error: { code: -32601, message: "Método no soportado" } };
}
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*"); res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, Mcp-Session-Id, Mcp-Protocol-Version"); res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS, DELETE");
  if (req.method === "OPTIONS") { res.status(204).end(); return; }
  const app = String((req.query && req.query.app) || ""), k = String((req.query && req.query.k) || "");
  let A = APPS[app], me = null;
  if (app === "u") {
    const sk0 = process.env.SUPABASE_SERVICE_KEY; if (!sk0) { res.status(500).json({ error: "Falta SUPABASE_SERVICE_KEY" }); return; }
    H = { apikey: sk0, Authorization: "Bearer " + sk0, "Content-Type": "application/json" };
    me = await personal(k); if (me) A = personalApp(me);
    if (!me) { res.status(401).json({ error: "Link inválido o dado de baja" }); return; }
  } else {
    const h = crypto.createHash("sha256").update(app + ":" + k).digest("hex");
    if (!A || !k || !crypto.timingSafeEqual(Buffer.from(h), Buffer.from(HUELLAS[app]))) { res.status(401).json({ error: "Link inválido" }); return; }
  }
  if (req.method === "GET") { res.setHeader("Allow", "POST"); res.status(405).end(); return; }
  if (req.method === "DELETE") { res.status(200).end(); return; }
  if (req.method !== "POST") { res.status(405).end(); return; }
  const sk = process.env.SUPABASE_SERVICE_KEY; if (!sk) { res.status(500).json({ error: "Falta SUPABASE_SERVICE_KEY" }); return; }
  H = { apikey: sk, Authorization: "Bearer " + sk, "Content-Type": "application/json" };
  let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch { res.status(400).json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON inválido" } }); return; } }
  const lote = Array.isArray(b) ? b : [b]; const out = (await Promise.all(lote.map((m) => rpc(m, A, me)))).filter(Boolean);
  if (!out.length) { res.status(202).end(); return; }
  res.setHeader("Content-Type", "application/json"); res.status(200).json(Array.isArray(b) ? out : out[0]);
}
