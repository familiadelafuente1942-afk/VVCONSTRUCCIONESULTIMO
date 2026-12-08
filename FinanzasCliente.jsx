import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";

// Visor de fotos a pantalla completa (toque para cerrar)
function verFotoGrande(url) {
  const v = document.createElement("div");
  v.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.92);display:flex;align-items:center;justify-content:center;padding:14px;cursor:zoom-out";
  const i = document.createElement("img"); i.src = url; i.style.cssText = "max-width:100%;max-height:100%;object-fit:contain;border-radius:10px";
  const x = document.createElement("div"); x.textContent = "✕"; x.style.cssText = "position:absolute;top:calc(14px + env(safe-area-inset-top));right:18px;color:#fff;font-size:26px;font-family:sans-serif";
  v.appendChild(i); v.appendChild(x); v.onclick = () => v.remove(); document.body.appendChild(v);
}

// VERSION: v108 (Finanzas: FIX - el ajuste es por MANO DE OBRA, no por el indice general)

// V+V FINANZAS — Presupuesto simple (m² × precio) · Costo dividido en rubros (contratistas)
// 4 solapas: Presupuesto · Cert.Costo · Cert.Cliente · Resultado(PIN)
// Certificación por % de avance de cada rubro. Incidencia = costo del rubro / costo total.
// Redeterminación CAC por índices. Conformidad con firma dibujada. PDF con membrete.

const SUPA_URL = "https://bxhjgxzvayszfqwlwinq.supabase.co";
const SUPA_KEY = "sb_publishable_13lg1fm-zw7UHvCkVPdFFQ_07TSH4i5";
const SH = () => ({ "Content-Type": "application/json", "apikey": SUPA_KEY, "Authorization": "Bearer " + SUPA_KEY });
const storage = {
  set: async (key, value) => { try { localStorage.setItem(key, value); } catch { } try { await fetch(SUPA_URL + "/rest/v1/bco_storage", { method: "POST", headers: { ...SH(), "Prefer": "resolution=merge-duplicates" }, body: JSON.stringify({ key, value }) }); } catch { } return { value }; },
  get: async (key) => { try { const r = await fetch(SUPA_URL + "/rest/v1/bco_storage?key=eq." + encodeURIComponent(key) + "&select=value&limit=1", { method: "GET", headers: SH(), mode: "cors" }); if (r.ok) { const d = await r.json(); if (d && d.length > 0) return { value: d[0].value }; } } catch { } try { const v = localStorage.getItem(key); return v ? { value: v } : null; } catch { return null; } },
};
const uid = () => Math.random().toString(36).slice(2, 9);
async function subirArchivo(file) {
  try {
    const ext = (file.name.split(".").pop() || "bin").toLowerCase();
    const path = `finanzas/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
    const r = await fetch(`${SUPA_URL}/storage/v1/object/bco-media/${path}`, { method: "POST", headers: { apikey: SUPA_KEY, Authorization: "Bearer " + SUPA_KEY, "Content-Type": file.type || "application/octet-stream", "x-upsert": "true" }, body: file });
    if (r.ok) return `${SUPA_URL}/storage/v1/object/public/bco-media/${path}`;
  } catch { }
  return "";
}
const hoyISO = () => new Date().toISOString().slice(0, 10);
const fmtISO = (iso) => { if (!iso) return "—"; const [y, m, d] = String(iso).split("-"); return d && m && y ? `${d}/${m}/${y}` : iso; };
const num = (v) => { const n = Number(String(v == null ? "" : v).replace(/[^\d.-]/g, "")); return isNaN(n) ? 0 : n; };
const money = (n) => "$" + Math.round(n || 0).toLocaleString("es-AR");
const fmtMiles = (v) => { const s = String(v == null ? "" : v).replace(/\D/g, ""); return s ? Number(s).toLocaleString("es-AR") : ""; };
const numMoney = (v) => { const s = String(v == null ? "" : v).replace(/\./g, "").replace(/[^\d]/g, ""); return s ? Number(s) : 0; };
const diasEntre = (a, b) => Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 86400000);
/* Las obras se muestran siempre en orden cronológico: la que arrancó primero, arriba.
   Las que todavía no tienen fecha de inicio quedan al final, ordenadas por nombre. */
function ordenarObras(arr) {
  return [...(arr || [])].sort((a, b) => {
    const fa = a?.inicio || "", fb = b?.inicio || "";
    if (fa && fb) {
      if (fa !== fb) return fa < fb ? -1 : 1;
      return String(a?.nombre || "").localeCompare(String(b?.nombre || ""), "es");
    }
    if (fa && !fb) return -1;          // con fecha, antes que sin fecha
    if (!fa && fb) return 1;
    return String(a?.nombre || "").localeCompare(String(b?.nombre || ""), "es");
  });
}
const BRASS = "#B0894F";
const T_LIGHT = { navy: "#9A7238", accent: "#8A6326", al: "rgba(151,105,42,.11)", bg: "rgba(236,238,243,.62)", card: "rgba(255,255,255,.66)", border: "rgba(0,0,0,.08)", text: "#17181C", sub: "#4E525B", muted: "#6A6E77", ok: "#1F8A4C", warn: "#C8620F", rsm: 12, inpBg: "rgba(255,255,255,.7)", navBar: "rgba(244,245,250,.72)", dark: false, page: "#ECEEF3", hi: "rgba(255,255,255,.95)", sh: "rgba(40,40,70,.18)" };
const T_DARK = { navy: "#9A7238", accent: "#C79C55", al: "rgba(184,145,90,.15)", bg: "rgba(255,255,255,.045)", card: "rgba(255,255,255,.07)", border: "rgba(255,255,255,.10)", text: "#ECE8E1", sub: "#C9C4BB", muted: "#8F8B84", ok: "#3FA66B", warn: "#E5813A", rsm: 12, inpBg: "rgba(255,255,255,.07)", navBar: "rgba(18,19,23,.66)", dark: true, page: "#0D0E10", hi: "rgba(255,255,255,.30)", sh: "rgba(0,0,0,.5)" };
let T = T_LIGHT;
const buildInp = (t) => ({ width: "100%", background: t.inpBg, border: `1px solid ${t.border}`, borderRadius: 14, padding: "12px 13px", fontSize: 16, color: t.text, boxSizing: "border-box", marginTop: 6, outline: "none", fontVariantNumeric: "tabular-nums" });
const buildInpSm = (t) => ({ background: t.inpBg, border: `1px solid ${t.border}`, borderRadius: 12, padding: "10px 8px", fontSize: 15, color: t.text, boxSizing: "border-box", outline: "none" });
let inp = buildInp(T), inpSm = buildInpSm(T);
const FUENTES = [["", "Inter", "'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif"], ["sistema", "Sistema", "-apple-system,system-ui,'Segoe UI',Roboto,sans-serif"], ["serif", "Serif clásica", "'Iowan Old Style','Palatino Linotype',Palatino,Georgia,serif"], ["redonda", "Redondeada", "'SF Pro Rounded','Varela Round',ui-rounded,system-ui,sans-serif"], ["elegante", "Elegante", "'Optima','Avenir Next',Avenir,system-ui,sans-serif"], ["mono", "Mono", "'SF Mono','JetBrains Mono',ui-monospace,Menlo,monospace"]];
const FUENTE_UNICA = "'Playfair Display',Georgia,serif";
const fuenteDe = (cfg) => FUENTE_UNICA;
const FONDOS_DARK = [["", "Negro", "#0C0F14"], ["carbon", "Carbón", "linear-gradient(160deg,#141A22,#05070B)"], ["navy", "Navy", "linear-gradient(160deg,#0E1728,#06090F)"], ["vino", "Vino", "linear-gradient(160deg,#1C1016,#0A0608)"], ["bosque", "Bosque", "linear-gradient(160deg,#0E1613,#050807)"], ["violeta", "Violeta", "linear-gradient(160deg,#16121F,#08060C)"]];
let SHD = "inset 0 1px 0 rgba(255,255,255,.95), inset 0 0 0 .5px rgba(0,0,0,.08), 0 10px 22px -14px rgba(40,40,70,.18)";
let SHDsm = "inset 0 1px 0 rgba(255,255,255,.95), inset 0 0 0 .5px rgba(0,0,0,.08)";
function aplicarTema(t) { SHD = `inset 0 1px 0 ${t.hi}, inset 0 0 0 .5px ${t.border}, 0 10px 22px -14px ${t.sh}`; SHDsm = `inset 0 1px 0 ${t.hi}, inset 0 0 0 .5px ${t.border}`; }
const GEMA = "linear-gradient(160deg, #D4AA62 0%, #9A7238 100%)";
/* Las dos formas en que V+V toma una obra:
   · Obra completa  → incluye la estructura de hormigón.
   · Sin estructura → la estructura la hace otro; nosotros arrancamos en albañilería. */
/* Los % de arranque NO son inventados: salen de las obras que ya cargaste.
   Los de acá abajo son solo la red de seguridad para cuando la app está vacía
   y todavía no hay ninguna obra de la cual copiar. */
const RUBROS_COMPLETA = [
  ["Trabajos preliminares", 4],
  ["Movimiento de suelo", 4],
  ["Estructura", 30],
  ["Albañilería", 22],
  ["Revoques", 15],
  ["Contrapiso", 8],
  ["Carpeta", 6],
  ["Colocación", 11],
];
const RUBROS_SIN_EST = [
  ["Trabajos preliminares", 5.7],
  ["Movimiento de suelo", 5.7],
  ["Albañilería", 31.5],
  ["Revoques", 21.4],
  ["Contrapiso", 11.4],
  ["Carpeta", 8.6],
  ["Colocación", 15.7],
];
const PLANTILLAS_RUBROS = [
  { id: "completa", nombre: "Obra completa", desc: "Con estructura de hormigón", rubros: RUBROS_COMPLETA },
  { id: "sinest", nombre: "Sin estructura", desc: "La estructura la hace otro", rubros: RUBROS_SIN_EST },
];
const RUBROS_DEF = RUBROS_COMPLETA.map(([n]) => n);   // solo los nombres, como antes

/* LA BASE SON TUS OBRAS.
   Para cada tipo (completa / sin estructura) busca entre las obras que ya cargaste
   y toma sus rubros con sus %. Prioriza la que hayas fijado como plantilla (★);
   si no fijaste ninguna, usa la última que cargaste de ese tipo.
   Solo si no hay ninguna obra de ese tipo cae en la lista de fábrica. */
function baseDe(data, tipoId) {
  const todas = (data && data.obras) || [];
  const delTipo = todas.filter(o => {
    const rs = o && o.rubros;
    if (!rs || !rs.length) return false;
    if (!rs.some(r => num(r.pct) > 0)) return false;          // sin % cargados no sirve de base
    return (o.tipoRubros || plantillaDe(rs)) === tipoId;
  });
  const fijada = delTipo.find(o => o.esPlantilla);
  const elegida = fijada || delTipo[delTipo.length - 1];       // la última que cargaste
  if (elegida) {
    return {
      rubros: (elegida.rubros || []).map(r => [String(r.nombre || "").trim(), num(r.pct)]),
      origen: elegida.nombre,
    };
  }
  const tpl = PLANTILLAS_RUBROS.find(p => p.id === tipoId) || PLANTILLAS_RUBROS[0];
  return { rubros: tpl.rubros, origen: "" };
}

/* Arma los rubros de una plantilla CONSERVANDO el id y el % de los que ya existían.
   Es importante: los certificados apuntan al ID del rubro. Si generara ids nuevos,
   los certificados ya emitidos perderían el vínculo y se romperían las cantidades. */
function rubrosDePlantilla(tplId, rubrosActuales, usarPctDeBase, data) {
  const { rubros: base } = baseDe(data, tplId);
  const previos = rubrosActuales || [];
  return base.map(([nom, pctBase]) => {
    const ya = previos.find(r => String(r.nombre || "").trim().toLowerCase() === nom.toLowerCase());
    // Si todavía no tocaste ningún %, uso los de tu obra base.
    // Si ya los editaste, respeto lo tuyo; los rubros nuevos entran con el % de la base.
    if (ya) return usarPctDeBase ? { ...ya, nombre: nom, pct: String(pctBase) } : { ...ya, nombre: nom };
    return { id: uid(), nombre: nom, pct: String(pctBase) };
  });
}

/* Qué plantilla se parece más a los rubros que tiene una obra */
const sinTildes = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

// Normaliza un nombre de obra para comparar "Los puentes 132" contra "Puentes 132",
// o "Saenz Peña lote 01" contra "Saenz peña 01": saca tildes/mayúsculas y palabras
// de relleno ("los","la","el","lote") que suelen variar entre la app y las planillas.
const normObra = (x) => sinTildes(x).replace(/\b(los|la|el|lote)\b/g, "").replace(/\s+/g, " ").trim();

/* Adivina el tipo mirando los rubros. Es solo la PRIMERA suposición: el tipo real
   lo fijás vos en la tarjeta de la obra y queda guardado (o.tipoRubros).
   Tolerante a propósito: sirve aunque el rubro se llame "Estructura de hormigón".
   Si la estructura está en 0%, la obra NO la incluye → sin estructura. */
function plantillaDe(rubros) {
  const est = (rubros || []).find(r => sinTildes(r && r.nombre).includes("estructura"));
  if (!est) return "sinest";
  return num(est.pct) > 0 ? "completa" : "sinest";
}
const CAT_GASTO = ["Viáticos", "Combustible", "Fletes", "Comida en obra", "Herramientas", "Alquiler equipos", "Operación de obra", "Otro"];
const IMPREV_CATS = ["Seguro personal", "Multa de obra", "Multa de tránsito", "Otro imprevisto"];
const FONDOS = [
  ["", "Claro", "#F5F5F7"],
  ["perla", "Perla", "linear-gradient(160deg,#FFFFFF,#E7E9EE)"],
  ["calido", "Cálido", "linear-gradient(160deg,#F6E8D2,#E7CFA6)"],
  ["arena", "Arena", "linear-gradient(160deg,#EDE1CB,#D6C29E)"],
  ["durazno", "Durazno", "linear-gradient(160deg,#F9E2D0,#F0C3A5)"],
  ["rosa", "Rosa", "linear-gradient(160deg,#F6E0E8,#E9BFCE)"],
  ["lavanda", "Lavanda", "linear-gradient(160deg,#E8E2F4,#CDC0E6)"],
  ["azul", "Azul", "linear-gradient(160deg,#DCE8F6,#B4CEEC)"],
  ["cielo", "Cielo", "linear-gradient(160deg,#D6EAF3,#AED4E6)"],
  ["menta", "Menta", "linear-gradient(160deg,#D8EFE4,#AEDCC7)"],
  ["salvia", "Salvia", "linear-gradient(160deg,#DFEAE0,#C0D6C6)"],
  ["grafito", "Grafito", "linear-gradient(160deg,#E1E4EA,#C2C8D2)"],
  ["navy", "Navy suave", "linear-gradient(160deg,#DDE3EE,#AAB6CC)"],
  ["dorado", "Dorado", "linear-gradient(160deg,#F3EAD3,#DEC58A)"],
];
function fondoDe(cfg) { const dark = cfg?.modo === "oscuro"; const amb = dark ? "radial-gradient(50% 32% at 15% 58%,rgba(201,162,75,.20),transparent 70%),radial-gradient(45% 30% at 88% 42%,rgba(91,128,200,.20),transparent 70%),radial-gradient(40% 26% at 60% 92%,rgba(201,162,75,.14),transparent 70%),radial-gradient(120% 46% at 92% -4%,rgba(184,145,90,.16),transparent 62%),radial-gradient(90% 40% at 0% 38%,rgba(70,110,190,.12),transparent 70%),#0D0E10" : "radial-gradient(50% 32% at 15% 58%,rgba(201,162,75,.20),transparent 70%),radial-gradient(45% 30% at 88% 42%,rgba(91,128,200,.20),transparent 70%),radial-gradient(40% 26% at 60% 92%,rgba(201,162,75,.14),transparent 70%),radial-gradient(120% 46% at 92% -4%,rgba(184,145,90,.22),transparent 62%),radial-gradient(90% 40% at 0% 38%,rgba(110,150,225,.2),transparent 70%),#ECEEF3"; if (cfg?.fondoUrl) { const ov = dark ? "rgba(12,13,16,.82)" : "rgba(236,238,243,.82)"; return `linear-gradient(${ov},${ov}), url("${cfg.fondoUrl}") center/cover fixed no-repeat`; } return amb; }
const esImprev = (cat) => IMPREV_CATS.includes(cat);
function logH(d, accion) { const h = d.historial || []; return { ...d, historial: [...h, { id: Math.random().toString(36).slice(2, 9), accion, t: new Date().toLocaleString("es-AR"), ts: Date.now() }].slice(-250) }; }
const mesDe = (iso) => String(iso || "").slice(0, 7);
const mesLabel = (m) => { if (!m) return "—"; const [y, mm] = m.split("-"); const N = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"]; return `${N[Number(mm) - 1] || mm}/${y.slice(2)}`; };
function cacMes(mes, cac) { const p = (cac || {})[mes]; if (p == null || String(p).trim() === "") return { rate: 0, provisorio: true }; return { rate: num(p) / 100, provisorio: false }; }
function addMonthYM(ym, n) { const [y, m] = String(ym).split("-").map(Number); const d = new Date(y, (m - 1) + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; }

// ============ AJUSTE POR INFLACIÓN SOBRE SALDO PENDIENTE ============
// Redeterminación mensual, encadenada: Saldo_final = (Saldo_inicial − Cobro_del_cliente_del_mes) × (1 + IPC_del_mes)
// Mes cero = obra.mesBase. Se aplica SOLO sobre el saldo pendiente de cobrar al cliente
// (nunca sobre lo ya cobrado, ni sobre pagos a subcontratistas: esos son a precio cerrado).
// Necesita movimientos tipo "cobro" cargados con fecha en la obra; si no hay, no puede calcularse solo.
function ajusteInflacionSaldo(obra, movimientos, cacMensual, obrasTodas) {
  const hcManual = (obra?.histCobrado != null && obra.histCobrado !== "") ? numMoney(obra.histCobrado) : null;
  const mesBase = obra?.mesBase || mesDe(obra?.inicio || hoyISO());
  const hoyMes = mesDe(hoyISO());
  let cobrosObra = (movimientos || []).filter(m => m.tipo === "cobro" && m.obraId === obra?.id);
  // Respaldo: si por id no aparece nada (datos viejos/desincronizados), probamos por nombre.
  if (!cobrosObra.length && obra?.nombre && obrasTodas && obrasTodas.length) {
    cobrosObra = (movimientos || []).filter(m => { if (m.tipo !== "cobro") return false; const oo = obrasTodas.find(y => y.id === m.obraId); return oo && oo.nombre === obra.nombre; });
  }
  if (!cobrosObra.length) {
    // Sin movimientos con fecha para calcular el ajuste mes a mes — si hay un "Cobrado" a
    // mano, lo devolvemos igual (sin ajuste, porque no hay de dónde calcularlo).
    if (hcManual != null) return { ajuste: 0, saldo: presupCliente(obra) - hcManual, cobrado: hcManual, sinDatos: false, mesesSinIPC: 0, meses: 0, detalle: [], manual: true, sinAjuste: true };
    return { ajuste: 0, saldo: presupCliente(obra), cobrado: 0, sinDatos: true, mesesSinIPC: 0, meses: 0, detalle: [] };
  }
  const ultimoMesCobro = cobrosObra.reduce((mx, m) => (mesDe(m.fecha) > mx ? mesDe(m.fecha) : mx), mesBase);
  const mesTope = ultimoMesCobro > hoyMes ? ultimoMesCobro : hoyMes;
  let saldo = presupCliente(obra), ajusteAcum = 0, cobradoAcum = 0, mesesSinIPC = 0, nMeses = 0;
  let ym = mesBase, guard = 0;
  const detalle = [];
  while (ym <= mesTope && guard++ < 240) {
    const cobroMes = cobrosObra.filter(m => mesDe(m.fecha) === ym).reduce((s, m) => s + num(m.monto), 0);
    const ipcRaw = (cacMensual || {})[ym];
    const hayIPC = ipcRaw != null && String(ipcRaw).trim() !== "";
    const ipc = hayIPC ? num(ipcRaw) / 100 : 0;
    if (!hayIPC) mesesSinIPC++;
    const saldoAntes = saldo;
    const base = saldo - cobroMes;
    const ajusteMes = base * ipc;
    saldo = base + ajusteMes;
    detalle.push({ mes: ym, saldoAntes: Math.round(saldoAntes), cobroMes: Math.round(cobroMes), ipcPct: hayIPC ? num(ipcRaw) : null, base: Math.round(base), ajusteMes: Math.round(ajusteMes), saldoDespues: Math.round(saldo) });
    ajusteAcum += ajusteMes; cobradoAcum += cobroMes; nMeses++;
    ym = addMonthYM(ym, 1);
  }
  return { ajuste: Math.round(ajusteAcum), saldo: Math.round(hcManual != null ? (presupCliente(obra) - hcManual - ajusteAcum) : saldo), cobrado: hcManual != null ? hcManual : cobradoAcum, sinDatos: false, mesesSinIPC, meses: nMeses, detalle, manual: hcManual != null };
}

// ============ IMPORTAR PLANILLA (.xlsx) DE COBROS + IPC ============
// Lee las hojas "Inflación" (fecha, % IPC) y "Cobros y Pagos" (una fila por semana,
// bloques de columnas Cobro/Pago por obra) y devuelve los datos listos para cargar
// como movimientos + cacMensual. No escribe nada solo; el llamador decide qué guardar.
// (usa cargarXLSX(), definida más abajo, para traer la librería SheetJS por CDN)
function parsePlanillaRedet(XLSX, ab, fechaMinima) {
  const wb = XLSX.read(ab, { type: "array", cellDates: true });
  const ymOf = (d) => { const dt = (d instanceof Date) ? d : new Date(d); if (isNaN(dt)) return null; return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`; };
  const isoOf = (d) => { const dt = (d instanceof Date) ? d : new Date(d); if (isNaN(dt)) return null; return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`; };

  const ipc = {};
  const hojaInfl = wb.SheetNames.find(n => /inflac/i.test(n));
  if (hojaInfl) {
    const ws = wb.Sheets[hojaInfl];
    const range = XLSX.utils.decode_range(ws["!ref"] || "A1");
    for (let r = range.s.r; r <= range.e.r; r++) {
      const cA = ws[XLSX.utils.encode_cell({ r, c: 0 })];
      const cB = ws[XLSX.utils.encode_cell({ r, c: 1 })];
      if (cA && cA.v instanceof Date && cB && typeof cB.v === "number") {
        const ym = ymOf(cA.v);
        if (ym) ipc[ym] = Math.round(cB.v * 100 * 1000) / 1000; // guardado como %, ej 2.9
      }
    }
  }

  const obras = {};
  const hojaCob = wb.SheetNames.find(n => /cobro/i.test(n)) || wb.SheetNames.find(n => /pago/i.test(n));
  if (hojaCob) {
    const ws = wb.Sheets[hojaCob];
    const range = XLSX.utils.decode_range(ws["!ref"] || "A1");
    let headerRow = -1, colFecha = -1;
    const bloques = [];
    for (let r = range.s.r; r <= range.e.r; r++) {
      let tieneCobro = false;
      for (let c = range.s.c; c <= range.e.c; c++) {
        const cell = ws[XLSX.utils.encode_cell({ r, c })];
        const v = cell ? String(cell.v || "").trim().toLowerCase() : "";
        if (v === "fecha") colFecha = c;
        if (v === "cobro") {
          tieneCobro = true;
          // Antes se asumía que la columna siguiente a "Cobro" siempre era "Pago" (colPago: c+1),
          // pero hay planillas (como la de Belfast) que solo tienen columna "Cobro" por obra.
          // Ahora solo se toma como columna de Pago si esa celda dice literalmente "pago";
          // si no, esta obra no tiene Pago y no se lee nada de la columna de al lado (que en
          // realidad es el "Cobro" de la obra siguiente).
          const cellNext = ws[XLSX.utils.encode_cell({ r, c: c + 1 })];
          const vNext = cellNext ? String(cellNext.v || "").trim().toLowerCase() : "";
          const colPago = vNext === "pago" ? c + 1 : -1;
          bloques.push({ colCobro: c, colPago, rowNombre: r - 1 });
        }
      }
      if (tieneCobro) { headerRow = r; break; }
    }
    if (headerRow >= 0 && colFecha >= 0 && bloques.length) {
      bloques.forEach(b => {
        const cNom = ws[XLSX.utils.encode_cell({ r: b.rowNombre, c: b.colCobro })];
        const nombre = cNom ? String(cNom.v || "").trim() : "";
        if (!nombre) return;
        const filas = [];
        for (let r = headerRow + 1; r <= range.e.r; r++) {
          const cF = ws[XLSX.utils.encode_cell({ r, c: colFecha })];
          if (!cF || !(cF.v instanceof Date)) continue;
          const fechaIso = isoOf(cF.v);
          if (fechaMinima && fechaIso && fechaIso < fechaMinima) continue;
          const cC = ws[XLSX.utils.encode_cell({ r, c: b.colCobro })];
          const cP = b.colPago >= 0 ? ws[XLSX.utils.encode_cell({ r, c: b.colPago })] : null;
          const cobro = cC && typeof cC.v === "number" ? cC.v : 0;
          const pago = cP && typeof cP.v === "number" ? cP.v : 0;
          if (cobro > 0 || pago > 0) filas.push({ fecha: fechaIso, cobro, pago });
        }
        obras[nombre] = filas;
      });
    }
  }
  return { ipc, obras };
}

// ============ ÍNDICE ACUMULADO (mismo criterio para cotizador y tabla de precios) ============
// factor en el mes base = 1. Cada mes siguiente: factor *= (1 + IPC completo de ese mes).
function indiceAcumulado(mesBase, mesHasta, cacMensual) {
  const meses = [];
  let factor = 1, ym = mesBase, guard = 0;
  const tope = mesHasta < mesBase ? mesBase : mesHasta;
  while (ym <= tope && guard++ < 240) {
    if (ym === mesBase) { meses.push({ mes: ym, rate: 0, provisorio: false, factor: 1 }); }
    else { const r = cacMes(ym, cacMensual); factor *= (1 + r.rate); meses.push({ mes: ym, rate: r.rate, provisorio: r.provisorio, factor }); }
    ym = addMonthYM(ym, 1);
  }
  return { factor, meses };
}
function nomMesCorto(mm) { if (!mm) return ""; const [y, m] = String(mm).split("-"); return ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"][+m - 1] + " " + y.slice(2); }

// ============ TABLA DE PRECIOS DE REFERENCIA ============
// Precio base a un mes dado + índice de la Cámara acumulado = precio de referencia a cualquier
// mes posterior. Sirve para que "Presupuesto" traiga el precio ya actualizado a la fecha del presupuesto.
function TablaPreciosTab({ data, save }) {
  const cac = data.cacMensual || {};
  const pb = data.precioBase || {};
  const hoyMes = mesDe(hoyISO());
  const [form, setForm] = useState({ valor: pb.valor ? fmtMiles(pb.valor) : "409.000", mes: pb.mes || "2025-11" });
  useEffect(() => { setForm({ valor: pb.valor ? fmtMiles(pb.valor) : "409.000", mes: pb.mes || "2025-11" }); }, [data.precioBase]);
  const guardarBase = () => save({ ...data, precioBase: { valor: numMoney(form.valor), mes: form.mes } });
  const setIndice = (mes, valor) => {
    const next = { ...(data.cacMensual || {}) };
    const v = String(valor).trim();
    if (v === "") delete next[mes]; else next[mes] = num(v.replace(",", "."));
    save({ ...data, cacMensual: next });
  };

  const [importando, setImportando] = useState(false);
  const fileImportRef = useRef(null);
  async function importarPlanilla(e) {
    const file = e.target.files && e.target.files[0]; e.target.value = "";
    if (!file) return;
    setImportando(true);
    try {
      const XLSX = await cargarXLSX();
      const ab = await file.arrayBuffer();
      // Solo se importan cobros/pagos con fecha desde el 2026-09-04 en adelante (lo anterior
      // ya está cargado en la app). El IPC mensual se importa completo, sin filtrar por fecha.
      const FECHA_MINIMA_IMPORT = "2026-09-04";
      const { ipc, obras: obrasXls } = parsePlanillaRedet(XLSX, ab, FECHA_MINIMA_IMPORT);
      const nMesesIpc = Object.keys(ipc).length;
      const nombresXls = Object.keys(obrasXls);
      if (!nMesesIpc && !nombresXls.length) { alert("No pude encontrar la hoja \"Inflación\" ni \"Cobros y Pagos\" en ese archivo."); setImportando(false); return; }
      const obrasApp = data.obras || [];
      const matches = nombresXls.map(nom => ({ nom, obra: obrasApp.find(o => normObra(o.nombre) === normObra(nom)) }));
      const sinMatch = matches.filter(m => !m.obra).map(m => m.nom);
      const nFilas = matches.reduce((a, m) => a + (m.obra ? (obrasXls[m.nom] || []).length : 0), 0);
      const detalle = `Encontré en la planilla:\n· ${nMesesIpc} mes(es) de IPC\n· ${matches.filter(m => m.obra).length} obra(s) que coinciden con las tuyas (${nFilas} filas de cobro/pago desde el ${FECHA_MINIMA_IMPORT})` +
        (sinMatch.length ? `\n\nNO encontré en tu app estas obras de la planilla (no se importan): ${sinMatch.join(", ")}` : "") +
        `\n\n¿Importar?`;
      if (!window.confirm(detalle)) { setImportando(false); return; }

      const cacNext = { ...(data.cacMensual || {}), ...ipc };
      const movsPrev = data.movimientos || [];
      const existentes = new Set(movsPrev.map(m => m.impId).filter(Boolean));
      const nuevos = [];
      matches.forEach(m => {
        if (!m.obra) return;
        (obrasXls[m.nom] || []).forEach(fila => {
          [["cobro", fila.cobro], ["pago", fila.pago]].forEach(([tipo, monto]) => {
            if (!monto) return;
            const impId = `imp_${m.obra.id}_${fila.fecha}_${tipo}_${monto}`;
            if (existentes.has(impId)) return;
            existentes.add(impId);
            nuevos.push({ id: uid() + Math.random().toString(36).slice(2, 6), obraId: m.obra.id, monto, fecha: fila.fecha, nota: "Importado de planilla", ts: Date.now(), tipo, impId });
          });
        });
      });
      save(logH({ ...data, cacMensual: cacNext, movimientos: [...movsPrev, ...nuevos] }, `Importó planilla: ${nMesesIpc} mes(es) IPC, ${nuevos.length} movimiento(s)`));
      alert(`✓ Importado.\n· IPC: ${nMesesIpc} mes(es)\n· Movimientos nuevos: ${nuevos.length}${nuevos.length < nFilas ? ` (${nFilas - nuevos.length} ya estaban cargados, no se duplicaron)` : ""}`);
    } catch (err) { alert(err.message || "No se pudo leer el archivo."); }
    setImportando(false);
  }

  const mesBase = pb.mes || "2025-11";
  const valorBase = numMoney(pb.valor != null ? pb.valor : 409000);
  const mesHasta = (pb.hasta && pb.hasta > hoyMes) ? pb.hasta : hoyMes;
  const mesDesde = (pb.desde && pb.desde < mesBase) ? pb.desde : mesBase;
  const { factor: factorHoy } = indiceAcumulado(mesBase, hoyMes, cac);
  const { meses: mesesRaw } = indiceAcumulado(mesDesde, mesHasta, cac);
  const factorEnBase = (mesesRaw.find(m => m.mes === mesBase) || {}).factor || 1;
  const meses = mesesRaw.map(m => ({ ...m, precio: valorBase * m.factor / factorEnBase }));
  const precioHoy = valorBase * factorHoy;
  const faltan = meses.filter(m => m.provisorio && m.mes <= hoyMes).length;
  const agregarMes = () => save({ ...data, precioBase: { ...pb, hasta: addMonthYM(mesHasta, 1) } });
  const quitarMes = () => save({ ...data, precioBase: { ...pb, hasta: addMonthYM(mesHasta, -1) } });
  const agregarMesAntes = () => save({ ...data, precioBase: { ...pb, desde: addMonthYM(mesDesde, -1) } });
  const quitarMesAntes = () => save({ ...data, precioBase: { ...pb, desde: addMonthYM(mesDesde, 1) } });
  const inp2 = { background: T.card, border: `1px solid ${T.border}`, borderRadius: 9, padding: "12px", fontSize: 16, color: T.text, width: "100%", boxSizing: "border-box" };
  const lb = { fontSize: 10.5, color: T.sub, fontWeight: 700, display: "block", marginBottom: 4 };

  return <div style={{ padding: "14px 16px 40px" }}>
    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 12, padding: 13, marginBottom: 12 }}>
      <div style={{ fontSize: 11, fontWeight: 800, color: T.sub, textTransform: "uppercase", marginBottom: 4 }}>Importar planilla (.xlsx)</div>
      <div style={{ fontSize: 10.5, color: T.muted, marginBottom: 10, lineHeight: 1.4 }}>Si venís cargando cobros e IPC en Excel, subí el archivo acá y te carga el IPC mensual y los cobros/pagos por obra en Gastos, todo de una.</div>
      <input ref={fileImportRef} type="file" accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={importando} onChange={importarPlanilla} style={{ display: "none" }} />
      <button onClick={() => fileImportRef.current && fileImportRef.current.click()} disabled={importando} style={{ width: "100%", background: importando ? T.al : T.navy, color: importando ? T.sub : "#fff", border: `1px solid ${BRASS}`, borderRadius: 10, padding: "12px", fontSize: 12.5, fontWeight: 700, cursor: importando ? "default" : "pointer" }}>{importando ? "Leyendo…" : "＋ Elegir archivo Excel"}</button>
    </div>

    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 12, padding: 13, marginBottom: 12 }}>
      <div style={{ fontSize: 11, fontWeight: 800, color: T.sub, textTransform: "uppercase", marginBottom: 4 }}>Valor base</div>
      <div style={{ fontSize: 10.5, color: T.muted, marginBottom: 10, lineHeight: 1.4 }}>El valor que sabías que era correcto en un mes determinado. Desde ahí, la tabla lo va actualizando sola con el IPC que cargues abajo, mes a mes, hasta hoy.</div>
      <div style={{ display: "flex", gap: 10 }}>
        <div style={{ flex: 1 }}><label style={lb}>Valor $/m²</label><input value={form.valor} onChange={e => setForm({ ...form, valor: fmtMiles(e.target.value) })} inputMode="numeric" style={inp2} /></div>
        <div style={{ flex: 1 }}><label style={lb}>Mes de ese valor</label><input type="month" value={form.mes} onChange={e => setForm({ ...form, mes: e.target.value })} style={inp2} /></div>
      </div>
      <button onClick={guardarBase} style={{ marginTop: 10, width: "100%", background: T.navy, color: "#fff", border: `1px solid ${BRASS}`, borderRadius: 9, padding: "11px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>Guardar valor base</button>
    </div>

    <div style={{ background: GEMA, color: "#fff", borderRadius: 16, padding: 18, marginBottom: 12, textAlign: "center", boxShadow: SHD }}>
      <div style={{ fontSize: 10, opacity: .7, textTransform: "uppercase", letterSpacing: "0.08em" }}>Valor hoy ({nomMesCorto(hoyMes)})</div>
      <div style={{ fontSize: 26, fontWeight: 800, marginTop: 4 }}>{money(precioHoy)}</div>
      <div style={{ fontSize: 11, opacity: .75, marginTop: 4 }}>Base {money(valorBase)} en {nomMesCorto(mesBase)} · acumulado {(factorHoy * 100 - 100).toFixed(2)}%</div>
      {faltan > 0 && <div style={{ fontSize: 10.5, color: "#FCA5A5", marginTop: 6 }}>⚠ Faltan {faltan} mes(es) de IPC — valor incompleto</div>}
    </div>

    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 12, padding: 13 }}>
      <div style={{ fontSize: 11, fontWeight: 800, color: T.sub, textTransform: "uppercase", marginBottom: 4 }}>Mes a mes</div>
      <div style={{ fontSize: 10.5, color: T.muted, marginBottom: 10, lineHeight: 1.4 }}>Cargá acá el % de la Cámara de cada mes cuando salga. Este es el único lugar de la app donde se carga — todo lo demás (obras nuevas, certificados) lo toma de acá solo. Podés agregar meses futuros para dejarlos cargados de antemano.</div>
      {meses.map(m => (<div key={m.mes} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 0", borderBottom: `1px solid ${T.border}` }}>
        <span style={{ fontSize: 12.5, color: m.mes > hoyMes ? T.muted : T.sub, width: 54 }}>{nomMesCorto(m.mes)}{m.mes === mesBase ? " ·base" : ""}</span>
        {m.mes === mesBase
          ? <span style={{ fontSize: 11, color: T.muted, width: 84, textAlign: "center" }}>—</span>
          : <input key={m.mes + ":" + (cac[m.mes] ?? "")} defaultValue={cac[m.mes] != null ? cac[m.mes] : ""} onBlur={e => setIndice(m.mes, e.target.value)} inputMode="decimal" placeholder="% CAC"
              style={{ width: 84, background: m.provisorio ? "rgba(240,165,0,.10)" : T.bg, border: `1px solid ${m.provisorio ? "rgba(240,165,0,.5)" : T.border}`, borderRadius: 7, padding: "6px 4px", fontSize: 13, color: T.text, textAlign: "center", boxSizing: "border-box" }} />}
        <b style={{ fontSize: 13, color: m.mes > hoyMes ? T.muted : T.text }}>{money(m.precio)}</b>
      </div>))}
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        {meses.length > 1 && mesDesde < mesBase && <button onClick={quitarMesAntes} style={{ flex: 1, background: "none", border: `1px solid ${T.border}`, color: T.muted, borderRadius: 9, padding: "10px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>− Quitar {nomMesCorto(mesDesde)}</button>}
        <button onClick={agregarMesAntes} style={{ flex: 1, background: "none", border: `1px dashed ${T.border}`, color: T.sub, borderRadius: 9, padding: "10px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>＋ Agregar {nomMesCorto(addMonthYM(mesDesde, -1))} (antes)</button>
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
        {meses.length > 1 && mesHasta > hoyMes && <button onClick={quitarMes} style={{ flex: 1, background: "none", border: `1px solid ${T.border}`, color: T.muted, borderRadius: 9, padding: "10px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>− Quitar {nomMesCorto(mesHasta)}</button>}
        <button onClick={agregarMes} style={{ flex: 1, background: "none", border: `1px dashed ${BRASS}`, color: BRASS, borderRadius: 9, padding: "10px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>＋ Agregar {nomMesCorto(addMonthYM(mesHasta, 1))}</button>
      </div>
    </div>
  </div>;
}

function redetReplay(cert, obra, certsDeObra, cac) {
  const sorted = (certsDeObra || []).some(c => c.id === cert.id) ? [...(certsDeObra || [])] : [...(certsDeObra || []), cert];
  sorted.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.ts || 0) - (b.ts || 0)));
  let saldo = presupCliente(obra), mesRef = obra?.mesBase || mesDe(sorted[0]?.fecha), prevAcum = 0;
  let out = { ajuste: 0, provisorio: false, rate: 0, factor: 1, saldoBase: saldo };
  for (const cc of sorted) {
    const acum = clienteAcumDe(cc.cantidades, obra);
    const bruto = Math.max(0, acum - prevAcum);
    prevAcum = acum;
    const mesCC = mesDe(cc.fecha);
    // CAC del mismo mes que se está cerrando (como tu planilla de Mayling: "CAC M.O. Julio 0%" si todavía
    // no salió, provisorio hasta que lo cargues). Sin atraso de un mes.
    const { factor, meses } = indiceAcumulado(mesRef, mesCC, cac);
    const provisorio = meses.some(m => m.provisorio);
    const saldoBase = saldo;                    // lo que quedaba pendiente antes de este certificado
    const base = saldoBase - bruto;              // pendiente después de restar lo que se certifica ahora
    const manual = cc.ajusteManual != null && cc.ajusteManual !== "";   // ajuste CAC fijado a mano (0 = sin ajuste)
    const ajuste = manual ? num(cc.ajusteManual) : base * (factor - 1);
    saldo = base + ajuste;                       // saldo que le queda al PRÓXIMO certificado
    mesRef = mesCC;
    if (cc.id === cert.id) { out = { ajuste, provisorio: manual ? false : provisorio, rate: factor - 1, factor, saldoBase, manual }; break; }
  }
  return out;
}

const lastWrite = { t: 0 };
function useFinanzas() {
  const [data, setData] = useState(() => { try { const l = localStorage.getItem("vv_finanzas"); return l ? JSON.parse(l) : { obras: [], certs: [], indices: {} }; } catch { return { obras: [], certs: [], indices: {} }; } });
  useEffect(() => {
    let alive = true;
    const pull = async () => { try { if (Date.now() - lastWrite.t < 8000) return; const r = await storage.get("vv_finanzas"); if (r?.value && alive) { const d = JSON.parse(r.value); setData(prev => JSON.stringify(d) !== JSON.stringify(prev) ? d : prev); } } catch { } };
    pull(); const iv = setInterval(pull, 5000);
    const onVis = () => { if (document.visibilityState === "visible") pull(); };
    document.addEventListener("visibilitychange", onVis); window.addEventListener("focus", pull);
    return () => { alive = false; clearInterval(iv); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("focus", pull); };
  }, []);
  const save = (next) => { lastWrite.t = Date.now(); setData(next); try { localStorage.setItem("vv_finanzas", JSON.stringify(next)); } catch { } storage.set("vv_finanzas", JSON.stringify(next)); try { storage.set("vv_finanzas_resumen", resumenFinanciero(next)); } catch { } };
  const refrescar = async () => { try { const r = await storage.get("vv_finanzas"); if (r?.value) { const d = JSON.parse(r.value); try { localStorage.setItem("vv_finanzas", r.value); } catch { } lastWrite.t = 0; setData(d); return true; } } catch { } return false; };
  return [data, save, refrescar];
}

// ── Modelo: obra = { m2, precioCliente, costoM2, rubros:[{id,nombre,pct}] }
//    Rubros = solo % de incidencia (sin monto). El monto lo calcula el certificado.
function presupCliente(o) { return numMoney(o?.m2) * numMoney(o?.precioCliente); }
function quincenasObra(o) { const pm = num(o?.plazoMeses); return pm > 0 ? Math.round(pm * 26 / 12) : 0; }
function anticipoDe(o) { return o?.anticipoTipo === "monto" ? num(o?.anticipoMontoFijo) : presupCliente(o) * num(o?.anticipoPct) / 100; }
function resumenFinanciero(data) {
  const obras = ordenarObras(data.obras), certs = data.certs || [], cac = data.cacMensual || {};
  const gastos = data.gastos || [], movs = data.movimientos || [], est = data.estructura || {};
  const cuotaQ = (num(est.nObras) > 0 ? num(est.mensual) / num(est.nObras) : 0) / 2;
  const certsDe = (id) => certs.filter(c => c.obraId === id).sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.ts || 0) - (b.ts || 0)));
  const L = [`RESUMEN FINANCIERO DE V+V CONSTRUCCIONES (actualizado ${new Date().toLocaleString("es-AR")}). Todos los montos en pesos argentinos. Esta info es PRIVADA de Sebastián.`];
  let tF = 0, tCd = 0, tImp = 0, tImpr = 0, tUtil = 0, tFijo = 0, tGas = 0; const porO = {};
  certs.forEach(c => { const o = obras.find(x => x.id === c.obraId); if (!o) return; const r = calcCert(c, o, certsDe(o.id), cac); const imp = r.extraMontoPeriodo + r.extraPctPeriodo; tF += r.ajustado; tCd += r.costoDirPeriodo; tImp += imp; tImpr += r.imprevPeriodo; tUtil += (r.ajustado - r.costoDirPeriodo); if (!porO[o.id]) porO[o.id] = { o, fact: 0, cd: 0, imp: 0, impr: 0, nCert: 0, amort: 0 }; const p = porO[o.id]; p.fact += r.ajustado; p.cd += r.costoDirPeriodo; p.imp += imp; p.impr += r.imprevPeriodo; p.nCert++; p.amort += r.amort; });
  gastos.forEach(g => { if (!esImprev(g.cat)) tGas += num(g.monto); });
  Object.values(porO).forEach(p => { p.fijo = cuotaQ * p.nCert; tFijo += p.fijo; });
  const tRes = tUtil - tImp - tImpr - tFijo - tGas;
  const cob = movs.filter(m => m.tipo === "cobro").reduce((s, m) => s + num(m.monto), 0);
  const pag = movs.filter(m => m.tipo === "pago").reduce((s, m) => s + num(m.monto), 0);
  const gasTot = gastos.reduce((s, g) => s + num(g.monto), 0);
  const usadoImp = gastos.filter(g => esImprev(g.cat)).reduce((s, g) => s + num(g.monto), 0);
  L.push(`\nTOTALES (todas las obras): Facturado ${money(tF)} | Costo de obra ${money(tCd)} | Utilidad de obra ${money(tUtil)} | Impuestos/IIBB ${money(tImp)} | Imprevistos ${money(tImpr)} | Costo fijo estructura ${money(tFijo)} | Gastos de obra ${money(tGas)} | RESULTADO OPERATIVO ${money(tRes)} (margen ${tF > 0 ? (tRes / tF * 100).toFixed(1) : 0}%).`);
  L.push(`CAJA REAL: cobrado ${money(cob)}, pagado ${money(pag)}, gastos ${money(gasTot)}, saldo en caja ${money(cob - pag - gasTot)}.`);
  L.push(`FONDO DE IMPREVISTOS (5% del presupuesto): acumulado ${money(tImpr)}, usado ${money(usadoImp)}, disponible ${money(tImpr - usadoImp)}.`);
  L.push(`\nDETALLE POR OBRA:`);
  Object.values(porO).forEach(p => { const o = p.o, pc = presupCliente(o), pco = presupCosto(o), ult = certsDe(o.id).slice(-1)[0]; const avance = (pc > 0 && ult) ? clienteAcumDe(ult.cantidades, o) / pc * 100 : 0; const anticipo = anticipoDe(o), dispAnt = anticipo - p.amort, res = (p.fact - p.cd) - p.imp - p.impr - p.fijo; L.push(`· ${o.nombre}: presupuesto cliente ${money(pc)}, presupuesto costo ${money(pco)}, avance ${avance.toFixed(0)}%. Facturado ${money(p.fact)}, costo de obra ${money(p.cd)}, utilidad ${money(p.fact - p.cd)}, resultado ${money(res)}. Anticipo ${money(anticipo)} (disponible ${money(dispAnt)}). Certificados emitidos: ${p.nCert}. Plazo ${num(o.plazoMeses) || "?"} meses (${quincenasObra(o)} certificados quincenales previstos).`); });
  if (!obras.length) L.push("(Todavía no hay obras cargadas.)");
  try { (data.saldosParciales || []).slice(-6).forEach(c => { L.push(`\nSALDO PARCIAL "${c.titulo}" del ${fmtISO(c.fecha)}:`); c.filas.forEach(f => L.push(`- ${f.obra}: saldo de obra ${money(f.saldo)}${f.saldoAd ? ", saldo de adicionales " + money(f.saldoAd) : ""}${f.ajuste ? ", ajustes a la fecha " + money(f.ajuste) : " (ajuste incluido)"}`)); L.push(`  Total saldo de obra ${money(c.filas.reduce((a, f) => a + (f.saldo || 0), 0))} · saldo de adicionales ${money(c.filas.reduce((a, f) => a + (f.saldoAd || 0), 0))}`); }); } catch { }
  return L.join("\n");
}
function limpiarTel(t) { return String(t || "").replace(/[^\d]/g, ""); }
function dedupeContactos(arr) { const seen = new Set(); return (arr || []).filter(c => { const k = (c.tipo || "") + "|" + String(c.nombre || "").trim().toLowerCase() + "|" + limpiarTel(c.telefono || ""); if (seen.has(k)) return false; seen.add(k); return true; }); }
function waLink(tel, texto) { return `https://wa.me/${limpiarTel(tel)}?text=${encodeURIComponent(texto)}`; }
function resumenSocioTexto(data) { return `*Resumen financiero — V+V Construcciones*\n\n${resumenFinanciero(data)}`; }
function reporteSociedadParcial(s, socio) {
  const presIni = num(s.presupuestoInicial != null ? s.presupuestoInicial : s.presupuesto);
  const adic = s.adicionales || [], gastos = s.gastos || [], cobros = s.cobros || [], retiros = s.retiros || s.pagos || [], lsoc = s.socios || [], media = s.adjuntos || [];
  const adicTot = adic.reduce((a, x) => a + num(x.monto), 0); const presTotal = presIni + adicTot;
  const costoReal = gastos.reduce((a, x) => a + num(x.monto), 0); const imprevTot = gastos.filter(g => g.tipo === "imprevisto").reduce((a, x) => a + num(x.monto), 0);
  const cobrado = cobros.reduce((a, x) => a + num(x.monto), 0); const restaCobrar = presTotal - cobrado;
  const util = presTotal - costoReal; const retTot = retiros.reduce((a, x) => a + num(x.monto), 0); const rest = util - retTot;
  const L = [`*${s.nombre} — Resultado parcial*`];
  if (s.descripcion) L.push(`_${s.descripcion}_`);
  L.push("");
  L.push(`*Presupuesto:* ${money(presTotal)}` + (adicTot ? ` (inicial ${money(presIni)} + adicionales ${money(adicTot)})` : ""));
  L.push(`*Cobrado:* ${money(cobrado)}  ·  *Resta a cobrar:* ${money(restaCobrar)}`);
  L.push(`*Costo real:* ${money(costoReal)}` + (imprevTot ? ` (imprevistos ${money(imprevTot)})` : ""));
  L.push(`*Utilidad:* ${money(util)}` + (presTotal > 0 ? ` (${(util / presTotal * 100).toFixed(0)}%)` : ""));
  L.push(`*Utilidad por distribuir:* ${money(rest)}`);
  if (adic.length) { L.push("", "*Adicionales:*"); adic.forEach(a => L.push(`• ${a.texto || "Adicional"}: ${money(num(a.monto))}`)); }
  if (imprevTot > 0) { L.push("", "*Imprevistos:*"); gastos.filter(g => g.tipo === "imprevisto").forEach(g => L.push(`• ${g.texto || "Imprevisto"}: ${money(num(g.monto))}`)); }
  if (lsoc.length) { L.push("", "*Reparto por socio:*"); lsoc.forEach(so => { const corr = util * num(so.pct) / 100; const rs = retiros.filter(r => r.socioId === so.id).reduce((a, r) => a + num(r.monto), 0); L.push(`• ${so.nombre} (${num(so.pct)}%): le corresponde ${money(corr)}, retiró ${money(rs)}, le queda ${money(corr - rs)}`); }); }
  if (socio) { const corr = util * num(socio.pct) / 100; const rs = retiros.filter(r => r.socioId === socio.id).reduce((a, r) => a + num(r.monto), 0); L.push("", `*${socio.nombre}, tu parte:* te corresponde ${money(corr)}, retiraste ${money(rs)}, te queda ${money(corr - rs)}.`); }
  if (media.length) { L.push("", "*Fotos y videos de la obra:*"); media.forEach(m => L.push(`${m.tipo === "video" ? "🎥" : "📷"} ${m.url}`)); }
  return L.join("\n");
}
function descargarArchivo(nombre, contenido, tipo) {
  try { const blob = new Blob([contenido], { type: tipo }); const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); setTimeout(() => { try { document.body.removeChild(a); } catch { } URL.revokeObjectURL(url); }, 1200); } catch (e) { alert("No se pudo descargar: " + (e && e.message)); }
}
function csvDe(data) {
  const rows = []; const R = (...a) => rows.push(a.map(v => { const s = String(v == null ? "" : v); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(";")); const M = (n) => Math.round(num(n) || 0);
  R("V+V CONSTRUCCIONES - RESPALDO", new Date().toLocaleString("es-AR")); R("");
  R("OBRAS DE CLIENTE"); R("Nombre", "m2", "Precio cli/m2", "Costo/m2", "Presup cliente", "Presup costo", "Plazo(m)", "Mes base");
  (data.obras || []).forEach(o => R(o.nombre, o.m2, o.precioCliente, o.costoM2, M(num(o.m2) * num(o.precioCliente)), M(num(o.m2) * num(o.costoM2)), o.plazoMeses, o.mesBase)); R("");
  R("CERTIFICADOS (cliente)"); R("Obra", "Fecha", "Rubro", "% acumulado");
  (data.certs || []).forEach(c => { const o = (data.obras || []).find(x => x.id === c.obraId); Object.entries(c.cantidades || {}).forEach(([rid, p]) => { const rb = (o && o.rubros || []).find(r => r.id === rid); R(o ? o.nombre : "", c.fecha, rb ? rb.nombre : rid, p); }); }); R("");
  R("MOVIMIENTOS DE CAJA"); R("Tipo", "Obra", "Monto", "Fecha", "Nota");
  (data.movimientos || []).forEach(m => { const o = (data.obras || []).find(x => x.id === m.obraId); R(m.tipo, o ? o.nombre : "General", M(m.monto), m.fecha, m.nota || ""); }); R("");
  R("GASTOS"); R("Categoria", "Obra", "Monto", "Fecha", "Nota");
  (data.gastos || []).forEach(g => { const o = (data.obras || []).find(x => x.id === g.obraId); R(g.cat, o ? o.nombre : "General", M(g.monto), g.fecha, g.nota || ""); }); R("");
  R("OBRAS EN SOCIEDAD"); R("Obra", "Presup inicial", "Costo estimado", "Adicionales", "Costo real", "Cobrado", "Utilidad");
  (data.sociedad || []).forEach(s => { const pi = num(s.presupuestoInicial != null ? s.presupuestoInicial : s.presupuesto); const ad = (s.adicionales || []).reduce((a, x) => a + num(x.monto), 0); const cr = (s.gastos || []).reduce((a, x) => a + num(x.monto), 0); const cob = (s.cobros || []).reduce((a, x) => a + num(x.monto), 0); R(s.nombre, M(pi), M(s.costoEstimado), M(ad), M(cr), M(cob), M(pi + ad - cr)); });
  (data.sociedad || []).forEach(s => { R(""); R("Detalle " + s.nombre); (s.adicionales || []).forEach(a => R("Adicional", a.texto, M(a.monto), a.fecha)); (s.gastos || []).forEach(g => R("Gasto", g.texto, g.tipo, M(g.monto), g.fecha)); (s.cobros || []).forEach(c => R("Cobro", c.texto, M(c.monto), c.fecha)); (s.socios || []).forEach(so => R("Socio", so.nombre, num(so.pct) + "%", so.tel)); (s.retiros || []).forEach(r => { const so = (s.socios || []).find(x => x.id === r.socioId); R("Retiro", so ? so.nombre : r.texto, M(r.monto), r.fecha); }); }); R("");
  R("OBRAS PARTICULARES"); R("Obra", "Rubro", "U$s", "$", "Cotiz", "Nota");
  (data.propias || []).forEach(p => { (p.costos || []).forEach(c => R(p.nombre, c.cat, M(c.montoUsd), M(c.montoArs), c.cotiz, c.nota || "")); R(p.nombre, "VENTA ESTIMADA", M(p.ventaUsd), M(p.ventaArs)); }); R("");
  R("EDIFICIOS"); R("Edificio", "Tipo", "Detalle", "U$s", "$", "Estado");
  (data.edificios || []).forEach(e => { (e.unidades || []).forEach(u => R(e.nombre, "Unidad", u.nombre, M(u.precioUsd), M(u.precioArs), u.estado)); (e.costos || []).forEach(c => R(e.nombre, "Costo", c.cat, M(c.montoUsd), M(c.montoArs))); });
  return "\uFEFF" + rows.join("\n");
}
function svgTortaHTML(titulo, items, PAL) {
  const its = (items || []).filter(x => Math.max(0, x.value) > 0); if (!its.length) return "";
  const total = its.reduce((a, x) => a + Math.max(0, x.value), 0), r = 55, C = 2 * Math.PI * r; let acc = 0;
  const segs = its.map((it, i) => { const col = it.color || PAL[i % PAL.length]; const len = Math.max(0, it.value) / total * C; const el = `<circle cx="75" cy="75" r="${r}" fill="none" stroke="${col}" stroke-width="22" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-acc}"/>`; acc += len; return el; }).join("");
  const leg = its.map((it, i) => { const col = it.color || PAL[i % PAL.length]; const vl = it.valueLabel != null ? it.valueLabel : "$" + Math.round(it.value).toLocaleString("es-AR"); return `<div class="leg"><span class="dot" style="background:${col}"></span>${it.label}<span class="lv">${vl}</span></div>`; }).join("");
  return `<h2>${titulo}</h2><div class="chart"><svg width="150" height="150" viewBox="0 0 150 150"><g transform="rotate(-90 75 75)"><circle cx="75" cy="75" r="${r}" fill="none" stroke="#EEF0F3" stroke-width="22"/>${segs}</g></svg><div class="legs">${leg}</div></div>`;
}
function svgBarrasHTML(titulo, items, PAL) {
  const its = (items || []).filter(x => Math.abs(x.value) > 0); if (!its.length) return "";
  const max = Math.max(1, ...its.map(i => Math.abs(i.value)));
  const rows = its.map((it, i) => { const col = it.color || PAL[i % PAL.length]; const w = Math.abs(it.value) / max * 100; const vl = it.valueLabel != null ? it.valueLabel : "$" + Math.round(it.value).toLocaleString("es-AR"); return `<div class="brow"><div class="blab"><span>${it.label}</span><b>${vl}</b></div><div class="btrack"><div class="bfill" style="width:${w}%;background:${col}"></div></div></div>`; }).join("");
  return `<h2>${titulo}</h2>${rows}`;
}
function cargarXLSX() { return new Promise((res, rej) => { if (typeof window !== "undefined" && window.XLSX) return res(window.XLSX); const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"; s.onload = () => res(window.XLSX); s.onerror = () => rej(new Error("no se pudo cargar la librería")); document.head.appendChild(s); }); }
async function exportarExcel(data) {
  const M = (n) => Math.round(num(n) || 0);
  try {
    const XLSX = await cargarXLSX(); const wb = XLSX.utils.book_new();
    const add = (nombre, aoa, cols) => { const ws = XLSX.utils.aoa_to_sheet(aoa); if (cols) ws["!cols"] = cols.map(w => ({ wch: w })); ws["!freeze"] = { xSplit: 0, ySplit: 1 }; XLSX.utils.book_append_sheet(wb, ws, nombre.slice(0, 31)); };
    const obras = ordenarObras(data.obras); const nom = (id) => { const o = obras.find(x => x.id === id); return o ? o.nombre : "General"; };
    const rSoc = (data.sociedad || []).reduce((a, s) => { const pi = num(s.presupuestoInicial != null ? s.presupuestoInicial : s.presupuesto); const ad = (s.adicionales || []).reduce((x, y) => x + num(y.monto), 0); const cr = (s.gastos || []).reduce((x, y) => x + num(y.monto), 0); return a + (pi + ad - cr); }, 0);
    const rProp = (data.propias || []).reduce((a, p) => a + (num(p.ventaArs) - (p.costos || []).reduce((x, y) => x + num(y.montoArs), 0)), 0);
    const rEdif = (data.edificios || []).reduce((a, e) => { const inv = (e.costos || []).reduce((x, y) => x + num(y.montoArs), 0); const vta = (e.unidades || []).reduce((x, y) => x + num(y.precioArs), 0); return a + (vta - inv); }, 0);
    add("Resumen", [["V+V CONSTRUCCIONES"], ["Respaldo generado", new Date().toLocaleString("es-AR")], [], ["Modelo", "Resultado $"], ["Obras en sociedad", rSoc], ["Obras particulares", rProp], ["Edificios", rEdif]], [26, 18]);
    add("Obras cliente", [["Nombre", "m2", "Precio cli/m2", "Costo/m2", "Presup cliente", "Presup costo", "Plazo(m)", "Mes base"], ...obras.map(o => [o.nombre, num(o.m2), num(o.precioCliente), num(o.costoM2), M(num(o.m2) * num(o.precioCliente)), M(num(o.m2) * num(o.costoM2)), num(o.plazoMeses), o.mesBase || ""])], [24, 8, 14, 14, 16, 16, 9, 10]);
    const cert = [["Obra", "Fecha", "Rubro", "% acumulado"]]; (data.certs || []).forEach(c => { const o = obras.find(x => x.id === c.obraId); Object.entries(c.cantidades || {}).forEach(([rid, p]) => { const rb = (o && o.rubros || []).find(r => r.id === rid); cert.push([o ? o.nombre : "", c.fecha, rb ? rb.nombre : rid, num(p)]); }); }); add("Certificados", cert, [24, 12, 22, 12]);
    add("Movimientos", [["Tipo", "Obra", "Monto", "Fecha", "Nota"], ...(data.movimientos || []).map(m => [m.tipo, nom(m.obraId), M(m.monto), m.fecha, m.nota || ""])], [10, 22, 14, 12, 26]);
    add("Gastos", [["Categoria", "Obra", "Monto", "Fecha", "Nota"], ...(data.gastos || []).map(g => [g.cat, nom(g.obraId), M(g.monto), g.fecha, g.nota || ""])], [18, 22, 14, 12, 26]);
    add("Sociedad", [["Obra", "Presup inicial", "Costo estimado", "Adicionales", "Costo real", "Cobrado", "Utilidad", "Retiros"], ...(data.sociedad || []).map(s => { const pi = num(s.presupuestoInicial != null ? s.presupuestoInicial : s.presupuesto); const ad = (s.adicionales || []).reduce((a, x) => a + num(x.monto), 0); const cr = (s.gastos || []).reduce((a, x) => a + num(x.monto), 0); const cob = (s.cobros || []).reduce((a, x) => a + num(x.monto), 0); const ret = (s.retiros || s.pagos || []).reduce((a, x) => a + num(x.monto), 0); return [s.nombre, M(pi), M(s.costoEstimado), M(ad), M(cr), M(cob), M(pi + ad - cr), M(ret)]; })], [22, 16, 16, 14, 14, 14, 14, 14]);
    const det = [["Obra", "Tipo", "Detalle", "Monto", "Fecha"]]; (data.sociedad || []).forEach(s => { (s.adicionales || []).forEach(a => det.push([s.nombre, "Adicional", a.texto || "", M(a.monto), a.fecha || ""])); (s.gastos || []).forEach(g => det.push([s.nombre, "Gasto " + (g.tipo || ""), g.texto || "", M(g.monto), g.fecha || ""])); (s.cobros || []).forEach(c => det.push([s.nombre, "Cobro", c.texto || "", M(c.monto), c.fecha || ""])); (s.socios || []).forEach(so => det.push([s.nombre, "Socio", so.nombre + " (" + num(so.pct) + "%)", so.tel || "", ""])); (s.retiros || []).forEach(r => { const so = (s.socios || []).find(x => x.id === r.socioId); det.push([s.nombre, "Retiro", so ? so.nombre : (r.texto || ""), M(r.monto), r.fecha || ""]); }); }); add("Sociedad detalle", det, [22, 16, 26, 14, 12]);
    const prop = [["Obra", "Rubro", "U$s", "$", "Cotiz", "Nota"]]; (data.propias || []).forEach(p => { (p.costos || []).forEach(c => prop.push([p.nombre, c.cat, M(c.montoUsd), M(c.montoArs), num(c.cotiz), c.nota || ""])); prop.push([p.nombre, "VENTA ESTIMADA", M(p.ventaUsd), M(p.ventaArs), "", ""]); }); add("Particulares", prop, [22, 28, 14, 14, 10, 24]);
    const ed = [["Edificio", "Tipo", "Detalle", "U$s", "$", "Estado"]]; (data.edificios || []).forEach(e => { (e.unidades || []).forEach(u => ed.push([e.nombre, "Unidad", u.nombre, M(u.precioUsd), M(u.precioArs), u.estado || ""])); (e.costos || []).forEach(c => ed.push([e.nombre, "Costo", c.cat, M(c.montoUsd), M(c.montoArs), ""])); }); add("Edificios", ed, [22, 10, 28, 14, 14, 12]);
    add("Presupuestos", [["Nombre", "Cliente", "Monto", "Estado", "Fecha", "Motivo"], ...(data.presupuestosSoc || []).map(p => [p.nombre, p.cliente || "", M(p.monto), (EST_PRES.find(e => e[0] === p.estado) || ["", p.estado])[1], p.fechaLimite || "", p.motivo || ""])], [24, 18, 14, 14, 12, 26]);
    XLSX.writeFile(wb, `VV-Finanzas-${hoyISO()}.xlsx`);
  } catch (e) { alert("No pude generar el Excel (" + (e && e.message) + "). Te bajo el CSV como alternativa."); descargarArchivo(`VV-Finanzas-${hoyISO()}.csv`, csvDe(data), "text/csv;charset=utf-8"); }
}
function presupuestoBelfastHTML(p) {
  const money2 = (n) => "$ " + Math.round(num(n) || 0).toLocaleString("es-AR");
  const fecha = p.fecha ? fmtISO(p.fecha) : new Date().toLocaleDateString("es-AR");
  const inclusiones = (p.inclusiones || "").trim();
  const noIncluye = (p.noIncluye || "Ningún tipo de materiales ni IVA, Tasas, Expensas, Impuestos, Servicios y Derechos de Construcción.").trim();
  const items = Array.isArray(p.items) ? p.items : [];
  const filaJef = (l, v) => v ? `<p><b>${l}</b> ${v}</p>` : "";
  return `<!doctype html><html><head><meta charset="utf-8"><title>Presupuesto ${p.numero || ""}</title><style>
*{box-sizing:border-box;margin:0;padding:0}body{font-family:-apple-system,'Times New Roman',Georgia,serif;color:#111;padding:34px 46px 60px;font-size:13.5px;line-height:1.55}
.logo{width:78px;height:78px;background:#111;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;margin:0 auto;border-radius:2px;text-align:center}
.logo b{font-size:12px;letter-spacing:1px}.logo small{font-size:6px;letter-spacing:.5px;margin-top:2px;opacity:.85}
.fecha{text-align:right;font-style:italic;margin-top:8px}
h1{text-align:center;font-size:15px;letter-spacing:1px;margin:20px 0 22px}
.box{border:1px solid #444;padding:10px 12px;margin-bottom:22px;font-size:13px}
h2{font-size:14px;margin:20px 0 8px;font-weight:bold}
p{margin:8px 0}.desc{text-align:justify}
.precio b{font-size:14px}.tot{font-size:15px;font-weight:bold}
.ni{font-weight:bold;text-decoration:underline;font-style:italic;font-size:12px}
.foot{position:fixed;bottom:22px;left:0;right:0;text-align:center;font-size:10.5px;color:#333;border-top:1px solid #999;padding-top:6px}
.foot a{color:#2244aa;text-decoration:none}
.firma{margin-top:70px;font-size:11px;line-height:1.4}.firma b{font-size:12px}
table{width:100%;border-collapse:collapse;margin:6px 0;font-size:12.5px}td{padding:5px 4px;border-bottom:1px solid #ddd}td.r{text-align:right}
</style></head><body>
<div class="logo"><b>BELFAST</b><small>CONSTRUCTION MANAGEMENT</small><small>WE PORTRAY WHAT WE ASPIRE TO BE</small></div>
<div class="fecha">${fecha}</div>
<h1>PRESUPUESTO</h1>
<div class="box"><b>Presup. Número:</b> ${p.numero || "—"}<br/><b>Lugar:</b> ${p.lugar || p.nombre || "—"}<br/>El presente presupuesto se rige por las siguientes inclusiones y exclusiones:.</div>
<h2>${p.titulo || p.nombre || "Trabajos"}</h2>
<p><b>Descripción técnica:</b></p>
<p class="desc">${(p.descripcion || "").replace(/\n/g, "<br/>")}</p>
${inclusiones ? `<p class="desc">${inclusiones.replace(/\n/g, "<br/>")}</p>` : ""}
${items.length ? `<h2>Detalle</h2><table>${items.map(it => `<tr><td>${it.concepto || ""}</td><td class="r">${money2(it.monto)}</td></tr>`).join("")}</table>` : ""}
<h2>PRECIO:</h2>
<p class="precio"><b>Total, de Pesos ${money2(p.total)} ${p.iva === false ? "" : "+ IVA"}</b></p>
${p.formaPago ? `<p>Forma de Pago: ${p.formaPago}</p>` : ""}
${(p.jefaturaTexto || p.viaticos || p.honorariosPct) ? `<h2>JEFATURA DE OBRA:</h2>${p.jefaturaTexto ? `<p>${p.jefaturaTexto}</p>` : ""}${filaJef("Viáticos Totales:", p.viaticos ? "PESOS " + Math.round(num(p.viaticos)).toLocaleString("es-AR") : "")}${p.honorariosPct ? `<p><i>Honorarios Proyecto y Dirección <b>${num(p.honorariosPct)}%</b></i></p>` : ""}` : ""}
<p class="ni">NO INCLUYE:</p>
<p style="font-size:12px">${noIncluye}</p>
<div class="foot">Calle del Portal 16 - NORDELTA<br/><a>info@belfastcm.com</a> – <a>www.belfastcm.com</a> - @belfast_cm</div>
</body></html>`;
}
function reporteHTML(titulo, subtitulo, secciones, media, cfg, graficos) {
  const marca = (cfg && cfg.nombre) || "V+V Construcciones";
  const PAL = ["#1B3A5B", "#B0894F", "#16A34A", "#C2410C", "#7C3AED", "#0891B2", "#DB2777", "#65A30D", "#EA580C", "#4F46E5", "#0D9488", "#9333EA", "#CA8A04", "#DC2626"];
  const filasHTML = secciones.map(sec => `<h2>${sec.titulo}</h2><table>${sec.filas.map(f => `<tr><td>${f.label}</td><td class="v${f.strong ? ' s' : ''}">${f.value}</td></tr>`).join("")}</table>`).join("");
  const grafHTML = (graficos || []).map(g => g.tipo === "torta" ? svgTortaHTML(g.titulo, g.items, PAL) : svgBarrasHTML(g.titulo, g.items, PAL)).join("");
  const fotos = (media || []).filter(m => m.tipo !== "video");
  const vids = (media || []).filter(m => m.tipo === "video");
  const fotosHTML = fotos.length ? `<h2>Fotos</h2><div class="fotos">${fotos.map(m => `<img src="${m.url}"/>`).join("")}</div>` : "";
  const vidsHTML = vids.length ? `<h2>Videos</h2>${vids.map(m => `<div class="lnk">🎥 <a href="${m.url}">${m.url}</a></div>`).join("")}` : "";
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}body{font-family:-apple-system,'Segoe UI',Roboto,sans-serif;color:#0B1622;margin:0;padding:26px 24px;font-size:13px}.head{border-bottom:2px solid #B0894F;padding-bottom:12px;margin-bottom:14px}.marca{font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:#B0894F;font-weight:700}h1{font-size:20px;margin:4px 0 2px}.sub{color:#5B6673;font-size:12px}h2{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#5B6673;margin:16px 0 5px;border-bottom:1px solid #E8EAED;padding-bottom:4px}table{width:100%;border-collapse:collapse}td{padding:5px 0;border-bottom:1px solid #F0F1F3}td.v{text-align:right;font-variant-numeric:tabular-nums;font-weight:600}td.v.s{font-weight:800;font-size:15px;color:#16A34A}.chart{display:flex;align-items:center;gap:16px;flex-wrap:wrap;margin:6px 0 12px}.legs{flex:1;min-width:170px}.leg{display:flex;align-items:center;font-size:12px;margin:3px 0}.leg .dot{width:10px;height:10px;border-radius:3px;display:inline-block;margin-right:7px}.leg .lv{margin-left:auto;font-weight:700;font-variant-numeric:tabular-nums;padding-left:8px}.brow{margin:7px 0}.blab{display:flex;justify-content:space-between;font-size:12px;margin-bottom:3px}.blab b{font-variant-numeric:tabular-nums}.btrack{height:9px;background:#EEF0F3;border-radius:5px;overflow:hidden}.bfill{height:100%;border-radius:5px}.fotos{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-start}.fotos img{width:48.5%;height:auto;max-height:340px;object-fit:contain;background:#F2F4F7;border-radius:8px;page-break-inside:avoid;break-inside:avoid}.lnk{font-size:11px;margin:3px 0;word-break:break-all}.foot{margin-top:20px;color:#98A2B0;font-size:10px;text-align:center}@media print{.fotos img{width:48.5%}.chart,.brow{page-break-inside:avoid}}</style></head><body><div class="head"><div class="marca">${marca}</div><h1>${titulo}</h1>${subtitulo ? `<div class="sub">${subtitulo}</div>` : ""}<div class="sub">${new Date().toLocaleDateString("es-AR")}</div></div>${filasHTML}${grafHTML}${fotosHTML}${vidsHTML}<div class="foot">Generado con V+V Finanzas · documento informativo</div></body></html>`;
}
function seccionesSociedad(s) {
  const presIni = num(s.presupuestoInicial != null ? s.presupuestoInicial : s.presupuesto);
  const adic = s.adicionales || [], gastos = s.gastos || [], cobros = s.cobros || [], retiros = s.retiros || s.pagos || [], lsoc = s.socios || [];
  const adicTot = adic.reduce((a, x) => a + num(x.monto), 0), presTotal = presIni + adicTot;
  const costoReal = gastos.reduce((a, x) => a + num(x.monto), 0), imprevTot = gastos.filter(g => g.tipo === "imprevisto").reduce((a, x) => a + num(x.monto), 0);
  const cobrado = cobros.reduce((a, x) => a + num(x.monto), 0), util = presTotal - costoReal, retTot = retiros.reduce((a, x) => a + num(x.monto), 0);
  const sec = [{ titulo: "Resumen", filas: [{ label: "Presupuesto (inicial + adicionales)", value: money(presTotal) }, { label: "Cobrado", value: money(cobrado) }, { label: "Resta a cobrar", value: money(presTotal - cobrado) }, { label: "Costo real" + (imprevTot ? ` (imprev. ${money(imprevTot)})` : ""), value: money(costoReal) }, { label: "Utilidad", value: money(util), strong: true }, { label: "Utilidad por distribuir", value: money(util - retTot) }] }];
  if (lsoc.length) sec.push({ titulo: "Reparto por socio", filas: lsoc.map(so => { const corr = util * num(so.pct) / 100; const rs = retiros.filter(r => r.socioId === so.id).reduce((a, r) => a + num(r.monto), 0); return { label: `${so.nombre} (${num(so.pct)}%) — retiró ${money(rs)}`, value: money(corr - rs) }; }) });
  if (adic.length) sec.push({ titulo: "Adicionales", filas: adic.map(a => ({ label: a.texto || "Adicional", value: money(num(a.monto)) })) });
  if (gastos.length) sec.push({ titulo: "Gastos / costo real", filas: gastos.map(g => ({ label: (g.texto || "Gasto") + (g.tipo && g.tipo !== "normal" ? ` (${g.tipo})` : ""), value: money(num(g.monto)) })) });
  return sec;
}
function reportePropiaTexto(p) {
  const costos = p.costos || []; const rub = {}; costos.forEach(c => { rub[c.cat] = (rub[c.cat] || 0) + num(c.montoArs); });
  const inv = costos.reduce((s, c) => s + num(c.montoArs), 0), invU = costos.reduce((s, c) => s + num(c.montoUsd), 0);
  const vA = num(p.ventaArs), vU = num(p.ventaUsd);
  const L = [`*${p.nombre} — Obra particular*`, "", `*Inversión total:* ${money(inv)} / U$s${Math.round(invU).toLocaleString("es-AR")}`];
  if (vU) L.push(`*Venta est.:* U$s${Math.round(vU).toLocaleString("es-AR")} · *Resultado:* U$s${Math.round(vU - invU).toLocaleString("es-AR")}`);
  if (vA) L.push(`*Venta est.:* ${money(vA)} · *Resultado:* ${money(vA - inv)}`);
  L.push("", "*Costos por rubro:*"); Object.entries(rub).filter(([, v]) => v > 0).forEach(([k, v]) => L.push(`• ${k}: ${money(v)}`));
  const media = p.adjuntos || []; if (media.length) { L.push("", "*Fotos y videos:*"); media.forEach(m => L.push(`${m.tipo === "video" ? "🎥" : "📷"} ${m.url}`)); }
  return L.join("\n");
}
function seccionesPropia(p) {
  const costos = p.costos || []; const rub = {}; costos.forEach(c => { rub[c.cat] = (rub[c.cat] || 0) + num(c.montoArs); });
  const inv = costos.reduce((s, c) => s + num(c.montoArs), 0), invU = costos.reduce((s, c) => s + num(c.montoUsd), 0), vA = num(p.ventaArs), vU = num(p.ventaUsd);
  return [{ titulo: "Resumen", filas: [{ label: "Inversión total U$s", value: "U$s" + Math.round(invU).toLocaleString("es-AR") }, { label: "Inversión total $", value: money(inv) }, ...(vU ? [{ label: "Venta estimada U$s", value: "U$s" + Math.round(vU).toLocaleString("es-AR") }, { label: "Resultado U$s", value: "U$s" + Math.round(vU - invU).toLocaleString("es-AR"), strong: true }] : []), ...(vA ? [{ label: "Venta estimada $", value: money(vA) }, { label: "Resultado $", value: money(vA - inv), strong: true }] : [])] }, { titulo: "Costos por rubro", filas: Object.entries(rub).filter(([, v]) => v > 0).map(([k, v]) => ({ label: k, value: money(v) })) }];
}
function reporteEdificioTexto(e) {
  const costos = e.costos || [], unidades = e.unidades || [];
  const inv = costos.reduce((s, c) => s + num(c.montoArs), 0), invU = costos.reduce((s, c) => s + num(c.montoUsd), 0);
  const vtaU = unidades.reduce((s, u) => s + num(u.precioUsd), 0), vtaA = unidades.reduce((s, u) => s + num(u.precioArs), 0), nV = unidades.filter(u => u.estado === "vendido").length;
  const L = [`*${e.nombre} — Edificio*`, "", `*Inversión total:* ${money(inv)} / U$s${Math.round(invU).toLocaleString("es-AR")}`, `*Venta proyectada:* U$s${Math.round(vtaU).toLocaleString("es-AR")} (${unidades.length} un., ${nV} vend.)`, `*Resultado:* U$s${Math.round(vtaU - invU).toLocaleString("es-AR")} / ${money(vtaA - inv)}`, "", "*Unidades:*"];
  unidades.forEach(u => L.push(`• ${u.nombre} (${(u.estado || "disponible")}): U$s${Math.round(num(u.precioUsd)).toLocaleString("es-AR")}`));
  const media = e.adjuntos || []; if (media.length) { L.push("", "*Fotos y videos:*"); media.forEach(m => L.push(`${m.tipo === "video" ? "🎥" : "📷"} ${m.url}`)); }
  return L.join("\n");
}
function seccionesEdificio(e) {
  const costos = e.costos || [], unidades = e.unidades || [];
  const inv = costos.reduce((s, c) => s + num(c.montoArs), 0), invU = costos.reduce((s, c) => s + num(c.montoUsd), 0), vtaU = unidades.reduce((s, u) => s + num(u.precioUsd), 0), vtaA = unidades.reduce((s, u) => s + num(u.precioArs), 0);
  const rub = {}; costos.forEach(c => { rub[c.cat] = (rub[c.cat] || 0) + num(c.montoArs); });
  return [{ titulo: "Resumen", filas: [{ label: "Inversión total U$s", value: "U$s" + Math.round(invU).toLocaleString("es-AR") }, { label: "Inversión total $", value: money(inv) }, { label: "Venta proyectada U$s", value: "U$s" + Math.round(vtaU).toLocaleString("es-AR") }, { label: "Resultado U$s", value: "U$s" + Math.round(vtaU - invU).toLocaleString("es-AR"), strong: true }, { label: "Resultado $", value: money(vtaA - inv), strong: true }] }, { titulo: "Unidades", filas: unidades.map(u => ({ label: `${u.nombre} · ${(u.estado || "disponible")}`, value: "U$s" + Math.round(num(u.precioUsd)).toLocaleString("es-AR") })) }, { titulo: "Costos por rubro", filas: Object.entries(rub).filter(([, v]) => v > 0).map(([k, v]) => ({ label: k, value: money(v) })) }];
}
function mensajeCertificadoTexto(obra, data, certsDe, indices) {
  const cs = certsDe(obra.id); const ult = cs[cs.length - 1];
  if (!ult) return `Hola! Todavía no hay certificados cargados para ${obra.nombre}.`;
  const r = calcCert(ult, obra, cs, indices); const tot = quincenasObra(obra) || cs.length;
  const pc = presupCliente(obra); const ya = clienteAcumDe(ult.cantidades, obra); const resto = Math.max(0, pc - ya);
  return `Hola! Te paso el detalle del certificado de *${obra.nombre}*:\n\n` +
    `Certificado N° ${cs.length}${tot ? ` de ${tot}` : ""} — ${fmtISO(ult.fecha)}\n` +
    `Avance acumulado: ${pc > 0 ? (ya / pc * 100).toFixed(0) : 0}%\n` +
    `Monto del período: ${money(r.bruto)}\n` +
    (r.ajuste > 0 ? `Ajuste CAC (redet.): ${money(r.ajuste)}\n` : "") +
    (r.amort > 0 ? `Amortización anticipo: -${money(r.amort)}\n` : "") +
    `*Neto a cobrar: ${money(r.neto)}*\n` +
    `Saldo por cobrar: ${money(resto)}\n\n` +
    `El PDF del certificado te lo adjunto aparte. Cualquier cosa avisame. Saludos.`;
}


function AgendaTab({ obras, certs, certsDe, indices, data, save }) {
  const contactos = data.contactos || [];
  const [nombre, setNombre] = useState(""); const [telefono, setTelefono] = useState(""); const [tipo, setTipo] = useState("cliente"); const [obraId, setObraId] = useState("");
  const agregar = () => { if (!nombre.trim()) return; const key = tipo + "|" + nombre.trim().toLowerCase() + "|" + limpiarTel(telefono); if (contactos.some(c => ((c.tipo || "") + "|" + String(c.nombre || "").trim().toLowerCase() + "|" + limpiarTel(c.telefono || "")) === key)) { alert("Ese contacto ya está en la agenda."); return; } save({ ...data, contactos: [...contactos, { id: uid(), nombre: nombre.trim(), telefono: telefono.trim(), tipo, obraId: obraId || "", ts: Date.now() }] }); setNombre(""); setTelefono(""); setObraId(""); };
  const limpiarDup = () => save({ ...data, contactos: dedupeContactos(contactos) });
  const borrar = (id) => save({ ...data, contactos: contactos.filter(c => c.id !== id) });
  const setObraDe = (id, oid) => save({ ...data, contactos: contactos.map(c => c.id === id ? { ...c, obraId: oid } : c) });
  return (<div style={{ padding: "14px 16px 40px" }}>
    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, padding: 16, boxShadow: SHDsm, marginBottom: 14 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 10 }}>Nuevo contacto</div>
      <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
        {[["cliente", "Cliente"], ["socio", "Socio"]].map(([k, l]) => <button key={k} onClick={() => setTipo(k)} style={{ flex: 1, background: tipo === k ? T.navy : T.bg, color: tipo === k ? "#fff" : T.sub, border: "none", borderRadius: 9, padding: "10px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>{l}</button>)}
      </div>
      <input value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Nombre" style={inp} />
      <input value={telefono} onChange={e => setTelefono(e.target.value)} inputMode="tel" placeholder="WhatsApp con código país (ej: 5491122334455)" style={inp} />
      {tipo === "cliente" && obras.length > 0 && <Sel value={obraId} onChange={e => setObraId(e.target.value)} style={inp}><option value="">Obra vinculada (opcional)</option>{obras.map(o => <option key={o.id} value={o.id}>{o.nombre}</option>)}</Sel>}
      <button onClick={agregar} style={{ width: "100%", background: T.accent, color: "#fff", border: "none", borderRadius: 11, padding: "13px", fontSize: 14, fontWeight: 700, cursor: "pointer", marginTop: 10 }}>Agregar contacto</button>
    </div>
    {contactos.length === 0 && <div style={{ textAlign: "center", color: T.muted, fontSize: 13, padding: "20px 0" }}>Todavía no hay contactos cargados.</div>}
    {contactos.length - dedupeContactos(contactos).length > 0 && <button onClick={limpiarDup} style={{ width: "100%", background: "rgba(239,68,68,.12)", border: "1px solid rgba(239,68,68,.4)", color: "#EF4444", borderRadius: 10, padding: "11px", fontSize: 12.5, fontWeight: 700, cursor: "pointer", marginBottom: 12 }}>Limpiar {contactos.length - dedupeContactos(contactos).length} contacto(s) duplicado(s)</button>}
    {dedupeContactos(contactos).slice().sort((a, b) => a.tipo === b.tipo ? 0 : a.tipo === "socio" ? -1 : 1).map(c => { const esCli = c.tipo === "cliente"; const obra = obras.find(o => o.id === c.obraId); return (
      <div key={c.id} style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 14, padding: 14, marginBottom: 10, boxShadow: SHDsm }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div style={{ minWidth: 0 }}><div style={{ fontSize: 15, fontWeight: 800 }}>{c.nombre}</div><div style={{ fontSize: 12, color: T.sub, marginTop: 1 }}>{c.telefono || "sin teléfono"}</div></div>
          <span style={{ fontSize: 10.5, fontWeight: 700, color: esCli ? T.accent : BRASS, background: esCli ? T.al : "rgba(176,137,79,.14)", borderRadius: 6, padding: "3px 8px", flexShrink: 0 }}>{esCli ? "CLIENTE" : "SOCIO"}</span>
        </div>
        {esCli ? <div style={{ marginTop: 10 }}>
          {obras.length > 0 && <Sel value={c.obraId || ""} onChange={e => setObraDe(c.id, e.target.value)} style={{ ...inp, marginTop: 0 }}><option value="">Elegí la obra del certificado…</option>{obras.map(o => <option key={o.id} value={o.id}>{o.nombre}</option>)}</Sel>}
          {obra ? <a href={waLink(c.telefono, mensajeCertificadoTexto(obra, data, certsDe, indices))} target="_blank" rel="noreferrer" style={{ display: "block", textAlign: "center", background: "#25D366", color: "#fff", borderRadius: 10, padding: "12px", fontSize: 13.5, fontWeight: 700, textDecoration: "none", marginTop: 8 }}>Enviar certificado por WhatsApp</a> : <div style={{ fontSize: 11, color: T.muted, marginTop: 6 }}>Elegí una obra para mandar su último certificado.</div>}
        </div> : <a href={waLink(c.telefono, resumenSocioTexto(data))} target="_blank" rel="noreferrer" style={{ display: "block", textAlign: "center", background: "#25D366", color: "#fff", borderRadius: 10, padding: "12px", fontSize: 13.5, fontWeight: 700, textDecoration: "none", marginTop: 10 }}>Enviar resumen por WhatsApp</a>}
        <button onClick={() => borrar(c.id)} style={{ background: "none", border: "none", color: T.muted, fontSize: 11.5, cursor: "pointer", marginTop: 8, padding: 0 }}>Eliminar</button>
      </div>
    ); })}
    <div style={{ fontSize: 10.5, color: T.muted, marginTop: 8 }}>El teléfono va con código de país, sin +, sin 0 y sin 15 (ej: 5491122334455). El botón abre WhatsApp con el mensaje ya escrito. El PDF del certificado se adjunta desde Cert cliente (📄 → Compartir → WhatsApp).</div>
  </div>);
}
const RUBROS_PROPIA = ["Lote", "Movimiento de suelo", "Materiales gruesos", "Materiales de plomería", "Materiales de electricidad", "Mano de obra gruesa", "Pintura", "Plomería", "Electricidad", "Aire acondicionado", "Aberturas", "Pisos", "Artefactos sanitarios", "Revestimientos exterior", "Impermeabilización", "Muebles de interior (cocina y vestidores)", "Muebles de decoración", "Decoración", "Revestimientos especiales", "Iluminación", "Durlock", "Barandas de escalera", "Barandas de balcón", "Piscina", "Parquización", "Planta", "Artefactos eléctricos", "Electrodomésticos"];
const usdFmt = (n) => "U$s" + Math.round(n || 0).toLocaleString("es-AR");
function arsUnif(c, cotU) { const n = num(c.monto); if (c.moneda === "ars") return n; if (c.moneda === "usd") return cotU > 0 ? n * cotU : num(c.montoArs); return num(c.montoArs); }
function usdUnif(c, cotU) { const n = num(c.monto); if (c.moneda === "usd") return n; if (c.moneda === "ars") return cotU > 0 ? n / cotU : num(c.montoUsd); return num(c.montoUsd); }
function RubroRow({ rubro, items, onAdd, onDel, cotizDef, setCotizDef, m2, cotU, extra, onDelRubro }) {
  const M2 = num(m2); const CU = num(cotU);
  const [open, setOpen] = useState(false);
  const [monto, setMonto] = useState(""); const [moneda, setMoneda] = useState("ars"); const [cotiz, setCotiz] = useState(cotizDef || ""); const [nota, setNota] = useState(""); const [base, setBase] = useState("total");
  const subArs = items.reduce((s, c) => s + arsUnif(c, CU), 0), subUsd = items.reduce((s, c) => s + usdUnif(c, CU), 0);
  const agregar = () => { const mo = numMoney(monto); if (mo <= 0) return; const ct = numMoney(cotiz); const total = (base === "m2" && M2 > 0) ? mo * M2 : mo; let ars, usdv; if (moneda === "usd") { usdv = total; ars = ct > 0 ? total * ct : 0; } else { ars = total; usdv = ct > 0 ? total / ct : 0; } onAdd({ cat: rubro, moneda, monto: total, cotiz: ct, montoArs: ars, montoUsd: usdv, nota: nota.trim(), base, valorUnit: base === "m2" ? mo : null }); if (ct > 0) setCotizDef(String(ct)); setMonto(""); setNota(""); };
  return <div style={{ borderBottom: `1px solid ${T.border}`, padding: "9px 0" }}>
    <div onClick={() => setOpen(o => !o)} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer", gap: 8 }}>
      <span style={{ fontSize: 12.5, fontWeight: 600, flex: 1 }}>{rubro}{extra ? <span style={{ fontSize: 9, color: BRASS, fontWeight: 700, marginLeft: 6, textTransform: "uppercase", letterSpacing: "0.05em" }}>propio</span> : ""}{items.length > 0 ? <span style={{ fontSize: 10, color: T.muted, fontWeight: 700, marginLeft: 6 }}>· {items.length} {items.length === 1 ? "carga" : "cargas"}</span> : ""}</span>
      {(subArs > 0 || subUsd > 0) ? <span style={{ fontSize: 11.5, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}><b style={{ color: T.accent }}>{usdFmt(subUsd)}</b> <span style={{ color: T.muted }}>/ {money(subArs)}</span></span> : <span style={{ fontSize: 11, color: T.muted, whiteSpace: "nowrap" }}>＋ cargar</span>}
      {extra && items.length === 0 && <button onClick={e => { e.stopPropagation(); onDelRubro && onDelRubro(); }} title="Quitar rubro" style={{ background: "none", border: "none", color: T.muted, cursor: "pointer", fontSize: 13, flexShrink: 0, marginLeft: 2 }}>🗑</button>}
    </div>
    {(subArs > 0 && M2 > 0) && <div style={{ fontSize: 10, color: T.muted, textAlign: "right", marginTop: 2 }}>{usdFmt(subUsd / M2)} / {money(subArs / M2)} por m²</div>}
    {open && <div style={{ marginTop: 8, background: T.bg, borderRadius: 9, padding: 10 }}>
      {M2 > 0 && <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>{[["total", "Cargar total"], ["m2", "Cargar por m²"]].map(([k, l]) => <button key={k} onClick={() => setBase(k)} style={{ flex: 1, background: base === k ? T.accent : T.card, color: base === k ? "#fff" : T.sub, border: `1px solid ${base === k ? T.accent : T.border}`, borderRadius: 7, padding: "7px 3px", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}>{l}</button>)}</div>}
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <div style={{ display: "flex", background: T.card, borderRadius: 8, padding: 2, border: `1px solid ${T.border}` }}>{[["usd", "U$s"], ["ars", "$"]].map(([k, l]) => <button key={k} onClick={() => setMoneda(k)} style={{ background: moneda === k ? T.navy : "transparent", color: moneda === k ? "#fff" : T.sub, border: "none", borderRadius: 6, padding: "7px 11px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>{l}</button>)}</div>
        <input value={monto} onChange={e => setMonto(fmtMiles(e.target.value))} inputMode="numeric" placeholder={(base === "m2" ? "Precio x m² " : "Monto ") + (moneda === "usd" ? "U$s" : "$")} style={{ ...inpSm, flex: 1 }} />
      </div>
      {base === "m2" && M2 > 0 && numMoney(monto) > 0 && <div style={{ fontSize: 10.5, color: T.accent, marginTop: 5 }}>Total: {moneda === "usd" ? usdFmt(numMoney(monto) * M2) : money(numMoney(monto) * M2)} ({fmtMiles(M2)} m² × {moneda === "usd" ? usdFmt(numMoney(monto)) : money(numMoney(monto))})</div>}
      {numMoney(monto) > 0 && numMoney(cotiz) > 0 && (() => { const tn = (base === "m2" && M2 > 0 ? numMoney(monto) * M2 : numMoney(monto)); const ct = numMoney(cotiz); return <div style={{ fontSize: 10.5, color: T.ok, marginTop: 5 }}>≈ {moneda === "ars" ? usdFmt(tn / ct) : money(tn * ct)} a esta cotización</div>; })()}
      <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 7 }}>
        <span style={{ fontSize: 11.5, color: T.sub, whiteSpace: "nowrap" }}>Cotiz. $/U$s</span>
        <input value={cotiz} onChange={e => setCotiz(fmtMiles(e.target.value))} inputMode="numeric" placeholder="ej: 1450" style={{ ...inpSm, width: 92, textAlign: "right" }} />
        <button onClick={agregar} style={{ flex: 1, background: T.accent, color: "#fff", border: "none", borderRadius: 8, padding: "9px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>Agregar</button>
      </div>
      <input value={nota} onChange={e => setNota(e.target.value)} placeholder="Nota (ej: Corralón X - factura 0012)" style={{ ...inpSm, width: "100%", boxSizing: "border-box", marginTop: 7 }} />
      {items.map(c => <div key={c.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: T.sub, marginTop: 6 }}><span style={{ minWidth: 0 }}>{usdFmt(usdUnif(c, CU))} · {money(arsUnif(c, CU))}{M2 > 0 ? ` · ${money(arsUnif(c, CU) / M2)}/m²` : ""}{c.moneda ? ` · cargado en ${c.moneda === "usd" ? "U$s" : "$"}` : ""}{c.nota ? <span style={{ color: T.muted }}> · {c.nota}</span> : ""}</span><button onClick={() => onDel(c.id)} style={{ background: "none", border: "none", color: T.muted, cursor: "pointer", fontSize: 13, flexShrink: 0 }}>✕</button></div>)}
    </div>}
  </div>;
}
function CajaParticular({ data, save }) {
  // Caja de obras particulares: dinero disponible − asignaciones = saldo.
  const caja = data.cajaParticular || { fondos: [], asignaciones: [] };
  const fondos = caja.fondos || [], asignaciones = caja.asignaciones || [];
  const [fConcepto, setFConcepto] = useState(""); const [fMonto, setFMonto] = useState("");
  const [aConcepto, setAConcepto] = useState(""); const [aMonto, setAMonto] = useState("");
  const guardar = (next) => save({ ...data, cajaParticular: next });
  const addFondo = () => { if (!numMoney(fMonto)) return; guardar({ ...caja, fondos: [...fondos, { id: uid(), fecha: hoyISO(), concepto: fConcepto.trim() || "Ingreso", monto: numMoney(fMonto) }] }); setFConcepto(""); setFMonto(""); };
  const addAsig = () => { if (!numMoney(aMonto)) return; guardar({ ...caja, asignaciones: [...asignaciones, { id: uid(), fecha: hoyISO(), concepto: aConcepto.trim() || "Gasto", monto: numMoney(aMonto) }] }); setAConcepto(""); setAMonto(""); };
  const delFondo = (id) => guardar({ ...caja, fondos: fondos.filter(f => f.id !== id) });
  const delAsig = (id) => guardar({ ...caja, asignaciones: asignaciones.filter(a => a.id !== id) });

  const totalFondos = fondos.reduce((s, f) => s + num(f.monto), 0);
  const totalAsig = asignaciones.reduce((s, a) => s + num(a.monto), 0);
  const disponible = totalFondos - totalAsig;

  // planificación: voy descontando cada gasto en orden hasta que se corta la plata.
  // una vez cortada, todo lo de abajo queda como faltante.
  let saldo = totalFondos, nCubiertos = 0, seCorto = false, faltaTotal = 0;
  const planF = asignaciones.map(a => {
    const m = num(a.monto);
    let estado;
    if (!seCorto && saldo >= m) { saldo -= m; nCubiertos++; estado = "cubierto"; }
    else { seCorto = true; faltaTotal += m; estado = "falta"; }
    return { ...a, estado, saldoDespues: saldo };
  });

  const inp2 = { flex: 1, background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px 11px", fontSize: 13, color: T.text, boxSizing: "border-box", minWidth: 0 };

  return (<div>
    {/* saldo disponible + hasta dónde alcanza */}
    <div style={{ background: GEMA, color: "#fff", borderRadius: 18, padding: 20, marginBottom: 14, boxShadow: SHD, borderTop: `3px solid ${BRASS}` }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: BRASS, letterSpacing: "0.1em", textTransform: "uppercase" }}>Me queda disponible</div>
      <div style={{ fontSize: 38, fontWeight: 800, margin: "6px 0 2px", color: disponible >= 0 ? "#7DE0A6" : "#FCA5A5", fontVariantNumeric: "tabular-nums", letterSpacing: "-0.02em" }}>{money(disponible)}</div>
      {asignaciones.length > 0 && (
        disponible >= 0
          ? <div style={{ fontSize: 11.5, color: "rgba(255,255,255,.65)" }}>Tu plata cubre los {nCubiertos} gasto{nCubiertos !== 1 ? "s" : ""} que cargaste. Todavía te sobra.</div>
          : <div style={{ fontSize: 11.5, color: "#FCA5A5", fontWeight: 700 }}>Tu plata cubre {nCubiertos} de {asignaciones.length} gastos. Te faltan {money(faltaTotal)} para el resto.</div>
      )}
      <div style={{ marginTop: 13, paddingTop: 13, borderTop: "1px solid rgba(255,255,255,.14)", display: "flex", gap: 14 }}>
        <div style={{ flex: 1 }}><div style={{ fontSize: 9.5, color: "rgba(255,255,255,.6)", textTransform: "uppercase", fontWeight: 700 }}>Tengo</div><div style={{ fontSize: 16, fontWeight: 800, marginTop: 2, fontVariantNumeric: "tabular-nums" }}>{money(totalFondos)}</div></div>
        <div style={{ flex: 1 }}><div style={{ fontSize: 9.5, color: "rgba(255,255,255,.6)", textTransform: "uppercase", fontWeight: 700 }}>Gastos cargados</div><div style={{ fontSize: 16, fontWeight: 800, marginTop: 2, fontVariantNumeric: "tabular-nums", color: "#F2C879" }}>{money(totalAsig)}</div></div>
      </div>
    </div>

    {/* dinero que tengo */}
    <div style={{ background: T.card, borderRadius: 14, padding: "14px 15px", marginBottom: 11, boxShadow: SHDsm }}>
      <div style={{ fontSize: 12.5, fontWeight: 800, color: T.navy, marginBottom: 8 }}>Dinero que tengo</div>
      {fondos.map(f => (
        <div key={f.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 0", borderBottom: `1px solid ${T.border}` }}>
          <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 12.5, color: T.text }}>{f.concepto}</div><div style={{ fontSize: 10, color: T.muted }}>{fmtISO(f.fecha)}</div></div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#16A34A", fontVariantNumeric: "tabular-nums" }}>{money(f.monto)}</div>
          <button onClick={() => delFondo(f.id)} style={{ background: "none", border: "none", color: T.muted, fontSize: 16, cursor: "pointer", padding: "0 2px" }}>×</button>
        </div>
      ))}
      {fondos.length === 0 && <div style={{ fontSize: 11.5, color: T.muted, padding: "4px 0 10px" }}>Cargá cuánta plata tenés disponible para la obra.</div>}
      <div style={{ display: "flex", gap: 7, marginTop: 10 }}>
        <input value={fConcepto} onChange={e => setFConcepto(e.target.value)} placeholder="Concepto (ej: Aporte socio)" style={inp2} />
        <input value={fMonto} onChange={e => setFMonto(fmtMiles(e.target.value))} onKeyDown={e => { if (e.key === "Enter") addFondo(); }} inputMode="numeric" placeholder="$ Monto" style={{ ...inp2, maxWidth: 120 }} />
        <button onClick={addFondo} style={{ background: T.navy, color: "#fff", border: "none", borderRadius: 9, padding: "0 15px", fontSize: 13, fontWeight: 700, cursor: "pointer", flexShrink: 0 }}>+</button>
      </div>
    </div>

    {/* gastos que se vienen */}
    <div style={{ background: T.card, borderRadius: 14, padding: "14px 15px", boxShadow: SHDsm }}>
      <div style={{ fontSize: 12.5, fontWeight: 800, color: T.navy, marginBottom: 3 }}>Gastos que se vienen</div>
      <div style={{ fontSize: 10.5, color: T.muted, marginBottom: 9 }}>Se van descontando en orden. Los que entran quedan en verde; desde donde no alcanza, en rojo.</div>
      {planF.map(a => {
        const falta = a.estado === "falta";
        return (
          <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 0", borderBottom: `1px solid ${T.border}`, background: falta ? "#FEF2F2" : "transparent", borderRadius: falta ? 8 : 0, paddingLeft: falta ? 8 : 0, paddingRight: falta ? 8 : 0 }}>
            <div style={{ width: 8, height: 8, borderRadius: "50%", background: falta ? "#EF4444" : "#16A34A", flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, color: T.text, fontWeight: falta ? 800 : 600 }}>{a.concepto}</div>
              {falta
                ? <div style={{ display: "inline-block", marginTop: 3, fontSize: 11.5, fontWeight: 800, color: "#B91C1C", background: "#FEE2E2", borderRadius: 6, padding: "2px 8px" }}>No te alcanza</div>
                : <div style={{ display: "inline-flex", alignItems: "baseline", gap: 4, marginTop: 3, fontSize: 13.5, fontWeight: 800, color: "#166534", background: "#DCFCE7", borderRadius: 6, padding: "3px 9px" }}><span style={{ fontSize: 9.5, fontWeight: 700, color: "#16A34A", textTransform: "uppercase" }}>Te queda</span><span style={{ fontVariantNumeric: "tabular-nums" }}>{money(a.saldoDespues)}</span></div>}
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, color: falta ? "#EF4444" : T.text, fontVariantNumeric: "tabular-nums" }}>−{money(a.monto)}</div>
            <button onClick={() => delAsig(a.id)} style={{ background: "none", border: "none", color: T.muted, fontSize: 16, cursor: "pointer", padding: "0 2px" }}>×</button>
          </div>
        );
      })}
      {asignaciones.length === 0 && <div style={{ fontSize: 11.5, color: T.muted, padding: "4px 0 10px" }}>Cargá los gastos que se vienen y fijate hasta dónde te alcanza.</div>}
      <div style={{ display: "flex", gap: 7, marginTop: 10 }}>
        <input value={aConcepto} onChange={e => setAConcepto(e.target.value)} placeholder="Gasto (ej: Materiales)" style={inp2} />
        <input value={aMonto} onChange={e => setAMonto(fmtMiles(e.target.value))} onKeyDown={e => { if (e.key === "Enter") addAsig(); }} inputMode="numeric" placeholder="$ Monto" style={{ ...inp2, maxWidth: 120 }} />
        <button onClick={addAsig} style={{ background: T.navy, color: "#fff", border: "none", borderRadius: 9, padding: "0 15px", fontSize: 13, fontWeight: 700, cursor: "pointer", flexShrink: 0 }}>+</button>
      </div>
    </div>
  </div>);
}

function PropiasPanel({ data, save }) {
  const propias = ordenarObras(data.propias);
  const [nombre, setNombre] = useState(""); const [abrir, setAbrir] = useState(false); const [expandir, setExpandir] = useState({}); const [subiendo, setSubiendo] = useState(""); const [pdfHtml, setPdfHtml] = useState(null); const [m2n, setM2n] = useState("");
  const [cotizDef, setCotizDef] = useState(String(data.config?.cotizUSD || ""));
  const addPropia = () => { if (!nombre.trim()) return; save({ ...data, propias: [...propias, { id: uid(), nombre: nombre.trim(), m2: numMoney(m2n), ventaUsd: 0, ventaArs: 0, costos: [], adjuntos: [], ts: Date.now() }] }); setNombre(""); setM2n(""); setAbrir(false); };
  const [rubroNuevo, setRubroNuevo] = useState({});
  const [sinLote, setSinLote] = useState({});
  const [corte, setCorte] = useState({});
  const mesKey = (c) => { const d = c.fecha ? new Date(c.fecha) : new Date(c.ts || Date.now()); return isNaN(d.getTime()) ? "s/f" : d.toISOString().slice(0, 7); };
  const mesLbl = (k) => { if (k === "s/f") return "Sin fecha"; const [y, m] = k.split("-"); const MM = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]; return `${MM[+m - 1]} ${y}`; };
  const addRubro = (pid) => { const nom = String(rubroNuevo[pid] || "").trim(); if (!nom) return; upd(pid, p => { const ex = p.rubrosExtra || []; if (RUBROS_PROPIA.some(r => r.toLowerCase() === nom.toLowerCase()) || ex.some(r => r.toLowerCase() === nom.toLowerCase())) return p; return { ...p, rubrosExtra: [...ex, nom] }; }); setRubroNuevo(s => ({ ...s, [pid]: "" })); };
  const delRubro = (pid, nom) => upd(pid, p => ({ ...p, rubrosExtra: (p.rubrosExtra || []).filter(r => r !== nom) }));
  const upd = (pid, fn) => save({ ...data, config: { ...(data.config || {}), cotizUSD: numMoney(cotizDef) || data.config?.cotizUSD }, propias: propias.map(p => p.id === pid ? fn(p) : p) });
  const addCosto = (pid, c) => upd(pid, p => ({ ...p, costos: [...(p.costos || []), { id: uid(), ts: Date.now(), ...c }] }));
  const delCosto = (pid, cid) => upd(pid, p => ({ ...p, costos: (p.costos || []).filter(x => x.id !== cid) }));
  const setVenta = (pid, k, v) => upd(pid, p => ({ ...p, [k]: numMoney(v) }));
  const delPropia = (id) => save({ ...data, propias: propias.filter(p => p.id !== id) });
  const delAdj = (pid, url) => save({ ...data, propias: propias.map(p => p.id === pid ? { ...p, adjuntos: (p.adjuntos || []).filter(a => a.url !== url) } : p) });
  async function subirAdj(pid, files) { const arr = Array.from(files || []); if (!arr.length) return; setSubiendo(pid); const nuevos = []; for (const f of arr) { const url = await subirArchivo(f); if (url) nuevos.push({ url, tipo: (f.type || "").startsWith("video") ? "video" : "foto" }); } if (nuevos.length) save({ ...data, propias: propias.map(p => p.id === pid ? { ...p, adjuntos: [...(p.adjuntos || []), ...nuevos] } : p) }); else alert("No se pudo subir."); setSubiendo(""); }
  const [vista, setVista] = useState("obras"); // "obras" | "caja"
  return (<div style={{ background: T.card, borderRadius: 16, padding: 16, marginBottom: 12, boxShadow: SHDsm, borderTop: `3px solid ${BRASS}` }}>
    <div style={{ display: "flex", gap: 6, background: T.bg, borderRadius: 10, padding: 4, marginBottom: 14 }}>
      {[["obras", "Obras"], ["caja", "Caja disponible"]].map(([k, l]) => (
        <button key={k} onClick={() => setVista(k)} style={{ flex: 1, background: vista === k ? T.navy : "transparent", color: vista === k ? "#fff" : T.sub, border: "none", borderRadius: 8, padding: "9px 4px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>{l}</button>
      ))}
    </div>

    {vista === "caja" && <CajaParticular data={data} save={save} />}

    {vista === "obras" && <>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
      <div><div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase" }}>Obras particulares (para vender)</div><div style={{ fontSize: 10.5, color: T.muted, marginTop: 2 }}>Las que hacés para vos, llave en mano con lote. Cargás en $ o U$s con la cotización del momento.</div></div>
      <button onClick={() => setAbrir(o => !o)} style={{ background: T.al, border: `1px solid ${T.border}`, borderRadius: 8, padding: "7px 11px", fontSize: 12, fontWeight: 700, color: T.accent, cursor: "pointer", flexShrink: 0 }}>{abrir ? "Cerrar" : "+ Nueva"}</button>
    </div>

    {/* ── TOTALES DE TODAS LAS OBRAS PARTICULARES ──────────────────────
        Utilidad esperada = precio de venta − costos, sumado en todas las obras. */}
    {propias.length > 0 && (() => {
      let invUsd = 0, invArs = 0, ventaUsd = 0, ventaArs = 0, sinVenta = 0;
      for (const p of propias) {
        const cs = p.costos || [];
        const cotU = num(p.cotizUnif) || 0;
        invUsd += cs.reduce((s, c) => s + usdUnif(c, cotU), 0);
        invArs += cs.reduce((s, c) => s + arsUnif(c, cotU), 0);
        // el precio de venta puede estar cargado en $ o en U$s: completo el que falte
        // con la cotización de la obra o, si no tiene, con la general
        const cot = cotU || num(data.config?.cotizUSD) || 0;
        const vU = num(p.ventaUsd), vA = num(p.ventaArs);
        if (vU <= 0 && vA <= 0) { sinVenta++; continue; }
        ventaUsd += vU > 0 ? vU : (cot > 0 ? vA / cot : 0);
        ventaArs += vA > 0 ? vA : (cot > 0 ? vU * cot : 0);
      }
      const utilUsd = ventaUsd - invUsd, utilArs = ventaArs - invArs;
      const margen = ventaUsd > 0 ? (utilUsd / ventaUsd * 100) : 0;
      const col = utilUsd >= 0 ? "#16A34A" : "#DC2626";
      return (<div style={{ background: T.bg, borderRadius: 13, padding: 14, marginTop: 12, border: `1px solid ${T.border}` }}>
        <div style={{ fontSize: 10.5, fontWeight: 700, color: T.sub, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 10 }}>Total · {propias.length} obra{propias.length === 1 ? "" : "s"}</div>
        <div style={{ background: T.card, borderRadius: 11, padding: "13px 14px", border: `1px solid ${T.border}`, borderLeft: `4px solid ${col}` }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", letterSpacing: "0.07em" }}>Utilidad esperada</div>
          <div style={{ fontSize: 40, fontWeight: 800, color: col, fontVariantNumeric: "tabular-nums", lineHeight: 1.05, marginTop: 4, letterSpacing: "-0.02em" }}>{usdFmt(utilUsd)}</div>
          <div style={{ fontSize: 19, fontWeight: 700, color: T.text, fontVariantNumeric: "tabular-nums", marginTop: 2 }}>{money(utilArs)}</div>
          {ventaUsd > 0 && <div style={{ fontSize: 13, fontWeight: 700, color: T.sub, marginTop: 5 }}>Margen {margen.toFixed(1)}% sobre la venta</div>}
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 9 }}>
          <div style={{ flex: 1, background: T.card, borderRadius: 10, padding: "10px 11px", border: `1px solid ${T.border}` }}>
            <div style={{ fontSize: 10, color: T.muted, textTransform: "uppercase", fontWeight: 700 }}>Venta esperada</div>
            <div style={{ fontSize: 19, fontWeight: 800, color: T.text, fontVariantNumeric: "tabular-nums", marginTop: 3 }}>{usdFmt(ventaUsd)}</div>
            <div style={{ fontSize: 11, color: T.muted, fontVariantNumeric: "tabular-nums" }}>{money(ventaArs)}</div>
          </div>
          <div style={{ flex: 1, background: T.card, borderRadius: 10, padding: "10px 11px", border: `1px solid ${T.border}` }}>
            <div style={{ fontSize: 10, color: T.muted, textTransform: "uppercase", fontWeight: 700 }}>Inversión total</div>
            <div style={{ fontSize: 19, fontWeight: 800, color: T.accent, fontVariantNumeric: "tabular-nums", marginTop: 3 }}>{usdFmt(invUsd)}</div>
            <div style={{ fontSize: 11, color: T.muted, fontVariantNumeric: "tabular-nums" }}>{money(invArs)}</div>
          </div>
        </div>
        {sinVenta > 0 && <div style={{ fontSize: 10.5, color: T.muted, marginTop: 8, lineHeight: 1.45 }}>Ojo: {sinVenta} obra{sinVenta === 1 ? "" : "s"} sin precio de venta cargado. Su costo resta de la utilidad, así que el número real va a mejorar cuando lo cargues.</div>}
      </div>);
    })()}
    {abrir && <div style={{ background: T.bg, borderRadius: 11, padding: 12, marginTop: 10 }}>
      <input value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Nombre (ej: Casa Canning Lote 815)" style={{ ...inp, marginTop: 0 }} />
      <input value={m2n} onChange={e => setM2n(fmtMiles(e.target.value))} inputMode="numeric" placeholder="Superficie m² (para precios por m²)" style={inp} />
      <button onClick={addPropia} style={{ width: "100%", background: T.accent, color: "#fff", border: "none", borderRadius: 10, padding: "12px", fontSize: 13.5, fontWeight: 700, cursor: "pointer", marginTop: 8 }}>Crear obra propia</button>
    </div>}
    {propias.map(p => {
      const costos = p.costos || []; const cotU = num(p.cotizUnif) || 0;
      const totArs = costos.reduce((s, c) => s + arsUnif(c, cotU), 0), totUsd = costos.reduce((s, c) => s + usdUnif(c, cotU), 0);
      const vU = num(p.ventaUsd), vA = num(p.ventaArs); const resU = vU - totUsd, resA = vA - totArs; const mgU = vU > 0 ? resU / vU * 100 : 0; const exp = expandir[p.id]; const sup = num(p.m2);
      return (<div key={p.id} style={{ background: T.bg, borderRadius: 12, padding: 13, marginTop: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}><span style={{ fontSize: 14.5, fontWeight: 800 }}>{p.nombre}</span><button onClick={() => delPropia(p.id)} style={{ background: "none", border: "none", color: T.muted, fontSize: 11, cursor: "pointer" }}>Eliminar</button></div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}><span style={{ fontSize: 12, color: T.sub, flex: 1 }}>Superficie</span><input defaultValue={p.m2 ? fmtMiles(p.m2) : ""} onBlur={e => setVenta(p.id, "m2", e.target.value)} inputMode="numeric" placeholder="m²" style={{ ...inpSm, width: 110, textAlign: "right" }} /><span style={{ fontSize: 12, color: T.sub }}>m²</span></div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}><span style={{ fontSize: 12, color: T.sub, flex: 1 }}>Fecha de inicio</span><input type="date" defaultValue={p.inicio || ""} onBlur={e => upd(p.id, x => ({ ...x, inicio: e.target.value }))} style={{ ...inpSm, width: 150, textAlign: "right" }} /></div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}><span style={{ fontSize: 12, color: T.sub, flex: 1 }}>Cotización p/ unificar (opcional)</span><input defaultValue={p.cotizUnif ? fmtMiles(p.cotizUnif) : ""} onBlur={e => setVenta(p.id, "cotizUnif", e.target.value)} inputMode="numeric" placeholder="dejar vacío" style={{ ...inpSm, width: 110, textAlign: "right" }} /></div>
        {cotU <= 0 && <div style={{ fontSize: 10, color: T.muted, marginBottom: 6 }}>Cada gasto se convierte con su propia cotización. Poné un valor acá solo si querés re-expresar todo a un tipo de cambio único.</div>}
        {/* INVERSIÓN TOTAL — el dato que más se mira, va destacado y en grande */}
        <div style={{ background: T.card, borderRadius: 11, padding: "12px 13px", border: `1px solid ${T.border}`, borderLeft: `4px solid ${T.accent}` }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", letterSpacing: "0.07em" }}>Inversión total</div>
          <div style={{ fontSize: 34, fontWeight: 800, color: T.accent, fontVariantNumeric: "tabular-nums", lineHeight: 1.08, marginTop: 4, letterSpacing: "-0.02em" }}>{usdFmt(totUsd)}</div>
          <div style={{ fontSize: 17, fontWeight: 700, color: T.text, fontVariantNumeric: "tabular-nums", marginTop: 2 }}>{money(totArs)}</div>
        </div>
        {sup > 0 && totArs > 0 && <div style={{ fontSize: 11, color: T.muted, textAlign: "right", marginTop: 3 }}>{usdFmt(totUsd / sup)} / {money(totArs / sup)} por m²</div>}
        {cotU > 0 && <div style={{ fontSize: 10, color: T.muted, textAlign: "right", marginTop: 2 }}>Unificado a cotización {fmtMiles(cotU)}</div>}
        {costos.length > 0 && (() => { const sl = !!sinLote[p.id]; const fechaDe = (c) => c.fecha || (c.ts ? new Date(c.ts).toISOString().slice(0, 10) : ""); const corteISO = corte[p.id] || hoyISO(); const enCorte = (c) => { const d = fechaDe(c); return !d || d <= corteISO; }; const esLote = (c) => String(c.cat || "").toLowerCase().includes("lote"); const cf = costos.filter(c => !(sl && esLote(c))).filter(enCorte); const loteArs = costos.filter(c => esLote(c) && enCorte(c)).reduce((s, c) => s + arsUnif(c, cotU), 0); const porMes = {}; cf.forEach(c => { const k = mesKey(c); porMes[k] = (porMes[k] || 0) + arsUnif(c, cotU); }); const meses = Object.keys(porMes).sort(); const items = meses.map(k => ({ label: mesLbl(k), value: porMes[k] })); const totFlujo = meses.reduce((s, k) => s + porMes[k], 0); const inicioISO = p.inicio || (cf.length ? cf.map(fechaDe).filter(Boolean).sort()[0] : ""); const mesesEntre = (a, b) => { const x = new Date(a), y = new Date(b); if (isNaN(x.getTime()) || isNaN(y.getTime())) return 0; return (y.getFullYear() - x.getFullYear()) * 12 + (y.getMonth() - x.getMonth()) + 1; }; const mesesObra = inicioISO ? Math.max(1, mesesEntre(inicioISO, corteISO)) : Math.max(1, meses.length); const promedio = totFlujo / mesesObra; return (<div style={{ marginTop: 10, background: T.card, borderRadius: 11, padding: 12, border: `1px solid ${T.border}` }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, gap: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: T.sub, textTransform: "uppercase" }}>Flujo mensual de inversión</span>
            <div style={{ display: "flex", background: T.bg, borderRadius: 8, padding: 2, border: `1px solid ${T.border}` }}>{[[false, "Con lote"], [true, "Sin lote"]].map(([v, l]) => <button key={l} onClick={() => setSinLote(s => ({ ...s, [p.id]: v }))} style={{ background: sl === v ? T.accent : "transparent", color: sl === v ? "#fff" : T.sub, border: "none", borderRadius: 6, padding: "5px 10px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>{l}</button>)}</div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}><span style={{ fontSize: 11.5, color: T.sub, flex: 1 }}>{p.inicio ? `Desde inicio (${fmtISO(p.inicio)}) hasta` : "Invertido hasta"}</span><input type="date" value={corteISO} onChange={e => setCorte(s => ({ ...s, [p.id]: e.target.value }))} style={{ ...inpSm, width: 148, textAlign: "right" }} /></div>
          <div style={{ background: T.al, borderRadius: 10, padding: "11px 13px", marginBottom: 10, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div><div style={{ fontSize: 11.5, fontWeight: 700, color: T.accent }}>Inversión mensual promedio</div><div style={{ fontSize: 10, color: T.muted, marginTop: 1 }}>{money(totFlujo)} ÷ {mesesObra} {mesesObra === 1 ? "mes" : "meses"} de obra{sl ? " · sin lote" : ""}</div></div>
            <div style={{ fontSize: 18, fontWeight: 800, color: T.accent, fontVariantNumeric: "tabular-nums" }}>{money(promedio)}</div>
          </div>
          {items.length > 0 ? <><GraficoBarras titulo="" items={items} />
            <div style={{ marginTop: 6 }}>{meses.map(k => <div key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, padding: "5px 0", borderTop: `1px solid ${T.border}` }}><span style={{ color: T.sub, textTransform: "capitalize" }}>{mesLbl(k)}</span><span style={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{money(porMes[k])}</span></div>)}</div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, fontWeight: 800, paddingTop: 7, marginTop: 3, borderTop: `2px solid ${T.border}` }}><span>Invertido hasta {fmtISO(corteISO)}{sl ? " (sin lote)" : ""}</span><span style={{ color: T.accent }}>{money(totFlujo)}</span></div>
            {sl && (loteArs > 0 ? <div style={{ fontSize: 10.5, color: T.muted, textAlign: "right", marginTop: 3 }}>Lote excluido: {money(loteArs)}</div> : <div style={{ fontSize: 10.5, color: T.warn, textAlign: "right", marginTop: 3 }}>No encontré un rubro con "Lote" cargado en esta obra.</div>)}</> : <div style={{ fontSize: 11, color: T.muted, textAlign: "center", padding: "6px 0" }}>Sin inversión cargada hasta esa fecha.</div>}
        </div>); })()}
        <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
          <div style={{ flex: 1 }}><div style={{ fontSize: 10.5, color: T.sub, marginBottom: 3 }}>Venta est. U$s</div><input defaultValue={p.ventaUsd ? fmtMiles(p.ventaUsd) : ""} onBlur={e => setVenta(p.id, "ventaUsd", e.target.value)} inputMode="numeric" placeholder="U$s" style={{ ...inpSm, width: "100%", boxSizing: "border-box", textAlign: "right" }} /></div>
          <div style={{ flex: 1 }}><div style={{ fontSize: 10.5, color: T.sub, marginBottom: 3 }}>Venta est. $</div><input defaultValue={p.ventaArs ? fmtMiles(p.ventaArs) : ""} onBlur={e => setVenta(p.id, "ventaArs", e.target.value)} inputMode="numeric" placeholder="$" style={{ ...inpSm, width: "100%", boxSizing: "border-box", textAlign: "right" }} /></div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 9, paddingTop: 9, borderTop: `1px solid ${T.border}` }}><span style={{ fontSize: 13, fontWeight: 800 }}>Resultado esperado{vU > 0 ? ` · ${mgU.toFixed(0)}%` : ""}</span><span style={{ fontSize: 13.5, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{vU > 0 && <span style={{ color: resU >= 0 ? T.ok : "#EF4444" }}>{usdFmt(resU)}</span>}{vA > 0 && <span style={{ color: resA >= 0 ? T.ok : "#EF4444", marginLeft: 8 }}>{money(resA)}</span>}{vU <= 0 && vA <= 0 && <span style={{ color: T.muted, fontSize: 11, fontWeight: 600 }}>cargá la venta</span>}</span></div>
        {sup > 0 && (vU > 0 || vA > 0) && <div style={{ fontSize: 10.5, color: T.muted, textAlign: "right", marginTop: 3 }}>Venta {vU > 0 ? usdFmt(vU / sup) : money(vA / sup)}/m² · Resultado {vU > 0 ? usdFmt(resU / sup) : money(resA / sup)}/m²</div>}
        {(() => { const rt = {}; costos.forEach(c => { rt[c.cat] = (rt[c.cat] || 0) + arsUnif(c, cotU); }); const arr = Object.entries(rt).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]); const top = arr.map(([k, v]) => ({ label: k, value: v })); return <div style={{ marginTop: 10 }}><GraficoTorta titulo="Costos por rubro" items={top} centro={money(totArs)} centroSub="inversión" /><GraficoBarras titulo="Costos por rubro (ranking)" items={top} />{(vU > 0 || vA > 0) && <GraficoBarras titulo="Inversión vs resultado" items={[{ label: "Inversión", value: totArs, color: "#C2410C" }, { label: "Resultado", value: Math.max(0, resA), color: T.ok }]} />}</div>; })()}
        <button onClick={() => setExpandir(e => ({ ...e, [p.id]: !e[p.id] }))} style={{ width: "100%", background: "none", border: `1px dashed ${T.border}`, color: T.accent, borderRadius: 9, padding: "10px", fontSize: 12.5, fontWeight: 700, cursor: "pointer", marginTop: 10 }}>{exp ? "Ocultar rubros ▲" : "Cargar / ver rubros ▼"}</button>
        {exp && <div style={{ marginTop: 8 }}>
          {(() => { const extra = p.rubrosExtra || []; const usados = [...new Set(costos.map(c => c.cat))]; const custom = [...extra, ...usados.filter(u => !RUBROS_PROPIA.includes(u) && !extra.includes(u))]; const todos = [...RUBROS_PROPIA, ...custom]; return todos.map(r => <RubroRow key={r} rubro={r} items={costos.filter(c => c.cat === r)} onAdd={(c) => addCosto(p.id, c)} onDel={(cid) => delCosto(p.id, cid)} cotizDef={cotizDef} setCotizDef={setCotizDef} m2={sup} cotU={cotU} extra={custom.includes(r)} onDelRubro={() => delRubro(p.id, r)} />); })()}
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <input value={rubroNuevo[p.id] || ""} onChange={e => setRubroNuevo(s => ({ ...s, [p.id]: e.target.value }))} onKeyDown={e => { if (e.key === "Enter") addRubro(p.id); }} placeholder="Nuevo rubro (ej: Domótica, Ascensor…)" style={{ ...inpSm, flex: 1 }} />
            <button onClick={() => addRubro(p.id)} style={{ background: T.accent, color: "#fff", border: "none", borderRadius: 9, padding: "0 16px", fontSize: 12.5, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>+ Rubro</button>
          </div>
        </div>}
        {(p.adjuntos || []).length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>{(p.adjuntos || []).map(m => <div key={m.url} style={{ position: "relative" }}>{m.tipo === "video" ? <video src={m.url} controls playsInline style={{ width: 150, height: 112, borderRadius: 8, objectFit: "cover", background: "#000" }} /> : <img src={m.url} onClick={() => verFotoGrande(m.url)} style={{ width: 150, height: 112, borderRadius: 10, objectFit: "contain", background: "rgba(15,27,45,.08)", cursor: "zoom-in", display: "block" }} />}<button onClick={() => delAdj(p.id, m.url)} style={{ position: "absolute", top: -6, right: -6, background: "#EF4444", color: "#fff", border: "none", borderRadius: "50%", width: 18, height: 18, fontSize: 11, cursor: "pointer", lineHeight: 1 }}>✕</button></div>)}</div>}
        <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
          <label style={{ flex: 1, textAlign: "center", background: T.card, color: T.accent, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>{subiendo === p.id ? "Subiendo…" : "📷 Foto/video"}<input type="file" accept="image/*,video/*" multiple onChange={e => { subirAdj(p.id, e.target.files); e.target.value = ""; }} style={{ display: "none" }} /></label>
          <a href={waLink("", reportePropiaTexto(p))} target="_blank" rel="noreferrer" style={{ flex: 1, textAlign: "center", background: "#25D366", color: "#fff", borderRadius: 9, padding: "10px", fontSize: 12, fontWeight: 700, textDecoration: "none" }}>WhatsApp</a>
          <button onClick={() => { const rt = {}; costos.forEach(c => { rt[c.cat] = (rt[c.cat] || 0) + num(c.montoArs); }); const arr = Object.entries(rt).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]); const top = arr.map(([k, v]) => ({ label: k, value: v })); setPdfHtml(reporteHTML(p.nombre + " — Obra particular", "", seccionesPropia(p), p.adjuntos, data.config, [{ tipo: "torta", titulo: "Costos por rubro", items: top }, { tipo: "barras", titulo: "Inversión vs resultado", items: [{ label: "Inversión", value: totArs, color: "#C2410C" }, { label: "Resultado", value: Math.max(0, resA), color: "#16A34A" }] }])); }} style={{ flex: 1, background: T.navy, color: "#fff", border: "none", borderRadius: 9, padding: "10px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>PDF</button>
        </div>
      </div>);
    })}
    {propias.length === 0 && !abrir && <div style={{ fontSize: 12, color: T.muted, marginTop: 10, textAlign: "center" }}>Tocá "+ Nueva" para cargar una obra propia con sus rubros.</div>}
    {pdfHtml && <PdfOverlay html={pdfHtml} onClose={() => setPdfHtml(null)} />}
    </>}
  </div>);
}

function BarrasMes({ titulo, series, meses }) {
  if (!meses.length) return null;
  const max = Math.max(1, ...meses.map(m => series.reduce((s, se) => Math.max(s, se.data[m] || 0), 0)));
  return (<div style={{ background: T.card, borderRadius: 16, padding: 16, marginBottom: 12, boxShadow: SHDsm }}>
    <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 12 }}>{titulo}</div>
    {meses.map(m => <div key={m} style={{ marginBottom: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, marginBottom: 3 }}><span style={{ color: T.sub, fontWeight: 600 }}>{mesLabel(m)}</span><span style={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{series.map((se, i) => <span key={i} style={{ color: se.color, marginLeft: i ? 8 : 0 }}>{money(se.data[m] || 0)}</span>)}</span></div>
      <div style={{ display: "flex", gap: 3, height: series.length > 1 ? 8 : 10 }}>{series.map((se, i) => <div key={i} style={{ flex: 1, background: T.bg, borderRadius: 4, overflow: "hidden" }}><div style={{ width: `${(se.data[m] || 0) / max * 100}%`, height: "100%", background: se.color, borderRadius: 4 }} /></div>)}</div>
    </div>)}
    {series.length > 1 && <div style={{ display: "flex", gap: 14, marginTop: 4, fontSize: 11 }}>{series.map((se, i) => <span key={i} style={{ color: T.sub }}><span style={{ display: "inline-block", width: 9, height: 9, borderRadius: 2, background: se.color, marginRight: 5 }} />{se.nombre}</span>)}</div>}
  </div>);
}
function presupCosto(o) { return numMoney(o?.m2) * numMoney(o?.costoM2); }
function incidencia(o, r) { return num(r?.pct) / 100; }
function sumaIncid(o) { return (o?.rubros || []).reduce((s, r) => s + num(r.pct), 0); }
function clienteAcumDe(cant, o) { const pc = presupCliente(o); return (o?.rubros || []).reduce((s, r) => s + (num((cant || {})[r.id]) / 100) * (num(r.pct) / 100) * pc, 0); }
function costoAcumDe(cant, o) { const pco = presupCosto(o); return (o?.rubros || []).reduce((s, r) => s + (num((cant || {})[r.id]) / 100) * (num(r.pct) / 100) * pco, 0); }
function extraSums(o) { const l = o?.costoExtra || []; return { monto: l.filter(x => x.tipo !== "pct").reduce((s, x) => s + num(x.valor), 0), pct: l.filter(x => x.tipo === "pct").reduce((s, x) => s + num(x.valor), 0) }; }

function calcCert(cert, obra, certsDeObra, indices) {
  const pc = presupCliente(obra);
  const anticipoMonto = anticipoDe(obra);
  const prevCert = (certsDeObra || []).filter(c => c.id !== cert.id && (c.fecha < cert.fecha || (c.fecha === cert.fecha && (c.ts || 0) < (cert.ts || 0)))).sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : (b.ts || 0) - (a.ts || 0)))[0];
  const cliAcum = clienteAcumDe(cert.cantidades, obra);
  const prevCli = prevCert ? clienteAcumDe(prevCert.cantidades, obra) : 0;
  const bruto = Math.max(0, cliAcum - prevCli);
  const coAcum = costoAcumDe(cert.cantidades, obra);
  const prevCo = prevCert ? costoAcumDe(prevCert.cantidades, obra) : 0;
  const costoDirPeriodo = Math.max(0, coAcum - prevCo);
  const rd = redetReplay(cert, obra, certsDeObra, indices);
  const ajuste = rd.ajuste;
  const ajustado = bruto + rd.ajuste;
  const share = pc > 0 ? bruto / pc : 0;
  const amort = anticipoMonto * share;
  const neto = ajustado - amort;
  const { monto, pct } = extraSums(obra);
  const extraMontoPeriodo = monto * share;
  const imprevPeriodo = bruto * num(obra?.imprevistosPct != null ? obra.imprevistosPct : 5) / 100;
  const extraPctPeriodo = ajustado * pct / 100;
  const costo = costoDirPeriodo + extraMontoPeriodo + imprevPeriodo + extraPctPeriodo;
  const margen = ajustado - costo;
  const margenPct = ajustado > 0 ? margen / ajustado * 100 : 0;
  const avanceAcum = pc > 0 ? cliAcum / pc * 100 : 0;
  return { pc, anticipoMonto, avanceAcum, bruto, ajuste, ajustado, amort, neto, costoDirPeriodo, extraMontoPeriodo, imprevPeriodo, extraPctPeriodo, costo, margen, margenPct, provisorio: rd.provisorio, rate: rd.rate, saldoBase: rd.saldoBase };
}
function detalleRubros(cert, obra, certsDeObra) {
  const pc = presupCliente(obra), pco = presupCosto(obra);
  const prevCert = (certsDeObra || []).filter(c => c.id !== cert.id && (c.fecha < cert.fecha || (c.fecha === cert.fecha && (c.ts || 0) < (cert.ts || 0)))).sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : (b.ts || 0) - (a.ts || 0)))[0];
  return (obra?.rubros || []).map(r => {
    const inc = num(r.pct) / 100, acum = num((cert.cantidades || {})[r.id]), prev = prevCert ? num((prevCert.cantidades || {})[r.id]) : 0, per = Math.max(0, acum - prev);
    return { id: r.id, nombre: r.nombre, inc, pct: num(r.pct), pctAcum: acum, pctPrev: prev, per, clientePeriodo: (per / 100) * inc * pc, costoPeriodo: (per / 100) * inc * pco };
  });
}

function Money({ v, c }) { return <span style={{ fontWeight: 700, color: c || T.text, fontVariantNumeric: "tabular-nums" }}>{money(v)}</span>; }
// Desplegable propio: en PC el selector nativo del navegador mostraba la lista en blanco; iPhone/iPad siguen con el nativo.
const _esIOS = () => typeof navigator !== "undefined" && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
function Sel({ value, onChange, style, children, disabled }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null), lst = useRef(null);
  const [pos, setPos] = useState(null);
  useEffect(() => {
    if (!open) return;
    const ubicar = () => { const b = ref.current && ref.current.getBoundingClientRect(); if (!b) return; const abajo = window.innerHeight - b.bottom, arriba = b.top; const h = Math.min(300, Math.max(abajo, arriba) - 12); setPos({ left: b.left, width: b.width, top: abajo >= 220 || abajo >= arriba ? b.bottom + 4 : undefined, bottom: abajo >= 220 || abajo >= arriba ? undefined : window.innerHeight - b.top + 4, maxHeight: Math.max(160, h) }); };
    ubicar(); window.addEventListener("resize", ubicar); window.addEventListener("scroll", ubicar, true);
    const h = (e) => { if (ref.current && !ref.current.contains(e.target) && !(lst.current && lst.current.contains(e.target))) setOpen(false); };
    document.addEventListener("mousedown", h); document.addEventListener("touchstart", h);
    return () => { document.removeEventListener("mousedown", h); document.removeEventListener("touchstart", h); window.removeEventListener("resize", ubicar); window.removeEventListener("scroll", ubicar, true); };
  }, [open]);
  if (_esIOS()) return <select value={value} onChange={onChange} style={style} disabled={disabled}>{children}</select>;
  const items = [];
  const txt = (c) => React.Children.toArray(c).map(x => (typeof x === "string" || typeof x === "number") ? String(x) : "").join("");
  const walk = (ch, g) => React.Children.forEach(ch, c => {
    if (!c || !c.props) return;
    if (c.type === "optgroup") walk(c.props.children, c.props.label);
    else if (c.type === "option") items.push({ v: String(c.props.value ?? txt(c.props.children)), l: txt(c.props.children), g, d: c.props.disabled });
    else if (c.props.children) walk(c.props.children, g);
  });
  walk(children, null);
  const cur = items.find(i => i.v === String(value ?? ""));
  let lastG = null;
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button type="button" disabled={disabled} onClick={() => setOpen(o => !o)} style={{ ...style, textAlign: "left", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontFamily: "inherit" }}>
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{cur ? cur.l : ""}</span>
        <span style={{ fontSize: 11, opacity: 0.6 }}>▾</span>
      </button>
      {open && pos && createPortal(<div ref={lst} style={{ position: "fixed", left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, zIndex: 100000, maxHeight: pos.maxHeight, overflowY: "auto", background: T.page, border: `1px solid ${T.border}`, borderRadius: 10, boxShadow: "0 12px 30px rgba(0,0,0,.25)" }}>
        {items.map((it, k) => { const head = it.g && it.g !== lastG ? (lastG = it.g, <div key={"g" + k} style={{ padding: "8px 12px 4px", fontSize: 10.5, fontWeight: 700, color: T.muted, textTransform: "uppercase" }}>{it.g}</div>) : null; return (<React.Fragment key={k}>{head}
          <div onClick={() => { if (it.d) return; onChange({ target: { value: it.v } }); setOpen(false); }} style={{ padding: "11px 14px", fontSize: 14, color: it.d ? T.muted : T.text, cursor: it.d ? "default" : "pointer", background: it.v === String(value ?? "") ? T.al : "transparent", fontWeight: it.v === String(value ?? "") ? 700 : 500 }}>{it.l}</div></React.Fragment>); })}
      </div>, document.body)}
    </div>
  );
}

function Field({ label, children, hint }) { return <div style={{ marginBottom: 13 }}><label style={{ fontSize: 11, fontWeight: 600, color: T.sub, letterSpacing: "0.02em" }}>{label}</label>{children}{hint && <div style={{ fontSize: 10.5, color: T.muted, marginTop: 4, lineHeight: 1.4 }}>{hint}</div>}</div>; }
const inpLabelStyle = { fontSize: 12.5, fontWeight: 600, color: T.sub };
function Box({ t, v, c }) { return <div style={{ background: T.bg, borderRadius: 11, padding: "10px 12px" }}><div style={{ fontSize: 10, color: T.muted, textTransform: "uppercase", fontWeight: 600, letterSpacing: "0.05em" }}>{t}</div><div style={{ fontSize: 14, fontWeight: 700, color: c || T.text, marginTop: 3, fontVariantNumeric: "tabular-nums" }}>{v}</div></div>; }
function Line({ t, v, c }) { return <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, padding: "3px 0" }}><span style={{ color: T.sub }}>{t}</span><span style={{ fontWeight: 600, color: c || T.text, fontVariantNumeric: "tabular-nums" }}>{v}</span></div>; }

// ============ COBROS Y CERTIFICADO (planilla general histórica, 100% editable) ============
// Vive en una key propia de Supabase (vv_cobros_generales), separada de vv_finanzas, para
// no pesar cada guardado normal de la app con esta planilla vieja (100+ hojas).
// Usa jspreadsheet-ce (librería libre, se trae por CDN la primera vez que se abre esta
// solapa) para tener una planilla de verdad adentro de la app: negrita, cursiva, color de
// letra, color de fondo/resaltado, alinear, ancho de columna arrastrando, insertar/borrar
// filas y columnas con el botón derecho, todo como en Excel — no una tabla básica.
const COBROS_GEN_KEY = "vv_cobros_generales";

function cargarJspreadsheet() {
  return new Promise((resolve, reject) => {
    if (typeof window !== "undefined" && window.jspreadsheet && window.jSuites) return resolve();
    const addCss = (href) => { if (document.querySelector(`link[href="${href}"]`)) return; const l = document.createElement("link"); l.rel = "stylesheet"; l.href = href; document.head.appendChild(l); };
    const addScript = (src) => new Promise((res, rej) => { if (document.querySelector(`script[src="${src}"]`)) return res(); const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("no se pudo cargar " + src)); document.head.appendChild(s); });
    addCss("https://cdn.jsdelivr.net/npm/jsuites/dist/jsuites.min.css");
    addCss("https://cdn.jsdelivr.net/npm/jspreadsheet-ce@4/dist/jspreadsheet.min.css");
    addScript("https://cdn.jsdelivr.net/npm/jsuites/dist/jsuites.min.js")
      .then(() => addScript("https://cdn.jsdelivr.net/npm/jspreadsheet-ce@4/dist/index.min.js"))
      .then(() => resolve())
      .catch(reject);
  });
}

// Convierte un workbook de SheetJS en { hojas: [{nombre, data}] }, recortando filas/columnas
// vacías al final de cada hoja (el rango "usado", igual que muestra Excel). Las celdas
// vacías quedan como "" (no null) porque jspreadsheet trabaja con strings/números.
function workbookAGrid(XLSX, wb) {
  const isoOf = (d) => { const dt = (d instanceof Date) ? d : new Date(d); if (isNaN(dt)) return null; return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`; };
  const hojas = wb.SheetNames.map(nombre => {
    const ws = wb.Sheets[nombre];
    const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
    let maxR = -1, maxC = -1;
    aoa.forEach((row, r) => (row || []).forEach((v, c) => { if (v !== null && String(v).trim() !== "") { if (r > maxR) maxR = r; if (c > maxC) maxC = c; } }));
    const data = [];
    for (let r = 0; r <= maxR; r++) {
      const row = aoa[r] || [];
      const fila = [];
      for (let c = 0; c <= maxC; c++) {
        let v = row[c] != null ? row[c] : "";
        if (v instanceof Date) v = isoOf(v);
        else if (typeof v === "number") v = Math.round(v * 100) / 100;
        fila.push(v);
      }
      data.push(fila);
    }
    return { nombre, data, style: {}, widths: {}, merge: {} };
  }).filter(h => h.data.length);
  return { hojas };
}

// Una hoja = una instancia real de jspreadsheet, montada a mano en un <div> (no se
// re-renderiza por React mientras se edita: React solo la crea una vez por hoja y la
// lee para guardar). Así el usuario puede tipear, poner negrita, cambiar colores,
// arrastrar el ancho de columnas, sin que cada tecla dispare un re-render de toda la app.
function HojaGrid({ hoja, onDirty }) {
  const contRef = useRef(null);
  const instRef = useRef(null);
  const lastRef = useRef("");
  const [error, setError] = useState("");

  function leerEstado() {
    const inst = instRef.current;
    if (!inst) return null;
    let data = []; try { data = inst.getData(); } catch { }
    let style = {}; try { style = inst.getStyle() || {}; } catch { }
    let widths = {}; try { const nc = (data[0] || []).length; for (let c = 0; c < nc; c++) { try { widths[c] = inst.getWidth(c); } catch { } } } catch { }
    return { data, style, widths };
  }

  useEffect(() => {
    let cancelado = false;
    (async () => {
      try {
        await cargarJspreadsheet();
        if (cancelado || !contRef.current || !window.jspreadsheet) return;
        contRef.current.innerHTML = "";
        const dataIni = (hoja.data && hoja.data.length) ? hoja.data : [["", "", ""], ["", "", ""]];
        const nCols = Math.max(6, ...dataIni.map(r => r.length));
        const dataPad = dataIni.map(r => { const f = r.slice(); while (f.length < nCols) f.push(""); return f.map(v => v == null ? "" : v); });
        const inst = window.jspreadsheet(contRef.current, {
          data: dataPad,
          minDimensions: [Math.max(nCols, 8), Math.max(dataIni.length + 8, 25)],
          toolbar: true,
          contextMenu: true,
          tableOverflow: true,
          tableWidth: "100%",
          tableHeight: "60vh",
          style: hoja.style || {},
        });
        instRef.current = inst;
        Object.entries(hoja.widths || {}).forEach(([c, w]) => { try { inst.setWidth(Number(c), w); } catch { } });
        Object.entries(hoja.merge || {}).forEach(([cell, span]) => { try { inst.setMerge(cell, span[0], span[1]); } catch { } });
        lastRef.current = JSON.stringify(leerEstado());
      } catch (err) { if (!cancelado) setError(err.message || "No se pudo cargar la planilla."); }
    })();

    const timer = setInterval(() => {
      const est = leerEstado();
      if (!est) return;
      const s = JSON.stringify(est);
      if (s !== lastRef.current) { lastRef.current = s; onDirty(est); }
    }, 4000);

    return () => {
      cancelado = true;
      clearInterval(timer);
      const est = leerEstado();
      if (est) { const s = JSON.stringify(est); if (s !== lastRef.current) onDirty(est); }
      instRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hoja.nombre]);

  if (error) return <div style={{ color: "#DC2626", fontSize: 12, padding: 16 }}>{error}</div>;
  return <div ref={contRef} style={{ marginTop: 4 }} />;
}

function CobrosGeneralesTab() {
  const [estado, setEstado] = useState("cargando"); // cargando | listo | vacio
  const [hojas, setHojas] = useState([]);
  const [hojaSel, setHojaSel] = useState(0);
  const [guardando, setGuardando] = useState(false);
  const [importando, setImportando] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const saveTimer = useRef(null);
  const fileRef = useRef(null);

  useEffect(() => {
    (async () => {
      try {
        const r = await storage.get(COBROS_GEN_KEY);
        if (r && r.value) {
          const parsed = JSON.parse(r.value);
          // migración: si viene de una versión vieja con "filas" en vez de "data"
          const hs = (parsed.hojas || []).map(h => ({ nombre: h.nombre, data: h.data || h.filas || [["", "", ""]], style: h.style || {}, widths: h.widths || {}, merge: h.merge || {} }));
          setHojas(hs);
          setEstado(hs.length ? "listo" : "vacio");
        } else setEstado("vacio");
      } catch { setEstado("vacio"); }
    })();
  }, []);

  function guardar(nextHojas) {
    setHojas(nextHojas);
    setGuardando(true);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      try { await storage.set(COBROS_GEN_KEY, JSON.stringify({ hojas: nextHojas })); } catch { }
      setGuardando(false);
    }, 700);
  }

  function onDirtyHoja(hIdx, estadoNuevo) {
    setHojas(prev => {
      const next = prev.map((h, i) => i === hIdx ? { ...h, ...estadoNuevo } : h);
      setGuardando(true);
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(async () => {
        try { await storage.set(COBROS_GEN_KEY, JSON.stringify({ hojas: next })); } catch { }
        setGuardando(false);
      }, 700);
      return next;
    });
  }

  async function importarExcel(e) {
    const file = e.target.files && e.target.files[0]; e.target.value = "";
    if (!file) return;
    if (hojas.length && !window.confirm("Esto reemplaza TODAS las hojas que ya tenés cargadas acá por las del Excel que elegiste. ¿Seguro?")) return;
    setImportando(true);
    try {
      const XLSX = await cargarXLSX();
      const ab = await file.arrayBuffer();
      const wb = XLSX.read(ab, { type: "array", cellDates: true });
      const { hojas: nuevas } = workbookAGrid(XLSX, wb);
      if (!nuevas.length) { alert("No encontré datos en ese archivo."); setImportando(false); return; }
      guardar(nuevas);
      setHojaSel(0);
      setEstado("listo");
      alert(`✓ Importado. ${nuevas.length} hoja(s) cargadas, totalmente editables.`);
    } catch (err) { alert(err.message || "No se pudo leer el archivo."); }
    setImportando(false);
  }

  function agregarHoja() {
    const nombre = window.prompt("Nombre de la nueva hoja (ej: semana 12/10):");
    if (!nombre) return;
    const next = [...hojas, { nombre, data: [["Fecha", "Descripcion", "Entrada"], ["", "", ""]], style: {}, widths: {}, merge: {} }];
    guardar(next);
    setHojaSel(next.length - 1);
    setEstado("listo");
  }
  function borrarHoja(hIdx) {
    if (!window.confirm(`¿Borrar la hoja "${hojas[hIdx].nombre}" entera? No se puede deshacer.`)) return;
    const next = hojas.filter((_, i) => i !== hIdx);
    guardar(next);
    setHojaSel(0);
  }

  const hojasFiltradas = busqueda ? hojas.map((h, i) => ({ h, i })).filter(({ h }) => sinTildes(h.nombre).includes(sinTildes(busqueda))) : hojas.map((h, i) => ({ h, i }));
  const actual = hojas[hojaSel];

  return (<div style={{ padding: "14px 16px 40px" }}>
    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 12, padding: 14, marginBottom: 14 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: T.text, marginBottom: 4 }}>Cobros y Certificado — planilla general</div>
      <div style={{ fontSize: 11.5, color: T.muted, marginBottom: 10 }}>Tu planilla vieja de "Cobros y pagos generales", hoja por hoja — con negrita, colores, alinear y ancho de columna como en Excel.{guardando ? " Guardando…" : ""}</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button onClick={() => fileRef.current && fileRef.current.click()} disabled={importando} style={{ background: T.navy, color: "#fff", border: "none", borderRadius: 8, padding: "9px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>{importando ? "Leyendo…" : (hojas.length ? "↻ Reimportar Excel" : "+ Importar Excel")}</button>
        <input ref={fileRef} type="file" accept=".xlsx,.xls" style={{ display: "none" }} onChange={importarExcel} />
        {hojas.length > 0 && <button onClick={agregarHoja} style={{ background: "none", color: T.text, border: `1px solid ${T.border}`, borderRadius: 8, padding: "9px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>+ Hoja nueva</button>}
      </div>
    </div>

    {estado === "cargando" && <div style={{ textAlign: "center", color: T.muted, fontSize: 12.5, padding: 30 }}>Cargando…</div>}

    {estado === "vacio" && <div style={{ textAlign: "center", color: T.muted, fontSize: 12.5, padding: "30px 10px" }}>Todavía no cargaste nada acá.<br />Tocá "Importar Excel" y subí tu planilla de cobros y pagos.</div>}

    {estado === "listo" && hojas.length > 0 && <>
      <input value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar hoja/semana…" style={{ ...inpSm, width: "100%", marginBottom: 8 }} />
      <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 8, marginBottom: 10 }}>
        {hojasFiltradas.map(({ h, i }) => (
          <button key={i} onClick={() => setHojaSel(i)} style={{ flexShrink: 0, background: hojaSel === i ? T.navy : "transparent", color: hojaSel === i ? "#fff" : T.sub, border: `1px solid ${hojaSel === i ? T.navy : T.border}`, borderRadius: 8, padding: "7px 11px", fontSize: 11.5, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>{h.nombre}</button>
        ))}
      </div>

      {actual && <div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, flexWrap: "wrap", gap: 6 }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: T.text }}>{actual.nombre}</div>
          <button onClick={() => borrarHoja(hojaSel)} style={{ background: "none", border: "1px solid #DC2626", color: "#DC2626", borderRadius: 7, padding: "5px 8px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Borrar hoja</button>
        </div>
        <HojaGrid key={hojaSel} hoja={actual} onDirty={(est) => onDirtyHoja(hojaSel, est)} />
      </div>}
    </>}
  </div>);
}



// ═══════════ ENTORNO (igual que NEXO 2 / Seguimiento): vidrio, barra inferior flotante, Playfair
const ICO = {
  ia: <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />,
  precios: <><path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" /><circle cx="7.5" cy="7.5" r="1.5" /></>,
  presupuesto: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></>,
  cliente: <><rect x="6" y="4" width="12" height="17" rx="2" /><path d="M9 4V3h6v1M9 13l2 2 4-4" /></>,
  cobrosgen: <><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M7 15h4" /></>,
  obra: <><path d="M3 21h18M5 21V8l7-5 7 5v13" /><path d="M9 21v-6h6v6" /></>,
  certs: <><path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" /></>,
  ajustes: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>,
};
function Ico({ k, s = 22 }) { return <svg viewBox="0 0 24 24" width={s} height={s} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICO[k]}</svg>; }
function cssEntorno(t) {
  return `*{-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;box-sizing:border-box}*:focus{outline:none}
html,body,#root,*{font-family:'Playfair Display',Georgia,serif !important}
body{margin:0;background:${t.page};overscroll-behavior:none;-webkit-text-size-adjust:100%}
input,select,textarea{color:${t.text};background:${t.inpBg};font-size:16px}
input:focus,select:focus,textarea:focus{border-color:${BRASS}!important;box-shadow:0 0 0 3px rgba(176,137,79,.14)}
::selection{background:rgba(176,137,79,.22)}
button{-webkit-tap-highlight-color:transparent;transition:opacity .15s,transform .05s;font-family:inherit}button:active{transform:scale(.985)}
select{color-scheme:${t.dark ? "dark" : "light"}}select option,select optgroup{color:#111!important;background-color:#fff!important;-webkit-text-fill-color:#111!important}
input::placeholder,textarea::placeholder{color:${t.muted}}
input[type=date],input[type=month]{-webkit-appearance:none;appearance:none;min-height:46px}
.vv-body{padding-bottom:calc(112px + env(safe-area-inset-bottom,0px));max-width:1180px;margin:0 auto}
.vv-glass{background:${t.navBar};-webkit-backdrop-filter:blur(22px) saturate(1.8);backdrop-filter:blur(22px) saturate(1.8)}
.vv-nav{position:fixed;left:0;right:0;bottom:0;z-index:60;display:flex;justify-content:center;padding:0 12px calc(12px + env(safe-area-inset-bottom,0px));pointer-events:none}
.vv-nav .in{pointer-events:auto;display:flex;gap:2px;width:100%;max-width:640px;padding:6px;border-radius:999px;background:${t.navBar};-webkit-backdrop-filter:blur(24px) saturate(1.8);backdrop-filter:blur(24px) saturate(1.8);box-shadow:inset 0 1px 0 ${t.hi},inset 0 0 0 .5px ${t.border},0 16px 30px -10px ${t.sh}}
.vv-nav button{flex:1;border:0;background:none;padding:7px 2px 6px;border-radius:999px;font-size:10.5px;font-weight:700;display:flex;flex-direction:column;align-items:center;gap:2px;color:${t.dark ? "#F3EFE8" : "#2A2B31"};cursor:pointer;min-width:0;white-space:nowrap}
.vv-nav button[aria-current=page]{color:${t.dark ? "#E8C585" : "#97692A"};background:linear-gradient(158deg,${t.dark ? "rgba(255,255,255,.17)" : "rgba(255,255,255,.85)"} 0%,${t.dark ? "rgba(255,255,255,.035)" : "rgba(255,255,255,.25)"} 42%,${t.dark ? "rgba(255,255,255,.075)" : "rgba(255,255,255,.45)"} 100%);box-shadow:inset 0 1.5px 1px ${t.dark ? "rgba(255,255,255,.55)" : "#fff"},inset 0 0 0 1px ${t.dark ? "rgba(255,255,255,.26)" : "rgba(255,255,255,.95)"},0 8px 16px -10px ${t.sh}}
.vv-rbtn{width:38px;height:38px;border-radius:999px;border:0;display:flex;align-items:center;justify-content:center;cursor:pointer;color:${t.text};background:${t.card};box-shadow:inset 0 1px 0 ${t.hi},inset 0 0 0 .5px ${t.border},0 8px 16px -12px ${t.sh};font-size:15px}
.vv-pcard{position:relative;min-height:170px;border:0;border-radius:24px;overflow:hidden;background-size:cover;background-position:center;padding:0;text-align:left;display:flex;align-items:flex-end;cursor:pointer;width:100%;box-shadow:inset 0 1px 0 rgba(255,255,255,.35),0 18px 30px -18px ${t.sh};transition:transform .25s ease}
.vv-pcard:hover{transform:translateY(-2px)}
.vv-pcard .sh{position:absolute;inset:0;background:linear-gradient(90deg,rgba(8,8,10,.94) 0%,rgba(8,8,10,.74) 48%,rgba(8,8,10,.2) 100%)}
.vv-pcard .pin{position:relative;display:flex;flex-direction:column;gap:5px;padding:20px 22px;max-width:86%}
.vv-pcard .pe{font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#D9B26E;font-weight:700}
.vv-pcard .pt{font-size:21px;letter-spacing:.04em;text-transform:uppercase;color:#F3EFE8;line-height:1.2;font-weight:600}
.vv-pcard .pd{font-size:13.5px;color:#D6D0C6;line-height:1.4}
.vv-pcard .pg{font-size:13px;color:#D9B26E;font-weight:700;margin-top:3px}
.vv-gema{background:${GEMA};color:#2A1C05;border:0;box-shadow:inset 0 1px 0 rgba(255,255,255,.6),0 8px 14px -8px rgba(199,156,85,.9)}
@media(min-width:1700px){.vv-body{max-width:1560px}}`;
}
function hoyLargo() { try { return new Date().toLocaleDateString("es-AR", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).replace(/\./g, ""); } catch { return ""; } }
function Encabezado({ cfg, titulo, sub, logo, marca, children }) {
  return <div className="vv-glass" style={{ position: "sticky", top: 0, zIndex: 50, borderBottom: `.5px solid ${T.border}`, padding: "calc(10px + env(safe-area-inset-top)) 16px 10px" }}>
    <div style={{ maxWidth: 1180, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
          <div style={{ width: 24, height: 24, borderRadius: 7, overflow: "hidden", background: logo ? "#fff" : "#111", display: "flex", alignItems: "center", justifyContent: "center", color: "#E8C585", fontSize: 8.5, fontWeight: 800 }}>{logo ? <img src={logo} style={{ width: "100%", height: "100%", objectFit: "contain" }} /> : (marca || "V+V")}</div>
          <span style={{ fontSize: 12, letterSpacing: ".16em", textTransform: "uppercase", color: T.accent, fontWeight: 600 }}>{marca === "B" ? "Belfast" : "V + V"}</span>
        </div>
        <span style={{ fontSize: 12, color: T.muted }}>{hoyLargo()}</span>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 8 }}>
        <div style={{ minWidth: 0 }}><b style={{ fontSize: 15, color: T.text }}>{titulo}</b><span style={{ fontSize: 11, letterSpacing: ".12em", textTransform: "uppercase", color: T.accent, fontWeight: 700, marginLeft: 8 }}>{sub}</span></div>
        <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>{children}</div>
      </div>
    </div>
  </div>;
}
function NavInferior({ items, actual, onIr }) {
  return <nav className="vv-nav"><div className="in">{items.map(([k, l, ic]) => <button key={k} aria-current={actual === k ? "page" : undefined} onClick={() => { onIr(k); try { window.scrollTo({ top: 0 }); } catch { } }}><Ico k={ic || k} /><span>{l}</span></button>)}</div></nav>;
}
function Portada({ onElegir }) {
  const P = [["vv", "/finanzas/panel-constructora.jpg", "Finanzas y certificaciones", "V+V Construcciones", "Valores por m², presupuestos, certificados y cobros de V+V."], ["belfast", "/finanzas/panel-estudio.jpg", "Panel privado · con contraseña", "Belfast", "Tu presupuesto al propietario y tus certificados, armados con el avance de cada certificado de V+V."]];
  return <div style={{ maxWidth: 640, margin: "0 auto", padding: "22px 16px 40px" }}>
    <div style={{ fontSize: 11, letterSpacing: ".14em", textTransform: "uppercase", color: T.muted, fontWeight: 700, margin: "6px 0 12px" }}>Ingresá a tu panel</div>
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {P.map(([k, img, e, t, d]) => <button key={k} className="vv-pcard" style={{ backgroundImage: `url('${img}')` }} onClick={() => onElegir(k)}>
        <span className="sh" /><span className="pin"><span className="pe">{e}</span><span className="pt">{t}</span><span className="pd">{d}</span><span className="pg">Entrar →</span></span>
      </button>)}
    </div>
  </div>;
}

export default function App() {
  const [data, save, refrescar] = useFinanzas();
  const [refrescando, setRefrescando] = useState(false);
  const [okMsg, setOkMsg] = useState("");
  async function actualizar() { setRefrescando(true); const ok = await refrescar(); setRefrescando(false); setOkMsg(ok ? "✓" : "="); setTimeout(() => setOkMsg(""), 2000); }
  useEffect(() => { const t = setTimeout(() => { try { storage.set("vv_finanzas_resumen", resumenFinanciero(data)); } catch { } }, 1500); return () => clearTimeout(t); }, [data]);
  const [panel, setPanelSt] = useState(() => { try { const q = new URLSearchParams(location.search).get("panel"); if (q === "belfast" || q === "vv") return q; return localStorage.getItem("fin_panel") || ""; } catch { return ""; } });
  const setPanel = (p) => { setPanelSt(p); try { if (p) localStorage.setItem("fin_panel", p); else localStorage.removeItem("fin_panel"); } catch { } try { window.scrollTo({ top: 0 }); } catch { } };
  const [tab, setTab] = useState("precios");
  const [certcliModo, setCertcliModo] = useState("obra"); // "obra" | "general"
  const [verConfig, setVerConfig] = useState(false);
  const cfg = data.config || {};
  T = cfg.modo === "oscuro" ? T_DARK : T_LIGHT; inp = buildInp(T); inpSm = buildInpSm(T); aplicarTema(T);
  const obras = ordenarObras(data.obras), certs = data.certs || [], indices = data.cacMensual || {};
  const certsDe = (id) => certs.filter(c => c.obraId === id).sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.ts || 0) - (b.ts || 0)));
  const btnPaneles = <button className="vv-rbtn" title="Paneles" onClick={() => setPanel("")}><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="3" width="7" height="7" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /></svg></button>;
  return (<div style={{ minHeight: "100vh", background: fondoDe(cfg), backgroundAttachment: "fixed", fontFamily: fuenteDe(cfg), width: "100%", color: T.text }}>
    <style>{cssEntorno(T)}</style>
    {!panel && <>
      <Encabezado cfg={cfg} titulo="Finanzas" sub="Certificaciones" logo={cfg.logo}>{null}</Encabezado>
      <Portada onElegir={setPanel} />
    </>}
    {panel === "belfast" && <BelfastPanel data={data} obras={obras} certsDe={certsDe} btnPaneles={btnPaneles} />}
    {panel === "vv" && <>
      <Encabezado cfg={cfg} titulo={cfg.nombre || "V+V Construcciones"} sub={cfg.subtitulo || "Finanzas"} logo={cfg.logo}>
        <button className="vv-rbtn" title="Actualizar" onClick={actualizar}>{okMsg || (refrescando ? "…" : "↻")}</button>
        <button className="vv-rbtn" title="Personalización" onClick={() => setVerConfig(true)}>⚙︎</button>
        {btnPaneles}
      </Encabezado>
      <div className="vv-body">
        {tab === "ia" && <AsistenteCargaTab data={data} save={save} />}
        {tab === "precios" && <TablaPreciosTab data={data} save={save} />}
        {tab === "presupuesto" && <PresupuestoTab obras={obras} data={data} save={save} certsDe={certsDe} indices={indices} />}
        {tab === "cliente" && <div>
          <div style={{ display: "flex", gap: 7, padding: "14px 16px 0" }}>
            {[["obra", "Por obra"], ["general", "Certificación general"]].map(([k, l]) => (
              <button key={k} onClick={() => setCertcliModo(k)} className={certcliModo === k ? "vv-gema" : ""} style={{ flex: 1, background: certcliModo === k ? undefined : T.card, color: certcliModo === k ? "#2A1C05" : T.sub, border: certcliModo === k ? "none" : `1px solid ${T.border}`, borderRadius: 999, padding: "10px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>{l}</button>
            ))}
          </div>
          {certcliModo === "obra"
            ? <CertTab modo="cliente" obras={obras} data={data} save={save} certsDe={certsDe} indices={indices} />
            : <CertGeneral obras={obras} data={data} save={save} certsDe={certsDe} indices={indices} modo="cliente" />}
        </div>}
        {tab === "adics" && <AdicionalesTab data={data} save={save} obras={obras} />}
        {tab === "cobrosgen" && <><SaldosParcialesTab data={data} save={save} obras={obras} certs={certs} certsDe={certsDe} indices={indices} /></>}
      </div>
      <NavInferior actual={tab} onIr={setTab} items={[["ia", "IA"], ["precios", "Valores"], ["presupuesto", "Presup."], ["cliente", "Certificado"], ["adics", "Adicionales"], ["cobrosgen", "Saldos"]]} />
      {verConfig && <ConfigModal data={data} save={save} onClose={() => setVerConfig(false)} />}
    </>}
  </div>);
}


// ═══════════ SALDOS PARCIALES: cortes de saldo por obra guardados con su fecha (quedan en data.saldosParciales; la IA también los ve)
function htmlSaldosParcial(c) {
  const fs = c.filas || [], ts = fs.reduce((a, f) => a + (f.saldo || 0), 0), tad = fs.reduce((a, f) => a + (f.saldoAd || 0), 0), ta = fs.reduce((a, f) => a + (f.ajuste || 0), 0);
  const esc = (x) => String(x == null ? "" : x).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const filas = fs.map(f => `<tr><td>${esc(f.obra)}</td><td class="r">${money(f.saldo || 0)}</td><td class="r">${f.saldoAd ? money(f.saldoAd) : "—"}</td><td class="r">${f.ajuste ? money(f.ajuste) : "Incluido"}</td><td class="r b">${money((f.saldo || 0) + (f.saldoAd || 0) + (f.ajuste || 0))}</td></tr>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(c.titulo)}</title><style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:-apple-system,Arial,sans-serif;color:#1a1a1a;padding:28px 26px;font-size:13px}.top{border-bottom:3px solid #7A5A24;padding-bottom:10px;margin-bottom:18px}h1{font-size:21px;color:#7A5A24}.sub{color:#666;margin-top:3px;font-size:12px}table{width:100%;border-collapse:collapse}th{text-align:left;font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;color:#777;padding:8px 6px;border-bottom:2px solid #ddd}td{padding:10px 6px;border-bottom:1px solid #eee;font-size:13px}.r{text-align:right;font-variant-numeric:tabular-nums}th.r{text-align:right}.b{font-weight:700}tfoot td{border-top:2px solid #7A5A24;border-bottom:none;font-weight:800;font-size:14px}.nota{margin-top:14px;color:#555;font-size:12px}</style></head><body><div class="top"><h1>${esc(c.titulo || "Saldos de obra")}</h1><div class="sub">V+V Construcciones · ${fmtISO(c.fecha)}</div></div><table><thead><tr><th>Obra</th><th class="r">Saldo de obra</th><th class="r">Saldo adicionales</th><th class="r">Ajustes</th><th class="r">Total a cobrar</th></tr></thead><tbody>${filas}</tbody><tfoot><tr><td>Total</td><td class="r">${money(ts)}</td><td class="r">${money(tad)}</td><td class="r">${money(ta)}</td><td class="r">${money(ts + tad + ta)}</td></tr></tfoot></table>${c.nota ? `<div class="nota">${esc(c.nota)}</div>` : ""}</body></html>`;
}
function SaldosParcialesTab({ data, save, obras, certs, certsDe, indices }) {
  const [pdfHtml, setPdfHtml] = useState(null);
  const cortes = [...(data.saldosParciales || [])].sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || (b.creado || 0) - (a.creado || 0));
  const [abierto, setAbierto] = useState(null);
  const [nuevo, setNuevo] = useState(null);
  const filaVacia = () => ({ id: uid(), obra: "", saldo: "", saldoAd: "", ajuste: "", incl: true });
  const empezar = async () => {
    // trae los adicionales de la app general y toma el total de la solapa Adicionales de cada obra
    let mapa = {}; (data.obras || []).forEach(o => { mapa[o.id] = o; });
    try {
      const j = await (await fetch("/api/adicionales-nexo", { cache: "no-store" })).json();
      if (j.ok) {
        let hubo = false;
        const nuevas = (data.obras || []).map(o => { const r = mezclarNexo(o, j.items); if (!r.cambio) return o; hubo = true; return { ...o, adicionales: r.lista }; });
        if (hubo) { nuevas.forEach(o => { mapa[o.id] = o; }); save(logH({ ...data, obras: nuevas }, "Adicionales traídos de la app general")); }
      }
    } catch { }
    // saldo de obra = "Resto a cobrar" del certificado al cliente (presupuesto − lo cobrado/certificado neto). Los ajustes se cargan a mano.
    setNuevo({ fecha: hoyISO(), titulo: "Saldos de obra", nota: "", filas: (obras.length ? obras : [{ nombre: "" }]).map(o => {
      const t = adicionalesTotal(mapa[o.id] || o); let sal = 0;
      try {
        if (o.esHistorico) sal = Math.max(0, presupCliente(o) - num(ajusteInflacionSaldo(o, data.movimientos, data.cacMensual, data.obras).cobrado));
        else sal = Math.max(0, presupCliente(o) - (certs || []).filter(c => c.obraId === o.id).reduce((a, c) => a + num(calcCert(c, o, certsDe(c.obraId), indices).neto), 0));
      } catch { }
      sal = Math.round(sal);
      return { ...filaVacia(), obra: o.nombre || "", saldo: sal ? fmtMiles(sal) : "", ajuste: "", incl: false, saldoAd: t ? fmtMiles(t) : "" };
    }) });
  };
  const setF = (i, k, v) => setNuevo(n => ({ ...n, filas: n.filas.map((f, j) => j === i ? { ...f, [k]: v } : f) }));
  const tot = (fs, k) => fs.reduce((a, f) => a + numMoney(f[k]), 0);
  function guardar() {
    const filas = nuevo.filas.filter(f => f.obra.trim() && (numMoney(f.saldo) || numMoney(f.saldoAd))).map(f => ({ obra: f.obra.trim(), saldo: numMoney(f.saldo), saldoAd: numMoney(f.saldoAd), ajuste: f.incl ? 0 : numMoney(f.ajuste), incl: !!f.incl || !numMoney(f.ajuste) }));
    if (!filas.length) { alert("Cargá al menos una obra con su saldo."); return; }
    const c = { id: uid(), fecha: nuevo.fecha || hoyISO(), titulo: (nuevo.titulo || "Saldos de obra").trim(), nota: nuevo.nota || "", filas, creado: Date.now() };
    save({ ...data, saldosParciales: [...(data.saldosParciales || []), c] });
    setNuevo(null); setAbierto(c.id);
  }
  function borrar(c) { if (!confirm(`¿Borrar el saldo parcial del ${fmtISO(c.fecha)}? No se puede deshacer.`)) return; save({ ...data, saldosParciales: (data.saldosParciales || []).filter(x => x.id !== c.id) }); }
  const th = { textAlign: "left", fontSize: 11, letterSpacing: ".08em", textTransform: "uppercase", color: T.muted, padding: "6px 4px", fontWeight: 700 };
  const td = { padding: "8px 4px", borderTop: `1px solid ${T.border}`, fontSize: 14, color: T.text };
  const tdn = { ...td, textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: 600 };
  return (<div style={{ background: T.card, borderRadius: 16, padding: 16, margin: "14px 16px 12px", boxShadow: SHDsm, borderTop: `3px solid ${BRASS}` }}>
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
      <div><div style={{ fontSize: 18, fontWeight: 700, color: T.text }}>Saldos parciales</div><div style={{ fontSize: 12.5, color: T.muted, marginTop: 2 }}>Cortes de saldo por obra, guardados con su fecha</div></div>
      {!nuevo && <button onClick={empezar} className="vv-gema" style={{ border: "none", borderRadius: 999, padding: "9px 14px", fontSize: 13, fontWeight: 700, color: "#2A1C05", cursor: "pointer" }}>+ Nuevo</button>}
    </div>
    {nuevo && <div style={{ marginTop: 12, padding: 12, borderRadius: 14, border: `1px solid ${T.border}`, background: T.bg }}>
      <div style={{ display: "flex", gap: 8 }}>
        <label style={{ flex: 1, fontSize: 12, color: T.sub }}>Fecha<input type="date" value={nuevo.fecha} onChange={e => setNuevo({ ...nuevo, fecha: e.target.value })} style={inp} /></label>
        <label style={{ flex: 2, fontSize: 12, color: T.sub }}>Título<input value={nuevo.titulo} onChange={e => setNuevo({ ...nuevo, titulo: e.target.value })} style={inp} /></label>
      </div>
      {nuevo.filas.map((f, i) => (<div key={f.id} style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${T.border}` }}>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input value={f.obra} placeholder="Obra" onChange={e => setF(i, "obra", e.target.value)} style={{ ...inpSm, flex: 1 }} />
          <button onClick={() => setNuevo(n => ({ ...n, filas: n.filas.filter((_, j) => j !== i) }))} aria-label="Quitar obra" style={{ border: `1px solid ${T.border}`, background: "transparent", color: T.sub, borderRadius: 10, padding: "8px 11px", cursor: "pointer" }}>✕</button>
        </div>
        <div style={{ display: "flex", gap: 6, marginTop: 6, alignItems: "center" }}>
          <input inputMode="numeric" value={f.saldo ? "$ " + fmtMiles(f.saldo) : ""} placeholder="Saldo de obra $" onChange={e => setF(i, "saldo", e.target.value)} style={{ ...inpSm, flex: 1 }} />
          <input inputMode="numeric" value={f.saldoAd ? "$ " + fmtMiles(f.saldoAd) : ""} placeholder="Saldo adicionales $" onChange={e => setF(i, "saldoAd", e.target.value)} style={{ ...inpSm, flex: 1 }} />
        </div>
        <div style={{ display: "flex", gap: 6, marginTop: 6, alignItems: "center" }}>
          {f.incl ? <span style={{ flex: 1, fontSize: 12.5, color: T.muted }}>Ajuste incluido en el saldo</span> : <input inputMode="numeric" value={f.ajuste ? "$ " + fmtMiles(f.ajuste) : ""} placeholder="Ajustes a la fecha $" onChange={e => setF(i, "ajuste", e.target.value)} style={{ ...inpSm, flex: 1 }} />}
        </div>
        <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12.5, color: T.sub, marginTop: 6 }}><input type="checkbox" checked={f.incl} onChange={e => setF(i, "incl", e.target.checked)} /> El ajuste ya está incluido en el saldo</label>
      </div>))}
      <button onClick={() => setNuevo(n => ({ ...n, filas: [...n.filas, filaVacia()] }))} style={{ marginTop: 10, border: `1px dashed ${T.border}`, background: "transparent", color: T.sub, borderRadius: 10, padding: "9px", width: "100%", cursor: "pointer" }}>+ Sumar otra obra</button>
      <label style={{ display: "block", fontSize: 12, color: T.sub, marginTop: 10 }}>Nota (opcional)<input value={nuevo.nota} onChange={e => setNuevo({ ...nuevo, nota: e.target.value })} style={inp} /></label>
      <div style={{ marginTop: 10, fontSize: 13.5, color: T.text }}>Saldo de obra: <b>{money(tot(nuevo.filas, "saldo"))}</b> · Saldo adicionales: <b>{money(tot(nuevo.filas, "saldoAd"))}</b> · Ajustes: <b>{money(nuevo.filas.reduce((a, f) => a + (f.incl ? 0 : numMoney(f.ajuste)), 0))}</b></div>
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <button onClick={() => setNuevo(null)} style={{ flex: 1, border: `1px solid ${T.border}`, background: "transparent", color: T.sub, borderRadius: 999, padding: 11, fontWeight: 700, cursor: "pointer" }}>Cancelar</button>
        <button onClick={guardar} className="vv-gema" style={{ flex: 2, border: "none", borderRadius: 999, padding: 11, fontWeight: 700, color: "#2A1C05", cursor: "pointer" }}>Guardar saldo parcial</button>
      </div>
    </div>}
    {!cortes.length && !nuevo && <div style={{ marginTop: 10, fontSize: 13, color: T.muted }}>Todavía no hay saldos parciales guardados.</div>}
    {cortes.map(c => { const ts = c.filas.reduce((a, f) => a + (f.saldo || 0), 0), tad = c.filas.reduce((a, f) => a + (f.saldoAd || 0), 0), ta = c.filas.reduce((a, f) => a + (f.ajuste || 0), 0), ab = abierto === c.id; return (
      <div key={c.id} style={{ marginTop: 10, borderRadius: 14, border: `1px solid ${T.border}`, overflow: "hidden" }}>
        <button onClick={() => setAbierto(ab ? null : c.id)} style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "12px 12px", background: "transparent", border: "none", cursor: "pointer", color: T.text, textAlign: "left" }}>
          <span><b style={{ fontSize: 15 }}>{c.titulo}</b><span style={{ display: "block", fontSize: 12.5, color: T.muted }}>{fmtISO(c.fecha)} · {c.filas.length} obras{ta ? " · ajustes " + money(ta) : ""}</span></span>
          <span style={{ textAlign: "right", whiteSpace: "nowrap", color: T.accent }}><span style={{ display: "block", fontWeight: 700, fontSize: 15.5 }}>{money(ts + tad + ta)} {ab ? "▴" : "▾"}</span><span style={{ display: "block", fontSize: 11.5, fontWeight: 600, color: T.sub }}>obra {money(ts)}{tad ? " · adic. " + money(tad) : ""}{ta ? " · ajustes " + money(ta) : ""}</span></span>
        </button>
        {ab && <div style={{ padding: "0 12px 12px" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr><th style={th}>Obra</th><th style={{ ...th, textAlign: "right" }}>Saldo de obra</th><th style={{ ...th, textAlign: "right" }}>Saldo adic.</th><th style={{ ...th, textAlign: "right" }}>Ajustes</th><th style={{ ...th, textAlign: "right" }}>Total</th></tr></thead>
            <tbody>{c.filas.map((f, i) => <tr key={i}><td style={td}>{f.obra}</td><td style={tdn}>{money(f.saldo)}</td><td style={{ ...tdn, fontWeight: f.saldoAd ? 600 : 400, color: f.saldoAd ? T.text : T.muted }}>{f.saldoAd ? money(f.saldoAd) : "—"}</td><td style={{ ...tdn, fontWeight: f.ajuste ? 600 : 400, color: f.ajuste ? T.text : T.muted, fontSize: f.ajuste ? 14 : 12 }}>{f.ajuste ? money(f.ajuste) : "Incluido"}</td><td style={{ ...tdn, fontWeight: 800 }}>{money((f.saldo || 0) + (f.saldoAd || 0) + (f.ajuste || 0))}</td></tr>)}
              <tr><td style={{ ...td, fontWeight: 700 }}>Total</td><td style={{ ...tdn, fontWeight: 800 }}>{money(ts)}</td><td style={{ ...tdn, fontWeight: 800 }}>{money(tad)}</td><td style={{ ...tdn, fontWeight: 800 }}>{money(ta)}</td><td style={{ ...tdn, fontWeight: 800 }}>{money(ts + tad + ta)}</td></tr></tbody></table>
          {c.nota && <div style={{ marginTop: 8, fontSize: 12.5, color: T.sub }}>{c.nota}</div>}
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}><button onClick={() => setPdfHtml({ html: htmlSaldosParcial(c), nombre: `Saldos-${c.fecha}.pdf`, titulo: c.titulo })} style={{ flex: 1, border: "none", background: "#25D366", color: "#fff", borderRadius: 10, padding: "11px", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>PDF · Guardar / WhatsApp</button></div>
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}><button onClick={() => borrar(c)} style={{ border: "none", background: "transparent", color: "#c0392b", fontSize: 12.5, cursor: "pointer" }}>Borrar este saldo parcial</button></div>
        </div>}
      </div>); })}
    {pdfHtml && <PdfOverlay html={pdfHtml.html} nombre={pdfHtml.nombre} titulo={pdfHtml.titulo} onClose={() => setPdfHtml(null)} />}
  </div>);
}

// ═══════════ PANEL BELFAST (privado)
// Todo lo que carga Belfast se guarda CIFRADO con su contraseña (AES-GCM, clave derivada con PBKDF2).
// V+V no tiene la contraseña: en la base solo queda texto ilegible. Ni la IA ni el resumen de V+V lo leen.
const BF_AUTH = "belfast_panel_auth", BF_DATA = "belfast_panel_data";
// TEMPORAL (pedido de Sebastián, 21/11): el panel de Belfast queda ABIERTO sin contraseña para analizarlo.
// Mientras esté en true entra solo con un acceso interno. Para cerrarlo: poner false y borrar ese acceso
// (así Belfast crea su propio usuario y contraseña, que V+V no conoce).
const BF_ABIERTO = true;
const BF_TMP = { u: "analisis-vv", p: "panel-abierto-temporal-2026" };
const b64de = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const deB64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function bfClave(usuario, pass, salt) {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey("raw", enc.encode(String(usuario).trim().toLowerCase() + "|" + pass), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: deB64(salt), iterations: 250000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function bfCifrar(key, obj) { const iv = crypto.getRandomValues(new Uint8Array(12)); const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(obj))); return JSON.stringify({ iv: b64de(iv), ct: b64de(new Uint8Array(ct)) }); }
async function bfDescifrar(key, txt) { const o = JSON.parse(txt); const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: deB64(o.iv) }, key, deB64(o.ct)); return JSON.parse(new TextDecoder().decode(pt)); }
async function bfLeer(k) { const r = await storage.get(k); return r && r.value ? r.value : ""; }

function BelfastPanel({ data, obras, certsDe, btnPaneles }) {
  const [auth, setAuth] = useState(null); // null = cargando, "" = no existe, string = existe
  const [key, setKey] = useState(null);
  const [bd, setBd] = useState(null);
  const [f, setF] = useState({ u: "", p: "", p2: "" });
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("presupuesto");
  const [obraId, setObraId] = useState("");
  const [estado, setEstado] = useState("");
  const [pdf, setPdf] = useState(null);
  const tGuardar = useRef(null);
  useEffect(() => { bfLeer(BF_AUTH).then(v => setAuth(v || "")).catch(() => setAuth("")); }, []);
  // panel abierto temporalmente: entra solo con el acceso interno (si Belfast ya creó el suyo, pide su clave como siempre)
  useEffect(() => { if (!BF_ABIERTO || key || auth === null) return; (async () => {
    try {
      if (auth === "") {
        const salt = b64de(crypto.getRandomValues(new Uint8Array(16))); const k = await bfClave(BF_TMP.u, BF_TMP.p, salt);
        const rec = JSON.stringify({ v: 1, salt, check: await bfCifrar(k, { ok: 1 }), tmp: 1 });
        const inicial = { empresa: "Belfast Construction Management", obras: {}, cobros: {} };
        await storage.set(BF_DATA, await bfCifrar(k, inicial)); await storage.set(BF_AUTH, rec); setAuth(rec); setKey(k); setBd(inicial); return;
      }
      const rec = JSON.parse(auth); if (!rec.tmp) return;
      const k = await bfClave(BF_TMP.u, BF_TMP.p, rec.salt); await bfDescifrar(k, rec.check);
      const txt = await bfLeer(BF_DATA); const d = txt ? await bfDescifrar(k, txt) : { obras: {}, cobros: {} };
      setKey(k); setBd({ empresa: "Belfast Construction Management", obras: {}, cobros: {}, ...d });
    } catch (e) { }
  })(); }, [auth, key]);
  useEffect(() => { if (!obraId && obras.length) setObraId(obras[0].id); }, [obras.length]);
  async function crear() {
    setErr(""); if (f.u.trim().length < 3) return setErr("El usuario tiene que tener al menos 3 letras."); if (f.p.length < 6) return setErr("La contraseña tiene que tener al menos 6 caracteres."); if (f.p !== f.p2) return setErr("Las dos contraseñas no coinciden.");
    setBusy(true);
    try {
      const ya = await bfLeer(BF_AUTH); if (ya) { setAuth(ya); setBusy(false); return setErr("Ya hay un usuario creado. Ingresá con él."); }
      const salt = b64de(crypto.getRandomValues(new Uint8Array(16))); const k = await bfClave(f.u, f.p, salt);
      const rec = JSON.stringify({ v: 1, salt, check: await bfCifrar(k, { ok: 1 }) });
      const inicial = { empresa: "Belfast Construction Management", obras: {}, cobros: {} };
      await storage.set(BF_DATA, await bfCifrar(k, inicial)); await storage.set(BF_AUTH, rec);
      setAuth(rec); setKey(k); setBd(inicial); setF({ u: "", p: "", p2: "" });
    } catch (e) { setErr("No se pudo crear. Revisá la conexión y probá de nuevo."); }
    setBusy(false);
  }
  async function entrar() {
    setErr(""); setBusy(true);
    try {
      const rec = JSON.parse(await bfLeer(BF_AUTH) || auth); const k = await bfClave(f.u, f.p, rec.salt);
      try { await bfDescifrar(k, rec.check); } catch { setBusy(false); return setErr("Usuario o contraseña incorrectos."); }
      const txt = await bfLeer(BF_DATA); const d = txt ? await bfDescifrar(k, txt) : { obras: {}, cobros: {} };
      setKey(k); setBd({ empresa: "Belfast Construction Management", obras: {}, cobros: {}, ...d }); setF({ u: "", p: "", p2: "" });
    } catch (e) { setErr("No se pudo abrir. Revisá la conexión y probá de nuevo."); }
    setBusy(false);
  }
  async function olvide() {
    if (!confirm("Si olvidaste la contraseña no hay forma de recuperar lo cargado: nadie la tiene, ni V+V.\n\n¿Borrar el panel de Belfast y crear un usuario nuevo?")) return;
    if (prompt('Para confirmar escribí BORRAR') !== "BORRAR") return;
    await storage.set(BF_AUTH, ""); await storage.set(BF_DATA, ""); setAuth(""); setErr("");
  }
  function cambiar(nuevo) {
    setBd(nuevo); setEstado("Guardando…");
    clearTimeout(tGuardar.current);
    tGuardar.current = setTimeout(async () => { try { await storage.set(BF_DATA, await bfCifrar(key, nuevo)); setEstado("Guardado ✓"); setTimeout(() => setEstado(""), 1800); } catch { setEstado("No se pudo guardar"); } }, 700);
  }
  function salir() { if (BF_ABIERTO) return; setKey(null); setBd(null); }

  const encab = <Encabezado titulo={bd?.empresa || "Belfast"} sub="Panel privado" marca="B" logo={bd?.logo}>
    {key && !BF_ABIERTO && <button className="vv-rbtn" title="Cerrar sesión" onClick={salir}>⏻</button>}
    {btnPaneles}
  </Encabezado>;

  if (!key) {
    const nuevo = auth === "";
    return <>{encab}
      <div style={{ maxWidth: 440, margin: "0 auto", padding: "10vh 18px 40px" }}>
        <div style={{ fontSize: 11, letterSpacing: ".14em", textTransform: "uppercase", color: T.muted, fontWeight: 700 }}>Belfast · Panel privado</div>
        <h1 style={{ fontSize: 30, lineHeight: 1.1, margin: "6px 0 8px", color: T.text }}>{auth === null ? "Cargando…" : nuevo ? "Creá tu acceso" : "Entrá a tu panel"}</h1>
        {auth !== null && <>
          <div style={{ fontSize: 14, color: T.sub, lineHeight: 1.45, marginBottom: 14 }}>{nuevo ? "Es la primera vez. Elegí un usuario y una contraseña: quedan solo en tu poder. V+V no los conoce y no puede ver tus montos." : "Ingresá tu usuario y contraseña."}</div>
          <Field label="Usuario"><input value={f.u} onChange={e => setF({ ...f, u: e.target.value })} autoCapitalize="none" autoComplete="username" style={inp} /></Field>
          <Field label="Contraseña"><input type="password" value={f.p} onChange={e => setF({ ...f, p: e.target.value })} autoComplete={nuevo ? "new-password" : "current-password"} onKeyDown={e => { if (e.key === "Enter" && !nuevo) entrar(); }} style={inp} /></Field>
          {nuevo && <Field label="Repetí la contraseña"><input type="password" value={f.p2} onChange={e => setF({ ...f, p2: e.target.value })} autoComplete="new-password" onKeyDown={e => { if (e.key === "Enter") crear(); }} style={inp} /></Field>}
          {err && <div style={{ color: "#D03A2F", fontSize: 13, margin: "4px 0 10px" }}>{err}</div>}
          <button disabled={busy} onClick={nuevo ? crear : entrar} className="vv-gema" style={{ width: "100%", borderRadius: 999, padding: "14px", fontSize: 16, fontWeight: 700, cursor: "pointer" }}>{busy ? "…" : nuevo ? "Crear y entrar" : "Entrar"}</button>
          <div style={{ fontSize: 12, color: T.muted, marginTop: 14, lineHeight: 1.45, border: `1px dashed ${T.border}`, borderRadius: 10, padding: "8px 10px" }}>{nuevo ? "Guardala bien: si la olvidás no se puede recuperar (nadie más la tiene)." : <>¿Olvidaste la contraseña? <button onClick={olvide} style={{ background: "none", border: "none", color: T.accent, textDecoration: "underline", cursor: "pointer", padding: 0, fontSize: 12 }}>Empezar de cero</button></>}</div>
        </>}
      </div>
    </>;
  }

  const obra = obras.find(o => o.id === obraId);
  const bo = (bd.obras || {})[obraId] || {};
  const setBo = (patch) => cambiar({ ...bd, obras: { ...(bd.obras || {}), [obraId]: { ...bo, ...patch } } });
  const rubros = (obra?.rubros || []);
  const montoR = (r) => num((bo.rubros || {})[r.id]);
  const totalB = rubros.reduce((s, r) => s + montoR(r), 0);
  const cs = obra ? certsDe(obra.id) : [];
  const selObra = <ObraPicker obras={obras} value={obraId} onChange={e => setObraId(e.target.value)} ayuda={tab === "certs" ? "Estos son los certificados de esta obra." : "Tu presupuesto de esta obra."} />;
  const card = { background: T.card, borderRadius: 18, padding: "14px 16px", marginBottom: 12, boxShadow: SHD, WebkitBackdropFilter: "blur(18px) saturate(1.6)", backdropFilter: "blur(18px) saturate(1.6)" };
  const pct0 = (v) => Math.round(v) + "%";

  const pv = pagosObra(obra, cs, data);
  const pagos = Object.fromEntries(Object.entries(pv.m).map(([k, v]) => [k, v.pct]));
  function certB(c) {
    const det = detalleRubros(c, obra, cs);
    const filas = det.map(d => { const m = montoR({ id: d.id }); return { ...d, monto: m, este: m * d.per / 100, acumM: m * d.pctAcum / 100, resta: m * (1 - d.pctAcum / 100) }; });
    const este = filas.reduce((s, x) => s + x.este, 0), acum = filas.reduce((s, x) => s + x.acumM, 0);
    const pPag = pagos[c.id] || 0;
    return { filas, este, acum, resta: totalB - acum, pEste: totalB > 0 ? este / totalB * 100 : 0, pAcum: totalB > 0 ? acum / totalB * 100 : 0, pPag, aCobrar: este * pPag / 100 };
  }
  function pdfCert(c, n) {
    const x = certB(c); const emp = (bd.empresa || "Belfast Construction Management");
    const logo = bd.logo ? `<img src="${bd.logo}" style="height:42px;width:42px;object-fit:contain;background:#fff;border-radius:8px;padding:2px;margin-right:10px"/>` : "";
    const rows = x.filas.filter(r => r.monto > 0).map(r => `<tr><td>${r.nombre}</td><td class="rgt">${money(r.monto)}</td><td class="ctr">${pct0(r.per)}</td><td class="ctr">${pct0(r.pctAcum)}</td><td class="rgt"><b>${money(r.este)}</b></td><td class="rgt">${money(r.resta)}</td></tr>`).join("");
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Certificado ${n} · ${obra.nombre}</title><style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:'Playfair Display',Georgia,serif;color:#17181C;padding:0 0 34px}.head{background:#111;color:#fff;padding:20px 36px;border-bottom:4px solid #B0894F;display:flex;justify-content:space-between;align-items:center}.brand{display:flex;align-items:center;font-size:20px;font-weight:800;letter-spacing:.04em}.doc{text-align:right;font-size:11px;color:#d8d2c6}.doc b{display:block;font-size:15px;color:#fff}.wrap{padding:0 36px}.meta{display:flex;justify-content:space-between;gap:14px;margin:20px 0 8px;font-size:12.5px;flex-wrap:wrap}.meta span{color:#6A6E77}h2{font-size:11.5px;color:#6A6E77;text-transform:uppercase;letter-spacing:1px;margin:18px 0 8px;border-bottom:1px solid #E3E1DC;padding-bottom:5px}table{width:100%;border-collapse:collapse;font-size:12px}th{background:#F3EDE2;color:#7A5A22;text-align:left;padding:7px 8px;font-size:10px;text-transform:uppercase}td{padding:7px 8px;border-bottom:1px solid #EFECE6}.ctr{text-align:center}.rgt{text-align:right}.boxes{display:flex;gap:10px;margin:16px 0}.box{flex:1;border:1px solid #E3D6BF;background:#FBF7F0;border-radius:10px;padding:10px 12px}.box small{display:block;font-size:10px;color:#6A6E77;text-transform:uppercase;letter-spacing:.06em}.box b{font-size:17px}.box i{display:block;font-style:normal;font-size:11px;color:#7A5A22;margin-top:2px}.foot{display:flex;justify-content:space-between;margin-top:60px;font-size:11px;color:#6A6E77}.foot div{width:230px;border-top:1px solid #17181C;padding-top:6px;text-align:center}@media(max-width:620px){.head{padding:16px 14px}.brand{font-size:16px}.wrap{padding:0 12px}.boxes{flex-wrap:wrap}.box{min-width:45%}table{font-size:10.5px}td,th{padding:6px 4px}.foot div{width:45%}}</style><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div class="head"><div class="brand">${logo}${emp}</div><div class="doc"><b>CERTIFICADO DE OBRA N° ${n}</b>Fecha: ${fmtISO(c.fecha)}</div></div><div class="wrap"><div class="meta"><div><span>Obra:</span> <b>${obra.nombre}</b></div><div><span>Propietario:</span> <b>${bo.propietario || "—"}</b></div>${(() => { const m2 = bo.m2 != null && bo.m2 !== "" ? numMoney(bo.m2) : numMoney(obra.m2), usd = numMoney(bo.usdM2); return m2 && usd ? `<div><span>Superficie:</span> <b>${fmtMiles(m2)} m² · U$s ${fmtMiles(usd)} por m² · Total U$s ${fmtMiles(Math.round(m2 * usd))}</b></div>` : ""; })()}</div><div class="boxes"><div class="box"><small>Este certificado</small><b>${money(x.este)}</b><i>${pct0(x.pEste)} de la obra</i></div><div class="box"><small>Avance general</small><b>${money(x.acum)}</b><i>${pct0(x.pAcum)} de la obra</i></div><div class="box"><small>Resta</small><b>${money(x.resta)}</b><i>${pct0(100 - x.pAcum)} de la obra</i></div></div><h2>Detalle por rubro</h2><table><thead><tr><th>Rubro</th><th class="rgt">Presupuesto</th><th class="ctr">Este cert.</th><th class="ctr">Acumulado</th><th class="rgt">Importe</th><th class="rgt">Resta</th></tr></thead><tbody>${rows || `<tr><td colspan="6">Sin montos cargados en el presupuesto.</td></tr>`}</tbody></table><table style="margin-top:8px"><tr><td class="rgt">Presupuesto total</td><td class="rgt" style="width:150px"><b>${money(totalB)}</b></td></tr><tr><td class="rgt" style="font-size:15px"><b>TOTAL ESTE CERTIFICADO</b></td><td class="rgt" style="font-size:17px"><b>${money(x.este)}</b></td></tr>${x.pPag < 99.5 ? `<tr><td class="rgt" style="font-size:15px"><b>A ABONAR EN ESTA ENTREGA (${pct0(x.pPag)})</b></td><td class="rgt" style="font-size:17px;color:#9a6b2c"><b>${money(x.aCobrar)}</b></td></tr>` : ""}</table><div class="foot"><div>${emp}</div><div>Propietario${bo.propietario ? "<br><b style='color:#17181C'>" + bo.propietario + "</b>" : ""}</div></div></div></body></html>`;
    setPdf(html);
  }

  return <>{encab}{BF_ABIERTO && <div style={{ maxWidth: 900, margin: "8px auto 0", padding: "8px 14px", borderRadius: 12, background: "rgba(200,70,62,.14)", border: "1px solid rgba(200,70,62,.5)", color: T.text, fontSize: 13 }}>Panel abierto temporalmente, sin contraseña, para analizarlo. Cuando lo cerremos, Belfast crea su propia clave.</div>}
    <div className="vv-body" style={{ padding: "14px 16px calc(112px + env(safe-area-inset-bottom,0px))", maxWidth: 820 }}>
      {estado && <div style={{ position: "fixed", top: "calc(84px + env(safe-area-inset-top))", left: "50%", transform: "translateX(-50%)", zIndex: 70, background: T.page, color: T.text, borderRadius: 999, padding: "6px 14px", fontSize: 12.5, fontWeight: 700, boxShadow: SHD }}>{estado}</div>}
      {!obras.length && <div style={card}>Todavía no hay obras cargadas por V+V.</div>}
      {obra && tab !== "ajustes" && selObra}
      {obra && tab === "presupuesto" && <>
        <div style={card}>
          <div style={{ fontSize: 11, letterSpacing: ".12em", textTransform: "uppercase", color: T.muted, fontWeight: 700, marginBottom: 6 }}>Tu presupuesto al propietario</div>
          <div style={{ fontSize: 13, color: T.sub, lineHeight: 1.45, marginBottom: 12 }}>Cargá cuánto le cobrás al propietario por cada rubro que hace V+V. Cuando V+V certifica un % de un rubro, acá se arma tu certificado con ese mismo % sobre tus valores.</div>
          <Field label="Propietario"><input value={bo.propietario || ""} onChange={e => setBo({ propietario: e.target.value })} placeholder="Nombre del propietario" style={inp} /></Field>
          {(() => { const m2 = bo.m2 != null && bo.m2 !== "" ? numMoney(bo.m2) : numMoney(obra.m2), usd = numMoney(bo.usdM2), tc = numMoney(bo.tc), totUsd = m2 * usd, totArs = totUsd * tc;
            return <div style={{ background: T.bg, borderRadius: 14, padding: "12px", margin: "4px 0 12px" }}>
              <div style={{ fontSize: 11, letterSpacing: ".12em", textTransform: "uppercase", color: T.accent, fontWeight: 800, marginBottom: 8 }}>Precio por m²</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8 }}>
                <Field label="Metros²"><input value={m2 ? fmtMiles(m2) : ""} onChange={e => { const v = numMoney(e.target.value.replace(/m²/g, "")); setBo(v && usd && tc ? { m2: v } : { m2: v, rubros: {} }); }} inputMode="numeric" placeholder="m²" style={{ ...inpSm, width: "100%", minWidth: 0, boxSizing: "border-box" }} /></Field>
                <Field label="U$s por m²"><input value={usd ? "U$s " + fmtMiles(usd) : ""} onChange={e => { const v = numMoney(e.target.value.replace(/^U\$s\s*/, "")); setBo(v && m2 && tc ? { usdM2: v } : { usdM2: v, rubros: {} }); }} inputMode="numeric" placeholder="U$s" style={{ ...inpSm, width: "100%", minWidth: 0, boxSizing: "border-box" }} /></Field>
                <Field label="Dólar ($ por U$s)"><input value={tc ? "$ " + fmtMiles(tc) : ""} onChange={e => { const v = numMoney(e.target.value); setBo(v && m2 && usd ? { tc: v } : { tc: v, rubros: {} }); }} inputMode="numeric" placeholder="$" style={{ ...inpSm, width: "100%", minWidth: 0, boxSizing: "border-box" }} /></Field>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 4 }}>
                <Box t="Total en dólares" v={totUsd ? "U$s " + fmtMiles(Math.round(totUsd)) : "—"} />
                <Box t="Total en pesos" v={totArs ? money(totArs) : "—"} />
              </div>
              {tc > 0 && usd > 0 && <div style={{ fontSize: 12, color: T.muted, marginTop: 6 }}>U$s {fmtMiles(usd)} por m² = {money(usd * tc)} por m²</div>}
              {totArs > 0 && <button onClick={() => { if (totalB > 0 && !confirm("Esto reemplaza los montos de todos los rubros con el total en pesos. ¿Seguir?")) return; setBo({ rubros: Object.fromEntries(rubros.map(r => [r.id, Math.round(totArs * num(r.pct) / 100)])) }); }} className="vv-gema" style={{ width: "100%", marginTop: 10, borderRadius: 999, padding: "11px", fontWeight: 700, cursor: "pointer" }}>Repartir {money(totArs)} en los rubros</button>}
            </div>; })()}
        </div>
        <div style={card}>
          {rubros.map(r => <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
            <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 14, fontWeight: 600 }}>{r.nombre}</div><div style={{ fontSize: 11.5, color: T.muted }}>{totalB > 0 ? pct0(montoR(r) / totalB * 100) + " de tu presupuesto" : ""}</div></div>
            <input value={montoR(r) ? "$ " + fmtMiles(montoR(r)) : ""} onChange={e => setBo({ rubros: { ...(bo.rubros || {}), [r.id]: numMoney(e.target.value) } })} inputMode="numeric" placeholder="$ 0" style={{ ...inpSm, width: 150, textAlign: "right" }} />
          </div>)}
          <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 12, fontSize: 16 }}><b>Total</b><b style={{ color: T.accent }}>{money(totalB)}</b></div>
        </div>
      </>}
      {obra && tab === "certs" && <>
        {!cs.length && <div style={card}>V+V todavía no emitió certificados de esta obra.</div>}
        {cs.length > 0 && <div style={card}>
          <div style={{ fontSize: 11, letterSpacing: ".12em", textTransform: "uppercase", color: T.accent, fontWeight: 800, marginBottom: 8 }}>Tu cuenta con V+V en esta obra</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8 }}>
            <Box t="Certificado por V+V" v={money(pv.r.totNeto + pv.r.anticipo)} /><Box t="Pagado a V+V" v={money(pv.r.cobrado)} /><Box t="Saldo a pagar" v={money(Math.max(0, pv.r.totNeto + pv.r.anticipo - pv.r.cobrado))} />
          </div>
          {pv.r.anticipo > 0 && <div style={{ fontSize: 12.5, color: T.sub, marginTop: 8 }}>Incluye el anticipo de {money(pv.r.anticipo)} ({pv.r.antPag >= pv.r.anticipo ? "pagado" : "pagado " + money(pv.r.antPag)}).</div>}
          {pv.r.cobrado === 0 && <div style={{ fontSize: 12.5, color: T.warn, marginTop: 8 }}>V+V todavía no registró pagos de esta obra.</div>}
          <div style={{ fontSize: 11.5, color: T.muted, marginTop: 6 }}>Se actualiza solo con los pagos que V+V registra.</div>
        </div>}
        {cs.length > 0 && (() => { const L = cs.map(c => ({ c, x: certB(c), cob: (bd.cobros || {})[c.id] })); const tot = L.reduce((t, k) => t + k.x.este, 0), habil = L.reduce((t, k) => t + k.x.aCobrar, 0), cobr = L.filter(k => k.cob).reduce((t, k) => t + k.x.este, 0);
          return <div style={card}>
            <div style={{ fontSize: 11, letterSpacing: ".12em", textTransform: "uppercase", color: T.accent, fontWeight: 800, marginBottom: 8 }}>Tu cuenta con el propietario</div>
            {totalB === 0 ? <div style={{ fontSize: 13, color: T.warn }}>Cargá tu presupuesto (pestaña Presupuesto) para ver cuánto te debería haber pagado el propietario.</div> : <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8 }}>
                <Box t="Debería haberte pagado (según avance)" v={money(tot)} /><Box t="Cobrado al propietario" v={money(cobr)} /><Box t="Saldo a cobrar" v={money(Math.max(0, tot - cobr))} />
              </div>
              <div style={{ fontSize: 12.5, color: T.sub, marginTop: 8 }}>Suma de tus {L.length} certificados · avance {pct0(totalB > 0 ? tot / totalB * 100 : 0)} de tu presupuesto de {money(totalB)}.</div>
              {habil < tot - 1 && <div style={{ fontSize: 12.5, color: T.sub, marginTop: 4 }}>Con el mismo % que le pagaste a V+V, hoy corresponde cobrar {money(habil)}{cobr < habil ? ` (te faltan ${money(habil - cobr)})` : ""}.</div>}
            </>}
          </div>; })()}
        {totalB === 0 && cs.length > 0 && <div style={{ ...card, color: T.warn }}>Primero cargá tu presupuesto (pestaña Presupuesto) para ver los importes.</div>}
        {cs.slice().reverse().map(c => { const n = cs.findIndex(x => x.id === c.id) + 1; const x = certB(c); const cob = (bd.cobros || {})[c.id]; return <div key={c.id} style={card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
            <div><div style={{ fontSize: 11, color: T.muted, letterSpacing: ".1em", textTransform: "uppercase", fontWeight: 700 }}>Cert. N° {n} · {fmtISO(c.fecha)}</div><div style={{ fontSize: 22, fontWeight: 700, color: T.accent, marginTop: 2 }}>{money(x.este)}</div></div>
            <button onClick={() => pdfCert(c, n)} className="vv-gema" style={{ borderRadius: 999, padding: "8px 14px", fontSize: 12.5, fontWeight: 700, cursor: "pointer", flexShrink: 0 }}>📄 PDF</button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8, marginTop: 10 }}>
            <Box t="Este certificado" v={pct0(x.pEste)} /><Box t="Avance general" v={pct0(x.pAcum)} /><Box t="Resta" v={money(x.resta)} />
          </div>
          <div style={{ marginTop: 10, borderRadius: 14, padding: "10px 12px", background: x.pPag >= 99.5 ? "rgba(31,138,76,.12)" : x.pPag > 0 ? "rgba(205,125,60,.12)" : "rgba(200,70,62,.10)", border: `1px solid ${x.pPag >= 99.5 ? "rgba(31,138,76,.45)" : x.pPag > 0 ? "rgba(205,125,60,.45)" : "rgba(200,70,62,.35)"}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}><span style={{ fontSize: 13, color: T.sub, fontWeight: 600 }}>Pagado a V+V de este certificado</span><b style={{ fontSize: 20 }}>{pct0(x.pPag)}</b></div>
            {pv.m[c.id] && <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 6, fontSize: 12.5, margin: "6px 0 2px" }}><div><span style={{ color: T.muted }}>Certificado V+V</span><br /><b>{money(pv.m[c.id].neto)}</b></div><div><span style={{ color: T.muted }}>Pagado</span><br /><b>{money(pv.m[c.id].pag)}</b></div><div><span style={{ color: T.muted }}>Falta pagar</span><br /><b>{money(pv.m[c.id].neto - pv.m[c.id].pag)}</b></div></div>}
            <div style={{ height: 6, borderRadius: 99, background: T.border, overflow: "hidden", margin: "6px 0 8px" }}><i style={{ display: "block", height: "100%", width: Math.min(100, x.pPag) + "%", background: x.pPag >= 99.5 ? "#1F8A4C" : "#CD7D3C" }} /></div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 14 }}><span>A cobrar al propietario (mismo %)</span><b style={{ color: T.accent }}>{money(x.aCobrar)}</b></div>
            {x.pPag < 99.5 && <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12.5, color: T.muted, marginTop: 3 }}><span>Queda para cuando termines de pagar</span><span>{money(x.este - x.aCobrar)}</span></div>}
          </div>
          <details style={{ marginTop: 10 }}><summary style={{ cursor: "pointer", fontSize: 13, color: T.sub, fontWeight: 600 }}>Ver por rubro</summary>
            {x.filas.filter(r => r.per > 0 || r.pctAcum > 0).map(r => <div key={r.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13, padding: "6px 0", borderBottom: `1px solid ${T.border}` }}><span style={{ minWidth: 0 }}>{r.nombre}<br /><span style={{ color: T.muted, fontSize: 11.5 }}>{pct0(r.per)} este cert. · {pct0(r.pctAcum)} acumulado</span></span><b style={{ whiteSpace: "nowrap" }}>{money(r.este)}</b></div>)}
          </details>
          <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, fontSize: 13, color: T.sub }}><input type="checkbox" checked={!!cob} onChange={e => cambiar({ ...bd, cobros: { ...(bd.cobros || {}), [c.id]: e.target.checked ? hoyISO() : undefined } })} style={{ width: 20, height: 20 }} />{cob ? `Cobrado al propietario (${fmtISO(cob)})` : "Marcar como cobrado al propietario"}</label>
        </div>; })}
      </>}
      {tab === "ajustes" && <div style={card}>
        <Field label="Nombre de tu empresa (sale en el PDF)"><input value={bd.empresa || ""} onChange={e => cambiar({ ...bd, empresa: e.target.value })} style={inp} /></Field>
        <Field label="Logo (sale en el PDF)"><input type="file" accept="image/*" onChange={async e => { const fl = e.target.files && e.target.files[0]; if (!fl) return; setEstado("Subiendo…"); const u = await subirArchivo(fl); if (u) cambiar({ ...bd, logo: u }); else setEstado("No se pudo subir"); }} style={{ ...inp, padding: 10 }} /></Field>
        {bd.logo && <img src={bd.logo} style={{ height: 56, borderRadius: 10, background: "#fff", padding: 4 }} />}
        <div style={{ fontSize: 12.5, color: T.muted, lineHeight: 1.5, marginTop: 12 }}>Tus datos se guardan cifrados con tu contraseña. V+V solo ve un texto ilegible. Si cerrás la app, te la vuelve a pedir.</div>
      </div>}
    </div>
    <NavInferior actual={tab} onIr={setTab} items={[["presupuesto", "Presupuesto", "presupuesto"], ["certs", "Certificados", "certs"], ["ajustes", "Ajustes", "ajustes"]]} />
    {pdf && <PdfOverlay html={pdf} onClose={() => setPdf(null)} nombre="Belfast-certificado.pdf" />}
  </>;
}
function RepartirTotal({ rubros, onRepartir }) {
  const [v, setV] = useState("");
  return <div style={{ background: T.bg, borderRadius: 14, padding: "10px 12px" }}>
    <div style={{ fontSize: 12, color: T.sub, marginBottom: 6 }}>¿Tenés solo el total? Escribilo y lo reparto según las incidencias de cada rubro (después podés corregir cada uno).</div>
    <div style={{ display: "flex", gap: 8 }}><input value={v} onChange={e => setV(fmtMiles(e.target.value))} inputMode="numeric" placeholder="$ Total" style={{ ...inpSm, flex: 1 }} /><button onClick={() => { const t = numMoney(v); if (!t) return; if (confirm("Esto reemplaza los montos de todos los rubros. ¿Seguir?")) { onRepartir(t); setV(""); } }} className="vv-gema" style={{ borderRadius: 999, padding: "0 16px", fontWeight: 700, cursor: "pointer" }}>Repartir</button></div>
  </div>;
}

// ═══════════ 1 · PRESUPUESTO
// Colores fijos para los gráficos de rubros — se repiten en orden si hay
// más rubros que colores.
const RUBRO_COLORS = ["#B0894F", "#1B3A5B", "#3DDC84", "#D97706", "#7C3AED", "#DC2626", "#0891B2", "#DB2777", "#65A30D", "#4338CA", "#EA580C", "#0D9488"];
// Gráfico de torta (SVG puro, sin librerías) — sirve tanto en pantalla como
// pegado dentro de un PDF (srcDoc de iframe), porque es SVG plano.
function GraficoTortaRubros({ rubros, size = 190 }) {
  const total = rubros.reduce((s, r) => s + Math.max(0, num(r.pct)), 0) || 1;
  const cx = size / 2, cy = size / 2, rad = size / 2 - 4;
  let acumAngulo = -90;
  const slices = rubros.map((r, i) => {
    const pct = Math.max(0, num(r.pct)) / total;
    const angulo = pct * 360;
    const x1 = cx + rad * Math.cos((acumAngulo * Math.PI) / 180);
    const y1 = cy + rad * Math.sin((acumAngulo * Math.PI) / 180);
    const finAngulo = acumAngulo + angulo;
    const x2 = cx + rad * Math.cos((finAngulo * Math.PI) / 180);
    const y2 = cy + rad * Math.sin((finAngulo * Math.PI) / 180);
    const largeArc = angulo > 180 ? 1 : 0;
    const d = pct >= 0.999 ? `M ${cx} ${cy - rad} A ${rad} ${rad} 0 1 1 ${cx - 0.01} ${cy - rad} Z` : `M ${cx} ${cy} L ${x1} ${y1} A ${rad} ${rad} 0 ${largeArc} 1 ${x2} ${y2} Z`;
    acumAngulo = finAngulo;
    return { d, color: RUBRO_COLORS[i % RUBRO_COLORS.length], nombre: r.nombre, pct: num(r.pct) };
  });
  return (<svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>{slices.map((s, i) => <path key={i} d={s.d} fill={s.color} stroke="#fff" strokeWidth={1.5} />)}</svg>);
}
// Gráfico de barras horizontales (SVG puro) — una fila por rubro, ordenadas
// de mayor a menor incidencia.
function GraficoBarrasRubros({ rubros, width = 300 }) {
  const ordenados = rubros.slice().sort((a, b) => num(b.pct) - num(a.pct));
  const max = Math.max(1, ...ordenados.map(r => num(r.pct)));
  const filaAlto = 26, labelAncho = 108, barMax = width - labelAncho - 44;
  return (<svg width={width} height={ordenados.length * filaAlto} viewBox={`0 0 ${width} ${ordenados.length * filaAlto}`}>
    {ordenados.map((r, i) => {
      const w = (num(r.pct) / max) * barMax;
      const y = i * filaAlto;
      return (<g key={i}>
        <text x={labelAncho - 6} y={y + filaAlto / 2 + 4} textAnchor="end" fontSize="10.5" fill="#5B6B7F">{(r.nombre || "—").length > 16 ? (r.nombre || "").slice(0, 15) + "…" : r.nombre}</text>
        <rect x={labelAncho} y={y + 5} width={Math.max(2, w)} height={filaAlto - 10} rx={3} fill={RUBRO_COLORS[rubros.indexOf(r) % RUBRO_COLORS.length]} />
        <text x={labelAncho + w + 6} y={y + filaAlto / 2 + 4} fontSize="10.5" fontWeight="700" fill="#1B3A5B">{num(r.pct).toFixed(1)}%</text>
      </g>);
    })}
  </svg>);
}
// Referencia (colores + nombre) para acompañar la torta.
function ReferenciaRubros({ rubros, small }) {
  return (<div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
    {rubros.map((r, i) => (<div key={i} style={{ display: "flex", alignItems: "center", gap: 7 }}>
      <span style={{ width: 10, height: 10, borderRadius: 3, background: RUBRO_COLORS[i % RUBRO_COLORS.length], flexShrink: 0 }} />
      <span style={{ fontSize: small ? 11.5 : 12.5, color: "#3A4658" }}>{r.nombre || "—"} <b style={{ color: "#1B3A5B" }}>{num(r.pct).toFixed(1)}%</b></span>
    </div>))}
  </div>);
}
// Igual que GraficoTortaRubros/GraficoBarrasRubros pero como texto SVG
// (para pegar directo dentro de un PDF armado con string HTML, donde no
// se pueden usar componentes de React).
function svgTortaRubrosHTML(rubros, size = 170) {
  const total = rubros.reduce((s, r) => s + Math.max(0, num(r.pct)), 0) || 1;
  const cx = size / 2, cy = size / 2, rad = size / 2 - 4;
  let acumAngulo = -90;
  const paths = rubros.map((r, i) => {
    const pct = Math.max(0, num(r.pct)) / total;
    const angulo = pct * 360;
    const x1 = cx + rad * Math.cos((acumAngulo * Math.PI) / 180), y1 = cy + rad * Math.sin((acumAngulo * Math.PI) / 180);
    const finAngulo = acumAngulo + angulo;
    const x2 = cx + rad * Math.cos((finAngulo * Math.PI) / 180), y2 = cy + rad * Math.sin((finAngulo * Math.PI) / 180);
    const largeArc = angulo > 180 ? 1 : 0;
    const d = pct >= 0.999 ? `M ${cx} ${cy - rad} A ${rad} ${rad} 0 1 1 ${cx - 0.01} ${cy - rad} Z` : `M ${cx} ${cy} L ${x1} ${y1} A ${rad} ${rad} 0 ${largeArc} 1 ${x2} ${y2} Z`;
    acumAngulo = finAngulo;
    return `<path d="${d}" fill="${RUBRO_COLORS[i % RUBRO_COLORS.length]}" stroke="#fff" stroke-width="1.5"/>`;
  }).join("");
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${paths}</svg>`;
}
function svgBarrasRubrosHTML(rubros, width = 320) {
  const ordenados = rubros.slice().sort((a, b) => num(b.pct) - num(a.pct));
  const max = Math.max(1, ...ordenados.map(r => num(r.pct)));
  const filaAlto = 24, labelAncho = 108, barMax = width - labelAncho - 44;
  const filas = ordenados.map((r, i) => {
    const w = (num(r.pct) / max) * barMax, y = i * filaAlto;
    const color = RUBRO_COLORS[rubros.indexOf(r) % RUBRO_COLORS.length];
    const nombreCorto = (r.nombre || "—").length > 16 ? (r.nombre || "").slice(0, 15) + "…" : (r.nombre || "—");
    return `<text x="${labelAncho - 6}" y="${y + filaAlto / 2 + 4}" text-anchor="end" font-size="10" fill="#5B6B7F">${nombreCorto}</text><rect x="${labelAncho}" y="${y + 4}" width="${Math.max(2, w)}" height="${filaAlto - 8}" rx="3" fill="${color}"/><text x="${labelAncho + w + 6}" y="${y + filaAlto / 2 + 4}" font-size="10" font-weight="700" fill="#1B3A5B">${num(r.pct).toFixed(1)}%</text>`;
  }).join("");
  return `<svg width="${width}" height="${ordenados.length * filaAlto}" viewBox="0 0 ${width} ${ordenados.length * filaAlto}">${filas}</svg>`;
}
function graficoRubrosPresupuestoHTML(rubros) {
  const activos = (rubros || []).filter(r => num(r.pct) > 0);
  if (activos.length === 0) return "";
  const referencia = activos.map((r, i) => `<div style="display:flex;align-items:center;gap:7px;margin-bottom:5px"><span style="width:10px;height:10px;border-radius:3px;background:${RUBRO_COLORS[i % RUBRO_COLORS.length]};flex-shrink:0;display:inline-block"></span><span style="font-size:11.5px;color:#3A4658">${r.nombre || "—"} <b style="color:#1B3A5B">${num(r.pct).toFixed(1)}%</b></span></div>`).join("");
  return `<div class="nb" style="page-break-inside:avoid;break-inside:avoid"><h2>Incidencia de cada rubro</h2><div style="display:flex;gap:18px;align-items:flex-start;margin-bottom:10px"><div style="flex:0 0 235px"><div style="margin-bottom:10px">${svgTortaRubrosHTML(activos, 150)}</div>${referencia}</div><div style="flex:1;min-width:0">${svgBarrasRubrosHTML(activos, 320)}</div></div></div>`;
}
// Gráfico de barras del CERTIFICADO: una barra por rubro, dividida entre lo
// ya certificado (acumulado, en dorado) y lo que resta (en gris) — para ver
// de un vistazo qué rubro está completo y cuál falta.
function svgBarrasCertificadoHTML(det, width = 320) {
  const filaAlto = 30, labelAncho = 110, barMax = width - labelAncho - 14;
  const filas = det.map((d, i) => {
    const y = i * filaAlto;
    const wAcum = (Math.min(100, d.pctAcum) / 100) * barMax;
    const wResta = barMax - wAcum;
    const nombreCorto = (d.nombre || "—").length > 17 ? (d.nombre || "").slice(0, 16) + "…" : (d.nombre || "—");
    return `<text x="${labelAncho - 6}" y="${y + filaAlto / 2 - 2}" text-anchor="end" font-size="10" fill="#5B6B7F">${nombreCorto}</text>
      <rect x="${labelAncho}" y="${y + 3}" width="${barMax}" height="14" rx="3" fill="#EEF1F5"/>
      <rect x="${labelAncho}" y="${y + 3}" width="${Math.max(0, wAcum)}" height="14" rx="3" fill="#B0894F"/>
      <text x="${labelAncho + barMax + 6}" y="${y + 14}" font-size="9.5" font-weight="700" fill="#1B3A5B">${d.pctAcum.toFixed(0)}%</text>`;
  }).join("");
  return `<svg width="${width + 34}" height="${det.length * filaAlto}" viewBox="0 0 ${width + 34} ${det.length * filaAlto}">${filas}</svg>`;
}
function graficoCertificadoHTML(det) {
  if (!det || det.length === 0) return "";
  return `<h2>Avance por rubro</h2><div style="display:flex;align-items:center;gap:10px;margin-bottom:6px;font-size:10.5px;color:#5B6B7F"><span style="display:inline-flex;align-items:center;gap:5px"><span style="width:10px;height:10px;background:#B0894F;border-radius:2px;display:inline-block"></span>Certificado</span><span style="display:inline-flex;align-items:center;gap:5px"><span style="width:10px;height:10px;background:#EEF1F5;border-radius:2px;display:inline-block;border:1px solid #ddd"></span>Resta</span></div><div style="margin-bottom:10px">${svgBarrasCertificadoHTML(det)}</div>`;
}
/* ═══ Adicionales de obra: se calculan (cantidad × precio) y suman al presupuesto → "Presupuesto con adicionales" */
const cantNum = (v) => { const n = parseFloat(String(v == null ? "" : v).replace(/\./g, "").replace(",", ".")); return isFinite(n) ? n : 0; };
const adicionalesTotal = (o) => (o?.adicionales || []).reduce((a, x) => a + num(x.monto), 0);
const diasDe = (x) => (x?.modo === "mo" ? num(x.dias) : num(x?.atraso));
const adicionalesDias = (o) => (o?.adicionales || []).reduce((a, x) => a + diasDe(x), 0);
// del N° 1 al último; los sin número van al final, en el orden en que se cargaron
const adOrden = (l) => (l || []).map((a, i) => [a, i]).sort((x, y) => { const p = parseInt(x[0].nro), q = parseInt(y[0].nro); const a = isNaN(p) ? 1e9 : p, b = isNaN(q) ? 1e9 : q; return a - b || x[1] - y[1]; }).map(x => x[0]);
const adTexto = (a) => (a.nro ? `Adicional N° ${a.nro} — ` : "Adicional — ") + String(a.texto || "").replace(/^Adicional( —)?\s*$/, "").trim();
// numera los adicionales cargados a mano (sin número), del más viejo al más nuevo, siguiendo el último número de la obra
function numerar(lista) {
  let mx = lista.reduce((m, a) => Math.max(m, parseInt(a.nro) || 0), 0), cambio = false;
  const out = lista.map(a => { if (a.nexoId || a.nro) return a; mx++; cambio = true; return { ...a, nro: mx }; });
  return { lista: out, cambio };
}
function mezclarNexo(oo, items) {
  const k = normObra(oo.nombre);
  const mios = items.filter(x => { const n = normObra(x.obra); return n && (n === k || n.includes(k) || k.includes(n)); });
  let lista2 = (oo.adicionales || []).slice(), cambio = false, nuevos = 0;
  const ocultos = new Set(oo.nexoOcultos || []);
  // formato único: el número va aparte (campo nro) y el título no lleva "Adicional N° …" adentro
  lista2 = lista2.map(a => { const m = /^Adicional N° (\S+?) [·—] ([\s\S]*)$/.exec(a.texto || ""); if (!m) return a; cambio = true; return { ...a, nro: a.nro || m[1], texto: m[2] }; });
  // limpieza de duplicados: mismo adicional de la app general repetido, o copia editada a mano + copia traída de nuevo
  const vistos = new Set(), n0 = lista2.length;
  lista2 = lista2.filter(a => { if (!a.nexoId) return true; if (vistos.has(a.nexoId)) return false; vistos.add(a.nexoId); return true; });
  for (const a of lista2.slice()) {
    if (!a.nexoId) continue;
    const j = lista2.findIndex(b => b !== a && !b.nexoId && b.texto && b.texto === a.texto);
    if (j >= 0) { lista2[j] = { ...lista2[j], nexoId: a.nexoId, nexoEd: a.nexoEd, nro: a.nro != null ? a.nro : lista2[j].nro }; lista2 = lista2.filter(b => b !== a); }
  }
  if (lista2.length !== n0) cambio = true;
  for (const x of mios) {
    if (ocultos.has(x.id)) continue;
    const i0 = lista2.findIndex(a => a.nexoId === x.id);
    const t0 = (x.ubicacion || "") + (x.ubicacion && x.texto ? " — " : "") + (x.texto || "");
    const adop = i0 < 0 ? lista2.findIndex(a => !a.nexoId && a.texto === t0) : -1;
    if (adop >= 0) { lista2[adop] = { ...lista2[adop], nexoId: x.id, nexoEd: x.editado, nro: x.nro }; cambio = true; continue; }
    const i = i0;
    const texto = t0;
    if (i < 0) { lista2.unshift({ id: uid(), texto, cant: 1, precio: x.monto, costo: x.monto, util: 0, atraso: x.dias, monto: x.monto, fecha: /^\d{4}-\d{2}-\d{2}/.test(x.fecha) ? x.fecha.slice(0, 10) : hoyISO(), nexoId: x.id, nro: x.nro, nexoEd: x.editado }); cambio = true; nuevos++; }
    else if ((lista2[i].nexoEd || 0) < x.editado) { const a = lista2[i], util = num(a.util), costo = x.monto, m = costo + Math.round(costo * util / 100); lista2[i] = { ...a, texto, cant: 1, precio: m, costo, monto: m, atraso: x.dias, nro: x.nro, nexoEd: x.editado }; cambio = true; }
  }
  const nn = numerar(lista2);
  return { lista: nn.lista, cambio: cambio || nn.cambio, nuevos, hallados: mios.length };
}

// pestaña "Adicionales": por obra y total general
function AdicionalesTab({ data, save, obras }) {
  const [msg, setMsg] = useState("");
  const traer = async () => {
    try {
      const j = await (await fetch("/api/adicionales-nexo", { cache: "no-store" })).json(); if (!j.ok) throw new Error();
      let n = 0, hay = 0;
      const nuevas = (data.obras || []).map(o => { const r = mezclarNexo(o, j.items); n += r.nuevos; hay += r.hallados; return r.cambio ? { ...o, adicionales: r.lista } : o; });
      if (nuevas.some((o, i) => o !== data.obras[i])) save(logH({ ...data, obras: nuevas }, "Adicionales traídos de la app general"));
      setMsg(n ? `Se trajeron ${n} adicionales nuevos.` : hay ? "Ya estaba todo al día." : "No hay adicionales cargados en la app general.");
    } catch { setMsg("No pude conectar con la app general."); }
  };
  const filas = obras.map(o => ({ o, total: adicionalesTotal(o), dias: adicionalesDias(o), n: (o.adicionales || []).length }));
  const totalGral = filas.reduce((t, f) => t + f.total, 0), diasGral = filas.reduce((t, f) => t + f.dias, 0);
  return (<div style={{ padding: "14px 16px" }}>
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
      <button onClick={traer} style={{ background: "none", border: `1px solid ${T.border}`, color: T.accent, borderRadius: 8, padding: "7px 11px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>↻ Traer de la app general</button>
      {msg && <span style={{ fontSize: 11.5, color: T.muted }}>{msg}</span>}
    </div>
    {filas.map(({ o, total, dias, n }) => <div key={o.id} style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 14, padding: "12px 14px", marginBottom: 10 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: T.text, marginBottom: 4 }}>{o.nombre}</div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
        <span style={{ fontSize: 12, color: T.muted }}>{n} adicionales{dias ? ` · ${dias} días de atraso` : ""}</span>
        <b style={{ fontSize: 16, color: T.text, fontVariantNumeric: "tabular-nums" }}>{money(total)}</b>
      </div>
      {adOrden(o.adicionales).map(a => <div key={a.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 11.5, color: T.sub, padding: "5px 0", borderTop: `1px solid ${T.border}`, marginTop: 5 }}>
        <span style={{ flex: 1, minWidth: 0 }}>{adTexto(a)}</span><span style={{ fontVariantNumeric: "tabular-nums" }}>{money(num(a.monto))}</span>
      </div>)}
    </div>)}
    <div style={{ marginTop: 6, padding: "14px", borderRadius: 14, background: T.card, border: `1px solid ${T.border}`, display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
      <span style={{ fontSize: 13, fontWeight: 700, color: T.text }}>Adicionales totales{diasGral ? ` · ${diasGral} días` : ""}</span>
      <b style={{ fontSize: 18, color: T.accent, fontVariantNumeric: "tabular-nums" }}>{money(totalGral)}</b>
    </div>
  </div>);
}

function AdicionalesObra({ o, onChange }) {
  const lista = o.adicionales || [];
  const [abierto, setAbierto] = useState(false);
  const [editId, setEditId] = useState(null);
  const [f, setF] = useState({ nro: "", texto: "", cant: "", precio: "", fecha: hoyISO(), modo: "cant", pct: "", base: "total", baseOtro: "", dias: "", pers: "", jornal: "", mat: "", util: "", atraso: "" });
  const cant = cantNum(f.cant) || (numMoney(f.precio) > 0 ? 1 : 0);
  const pcO = presupCliente(o), rubs = o.rubros || [];
  const rubSel = rubs.find(r => r.id === f.base);
  const baseMonto = f.base === "total" ? pcO : f.base === "otro" ? numMoney(f.baseOtro) : Math.round(num(rubSel?.pct) / 100 * pcO);
  const baseNom = f.base === "total" ? "el presupuesto" : f.base === "otro" ? "el monto" : (rubSel?.nombre || "el rubro");
  const costoBase = f.modo === "pct" ? Math.round(baseMonto * cantNum(f.pct) / 100) : f.modo === "mo" ? Math.round(cantNum(f.dias) * cantNum(f.pers) * numMoney(f.jornal)) + numMoney(f.mat) : Math.round(cant * numMoney(f.precio));
  const utilPct = f.modo === "pct" ? 0 : cantNum(f.util);
  const utilMonto = Math.round(costoBase * utilPct / 100);
  const monto = costoBase + utilMonto;
  const total = adicionalesTotal(o);
  // ---- adicionales cargados en la app general (NEXO 2): se traen solos y también con el botón ----
  const ref = useRef({ o, onChange }); ref.current = { o, onChange };
  const [sync, setSync] = useState("");
  const traer = async (manual) => {
    try {
      const r = await fetch("/api/adicionales-nexo", { cache: "no-store" }); const j = await r.json();
      if (!j.ok) throw new Error(j.error || "error");
      const { o: oo, onChange: oc } = ref.current;
      const { lista: lista2, cambio, nuevos, hallados } = mezclarNexo(oo, j.items);
      if (cambio) oc(lista2);
      if (manual) setSync(nuevos ? `Se trajeron ${nuevos} adicionales nuevos.` : cambio ? "Actualizado." : hallados ? "Ya estaba todo al día." : "No hay adicionales cargados para esta obra en la app general.");
    } catch (e) { const { o: oo, onChange: oc } = ref.current, nn = numerar(oo.adicionales || []); if (nn.cambio) oc(nn.lista); if (manual) setSync("No pude conectar con la app general."); }
  };
  useEffect(() => { traer(false); const t = setInterval(() => traer(false), 60000); return () => clearInterval(t); }, [o.id]);
  const dec = (v) => v ? String(num(v)).replace(".", ",") : "";
  const editar = (a) => {
    const m = a.modo || "cant";
    setEditId(a.id); setAbierto(true);
    setF({ nro: a.nro != null ? String(a.nro) : "", texto: a.texto || "", fecha: a.fecha || hoyISO(), modo: m,
      cant: m === "cant" ? dec(a.cant) : "", precio: m === "cant" ? fmtMiles(num(a.precio)) : "",
      pct: m === "pct" ? dec(a.pct) : "", base: "otro", baseOtro: m === "pct" ? fmtMiles(num(a.base)) : "",
      dias: m === "mo" ? dec(a.dias) : "", pers: m === "mo" ? dec(a.pers) : "", jornal: m === "mo" ? fmtMiles(num(a.jornal)) : "", mat: m === "mo" && num(a.mat) ? fmtMiles(num(a.mat)) : "",
      util: dec(a.util), atraso: dec(a.atraso) });
  };
  const add = () => {
    if (monto <= 0) { alert(f.modo === "pct" ? "Cargá el porcentaje y el monto base del adicional." : f.modo === "mo" ? "Cargá los días, la cantidad de gente y el jornal." : "Cargá la cantidad y el precio del adicional."); return; }
    const it = f.modo === "mo"
      ? { id: uid(), texto: f.texto.trim() || "Adicional (mano de obra)", modo: "mo", dias: cantNum(f.dias), pers: cantNum(f.pers), jornal: numMoney(f.jornal), mat: numMoney(f.mat), costo: costoBase, util: utilPct, atraso: cantNum(f.dias), cant: 1, precio: monto, monto, fecha: f.fecha || hoyISO() }
      : f.modo === "pct"
      ? { id: uid(), texto: f.texto.trim() || `${cantNum(f.pct)}% más en ${baseNom}`, modo: "pct", pct: cantNum(f.pct), base: baseMonto, baseNombre: baseNom, atraso: cantNum(f.atraso), cant: 1, precio: monto, monto, fecha: f.fecha || hoyISO() }
      : { id: uid(), texto: f.texto.trim() || "Adicional", cant, precio: numMoney(f.precio), costo: costoBase, util: utilPct, atraso: cantNum(f.atraso), monto, fecha: f.fecha || hoyISO() };
    const nuevoNro = Math.max(0, ...lista.map(a => parseInt(a.nro) || 0)) + 1;
    const nroFin = f.nro.trim() || (editId ? (lista.find(x => x.id === editId) || {}).nro : nuevoNro);
    onChange(editId ? lista.map(x => x.id === editId ? { ...it, id: editId, nro: nroFin, ...(x.nexoId ? { nexoId: x.nexoId, nexoEd: x.nexoEd } : {}) } : x) : [...lista, { ...it, nro: nroFin }]);
    setEditId(null);
    setF({ nro: "", texto: "", cant: "", precio: "", fecha: hoyISO(), modo: f.modo, pct: "", base: f.base, baseOtro: "", dias: "", pers: "", jornal: f.jornal, mat: "", util: f.util, atraso: "" });
  };
  return (<div style={{ marginTop: 10 }}>
    <button onClick={() => setAbierto(a => !a)} style={{ width: "100%", background: "none", border: `1px dashed ${T.border}`, color: T.accent, borderRadius: 9, padding: "10px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>{abierto ? "Ocultar adicionales ▲" : `＋ Adicionales${lista.length ? ` (${lista.length} · ${money(total)}${adicionalesDias(o) ? ` · ${adicionalesDias(o)} días de atraso` : ""})` : ""} ▼`}</button>
    {abierto && <div style={{ marginTop: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}><button onClick={() => traer(true)} style={{ background: "none", border: `1px solid ${T.border}`, color: T.accent, borderRadius: 8, padding: "6px 10px", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}>↻ Traer de la app general</button>{sync && <span style={{ fontSize: 11, color: T.muted }}>{sync}</span>}</div>
      {adOrden(lista).map(a => <div key={a.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12, color: T.sub, padding: "6px 0", borderBottom: `1px solid ${T.border}` }}>
        <span style={{ flex: 1, minWidth: 0 }}><b style={{ color: T.text }}>{adTexto(a)}</b><br /><span style={{ fontSize: 11, color: T.muted }}>{fmtISO(a.fecha)} · {a.modo === "mo" ? `${Math.round(num(a.dias) * 100) / 100} días × ${Math.round(num(a.pers) * 100) / 100} personas × ${money(num(a.jornal))} de jornal${num(a.mat) ? ` + materiales ${money(num(a.mat))}` : ""}` : a.modo === "pct" ? `${Math.round(num(a.pct) * 100) / 100}% de ${a.baseNombre || "la base"} (${money(num(a.base))})` : `${Math.round(num(a.cant) * 100) / 100} × ${money(num(a.precio))}`}{num(a.util) > 0 ? ` · costo ${money(num(a.costo))} + utilidad ${num(a.util)}%` : ""}{diasDe(a) > 0 ? ` · atraso ${diasDe(a)} ${diasDe(a) === 1 ? "día" : "días"}` : ""}</span></span>
        <b style={{ color: T.text, fontVariantNumeric: "tabular-nums" }}>{money(num(a.monto))}</b>
        <button onClick={() => editar(a)} title="Editar" style={{ background: "none", border: "none", color: T.accent, cursor: "pointer", fontSize: 14 }}>✎</button>
        <button onClick={() => { if (confirm("¿Quitar este adicional?")) onChange(lista.filter(x => x.id !== a.id), a.nexoId ? [...(o.nexoOcultos || []), a.nexoId] : undefined); }} style={{ background: "none", border: "none", color: T.muted, cursor: "pointer", fontSize: 14 }}>✕</button>
      </div>)}
      {lista.length > 0 && <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, fontWeight: 700, padding: "8px 0", borderBottom: `1px solid ${T.border}` }}><span style={{ color: T.sub }}>Total adicionales</span><span style={{ color: T.text }}>{money(total)} · {adicionalesDias(o)} {adicionalesDias(o) === 1 ? "día" : "días"} de atraso</span></div>}
      <div style={{ background: T.bg, borderRadius: 9, padding: 10, marginTop: 8 }}>
        <div style={{ fontSize: 10.5, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 6 }}>{editId ? "Editando adicional" : "Calcular un adicional"}</div>
        <div style={{ display: "flex", gap: 6 }}>
          <input value={f.nro} onChange={e => setF({ ...f, nro: e.target.value })} placeholder="N°" style={{ ...inpSm, width: 64, boxSizing: "border-box", textAlign: "center" }} />
          <input value={f.texto} onChange={e => setF({ ...f, texto: e.target.value })} placeholder="Descripción (ej: losa extra, quincho)" style={{ ...inpSm, flex: 1, minWidth: 0, boxSizing: "border-box" }} />
        </div>
        <div style={{ display: "flex", gap: 5, marginTop: 6 }}>{[["cant", "Cantidad × precio"], ["mo", "Días × gente"], ["pct", "% sobre tarea"]].map(([k, l]) => <button key={k} onClick={() => setF({ ...f, modo: k })} style={{ flex: 1, background: f.modo === k ? T.navy : T.card, color: f.modo === k ? "#fff" : T.sub, border: `1px solid ${T.border}`, borderRadius: 7, padding: "7px 3px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>{l}</button>)}</div>
        {f.modo === "mo" ? <div style={{ marginTop: 6 }}>
          <div style={{ display: "flex", gap: 6 }}>
            <input value={f.dias} onChange={e => setF({ ...f, dias: e.target.value.replace(/[^\d.,]/g, "") })} inputMode="decimal" placeholder="Días que tardó" style={{ ...inpSm, flex: 1, textAlign: "right" }} />
            <input value={f.pers} onChange={e => setF({ ...f, pers: e.target.value.replace(/[^\d.,]/g, "") })} inputMode="decimal" placeholder="Personas" style={{ ...inpSm, flex: 1, textAlign: "right" }} />
          </div>
          <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
            <input value={f.jornal} onChange={e => setF({ ...f, jornal: fmtMiles(e.target.value) })} inputMode="numeric" placeholder="Jornal por persona $" style={{ ...inpSm, flex: 1, textAlign: "right" }} />
            <input value={f.mat} onChange={e => setF({ ...f, mat: fmtMiles(e.target.value) })} inputMode="numeric" placeholder="Materiales $ (opcional)" style={{ ...inpSm, flex: 1, textAlign: "right" }} />
          </div>
          <div style={{ fontSize: 11, color: T.muted, marginTop: 6 }}>{cantNum(f.dias) || 0} días × {cantNum(f.pers) || 0} personas = {Math.round((cantNum(f.dias) * cantNum(f.pers)) * 100) / 100} jornales{numMoney(f.jornal) ? ` × ${money(numMoney(f.jornal))}` : ""} · esos {cantNum(f.dias) || 0} días cuentan como días de atraso</div>
        </div> : f.modo === "cant" ? <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
          <input value={f.cant} onChange={e => setF({ ...f, cant: e.target.value.replace(/[^\d.,]/g, "") })} inputMode="decimal" placeholder="Cantidad (m² / un.)" style={{ ...inpSm, flex: 1, textAlign: "right" }} />
          <input value={f.precio} onChange={e => setF({ ...f, precio: fmtMiles(e.target.value) })} inputMode="numeric" placeholder="Precio unitario $" style={{ ...inpSm, flex: 1, textAlign: "right" }} />
        </div> : <div style={{ marginTop: 6 }}>
          <div style={{ display: "flex", gap: 6 }}>
            <select value={f.base} onChange={e => setF({ ...f, base: e.target.value })} style={{ ...inpSm, flex: 2 }}>
              <option value="total">Presupuesto total · {money(pcO)}</option>
              {rubs.map(r => <option key={r.id} value={r.id}>{r.nombre} · {money(Math.round(num(r.pct) / 100 * pcO))}</option>)}
              <option value="otro">Otro monto base…</option>
            </select>
            <div style={{ position: "relative", flex: 1 }}><input value={f.pct} onChange={e => setF({ ...f, pct: e.target.value.replace(/[^\d.,]/g, "") })} inputMode="decimal" placeholder="27" style={{ ...inpSm, width: "100%", boxSizing: "border-box", textAlign: "right", paddingRight: 22 }} /><span style={{ position: "absolute", right: 9, top: "50%", transform: "translateY(-50%)", fontSize: 12, color: T.muted }}>%</span></div>
          </div>
          {f.base === "otro" && <input value={f.baseOtro} onChange={e => setF({ ...f, baseOtro: fmtMiles(e.target.value) })} inputMode="numeric" placeholder="Monto base $" style={{ ...inpSm, width: "100%", boxSizing: "border-box", textAlign: "right", marginTop: 6 }} />}
          <div style={{ fontSize: 11, color: T.muted, marginTop: 6 }}>Base: {money(baseMonto)} · el adicional es el {cantNum(f.pct) || 0}% de esa base.</div>
        </div>}
        {f.modo !== "pct" && <div style={{ display: "flex", gap: 6, marginTop: 6, alignItems: "center" }}>
          <div style={{ position: "relative", flex: 1 }}><input value={f.util} onChange={e => setF({ ...f, util: e.target.value.replace(/[^\d.,]/g, "") })} inputMode="decimal" placeholder="Utilidad" style={{ ...inpSm, width: "100%", boxSizing: "border-box", textAlign: "right", paddingRight: 22 }} /><span style={{ position: "absolute", right: 9, top: "50%", transform: "translateY(-50%)", fontSize: 12, color: T.muted }}>%</span></div>
          <span style={{ flex: 2, fontSize: 11, color: T.muted }}>Costo {money(costoBase)} + utilidad {money(utilMonto)}</span>
        </div>}
        <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
          <input type="date" value={f.fecha} onChange={e => setF({ ...f, fecha: e.target.value })} style={{ ...inpSm, flex: 1 }} />
          {f.modo !== "mo" && <input value={f.atraso} onChange={e => setF({ ...f, atraso: e.target.value.replace(/[^\d.,]/g, "") })} inputMode="decimal" placeholder="Días de atraso" style={{ ...inpSm, flex: 1, textAlign: "right" }} />}
          {f.modo === "cant" && numMoney(o.precioCliente) > 0 && <button onClick={() => setF({ ...f, precio: fmtMiles(numMoney(o.precioCliente)) })} style={{ background: T.al, color: T.accent, border: "none", borderRadius: 8, padding: "0 10px", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}>$/m² del contrato</button>}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
          <span style={{ fontSize: 12, color: T.sub }}>Total del adicional: <Money v={monto} c={T.accent} /></span>
          <button onClick={add} style={{ background: T.accent, color: "#fff", border: "none", borderRadius: 8, padding: "9px 16px", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>{editId ? "Guardar cambios" : "＋ Sumar"}</button>
          {editId && <button onClick={() => { setEditId(null); setF({ ...f, texto: "", cant: "", precio: "", pct: "", baseOtro: "", dias: "", pers: "", mat: "" }); }} style={{ background: T.al, color: T.sub, border: "none", borderRadius: 8, padding: "9px 12px", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>Cancelar</button>}
        </div>
      </div>
    </div>}
  </div>);
}
function PresupuestoTab({ obras, data, save, certsDe, indices }) {
  const [form, setForm] = useState(null);
  const [firmandoP, setFirmandoP] = useState(null);
  const [pdfHtmlP, setPdfHtmlP] = useState(null);
  function imprimirPresupuesto(o) {
    const cfg = data.config || {}; const brandName = (cfg.nombre || "V+V Construcciones").toUpperCase(); const comitente = cfg.comitente || "Belfast Construction Management"; const brandHtml = cfg.logo ? `<div class="brand" style="display:flex;align-items:center;gap:10px"><img src="${cfg.logo}" style="height:40px;width:40px;object-fit:contain;background:#fff;border-radius:7px;padding:2px"/><div>${brandName}<small>CONSTRUCTORA</small></div></div>` : `<div class="brand">${brandName}<small>CONSTRUCTORA</small></div>`;
    const pc = presupCliente(o), m2 = num(o.m2), precio = num(o.precioCliente);
    // El número de presupuesto va por ORDEN DE CARGA, no por el orden en que se muestran.
    // Si usara la lista ordenada por fecha, al cargar una obra vieja se le correría el
    // número a un presupuesto ya emitido y firmado.
    const nro = (data.obras || []).findIndex(x => x.id === o.id) + 1;
    const rows = (o.rubros || []).map(r => { const inc = num(r.pct); return `<tr><td>${r.nombre}</td><td class="ctr">${inc.toFixed(1)}%</td><td class="rgt">${money(inc / 100 * pc)}</td></tr>`; }).join("");
    const adL = adOrden(o.adicionales), adT = adicionalesTotal(o);
    const adHtml = adL.length ? `<h2>Adicionales</h2><table class="nb"><thead><tr><th>Concepto</th><th class="ctr">Fecha</th><th class="ctr">Cantidad</th><th class="rgt">Precio unit.</th><th class="rgt">Monto</th></tr></thead><tbody>${adL.map(a => `<tr><td>${adTexto(a)}</td><td class="ctr">${fmtISO(a.fecha)}</td><td class="ctr">${a.modo === "mo" ? num(a.dias) + " d × " + num(a.pers) + " p" : a.modo === "pct" ? Math.round(num(a.pct) * 100) / 100 + "%" : Math.round(num(a.cant) * 100) / 100}</td><td class="rgt">${a.modo === "mo" ? money(num(a.jornal)) + "/jornal" : a.modo === "pct" ? money(num(a.base)) : money(num(a.precio))}</td><td class="rgt">${money(num(a.monto))}</td></tr>`).join("")}</tbody></table><table class="tot"><tr><td class="rgt">Presupuesto sin adicionales</td><td class="rgt">${money(pc)}</td></tr><tr><td class="rgt">Adicionales</td><td class="rgt">${money(adT)}</td></tr>${adicionalesDias(o) ? `<tr><td class="rgt">Días de atraso por adicionales</td><td class="rgt">${adicionalesDias(o)} días</td></tr>` : ""}<tr class="big"><td class="rgt">TOTAL CON ADICIONALES</td><td class="rgt">${money(pc + adT)}</td></tr></table>` : "";
    const fp = o.firmasPresup || {};
    const firmaBox = (f, rol) => `<div style="width:240px;text-align:center">${f?.dataUrl ? `<img src="${f.dataUrl}" style="height:44px;display:block;margin:0 auto"/>` : `<div style="height:44px"></div>`}<div style="border-top:1px solid #0F1B2D;padding-top:5px;font-size:11px;color:#5B6B7F">${rol}${f?.nombre ? `<br><b style="color:#0F1B2D">${f.nombre}</b>` : "<br>&nbsp;"}${f?.codigo ? `<br><span style="font-size:8.5px;color:#94A3B8">Cód. ${f.codigo} · ${f.ts || ""}</span>` : ""}</div></div>`;
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Presupuesto ${o.nombre}</title><style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:-apple-system,Arial,sans-serif;color:#0F1B2D;padding:0 0 34px;line-height:1.5}.head{background:#0F1B2D;color:#fff;padding:20px 40px;border-bottom:4px solid #B0894F;display:flex;justify-content:space-between;align-items:center}.brand{font-size:22px;font-weight:800}.brand small{display:block;font-size:10px;color:#B0894F;letter-spacing:2px;margin-top:2px}.doc{text-align:right;font-size:11px;color:#cdd5e0}.doc b{display:block;font-size:15px;color:#fff}.wrap{padding:0 40px}.meta{display:flex;justify-content:space-between;margin:22px 0 6px;font-size:12.5px}.meta span{color:#5B6B7F}h2{font-size:12px;color:#5B6B7F;text-transform:uppercase;letter-spacing:1px;margin:20px 0 8px;border-bottom:1px solid #E3E8EF;padding-bottom:5px}p{font-size:12.5px;margin:8px 0}table{width:100%;border-collapse:collapse;font-size:12.5px}th{background:#EAF0F7;color:#1B3A5B;text-align:left;padding:8px 10px;font-size:10.5px;text-transform:uppercase}td{padding:8px 10px;border-bottom:1px solid #EEF1F5}.ctr{text-align:center}.rgt{text-align:right}.tot{margin-top:6px}.tot td{border:none;padding:4px 10px;font-size:13px}.tot .big td{border-top:2px solid #0F1B2D;font-size:17px;font-weight:800;color:#1B3A5B;padding-top:9px}.cond li{font-size:12px;margin:4px 0}.foot{display:flex;justify-content:space-between;font-size:11px;color:#5B6B7F;margin-top:54px}.nb{page-break-inside:avoid;break-inside:avoid}tr,.tot{page-break-inside:avoid}</style></head><body><div class="head">${brandHtml}<div class="doc"><b>PRESUPUESTO DE OBRA N° ${nro}</b>Fecha: ${fmtISO(hoyISO())}</div></div><div class="wrap"><div class="meta"><div><span>Obra:</span> <b>${o.nombre}</b></div><div><span>Comitente:</span> <b>${comitente}</b></div></div><p>Por medio del presente, <b>V+V Construcciones</b> presenta el presupuesto correspondiente a la ejecución de la obra <b>"${o.nombre}"</b>, con una superficie total de <b>${m2.toLocaleString("es-AR")} m²</b> a un valor de <b>${money(precio)} por m²</b>, según el detalle de rubros e incidencias que se consigna a continuación. El presente documento tiene carácter de oferta formal y, una vez suscripto por las partes, constituye la aceptación del presupuesto de obra.</p><h2>Detalle por rubros</h2><table class="nb"><thead><tr><th>Rubro</th><th class="ctr">Incidencia</th><th class="rgt">Monto</th></tr></thead><tbody>${rows}</tbody></table>${graficoRubrosPresupuestoHTML(o.rubros)}<table class="tot"><tr><td class="rgt">Superficie</td><td class="rgt">${m2.toLocaleString("es-AR")} m²</td></tr><tr><td class="rgt">Precio por m²</td><td class="rgt"><b>${money(precio)}</b> /m²</td></tr><tr><td class="rgt" style="color:#94A3B8;font-size:11px">${m2.toLocaleString("es-AR")} m² × ${money(precio)}/m²</td><td class="rgt" style="color:#94A3B8;font-size:11px">=</td></tr><tr class="big"><td class="rgt">TOTAL PRESUPUESTO</td><td class="rgt">${money(pc)}</td></tr></table>${adHtml}<h2>Condiciones</h2><ul class="cond"><li><b>Anticipo:</b> ${o.anticipoTipo === "monto" ? money(num(o.anticipoMontoFijo)) : num(o.anticipoPct) + "% del total"} a la firma del presente, a descontar proporcionalmente de cada certificación.</li><li><b>Forma de pago:</b> saldo contra certificaciones de avance de obra.</li><li><b>Redeterminación:</b> los valores se ajustarán por el índice de la Cámara Argentina de la Construcción (CAC), tomando como mes base ${mesLabel(o.mesBase)}.</li><li><b>Validez de la oferta:</b> 15 días corridos desde la fecha.</li></ul><div class="foot">${firmaBox(fp.contratista, "Contratista · V+V Construcciones")}${firmaBox(fp.cliente, "Comitente / Propietario — Acepta el presupuesto")}</div></div></body></html>`;
    setPdfHtmlP({ html, nombre: `Presupuesto ${o.nombre}.pdf` });
  }
  const setRub = (i, k, v) => setForm(f => ({
    ...f,
    // en cuanto tocás un %, dejo de pisártelo al cambiar de plantilla
    pctsAuto: k === "pct" ? false : f.pctsAuto,
    rubros: f.rubros.map((r, j) => j === i ? { ...r, [k]: v } : r),
  }));

  /* Cambia de plantilla y deja los rubros montados.
     Si la obra ya tiene certificados que usan un rubro que va a desaparecer
     (típico: Estructura), avisa antes: esos certificados perderían ese rubro. */
  function aplicarPlantilla(tplId) {
    const nuevos = rubrosDePlantilla(tplId, form.rubros, !!form.pctsAuto, data);
    const idsNuevos = new Set(nuevos.map(r => r.id));
    const seVan = (form.rubros || []).filter(r => !idsNuevos.has(r.id));

    if (form.id && seVan.length) {
      const certsObra = (data.certs || []).filter(c => c.obraId === form.id);
      const enUso = seVan.filter(r => certsObra.some(c => num((c.cantidades || {})[r.id]) > 0));
      if (enUso.length) {
        const nom = enUso.map(r => r.nombre).join(", ");
        if (!window.confirm(`Ojo: ya hay certificados de esta obra con avance cargado en "${nom}".\n\nSi sacás ${enUso.length > 1 ? "esos rubros" : "ese rubro"}, esos certificados pierden ese avance.\n\n¿Seguís igual?`)) return;
      }
    }
    setForm(f => ({ ...f, tipoRubros: tplId, rubros: nuevos }));
  }

  /* Reparte los % proporcionalmente para que cierren en 100.
     Sirve cuando sacás Estructura y te queda la suma corta. */
  function reescalar100() {
    setForm(f => {
      const rs = f.rubros || [];
      const total = rs.reduce((a, r) => a + num(r.pct), 0);
      if (total <= 0) return f;
      const escalados = rs.map(r => ({ ...r, pct: String(Math.round(num(r.pct) / total * 1000) / 10) }));
      // el redondeo puede dejar 99.9 o 100.1: la diferencia va al rubro más grande
      const suma = escalados.reduce((a, r) => a + num(r.pct), 0);
      const dif = Math.round((100 - suma) * 10) / 10;
      if (Math.abs(dif) >= 0.1) {
        let iMax = 0;
        escalados.forEach((r, i) => { if (num(r.pct) > num(escalados[iMax].pct)) iMax = i; });
        escalados[iMax] = { ...escalados[iMax], pct: String(Math.round((num(escalados[iMax].pct) + dif) * 10) / 10) };
      }
      return { ...f, rubros: escalados };
    });
  }
  const nuevo = () => ({ nombre: "", inicio: hoyISO(), mesBase: mesDe(hoyISO()), plazoMeses: "", anticipoTipo: "pct", anticipoPct: "", anticipoMontoFijo: "", imprevistosPct: "5", m2: "", precioCliente: "", costoM2: "", tipoRubros: "completa", pctsAuto: true, rubros: rubrosDePlantilla("completa", [], true, data), costoExtra: [{ id: uid(), nombre: "Impuestos / IIBB", tipo: "pct", valor: "" }] });
  function guardar() {
    if (!form.nombre?.trim()) { alert("Poné el nombre de la obra."); return; }
    if (numMoney(form.m2) <= 0 || numMoney(form.precioCliente) <= 0) { alert("Cargá los m² y el precio/m² del cliente."); return; }
    const rubros = (form.rubros || []).filter(r => r.nombre?.trim()).map(r => ({ id: r.id || uid(), nombre: r.nombre.trim(), pct: num(r.pct) }));
    if (rubros.length === 0) { alert("Cargá al menos un rubro con su % de incidencia."); return; }
    const sInc = rubros.reduce((a, r) => a + r.pct, 0);
    if (Math.abs(sInc - 100) > 0.5) { if (!confirm(`Las incidencias suman ${sInc}% (no 100%). ¿Guardar igual?`)) return; }
    const extra = (form.costoExtra || []).filter(l => l.nombre?.trim() && String(l.valor).trim() !== "").map(l => ({ id: l.id || uid(), nombre: l.nombre.trim(), tipo: l.tipo === "pct" ? "pct" : "monto", valor: l.tipo === "pct" ? num(l.valor) : numMoney(l.valor) }));
    const ob = { id: form.id || uid() + Date.now(), nombre: form.nombre.trim(), tipoRubros: form.tipoRubros || plantillaDe(form.rubros), inicio: form.inicio || hoyISO(), mesBase: form.mesBase || mesDe(form.inicio || hoyISO()), anticipoTipo: form.anticipoTipo || "pct", anticipoPct: num(form.anticipoPct), anticipoMontoFijo: numMoney(form.anticipoMontoFijo), imprevistosPct: num(form.imprevistosPct), plazoMeses: num(form.plazoMeses), m2: numMoney(form.m2), precioCliente: numMoney(form.precioCliente), costoM2: numMoney(form.costoM2), adicionales: (obras.find(x => x.id === form.id) || {}).adicionales || [], nexoOcultos: (obras.find(x => x.id === form.id) || {}).nexoOcultos || [], rubros, costoExtra: extra, histPagado: numMoney(form.histPagado), histCobrado: form.histCobrado != null && form.histCobrado !== "" ? numMoney(form.histCobrado) : null, esHistorico: !!form._histAbierto };
    save(logH({ ...data, obras: form.id ? obras.map(o => o.id === ob.id ? ob : o) : [...obras, ob] }, `${form.id ? "Editó" : "Creó"} obra ${ob.nombre}`)); setForm(null);
  }
  function borrar(id) { if (!confirm("¿Eliminar esta obra y sus certificados?")) return; save({ ...data, obras: obras.filter(o => o.id !== id), certs: (data.certs || []).filter(c => c.obraId !== id) }); }
  const pCli = form ? numMoney(form.m2) * numMoney(form.precioCliente) : 0;
  const sInc = form ? (form.rubros || []).reduce((s, r) => s + num(r.pct), 0) : 0;
  const pCos = form ? numMoney(form.m2) * numMoney(form.costoM2) : 0;

  return (<div style={{ padding: "14px 16px 40px" }}>
    {!form && <button onClick={() => setForm(nuevo())} style={{ width: "100%", background: T.navy, color: "#fff", border: `1px solid ${BRASS}`, borderRadius: T.rsm, padding: "13px", fontSize: 14, fontWeight: 700, cursor: "pointer", marginBottom: 16 }}>＋ Nueva obra</button>}
    {form && <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, padding: 16, boxShadow: SHDsm, marginBottom: 16 }}>
      <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 12 }}>{form.id ? "Editar obra" : "Nueva obra"}</div>
      <Field label="Nombre de la obra"><input value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} placeholder="Ej: Castores 475" style={inp} /></Field>
      <div style={{ display: "flex", gap: 10 }}>
        <div style={{ flex: 1 }}><Field label="Inicio" hint="El precio y el mes de redeterminación salen solos de acá."><input type="date" value={form.inicio} onChange={e => {
          const nuevoInicio = e.target.value;
          const mesIni = mesDe(nuevoInicio || hoyISO());
          const patch = { inicio: nuevoInicio, mesBase: mesIni };
          if (data.precioBase && data.precioBase.mes) {
            const { factor } = indiceAcumulado(data.precioBase.mes, mesIni, data.cacMensual || {});
            patch.precioCliente = fmtMiles(Math.round(numMoney(data.precioBase.valor) * factor));
          }
          setForm({ ...form, ...patch });
        }} style={inp} /></Field></div>
        <div style={{ flex: 1 }}><Field label="Plazo (meses)"><input value={form.plazoMeses} onChange={e => setForm({ ...form, plazoMeses: e.target.value })} inputMode="numeric" placeholder="8" style={inp} /></Field></div>
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        <div style={{ flex: 1 }}><Field label="Metros² totales"><input value={form.m2} onChange={e => setForm({ ...form, m2: fmtMiles(e.target.value) })} inputMode="numeric" placeholder="795" style={inp} /></Field></div>
        <div style={{ flex: 1 }}><Field label="Precio cliente $/m²" hint={data.precioBase && data.precioBase.mes ? `Sale solo de la Tabla de Precios a la fecha de Inicio. Editalo acá solo si este contrato es distinto.` : undefined}><input value={form.precioCliente} onChange={e => setForm({ ...form, precioCliente: fmtMiles(e.target.value) })} inputMode="numeric" placeholder="453.000" style={inp} /></Field></div>
      </div>
      {form.id && data.precioBase && data.precioBase.mes && <button type="button" onClick={() => {
        if (!window.confirm(`Redeterminar el precio de esta obra a hoy (${nomMesCorto(mesDe(hoyISO()))}).\n\nEl precio se actualiza y el mes base pasa a ser el de hoy, para que los certificados siguientes no vuelvan a aplicar este mismo ajuste.\n¿Confirmás?`)) return;
        const mesHoy = mesDe(hoyISO());
        const { factor } = indiceAcumulado(data.precioBase.mes, mesHoy, data.cacMensual || {});
        const precio = Math.round(numMoney(data.precioBase.valor) * factor);
        setForm({ ...form, precioCliente: fmtMiles(precio), mesBase: mesHoy });
      }} style={{ width: "100%", background: "none", border: `1px dashed ${T.border}`, color: T.accent, borderRadius: 9, padding: "9px", fontSize: 11.5, fontWeight: 700, cursor: "pointer", marginTop: -6, marginBottom: 12 }}>🔄 Redeterminar esta obra a hoy</button>}
      {pCli > 0 && <div style={{ background: T.al, borderRadius: 9, padding: 10, marginBottom: 12, display: "flex", justifyContent: "center" }}><span style={{ fontSize: 12, color: T.sub }}>Presupuesto: <Money v={pCli} c={T.accent} /></span></div>}

      <Field label="Anticipo">
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 5 }}>
          <div style={{ display: "flex", background: T.bg, borderRadius: 9, padding: 3, border: `1px solid ${T.border}` }}>
            {[["pct", "%"], ["monto", "$"]].map(([k, l]) => <button key={k} onClick={() => setForm({ ...form, anticipoTipo: k })} style={{ background: (form.anticipoTipo || "pct") === k ? T.navy : "transparent", color: (form.anticipoTipo || "pct") === k ? "#fff" : T.sub, border: "none", borderRadius: 7, padding: "8px 14px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>{l}</button>)}
          </div>
          {(form.anticipoTipo || "pct") === "monto"
            ? <input value={form.anticipoMontoFijo} onChange={e => setForm({ ...form, anticipoMontoFijo: fmtMiles(e.target.value) })} inputMode="numeric" placeholder="Monto fijo $" style={{ ...inp, marginTop: 0, flex: 1 }} />
            : <input value={form.anticipoPct} onChange={e => setForm({ ...form, anticipoPct: e.target.value })} inputMode="decimal" placeholder="20 (%)" style={{ ...inp, marginTop: 0, flex: 1 }} />}
        </div>
      </Field>

      <div style={{ borderTop: `1px solid ${T.border}`, margin: "4px 0 10px", paddingTop: 12 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 3 }}>Tipo de obra</div>
        <div style={{ fontSize: 10.5, color: T.muted, marginBottom: 8 }}>Elegí una y los rubros quedan armados solos, con los % que ya venís usando.</div>
        <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          {PLANTILLAS_RUBROS.map(p => {
            const sel = (form.tipoRubros || plantillaDe(form.rubros)) === p.id;
            const b = baseDe(data, p.id);
            return (<button key={p.id} onClick={() => aplicarPlantilla(p.id)} style={{
              flex: 1, textAlign: "left", background: sel ? T.accent : T.al,
              color: sel ? "#fff" : T.text, border: `1px solid ${sel ? T.accent : T.border}`,
              borderRadius: 11, padding: "11px 12px", cursor: "pointer", fontFamily: "inherit",
            }}>
              <div style={{ fontSize: 13, fontWeight: 800 }}>{sel ? "✓ " : ""}{p.nombre}</div>
              <div style={{ fontSize: 10.5, marginTop: 2, color: sel ? "rgba(255,255,255,.75)" : T.muted }}>{p.desc}</div>
              <div style={{ fontSize: 10, marginTop: 3, color: sel ? "rgba(255,255,255,.6)" : T.muted }}>
                {b.rubros.length} rubros{b.origen ? ` · según ${b.origen}` : ""}
              </div>
            </button>);
          })}
        </div>
        {(() => {
          const tipoAct = form.tipoRubros || plantillaDe(form.rubros);
          const b = baseDe(data, tipoAct);
          return (<div style={{ fontSize: 10.5, color: T.muted, marginBottom: 14, lineHeight: 1.45 }}>
            {b.origen
              ? `Los % salen de tu obra "${b.origen}". Para usar otra de base, marcala con ★ en la lista.`
              : "Todavía no tenés ninguna obra de este tipo con % cargados: por ahora uso una lista de arranque. En cuanto guardes una, esa pasa a ser la base."}
          </div>);
        })()}

        <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 3 }}>Rubros e incidencia (%)</div>
        <div style={{ fontSize: 10.5, color: T.muted, marginBottom: 9 }}>Solo el % que incide cada rubro en el total (sin monto). El monto lo calcula el certificado. Deben sumar 100%.</div>
        {(form.rubros || []).map((r, i) => (
          <div key={r.id} style={{ display: "flex", gap: 6, marginBottom: 7, alignItems: "center" }}>
            <input value={r.nombre} onChange={e => setRub(i, "nombre", e.target.value)} placeholder="Rubro" style={{ ...inpSm, flex: 1, minWidth: 0, background: T.card }} />
            <input value={r.pct} onChange={e => setRub(i, "pct", e.target.value)} inputMode="decimal" placeholder="%" style={{ ...inpSm, width: 70, textAlign: "center", background: T.card }} />
            <span style={{ fontSize: 13, color: T.sub, fontWeight: 700 }}>%</span>
            <button onClick={() => setForm(f => ({ ...f, rubros: f.rubros.filter((_, j) => j !== i) }))} style={{ background: "#FEF2F2", border: "1px solid #FECACA", color: "#EF4444", borderRadius: 7, padding: "9px 7px", fontSize: 11, cursor: "pointer" }}>✕</button>
          </div>))}
        <button onClick={() => setForm(f => ({ ...f, rubros: [...(f.rubros || []), { id: uid(), nombre: "", pct: "" }] }))} style={{ background: T.al, color: T.accent, border: "none", borderRadius: 8, padding: "9px 13px", fontSize: 12.5, fontWeight: 700, cursor: "pointer", marginTop: 2 }}>＋ Agregar rubro</button>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 9, flexWrap: "wrap" }}>
          <div style={{ fontSize: 12.5, fontWeight: 800, color: Math.abs(sInc - 100) < 0.5 ? T.ok : T.warn, flex: 1 }}>
            Suma incidencias: {sInc}% {Math.abs(sInc - 100) < 0.5 ? "✓" : sInc > 100 ? "· te pasaste" : `· falta ${(100 - sInc).toFixed(1)}%`}
          </div>
          {sInc > 0 && Math.abs(sInc - 100) >= 0.5 && (
            <button onClick={reescalar100} style={{ background: T.al, color: T.accent, border: `1px solid ${T.border}`, borderRadius: 8, padding: "7px 11px", fontSize: 11.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
              Repartir a 100%
            </button>
          )}
        </div>

        {(form.rubros || []).filter(r => num(r.pct) > 0).length > 0 && <div style={{ background: T.bg, borderRadius: 12, padding: 14, marginTop: 12 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 10 }}>Incidencia de cada rubro</div>
          <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", marginBottom: 14 }}>
            <GraficoTortaRubros rubros={form.rubros.filter(r => num(r.pct) > 0)} size={150} />
            <div style={{ flex: 1, minWidth: 140 }}><ReferenciaRubros rubros={form.rubros.filter(r => num(r.pct) > 0)} small /></div>
          </div>
          <div style={{ overflowX: "auto" }}><GraficoBarrasRubros rubros={form.rubros.filter(r => num(r.pct) > 0)} width={320} /></div>
        </div>}
      </div>

      {pCli > 0 && <div style={{ background: T.bg, borderRadius: 9, padding: 11, marginBottom: 12 }}>
        <Line t="Presupuesto cliente" v={money(pCli)} c={T.accent} />
      </div>}

      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={() => setForm(null)} style={{ flex: 1, background: "none", border: `1px solid ${T.border}`, color: T.sub, borderRadius: 9, padding: "12px", fontWeight: 700, cursor: "pointer" }}>Cancelar</button>
        <button onClick={guardar} style={{ flex: 2, background: T.accent, color: "#fff", border: "none", borderRadius: 9, padding: "12px", fontWeight: 700, cursor: "pointer" }}>Guardar obra</button>
      </div>
    </div>}
    {obras.length === 0 && !form && <div style={{ textAlign: "center", color: T.muted, fontSize: 13, padding: "30px 20px", lineHeight: 1.6 }}>No hay obras.<br />Tocá "Nueva obra".</div>}
    {obras.map(o => (<div key={o.id} style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, padding: 16, boxShadow: SHDsm, marginBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
        <div style={{ minWidth: 0 }}><div style={{ fontSize: 15, fontWeight: 800 }}>{o.nombre}</div><div style={{ fontSize: 11.5, color: T.sub, marginTop: 2 }}>{num(o.m2)} m² · {money(o.precioCliente)}/m² · {(o.rubros || []).length} rubros</div>
          {(() => {
            const tipo = o.tipoRubros || plantillaDe(o.rubros);
            const esBase = baseDe(data, tipo).origen === o.nombre;
            return (<div style={{ display: "flex", gap: 5, marginTop: 7, flexWrap: "wrap", alignItems: "center" }}>
              {PLANTILLAS_RUBROS.map(p => {
                const act = tipo === p.id;
                return (<button key={p.id}
                  title={act ? "Así está clasificada esta obra" : `Marcar como "${p.nombre}"`}
                  onClick={() => save({ ...data, obras: (data.obras || []).map(x => x.id === o.id ? { ...x, tipoRubros: p.id } : x) })}
                  style={{
                    background: act ? T.accent : "transparent", color: act ? "#fff" : T.muted,
                    border: `1px solid ${act ? T.accent : T.border}`, borderRadius: 20,
                    padding: "3px 10px", fontSize: 10.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
                  }}>{act ? "✓ " : ""}{p.nombre}</button>);
              })}
              {esBase && <span style={{ fontSize: 9.5, fontWeight: 800, color: BRASS, letterSpacing: ".04em" }}>★ ES LA BASE</span>}
            </div>);
          })()}
        </div>
        <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
          <button onClick={() => setForm({ id: o.id, nombre: o.nombre, tipoRubros: o.tipoRubros || plantillaDe(o.rubros), inicio: o.inicio, mesBase: o.mesBase || mesDe(o.inicio), anticipoTipo: o.anticipoTipo || "pct", anticipoPct: String(o.anticipoPct || ""), anticipoMontoFijo: o.anticipoMontoFijo ? fmtMiles(o.anticipoMontoFijo) : "", imprevistosPct: String(o.imprevistosPct != null ? o.imprevistosPct : 5), plazoMeses: o.plazoMeses ? String(o.plazoMeses) : "", m2: fmtMiles(o.m2), precioCliente: fmtMiles(o.precioCliente), costoM2: fmtMiles(o.costoM2), rubros: (o.rubros || []).map(r => ({ ...r, pct: String(r.pct) })), costoExtra: (o.costoExtra || []).map(l => ({ ...l, valor: l.tipo === "pct" ? String(l.valor) : fmtMiles(l.valor) })), histPagado: o.histPagado ? fmtMiles(o.histPagado) : "", histCobrado: o.histCobrado != null ? fmtMiles(o.histCobrado) : "", _histAbierto: !!o.esHistorico })} style={{ background: T.al, color: T.accent, border: "none", borderRadius: 7, padding: "6px 10px", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}>Editar</button>
          {(() => {
            const tipo = o.tipoRubros || plantillaDe(o.rubros);
            const esBase = baseDe(data, tipo).origen === o.nombre;
            const tienePct = (o.rubros || []).some(r => num(r.pct) > 0);
            if (!tienePct) return null;
            return (<button
              title={esBase ? "Es la plantilla base de este tipo de obra" : "Usar los % de esta obra como base"}
              onClick={() => save({
                ...data,
                obras: (data.obras || []).map(x => {
                  const tx = x.tipoRubros || plantillaDe(x.rubros);
                  if (x.id === o.id) return { ...x, esPlantilla: !o.esPlantilla };
                  // solo una base por tipo
                  if (tx === tipo) return { ...x, esPlantilla: false };
                  return x;
                }),
              })}
              style={{
                background: esBase ? BRASS : T.al, color: esBase ? "#fff" : T.muted,
                border: "none", borderRadius: 7, padding: "6px 9px", fontSize: 12,
                fontWeight: 700, cursor: "pointer",
              }}>★</button>);
          })()}
          <button onClick={() => borrar(o.id)} style={{ background: "#FEF2F2", color: "#EF4444", border: "1px solid #FECACA", borderRadius: 7, padding: "6px 9px", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}>✕</button>
        </div>
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}><Box t="Presupuesto sin adicionales" v={money(presupCliente(o))} c={T.accent} /></div>
      <AdicionalesObra o={o} onChange={(lista, ocultos) => save(logH({ ...data, obras: obras.map(x => x.id === o.id ? { ...x, adicionales: lista, ...(ocultos ? { nexoOcultos: ocultos } : {}) } : x) }, `Adicionales de ${o.nombre}`))} />
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}><Box t="Presupuesto con adicionales" v={money(presupCliente(o) + adicionalesTotal(o))} c={adicionalesTotal(o) > 0 ? BRASS : T.accent} />{adicionalesDias(o) > 0 && <Box t="Días de atraso por adicionales" v={`${adicionalesDias(o)} ${adicionalesDias(o) === 1 ? "día" : "días"}`} c={BRASS} />}</div>
      <div style={{ display: "flex", gap: 7, marginTop: 10 }}>
        <button onClick={() => imprimirPresupuesto(o)} style={{ flex: 2, background: T.navy, color: "#fff", border: "none", borderRadius: 9, padding: "10px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>📄 Presupuesto PDF</button>
        <button onClick={() => setFirmandoP(o)} style={{ flex: 1, background: T.al, color: T.accent, border: "none", borderRadius: 9, padding: "10px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>✍️ Firmar{(o.firmasPresup?.cliente || o.firmasPresup?.contratista) ? " ✓" : ""}</button>
      </div>
    </div>))}
    {firmandoP && <FirmasModal titulo="Conformidad del presupuesto" cert={{ fecha: firmandoP.inicio, firmas: firmandoP.firmasPresup }} obra={firmandoP} onClose={() => setFirmandoP(null)} onSave={(firmas) => { save({ ...data, obras: obras.map(o => o.id === firmandoP.id ? { ...o, firmasPresup: firmas } : o) }); setFirmandoP(null); }} />}
    {pdfHtmlP && <PdfOverlay html={pdfHtmlP.html} nombre={pdfHtmlP.nombre} onClose={() => setPdfHtmlP(null)} />}
  </div>);
}

// ═══════════ 2 y 3 · CERTIFICADOS
/* ── CERTIFICACIÓN GENERAL ──
   Un solo cuadro con TODAS las obras juntas para un período (mes).
   Lista cada certificado emitido a Belfast (obra, N°, fecha, monto) y suma el total.
   Sirve para mandarle a Belfast un PDF con todo junto, además del certificado por obra. */
function CertGeneral({ obras, data, save, certsDe, indices, modo }) {
  const esCosto = modo === "costo";
  const certs = data.certs || [];
  const [pdfHtml, setPdfHtml] = useState(null);
  const extra = data.certGeneralExtra || {};
  const adelantos = extra.adelantos || [];
  const [nuevoAdelObra, setNuevoAdelObra] = useState("");
  const [nuevoAdelMonto, setNuevoAdelMonto] = useState("");
  const cobrosSinCert = extra.cobrosSinCert || [];
  const [nuevoCobroObra, setNuevoCobroObra] = useState("");
  const [nuevoCobroMonto, setNuevoCobroMonto] = useState("");
  function guardarExtra(campo, valorTxt) {
    const v = numMoney(valorTxt);
    save(logH({ ...data, certGeneralExtra: { ...(data.certGeneralExtra || {}), [campo]: v } }, `Certificación general · ${campo} · ${money(v)}`));
  }
  function agregarAdelanto() {
    const v = numMoney(nuevoAdelMonto);
    if (!nuevoAdelObra || !v) { alert("Elegí la obra y el monto."); return; }
    const item = { id: uid(), obraId: nuevoAdelObra, monto: v, ts: Date.now() };
    save(logH({ ...data, certGeneralExtra: { ...(data.certGeneralExtra || {}), adelantos: [...adelantos, item] } }, `Certificación general · adelanto · ${obras.find(o => o.id === nuevoAdelObra)?.nombre || ""} · ${money(v)}`));
    setNuevoAdelObra(""); setNuevoAdelMonto("");
  }
  function borrarAdelanto(id) {
    save(logH({ ...data, certGeneralExtra: { ...(data.certGeneralExtra || {}), adelantos: adelantos.filter(a => a.id !== id) } }, "Certificación general · borró adelanto"));
  }
  function agregarCobroSinCert() {
    const v = numMoney(nuevoCobroMonto);
    if (!nuevoCobroObra || !v) { alert("Elegí la obra y el monto."); return; }
    const item = { id: uid(), obraId: nuevoCobroObra, monto: v, ts: Date.now() };
    save(logH({ ...data, certGeneralExtra: { ...(data.certGeneralExtra || {}), cobrosSinCert: [...cobrosSinCert, item] } }, `Certificación general · cobro sin cert. · ${obras.find(o => o.id === nuevoCobroObra)?.nombre || ""} · ${money(v)}`));
    setNuevoCobroObra(""); setNuevoCobroMonto("");
  }
  function borrarCobroSinCert(id) {
    save(logH({ ...data, certGeneralExtra: { ...(data.certGeneralExtra || {}), cobrosSinCert: cobrosSinCert.filter(c => c.id !== id) } }, "Certificación general · borró cobro sin cert."));
  }
  // Obras que usan el panel "Ya cobrado sin certificado" (histórico): su saldo a cobrar
  // (facturado − cobrado) se suma solo acá, sin tener que cargarlo dos veces a mano.
  const cobrosAutoHist = (obras || []).filter(o => o.esHistorico).map(o => {
    const calc = ajusteInflacionSaldo(o, data.movimientos, data.cacMensual, obras);
    const hc = calc.cobrado, ha = calc.ajuste, fact = hc + ha;
    return { obraId: o.id, nombre: o.nombre, saldo: fact - hc };
  }).filter(x => x.saldo !== 0);
  // Obras SIN certificados y que tampoco usan el panel histórico, pero que ya tienen
  // cobros/pagos cargados en Caja (ej: una obra nueva sin certs todavía) — se suma
  // el neto (cobrado − pagado) para que esa plata no quede afuera de ningún lado.
  const movs = data.movimientos || [];
  const cobrosAutoCaja = (obras || []).filter(o => !o.esHistorico && certsDe(o.id).length === 0).map(o => {
    const cobrado = movs.filter(m => m.obraId === o.id && m.tipo === "cobro").reduce((s, m) => s + num(m.monto), 0);
    const pagado = movs.filter(m => m.obraId === o.id && m.tipo === "pago").reduce((s, m) => s + num(m.monto), 0);
    return { obraId: o.id, nombre: o.nombre, saldo: cobrado - pagado };
  }).filter(x => x.saldo !== 0);

  // meses que tienen al menos un certificado, del más nuevo al más viejo
  const meses = [...new Set(certs.map(c => mesDe(c.fecha)).filter(Boolean))].sort().reverse();
  const [mes, setMes] = useState("");   // "" = todos los períodos juntos
  const mesSel = mes === "" || meses.includes(mes) ? mes : "";
  const todosPeriodos = mesSel === "";

  // cada renglón = un certificado (del mes elegido, o de todos si no hay filtro).
  // cliente → neto (lo que Belfast paga); costo → costo directo del período (lo que gastás).
  const filas = [];
  obras.forEach(o => {
    const cs = certsDe(o.id);
    cs.forEach((c, i) => {
      if (!todosPeriodos && mesDe(c.fecha) !== mesSel) return;
      const r = calcCert(c, o, cs, indices);
      const monto = esCosto ? r.costoDirPeriodo : r.neto;
      filas.push({ obra: o.nombre, certN: i + 1, totQ: quincenasObra(o), fecha: c.fecha, monto, cert: c });
    });
  });
  filas.sort((a, b) => a.obra < b.obra ? -1 : a.obra > b.obra ? 1 : (a.fecha < b.fecha ? -1 : 1));
  const total = filas.reduce((s, f) => s + f.monto, 0);

  function imprimir() {
    const cfg = data.config || {};
    const brandName = (cfg.nombre || "V+V Construcciones").toUpperCase();
    const comitente = cfg.comitente || "Belfast Construction Management";
    const brandHtml = cfg.logo
      ? `<div class="brand" style="display:flex;align-items:center;gap:10px"><img src="${cfg.logo}" style="height:40px;width:40px;object-fit:contain;background:#fff;border-radius:7px;padding:2px"/><div>${brandName}<small>CONSTRUCTORA</small></div></div>`
      : `<div class="brand">${brandName}<small>CONSTRUCTORA</small></div>`;
    const periodoTxt = todosPeriodos ? "Todos los períodos" : mesLabel(mesSel);
    const rows = filas.map(f => `<tr><td>${f.obra}</td><td class="ctr">N° ${f.certN}${f.totQ ? ` de ${f.totQ}` : ""}</td><td class="ctr">${fmtISO(f.fecha)}</td><td class="rgt"><b>${money(f.monto)}</b></td></tr>`).join("");
    const tituloDoc = esCosto ? "CERTIFICACIÓN GENERAL · COSTO" : "CERTIFICACIÓN GENERAL";
    const introTxt = esCosto
      ? `Detalle consolidado del costo de obra de los certificados emitidos${todosPeriodos ? "" : ` en el período <b>${periodoTxt}</b>`}, para las obras ejecutadas por <b>${cfg.nombre || "V+V Construcciones"}</b>. Es el costo directo interno del período; no representa un importe a facturar al comitente.`
      : `Detalle consolidado de los certificados de obra emitidos${todosPeriodos ? "" : ` en el período <b>${periodoTxt}</b>`}, correspondientes a las obras ejecutadas por <b>${cfg.nombre || "V+V Construcciones"}</b> para <b>${comitente}</b>. El importe total resulta de la suma de los certificados individuales que se detallan a continuación.`;
    const colMonto = esCosto ? "Costo del período" : "Monto a pagar";
    const totalLbl = esCosto ? "TOTAL COSTO DEL PERÍODO" : "TOTAL CERTIFICADOS";
    const metaDer = esCosto ? `<div><span>Resumen de certificación:</span> <b>${filas.length}</b></div>` : `<div><span>Resumen de certificación:</span> <b>${filas.length}</b></div>`;

    // Ajustes a mano (adelantos + cobrado sin certificado): solo en el modo "cliente".
    let adelantoHtml = "";
    let cobradoSinCertHtml = "";
    let granTotalFinal = total;
    const totAdelantos = adelantos.reduce((s, a) => s + (Number(a.monto) || 0), 0);
    if (!esCosto) {
      const totCobrosSinCertAutoTot = cobrosAutoHist.reduce((s, c) => s + c.saldo, 0) + cobrosAutoCaja.reduce((s, c) => s + c.saldo, 0);
      const totCobrosSinCertManualTot = cobrosSinCert.reduce((s, c) => s + (Number(c.monto) || 0), 0);
      const totCobrosSinCertTodo = totCobrosSinCertAutoTot + totCobrosSinCertManualTot;
      granTotalFinal = total - totAdelantos + totCobrosSinCertTodo;
      const nomObraPdf = (id) => obras.find(o => o.id === id)?.nombre || "—";
      const filasAdelanto = adelantos.map(a => `<tr><td>${nomObraPdf(a.obraId)}</td><td class="rgt">− ${money(a.monto)}</td></tr>`).join("");
      const filasCobrado = [
        ...cobrosAutoHist.map(c => `<tr><td>${c.nombre} <span style="color:#8A94A6;font-size:10px">(histórico)</span></td><td class="rgt">${money(c.saldo)}</td></tr>`),
        ...cobrosAutoCaja.map(c => `<tr><td>${c.nombre} <span style="color:#8A94A6;font-size:10px">(Caja, sin certs)</span></td><td class="rgt">${money(c.saldo)}</td></tr>`),
        ...cobrosSinCert.map(c => `<tr><td>${nomObraPdf(c.obraId)}</td><td class="rgt">${money(c.monto)}</td></tr>`),
      ].join("");
      // 1) Adelanto de certificados: sección propia, va segunda.
      if (adelantos.length > 0) {
        adelantoHtml = `<h2>Adelanto de certificados</h2><table class="t2"><colgroup><col/><col/></colgroup><thead><tr><th>Obra</th><th class="rgt">Monto</th></tr></thead><tbody>${filasAdelanto}<tr class="big"><td class="rgt">SUBTOTAL ADELANTOS</td><td class="rgt" style="color:#DC2626">− ${money(totAdelantos)}</td></tr></tbody></table>`;
      }
      // 2) Ajuste obras sin certificación: va tercera, con la MISMA jerarquía visual que "Certificados".
      if (filasCobrado) {
        cobradoSinCertHtml = `<h2>Ajuste obras sin certificación</h2><table class="t2"><colgroup><col/><col/></colgroup><thead><tr><th>Obra</th><th class="rgt">Monto</th></tr></thead><tbody>${filasCobrado}<tr class="big"><td class="rgt">SALDO SIN CERTIFICACIÓN</td><td class="rgt">${money(totCobrosSinCertTodo)}</td></tr></tbody></table>`;
      }
    }
    const totalFilaFinal = (!esCosto && (adelantos.length > 0 || granTotalFinal !== total)) ? `<tr class="grandtotal"><td class="rgt">GRAN TOTAL</td><td class="rgt">${money(granTotalFinal)}</td></tr>` : "";

    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${tituloDoc} ${periodoTxt}</title><style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:-apple-system,Arial,sans-serif;color:#0F1B2D;padding:0 0 34px;line-height:1.5}.head{background:#0F1B2D;color:#fff;padding:20px 40px;border-bottom:4px solid #B0894F;display:flex;justify-content:space-between;align-items:center}.brand{font-size:22px;font-weight:800}.brand small{display:block;font-size:10px;color:#B0894F;letter-spacing:2px;margin-top:2px}.doc{text-align:right;font-size:11px;color:#cdd5e0}.doc b{display:block;font-size:15px;color:#fff}.wrap{padding:0 40px}.meta{display:flex;justify-content:space-between;margin:22px 0 6px;font-size:12.5px}.meta span{color:#5B6B7F}h2{font-size:12px;color:#5B6B7F;text-transform:uppercase;letter-spacing:1px;margin:20px 0 8px;border-bottom:1px solid #E3E8EF;padding-bottom:5px}p{font-size:12.5px;margin:8px 0}table{width:100%;border-collapse:collapse;font-size:12.5px;table-layout:fixed}th{background:#EAF0F7;color:#1B3A5B;text-align:left;padding:8px 10px;font-size:10.5px;text-transform:uppercase}td{padding:9px 10px;border-bottom:1px solid #EEF1F5}.ctr{text-align:center}.rgt{text-align:right}.big td{border-top:2px solid #0F1B2D;font-size:14px;font-weight:800;color:#1B3A5B;padding-top:11px;background:#F4F6F9}.grandtotal td{border-top:3px solid #0F1B2D;font-size:23px;font-weight:800;color:#1B3A5B;padding-top:14px;background:#F4F6F9}.foot{display:flex;justify-content:space-between;font-size:11px;color:#5B6B7F;margin-top:54px}.sign{width:240px;text-align:center}.sign .ln{border-top:1px solid #0F1B2D;padding-top:5px}.t2 col:first-child{width:75%}.t2 col:last-child{width:25%}</style></head><body><div class="head">${brandHtml}<div class="doc"><b>${tituloDoc}</b>Período: ${periodoTxt}<br>Fecha: ${fmtISO(hoyISO())}</div></div><div class="wrap"><div class="meta"><div><span>Comitente:</span> <b>${comitente}</b></div>${metaDer}</div><p>${introTxt}</p><h2>Certificados${todosPeriodos ? "" : ` del período`}</h2><table><thead><tr><th>Obra</th><th class="ctr">Certificado</th><th class="ctr">Fecha</th><th class="rgt">${colMonto}</th></tr></thead><tbody>${rows}<tr class="big"><td colspan="3" class="rgt">${totalLbl}</td><td class="rgt">${money(total)}</td></tr></tbody></table>${adelantoHtml}${cobradoSinCertHtml}${totalFilaFinal ? `<table class="t2" style="margin-top:14px"><colgroup><col/><col/></colgroup><tbody>${totalFilaFinal}</tbody></table>` : ""}${esCosto ? "" : `<div class="foot"><div class="sign"><div style="height:44px"></div><div class="ln">${cfg.nombre || "V+V Construcciones"}</div></div><div class="sign"><div style="height:44px"></div><div class="ln">${comitente} — Conforme</div></div></div>`}</div></body></html>`;
    setPdfHtml(html);
  }

  if (obras.length === 0) return <div style={{ textAlign: "center", color: T.muted, fontSize: 13, padding: "40px 20px" }}>Primero cargá obras y certificados.</div>;
  if (meses.length === 0) return <div style={{ textAlign: "center", color: T.muted, fontSize: 13, padding: "40px 20px", lineHeight: 1.6 }}>Todavía no emitiste certificados{esCosto ? " de costo" : " al cliente"}.<br />Cargá certificados por obra y acá vas a poder juntarlos en una certificación general.</div>;

  return (<div style={{ padding: "14px 16px 40px" }}>
    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, padding: 16, boxShadow: SHDsm }}>
      <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 3 }}>{esCosto ? "Costo general del período" : `Certificación general · ${data.config?.comitente || "Belfast"}`}</div>
      <div style={{ fontSize: 11, color: T.muted, marginBottom: 12 }}>{esCosto ? "Todas las obras juntas: cuánto te costó el período. El total es la suma del costo de cada obra." : "Todas las obras juntas en un período. El total es la suma de los certificados de cada obra."}</div>

      <Field label="Período">
        <Sel value={mesSel} onChange={e => setMes(e.target.value)} style={inp}>
          <option value="">Todos los períodos</option>
          {meses.map(m => <option key={m} value={m}>{mesLabel(m)}</option>)}
        </Sel>
      </Field>

      <div style={{ marginTop: 6 }}>
        {filas.length === 0 && <div style={{ fontSize: 12.5, color: T.muted, padding: "16px 0", textAlign: "center" }}>{todosPeriodos ? "Todavía no hay certificados." : `No hay certificados en ${mesLabel(mesSel)}.`}</div>}
        {filas.map((f, i) => (<div key={i} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "11px 0", borderBottom: `1px solid ${T.border}` }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.obra}</div>
            <div style={{ fontSize: 10.5, color: T.muted }}>Cert. N° {f.certN}{f.totQ ? ` de ${f.totQ}` : ""} · {fmtISO(f.fecha)}</div>
          </div>
          <div style={{ fontSize: 15, fontWeight: 800, color: esCosto ? T.warn : T.accent, fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>{money(f.monto)}</div>
        </div>))}
      </div>

      {filas.length > 0 && <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 13, marginTop: 4, borderTop: `2px solid ${T.text}` }}>
        <span style={{ fontSize: 14, fontWeight: 800 }}>{esCosto ? "TOTAL COSTO" : "TOTAL GENERAL"}<span style={{ fontSize: 10.5, color: T.muted, fontWeight: 600 }}> · {filas.length} certificado{filas.length === 1 ? "" : "s"}</span></span>
        <span style={{ fontSize: 20, fontWeight: 800, color: esCosto ? T.warn : T.accent, fontVariantNumeric: "tabular-nums" }}>{money(total)}</span>
      </div>}

      {!esCosto && filas.length > 0 && (() => {
        const totAdelantos = adelantos.reduce((s, a) => s + (Number(a.monto) || 0), 0);
        const totCobrosSinCertManual = cobrosSinCert.reduce((s, c) => s + (Number(c.monto) || 0), 0);
        const totCobrosSinCertAuto = cobrosAutoHist.reduce((s, c) => s + c.saldo, 0) + cobrosAutoCaja.reduce((s, c) => s + c.saldo, 0);
        const granTotal = total - totAdelantos + totCobrosSinCertManual + totCobrosSinCertAuto;
        const nomObraExtra = (id) => obras.find(o => o.id === id)?.nombre || "—";
        return (<div style={{ marginTop: 16, paddingTop: 14, borderTop: `1px dashed ${T.border}` }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 4 }}>Sumar a mano</div>
          <div style={{ fontSize: 10.5, color: T.muted, marginBottom: 10, lineHeight: 1.4 }}>El adelanto RESTA del total (ya está cobrado por anticipado). El cobrado sin certificado SUMA (plata real que entró y todavía no tiene certificado cargado).</div>

          <div style={{ fontSize: 12, fontWeight: 700, color: T.sub, marginBottom: 8 }}>Adelanto de certificados (resta) — por obra</div>
          {adelantos.length > 0 && adelantos.map(a => (<div key={a.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>{nomObraExtra(a.obraId)}</span>
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 800, color: "#DC2626" }}>− {money(a.monto)}</span>
              <button onClick={() => borrarAdelanto(a.id)} style={{ background: "none", border: "1px solid #FECACA", color: "#EF4444", borderRadius: 6, padding: "3px 7px", fontSize: 10, cursor: "pointer" }}>✕</button>
            </span>
          </div>))}
          {adelantos.length > 0 && <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", marginTop: 4, borderTop: `1px solid ${T.border}` }}>
            <span style={{ fontSize: 13, fontWeight: 800 }}>Saldo de certificado <span style={{ fontSize: 10.5, color: T.muted, fontWeight: 600 }}>(total − adelanto)</span></span>
            <span style={{ fontSize: 20, fontWeight: 800, color: esCosto ? T.warn : T.accent, fontVariantNumeric: "tabular-nums" }}>{money(total - totAdelantos)}</span>
          </div>}
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <Sel value={nuevoAdelObra} onChange={e => setNuevoAdelObra(e.target.value)} style={{ ...inp, flex: 1.3 }}>
              <option value="">Obra…</option>
              {obras.map(o => <option key={o.id} value={o.id}>{o.nombre}</option>)}
            </Sel>
            <input value={nuevoAdelMonto} onChange={e => setNuevoAdelMonto(fmtMiles(e.target.value))} inputMode="numeric" placeholder="Monto" style={{ ...inp, flex: 1 }} />
            <button onClick={agregarAdelanto} style={{ background: T.navy, color: "#fff", border: "none", borderRadius: 9, padding: "0 16px", fontSize: 18, fontWeight: 700, cursor: "pointer" }}>＋</button>
          </div>

          <div style={{ fontSize: 12, fontWeight: 700, color: T.sub, marginTop: 18, marginBottom: 8 }}>Ajuste sin certificación — por obra</div>
          {cobrosAutoHist.length > 0 && cobrosAutoHist.map(c => (<div key={c.obraId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>{c.nombre} <span style={{ fontSize: 10, color: T.muted, fontWeight: 400 }}>(automático · histórico)</span></span>
            <span style={{ fontSize: 13, fontWeight: 800, color: T.accent }}>{money(c.saldo)}</span>
          </div>))}
          {cobrosAutoCaja.length > 0 && cobrosAutoCaja.map(c => (<div key={c.obraId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>{c.nombre} <span style={{ fontSize: 10, color: T.muted, fontWeight: 400 }}>(automático · Caja, sin certs)</span></span>
            <span style={{ fontSize: 13, fontWeight: 800, color: T.accent }}>{money(c.saldo)}</span>
          </div>))}
          {cobrosSinCert.length > 0 && cobrosSinCert.map(c => (<div key={c.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>{nomObraExtra(c.obraId)}</span>
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 800, color: T.accent }}>{money(c.monto)}</span>
              <button onClick={() => borrarCobroSinCert(c.id)} style={{ background: "none", border: "1px solid #FECACA", color: "#EF4444", borderRadius: 6, padding: "3px 7px", fontSize: 10, cursor: "pointer" }}>✕</button>
            </span>
          </div>))}
          {(cobrosAutoHist.length > 0 || cobrosAutoCaja.length > 0 || cobrosSinCert.length > 0) && <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", marginTop: 4, borderTop: `1px solid ${T.border}` }}>
            <span style={{ fontSize: 13, fontWeight: 800 }}>Saldo ajustes sin certificado</span>
            <span style={{ fontSize: 20, fontWeight: 800, color: T.accent, fontVariantNumeric: "tabular-nums" }}>{money(totCobrosSinCertManual + totCobrosSinCertAuto)}</span>
          </div>}
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <Sel value={nuevoCobroObra} onChange={e => setNuevoCobroObra(e.target.value)} style={{ ...inp, flex: 1.3 }}>
              <option value="">Obra…</option>
              {obras.map(o => <option key={o.id} value={o.id}>{o.nombre}</option>)}
            </Sel>
            <input value={nuevoCobroMonto} onChange={e => setNuevoCobroMonto(fmtMiles(e.target.value))} inputMode="numeric" placeholder="Monto" style={{ ...inp, flex: 1 }} />
            <button onClick={agregarCobroSinCert} style={{ background: T.accent, color: "#fff", border: "none", borderRadius: 9, padding: "0 16px", fontSize: 18, fontWeight: 700, cursor: "pointer" }}>＋</button>
          </div>
          <div style={{ fontSize: 10, color: T.muted, marginTop: 6 }}>Las marcadas "automático" ya vienen del panel "Ya cobrado sin certificado" de cada obra — no hace falta cargarlas de nuevo acá. Usá el formulario solo para casos sueltos que no estén en ese panel.</div>

          {(totAdelantos > 0 || totCobrosSinCertManual > 0 || totCobrosSinCertAuto > 0) && <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 13, marginTop: 16, borderTop: `2px solid ${T.accent}` }}>
            <span style={{ fontSize: 14.5, fontWeight: 800 }}>GRAN TOTAL<span style={{ fontSize: 10.5, color: T.muted, fontWeight: 600 }}> · certificados − adelanto + sin cert.</span></span>
            <span style={{ fontSize: 21, fontWeight: 800, color: T.accent, fontVariantNumeric: "tabular-nums" }}>{money(granTotal)}</span>
          </div>}
        </div>);
      })()}

      {filas.length > 0 && <button onClick={imprimir} style={{ width: "100%", marginTop: 16, background: T.navy, color: "#fff", border: "none", borderRadius: 10, padding: "13px", fontSize: 13.5, fontWeight: 700, cursor: "pointer" }}>📄 PDF {esCosto ? "del costo general" : "de la certificación general"}</button>}
    </div>
    {pdfHtml && <PdfOverlay html={pdfHtml} onClose={() => setPdfHtml(null)} />}
  </div>);
}

// Selector de obra destacado: recuadro dorado arriba de cada pantalla que trabaja sobre una obra
function ObraPicker({ obras, value, onChange, ayuda }) {
  const o = (obras || []).find(x => x.id === value);
  return <div style={{ position: "relative", borderRadius: 18, padding: "12px 14px 14px", marginBottom: 14, background: `linear-gradient(158deg, ${T.al || "rgba(176,137,79,.16)"} 0%, rgba(176,137,79,.06) 100%)`, border: `1.5px solid ${T.accent}`, boxShadow: "0 10px 24px -14px rgba(176,137,79,.7)" }}>
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke={T.accent} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M3 21h18M5 21V9l7-5 7 5v12M9 21v-6h6v6" /></svg>
      <span style={{ fontSize: 11, letterSpacing: ".16em", textTransform: "uppercase", fontWeight: 800, color: T.accent }}>Obra</span>
      <span style={{ marginLeft: "auto", fontSize: 11.5, color: T.muted }}>{(obras || []).length > 1 ? "Tocá para cambiar" : ""}</span>
    </div>
    <Sel value={value} onChange={onChange} style={{ ...inp, marginTop: 0, fontSize: 20, fontWeight: 700, minHeight: 54, padding: "12px 14px", borderRadius: 14, border: `1px solid ${T.accent}`, background: T.page }}>{(obras || []).map(x => <option key={x.id} value={x.id}>{x.nombre}</option>)}</Sel>
    {(ayuda || (o && o.ubicacion)) && <div style={{ fontSize: 12.5, color: T.sub, marginTop: 8 }}>{ayuda || o.ubicacion}</div>}
  </div>;
}
// Cobros de V+V por certificado (en tiempo real): los cobros cargados para la obra se aplican
// primero al anticipo y después a cada certificado en orden de fecha. Lo usan V+V y el panel de Belfast.
function pagosObra(obra, cs, data) {
  const m = {}, r = { cobrado: 0, anticipo: 0, antPag: 0, totNeto: 0, totPag: 0, aFavor: 0 }; if (!obra) return { m, r };
  r.cobrado = (data.movimientos || []).filter(x => x.tipo === "cobro" && x.obraId === obra.id).reduce((t, x) => t + num(x.monto), 0);
  let disp = r.cobrado; r.anticipo = anticipoDe(obra); r.antPag = Math.min(disp, r.anticipo); disp -= r.antPag;
  (cs || []).forEach(c => { let neto = 0; try { neto = calcCert(c, obra, cs, data.cacMensual || {}).neto; } catch (e) { } const ap = Math.max(0, Math.min(disp, neto)); disp -= ap; r.totNeto += neto; r.totPag += ap; m[c.id] = { neto, pag: ap, pct: neto > 0 ? Math.min(100, ap / neto * 100) : 0 }; });
  r.aFavor = disp; return { m, r };
}
// Estado de cobro de un certificado de V+V y botón para registrar lo cobrado (queda en Caja y Belfast lo ve pagado)
function CobroCert({ c, n, obra, cs, data, save }) {
  const [abierto, setAbierto] = useState(false);
  const [monto, setMonto] = useState(""); const [fecha, setFecha] = useState(() => new Date().toISOString().slice(0, 10));
  const p = pagosObra(obra, cs, data).m[c.id] || { neto: 0, pag: 0, pct: 0 };
  const falta = Math.max(0, Math.round(p.neto - p.pag)), listo = p.pct >= 99.5;
  function registrar() {
    const v = numMoney(monto); if (!v) { alert("Escribí el monto cobrado."); return; }
    const mov = { id: uid(), tipo: "cobro", obraId: obra.id, monto: v, fecha, ts: Date.now(), nota: `Cobro cert. N° ${n}`, certId: c.id };
    save(logH({ ...data, movimientos: [...(data.movimientos || []), mov] }, `Cobro · ${obra.nombre} · Cert. N° ${n} · ${money(v)}`)); setAbierto(false); setMonto("");
  }
  return <div style={{ marginTop: 10, borderRadius: 12, padding: "9px 11px", background: listo ? "rgba(31,138,76,.10)" : p.pct > 0 ? "rgba(205,125,60,.10)" : "rgba(200,70,62,.08)", border: `1px solid ${listo ? "rgba(31,138,76,.4)" : p.pct > 0 ? "rgba(205,125,60,.4)" : "rgba(200,70,62,.3)"}` }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
      <div style={{ fontSize: 12.5 }}><b style={{ color: listo ? T.ok : p.pct > 0 ? T.warn : "#C8463E" }}>{listo ? "✓ Cobrado" : p.pct > 0 ? `Cobrado ${Math.round(p.pct)}%` : "Sin cobrar"}</b>{!listo && <span style={{ color: T.sub }}> · falta {money(falta)}</span>}</div>
      {!listo && !abierto && <button onClick={() => { setMonto("$ " + fmtMiles(falta)); setAbierto(true); }} className="vv-gema" style={{ borderRadius: 999, padding: "7px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer", flexShrink: 0 }}>Registrar cobro</button>}
    </div>
    {abierto && <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
      <input value={monto} onChange={e => setMonto("$ " + fmtMiles(e.target.value))} inputMode="numeric" placeholder="$ Monto" style={{ ...inpSm, flex: "1 1 130px", minWidth: 0 }} />
      <input type="date" value={fecha} onChange={e => setFecha(e.target.value)} style={{ ...inpSm, flex: "1 1 130px", minWidth: 0 }} />
      <button onClick={registrar} className="vv-gema" style={{ borderRadius: 999, padding: "8px 14px", fontWeight: 700, cursor: "pointer" }}>Guardar</button>
      <button onClick={() => setAbierto(false)} style={{ background: "none", border: "none", color: T.muted, cursor: "pointer" }}>Cancelar</button>
    </div>}
  </div>;
}
function CertTab({ modo, obras, data, save, certsDe, indices }) {
  const esCosto = modo === "costo";
  const [obraId, setObraId] = useState(obras[0]?.id || "");
  const [nuevo, setNuevo] = useState({});
  const [fecha, setFecha] = useState(hoyISO());
  const [fechaPago, setFechaPago] = useState(() => proxViernes());
  const [firmando, setFirmando] = useState(null);
  const [editC, setEditC] = useState(null); // { id, fecha, fechaPago, cant: { rubroId: "%" } }
  const [pdfHtml, setPdfHtml] = useState(null);
  const [periodoDesde, setPeriodoDesde] = useState("");
  const [periodoHasta, setPeriodoHasta] = useState("");
  const obra = obras.find(o => o.id === obraId);
  const cs = obraId ? certsDe(obraId) : [];
  const ultimo = cs[cs.length - 1];
  useEffect(() => { setNuevo({}); }, [obraId]);
  const acumulado = {}; (obra?.rubros || []).forEach(r => { const ant = ultimo ? num(ultimo.cantidades?.[r.id]) : 0; acumulado[r.id] = Math.min(100, ant + num(nuevo[r.id])); });
  const certTmp = { id: "_tmp", cantidades: acumulado, fecha, ts: Date.now() + 1 };
  const preview = obra ? calcCert(certTmp, obra, cs, indices) : null;
  const det = obra ? detalleRubros(certTmp, obra, cs) : [];
  const costoPeriodo = det.reduce((s, d) => s + d.costoPeriodo, 0);

  function guardar() {
    if (!obra) return; const r = calcCert(certTmp, obra, cs, indices);
    if (r.bruto <= 0 && costoPeriodo <= 0) { alert("El avance tiene que ser mayor al del certificado anterior."); return; }
    const cert = { id: uid() + Date.now(), obraId, fecha, fechaPago, cantidades: { ...acumulado }, ts: Date.now() };
    save(logH({ ...data, certs: [...(data.certs || []), cert] }, `Certificado ${esCosto ? "costo" : "cliente"} · ${obra.nombre}`)); setNuevo({}); alert("Certificado guardado.");
  }
  function abrirEditar(c) { const cant = {}; (obra?.rubros || []).forEach(r => { const v = num(c.cantidades?.[r.id]); cant[r.id] = v ? String(v).replace(".", ",") : ""; }); setEditC({ id: c.id, fecha: c.fecha || hoyISO(), fechaPago: c.fechaPago || "", cant, ajuste: c.ajusteManual != null && c.ajusteManual !== "" ? (num(c.ajusteManual) ? "$ " + fmtMiles(num(c.ajusteManual)) : "0") : "" }); }
  function guardarEdicion() {
    const idx = cs.findIndex(x => x.id === editC.id); const ant = idx > 0 ? cs[idx - 1] : null, sig = idx >= 0 ? cs[idx + 1] : null;
    const cantidades = {}; let aviso = false;
    (obra?.rubros || []).forEach(r => { let v = Math.max(0, Math.min(100, num(editC.cant[r.id]))); cantidades[r.id] = v; if (ant && v < num(ant.cantidades?.[r.id])) aviso = true; if (sig && v > num(sig.cantidades?.[r.id])) aviso = true; });
    if (aviso && !confirm("Algún rubro queda por debajo del certificado anterior o por encima del siguiente. ¿Guardar igual?")) return;
    save(logH({ ...data, certs: (data.certs || []).map(c => c.id === editC.id ? { ...c, fecha: editC.fecha, fechaPago: editC.fechaPago, cantidades, ajusteManual: String(editC.ajuste || "").trim() === "" ? null : numMoney(editC.ajuste) } : c) }, `Certificado editado · ${obra?.nombre || ""}`)); setEditC(null);
  }
  function borrarCert(id) { if (confirm("¿Eliminar este certificado?")) save({ ...data, certs: (data.certs || []).filter(c => c.id !== id) }); }
  function imprimirCertificado(c) {
    const cfg = data.config || {}; const brandName = (cfg.nombre || "V+V Construcciones").toUpperCase(); const comitente = cfg.comitente || "Belfast CM"; const brandHtml = cfg.logo ? `<div class="brand" style="display:flex;align-items:center;gap:10px"><img src="${cfg.logo}" style="height:40px;width:40px;object-fit:contain;background:#fff;border-radius:7px;padding:2px"/><div>${brandName}<small>CONSTRUCTORA</small></div></div>` : `<div class="brand">${brandName}<small>CONSTRUCTORA</small></div>`;
    const r = calcCert(c, obra, cs, indices); const ddTodos = detalleRubros(c, obra, cs); const dd = ddTodos.filter(d => d.per > 0);
    const certN = cs.findIndex(x => x.id === c.id) + 1;
    const cP = dd.reduce((s, d) => s + d.costoPeriodo, 0);
    const rows = dd.map(d => `<tr><td>${d.nombre}</td><td class="ctr">${(d.inc * 100).toFixed(1)}%</td><td class="ctr"><b>${d.per.toFixed(1)}%</b></td><td class="ctr">${(d.per * d.inc).toFixed(2)}%</td><td class="ctr">${d.pctAcum.toFixed(1)}%</td><td class="ctr" style="color:${d.pctAcum >= 100 ? '#16A34A' : '#B45309'}">${(100 - d.pctAcum).toFixed(1)}%</td><td class="rgt">${money(esCosto ? d.costoPeriodo : d.clientePeriodo)}</td></tr>`).join("");
    const tr = (t, v, cls) => `<tr class="${cls || ""}"><td colspan="6" class="rgt">${t}</td><td class="rgt">${v}</td></tr>`;
    const pctCertObra = ddTodos.reduce((s, d) => s + d.per * d.inc, 0), pctAcumObra = ddTodos.reduce((s, d) => s + d.pctAcum * d.inc, 0);
    const avanceHtml = `<div style="display:flex;gap:8px;margin:10px 0 2px"><div style="flex:1;background:#F4F6F9;border-radius:8px;padding:9px 11px"><div style="font-size:10px;color:#5B6B7F;text-transform:uppercase;letter-spacing:.05em">Este certificado</div><b style="font-size:17px">${pctCertObra.toFixed(1)}%</b><div style="font-size:10px;color:#5B6B7F">de la obra total</div></div><div style="flex:1;background:#F4F6F9;border-radius:8px;padding:9px 11px"><div style="font-size:10px;color:#5B6B7F;text-transform:uppercase;letter-spacing:.05em">Avance general</div><b style="font-size:17px">${pctAcumObra.toFixed(1)}%</b><div style="font-size:10px;color:#5B6B7F">acumulado de la obra</div></div><div style="flex:1;background:#F4F6F9;border-radius:8px;padding:9px 11px"><div style="font-size:10px;color:#5B6B7F;text-transform:uppercase;letter-spacing:.05em">Resta</div><b style="font-size:17px">${Math.max(0, 100 - pctAcumObra).toFixed(1)}%</b><div style="font-size:10px;color:#5B6B7F">para terminar la obra</div></div></div><div style="font-size:10px;color:#5B6B7F;margin:4px 0 8px">«Este cert.» es el % del rubro certificado ahora; «% obra» es lo que eso representa sobre la obra total (% del rubro × incidencia).</div>`;
    const resumen = esCosto ? tr("TOTAL COSTO DEL PERÍODO", money(cP), "neto") : `${tr("Certificado bruto", money(r.bruto))}${r.ajuste > 0 || r.provisorio ? tr(`Ajuste CAC (redet.)${r.provisorio ? " · provisorio" : ""}`, "+ " + money(r.ajuste)) : ""}${tr("Subtotal", money(r.ajustado))}${tr("Descuento anticipo", "− " + money(r.amort))}${tr("NETO A COBRAR", money(r.neto), "neto")}`;
    const fc = c.firmas || {};
    const firmaBox = (f, rol) => `<div style="width:230px;text-align:center">${f?.dataUrl ? `<img src="${f.dataUrl}" style="height:44px;display:block;margin:0 auto"/>` : `<div style="height:44px"></div>`}<div style="border-top:1px solid #0F1B2D;padding-top:5px;font-size:11px;color:#5B6B7F">${rol}${f?.nombre ? `<br><b style="color:#0F1B2D">${f.nombre}</b>` : ""}${f?.codigo ? `<br><span style="font-size:8.5px;color:#94A3B8">Cód. ${f.codigo} · ${f.ts || ""}</span>` : ""}</div></div>`;
    const fotos = (c.adjuntos || []).filter(a => a.tipo === "foto"); const videos = (c.adjuntos || []).filter(a => a.tipo === "video");
    const fotosHtml = fotos.length ? `<h2>Registro fotográfico de avance</h2><div style="display:flex;flex-wrap:wrap;gap:8px">${fotos.map(a => `<img src="${a.url}" style="width:48.5%;height:auto;max-height:340px;object-fit:contain;background:#F2F4F7;border-radius:8px;page-break-inside:avoid;break-inside:avoid;border:1px solid #E3E8EF"/>`).join("")}</div>` + (videos.length ? `<div style="margin-top:8px;font-size:11px;color:#5B6B7F">Videos de avance: ${videos.map((a, i) => `<a href="${a.url}">video ${i + 1}</a>`).join(" · ")}</div>` : "") : (videos.length ? `<h2>Videos de avance</h2><div style="font-size:11px;color:#5B6B7F">${videos.map((a, i) => `<a href="${a.url}">video ${i + 1}</a>`).join(" · ")}</div>` : "");
    const totQ = quincenasObra(obra); const deY = totQ ? ` de ${totQ}` : ""; const docTit = esCosto ? `CERTIFICADO N° ${certN}${deY} · COSTO` : `CERTIFICADO N° ${certN}${deY}`;
    const secTit = esCosto ? "Rubros (costo interno)" : "Rubros certificados (incidencia sobre el total)";
    const baseP = esCosto ? presupCosto(obra) : presupCliente(obra); const acumP = esCosto ? costoAcumDe(c.cantidades, obra) : clienteAcumDe(c.cantidades, obra); const saldoP = baseP - acumP;
    const saldoHtml = baseP > 0 ? `<div style="margin-top:12px;padding:11px 13px;background:#F4F6F9;border-radius:8px;font-size:12px"><div style="display:flex;justify-content:space-between;padding:2px 0"><span style="color:#5B6B7F">Presupuesto ${esCosto ? "de costo" : "cliente"}</span><b>${money(baseP)}</b></div><div style="display:flex;justify-content:space-between;padding:2px 0"><span style="color:#5B6B7F">Certificado acumulado (${(baseP > 0 ? acumP / baseP * 100 : 0).toFixed(0)}%)</span><b>${money(acumP)}</b></div><div style="display:flex;justify-content:space-between;padding:5px 0 0;border-top:1px solid #E3E8EF;margin-top:3px"><span style="color:#0F1B2D;font-weight:700">${esCosto ? "Resta para terminar la obra" : "Resta por cobrar al cliente"}</span><b style="color:#1B3A5B">${money(saldoP)}</b></div></div>` : "";
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Certificado ${obra.nombre}</title><style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:-apple-system,Arial,sans-serif;color:#0F1B2D;padding:0 0 34px}.head{background:#0F1B2D;color:#fff;padding:20px 40px;border-bottom:4px solid #B0894F;display:flex;justify-content:space-between;align-items:center}.brand{font-size:22px;font-weight:800}.brand small{display:block;font-size:10px;color:#B0894F;letter-spacing:2px;margin-top:2px}.doc{text-align:right;font-size:11px;color:#cdd5e0}.doc b{display:block;font-size:15px;color:#fff}.wrap{padding:0 40px}.meta{display:flex;justify-content:space-between;margin:22px 0 6px;font-size:12.5px}.meta span{color:#5B6B7F}h2{font-size:12px;color:#5B6B7F;text-transform:uppercase;letter-spacing:1px;margin:20px 0 8px;border-bottom:1px solid #E3E8EF;padding-bottom:5px}table{width:100%;border-collapse:collapse;font-size:12.5px}th{background:#EAF0F7;color:#1B3A5B;text-align:left;padding:8px 10px;font-size:10.5px;text-transform:uppercase}td{padding:8px 10px;border-bottom:1px solid #EEF1F5}.ctr{text-align:center}.rgt{text-align:right}.tot td{border:none;padding:4px 10px;font-size:13px}.tot.neto td{background:#EAF1FB;border-top:2px solid #1B3A5B;border-bottom:2px solid #1B3A5B;font-size:17px;font-weight:800;color:#1B3A5B;padding:13px 12px}.tot.neto td:first-child{border-left:2px solid #1B3A5B;border-top-left-radius:8px;border-bottom-left-radius:8px}.tot.neto td:last-child{border-right:2px solid #1B3A5B;border-top-right-radius:8px;border-bottom-right-radius:8px}.foot{display:flex;justify-content:space-between;font-size:11px;color:#5B6B7F}</style></head><body><div class="head">${brandHtml}<div class="doc"><b>${docTit}</b>Fecha: ${fmtISO(c.fecha)}</div></div><div class="wrap"><div class="meta"><div><span>Obra:</span> <b>${obra.nombre}</b></div><div><span>Comitente:</span> <b>${comitente}</b></div></div><h2>${secTit}</h2><table><thead><tr><th>Rubro</th><th class="ctr">Incid.</th><th class="ctr">Este cert.</th><th class="ctr">% obra</th><th class="ctr">Acum.</th><th class="ctr">Resta</th><th class="rgt">Importe</th></tr></thead><tbody>${rows}</tbody></table>${avanceHtml}${graficoCertificadoHTML(ddTodos)}<h2>Resumen</h2><table class="tot">${resumen}</table><div style="margin-top:14px;font-size:12px;color:#5B6B7F">Pago: <b style="color:#0F1B2D">${fmtISO(c.fechaPago)}</b></div>${saldoHtml}${fotosHtml}<div class="foot" style="margin-top:44px">${firmaBox(fc.contratista, "Contratista · V+V Construcciones")}${firmaBox(fc.cliente, "Cliente · " + comitente)}</div></div></body></html>`;
    setPdfHtml(html);
  }

  if (obras.length === 0) return <div style={{ textAlign: "center", color: T.muted, fontSize: 13, padding: "40px 20px" }}>Primero cargá una obra en <b>Presupuesto</b>.</div>;
  return (<div style={{ padding: "14px 16px 40px" }}>
    <ObraPicker obras={obras} value={obraId} onChange={e => setObraId(e.target.value)} ayuda="Todo lo que cargues abajo queda en esta obra." />
    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, padding: 16, boxShadow: SHDsm, marginBottom: 16 }}>
      <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 3 }}>Certificar {esCosto ? "· costo interno" : "· al cliente"}</div>
      <div style={{ fontSize: 11, color: T.muted, marginBottom: 12 }}>Cargás una vez el % de avance por rubro; sirve para los dos certificados.</div>
      {(obra?.rubros || []).length > 0 && <div style={{ marginBottom: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase" }}>Avance por rubro</div>
          <button onClick={() => { if (confirm("¿Certificar el cierre? Completa el avance nuevo para llegar al 100%.")) { const nc = {}; (obra.rubros || []).forEach(r => { const ant = ultimo ? num(ultimo.cantidades?.[r.id]) : 0; nc[r.id] = Math.max(0, 100 - ant); }); setNuevo(nc); } }} style={{ background: T.al, color: T.accent, border: "none", borderRadius: 7, padding: "5px 9px", fontSize: 10.5, fontWeight: 700, cursor: "pointer" }}>Cierre 100%</button>
        </div>
        <div style={{ fontSize: 10.5, color: T.muted, marginBottom: 9 }}>Escribí solo el <b>% NUEVO</b> de este certificado. El acumulado se suma solo y cobrás únicamente lo nuevo.</div>
        <div style={{ display: "flex", gap: 6, fontSize: 9, color: T.muted, fontWeight: 700, textTransform: "uppercase", padding: "0 2px 3px" }}><span style={{ flex: 1 }}>Rubro</span><span style={{ width: 52, textAlign: "center" }}>Anterior</span><span style={{ width: 58, textAlign: "center" }}>Nuevo</span><span style={{ width: 54, textAlign: "center" }}>Acum.</span><span style={{ width: 48, textAlign: "center" }}>Resta</span></div>
        {(obra.rubros || []).map(r => { const inc = incidencia(obra, r) * 100; const ant = ultimo ? num(ultimo.cantidades?.[r.id]) : 0; const nv = num(nuevo[r.id]); const acum = Math.min(100, ant + nv); const val = esCosto ? (nv / 100) * incidencia(obra, r) * presupCosto(obra) : (nv / 100) * incidencia(obra, r) * presupCliente(obra);
          return (<div key={r.id} style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 7 }}>
            <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 12.5, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.nombre}</div><div style={{ fontSize: 10, color: T.muted }}>incid. {inc.toFixed(1)}%{nv > 0 ? ` · ${nv}% del rubro = ${(nv * inc / 100).toFixed(2)}% de la obra = ${money(val)}` : ""}</div></div>
            <span style={{ width: 52, textAlign: "center", fontSize: 13, fontWeight: 700, color: T.sub }}>{ant}%</span>
            <div style={{ width: 58, display: "flex", alignItems: "center", gap: 1, justifyContent: "center" }}><input value={nuevo[r.id] ?? ""} onChange={e => setNuevo(a => ({ ...a, [r.id]: e.target.value }))} inputMode="decimal" placeholder="0" style={{ ...inp, marginTop: 0, width: 44, textAlign: "center", padding: "10px 2px" }} /><span style={{ fontSize: 11, color: T.sub }}>%</span></div>
            <span style={{ width: 54, textAlign: "center", fontSize: 13, fontWeight: 800, color: acum > ant ? T.accent : T.muted }}>{acum}%</span>
            <span style={{ width: 48, textAlign: "center", fontSize: 12, fontWeight: 700, color: acum >= 100 ? T.ok : T.warn }}>{100 - acum}%</span>
          </div>); })}
        {(() => { const base = esCosto ? presupCosto(obra) : presupCliente(obra); const ya = ultimo ? (esCosto ? costoAcumDe(ultimo.cantidades, obra) : clienteAcumDe(ultimo.cantidades, obra)) : 0; const saldo = base - ya; const avance = base > 0 ? ya / base * 100 : 0; const antic = anticipoDe(obra); const amortYa = cs.reduce((s, cc) => s + calcCert(cc, obra, cs, indices).amort, 0); const dispAnt = antic - amortYa; return base > 0 ? <div style={{ background: T.bg, borderRadius: 9, padding: "10px 11px", marginTop: 4, fontSize: 11.5 }}>
          {(() => { const pctEste = (obra.rubros || []).reduce((s, r) => s + Math.max(0, Math.min(100, (ultimo ? num(ultimo.cantidades?.[r.id]) : 0) + num(nuevo[r.id])) - (ultimo ? num(ultimo.cantidades?.[r.id]) : 0)) * incidencia(obra, r), 0); const pctTot = avance + pctEste; return <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>{[["Este certificado", pctEste, "de la obra"], ["Avance general", pctTot, "acumulado"], ["Resta", Math.max(0, 100 - pctTot), "para terminar"]].map(([l, v, s]) => <div key={l} style={{ flex: 1, background: T.card, border: `1px solid ${T.border}`, borderRadius: 8, padding: "7px 8px" }}><div style={{ fontSize: 9, color: T.muted, fontWeight: 700, textTransform: "uppercase" }}>{l}</div><div style={{ fontSize: 16, fontWeight: 800 }}>{v.toFixed(1)}%</div><div style={{ fontSize: 9.5, color: T.muted }}>{s}</div></div>)}</div>; })()}
          <div style={{ display: "flex", justifyContent: "space-between", padding: "1px 0" }}><span style={{ color: T.sub }}>Presupuesto {esCosto ? "de costo" : "cliente"}</span><b>{money(base)}</b></div>
          <div style={{ display: "flex", justifyContent: "space-between", padding: "1px 0" }}><span style={{ color: T.sub }}>Ya certificado ({avance.toFixed(0)}%)</span><b>{money(ya)}</b></div>
          <div style={{ display: "flex", justifyContent: "space-between", padding: "3px 0 0", borderTop: `1px solid ${T.border}`, marginTop: 3 }}><span style={{ color: T.text, fontWeight: 700 }}>{esCosto ? "Resta para terminar la obra" : "Resta por cobrar al cliente"}</span><b style={{ color: esCosto ? T.warn : T.accent }}>{money(saldo)}</b></div>
          {!esCosto && antic > 0 && <div style={{ display: "flex", justifyContent: "space-between", padding: "5px 0 0", borderTop: `1px solid ${T.border}`, marginTop: 5 }}><span style={{ color: T.text, fontWeight: 700 }}>Anticipo disponible</span><b style={{ color: T.ok }}>{money(dispAnt)}</b></div>}
          {!esCosto && antic > 0 && <div style={{ fontSize: 10, color: T.muted, marginTop: 2 }}>Adelanto {obra.anticipoTipo === "monto" ? "(monto fijo)" : num(obra.anticipoPct) + "%"}: {money(antic)} · amortizado {money(amortYa)}</div>}
        </div> : null; })()}
      </div>}
      {!esCosto && <IndicesPanel data={data} save={save} obra={obra} fecha={fecha} indices={indices} />}
      <div style={{ display: "flex", gap: 10 }}>
        <div style={{ flex: 1 }}><Field label="Fecha"><input type="date" value={fecha} onChange={e => setFecha(e.target.value)} style={inp} /></Field></div>
        <div style={{ flex: 1 }}><Field label="Paga (viernes)"><input type="date" value={fechaPago} onChange={e => setFechaPago(e.target.value)} style={inp} /></Field></div>
      </div>
      {preview && (esCosto ? costoPeriodo > 0 : preview.bruto > 0) && <div style={{ background: T.al, borderRadius: 11, padding: 13, margin: "4px 0 14px" }}>
        {esCosto ? <><div style={{ fontSize: 10, fontWeight: 800, color: T.warn, letterSpacing: "0.06em", marginBottom: 4 }}>CERTIFICADO DE COSTO</div>
          {det.filter(d => d.per > 0).map((d, i) => <Line key={i} t={`${d.nombre} (${d.pctAcum.toFixed(0)}%)`} v={money(d.costoPeriodo)} />)}
          <div style={{ borderTop: `1px solid ${T.border}`, marginTop: 5, paddingTop: 6, display: "flex", justifyContent: "space-between" }}><span style={{ fontSize: 13, fontWeight: 800 }}>Total costo directo</span><Money v={costoPeriodo} c={T.warn} /></div></>
          : <><div style={{ fontSize: 10, fontWeight: 800, color: T.accent, letterSpacing: "0.06em", marginBottom: 4 }}>CERTIFICADO AL CLIENTE</div>
          {det.filter(d => d.per > 0).map((d, i) => <Line key={i} t={`${d.nombre} · incid ${(d.inc * 100).toFixed(0)}% (${d.pctAcum.toFixed(0)}% ac. · resta ${(100 - d.pctAcum).toFixed(0)}%)`} v={money(d.clientePeriodo)} />)}
          <div style={{ borderTop: `1px solid ${T.border}`, margin: "5px 0", paddingTop: 6 }}><Line t="Bruto" v={money(preview.bruto)} />{(preview.ajuste > 0 || preview.provisorio) && <Line t={`Ajuste CAC${preview.provisorio ? " · prov." : ""}`} v={"+ " + money(preview.ajuste)} c={T.ok} />}<Line t="Descuento anticipo" v={"− " + money(preview.amort)} c="#B45309" /></div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: `${T.accent}1A`, border: `1.5px solid ${T.accent}`, borderRadius: 10, padding: "11px 13px", marginTop: 8 }}><span style={{ fontSize: 13.5, fontWeight: 800, color: T.accent }}>Neto a cobrar</span><span style={{ fontSize: 17, fontWeight: 800, color: T.accent, fontVariantNumeric: "tabular-nums" }}>{money(preview.neto)}</span></div></>}
      </div>}
      {preview && obra && (esCosto ? costoPeriodo <= 0 : preview.bruto <= 0) && <div style={{ background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 9, padding: 11, fontSize: 12, color: "#92400E", margin: "4px 0 14px" }}>Este certificado da $0. Para el 2° certificado y siguientes, subí el % acumulado de algún rubro por encima del certificado anterior (o usá "Cierre 100%").</div>}
      <button onClick={guardar} style={{ width: "100%", background: T.accent, color: "#fff", border: "none", borderRadius: 10, padding: "13px", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>Guardar certificado</button>
    </div>
    {cs.length > 0 && <div>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", letterSpacing: "0.05em", margin: "4px 0 8px" }}>Certificados de {obra?.nombre}</div>
      {cs.length > 0 && (() => {
        const enPeriodo = cs.filter(c => (!periodoDesde || c.fecha >= periodoDesde) && (!periodoHasta || c.fecha <= periodoHasta));
        const totalGeneral = cs.reduce((s, c) => s + (esCosto ? detalleRubros(c, obra, cs).reduce((s2, d) => s2 + d.costoPeriodo, 0) : calcCert(c, obra, cs, indices).neto), 0);
        const totalPeriodo = enPeriodo.reduce((s, c) => s + (esCosto ? detalleRubros(c, obra, cs).reduce((s2, d) => s2 + d.costoPeriodo, 0) : calcCert(c, obra, cs, indices).neto), 0);
        const hayFiltro = periodoDesde || periodoHasta;
        return (<div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 14, padding: 14, marginBottom: 12, boxShadow: SHDsm }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: T.sub }}>Certificado general · {cs.length} cert.</span>
            <b style={{ fontSize: 18, color: esCosto ? T.warn : T.accent }}>{money(totalGeneral)}</b>
          </div>
          <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${T.border}` }}>
            <div style={{ fontSize: 10.5, color: T.muted, marginBottom: 6 }}>Buscar por período (opcional)</div>
            <div style={{ display: "flex", gap: 8 }}>
              <input type="date" value={periodoDesde} onChange={e => setPeriodoDesde(e.target.value)} style={{ ...inp, marginTop: 0, flex: 1, fontSize: 13 }} />
              <input type="date" value={periodoHasta} onChange={e => setPeriodoHasta(e.target.value)} style={{ ...inp, marginTop: 0, flex: 1, fontSize: 13 }} />
              {hayFiltro && <button onClick={() => { setPeriodoDesde(""); setPeriodoHasta(""); }} style={{ background: "none", border: `1px solid ${T.border}`, color: T.muted, borderRadius: 9, padding: "0 12px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>✕</button>}
            </div>
            {hayFiltro && <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
              <span style={{ fontSize: 11.5, color: T.sub }}>{enPeriodo.length} cert. en el período</span>
              <b style={{ fontSize: 14 }}>{money(totalPeriodo)}</b>
            </div>}
          </div>
        </div>);
      })()}
      {cs.slice().reverse().map(c => { const r = calcCert(c, obra, cs, indices); const cP = detalleRubros(c, obra, cs).reduce((s, d) => s + d.costoPeriodo, 0); return (
        <div key={c.id} style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 14, padding: "12px 14px", marginBottom: 9, boxShadow: SHDsm }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div style={{ minWidth: 0 }}><div style={{ fontSize: 13, fontWeight: 800, color: esCosto ? T.warn : T.accent }}>{esCosto ? money(cP) : money(r.neto)}{(c.firmas?.cliente || c.firmas?.contratista) ? <span style={{ fontSize: 10, fontWeight: 700, color: T.ok, marginLeft: 6 }}>✓ conforme</span> : null}</div><div style={{ fontSize: 11, color: T.sub }}>Cert. N° {cs.findIndex(x => x.id === c.id) + 1}{quincenasObra(obra) ? ` de ${quincenasObra(obra)}` : ""} · {fmtISO(c.fecha)}</div></div>
            <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
              <button onClick={() => editC && editC.id === c.id ? setEditC(null) : abrirEditar(c)} style={{ background: T.al, color: T.accent, border: "none", borderRadius: 7, padding: "6px 9px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>✎ Editar</button>
              <button onClick={() => setFirmando(c)} style={{ background: T.al, color: T.accent, border: "none", borderRadius: 7, padding: "6px 9px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>✍️</button>
              <button onClick={() => imprimirCertificado(c)} style={{ background: T.navy, color: "#fff", border: "none", borderRadius: 7, padding: "6px 9px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>📄 PDF</button>
              <button onClick={() => borrarCert(c.id)} style={{ background: "none", border: "1px solid #FECACA", color: "#EF4444", borderRadius: 7, padding: "6px 9px", fontSize: 11, cursor: "pointer" }}>✕</button>
            </div>
          </div>
          {editC && editC.id === c.id && (() => { const tmp = { ...c, fecha: editC.fecha, ajusteManual: String(editC.ajuste || "").trim() === "" ? null : numMoney(editC.ajuste), cantidades: Object.fromEntries((obra?.rubros || []).map(r => [r.id, Math.max(0, Math.min(100, num(editC.cant[r.id])))])) }; let rr = null; try { rr = calcCert(tmp, obra, cs.map(x => x.id === c.id ? tmp : x), indices); } catch { } return (
            <div style={{ marginTop: 10, padding: "10px 11px", borderRadius: 12, border: `1px solid ${T.border}`, background: T.al }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 6 }}>Editar certificado · avance acumulado por rubro</div>
              <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                <label style={{ flex: 1, fontSize: 10.5, color: T.muted }}>Fecha<input type="date" value={editC.fecha} onChange={e => setEditC({ ...editC, fecha: e.target.value })} style={{ ...inpSm, width: "100%", boxSizing: "border-box" }} /></label>
                <label style={{ flex: 1, fontSize: 10.5, color: T.muted }}>Fecha de pago<input type="date" value={editC.fechaPago} onChange={e => setEditC({ ...editC, fechaPago: e.target.value })} style={{ ...inpSm, width: "100%", boxSizing: "border-box" }} /></label>
              </div>
              {(obra?.rubros || []).map(r => <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 0", borderTop: `1px solid ${T.border}` }}>
                <span style={{ flex: 1, minWidth: 0, fontSize: 12, color: T.text }}>{r.nombre}</span>
                <input inputMode="decimal" value={editC.cant[r.id] || ""} onChange={e => setEditC({ ...editC, cant: { ...editC.cant, [r.id]: e.target.value.replace(/[^0-9,.]/g, "") } })} placeholder="0" style={{ ...inpSm, width: 70, textAlign: "right", boxSizing: "border-box" }} /><span style={{ fontSize: 11, color: T.muted }}>%</span>
              </div>)}
              {!esCosto && <div style={{ marginTop: 8, paddingTop: 8, borderTop: `1px solid ${T.border}` }}>
                <div style={{ fontSize: 10.5, color: T.muted, marginBottom: 4 }}>Ajuste CAC de este certificado (vacío = automático)</div>
                <div style={{ display: "flex", gap: 6 }}>
                  <input inputMode="numeric" value={editC.ajuste} onChange={e => setEditC({ ...editC, ajuste: e.target.value.trim() === "" ? "" : e.target.value.trim() === "0" ? "0" : "$ " + fmtMiles(e.target.value) })} placeholder={rr ? "Automático: " + money(calcCert({ ...c, ajusteManual: null }, obra, cs, indices).ajuste) : "Automático"} style={{ ...inpSm, flex: 1, boxSizing: "border-box" }} />
                  <button onClick={() => setEditC({ ...editC, ajuste: "0" })} style={{ background: "none", border: "1px solid #FECACA", color: "#EF4444", borderRadius: 8, padding: "6px 10px", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}>Sacar ajuste CAC</button>
                  {editC.ajuste !== "" && <button onClick={() => setEditC({ ...editC, ajuste: "" })} style={{ background: "none", border: `1px solid ${T.border}`, color: T.muted, borderRadius: 8, padding: "6px 10px", fontSize: 11.5, cursor: "pointer" }}>Automático</button>}
                </div>
              </div>}
              {rr && !esCosto && <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8, fontSize: 12, color: T.sub }}><span>Neto a cobrar con estos valores</span><b style={{ color: T.accent }}>{money(rr.neto)}</b></div>}
              <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <button onClick={guardarEdicion} className="vv-gema" style={{ flex: 1, borderRadius: 999, padding: "10px", fontWeight: 700, cursor: "pointer" }}>Guardar cambios</button>
                <button onClick={() => setEditC(null)} style={{ background: "none", border: `1px solid ${T.border}`, color: T.muted, borderRadius: 999, padding: "10px 14px", cursor: "pointer" }}>Cancelar</button>
              </div>
            </div>); })()}
          {!esCosto && <CobroCert c={c} n={cs.findIndex(x => x.id === c.id) + 1} obra={obra} cs={cs} data={data} save={save} />}
          <AdjuntosCert cert={c} data={data} save={save} />
        </div>); })}
    </div>}
    {firmando && <FirmasModal cert={firmando} obra={obras.find(o => o.id === firmando.obraId)} onClose={() => setFirmando(null)} onSave={(firmas) => { save({ ...data, certs: (data.certs || []).map(c => c.id === firmando.id ? { ...c, firmas } : c) }); setFirmando(null); }} />}
    {pdfHtml && <PdfOverlay html={pdfHtml} onClose={() => setPdfHtml(null)} />}
  </div>);
}

// ═══════════ CAC mensual (%)
function AddMesIndice({ onAdd }) {
  const [m, setM] = useState(""); const [v, setV] = useState("");
  return <div style={{ display: "flex", gap: 8, marginTop: 6, alignItems: "center" }}>
    <input type="month" value={m} onChange={e => setM(e.target.value)} style={{ ...inp, marginTop: 0, flex: 1 }} />
    <input value={v} onChange={e => setV(e.target.value)} inputMode="decimal" placeholder="% CAC" style={{ ...inp, marginTop: 0, width: 100, textAlign: "right" }} />
    <button onClick={() => { if (m && v) { onAdd(m, v); setM(""); setV(""); } }} style={{ background: T.accent, color: "#fff", border: "none", borderRadius: 8, padding: "11px 12px", fontWeight: 700, cursor: "pointer" }}>＋</button>
  </div>;
}
function IndicesPanel({ data, save, obra, fecha, indices }) {
  const [open, setOpen] = useState(false);
  const mesCert = mesDe(fecha);
  const rr = cacMes(mesCert, indices);
  const pctMes = (indices || {})[mesCert];
  const setIndice = (mes, valor) => { const next = { ...(data.cacMensual || {}) }; const v = String(valor).trim(); if (v === "") delete next[mes]; else next[mes] = num(v.replace(",", ".")); save({ ...data, cacMensual: next }); };
  const meses = Array.from(new Set([...Object.keys(indices || {}), obra?.mesBase, mesCert].filter(Boolean))).sort();
  return (<div style={{ background: T.al, borderRadius: 11, padding: 12, marginBottom: 12 }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
      <div style={{ minWidth: 0 }}><div style={{ fontSize: 10.5, fontWeight: 800, color: T.sub, textTransform: "uppercase", letterSpacing: "0.04em" }}>Redeterminación CAC</div>
        {rr.provisorio
          ? <div style={{ fontSize: 11.5, color: T.warn, marginTop: 3, fontWeight: 600 }}>Falta el CAC de {mesLabel(mesCert)} · provisorio (0%). Cargalo cuando salga.</div>
          : <div style={{ fontSize: 12.5, marginTop: 3 }}>CAC {mesLabel(mesCert)}: <b>{num(pctMes).toFixed(2)}%</b></div>}
      </div>
      <button onClick={() => setOpen(o => !o)} style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 8, padding: "7px 11px", fontSize: 12, fontWeight: 700, color: T.accent, cursor: "pointer", flexShrink: 0 }}>{open ? "Cerrar" : "CAC %"}</button>
    </div>
    {open && <div style={{ marginTop: 10 }}>
      <div style={{ fontSize: 10.5, color: T.muted, marginBottom: 8 }}>Cargá el % del CAC de cada mes cuando sale (ej: 3). El ajuste de cada certificado se calcula sobre el saldo que quedó pendiente después del certificado anterior (no sobre el presupuesto total), con el IPC acumulado entre uno y otro. Si falta un mes, va provisorio en 0% y recalcula solo al cargarlo.</div>
      {meses.map(m => { const r2 = cacMes(m, indices); return <div key={m} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
        <span style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>{mesLabel(m)}{m === mesCert ? " · este cert" : ""}</span>
        <input defaultValue={indices[m] ?? ""} onBlur={e => setIndice(m, e.target.value)} inputMode="decimal" placeholder="% CAC" style={{ ...inp, marginTop: 0, width: 92, textAlign: "right" }} /><span style={{ fontSize: 12, color: T.sub }}>%</span>{indices[m] != null && <button onClick={() => setIndice(m, "")} style={{ background: "none", border: "1px solid #FECACA", color: "#EF4444", borderRadius: 6, padding: "6px 8px", fontSize: 11, cursor: "pointer" }}>✕</button>}
      </div>; })}
      <AddMesIndice onAdd={setIndice} />
    </div>}
  </div>);
}

// ═══════════ Firma con el dedo
function SignaturePad({ value, onChange }) {
  const ref = useRef(null); const drawing = useRef(false);
  useEffect(() => { const c = ref.current; if (!c) return; const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); if (value) { const img = new Image(); img.onload = () => ctx.drawImage(img, 0, 0, c.width, c.height); img.src = value; } }, []);
  const pos = (e) => { const c = ref.current, r = c.getBoundingClientRect(), t = e.touches ? e.touches[0] : e; return { x: (t.clientX - r.left) * (c.width / r.width), y: (t.clientY - r.top) * (c.height / r.height) }; };
  const start = (e) => { e.preventDefault(); drawing.current = true; const ctx = ref.current.getContext("2d"), p = pos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.strokeStyle = "#0F1B2D"; ctx.lineWidth = 2.4; ctx.lineCap = "round"; ctx.lineJoin = "round"; };
  const move = (e) => { if (!drawing.current) return; e.preventDefault(); const ctx = ref.current.getContext("2d"), p = pos(e); ctx.lineTo(p.x, p.y); ctx.stroke(); };
  const end = () => { if (!drawing.current) return; drawing.current = false; try { onChange(ref.current.toDataURL("image/png")); } catch { } };
  const clear = () => { const c = ref.current, ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); onChange(""); };
  return (<div><canvas ref={ref} width={520} height={150} onMouseDown={start} onMouseMove={move} onMouseUp={end} onMouseLeave={end} onTouchStart={start} onTouchMove={move} onTouchEnd={end} style={{ width: "100%", height: 120, border: `1px solid ${T.border}`, borderRadius: 8, background: "#fff", touchAction: "none", display: "block" }} />
    <button onClick={clear} style={{ background: "none", border: "none", color: T.muted, fontSize: 11.5, marginTop: 3, cursor: "pointer", textDecoration: "underline" }}>Limpiar</button></div>);
}
function genCodigo(fecha) { return "VV-" + String(fecha || hoyISO()).replace(/-/g, "") + "-" + Math.random().toString(36).slice(2, 6).toUpperCase(); }
function ConfigModal({ data, save, onClose }) {
  const cfg = data.config || {};
  const [subiendo, setSubiendo] = useState(false);
  const [subiendoFondo, setSubiendoFondo] = useState(false);
  const setCfg = (k, v) => save({ ...data, config: { ...(data.config || {}), [k]: v } });
  async function subirLogo(e) { const f = e.target.files && e.target.files[0]; if (!f) return; setSubiendo(true); const url = await subirArchivo(f); if (url) setCfg("logo", url); else alert("No se pudo subir. Revisá la conexión."); setSubiendo(false); e.target.value = ""; }
  async function subirFondo(e) { const f = e.target.files && e.target.files[0]; if (!f) return; setSubiendoFondo(true); const url = await subirArchivo(f); if (url) { save({ ...data, config: { ...(data.config || {}), fondoUrl: url, fondo: "" } }); } else alert("No se pudo subir. Revisá la conexión."); setSubiendoFondo(false); e.target.value = ""; }
  return (<div style={{ position: "fixed", inset: 0, background: "rgba(11,22,34,.55)", zIndex: 450, display: "flex", alignItems: "flex-end", justifyContent: "center" }} onClick={onClose}>
    <div onClick={e => e.stopPropagation()} style={{ background: T.page, borderRadius: "18px 18px 0 0", padding: 20, width: "100%", maxWidth: 680, maxHeight: "90vh", overflowY: "auto" }}>
      <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 3, letterSpacing: "-0.01em" }}>Personalización</div>
      <div style={{ fontSize: 12, color: T.muted, marginBottom: 18 }}>Cambiá el logo y los datos que aparecen en la app y en los PDF.</div>
      <Field label="Logo de la empresa">
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 6 }}>
          <div style={{ width: 60, height: 60, borderRadius: 13, background: cfg.logo ? "#fff" : `linear-gradient(145deg, ${BRASS}, #c9a869)`, border: `1px solid ${T.border}`, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0 }}>{cfg.logo ? <img src={cfg.logo} style={{ width: "100%", height: "100%", objectFit: "contain" }} /> : <span style={{ fontSize: 15, fontWeight: 800, color: T.navy }}>V+V</span>}</div>
          <label style={{ background: T.al, color: T.accent, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px 14px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>{subiendo ? "Subiendo…" : cfg.logo ? "Cambiar logo" : "Subir logo"}<input type="file" accept="image/*" onChange={subirLogo} style={{ display: "none" }} /></label>
          {cfg.logo && <button onClick={() => setCfg("logo", "")} style={{ background: "none", border: `1px solid #FECACA`, color: "#EF4444", borderRadius: 9, padding: "10px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>Quitar</button>}
        </div>
      </Field>
      <Field label="Nombre de la empresa"><input defaultValue={cfg.nombre ?? ""} onBlur={e => setCfg("nombre", e.target.value)} placeholder="V+V Construcciones" style={inp} /></Field>
      <Field label="Subtítulo"><input defaultValue={cfg.subtitulo ?? ""} onBlur={e => setCfg("subtitulo", e.target.value)} placeholder="Finanzas y Certificaciones" style={inp} /></Field>
      <Field label="Comitente (aparece en los PDF)"><input defaultValue={cfg.comitente ?? ""} onBlur={e => setCfg("comitente", e.target.value)} placeholder="Belfast CM" style={inp} /></Field>
      <Field label="Modo de color">
        <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
          {[["claro", "☀︎ Claro"], ["oscuro", "🌙 Oscuro"]].map(([k, l]) => <button key={k} onClick={() => setCfg("modo", k)} style={{ flex: 1, background: (cfg.modo || "claro") === k ? T.accent : T.al, color: (cfg.modo || "claro") === k ? "#fff" : T.sub, border: `1px solid ${T.border}`, borderRadius: 10, padding: "11px", fontSize: 13.5, fontWeight: 700, cursor: "pointer" }}>{l}</button>)}
        </div>
      </Field>
      <Field label="Tipografía">
        <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginTop: 6 }}>
          {FUENTES.map(([k, l, fam]) => <button key={k} onClick={() => setCfg("fuente", k)} style={{ background: (cfg.fuente || "") === k ? T.accent : T.al, color: (cfg.fuente || "") === k ? "#fff" : T.text, border: `1px solid ${T.border}`, borderRadius: 9, padding: "9px 13px", fontSize: 13.5, fontWeight: 600, cursor: "pointer", fontFamily: fam }}>{l}</button>)}
        </div>
      </Field>
      <Field label="Fondo de pantalla">
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
          {(cfg.modo === "oscuro" ? FONDOS_DARK : FONDOS).map(([k, l, bg]) => { const sel = cfg.modo === "oscuro" ? (cfg.fondoDark || "") === k : (cfg.fondo || "") === k; return <button key={k} onClick={() => save({ ...data, config: { ...(data.config || {}), [cfg.modo === "oscuro" ? "fondoDark" : "fondo"]: k, fondoUrl: "" } })} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, background: "none", border: "none", cursor: "pointer", padding: 0 }}>
            <div style={{ width: 50, height: 50, borderRadius: 11, background: bg, border: `2px solid ${sel && !cfg.fondoUrl ? BRASS : T.border}` }} />
            <span style={{ fontSize: 10.5, color: T.sub, fontWeight: 600 }}>{l}</span>
          </button>; })}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 12 }}>
          {cfg.fondoUrl && <div style={{ width: 52, height: 52, borderRadius: 11, background: `url("${cfg.fondoUrl}") center/cover`, border: `2px solid ${BRASS}`, flexShrink: 0 }} />}
          <label style={{ background: T.al, color: T.accent, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px 14px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>{subiendoFondo ? "Subiendo…" : cfg.fondoUrl ? "Cambiar foto" : "Subir foto de fondo"}<input type="file" accept="image/*" onChange={subirFondo} style={{ display: "none" }} /></label>
          {cfg.fondoUrl && <button onClick={() => setCfg("fondoUrl", "")} style={{ background: "none", border: `1px solid #FECACA`, color: "#EF4444", borderRadius: 9, padding: "10px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>Quitar</button>}
        </div>
        <div style={{ fontSize: 10.5, color: T.muted, marginTop: 6 }}>La foto se ve suave de fondo para no molestar la lectura. Las tarjetas quedan siempre legibles.</div>
      </Field>
      <div style={{ marginTop: 16, paddingTop: 14, borderTop: `1px solid ${T.border}` }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 4 }}>Respaldo de datos</div>
        <div style={{ fontSize: 10.5, color: T.muted, marginBottom: 8 }}>Tus datos ya se guardan solos en la nube. Igual podés descargar copias por las dudas.</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button onClick={() => exportarExcel(data)} style={{ flex: "1 1 45%", background: "#1D6F42", color: "#fff", border: "none", borderRadius: 9, padding: "11px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>Descargar Excel</button>
          <button onClick={() => descargarArchivo(`VV-Finanzas-RESPALDO-${hoyISO()}.json`, JSON.stringify(data, null, 2), "application/json")} style={{ flex: "1 1 45%", background: T.navy, color: "#fff", border: "none", borderRadius: 9, padding: "11px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>Respaldo completo</button>
        </div>
        <label style={{ display: "block", textAlign: "center", background: T.al, color: T.accent, border: `1px dashed ${T.border}`, borderRadius: 9, padding: "11px", fontSize: 12.5, fontWeight: 700, cursor: "pointer", marginTop: 8 }}>Restaurar desde respaldo (.json)<input type="file" accept=".json,application/json" onChange={async e => { const f = e.target.files && e.target.files[0]; if (!f) return; try { const txt = await f.text(); const obj = JSON.parse(txt); if (!obj || typeof obj !== "object") throw new Error("Archivo inválido"); if (confirm("Esto REEMPLAZA todos los datos actuales por los del respaldo. ¿Continuar?")) { save(obj); alert("Respaldo restaurado ✓"); } } catch (err) { alert("No se pudo restaurar: " + (err && err.message)); } e.target.value = ""; }} style={{ display: "none" }} /></label>
        <div style={{ fontSize: 10, color: T.muted, marginTop: 6 }}>El "Excel" (.xlsx) sale con una hoja por modelo (Obras cliente, Certificados, Movimientos, Gastos, Sociedad, Particulares, Edificios, Presupuestos), igual que la app. El "Respaldo completo" (.json) es el que sirve para restaurar todo exacto si perdés el acceso — guardalo en tu mail o en Archivos.</div>
      </div>
      <div style={{ marginTop: 16, paddingTop: 14, borderTop: `1px solid ${T.border}` }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 8 }}>Otras apps de V+V</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {[["mi-asistente.html", "🤖 Mi Asistente"], ["index.html", "🏗 V+V"], ["cliente.html", "👤 Cliente"], ["contratista.html", "🧰 Contratista"], ["nicolas.html", "📋 Nicolás"]].map(([href, l]) => <a key={href} href={href} style={{ background: T.al, color: T.accent, border: `1px solid ${T.border}`, borderRadius: 9, padding: "9px 13px", fontSize: 12.5, fontWeight: 700, textDecoration: "none" }}>{l}</a>)}
        </div>
        <div style={{ fontSize: 10.5, color: T.muted, marginTop: 7 }}>Se abren en la misma ventana. Mi Asistente ya ve estas finanzas para responderte por plata.</div>
      </div>
      <button onClick={onClose} style={{ width: "100%", background: T.accent, color: "#fff", border: "none", borderRadius: 11, padding: "14px", fontSize: 14, fontWeight: 700, cursor: "pointer", marginTop: 6 }}>Listo</button>
    </div>
  </div>);
}
function PdfOverlay({ html, onClose, nombre, titulo }) {
  const ref = useRef(null); const [gen, setGen] = useState(false);
  const imprimir = () => { try { const w = ref.current && ref.current.contentWindow; if (w) { w.focus(); w.print(); } } catch { alert("No se pudo abrir la impresión."); } };
  async function compartirWA() {
    setGen(true);
    try {
      const win = ref.current && ref.current.contentWindow, doc = ref.current && ref.current.contentDocument;
      if (!win || !doc) throw new Error("preview no lista");
      if (!win.html2pdf) { await new Promise((res, rej) => { const s = doc.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js"; s.onload = res; s.onerror = () => rej(new Error("no se pudo cargar el generador")); doc.head.appendChild(s); }); }
      const opt = { margin: 6, image: { type: "jpeg", quality: 0.95 }, html2canvas: { scale: 2, useCORS: true }, jsPDF: { unit: "mm", format: "a4", orientation: "portrait" }, pagebreak: { mode: ["css", "legacy"], avoid: [".nb", "tr", "h2", "svg"] } };
      const blob = await win.html2pdf().set(opt).from(doc.body).outputPdf("blob");
      const file = new File([blob], nombre || "VV-reporte.pdf", { type: "application/pdf" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: titulo || (nombre ? String(nombre).replace(/\.pdf$/i, "") : "Reporte V+V") }); }
      else { const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = nombre || "VV-reporte.pdf"; document.body.appendChild(a); a.click(); setTimeout(() => { try { a.remove(); } catch { } URL.revokeObjectURL(url); }, 1500); }
    } catch (e) { if (!(e && e.name === "AbortError")) alert('No pude generar el PDF para compartir directo (a veces pasa por las fotos). Usá "Guardar / Imprimir" y desde ahí tocá Compartir → WhatsApp o Guardar en Archivos.'); }
    setGen(false);
  }
  return (<div style={{ position: "fixed", inset: 0, background: "#0F1B2D", zIndex: 500, display: "flex", flexDirection: "column" }}>
    <div style={{ display: "flex", gap: 8, padding: "10px 12px", paddingTop: "max(10px, env(safe-area-inset-top))", background: "#111", borderBottom: `1px solid rgba(255,255,255,.1)`, alignItems: "center", flexWrap: "wrap" }}>
      <button onClick={onClose} style={{ background: "rgba(255,255,255,.14)", color: "#fff", border: "none", borderRadius: 9, padding: "10px 14px", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>✕</button>
      <button onClick={imprimir} style={{ background: BRASS, color: "#fff", border: "none", borderRadius: 9, padding: "10px 16px", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>Guardar / Imprimir</button>
      <div style={{ flex: 1 }} />
      <button onClick={compartirWA} disabled={gen} style={{ background: gen ? "rgba(37,211,102,.5)" : "#25D366", color: "#fff", border: "none", borderRadius: 9, padding: "10px 16px", fontWeight: 700, fontSize: 13, cursor: gen ? "default" : "pointer" }}>{gen ? "Generando…" : "WhatsApp"}</button>
    </div>
    <iframe ref={ref} srcDoc={html} title="pdf" style={{ flex: 1, width: "100%", border: "none", background: "#fff" }} />
    <div style={{ height: "env(safe-area-inset-bottom)", background: "#0F1B2D", flexShrink: 0 }} />
  </div>);
}
function AdjuntosCert({ cert, data, save }) {
  const [subiendo, setSubiendo] = useState(false);
  const adj = cert.adjuntos || [];
  async function onFiles(e) {
    const files = Array.from(e.target.files || []); if (!files.length) return;
    setSubiendo(true); const nuevos = [];
    for (const f of files) { const url = await subirArchivo(f); if (url) nuevos.push({ url, tipo: (f.type || "").startsWith("video") ? "video" : "foto", ts: Date.now() }); }
    if (nuevos.length) save({ ...data, certs: (data.certs || []).map(c => c.id === cert.id ? { ...c, adjuntos: [...(c.adjuntos || []), ...nuevos] } : c) });
    setSubiendo(false); e.target.value = "";
  }
  function quitar(url) { if (!confirm("¿Quitar este archivo?")) return; save({ ...data, certs: (data.certs || []).map(c => c.id === cert.id ? { ...c, adjuntos: (c.adjuntos || []).filter(a => a.url !== url) } : c) }); }
  return (<div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 9, alignItems: "center" }}>
    {adj.map((a, i) => (<div key={i} style={{ position: "relative", width: 120, height: 90, flex: "0 0 auto" }}>
      {a.tipo === "video" ? <video src={a.url} controls playsInline style={{ width: 120, height: 90, objectFit: "contain", background: "#000", borderRadius: 9, display: "block", border: `1px solid ${T.border}` }} /> : <img src={a.url} onClick={() => verFotoGrande(a.url)} style={{ width: 120, height: 90, objectFit: "contain", background: "rgba(15,27,45,.08)", borderRadius: 9, border: `1px solid ${T.border}`, cursor: "zoom-in", display: "block" }} />}
      
      <button onClick={() => quitar(a.url)} style={{ position: "absolute", top: -6, right: -6, background: "#EF4444", color: "#fff", border: "none", borderRadius: "50%", width: 18, height: 18, fontSize: 10, lineHeight: "18px", cursor: "pointer", padding: 0 }}>✕</button>
    </div>))}
    <label style={{ display: "inline-flex", alignItems: "center", gap: 4, background: T.al, color: T.accent, border: `1px dashed ${T.border}`, borderRadius: 8, padding: "8px 11px", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}>{subiendo ? "Subiendo…" : "📷 Foto/Video"}<input type="file" accept="image/*,video/*" multiple onChange={onFiles} style={{ display: "none" }} /></label>
  </div>);
}
function FirmasModal({ cert, obra, onClose, onSave, titulo }) {
  const f0 = cert.firmas || {};
  const [cliNom, setCliNom] = useState(f0.cliente?.nombre || ""); const [cliImg, setCliImg] = useState(f0.cliente?.dataUrl || "");
  const [conNom, setConNom] = useState(f0.contratista?.nombre || ""); const [conImg, setConImg] = useState(f0.contratista?.dataUrl || "");
  function guardar() { const stamp = new Date().toLocaleString("es-AR"); const firmas = { ...(cert.firmas || {}) }; if (cliNom.trim() && cliImg) firmas.cliente = { nombre: cliNom.trim(), dataUrl: cliImg, ts: stamp, codigo: f0.cliente?.codigo || genCodigo(cert.fecha) }; if (conNom.trim() && conImg) firmas.contratista = { nombre: conNom.trim(), dataUrl: conImg, ts: stamp, codigo: f0.contratista?.codigo || genCodigo(cert.fecha) }; onSave(firmas); }
  return (<div style={{ position: "fixed", inset: 0, background: "rgba(15,27,45,.55)", zIndex: 400, display: "flex", alignItems: "flex-end", justifyContent: "center" }} onClick={onClose}>
    <div onClick={e => e.stopPropagation()} style={{ background: T.page, borderRadius: "16px 16px 0 0", padding: 18, width: "100%", maxWidth: 680, maxHeight: "90vh", overflowY: "auto" }}>
      <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 3 }}>{titulo || "Conformidad del certificado"}</div>
      <div style={{ fontSize: 11.5, color: T.muted, marginBottom: 16 }}>{obra?.nombre} · {fmtISO(cert.fecha)}. Cada parte firma con el dedo. Queda con fecha/hora y código.</div>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: T.sub, textTransform: "uppercase", marginBottom: 6 }}>Cliente (Belfast)</div>
        <input type="text" value={cliNom} onChange={e => setCliNom(e.target.value)} placeholder="Nombre y apellido del responsable" style={{ ...inp, marginTop: 0, marginBottom: 7 }} />
        <SignaturePad value={cliImg} onChange={setCliImg} />
      </div>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: T.sub, textTransform: "uppercase", marginBottom: 6 }}>Contratista (V+V)</div>
        <input type="text" value={conNom} onChange={e => setConNom(e.target.value)} placeholder="Nombre y apellido del responsable" style={{ ...inp, marginTop: 0, marginBottom: 7 }} />
        <SignaturePad value={conImg} onChange={setConImg} />
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
        <button onClick={onClose} style={{ flex: 1, background: "none", border: `1px solid ${T.border}`, color: T.sub, borderRadius: 9, padding: "13px", fontWeight: 700, cursor: "pointer" }}>Cerrar</button>
        <button onClick={guardar} style={{ flex: 2, background: T.accent, color: "#fff", border: "none", borderRadius: 9, padding: "13px", fontWeight: 700, cursor: "pointer" }}>Guardar conformidad</button>
      </div>
    </div>
  </div>);
}

// ═══════════ 4 · RESULTADO (PIN)
function CajaTab({ obras, data, save, certs, certsDe, indices }) {
  const [tipo, setTipo] = useState("cobro");
  const [obraId, setObraId] = useState("");
  const [monto, setMonto] = useState("");
  const [fecha, setFecha] = useState(hoyISO());
  const [cat, setCat] = useState(CAT_GASTO[0]);
  const [nota, setNota] = useState("");
  const [verHist, setVerHist] = useState(false);
  const [filtroObraCaja, setFiltroObraCaja] = useState("");
  const movs = data.movimientos || [], gastos = data.gastos || [];
  const nombreObra = (id) => obras.find(o => o.id === id)?.nombre || "General";
  const cobros = movs.filter(m => m.tipo === "cobro").reduce((s, m) => s + num(m.monto), 0);
  const pagos = movs.filter(m => m.tipo === "pago").reduce((s, m) => s + num(m.monto), 0);
  const gastosTot = gastos.reduce((s, g) => s + num(g.monto), 0);
  const saldo = cobros - pagos - gastosTot;
  const totImprev = (certs || []).reduce((s, c) => { const o = obras.find(x => x.id === c.obraId); if (!o) return s; return s + calcCert(c, o, certsDe(c.obraId), indices).imprevPeriodo; }, 0);
  const usadoImprev = gastos.filter(g => esImprev(g.cat)).reduce((s, g) => s + num(g.monto), 0);
  const saldoImprev = totImprev - usadoImprev;
  function registrar() {
    const mm = numMoney(monto); if (!mm) { alert("Poné un monto."); return; }
    const base = { id: uid() + Date.now(), obraId, monto: mm, fecha, nota: nota.trim(), ts: Date.now() };
    if (tipo === "gasto") save(logH({ ...data, gastos: [...gastos, { ...base, cat }] }, `Gasto ${cat} · ${nombreObra(obraId)} · ${money(mm)}`));
    else save(logH({ ...data, movimientos: [...movs, { ...base, tipo }] }, `${tipo === "cobro" ? "Cobro" : "Pago"} · ${nombreObra(obraId)} · ${money(mm)}`));
    setMonto(""); setNota("");
  }
  function borrarMov(id) { if (confirm("¿Eliminar?")) save(logH({ ...data, movimientos: movs.filter(m => m.id !== id) }, "Borró movimiento")); }
  function borrarGasto(id) { if (confirm("¿Eliminar?")) save(logH({ ...data, gastos: gastos.filter(g => g.id !== id) }, "Borró gasto")); }
  function setObraGasto(id, oid) { save(logH({ ...data, gastos: gastos.map(g => g.id === id ? { ...g, obraId: oid } : g) }, `Asignó gasto a ${nombreObra(oid)}`)); }
  const itemsFiltrados = [...movs.map(m => ({ ...m, kind: m.tipo })), ...gastos.map(g => ({ ...g, kind: "gasto" }))].filter(it => !filtroObraCaja || (filtroObraCaja === "__general__" ? !it.obraId : it.obraId === filtroObraCaja)).sort((a, b) => b.ts - a.ts);
  const items = itemsFiltrados.slice(0, 40);
  const totCobradoObra = itemsFiltrados.filter(it => it.kind === "cobro").reduce((s, it) => s + num(it.monto), 0);
  const totPagadoObra = itemsFiltrados.filter(it => it.kind === "pago").reduce((s, it) => s + num(it.monto), 0);
  const totGastoObra = itemsFiltrados.filter(it => it.kind === "gasto").reduce((s, it) => s + num(it.monto), 0);
  const saldoObra = totCobradoObra - totPagadoObra - totGastoObra;
  const hist = (data.historial || []).slice().reverse();
  const colorDe = (k) => k === "cobro" ? T.ok : "#EF4444";
  const signo = (k) => k === "cobro" ? "+ " : "− ";
  return (<div style={{ padding: "14px 16px 40px" }}>
    <div style={{ background: GEMA, color: "#fff", borderRadius: 18, padding: 20, marginBottom: 16, boxShadow: SHD, border: `1px solid rgba(176,137,79,.28)` }}>
      <div style={{ fontSize: 10.5, fontWeight: 700, color: BRASS, letterSpacing: "0.1em", textTransform: "uppercase" }}>Saldo de caja real</div>
      <div style={{ fontSize: 30, fontWeight: 800, margin: "6px 0 4px", color: saldo >= 0 ? "#7DE0A6" : "#FCA5A5" }}>{money(saldo)}</div>
      <div style={{ fontSize: 11, color: "rgba(255,255,255,.7)" }}>Plata que entró menos lo que salió (pagos + gastos).</div>
      <div style={{ display: "flex", gap: 14, marginTop: 12, paddingTop: 12, borderTop: "1px solid rgba(255,255,255,.12)" }}>
        <div><div style={{ fontSize: 9.5, color: "rgba(255,255,255,.6)", textTransform: "uppercase" }}>Cobré</div><div style={{ fontSize: 14, fontWeight: 800 }}>{money(cobros)}</div></div>
        <div><div style={{ fontSize: 9.5, color: "rgba(255,255,255,.6)", textTransform: "uppercase" }}>Pagué</div><div style={{ fontSize: 14, fontWeight: 800, color: "#FCA5A5" }}>{money(pagos)}</div></div>
        <div><div style={{ fontSize: 9.5, color: "rgba(255,255,255,.6)", textTransform: "uppercase" }}>Gastos</div><div style={{ fontSize: 14, fontWeight: 800, color: "#FCA5A5" }}>{money(gastosTot)}</div></div>
      </div>
    </div>
    {obras.length > 0 && <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, padding: 16, boxShadow: SHDsm, marginBottom: 14, borderTop: `3px solid ${BRASS}` }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 10 }}>Fondo de imprevistos</div>
      <Line t="Acumulado (5% del presupuesto)" v={money(totImprev)} c={T.accent} />
      <Line t="Usado (seguros, multas…)" v={"− " + money(usadoImprev)} c={T.warn} />
      <div style={{ borderTop: `1px solid ${T.border}`, marginTop: 6, paddingTop: 8, display: "flex", justifyContent: "space-between", alignItems: "center" }}><span style={{ fontSize: 13, fontWeight: 800 }}>Resto disponible</span><Money v={saldoImprev} c={saldoImprev >= 0 ? T.ok : "#EF4444"} /></div>
      <div style={{ fontSize: 10.5, color: T.muted, marginTop: 8 }}>Para usar el fondo, cargá un gasto y elegí un tipo del grupo "Imprevisto (fondo)" abajo. El detalle por obra está en Resultados.</div>
    </div>}
    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, padding: 16, boxShadow: SHDsm, marginBottom: 14 }}>
      <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
        {[["cobro", "＋ Cobro"], ["pago", "− Pago"], ["gasto", "Gasto obra"]].map(([k, l]) => <button key={k} onClick={() => setTipo(k)} style={{ flex: 1, background: tipo === k ? T.navy : T.bg, color: tipo === k ? "#fff" : T.sub, border: "none", borderRadius: 8, padding: "9px 4px", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}>{l}</button>)}
      </div>
      <Field label="Obra"><Sel value={obraId} onChange={e => setObraId(e.target.value)} style={inp}><option value="">General (sin obra)</option>{obras.map(o => <option key={o.id} value={o.id}>{o.nombre}</option>)}</Sel></Field>
      {tipo === "gasto" && <Field label="Tipo de gasto"><Sel value={cat} onChange={e => setCat(e.target.value)} style={inp}><optgroup label="Gasto de obra">{CAT_GASTO.map(c => <option key={c} value={c}>{c}</option>)}</optgroup><optgroup label="Imprevisto (fondo)">{IMPREV_CATS.map(c => <option key={c} value={c}>{c}</option>)}</optgroup></Sel></Field>}
      <div style={{ display: "flex", gap: 10 }}>
        <div style={{ flex: 1 }}><Field label="Monto"><input value={monto} onChange={e => setMonto(fmtMiles(e.target.value))} inputMode="numeric" placeholder="0" style={inp} /></Field></div>
        <div style={{ flex: 1 }}><Field label="Fecha"><input type="date" value={fecha} onChange={e => setFecha(e.target.value)} style={inp} /></Field></div>
      </div>
      <Field label="Nota (opcional)"><input value={nota} onChange={e => setNota(e.target.value)} placeholder={tipo === "pago" ? "Proveedor / personal…" : "Detalle…"} style={inp} /></Field>
      <button onClick={registrar} style={{ width: "100%", background: T.accent, color: "#fff", border: "none", borderRadius: 10, padding: "13px", fontSize: 14, fontWeight: 700, cursor: "pointer", marginTop: 6 }}>Registrar</button>
    </div>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, gap: 10 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase" }}>Últimos movimientos</div>
      {obras.length > 0 && <Sel value={filtroObraCaja} onChange={e => setFiltroObraCaja(e.target.value)} style={{ ...inpSm, width: "auto", maxWidth: 180 }}>
        <option value="">Todas las obras</option>
        {obras.map(o => <option key={o.id} value={o.id}>{o.nombre}</option>)}
        <option value="__general__">General (sin obra)</option>
      </Sel>}
    </div>
    {filtroObraCaja && <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 13, padding: "12px 14px", marginBottom: 12, boxShadow: SHDsm }}>
      <div style={{ display: "flex", gap: 14 }}>
        <div><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase" }}>Cobrado</div><div style={{ fontSize: 14, fontWeight: 800, color: T.ok }}>{money(totCobradoObra)}</div></div>
        <div><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase" }}>Pagado</div><div style={{ fontSize: 14, fontWeight: 800, color: "#EF4444" }}>{money(totPagadoObra)}</div></div>
        <div><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase" }}>Gastos</div><div style={{ fontSize: 14, fontWeight: 800, color: "#EF4444" }}>{money(totGastoObra)}</div></div>
      </div>
      <div style={{ borderTop: `1px solid ${T.border}`, marginTop: 8, paddingTop: 8, display: "flex", justifyContent: "space-between", alignItems: "center" }}><span style={{ fontSize: 12.5, fontWeight: 700, color: T.sub }}>Saldo de esta obra</span><span style={{ fontSize: 15, fontWeight: 800, color: saldoObra >= 0 ? T.ok : "#EF4444" }}>{money(saldoObra)}</span></div>
    </div>}
    {items.length === 0 && <div style={{ textAlign: "center", color: T.muted, fontSize: 13, padding: "16px" }}>Todavía no cargaste movimientos.</div>}
    {items.map(it => (<div key={it.id} style={{ background: T.card, border: `1px solid ${it.kind === "gasto" && !it.obraId ? "rgba(180,83,9,.45)" : T.border}`, borderRadius: 13, padding: "11px 13px", marginBottom: 8, boxShadow: SHDsm, display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: 13, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.kind === "cobro" ? "Cobro" : it.kind === "pago" ? "Pago" : it.cat}{it.kind !== "gasto" && <span style={{ fontSize: 11, fontWeight: 500, color: T.sub }}> · {nombreObra(it.obraId)}</span>}</div>
        <div style={{ fontSize: 11, color: T.muted }}>{fmtISO(it.fecha)}{it.nota ? ` · ${it.nota}` : ""}</div>
        {it.kind === "gasto" && obras.length > 0 && <Sel value={it.obraId || ""} onChange={e => setObraGasto(it.id, e.target.value)} style={{ ...inpSm, marginTop: 6, width: "100%", boxSizing: "border-box", fontWeight: 700, color: it.obraId ? T.accent : T.warn, borderColor: it.obraId ? T.border : "rgba(180,83,9,.5)" }}><option value="">⚠ Asignar obra…</option>{obras.map(o => <option key={o.id} value={o.id}>{o.nombre}</option>)}</Sel>}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}><span style={{ fontSize: 13, fontWeight: 800, color: colorDe(it.kind) }}>{signo(it.kind)}{money(num(it.monto))}</span><button onClick={() => it.kind === "gasto" ? borrarGasto(it.id) : borrarMov(it.id)} style={{ background: "none", border: "1px solid #FECACA", color: "#EF4444", borderRadius: 6, padding: "4px 7px", fontSize: 10, cursor: "pointer" }}>✕</button></div>
    </div>))}
    <button onClick={() => setVerHist(v => !v)} style={{ display: "block", margin: "14px auto 0", background: "none", border: "none", color: T.muted, fontSize: 12, textDecoration: "underline", cursor: "pointer" }}>{verHist ? "Ocultar" : "Ver"} historial de actividad</button>
    {verHist && <div style={{ marginTop: 10, background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, padding: 12 }}>
      {hist.length === 0 && <div style={{ fontSize: 12, color: T.muted }}>Sin actividad registrada.</div>}
      {hist.slice(0, 60).map(h => <div key={h.id} style={{ fontSize: 11, color: T.sub, padding: "3px 0", borderBottom: `1px solid ${T.bg}` }}><span style={{ color: T.muted }}>{h.t}</span> — {h.accion}</div>)}
    </div>}
  </div>);
}

// ═══════════ Gráficos (SVG propio, sin librerías)
function Donut({ segs, size = 150, thickness = 20, centro, centroSub }) {
  const r = (size - thickness) / 2, C = 2 * Math.PI * r;
  const total = segs.reduce((s, x) => s + Math.max(0, x.value), 0) || 1; let acc = 0;
  return (<svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
    <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={T.bg} strokeWidth={thickness} />
      {segs.map((s, i) => { const len = Math.max(0, s.value) / total * C; const el = <circle key={i} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={s.color} strokeWidth={thickness} strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc} />; acc += len; return el; })}
    </g>
    {centro && <text x="50%" y="49%" textAnchor="middle" dominantBaseline="middle" fontSize="16" fontWeight="800" fill={T.text}>{centro}</text>}
    {centroSub && <text x="50%" y="63%" textAnchor="middle" dominantBaseline="middle" fontSize="8.5" fill={T.muted}>{centroSub}</text>}
  </svg>);
}
function BarsH({ items }) {
  const max = Math.max(1, ...items.map(i => Math.abs(i.value)));
  return (<div>{items.map((it, i) => (<div key={i} style={{ marginBottom: 9 }}>
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, marginBottom: 3 }}><span style={{ color: T.sub, fontWeight: 600, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.label}</span><span style={{ fontWeight: 800, color: it.color || T.text, marginLeft: 8, flexShrink: 0 }}>{it.valueLabel != null ? it.valueLabel : money(it.value)}</span></div>
    <div style={{ height: 9, background: T.bg, borderRadius: 5, overflow: "hidden" }}><div style={{ width: Math.abs(it.value) / max * 100 + "%", height: "100%", background: it.color || T.accent, borderRadius: 5 }} /></div>
  </div>))}</div>);
}
function Dot({ c }) { return <span style={{ display: "inline-block", width: 9, height: 9, borderRadius: 3, background: c, marginRight: 6, verticalAlign: "middle" }} />; }
const PALETA = ["#1B3A5B", "#B0894F", "#16A34A", "#C2410C", "#7C3AED", "#0891B2", "#DB2777", "#65A30D", "#EA580C", "#4F46E5", "#0D9488", "#9333EA", "#CA8A04", "#DC2626"];
function GraficoTorta({ titulo, items, centro, centroSub }) {
  const its = (items || []).filter(x => Math.max(0, x.value) > 0);
  if (!its.length) return null;
  const segs = its.map((it, i) => ({ value: Math.max(0, it.value), color: it.color || PALETA[i % PALETA.length] }));
  return <div style={{ background: T.card, borderRadius: 14, padding: 14, marginBottom: 10, boxShadow: SHDsm }}>
    <div style={{ fontSize: 10.5, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 10 }}>{titulo}</div>
    <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
      <Donut segs={segs} size={128} thickness={18} centro={centro} centroSub={centroSub} />
      <div style={{ flex: 1, minWidth: 140, fontSize: 12 }}>{its.map((it, i) => <div key={i} style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}><span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}><Dot c={it.color || PALETA[i % PALETA.length]} />{it.label}</span><b style={{ marginLeft: 8, flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>{it.valueLabel != null ? it.valueLabel : money(it.value)}</b></div>)}</div>
    </div>
  </div>;
}
function GraficoBarras({ titulo, items }) {
  const its = (items || []).filter(x => Math.abs(x.value) > 0);
  if (!its.length) return null;
  return <div style={{ background: T.card, borderRadius: 14, padding: 14, marginBottom: 10, boxShadow: SHDsm }}>
    <div style={{ fontSize: 10.5, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 12 }}>{titulo}</div>
    <BarsH items={its.map((it, i) => ({ ...it, color: it.color || PALETA[i % PALETA.length] }))} />
  </div>;
}
function KPI({ t, v, c }) { return <div style={{ background: T.card, borderRadius: 14, padding: "13px 14px", flex: 1, minWidth: 0, boxShadow: SHDsm }}><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 600, letterSpacing: "0.06em" }}>{t}</div><div style={{ fontSize: 17, fontWeight: 700, color: c || T.text, marginTop: 4, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontVariantNumeric: "tabular-nums", letterSpacing: "-0.02em" }}>{v}</div></div>; }

function MiniAdder({ titulo, campo1, campo2, tipos, onAdd, btn }) {
  const [c1, setC1] = useState(""); const [tipo, setTipo] = useState(tipos ? tipos[0][0] : ""); const [monto, setMonto] = useState(""); const [fecha, setFecha] = useState(hoyISO());
  return <div style={{ background: T.bg, borderRadius: 9, padding: 10, marginTop: 8 }}>
    <div style={{ fontSize: 10.5, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 6 }}>{titulo}</div>
    <input value={c1} onChange={e => setC1(e.target.value)} placeholder={campo1} style={{ ...inpSm, width: "100%", boxSizing: "border-box" }} />
    {tipos && <div style={{ display: "flex", gap: 5, marginTop: 6 }}>{tipos.map(([k, l]) => <button key={k} onClick={() => setTipo(k)} style={{ flex: 1, background: tipo === k ? T.navy : T.card, color: tipo === k ? "#fff" : T.sub, border: `1px solid ${T.border}`, borderRadius: 7, padding: "7px 3px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>{l}</button>)}</div>}
    <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
      <input value={monto} onChange={e => setMonto(fmtMiles(e.target.value))} inputMode="numeric" placeholder={campo2 || "Monto $"} style={{ ...inpSm, flex: 1, textAlign: "right" }} />
      <input type="date" value={fecha} onChange={e => setFecha(e.target.value)} style={{ ...inpSm, width: 138 }} />
      <button onClick={() => { if (numMoney(monto) > 0) { onAdd({ texto: c1.trim(), tipo, monto: numMoney(monto), fecha }); setC1(""); setMonto(""); } }} style={{ background: T.accent, color: "#fff", border: "none", borderRadius: 8, padding: "0 15px", fontWeight: 700, fontSize: 16, cursor: "pointer" }}>＋</button>
    </div>
  </div>;
}
function MoneyInput({ value, onSave, placeholder, style }) {
  const [v, setV] = useState(value ? fmtMiles(value) : "");
  useEffect(() => { setV(value ? fmtMiles(value) : ""); }, [value]);
  return <input value={v} onChange={e => setV(fmtMiles(e.target.value))} onBlur={() => onSave(numMoney(v))} inputMode="numeric" placeholder={placeholder} style={style} />;
}
function SocioAdder({ onAdd }) {
  const [nombre, setNombre] = useState(""); const [pct, setPct] = useState(""); const [tel, setTel] = useState("");
  return <div style={{ background: T.bg, borderRadius: 9, padding: 10, marginTop: 8 }}>
    <div style={{ fontSize: 10.5, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 6 }}>Agregar socio</div>
    <div style={{ display: "flex", gap: 6 }}>
      <input value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Nombre del socio" style={{ ...inpSm, flex: 1 }} />
      <input value={pct} onChange={e => setPct(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder="%" style={{ ...inpSm, width: 64, textAlign: "right" }} />
    </div>
    <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
      <input value={tel} onChange={e => setTel(e.target.value)} inputMode="tel" placeholder="Teléfono / info (opcional)" style={{ ...inpSm, flex: 1 }} />
      <button onClick={() => { if (nombre.trim()) { onAdd({ nombre: nombre.trim(), pct: num(pct), tel: tel.trim() }); setNombre(""); setPct(""); setTel(""); } }} style={{ background: T.accent, color: "#fff", border: "none", borderRadius: 8, padding: "0 15px", fontWeight: 700, fontSize: 16, cursor: "pointer" }}>＋</button>
    </div>
  </div>;
}
function RetiroAdder({ socios, onAdd }) {
  const [socioId, setSocioId] = useState(""); const [monto, setMonto] = useState(""); const [fecha, setFecha] = useState(hoyISO());
  return <div style={{ background: T.bg, borderRadius: 9, padding: 10, marginTop: 8 }}>
    <div style={{ fontSize: 10.5, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 6 }}>Nuevo retiro de utilidad</div>
    {socios.length > 0 ? <Sel value={socioId} onChange={e => setSocioId(e.target.value)} style={{ ...inpSm, width: "100%", boxSizing: "border-box" }}><option value="">Elegí socio…</option>{socios.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}</Sel> : <div style={{ fontSize: 11, color: T.muted }}>Cargá los socios primero para asignar el retiro.</div>}
    <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
      <input value={monto} onChange={e => setMonto(fmtMiles(e.target.value))} inputMode="numeric" placeholder="Monto $" style={{ ...inpSm, flex: 1, textAlign: "right" }} />
      <input type="date" value={fecha} onChange={e => setFecha(e.target.value)} style={{ ...inpSm, width: 138 }} />
      <button onClick={() => { if (numMoney(monto) > 0 && (socioId || !socios.length)) { const so = socios.find(x => x.id === socioId); onAdd({ socioId, texto: so ? so.nombre : "Socio", monto: numMoney(monto), fecha }); setMonto(""); } }} style={{ background: T.accent, color: "#fff", border: "none", borderRadius: 8, padding: "0 15px", fontWeight: 700, fontSize: 16, cursor: "pointer" }}>＋</button>
    </div>
  </div>;
}
function GeneralPanel({ data, save, obras, certs, certsDe, indices }) {
  const [desde, setDesde] = useState(""); const [hasta, setHasta] = useState(""); const [pdfHtml, setPdfHtml] = useState(null);
  const enR = (f) => { if (!f) return false; if (desde && f < desde) return false; if (hasta && f > hasta) return false; return true; };
  const fechaDe = (ts) => ts ? new Date(ts).toISOString().slice(0, 10) : "";
  const anio = new Date().getFullYear();
  const presets = [["Este mes", new Date().toISOString().slice(0, 8) + "01", new Date().toISOString().slice(0, 10)], ["Este año", `${anio}-01-01`, `${anio}-12-31`], ["Todo", "", ""]];
  // CLIENTE — caja del período
  const movs = data.movimientos || [], gastosG = data.gastos || [];
  let cliCob = 0, cliEgr = 0; const cliObra = {};
  const addCli = (key, k, v) => { if (!cliObra[key]) cliObra[key] = { cob: 0, egr: 0 }; cliObra[key][k] += v; };
  movs.forEach(m => { if (!enR(m.fecha)) return; const o = obras.find(x => x.id === m.obraId); const key = o ? o.nombre : "General"; if (m.tipo === "cobro") { cliCob += num(m.monto); addCli(key, "cob", num(m.monto)); } else { cliEgr += num(m.monto); addCli(key, "egr", num(m.monto)); } });
  gastosG.forEach(g => { if (!enR(g.fecha)) return; cliEgr += num(g.monto); const o = obras.find(x => x.id === g.obraId); addCli(o ? o.nombre : "General", "egr", num(g.monto)); });
  // SOCIEDAD
  const soc = data.sociedad || []; let socCob = 0, socEgr = 0; const socObra = [];
  soc.forEach(s => { const cob = (s.cobros || []).filter(c => enR(c.fecha)).reduce((a, c) => a + num(c.monto), 0); const egr = (s.gastos || []).filter(g => enR(g.fecha)).reduce((a, g) => a + num(g.monto), 0); socCob += cob; socEgr += egr; if (cob || egr) socObra.push({ nombre: s.nombre, cob, egr }); });
  // PARTICULARES / EDIFICIOS — inversión del período (por ts de cada costo)
  const prop = data.propias || []; let propEgr = 0; const propObra = [];
  prop.forEach(p => { const egr = (p.costos || []).filter(c => enR(fechaDe(c.ts))).reduce((a, c) => a + num(c.montoArs), 0); propEgr += egr; if (egr) propObra.push({ nombre: p.nombre, egr }); });
  const edif = data.edificios || []; let edifEgr = 0; const edifObra = [];
  edif.forEach(e => { const egr = (e.costos || []).filter(c => enR(fechaDe(c.ts))).reduce((a, c) => a + num(c.montoArs), 0); edifEgr += egr; if (egr) edifObra.push({ nombre: e.nombre, egr }); });
  const totCob = cliCob + socCob; const totEgr = cliEgr + socEgr + edifEgr; const flujo = totCob - totEgr;
  // RESULTADOS ACUMULADOS (todo, sin filtro de período)
  const est = data.estructura || {}; const cuotaQ = (num(est.nObras) > 0 ? num(est.mensual) / num(est.nObras) : 0) / 2;
  let cFact = 0, cCostoDir = 0, cImp = 0, cImprev = 0, cNcert = 0;
  certs.forEach(c => { const o = obras.find(x => x.id === c.obraId); if (!o) return; const r = calcCert(c, o, certsDe(c.obraId), indices); cFact += r.ajustado; cCostoDir += r.costoDirPeriodo; cImp += r.extraMontoPeriodo + r.extraPctPeriodo; cImprev += r.imprevPeriodo; cNcert++; });
  const cGastos = gastosG.filter(g => !esImprev(g.cat)).reduce((a, g) => a + num(g.monto), 0);
  const cResCliente = (cFact - cCostoDir) - cImp - cImprev - (cuotaQ * cNcert) - cGastos;
  const rSoc = soc.reduce((a, s) => { const presIni = num(s.presupuestoInicial != null ? s.presupuestoInicial : s.presupuesto); const adicT = (s.adicionales || []).reduce((x, y) => x + num(y.monto), 0); const cReal = (s.gastos || []).reduce((x, y) => x + num(y.monto), 0); return a + (presIni + adicT - cReal); }, 0);
  const rProp = prop.reduce((a, p) => { const inv = (p.costos || []).reduce((x, y) => x + num(y.montoArs), 0); return a + (num(p.ventaArs) - inv); }, 0);
  const rEdif = edif.reduce((a, e) => { const inv = (e.costos || []).reduce((x, y) => x + num(y.montoArs), 0); const vta = (e.unidades || []).reduce((x, y) => x + num(y.precioArs), 0); return a + (vta - inv); }, 0);
  const resTotal = cResCliente + rSoc + rEdif;
  const R = (t, v, c) => <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, padding: "3px 0" }}><span style={{ color: T.sub }}>{t}</span><b style={{ color: c || T.text }}>{money(v)}</b></div>;
  return (<div>
    <div style={{ background: T.card, borderRadius: 14, padding: 14, marginBottom: 12, boxShadow: SHDsm }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 8 }}>Período</div>
      <div style={{ display: "flex", gap: 8 }}>
        <div style={{ flex: 1 }}><div style={{ fontSize: 10, color: T.muted, marginBottom: 2 }}>Desde</div><input type="date" value={desde} onChange={e => setDesde(e.target.value)} style={{ ...inpSm, width: "100%", boxSizing: "border-box" }} /></div>
        <div style={{ flex: 1 }}><div style={{ fontSize: 10, color: T.muted, marginBottom: 2 }}>Hasta</div><input type="date" value={hasta} onChange={e => setHasta(e.target.value)} style={{ ...inpSm, width: "100%", boxSizing: "border-box" }} /></div>
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: 8 }}>{presets.map(([l, d, h]) => <button key={l} onClick={() => { setDesde(d); setHasta(h); }} style={{ flex: 1, background: T.al, border: `1px solid ${T.border}`, color: T.accent, borderRadius: 8, padding: "8px 4px", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}>{l}</button>)}</div>
    </div>
    <div style={{ background: GEMA, color: "#fff", borderRadius: 18, padding: 20, marginBottom: 14, boxShadow: SHD, border: `1px solid rgba(176,137,79,.28)` }}>
      <div style={{ fontSize: 10.5, fontWeight: 700, color: BRASS, letterSpacing: "0.1em", textTransform: "uppercase" }}>Flujo del período {desde || hasta ? `(${fmtISO(desde) || "inicio"} → ${fmtISO(hasta) || "hoy"})` : "(todo)"}</div>
      <div style={{ fontSize: 28, fontWeight: 800, margin: "6px 0 10px", color: flujo >= 0 ? "#7DE0A6" : "#FCA5A5" }}>{money(flujo)}</div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, padding: "2px 0", borderTop: "1px solid rgba(255,255,255,.12)", paddingTop: 8 }}><span style={{ color: "rgba(255,255,255,.75)" }}>Cobrado en el período</span><b>{money(totCob)}</b></div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, padding: "2px 0" }}><span style={{ color: "rgba(255,255,255,.75)" }}>Egresos / inversión</span><b style={{ color: "#FCA5A5" }}>− {money(totEgr)}</b></div>
    </div>
    <div style={{ background: T.card, borderRadius: 14, padding: 14, marginBottom: 12, boxShadow: SHDsm }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 8 }}>Cobrado por modelo (en el período)</div>
      {R("Clientes", cliCob, T.ok)}{R("Sociedad", socCob, T.ok)}
      <div style={{ fontSize: 10.5, color: T.muted, marginTop: 6, marginBottom: 8 }}>Edificios se cobra al vender; acá se muestra por la inversión del período. Obras particulares va en un canal aparte (abajo).</div>
      <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 8, fontSize: 11, fontWeight: 700, color: T.muted, textTransform: "uppercase" }}>Egresos por modelo</div>
      {R("Clientes", cliEgr, T.warn)}{R("Sociedad", socEgr, T.warn)}{R("Edificios", edifEgr, T.warn)}
    </div>
    <GraficoBarras titulo="Cobrado por modelo (período)" items={[{ label: "Clientes", value: cliCob, color: T.ok }, { label: "Sociedad", value: socCob, color: "#16A34A" }]} />
    <GraficoBarras titulo="Egresos / inversión por modelo (período)" items={[{ label: "Clientes", value: cliEgr }, { label: "Sociedad", value: socEgr }, { label: "Edificios", value: edifEgr }]} />
    <GraficoTorta titulo="Resultado por modelo (acumulado)" items={[{ label: "Cliente", value: cResCliente }, { label: "Sociedad", value: rSoc }, { label: "Edificios", value: rEdif }]} centro={money(resTotal)} centroSub="resultado" />
    <GraficoBarras titulo="Resultado por modelo (acumulado)" items={[{ label: "Cliente", value: cResCliente }, { label: "Sociedad", value: rSoc }, { label: "Edificios", value: rEdif }]} />
    {(Object.keys(cliObra).length > 0 || socObra.length > 0 || propObra.length > 0 || edifObra.length > 0) && <div style={{ background: T.card, borderRadius: 14, padding: 14, marginBottom: 12, boxShadow: SHDsm }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 8 }}>Detalle por obra (período)</div>
      {Object.entries(cliObra).map(([k, v]) => <div key={"c" + k} style={{ padding: "6px 0", borderBottom: `1px solid ${T.border}` }}><div style={{ fontSize: 12.5, fontWeight: 700 }}>{k} <span style={{ fontSize: 9.5, color: T.accent, fontWeight: 700 }}>CLIENTE</span></div><div style={{ fontSize: 11.5, color: T.sub }}>Cobrado {money(v.cob)} · Egresos {money(v.egr)}</div></div>)}
      {socObra.map((v, i) => <div key={"s" + i} style={{ padding: "6px 0", borderBottom: `1px solid ${T.border}` }}><div style={{ fontSize: 12.5, fontWeight: 700 }}>{v.nombre} <span style={{ fontSize: 9.5, color: BRASS, fontWeight: 700 }}>SOCIEDAD</span></div><div style={{ fontSize: 11.5, color: T.sub }}>Cobrado {money(v.cob)} · Egresos {money(v.egr)}</div></div>)}
      {propObra.map((v, i) => <div key={"p" + i} style={{ padding: "6px 0", borderBottom: `1px solid ${T.border}` }}><div style={{ fontSize: 12.5, fontWeight: 700 }}>{v.nombre} <span style={{ fontSize: 9.5, color: T.sub, fontWeight: 700 }}>PARTICULAR</span></div><div style={{ fontSize: 11.5, color: T.sub }}>Invertido {money(v.egr)}</div></div>)}
      {edifObra.map((v, i) => <div key={"e" + i} style={{ padding: "6px 0", borderBottom: `1px solid ${T.border}` }}><div style={{ fontSize: 12.5, fontWeight: 700 }}>{v.nombre} <span style={{ fontSize: 9.5, color: T.sub, fontWeight: 700 }}>EDIFICIO</span></div><div style={{ fontSize: 11.5, color: T.sub }}>Invertido {money(v.egr)}</div></div>)}
    </div>}
    <div style={{ background: T.card, borderRadius: 14, padding: 14, marginBottom: 12, boxShadow: SHDsm, borderTop: `3px solid ${BRASS}` }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 4 }}>Resultados parciales (acumulado total)</div>
      <div style={{ fontSize: 10.5, color: T.muted, marginBottom: 8 }}>Resultado esperado de cada modelo con todo lo cargado hasta hoy.</div>
      {R("Obras de cliente", cResCliente, cResCliente >= 0 ? T.ok : "#EF4444")}
      {R("Obras en sociedad", rSoc, rSoc >= 0 ? T.ok : "#EF4444")}
      {R("Edificios", rEdif, rEdif >= 0 ? T.ok : "#EF4444")}
      <div style={{ borderTop: `1px solid ${T.border}`, marginTop: 6, paddingTop: 8, display: "flex", justifyContent: "space-between", alignItems: "center" }}><span style={{ fontSize: 13.5, fontWeight: 800 }}>Resultado general V+V</span><Money v={resTotal} c={resTotal >= 0 ? T.ok : "#EF4444"} /></div>
      <div style={{ fontSize: 10, color: T.muted, marginTop: 6 }}>No incluye obras particulares (van por canal aparte hasta venderse).</div>
    </div>
    <div style={{ background: T.card, borderRadius: 14, padding: 14, marginBottom: 12, boxShadow: SHDsm, border: `1px dashed ${BRASS}` }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: BRASS, textTransform: "uppercase", marginBottom: 4 }}>Obras particulares · canal aparte</div>
      <div style={{ fontSize: 10.5, color: T.muted, marginBottom: 8 }}>Se maneja por separado: hasta que vendas, solo hay inversión. No afecta el resultado general.</div>
      {R("Invertido en el período", propEgr, T.warn)}
      {R("Resultado esperado (con venta estimada)", rProp, rProp >= 0 ? T.ok : "#EF4444")}
    </div>
    <button onClick={() => setPdfHtml(reporteHTML("V+V Construcciones — Resultado general", `Período: ${desde || hasta ? `${fmtISO(desde) || "inicio"} → ${fmtISO(hasta) || "hoy"}` : "todo"}`, [{ titulo: "Flujo del período", filas: [{ label: "Cobrado en el período", value: money(totCob) }, { label: "Egresos / inversión", value: money(totEgr) }, { label: "Flujo del período", value: money(flujo), strong: true }] }, { titulo: "Cobrado por modelo", filas: [{ label: "Clientes", value: money(cliCob) }, { label: "Sociedad", value: money(socCob) }] }, { titulo: "Egresos por modelo", filas: [{ label: "Clientes", value: money(cliEgr) }, { label: "Sociedad", value: money(socEgr) }, { label: "Edificios", value: money(edifEgr) }] }, { titulo: "Resultados por modelo (acumulado)", filas: [{ label: "Obras de cliente", value: money(cResCliente) }, { label: "Obras en sociedad", value: money(rSoc) }, { label: "Edificios", value: money(rEdif) }, { label: "Resultado general V+V", value: money(resTotal), strong: true }] }, { titulo: "Obras particulares (canal aparte)", filas: [{ label: "Invertido en el período", value: money(propEgr) }, { label: "Resultado esperado (con venta)", value: money(rProp) }] }], null, data.config, [{ tipo: "barras", titulo: "Cobrado por modelo", items: [{ label: "Clientes", value: cliCob }, { label: "Sociedad", value: socCob }] }, { tipo: "barras", titulo: "Egresos por modelo", items: [{ label: "Clientes", value: cliEgr }, { label: "Sociedad", value: socEgr }, { label: "Edificios", value: edifEgr }] }, { tipo: "torta", titulo: "Resultado por modelo", items: [{ label: "Cliente", value: cResCliente }, { label: "Sociedad", value: rSoc }, { label: "Edificios", value: rEdif }] }]))} style={{ width: "100%", background: T.navy, color: "#fff", border: "none", borderRadius: 11, padding: "13px", fontSize: 13.5, fontWeight: 700, cursor: "pointer", marginBottom: 12 }}>Exportar resultado general a PDF</button>
    {pdfHtml && <PdfOverlay html={pdfHtml} onClose={() => setPdfHtml(null)} />}
  </div>);
}
function SociedadPanel({ data, save }) {
  const socios = data.sociedad || [];
  const [abrir, setAbrir] = useState(false); const [expand, setExpand] = useState({}); const [subiendo, setSubiendo] = useState(""); const [pdfHtml, setPdfHtml] = useState(null);
  const [f, setF] = useState({ nombre: "", descripcion: "", presupuesto: "", costoEst: "" });
  const add = () => { if (!f.nombre.trim()) return; save({ ...data, sociedad: [...socios, { id: uid(), nombre: f.nombre.trim(), descripcion: f.descripcion.trim(), presupuestoInicial: numMoney(f.presupuesto), costoEstimado: numMoney(f.costoEst), adicionales: [], gastos: [], cobros: [], retiros: [], socios: [], ts: Date.now() }] }); setF({ nombre: "", descripcion: "", presupuesto: "", costoEst: "" }); setAbrir(false); };
  const upd = (id, fn) => save({ ...data, sociedad: socios.map(x => x.id === id ? fn(x) : x) });
  const del = (id) => save({ ...data, sociedad: socios.filter(x => x.id !== id) });
  const push = (id, campo, item) => upd(id, s => ({ ...s, [campo]: [...(s[campo] || []), { id: uid(), ts: Date.now(), ...item }] }));
  const pull = (id, campo, iid) => upd(id, s => ({ ...s, [campo]: (s[campo] || []).filter(x => x.id !== iid) }));
  const setCampo = (id, k, v) => upd(id, s => ({ ...s, [k]: v }));
  async function subirAdj(id, files) { const arr = Array.from(files || []); if (!arr.length) return; setSubiendo(id); const nuevos = []; for (const f of arr) { const url = await subirArchivo(f); if (url) nuevos.push({ url, tipo: (f.type || "").startsWith("video") ? "video" : "foto" }); } if (nuevos.length) upd(id, s => ({ ...s, adjuntos: [...(s.adjuntos || []), ...nuevos] })); else alert("No se pudo subir."); setSubiendo(""); }
  return (<div style={{ background: T.card, borderRadius: 16, padding: 16, marginBottom: 12, boxShadow: SHDsm, borderTop: `3px solid ${BRASS}` }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
      <div><div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase" }}>Obras en sociedad</div><div style={{ fontSize: 10.5, color: T.muted, marginTop: 2 }}>Presupuesto y costo reales, cobranza, socios y reparto de utilidades.</div></div>
      <button onClick={() => setAbrir(o => !o)} style={{ background: T.al, border: `1px solid ${T.border}`, borderRadius: 8, padding: "7px 11px", fontSize: 12, fontWeight: 700, color: T.accent, cursor: "pointer", flexShrink: 0 }}>{abrir ? "Cerrar" : "+ Nueva"}</button>
    </div>
    {abrir && <div style={{ background: T.bg, borderRadius: 11, padding: 12, marginTop: 10 }}>
      <input value={f.nombre} onChange={e => setF({ ...f, nombre: e.target.value })} placeholder="Nombre de la obra" style={{ ...inp, marginTop: 0 }} />
      <textarea value={f.descripcion} onChange={e => setF({ ...f, descripcion: e.target.value })} placeholder="Descripción de la obra" style={{ ...inp, minHeight: 56, resize: "vertical" }} />
      <div style={{ display: "flex", gap: 8 }}>
        <input value={f.presupuesto} onChange={e => setF({ ...f, presupuesto: fmtMiles(e.target.value) })} inputMode="numeric" placeholder="Presupuesto inicial $" style={{ ...inp, flex: 1 }} />
        <input value={f.costoEst} onChange={e => setF({ ...f, costoEst: fmtMiles(e.target.value) })} inputMode="numeric" placeholder="Costo estimado $" style={{ ...inp, flex: 1 }} />
      </div>
      <button onClick={add} style={{ width: "100%", background: T.accent, color: "#fff", border: "none", borderRadius: 10, padding: "12px", fontSize: 13.5, fontWeight: 700, cursor: "pointer", marginTop: 8 }}>Crear obra en sociedad</button>
    </div>}
    {socios.map(s => {
      const presIni = num(s.presupuestoInicial != null ? s.presupuestoInicial : s.presupuesto); const costoEst = num(s.costoEstimado != null ? s.costoEstimado : s.costo);
      const adic = s.adicionales || [], gastos = s.gastos || [], cobros = s.cobros || [], retiros = s.retiros || s.pagos || [], lsoc = s.socios || [];
      const adicTot = adic.reduce((a, x) => a + num(x.monto), 0); const presTotal = presIni + adicTot;
      const costoReal = gastos.reduce((a, x) => a + num(x.monto), 0); const imprevTot = gastos.filter(g => g.tipo === "imprevisto").reduce((a, x) => a + num(x.monto), 0);
      const cobrado = cobros.reduce((a, x) => a + num(x.monto), 0); const restaCobrar = presTotal - cobrado;
      const util = presTotal - costoReal; const retTot = retiros.reduce((a, x) => a + num(x.monto), 0); const rest = util - retTot; const mg = presTotal > 0 ? util / presTotal * 100 : 0;
      const sumaPct = lsoc.reduce((a, x) => a + num(x.pct), 0); const exp = expand[s.id];
      return (<div key={s.id} style={{ background: T.bg, borderRadius: 12, padding: 13, marginTop: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 4 }}><span style={{ fontSize: 14.5, fontWeight: 800 }}>{s.nombre}</span><button onClick={() => del(s.id)} style={{ background: "none", border: "none", color: T.muted, fontSize: 11, cursor: "pointer" }}>Eliminar</button></div>
        {s.descripcion && <div style={{ fontSize: 11.5, color: T.sub, marginBottom: 8, lineHeight: 1.4 }}>{s.descripcion}</div>}
        <Line t={`Presupuesto (inicial ${money(presIni)}${adicTot > 0 ? ` + adic. ${money(adicTot)}` : ""})`} v={money(presTotal)} c={T.accent} />
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, padding: "2px 0" }}><span style={{ color: T.sub }}>Cobrado / resta a cobrar</span><span><b style={{ color: T.ok }}>{money(cobrado)}</b> <span style={{ color: T.muted }}>/ {money(restaCobrar)}</span></span></div>
        <Line t={`Costo real${imprevTot > 0 ? ` (imprev. ${money(imprevTot)})` : ""}`} v={money(costoReal)} c={T.warn} />
        {costoEst > 0 && <div style={{ fontSize: 10.5, color: T.muted, marginTop: -2, marginBottom: 4 }}>Costo estimado {money(costoEst)} · desvío {costoReal - costoEst >= 0 ? "+" : ""}{money(costoReal - costoEst)}</div>}
        <div style={{ borderTop: `1px solid ${T.border}`, marginTop: 5, paddingTop: 6, display: "flex", justifyContent: "space-between", alignItems: "center" }}><span style={{ fontSize: 13, fontWeight: 800 }}>Utilidad {presTotal > 0 ? `· ${mg.toFixed(0)}%` : ""}</span><Money v={util} c={util >= 0 ? T.ok : "#EF4444"} /></div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6 }}><span style={{ fontSize: 12.5, fontWeight: 800 }}>Utilidad por distribuir</span><Money v={rest} c={rest >= 0 ? T.ok : "#EF4444"} /></div>
        <button onClick={() => setExpand(x => ({ ...x, [s.id]: !x[s.id] }))} style={{ width: "100%", background: "none", border: `1px dashed ${T.border}`, color: T.accent, borderRadius: 9, padding: "10px", fontSize: 12.5, fontWeight: 700, cursor: "pointer", marginTop: 10 }}>{exp ? "Ocultar detalle ▲" : "Socios · cobros · adicionales · gastos · retiros ▼"}</button>
        {exp && <div style={{ marginTop: 8 }}>
          <GraficoTorta titulo="Composición del presupuesto" items={[{ label: "Costo", value: costoReal - imprevTot }, { label: "Imprevistos", value: imprevTot }, { label: "Utilidad", value: Math.max(0, util) }]} centro={money(presTotal)} centroSub="presup." />
          <GraficoBarras titulo="Presupuesto · Costo · Utilidad" items={[{ label: "Presupuesto", value: presTotal, color: T.accent }, { label: "Costo real", value: costoReal, color: "#C2410C" }, { label: "Utilidad", value: Math.max(0, util), color: T.ok }]} />
          {lsoc.length > 0 && <GraficoBarras titulo="Reparto de utilidad por socio" items={lsoc.map(so => ({ label: `${so.nombre} (${num(so.pct)}%)`, value: util * num(so.pct) / 100 }))} />}
          <GraficoTorta titulo="Cobranza" items={[{ label: "Cobrado", value: cobrado, color: T.ok }, { label: "Resta a cobrar", value: Math.max(0, presTotal - cobrado), color: T.warn }]} centro={presTotal > 0 ? Math.round(cobrado / presTotal * 100) + "%" : "0%"} centroSub="cobrado" />
          <div style={{ background: T.card, borderRadius: 10, padding: 11, marginBottom: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><span style={{ fontSize: 11, fontWeight: 700, color: BRASS, textTransform: "uppercase", letterSpacing: "0.05em" }}>Socios y reparto</span>{lsoc.length > 0 && <span style={{ fontSize: 10.5, fontWeight: 700, color: sumaPct === 100 ? T.ok : T.warn }}>{sumaPct}%{sumaPct !== 100 ? " ⚠" : " ✓"}</span>}</div>
            {lsoc.map(so => { const corr = util * num(so.pct) / 100; const retS = retiros.filter(r => r.socioId === so.id).reduce((a, r) => a + num(r.monto), 0); const queda = corr - retS; return <div key={so.id} style={{ marginTop: 8, paddingTop: 8, borderTop: `1px solid ${T.border}` }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><span style={{ fontSize: 12.5, fontWeight: 700 }}>{so.nombre} <span style={{ color: T.muted, fontWeight: 600 }}>· {num(so.pct)}%</span></span><button onClick={() => pull(s.id, "socios", so.id)} style={{ background: "none", border: "none", color: T.muted, cursor: "pointer", fontSize: 12 }}>✕</button></div>
              {so.tel && <div style={{ fontSize: 10.5, color: T.muted }}>{so.tel}</div>}
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginTop: 3 }}><span style={{ color: T.sub }}>Le corresponde {money(corr)}</span><span style={{ color: T.sub }}>Retiró {money(retS)}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, fontWeight: 700, marginTop: 1 }}><span>Le queda</span><span style={{ color: queda >= 0 ? T.ok : "#EF4444" }}>{money(queda)}</span></div>
              {so.tel && <a href={waLink(so.tel, reporteSociedadParcial(s, so))} target="_blank" rel="noreferrer" style={{ display: "block", textAlign: "center", background: "#25D366", color: "#fff", borderRadius: 8, padding: "8px", fontSize: 12, fontWeight: 700, textDecoration: "none", marginTop: 7 }}>Enviar su resultado por WhatsApp</a>}
            </div>; })}
            <SocioAdder onAdd={(it) => push(s.id, "socios", it)} />
          </div>
          <div style={{ background: T.card, borderRadius: 10, padding: 11, marginBottom: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: BRASS, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 8 }}>Fotos y videos de la obra</div>
            {(s.adjuntos || []).length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>{(s.adjuntos || []).map(m => <div key={m.id} style={{ position: "relative" }}>{m.tipo === "video" ? <video src={m.url} controls playsInline style={{ width: 150, height: 112, borderRadius: 8, objectFit: "cover", background: "#000" }} /> : <img src={m.url} onClick={() => verFotoGrande(m.url)} style={{ width: 150, height: 112, borderRadius: 10, objectFit: "contain", background: "rgba(15,27,45,.08)", cursor: "zoom-in", display: "block" }} />}<button onClick={() => pull(s.id, "adjuntos", m.id)} style={{ position: "absolute", top: -6, right: -6, background: "#EF4444", color: "#fff", border: "none", borderRadius: "50%", width: 18, height: 18, fontSize: 11, cursor: "pointer", lineHeight: 1 }}>✕</button></div>)}</div>}
            <label style={{ display: "block", textAlign: "center", background: T.al, color: T.accent, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>{subiendo === s.id ? "Subiendo…" : "＋ Subir foto o video"}<input type="file" accept="image/*,video/*" multiple onChange={e => { subirAdj(s.id, e.target.files); e.target.value = ""; }} style={{ display: "none" }} /></label>
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <a href={waLink("", reporteSociedadParcial(s))} target="_blank" rel="noreferrer" style={{ flex: 1, textAlign: "center", background: "#25D366", color: "#fff", borderRadius: 9, padding: "11px", fontSize: 12.5, fontWeight: 700, textDecoration: "none" }}>WhatsApp</a>
              <button onClick={() => setPdfHtml(reporteHTML(s.nombre + " — Resultado parcial", s.descripcion, seccionesSociedad(s), s.adjuntos, data.config, [{ tipo: "torta", titulo: "Composición del presupuesto", items: [{ label: "Costo", value: costoReal - imprevTot }, { label: "Imprevistos", value: imprevTot }, { label: "Utilidad", value: Math.max(0, util) }] }, ...(lsoc.length ? [{ tipo: "barras", titulo: "Reparto de utilidad por socio", items: lsoc.map(so => ({ label: `${so.nombre} (${num(so.pct)}%)`, value: util * num(so.pct) / 100 })) }] : []), { tipo: "torta", titulo: "Cobranza", items: [{ label: "Cobrado", value: cobrado, color: "#16A34A" }, { label: "Resta a cobrar", value: Math.max(0, presTotal - cobrado), color: "#C2410C" }] }]))} style={{ flex: 1, background: T.navy, color: "#fff", border: "none", borderRadius: 9, padding: "11px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>Exportar PDF</button>
            </div>
            <div style={{ fontSize: 10, color: T.muted, marginTop: 6 }}>El reporte va con todos los números detallados y los links a las fotos/videos. Cada socio con teléfono cargado tiene su botón propio arriba.</div>
          </div>
          <div style={{ fontSize: 10.5, fontWeight: 700, color: BRASS, textTransform: "uppercase", letterSpacing: "0.05em" }}>Cobros (lo que se cobra)</div>
          {cobros.map(c => <div key={c.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11.5, color: T.sub, marginTop: 5 }}><span>{c.texto || "Cobro"} · {fmtISO(c.fecha)}</span><span style={{ display: "flex", gap: 8, alignItems: "center" }}>{money(num(c.monto))}<button onClick={() => pull(s.id, "cobros", c.id)} style={{ background: "none", border: "none", color: T.muted, cursor: "pointer", fontSize: 13 }}>✕</button></span></div>)}
          <MiniAdder titulo="Nuevo cobro" campo1="Concepto / quién paga" onAdd={(it) => push(s.id, "cobros", it)} />
          <div style={{ fontSize: 10.5, fontWeight: 700, color: BRASS, textTransform: "uppercase", letterSpacing: "0.05em", marginTop: 14 }}>Adicionales (suman al presupuesto)</div>
          {adic.map(a => <div key={a.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11.5, color: T.sub, marginTop: 5 }}><span>{a.texto || "Adicional"} · {fmtISO(a.fecha)}</span><span style={{ display: "flex", gap: 8, alignItems: "center" }}>{money(num(a.monto))}<button onClick={() => pull(s.id, "adicionales", a.id)} style={{ background: "none", border: "none", color: T.muted, cursor: "pointer", fontSize: 13 }}>✕</button></span></div>)}
          <MiniAdder titulo="Nuevo adicional" campo1="Descripción del adicional" onAdd={(it) => push(s.id, "adicionales", it)} />
          <div style={{ fontSize: 10.5, fontWeight: 700, color: BRASS, textTransform: "uppercase", letterSpacing: "0.05em", marginTop: 14 }}>Gastos / pagos (costo real)</div>
          {gastos.map(g => <div key={g.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11.5, color: T.sub, marginTop: 5 }}><span>{g.texto || "Gasto"}{g.tipo && g.tipo !== "normal" ? <span style={{ color: g.tipo === "imprevisto" ? T.warn : T.accent, fontWeight: 700 }}> · {g.tipo}</span> : ""} · {fmtISO(g.fecha)}</span><span style={{ display: "flex", gap: 8, alignItems: "center" }}>{money(num(g.monto))}<button onClick={() => pull(s.id, "gastos", g.id)} style={{ background: "none", border: "none", color: T.muted, cursor: "pointer", fontSize: 13 }}>✕</button></span></div>)}
          <MiniAdder titulo="Nuevo gasto / pago parcial" campo1="Concepto (proveedor, mano de obra…)" tipos={[["normal", "Normal"], ["imprevisto", "Imprevisto"], ["adicional", "Adicional"]]} onAdd={(it) => push(s.id, "gastos", it)} />
          <div style={{ fontSize: 10.5, fontWeight: 700, color: BRASS, textTransform: "uppercase", letterSpacing: "0.05em", marginTop: 14 }}>Retiros de utilidades</div>
          {retiros.map(p => { const so = lsoc.find(x => x.id === p.socioId); return <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11.5, color: T.sub, marginTop: 5 }}><span>{so ? so.nombre : (p.texto || p.socio || "Socio")} · {fmtISO(p.fecha)}</span><span style={{ display: "flex", gap: 8, alignItems: "center" }}>{money(num(p.monto))}<button onClick={() => pull(s.id, "retiros", p.id)} style={{ background: "none", border: "none", color: T.muted, cursor: "pointer", fontSize: 13 }}>✕</button></span></div>; })}
          <RetiroAdder socios={lsoc} onAdd={(it) => push(s.id, "retiros", it)} />
        </div>}
      </div>);
    })}
    {socios.length === 0 && !abrir && <div style={{ fontSize: 12, color: T.muted, marginTop: 10, textAlign: "center" }}>Tocá "+ Nueva" para cargar una obra en sociedad.</div>}
    {pdfHtml && <PdfOverlay html={pdfHtml} onClose={() => setPdfHtml(null)} />}
  </div>);
}
function UnidadAdder({ onAdd, cotizDef }) {
  const [nombre, setNombre] = useState(""); const [m2, setM2] = useState(""); const [moneda, setMoneda] = useState("usd"); const [precio, setPrecio] = useState(""); const [cotiz, setCotiz] = useState(cotizDef || "");
  const add = () => { if (!nombre.trim()) return; const p = numMoney(precio); const ct = numMoney(cotiz); let ars, usdv; if (moneda === "usd") { usdv = p; ars = ct > 0 ? p * ct : 0; } else { ars = p; usdv = ct > 0 ? p / ct : 0; } onAdd({ nombre: nombre.trim(), m2: numMoney(m2), precioUsd: usdv, precioArs: ars, cotiz: ct, estado: "disponible" }); setNombre(""); setM2(""); setPrecio(""); };
  return <div style={{ background: T.bg, borderRadius: 9, padding: 10, marginTop: 8 }}>
    <div style={{ fontSize: 10.5, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 6 }}>Agregar unidad</div>
    <div style={{ display: "flex", gap: 6 }}>
      <input value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Depto (ej: 2°A)" style={{ ...inpSm, flex: 1 }} />
      <input value={m2} onChange={e => setM2(fmtMiles(e.target.value))} inputMode="numeric" placeholder="m²" style={{ ...inpSm, width: 70, textAlign: "right" }} />
    </div>
    <div style={{ display: "flex", gap: 6, marginTop: 6, alignItems: "center" }}>
      <div style={{ display: "flex", background: T.card, borderRadius: 8, padding: 2, border: `1px solid ${T.border}` }}>{[["usd", "U$s"], ["ars", "$"]].map(([k, l]) => <button key={k} onClick={() => setMoneda(k)} style={{ background: moneda === k ? T.navy : "transparent", color: moneda === k ? "#fff" : T.sub, border: "none", borderRadius: 6, padding: "7px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>{l}</button>)}</div>
      <input value={precio} onChange={e => setPrecio(fmtMiles(e.target.value))} inputMode="numeric" placeholder="Precio venta" style={{ ...inpSm, flex: 1 }} />
    </div>
    <div style={{ display: "flex", gap: 6, marginTop: 6, alignItems: "center" }}>
      <span style={{ fontSize: 11.5, color: T.sub }}>Cotiz.</span>
      <input value={cotiz} onChange={e => setCotiz(fmtMiles(e.target.value))} inputMode="numeric" placeholder="ej: 1450" style={{ ...inpSm, width: 90, textAlign: "right" }} />
      <button onClick={add} style={{ flex: 1, background: T.accent, color: "#fff", border: "none", borderRadius: 8, padding: "9px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>Agregar unidad</button>
    </div>
  </div>;
}
function EdificiosPanel({ data, save }) {
  const edificios = data.edificios || [];
  const [abrir, setAbrir] = useState(false); const [nombre, setNombre] = useState(""); const [expandir, setExpandir] = useState({}); const [subiendo, setSubiendo] = useState(""); const [pdfHtml, setPdfHtml] = useState(null);
  const [cotizDef, setCotizDef] = useState(String(data.config?.cotizUSD || ""));
  const upd = (id, fn) => save({ ...data, config: { ...(data.config || {}), cotizUSD: numMoney(cotizDef) || data.config?.cotizUSD }, edificios: edificios.map(e => e.id === id ? fn(e) : e) });
  const addEd = () => { if (!nombre.trim()) return; save({ ...data, edificios: [...edificios, { id: uid(), nombre: nombre.trim(), costos: [], unidades: [], adjuntos: [], ts: Date.now() }] }); setNombre(""); setAbrir(false); };
  const delEd = (id) => save({ ...data, edificios: edificios.filter(e => e.id !== id) });
  const delAdj = (id, url) => save({ ...data, edificios: edificios.map(e => e.id === id ? { ...e, adjuntos: (e.adjuntos || []).filter(a => a.url !== url) } : e) });
  async function subirAdj(id, files) { const arr = Array.from(files || []); if (!arr.length) return; setSubiendo(id); const nuevos = []; for (const f of arr) { const url = await subirArchivo(f); if (url) nuevos.push({ url, tipo: (f.type || "").startsWith("video") ? "video" : "foto" }); } if (nuevos.length) save({ ...data, edificios: edificios.map(e => e.id === id ? { ...e, adjuntos: [...(e.adjuntos || []), ...nuevos] } : e) }); else alert("No se pudo subir."); setSubiendo(""); }
  const addCosto = (id, c) => upd(id, e => ({ ...e, costos: [...(e.costos || []), { id: uid(), ts: Date.now(), ...c }] }));
  const delCosto = (id, cid) => upd(id, e => ({ ...e, costos: (e.costos || []).filter(x => x.id !== cid) }));
  const addUnidad = (id, u) => upd(id, e => ({ ...e, unidades: [...(e.unidades || []), { id: uid(), ts: Date.now(), ...u }] }));
  const delUnidad = (id, uid2) => upd(id, e => ({ ...e, unidades: (e.unidades || []).filter(x => x.id !== uid2) }));
  const setEstado = (id, uid2, est) => upd(id, e => ({ ...e, unidades: (e.unidades || []).map(x => x.id === uid2 ? { ...x, estado: est } : x) }));
  const nextEstado = { disponible: "reservado", reservado: "vendido", vendido: "disponible" };
  const colEstado = { disponible: T.muted, reservado: T.warn, vendido: T.ok };
  return (<div style={{ background: T.card, borderRadius: 16, padding: 16, marginBottom: 12, boxShadow: SHDsm, borderTop: `3px solid ${BRASS}` }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
      <div><div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase" }}>Edificios de departamentos</div><div style={{ fontSize: 10.5, color: T.muted, marginTop: 2 }}>Costo por rubros + unidades a vender. Todo en $ y U$s.</div></div>
      <button onClick={() => setAbrir(o => !o)} style={{ background: T.al, border: `1px solid ${T.border}`, borderRadius: 8, padding: "7px 11px", fontSize: 12, fontWeight: 700, color: T.accent, cursor: "pointer", flexShrink: 0 }}>{abrir ? "Cerrar" : "+ Nuevo"}</button>
    </div>
    {abrir && <div style={{ background: T.bg, borderRadius: 11, padding: 12, marginTop: 10 }}>
      <input value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Nombre (ej: Edificio Libertador 2200)" style={{ ...inp, marginTop: 0 }} />
      <button onClick={addEd} style={{ width: "100%", background: T.accent, color: "#fff", border: "none", borderRadius: 10, padding: "12px", fontSize: 13.5, fontWeight: 700, cursor: "pointer", marginTop: 8 }}>Crear edificio</button>
    </div>}
    {edificios.map(e => {
      const costos = e.costos || [], unidades = e.unidades || []; const cotU = num(e.cotizUnif) || 0;
      const totArs = costos.reduce((s, c) => s + arsUnif(c, cotU), 0), totUsd = costos.reduce((s, c) => s + usdUnif(c, cotU), 0);
      const vtaUsd = unidades.reduce((s, u) => s + num(u.precioUsd), 0), vtaArs = unidades.reduce((s, u) => s + num(u.precioArs), 0);
      const resU = vtaUsd - totUsd, resA = vtaArs - totArs; const nV = unidades.filter(u => u.estado === "vendido").length; const exp = expandir[e.id];
      return (<div key={e.id} style={{ background: T.bg, borderRadius: 12, padding: 13, marginTop: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}><span style={{ fontSize: 14.5, fontWeight: 800 }}>{e.nombre}</span><button onClick={() => delEd(e.id)} style={{ background: "none", border: "none", color: T.muted, fontSize: 11, cursor: "pointer" }}>Eliminar</button></div>
        <div style={{ display: "flex", justifyContent: "space-between", background: T.card, borderRadius: 9, padding: "9px 11px" }}><span style={{ fontSize: 12.5, fontWeight: 700 }}>Inversión total</span><span style={{ fontSize: 12.5, fontVariantNumeric: "tabular-nums" }}><b style={{ color: T.accent }}>{usdFmt(totUsd)}</b> <span style={{ color: T.muted }}>/ {money(totArs)}</span></span></div>
        <div style={{ display: "flex", justifyContent: "space-between", background: T.card, borderRadius: 9, padding: "9px 11px", marginTop: 6 }}><span style={{ fontSize: 12.5, fontWeight: 700 }}>Venta proyectada <span style={{ fontSize: 10.5, color: T.muted }}>· {unidades.length} un. ({nV} vend.)</span></span><span style={{ fontSize: 12.5, fontVariantNumeric: "tabular-nums" }}><b style={{ color: T.accent }}>{usdFmt(vtaUsd)}</b> <span style={{ color: T.muted }}>/ {money(vtaArs)}</span></span></div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 9, paddingTop: 9, borderTop: `1px solid ${T.border}` }}><span style={{ fontSize: 13, fontWeight: 800 }}>Resultado esperado</span><span style={{ fontSize: 13.5, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}><span style={{ color: resU >= 0 ? T.ok : "#EF4444" }}>{usdFmt(resU)}</span><span style={{ color: resA >= 0 ? T.ok : "#EF4444", marginLeft: 8 }}>{money(resA)}</span></span></div>
        {(() => { const porEstado = { disponible: 0, reservado: 0, vendido: 0 }; unidades.forEach(u => { porEstado[u.estado || "disponible"] += num(u.precioUsd); }); const rt = {}; costos.forEach(c => { rt[c.cat] = (rt[c.cat] || 0) + arsUnif(c, cotU); }); const arr = Object.entries(rt).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]); const top = arr.map(([k, v]) => ({ label: k, value: v })); return <div style={{ marginTop: 10 }}>
          <GraficoTorta titulo="Unidades por estado (U$s)" items={[{ label: "Vendido", value: porEstado.vendido, color: T.ok }, { label: "Reservado", value: porEstado.reservado, color: T.warn }, { label: "Disponible", value: porEstado.disponible, color: T.muted }].map(x => ({ ...x, valueLabel: usdFmt(x.value) }))} centro={unidades.length + ""} centroSub="unidades" />
          <GraficoTorta titulo="Costos por rubro" items={top} centro={money(totArs)} centroSub="inversión" />
          <GraficoBarras titulo="Costos por rubro (ranking)" items={top} />
          <GraficoBarras titulo="Inversión vs venta proyectada" items={[{ label: "Inversión", value: totArs, color: "#C2410C" }, { label: "Venta proyectada", value: vtaArs, color: T.ok }]} />
        </div>; })()}
        <button onClick={() => setExpandir(x => ({ ...x, [e.id]: !x[e.id] }))} style={{ width: "100%", background: "none", border: `1px dashed ${T.border}`, color: T.accent, borderRadius: 9, padding: "10px", fontSize: 12.5, fontWeight: 700, cursor: "pointer", marginTop: 10 }}>{exp ? "Ocultar unidades y costos ▲" : "Cargar unidades y costos ▼"}</button>
        {exp && <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 10.5, fontWeight: 700, color: BRASS, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 4 }}>Unidades (departamentos)</div>
          {unidades.map(u => <div key={u.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 0", borderBottom: `1px solid ${T.border}` }}>
            <div><div style={{ fontSize: 12.5, fontWeight: 700 }}>{u.nombre}{u.m2 ? <span style={{ fontSize: 10.5, color: T.muted, fontWeight: 400 }}> · {num(u.m2)} m²</span> : ""}</div><div style={{ fontSize: 11, color: T.sub }}>{usdFmt(num(u.precioUsd))} / {money(num(u.precioArs))}</div></div>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}><button onClick={() => setEstado(e.id, u.id, nextEstado[u.estado || "disponible"])} style={{ background: T.card, border: `1px solid ${T.border}`, color: colEstado[u.estado || "disponible"], borderRadius: 6, padding: "5px 9px", fontSize: 10, fontWeight: 800, cursor: "pointer" }}>{(u.estado || "disponible").toUpperCase()}</button><button onClick={() => delUnidad(e.id, u.id)} style={{ background: "none", border: "none", color: T.muted, cursor: "pointer", fontSize: 13 }}>✕</button></div>
          </div>)}
          <UnidadAdder onAdd={(u) => addUnidad(e.id, u)} cotizDef={cotizDef} />
          <div style={{ fontSize: 10.5, fontWeight: 700, color: BRASS, textTransform: "uppercase", letterSpacing: "0.05em", margin: "14px 0 4px" }}>Costos por rubro</div>
          {RUBROS_PROPIA.map(r => <RubroRow key={r} rubro={r} items={costos.filter(c => c.cat === r)} onAdd={(c) => addCosto(e.id, c)} onDel={(cid) => delCosto(e.id, cid)} cotizDef={cotizDef} setCotizDef={setCotizDef} cotU={cotU} />)}
        </div>}
        {(e.adjuntos || []).length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>{(e.adjuntos || []).map(m => <div key={m.url} style={{ position: "relative" }}>{m.tipo === "video" ? <video src={m.url} controls playsInline style={{ width: 150, height: 112, borderRadius: 8, objectFit: "cover", background: "#000" }} /> : <img src={m.url} onClick={() => verFotoGrande(m.url)} style={{ width: 150, height: 112, borderRadius: 10, objectFit: "contain", background: "rgba(15,27,45,.08)", cursor: "zoom-in", display: "block" }} />}<button onClick={() => delAdj(e.id, m.url)} style={{ position: "absolute", top: -6, right: -6, background: "#EF4444", color: "#fff", border: "none", borderRadius: "50%", width: 18, height: 18, fontSize: 11, cursor: "pointer", lineHeight: 1 }}>✕</button></div>)}</div>}
        <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
          <label style={{ flex: 1, textAlign: "center", background: T.card, color: T.accent, border: `1px solid ${T.border}`, borderRadius: 9, padding: "10px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>{subiendo === e.id ? "Subiendo…" : "📷 Foto/video"}<input type="file" accept="image/*,video/*" multiple onChange={ev => { subirAdj(e.id, ev.target.files); ev.target.value = ""; }} style={{ display: "none" }} /></label>
          <a href={waLink("", reporteEdificioTexto(e))} target="_blank" rel="noreferrer" style={{ flex: 1, textAlign: "center", background: "#25D366", color: "#fff", borderRadius: 9, padding: "10px", fontSize: 12, fontWeight: 700, textDecoration: "none" }}>WhatsApp</a>
          <button onClick={() => { const pe = { disponible: 0, reservado: 0, vendido: 0 }; unidades.forEach(u => { pe[u.estado || "disponible"] += num(u.precioUsd); }); const rt = {}; costos.forEach(c => { rt[c.cat] = (rt[c.cat] || 0) + num(c.montoArs); }); const arr = Object.entries(rt).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]); const top = arr.map(([k, v]) => ({ label: k, value: v })); setPdfHtml(reporteHTML(e.nombre + " — Edificio", "", seccionesEdificio(e), e.adjuntos, data.config, [{ tipo: "torta", titulo: "Unidades por estado (U$s)", items: [{ label: "Vendido", value: pe.vendido, color: "#16A34A", valueLabel: usdFmt(pe.vendido) }, { label: "Reservado", value: pe.reservado, color: "#C2410C", valueLabel: usdFmt(pe.reservado) }, { label: "Disponible", value: pe.disponible, color: "#98A2B0", valueLabel: usdFmt(pe.disponible) }] }, { tipo: "torta", titulo: "Costos por rubro", items: top }])); }} style={{ flex: 1, background: T.navy, color: "#fff", border: "none", borderRadius: 9, padding: "10px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>PDF</button>
        </div>
      </div>);
    })}
    {edificios.length === 0 && !abrir && <div style={{ fontSize: 12, color: T.muted, marginTop: 10, textAlign: "center" }}>Tocá "+ Nuevo" para cargar un edificio con sus unidades y costos.</div>}
    {pdfHtml && <PdfOverlay html={pdfHtml} onClose={() => setPdfHtml(null)} />}
  </div>);
}
const EST_PRES = [["por_presentar", "A presentar"], ["presentado", "Sin definición"], ["ganado", "Ganado"], ["perdido", "No cerrado"]];
function PresupuestosPanel({ data, save }) {
  const lista = data.presupuestosSoc || [];
  const [abrir, setAbrir] = useState(false);
  const [pdfHtml, setPdfHtml] = useState(null);
  const [f, setF] = useState({ nombre: "", cliente: "", monto: "", estado: "presentado", fechaLimite: "" });
  const hoy = hoyISO();
  const COL = { por_presentar: T.muted, presentado: T.accent, ganado: T.ok, perdido: "#EF4444" };
  const add = () => { if (!f.nombre.trim()) return; save({ ...data, presupuestosSoc: [...lista, { id: uid(), nombre: f.nombre.trim(), cliente: f.cliente.trim(), monto: numMoney(f.monto), estado: f.estado, fechaLimite: f.fechaLimite, motivo: "", ts: Date.now() }] }); setF({ nombre: "", cliente: "", monto: "", estado: "presentado", fechaLimite: "" }); setAbrir(false); };
  const upd = (id, patch) => save({ ...data, presupuestosSoc: lista.map(p => p.id === id ? { ...p, ...patch } : p) });
  const del = (id) => save({ ...data, presupuestosSoc: lista.filter(p => p.id !== id) });
  const ganados = lista.filter(p => p.estado === "ganado"), perdidos = lista.filter(p => p.estado === "perdido"), presentados = lista.filter(p => p.estado === "presentado"), porPresentar = lista.filter(p => p.estado === "por_presentar");
  const definidos = ganados.length + perdidos.length; const efectividad = definidos > 0 ? ganados.length / definidos * 100 : 0;
  const atrasados = porPresentar.filter(p => p.fechaLimite && p.fechaLimite < hoy);
  const montoGanado = ganados.reduce((a, p) => a + num(p.monto), 0), montoPerdido = perdidos.reduce((a, p) => a + num(p.monto), 0);
  return (<div style={{ background: T.card, borderRadius: 16, padding: 16, marginBottom: 12, boxShadow: SHDsm, borderTop: `3px solid ${BRASS}` }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
      <div><div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase" }}>Presupuestos</div><div style={{ fontSize: 10.5, color: T.muted, marginTop: 2 }}>Seguimiento de presupuestos y efectividad.</div></div>
      <button onClick={() => setAbrir(o => !o)} style={{ background: T.al, border: `1px solid ${T.border}`, borderRadius: 8, padding: "7px 11px", fontSize: 12, fontWeight: 700, color: T.accent, cursor: "pointer", flexShrink: 0 }}>{abrir ? "Cerrar" : "+ Nuevo"}</button>
    </div>
    {atrasados.length > 0 && <div style={{ background: "rgba(239,68,68,.12)", border: "1px solid rgba(239,68,68,.4)", borderRadius: 10, padding: "10px 12px", marginTop: 10, fontSize: 12.5, color: "#EF4444", fontWeight: 700 }}>⚠ {atrasados.length} presupuesto{atrasados.length > 1 ? "s" : ""} atrasado{atrasados.length > 1 ? "s" : ""} — vencidos y sin presentar</div>}
    {presentados.length > 0 && <div style={{ background: T.al, border: `1px solid ${T.border}`, borderRadius: 10, padding: "9px 12px", marginTop: 8, fontSize: 12, color: T.sub }}>⏳ {presentados.length} sin definición, esperando respuesta del cliente</div>}
    <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
      <div style={{ flex: 1, background: GEMA, color: "#fff", borderRadius: 12, padding: "13px 14px" }}>
        <div style={{ fontSize: 9.5, fontWeight: 700, color: BRASS, textTransform: "uppercase", letterSpacing: "0.06em" }}>Efectividad</div>
        <div style={{ fontSize: 26, fontWeight: 800, color: "#7DE0A6", margin: "3px 0" }}>{efectividad.toFixed(0)}%</div>
        <div style={{ fontSize: 10.5, color: "rgba(255,255,255,.7)" }}>{ganados.length} ganados de {definidos} definidos</div>
      </div>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ flex: 1, background: T.bg, borderRadius: 10, padding: "8px 10px" }}><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 600 }}>Ganado</div><div style={{ fontSize: 13, fontWeight: 700, color: T.ok }}>{money(montoGanado)}</div></div>
        <div style={{ flex: 1, background: T.bg, borderRadius: 10, padding: "8px 10px" }}><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 600 }}>No cerrado</div><div style={{ fontSize: 13, fontWeight: 700, color: "#EF4444" }}>{money(montoPerdido)}</div></div>
      </div>
    </div>
    <GraficoTorta titulo="Presupuestos por estado" items={[{ label: "Ganados", value: ganados.length, color: T.ok, valueLabel: ganados.length + "" }, { label: "No cerrados", value: perdidos.length, color: "#EF4444", valueLabel: perdidos.length + "" }, { label: "Sin definición", value: presentados.length, color: T.accent, valueLabel: presentados.length + "" }, { label: "A presentar", value: porPresentar.length, color: T.muted, valueLabel: porPresentar.length + "" }]} centro={lista.length + ""} centroSub="total" />
    <GraficoBarras titulo="Monto por estado" items={[{ label: "Ganado", value: montoGanado, color: T.ok }, { label: "No cerrado", value: montoPerdido, color: "#EF4444" }, { label: "Sin definición", value: presentados.reduce((a, p) => a + num(p.monto), 0), color: T.accent }]} />
    {abrir && <div style={{ background: T.bg, borderRadius: 11, padding: 12, marginTop: 4 }}>
      <input value={f.nombre} onChange={e => setF({ ...f, nombre: e.target.value })} placeholder="Nombre del proyecto / obra" style={{ ...inp, marginTop: 0 }} />
      <input value={f.cliente} onChange={e => setF({ ...f, cliente: e.target.value })} placeholder="Cliente (opcional)" style={inp} />
      <div style={{ display: "flex", gap: 8 }}>
        <input value={f.monto} onChange={e => setF({ ...f, monto: fmtMiles(e.target.value) })} inputMode="numeric" placeholder="Monto $" style={{ ...inp, flex: 1 }} />
        <Sel value={f.estado} onChange={e => setF({ ...f, estado: e.target.value })} style={{ ...inp, flex: 1 }}>{EST_PRES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Sel>
      </div>
      <div style={{ fontSize: 10.5, color: T.muted, margin: "6px 0 2px" }}>Fecha límite (para presentar) o de presentación</div>
      <input type="date" value={f.fechaLimite} onChange={e => setF({ ...f, fechaLimite: e.target.value })} style={{ ...inp, marginTop: 0 }} />
      <button onClick={add} style={{ width: "100%", background: T.accent, color: "#fff", border: "none", borderRadius: 10, padding: "12px", fontSize: 13.5, fontWeight: 700, cursor: "pointer", marginTop: 8 }}>Agregar presupuesto</button>
    </div>}
    {lista.slice().reverse().map(p => { const atrasado = p.estado === "por_presentar" && p.fechaLimite && p.fechaLimite < hoy; return (<div key={p.id} style={{ background: T.bg, borderRadius: 12, padding: 12, marginTop: 10, border: atrasado ? "1px solid rgba(239,68,68,.5)" : "none" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}><div><div style={{ fontSize: 13.5, fontWeight: 800 }}>{p.nombre}</div>{p.cliente && <div style={{ fontSize: 11, color: T.sub }}>{p.cliente}</div>}</div><button onClick={() => del(p.id)} style={{ background: "none", border: "none", color: T.muted, fontSize: 11, cursor: "pointer" }}>Eliminar</button></div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 4, fontSize: 12 }}><b>{money(num(p.monto))}</b><span style={{ color: atrasado ? "#EF4444" : T.muted, fontWeight: atrasado ? 700 : 400 }}>{p.fechaLimite ? (atrasado ? "⚠ vencido " : "") + fmtISO(p.fechaLimite) : "sin fecha"}</span></div>
      <div style={{ display: "flex", gap: 4, marginTop: 8 }}>{EST_PRES.map(([k, l]) => <button key={k} onClick={() => upd(p.id, { estado: k })} style={{ flex: 1, background: p.estado === k ? COL[k] : "transparent", color: p.estado === k ? "#fff" : T.sub, border: `1px solid ${p.estado === k ? COL[k] : T.border}`, borderRadius: 7, padding: "7px 2px", fontSize: 10.5, fontWeight: 700, cursor: "pointer" }}>{l}</button>)}</div>
      {p.estado === "perdido" && <input value={p.motivo || ""} onChange={e => upd(p.id, { motivo: e.target.value })} placeholder="Motivo por el que no se cerró…" style={{ ...inpSm, width: "100%", boxSizing: "border-box", marginTop: 8 }} />}
      <button onClick={() => setPdfHtml(presupuestoBelfastHTML(p))} style={{ width: "100%", marginTop: 8, background: T.navy, color: "#fff", border: "none", borderRadius: 8, padding: "10px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>Ver / Enviar PDF (formato Belfast)</button>
    </div>); })}
    {lista.length === 0 && !abrir && <div style={{ fontSize: 12, color: T.muted, marginTop: 10, textAlign: "center" }}>Tocá "+ Nuevo" para cargar un presupuesto y seguir su efectividad.</div>}
    {pdfHtml && <PdfOverlay html={pdfHtml} onClose={() => setPdfHtml(null)} />}
  </div>);
}
function SociedadWrap({ data, save }) {
  const [vista, setVista] = useState("obras");
  return (<div>
    <div style={{ display: "flex", gap: 6, background: T.card, borderRadius: 11, padding: 4, marginBottom: 12, boxShadow: SHDsm }}>
      {[["obras", "Obras"], ["presupuestos", "Presupuestos"]].map(([k, l]) => <button key={k} onClick={() => setVista(k)} style={{ flex: 1, background: vista === k ? T.accent : "transparent", color: vista === k ? "#fff" : T.sub, border: "none", borderRadius: 8, padding: "9px 4px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>{l}</button>)}
    </div>
    {vista === "obras" ? <SociedadPanel data={data} save={save} /> : <PresupuestosPanel data={data} save={save} />}
  </div>);
}
function matchEnt(lista, nombre) { const n = String(nombre || "").trim().toLowerCase(); if (!n) return null; return (lista || []).find(x => String(x.nombre || "").trim().toLowerCase() === n) || (lista || []).find(x => { const e = String(x.nombre || "").trim().toLowerCase(); return e && (e.includes(n) || n.includes(e)); }) || null; }
function rubroMatch(r) { const n = String(r || "").trim().toLowerCase(); if (!n) return "Otros"; return RUBROS_PROPIA.find(x => x.toLowerCase() === n) || RUBROS_PROPIA.find(x => x.toLowerCase().includes(n) || n.includes(x.toLowerCase())) || r; }
function accionAplicable(data, a) {
  if (!a) return false;
  if (a.operacion === "contacto") { if (a.tipo === "borrar") return (data.contactos || []).some(c => String(c.nombre || "").trim().toLowerCase() === String(a.nombre || a.objetivo || "").trim().toLowerCase()); return !!String(a.nombre || a.objetivo || "").trim(); }
  if (a.operacion === "presupuesto") return true;
  if (a.operacion === "whatsapp") return (data.contactos || []).some(c => String(c.nombre || "").trim().toLowerCase().includes(String(a.objetivo || a.nombre || "").trim().toLowerCase())) || !!String(a.telefono || "").trim();
  if (a.operacion === "obra") return !!String(a.nombre || a.objetivo || a.rubro || "").trim();
  if (a.operacion === "socio") return !!matchEnt(data.sociedad || [], a.objetivo);
  if (a.operacion === "unidad") return !!matchEnt(data.edificios || [], a.objetivo);
  if (a.modelo === "cliente") return true;
  if (a.modelo === "particular") return !!matchEnt(data.propias || [], a.objetivo);
  if (a.modelo === "edificio") return !!matchEnt(data.edificios || [], a.objetivo);
  if (a.modelo === "sociedad") return !!matchEnt(data.sociedad || [], a.objetivo);
  return false;
}
function aplicarAccion(data, a) {
  if (!accionAplicable(data, a)) return null;
  const monto = num(a.monto); const fecha = a.fecha || hoyISO(); const moneda = a.moneda === "usd" ? "usd" : "ars"; const cotiz = num(a.cotizacion); const borrar = a.tipo === "borrar";
  const dual = () => { let ars, usdv; if (moneda === "usd") { usdv = monto; ars = cotiz > 0 ? monto * cotiz : 0; } else { ars = monto; usdv = cotiz > 0 ? monto / cotiz : 0; } return { montoArs: ars, montoUsd: usdv }; };
  if (a.operacion === "contacto") {
    const nombre = String(a.nombre || a.objetivo || "").trim();
    if (borrar) { const seen = false; const nc = (data.contactos || []).filter(c => String(c.nombre || "").trim().toLowerCase() !== nombre.toLowerCase()); return { ...data, contactos: nc }; }
    const tipoC = /socio/i.test(String(a.rubro || a.nota || a.operacion || "")) ? "socio" : "cliente";
    return { ...data, contactos: [...(data.contactos || []), { id: uid(), nombre, telefono: String(a.telefono || "").trim(), tipo: tipoC, obraId: "", ts: Date.now() }] };
  }
  if (a.operacion === "socio") { const s = matchEnt(data.sociedad || [], a.objetivo); if (!s) return null; if (borrar) return { ...data, sociedad: data.sociedad.map(x => x.id === s.id ? { ...x, socios: (x.socios || []).filter(so => String(so.nombre || "").trim().toLowerCase() !== String(a.nombre || "").trim().toLowerCase()) } : x) }; return { ...data, sociedad: data.sociedad.map(x => x.id === s.id ? { ...x, socios: [...(x.socios || []), { id: uid(), nombre: String(a.nombre || "").trim(), pct: num(a.pct), tel: String(a.telefono || "").trim() }] } : x) }; }
  if (a.operacion === "unidad") { const e = matchEnt(data.edificios || [], a.objetivo); if (!e) return null; const d = dual(); return { ...data, edificios: data.edificios.map(x => x.id === e.id ? { ...x, unidades: [...(x.unidades || []), { id: uid(), nombre: a.rubro || a.nombre || "Unidad", m2: num(a.m2), precioUsd: d.montoUsd, precioArs: d.montoArs, cotiz, estado: "disponible", ts: Date.now() }] } : x) }; }
  if (a.operacion === "presupuesto") { return { ...data, presupuestosSoc: [...(data.presupuestosSoc || []), { id: uid(), nombre: a.objetivo || a.nombre || a.titulo || "Presupuesto", lugar: a.lugar || a.objetivo || "", titulo: a.titulo || a.rubro || "", cliente: a.cliente || "", numero: a.numero || "", descripcion: a.descripcion || a.nota || "", total: num(a.total != null ? a.total : a.monto), monto: num(a.total != null ? a.total : a.monto), formaPago: a.formaPago || "", viaticos: num(a.viaticos), honorariosPct: num(a.honorariosPct), jefaturaTexto: a.jefaturaTexto || "", noIncluye: a.noIncluye || "", estado: "presentado", fechaLimite: a.fecha || "", fecha: a.fecha || hoyISO(), motivo: "", ts: Date.now() }] }; }
  if (a.operacion === "obra") {
    const nombre = String(a.nombre || a.objetivo || a.rubro || "").trim(); if (!nombre) return null;
    const rubros = Array.isArray(a.rubros) && a.rubros.length ? a.rubros.map(r => ({ id: uid(), nombre: r.nombre || r.rubro || "Rubro", pct: num(r.pct) })) : [{ id: uid(), nombre: "General", pct: 100 }];
    const inicio = a.fecha || hoyISO();
    const obra = { id: uid(), nombre, inicio, mesBase: inicio.slice(0, 7), plazoMeses: num(a.plazoMeses) || 12, anticipoTipo: "pct", anticipoPct: num(a.anticipoPct), anticipoMontoFijo: 0, imprevistosPct: 5, m2: num(a.m2), precioCliente: num(a.precioM2 != null ? a.precioM2 : a.precioCliente), costoM2: num(a.costoM2), rubros, costoExtra: [], firmasPresup: {} };
    return { ...data, obras: [...(data.obras || []), obra] };
  }
  if (a.modelo === "particular") { const p = matchEnt(data.propias || [], a.objetivo); if (!p) return null; const d = dual(); return { ...data, propias: data.propias.map(x => x.id === p.id ? { ...x, costos: [...(x.costos || []), { id: uid(), cat: rubroMatch(a.rubro), moneda, monto, cotiz, montoArs: d.montoArs, montoUsd: d.montoUsd, nota: a.nota || "", ts: Date.now() }] } : x) }; }
  if (a.modelo === "edificio") { const e = matchEnt(data.edificios || [], a.objetivo); if (!e) return null; const d = dual(); return { ...data, edificios: data.edificios.map(x => x.id === e.id ? { ...x, costos: [...(x.costos || []), { id: uid(), cat: rubroMatch(a.rubro), moneda, monto, cotiz, montoArs: d.montoArs, montoUsd: d.montoUsd, ts: Date.now() }] } : x) }; }
  if (a.modelo === "sociedad") { const s = matchEnt(data.sociedad || [], a.objetivo); if (!s) return null; const campo = a.operacion === "cobro" ? "cobros" : a.operacion === "adicional" ? "adicionales" : a.operacion === "retiro" ? "retiros" : "gastos"; const item = campo === "gastos" ? { id: uid(), texto: a.rubro || a.nota || "Gasto", tipo: /imprev/i.test(String(a.rubro || a.nota || "")) ? "imprevisto" : "normal", monto, fecha, ts: Date.now() } : { id: uid(), texto: a.rubro || a.nota || campo, monto, fecha, ts: Date.now() }; return { ...data, sociedad: data.sociedad.map(x => x.id === s.id ? { ...x, [campo]: [...(x[campo] || []), item] } : x) }; }
  if (a.modelo === "cliente") { const o = matchEnt(data.obras || [], a.objetivo); if (a.operacion === "cobro" || a.operacion === "pago") return { ...data, movimientos: [...(data.movimientos || []), { id: uid(), tipo: a.operacion, obraId: o ? o.id : "", monto, fecha, nota: a.nota || a.rubro || "", ts: Date.now() }] }; return { ...data, gastos: [...(data.gastos || []), { id: uid(), cat: a.rubro || "Otros", obraId: o ? o.id : "", monto, fecha, nota: a.nota || "", ts: Date.now() }] }; }
  return null;
}
function descAccion(a) {
  const m = num(a.monto); const mtxt = m ? (money(m) + (a.moneda === "usd" ? " U$s" : "")) : "";
  if (a.operacion === "contacto") return (a.tipo === "borrar" ? "Borrar contacto: " : "Agregar contacto: ") + (a.nombre || a.objetivo || "");
  if (a.operacion === "socio") return (a.tipo === "borrar" ? "Borrar socio " : "Agregar socio ") + (a.nombre || "") + (a.pct ? ` (${num(a.pct)}%)` : "") + " · " + (a.objetivo || "");
  if (a.operacion === "unidad") return "Agregar unidad " + (a.rubro || a.nombre || "") + (mtxt ? " " + mtxt : "") + " · " + (a.objetivo || "");
  if (a.operacion === "presupuesto") { const t = num(a.total != null ? a.total : a.monto); return "Presupuesto Belfast: " + (a.objetivo || a.nombre || a.titulo || "") + (t ? " · $" + Math.round(t).toLocaleString("es-AR") : ""); }
  if (a.operacion === "obra") { const nom = String(a.nombre || a.objetivo || a.rubro || "").trim(); return "Crear obra/presupuesto: " + nom + (a.m2 ? ` · ${num(a.m2)} m²` : "") + (a.precioM2 ? ` · $${num(a.precioM2)}/m² cliente` : "") + (a.costoM2 ? ` · costo $${num(a.costoM2)}/m²` : ""); }
  const op = a.operacion === "cobro" ? "Cobro" : a.operacion === "pago" ? "Pago" : a.operacion === "adicional" ? "Adicional" : a.operacion === "retiro" ? "Retiro" : a.operacion === "costo" ? "Costo" : "Gasto";
  return op + (mtxt ? " " + mtxt : "") + (a.rubro ? ` · ${a.rubro}` : "") + " · " + (a.objetivo || "sin asignar");
}
function contextoDatos(data) {
  const L = []; const m = (n) => "$" + Math.round(num(n) || 0).toLocaleString("es-AR");
  // El resumen financiero (facturación por certificados, costo, utilidad, resultado
  // operativo, caja real, imprevistos) va primero: es lo que más se pregunta y así
  // no se pierde si el contexto se recorta más abajo por ser muy largo.
  try { L.push("== RESUMEN FINANCIERO Y RESULTADO (certificados, facturación, caja) =="); L.push(resumenFinanciero(data)); L.push(""); } catch { }
  // Certificados uno por uno (lo que se cobra en cada uno): va arriba para que no se recorte.
  try {
    const obs = ordenarObras(data.obras), cac = data.cacMensual || {};
    const certsO = (id) => (data.certs || []).filter(c => c.obraId === id).sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.ts || 0) - (b.ts || 0)));
    const conC = obs.filter(o => certsO(o.id).length);
    if (conC.length) {
      L.push("== CERTIFICADOS DE CLIENTE, UNO POR UNO (el último de cada obra es el más reciente; 'neto a cobrar' es lo que hay que cobrar en ese certificado) ==");
      conC.forEach(o => {
        const cs = certsO(o.id), q = quincenasObra(o);
        L.push(`- ${o.nombre} (${cs.length} certificados${q ? ` de ${q} previstos` : ""}):`);
        cs.forEach((c, i) => {
          const r = calcCert(c, o, cs, cac), det = detalleRubros(c, o, cs), cP = det.reduce((t, d) => t + d.costoPeriodo, 0);
          const pEste = r.pc > 0 ? r.bruto / r.pc * 100 : 0;
          const rub = det.filter(d => d.per > 0).map(d => `${d.nombre} ${Math.round(d.per)}% (acum. ${Math.round(d.pctAcum)}%) ${money(d.clientePeriodo)}`).join("; ");
          L.push(`    · Cert. N° ${i + 1}${i === cs.length - 1 ? " (ÚLTIMO)" : ""} del ${fmtISO(c.fecha)}: este certificado ${Math.round(pEste)}% de la obra = ${money(r.bruto)}; ajuste CAC ${money(r.ajuste)}${r.provisorio ? " (provisorio, falta CAC)" : ""}; descuento anticipo ${money(r.amort)}; NETO A COBRAR ${money(r.neto)}. Avance general ${Math.round(r.avanceAcum)}%, resta ${money(r.pc - r.pc * r.avanceAcum / 100)}. Costo del período ${money(cP)}.${rub ? ` Rubros: ${rub}.` : ""}${(c.firmas?.cliente || c.firmas?.contratista) ? " Firmado conforme." : ""}`);
        });
      });
      L.push("");
    }
  } catch { }
  const obras = ordenarObras(data.obras), gastos = data.gastos || [], movs = data.movimientos || [], propias = ordenarObras(data.propias), soc = data.sociedad || [], edif = data.edificios || [], cont = data.contactos || [], pres = data.presupuestosSoc || [];
  const nomObra = (id) => (obras.find(o => o.id === id) || {}).nombre || "General/sin asignar";
  try { (data.saldosParciales || []).slice(-6).forEach(c => { L.push(`== SALDO PARCIAL "${c.titulo}" del ${fmtISO(c.fecha)} ==`); c.filas.forEach(f => L.push(`- ${f.obra}: saldo de obra ${money(f.saldo)}${f.saldoAd ? ", saldo de adicionales " + money(f.saldoAd) : ""}${f.ajuste ? ", ajustes a la fecha " + money(f.ajuste) : " (ajuste incluido en el saldo)"}`)); L.push(`  Total saldo de obra ${money(c.filas.reduce((a, f) => a + (f.saldo || 0), 0))} · saldo de adicionales ${money(c.filas.reduce((a, f) => a + (f.saldoAd || 0), 0))}${c.nota ? " · " + c.nota : ""}`); L.push(""); }); } catch { }
  if (obras.length) { L.push("== OBRAS DE CLIENTE =="); obras.forEach(o => L.push(`- ${o.nombre}: ${num(o.m2) || 0} m2, precio cliente ${m(o.precioCliente)}/m2, costo ${m(o.costoM2)}/m2, plazo ${o.plazoMeses || "?"} meses`)); }
  // Avance por rubro: el % ACUMULADO de cada rubro del último certificado de
  // cliente cargado (lo mismo que se ve en la pantalla de "Certificado").
  try {
    const conCerts = obras.filter(o => (o.rubros || []).length && (data.certs || []).some(c => c.obraId === o.id));
    if (conCerts.length) {
      L.push("== AVANCE POR RUBRO (acumulado, último certificado de cliente cargado) ==");
      conCerts.forEach(o => {
        const cs = (data.certs || []).filter(c => c.obraId === o.id).sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.ts || 0) - (b.ts || 0)));
        const ult = cs[cs.length - 1]; if (!ult) return;
        L.push(`- ${o.nombre} (certificado del ${fmtISO(ult.fecha)}):`);
        (o.rubros || []).forEach(r => {
          const acum = num((ult.cantidades || {})[r.id]) || 0;
          L.push(`    · ${r.nombre} (incid. ${num(r.pct) || 0}%): acumulado ${acum}%, resta ${Math.max(0, 100 - acum)}%`);
        });
      });
    }
  } catch { }
  if (movs.length) { L.push("== COBROS Y PAGOS =="); movs.forEach(v => L.push(`- ${v.tipo === "cobro" ? "COBRO" : "PAGO"} ${m(v.monto)} · ${nomObra(v.obraId)} · ${fmtISO(v.fecha)}${v.nota ? ` · ${v.nota}` : ""}`)); }
  if (gastos.length) { L.push("== GASTOS =="); gastos.forEach(g => L.push(`- ${g.cat} ${m(g.monto)} · ${nomObra(g.obraId)} · ${fmtISO(g.fecha)}${g.nota ? ` · ${g.nota}` : ""}`)); }
  if (propias.length) { L.push("== OBRAS PARTICULARES =="); propias.forEach(p => { const costos = p.costos || []; const tot = costos.reduce((s, c) => s + num(c.montoArs || c.monto), 0); L.push(`- ${p.nombre}: invertido ~${m(tot)}. Venta estimada USD ${num(p.ventaUsd) || 0} / ARS ${num(p.ventaArs) || 0}.`); costos.forEach(c => L.push(`    · ${c.cat}: ${c.moneda === "usd" ? "USD " + Math.round(num(c.montoUsd || c.monto)).toLocaleString("es-AR") : m(c.montoArs || c.monto)}${c.nota ? ` (${c.nota})` : ""} ${fmtISO(c.ts ? new Date(c.ts).toISOString().slice(0, 10) : "")}`)); }); }
  if (soc.length) { L.push("== OBRAS EN SOCIEDAD =="); soc.forEach(s => { const g = (s.gastos || []).reduce((a, x) => a + num(x.monto), 0), c = (s.cobros || []).reduce((a, x) => a + num(x.monto), 0), r = (s.retiros || s.pagos || []).reduce((a, x) => a + num(x.monto), 0); L.push(`- ${s.nombre}: presupuesto ${m(s.presupuestoInicial != null ? s.presupuestoInicial : s.presupuesto)}, costo estimado ${m(s.costoEstimado != null ? s.costoEstimado : s.costo)}. Total gastos ${m(g)}, cobros ${m(c)}, retiros ${m(r)}.`); (s.gastos || []).forEach(x => L.push(`    · gasto ${x.texto || ""}: ${m(x.monto)} ${fmtISO(x.fecha)}`)); (s.cobros || []).forEach(x => L.push(`    · cobro ${x.texto || ""}: ${m(x.monto)} ${fmtISO(x.fecha)}`)); (s.retiros || s.pagos || []).forEach(x => L.push(`    · retiro ${x.texto || ""}: ${m(x.monto)} ${fmtISO(x.fecha)}`)); (s.socios || []).forEach(x => L.push(`    · socio ${x.nombre} ${num(x.pct)}%`)); }); }
  if (edif.length) { L.push("== EDIFICIOS =="); edif.forEach(e => { const tot = (e.costos || []).reduce((s, c) => s + num(c.montoArs || c.monto), 0); L.push(`- ${e.nombre}: invertido ~${m(tot)}, ${(e.unidades || []).length} unidades.`); (e.costos || []).forEach(c => L.push(`    · ${c.cat}: ${m(c.montoArs || c.monto)}`)); }); }
  if (cont.length) { L.push("== AGENDA (contactos) =="); cont.forEach(c => L.push(`- ${c.nombre} (${c.tipo}) ${c.telefono || ""}`)); }
  if (pres.length) { L.push("== PRESUPUESTOS SOCIEDAD =="); pres.forEach(p => L.push(`- ${p.nombre}: ${m(p.total || p.monto)} · ${p.estado}`)); }
  // Planillas Excel históricas importadas (Belfast + Cobros y Pagos Generales).
  // Viven en data.planillasHistoricas, aparte de obras/certs/movimientos, para
  // no tocar ni mezclarse con lo que ya carga la app normalmente.
  try {
    const ph = data.planillasHistoricas;
    if (ph && ph.belfast && ph.belfast.length) {
      L.push("== PLANILLA BELFAST (obras en sociedad — presupuesto, cobros semanales y saldo ajustado por IPC) ==");
      ph.belfast.forEach(o => {
        L.push(`- ${o.nombre}: ${o.m2 || 0} m2 × ${m(o.precioM2)}/m2 = presupuesto ${m(o.presupuesto)}. Cobrado histórico ${m(o.totalCobradoHistorico)}. Saldo actual (ajustado por IPC) ${o.saldoActualAjustadoPorIPC != null ? m(o.saldoActualAjustadoPorIPC) : "s/d"}.`);
        (o.historialMensualSaldo || []).forEach(h => L.push(`    · ${h.mes}: IPC ${h.ipc != null ? (h.ipc * 100).toFixed(1) + "%" : "-"}, cobros del mes ${m(h.cobrosDelMes)}, ajuste ${m(h.ajuste)}, saldo final ${m(h.saldoFinal)}`));
        (o.cobrosSemanales || []).forEach(c => L.push(`    · cobro semanal ${fmtISO(c.fecha)}: ${m(c.monto)}`));
      });
      L.push("");
    }
    if (ph && ph.cobrosGeneralesResumen) {
      const r = ph.cobrosGeneralesResumen;
      L.push(`== PLANILLA COBROS Y PAGOS GENERALES (histórica, ${r.rangoFechas?.desde} a ${r.rangoFechas?.hasta}, resumen) ==`);
      L.push(r.nota || "");
      L.push("Totales por categoría/persona/obra:");
      (r.porCategoria || []).forEach(c => L.push(`- ${c.categoria}: ${m(c.total)} (${c.cantidadMovimientos} movimientos)`));
      L.push("Totales por mes:");
      (r.porMes || []).forEach(x => L.push(`- ${x.mes}: ${m(x.total)}`));
      L.push("");
    }
  } catch { }
  const txt = L.join("\n") || "(todavía no hay datos cargados)";
  return txt.length > 60000 ? txt.slice(0, 60000) + "\n…(recortado)" : txt;
}
function AsistenteCargaTab({ data, save }) {
  const [texto, setTexto] = useState(""); const [files, setFiles] = useState([]); const [cargando, setCargando] = useState(false); const [msgs, setMsgs] = useState(() => { try { const l = localStorage.getItem("vv_ia_chat"); return l ? JSON.parse(l) : []; } catch { return []; } }); const [acciones, setAcciones] = useState([]); const [error, setError] = useState(""); const [subLogo, setSubLogo] = useState(false); const [mostrarTexto, setMostrarTexto] = useState(false); const [escuchando, setEscuchando] = useState(false);
  const taRef = useRef(null);
  const recRef = useRef(null);
  const endRef = useRef(null);
  useEffect(() => { const id = setTimeout(() => { try { endRef.current && endRef.current.scrollIntoView({ behavior: "smooth", block: "end" }); } catch { } }, 80); return () => clearTimeout(id); }, [msgs, cargando, acciones]);
  useEffect(() => { try { const s = JSON.stringify(msgs.slice(-40)); localStorage.setItem("vv_ia_chat", s); storage.set("vv_ia_chat", s); } catch { } }, [msgs]);
  useEffect(() => { if (msgs.length === 0) { (async () => { try { const r = await storage.get("vv_ia_chat"); if (r && r.value) { const arr = JSON.parse(r.value); if (Array.isArray(arr) && arr.length) setMsgs(arr); } } catch { } })(); } }, []);
  const enfocar = () => { setMostrarTexto(true); setTimeout(() => { try { taRef.current && taRef.current.focus(); } catch { } }, 60); };
  const comprimirImg = (file) => new Promise((res) => { try { const img = new window.Image(); const url = URL.createObjectURL(file); img.onload = () => { let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height; const max = 1600; if (w > max || h > max) { const s = max / Math.max(w, h); w = Math.round(w * s); h = Math.round(h * s); } const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(img, 0, 0, w, h); const durl = c.toDataURL("image/jpeg", 0.8); URL.revokeObjectURL(url); res({ b64: durl.split(",")[1], media: "image/jpeg" }); }; img.onerror = () => { URL.revokeObjectURL(url); res(null); }; img.src = url; } catch { res(null); } });
  async function subirLogo(file) { if (!file) return; setSubLogo(true); try { const url = await subirArchivo(file); if (url) save({ ...data, config: { ...(data.config || {}), logo: url } }); else alert("No se pudo subir el logo."); } catch { alert("No se pudo subir el logo."); } setSubLogo(false); }
  const ents = { cliente: (data.obras || []).map(o => o.nombre), particular: (data.propias || []).map(p => p.nombre), sociedad: (data.sociedad || []).map(s => s.nombre), edificio: (data.edificios || []).map(e => e.nombre) };
  const socNames = (data.sociedad || []).flatMap(s => (s.socios || []).map(so => so.nombre));
  const contNames = (data.contactos || []).map(c => c.nombre);
  const system = `Sos el asistente de una app financiera de una constructora argentina (V+V). El usuario te habla en español rioplatense (vos) o te manda fotos/PDF de facturas, remitos o documentación. Tu tarea es entender qué quiere cargar, modificar o borrar y devolver SOLO un JSON valido (sin markdown, sin texto fuera del JSON):
{"respuesta":"<mensaje corto y claro al usuario, en español rioplatense>","acciones":[{"tipo":"agregar|borrar","modelo":"cliente|particular|sociedad|edificio","operacion":"gasto|cobro|pago|adicional|retiro|costo|contacto|socio|unidad|presupuesto|obra|whatsapp","objetivo":"<obra/entidad/persona donde va, exacta de las listas>","rubro":"<rubro/concepto>","monto":<entero sin puntos>,"moneda":"ars|usd","cotizacion":<numero o null>,"fecha":"YYYY-MM-DD o null","nombre":"<para contacto/socio/obra o persona del whatsapp>","telefono":"<opcional>","mensaje":"<para whatsapp: el texto redactado listo para enviar>","pct":<para socio, numero o null>,"m2":<para obra/unidad o null>,"precioM2":<precio venta al cliente por m2, para obra>,"costoM2":<costo por m2, para obra>,"plazoMeses":<para obra>,"anticipoPct":<para obra>,"rubros":[{"nombre":"<rubro>","pct":<incidencia %>}],"lugar":"<para presupuesto: predio/lugar>","titulo":"<para presupuesto: titulo del trabajo>","descripcion":"<para presupuesto: descripcion tecnica>","total":<para presupuesto: total en pesos, entero>,"formaPago":"<para presupuesto>","viaticos":<para presupuesto, entero o null>,"honorariosPct":<para presupuesto, numero o null>,"numero":"<para presupuesto: nro>","nota":"<texto>","confianza":"alta|media|baja","falta":"<que falta o vacio>"}]}
Listas actuales:
- Obras cliente: ${ents.cliente.join(", ") || "(ninguna)"}
- Particular: ${ents.particular.join(", ") || "(ninguna)"}
- Sociedad: ${ents.sociedad.join(", ") || "(ninguna)"}
- Edificios: ${ents.edificio.join(", ") || "(ninguna)"}
- Socios cargados: ${socNames.join(", ") || "(ninguno)"}
- Contactos en agenda: ${contNames.join(", ") || "(ninguno)"}
Reglas: El usuario SIEMPRE indica dónde cargar (ej: "cargar en sociedad un pago para el plomero de 50000" => modelo sociedad, operacion gasto, rubro "plomero", monto 50000). Si dice "anotá/anótame un gasto" SIN decir la obra (ej: "anotá 50000 de nafta"), usá modelo "cliente", operacion "gasto", rubro el concepto (nafta), objetivo "" (queda sin asignar; el usuario le pone la obra después en la planilla de Gastos). Para CREAR un presupuesto de obra de cliente usá operacion "obra" con nombre, m2, precioM2 (precio de venta al cliente por m2), costoM2 (costo por m2), plazoMeses, anticipoPct y rubros [{nombre,pct}] si los da; lo que no diga, dejalo en null/0. Los PRESUPUESTOS DE OBRAS EN SOCIEDAD usan el formato Belfast: cuando te pida "cargá/armá un presupuesto para <lugar>" y te pase una descripción, usá operacion "presupuesto" con objetivo/nombre = lugar/predio, lugar, titulo (título corto del trabajo, ej "Corte y retiro de árboles"), descripcion (descripción técnica prolija, podés redactarla mejor a partir de lo que diga), total (monto en pesos), formaPago, viaticos, honorariosPct, numero si lo da. Redactá la descripción técnica de forma profesional. Si no da algún dato, dejalo vacío/null (después lo completa a mano) y no bajes la confianza por eso. Convertí montos a entero (2.000.500 => 2000500). "dólares/USD/u$s" => usd, si no aclara => ars. Para particular y edificio la operacion de costos es "costo". Para agenda usá operacion "contacto" (nombre + telefono; poné "socio" en rubro si es socio, si no cliente). Para borrar personas: tipo "borrar", operacion "contacto", nombre. Si un PDF/foto tiene varias líneas, una acción por línea. NUNCA borres algo si no estás seguro; ante la duda no lo pongas y pedí aclaración en "respuesta". Si falta info, confianza "baja" y detallá en "falta". Si el usuario te pide REDACTAR o MANDAR un WhatsApp/mensaje a una persona de la agenda (ej: "mandale un WhatsApp a Juan preguntándole por el precio del hormigón"), usá operacion "whatsapp", tipo "agregar", objetivo/nombre = nombre del contacto (tal como está en la agenda), y "mensaje" = el texto ya redactado, prolijo y cordial en español rioplatense (vos), listo para enviar. NO inventes el teléfono; se toma de la agenda. Podés redactar el mensaje completo aunque el usuario dé solo la idea.
Si el usuario PREGUNTA algo (cuánto se pagó, cuánto se gastó, cuánto se cobró, a quién le pagué, cuánto invertí en tal obra, cuánto me queda por cobrar, etc.), NO cargues nada: devolvé "acciones" vacío y respondé el número o dato EXACTO en "respuesta", buscándolo en los DATOS ACTUALES de abajo (sumá lo que corresponda si hace falta). Si el dato no está en los datos, decilo claramente y ofrecé registrarlo. Si solo saluda, acciones vacías. Hoy es ${hoyISO()}.

=== DATOS ACTUALES CARGADOS EN LA APP (solo lectura, para responder consultas) ===
${contextoDatos(data)}`;
  const toB64 = (f) => new Promise((res, rej) => { const rd = new FileReader(); rd.onload = () => res(String(rd.result).split(",")[1]); rd.onerror = () => rej(new Error("no se pudo leer")); rd.readAsDataURL(f); });
  const hablar = (txt) => { try { window.speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(txt); u.lang = "es-AR"; window.speechSynthesis.speak(u); } catch { } };
  const escuchar = () => {
    if (escuchando && recRef.current) { try { recRef.current.stop(); } catch { } setEscuchando(false); return; }
    try {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) { enfocar(); alert("Para dictar en el iPhone: tocá el micrófono del teclado (al lado de la barra espaciadora) y cuando termines, tocá Enviar."); return; }
      const rec = new SR(); recRef.current = rec; rec.lang = "es-AR"; rec.interimResults = true; rec.continuous = true;
      let finalTxt = ""; let timer = null;
      const cerrarYEnviar = () => { try { rec.stop(); } catch { } };
      rec.onstart = () => setEscuchando(true);
      rec.onresult = (e) => {
        let interim = "";
        for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript; if (e.results[i].isFinal) finalTxt += t + " "; else interim += t; }
        setTexto((finalTxt + interim).trim());
        if (timer) clearTimeout(timer);
        timer = setTimeout(cerrarYEnviar, 3000);
      };
      rec.onend = () => { setEscuchando(false); if (timer) clearTimeout(timer); const t = finalTxt.trim(); if (t) { setTexto(t); setTimeout(() => enviar(t), 100); } };
      rec.onerror = () => { setEscuchando(false); if (timer) clearTimeout(timer); enfocar(); };
      setEscuchando(true); rec.start();
    } catch { setEscuchando(false); enfocar(); alert("Usá el micrófono del teclado para dictar."); }
  };
  async function enviar(override) {
    const base = (typeof override === "string" ? override : texto).trim();
    if (!base && !files.length) return;
    const userText = base || "(archivos adjuntos)";
    setMsgs(m => [...m, { role: "user", text: userText }]); setTexto(""); setCargando(true); setError(""); setAcciones([]);
    try {
      const content = []; const extras = [];
      for (const f of files) { if (f.type === "application/pdf") { const b64 = await toB64(f); content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: b64 } }); } else if ((f.type || "").startsWith("image/")) { const c = await comprimirImg(f); if (c) content.push({ type: "image", source: { type: "base64", media_type: c.media, data: c.b64 } }); else { const b64 = await toB64(f); content.push({ type: "image", source: { type: "base64", media_type: f.type || "image/jpeg", data: b64 } }); } } else { extras.push(f.name); } }
      content.push({ type: "text", text: userText + (extras.length ? `\n(También adjunté archivos que no se leen solos: ${extras.join(", ")})` : "") });
      setFiles([]);
      const history = msgs.slice(-4).map(mm => ({ role: mm.role, content: mm.text }));
      const body = { model: "claude-sonnet-5", max_tokens: 3000, system, messages: [...history, { role: "user", content }] };
      const r = await fetch("/api/claude", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json(); if (!r.ok) throw new Error((d && d.error && d.error.message) || ("Error " + r.status));
      const txt = (d.content || []).filter(x => x.type === "text").map(x => x.text).join("\n");
      let parsed = { respuesta: "", acciones: [] };
      try { const j = txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1); parsed = JSON.parse(j); } catch { parsed.respuesta = txt || "No pude interpretarlo."; }
      setMsgs(m => [...m, { role: "assistant", text: parsed.respuesta || "Listo." }]);
      setAcciones((parsed.acciones || []).map(a => ({ ...a, _id: uid() })));
    } catch (e) { setError("No pude procesarlo (" + (e && e.message) + "). Si es una foto o PDF muy pesado, probá con una más liviana o escribime los datos."); setMsgs(m => [...m, { role: "assistant", text: "Tuve un problema para procesarlo. Probá de nuevo o escribime los datos." }]); }
    setCargando(false);
  }
  const confirmar = (a) => { const nd = aplicarAccion(data, a); if (!nd) { alert("No pude aplicarlo. Revisá que la obra/persona exista y el nombre coincida."); return; } save(nd); setAcciones(prev => prev.filter(x => x._id !== a._id)); setMsgs(m => [...m, { role: "assistant", text: "✓ Cargado: " + descAccion(a) }]); };
  const confirmarTodo = () => { let nd = data; const ok = []; const cargas = acciones.filter(a => a.operacion !== "whatsapp"); cargas.forEach(a => { const r = aplicarAccion(nd, a); if (r) { nd = r; ok.push(a._id); } }); if (ok.length) save(nd); setAcciones(prev => prev.filter(x => !ok.includes(x._id))); if (ok.length) setMsgs(m => [...m, { role: "assistant", text: `✓ Cargué ${ok.length} cosa(s).` }]); if (ok.length < cargas.length) alert("Algunas no las pude cargar (revisá la obra/persona)."); };
  const descartar = (id) => setAcciones(prev => prev.filter(x => x._id !== id));
  const vacio = msgs.length === 0 && acciones.length === 0 && !cargando;
  const charla = msgs.length > 0 || acciones.length > 0 || cargando;
  return (<div style={{ height: "calc(100dvh - 132px)", display: "flex", flexDirection: "column" }}>
    <div style={{ flex: 1, overflowY: "auto", minHeight: 0, WebkitOverflowScrolling: "touch", padding: "14px 16px 12px" }}>
      {!charla && <div style={{ textAlign: "center", margin: "8px 0 4px" }}>
        <div style={{ fontSize: 10.5, fontWeight: 700, color: BRASS, letterSpacing: "0.14em", textTransform: "uppercase" }}>Asistente V+V</div>
        <div style={{ fontSize: 13, color: T.sub, marginTop: 6, lineHeight: 1.45 }}>Tocá el botón de abajo para hablarle, o escribí.<br />Podés preguntarle cuánto se pagó/gastó, cargar gastos, armar presupuestos o redactar un WhatsApp. Siempre confirmás vos.</div>
      </div>}
      {msgs.length > 0 && <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}><span style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase" }}>Conversación</span><button onClick={() => { setMsgs([]); setAcciones([]); try { localStorage.setItem("vv_ia_chat", "[]"); storage.set("vv_ia_chat", "[]"); } catch { } }} style={{ background: "none", border: `1px solid ${T.border}`, color: T.sub, borderRadius: 8, padding: "5px 10px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>＋ Nueva</button></div>}
      {msgs.map((mm, i) => <div key={i} style={{ display: "flex", justifyContent: mm.role === "user" ? "flex-end" : "flex-start", marginBottom: 8 }}>
        <div style={{ maxWidth: "85%", background: mm.role === "user" ? T.accent : T.card, color: mm.role === "user" ? "#fff" : T.text, border: mm.role === "user" ? "none" : `1px solid ${T.border}`, borderRadius: 13, padding: "10px 13px", fontSize: 13, lineHeight: 1.45, boxShadow: SHDsm }}>
          {mm.text}
          {mm.role === "assistant" && <button onClick={() => hablar(mm.text)} title="Escuchar" style={{ background: "none", border: "none", color: T.accent, cursor: "pointer", fontSize: 14, marginLeft: 6 }}>🔊</button>}
        </div>
      </div>)}
      {cargando && <div style={{ fontSize: 12, color: T.muted, textAlign: "center", padding: "8px 0" }}>Pensando…</div>}
      {error && <div style={{ background: "rgba(239,68,68,.12)", border: "1px solid rgba(239,68,68,.4)", borderRadius: 10, padding: "11px 13px", fontSize: 12.5, color: "#EF4444", margin: "6px 0" }}>{error}</div>}
      {acciones.filter(a => a.operacion !== "whatsapp").length > 1 && <button onClick={confirmarTodo} style={{ width: "100%", background: T.ok, color: "#fff", border: "none", borderRadius: 10, padding: "12px", fontSize: 13.5, fontWeight: 700, cursor: "pointer", margin: "8px 0" }}>Confirmar y aplicar todo ({acciones.filter(a => a.operacion !== "whatsapp").length})</button>}
      {acciones.map(a => { if (a.operacion === "whatsapp") { const c = (data.contactos || []).find(x => String(x.nombre || "").trim().toLowerCase().includes(String(a.objetivo || a.nombre || "").trim().toLowerCase())) || null; const tel = (c && c.telefono) || a.telefono || ""; const msg = a.mensaje || a.nota || ""; const okTel = !!limpiarTel(tel); return (<div key={a._id} style={{ background: T.card, border: `1px solid ${okTel ? "rgba(37,211,102,.5)" : "rgba(239,68,68,.45)"}`, borderRadius: 14, padding: 14, marginBottom: 10, boxShadow: SHDsm }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}><span style={{ fontSize: 10, fontWeight: 800, color: "#128C3E", background: "rgba(37,211,102,.14)", borderRadius: 6, padding: "3px 8px", textTransform: "uppercase" }}>WhatsApp</span><span style={{ fontSize: 11.5, fontWeight: 700, color: T.sub }}>{c ? c.nombre : (a.objetivo || a.nombre || "—")}</span></div>
        <div style={{ fontSize: 13, color: T.text, lineHeight: 1.5, whiteSpace: "pre-wrap", background: T.bg, borderRadius: 10, padding: "10px 12px" }}>{msg}</div>
        {!okTel && <div style={{ fontSize: 11, color: "#EF4444", marginTop: 6, fontWeight: 700 }}>⚠ No tengo el teléfono de ese contacto. Cargalo en la Agenda con el número.</div>}
        <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
          {okTel ? <a href={waLink(tel, msg)} target="_blank" rel="noreferrer" style={{ flex: 1, textAlign: "center", background: "#25D366", color: "#fff", borderRadius: 9, padding: "12px", fontSize: 13, fontWeight: 700, textDecoration: "none" }}>Abrir en WhatsApp</a> : <button disabled style={{ flex: 1, background: T.muted, color: "#fff", border: "none", borderRadius: 9, padding: "12px", fontSize: 13, fontWeight: 700 }}>Abrir en WhatsApp</button>}
          <button onClick={() => descartar(a._id)} style={{ background: T.bg, color: T.sub, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px 16px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>Descartar</button>
        </div>
      </div>); } const ap = accionAplicable(data, a); const esBorrar = a.tipo === "borrar"; return (<div key={a._id} style={{ background: T.card, border: `1px solid ${!ap ? "rgba(239,68,68,.45)" : esBorrar ? "rgba(239,68,68,.35)" : T.border}`, borderRadius: 14, padding: 14, marginBottom: 10, boxShadow: SHDsm }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5 }}>
          <span style={{ fontSize: 10, fontWeight: 800, color: esBorrar ? "#EF4444" : T.accent, background: esBorrar ? "rgba(239,68,68,.12)" : T.al, borderRadius: 6, padding: "3px 8px", textTransform: "uppercase" }}>{esBorrar ? "Borrar" : "Cargar"}</span>
          {a.confianza && <span style={{ fontSize: 10, fontWeight: 700, color: a.confianza === "alta" ? T.ok : a.confianza === "media" ? T.warn : "#EF4444" }}>{a.confianza}</span>}
        </div>
        <div style={{ fontSize: 14, fontWeight: 700 }}>{descAccion(a)}</div>
        <div style={{ fontSize: 11.5, color: T.muted, marginTop: 3 }}>{fmtISO(a.fecha || hoyISO())}{a.cotizacion ? ` · cotiz ${num(a.cotizacion)}` : ""}{a.nota && a.operacion !== "presupuesto" ? ` · ${a.nota}` : ""}</div>
        {!ap && <div style={{ fontSize: 11, color: "#EF4444", marginTop: 5, fontWeight: 700 }}>⚠ No encontré "{a.objetivo || a.nombre}". Revisá el nombre o cargalo primero.</div>}
        {a.falta && ap && <div style={{ fontSize: 11, color: T.warn, marginTop: 5 }}>Revisá: {a.falta}</div>}
        <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
          <button onClick={() => confirmar(a)} disabled={!ap} style={{ flex: 1, background: !ap ? T.muted : esBorrar ? "#EF4444" : T.ok, color: "#fff", border: "none", borderRadius: 9, padding: "11px", fontSize: 12.5, fontWeight: 700, cursor: ap ? "pointer" : "default" }}>{esBorrar ? "Confirmar borrado" : "Confirmar y cargar"}</button>
          <button onClick={() => descartar(a._id)} style={{ background: T.bg, color: T.sub, border: `1px solid ${T.border}`, borderRadius: 9, padding: "11px 16px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>Descartar</button>
        </div>
      </div>); })}
      <div ref={endRef} />
    </div>
    <div style={{ flexShrink: 0, background: T.bg, borderTop: `1px solid ${T.border}`, padding: "10px 12px calc(10px + env(safe-area-inset-bottom))", boxShadow: "0 -4px 14px rgba(15,27,45,.06)" }}>
      <div style={{ display: "flex", justifyContent: "center", marginBottom: 9 }}>
        <div onClick={escuchar} style={{ width: 132, height: 132, background: escuchando ? "#FEF2F2" : T.card, border: `2px solid ${escuchando ? "#DC2626" : T.accent}`, borderRadius: 20, boxShadow: SHD, cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, position: "relative" }}>
          {data.config && data.config.logo ? <img src={data.config.logo} alt="logo" style={{ width: 74, height: 74, borderRadius: 14, objectFit: "cover", background: "#fff", opacity: escuchando ? 0.6 : 1 }} /> : <span style={{ fontSize: 42 }}>🎤</span>}
          <span style={{ fontSize: 12, fontWeight: 800, color: escuchando ? "#DC2626" : T.accent }}>{escuchando ? "Escuchando…" : "Hablarle a la IA"}</span>
          <label onClick={e => e.stopPropagation()} style={{ position: "absolute", top: 5, right: 6, background: T.al, border: `1px solid ${T.border}`, borderRadius: 7, padding: "2px 6px", fontSize: 9, fontWeight: 700, color: T.sub, cursor: "pointer" }}>{subLogo ? "…" : "✎"}<input type="file" accept="image/*" onChange={e => { subirLogo(e.target.files && e.target.files[0]); e.target.value = ""; }} style={{ display: "none" }} /></label>
        </div>
      </div>
      {files.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>{files.map((f, i) => <span key={i} style={{ fontSize: 11, background: T.al, color: T.sub, borderRadius: 7, padding: "5px 9px" }}>{f.type === "application/pdf" ? "📄" : "🖼"} {f.name.slice(0, 20)}</span>)}</div>}
      <div style={{ display: "flex", gap: 7, alignItems: "flex-end" }}>
        <label title="Subir" style={{ background: T.al, border: `1px solid ${T.border}`, borderRadius: 11, padding: "11px 12px", fontSize: 18, cursor: "pointer", flexShrink: 0 }}>📎<input type="file" accept="image/*,video/*,application/pdf,.doc,.docx,.xls,.xlsx,.csv,.txt" multiple onChange={e => { setFiles(Array.from(e.target.files || [])); e.target.value = ""; }} style={{ display: "none" }} /></label>
        <textarea ref={taRef} value={texto} onChange={e => setTexto(e.target.value)} placeholder='Escribile a la IA…' style={{ ...inp, minHeight: 44, maxHeight: 120, resize: "none", marginTop: 0, flex: 1 }} />
        <button onClick={() => enviar()} disabled={cargando || (!texto.trim() && !files.length)} style={{ background: cargando || (!texto.trim() && !files.length) ? T.muted : T.accent, color: "#fff", border: "none", borderRadius: 11, padding: "12px 16px", fontSize: 14, fontWeight: 800, cursor: cargando ? "default" : "pointer", flexShrink: 0 }}>{cargando ? "…" : "Enviar"}</button>
      </div>
    </div>
  </div>);
}
/* ─── LA PLANILLA DE ESTRUCTURA ───
   Quién cobra, cuánto y por qué concepto. El total es el costo fijo mensual
   que después se reparte entre las obras. */
const CONCEPTOS_EST = [
  ["sueldo", "Sueldo", "#1B3A5B"],
  ["honorarios", "Honorarios", "#3B6E9E"],
  ["oficina", "Oficina", "#B0894F"],
  ["vehiculo", "Vehículo", "#8B6F47"],
  ["servicios", "Servicios", "#6B7280"],
  ["otro", "Otro", "#98A2B0"],
];
const conceptoDe = (k) => CONCEPTOS_EST.find(c => c[0] === k) || CONCEPTOS_EST[5];

function PlanillaEstructura({ data, save }) {
  const est = data.estructura || {};
  const items = est.items || [];
  const [abrir, setAbrir] = useState(false);
  const [f, setF] = useState({ nombre: "", rol: "", monto: "", concepto: "sueldo" });

  const setItems = (next) => save({ ...data, estructura: { ...(data.estructura || {}), items: next } });

  const agregar = () => {
    if (!f.nombre.trim()) return;
    setItems([...items, {
      id: uid(), nombre: f.nombre.trim(), rol: f.rol.trim(),
      monto: numMoney(f.monto), concepto: f.concepto, activo: true, ts: Date.now(),
    }]);
    setF({ nombre: "", rol: "", monto: "", concepto: "sueldo" });
    setAbrir(false);
  };
  const editar = (id, k, v) => setItems(items.map(x => x.id === id ? { ...x, [k]: v } : x));
  const borrar = (id) => {
    const it = items.find(x => x.id === id);
    if (!window.confirm(`¿Sacar "${it?.nombre || "esto"}" de la estructura?`)) return;
    setItems(items.filter(x => x.id !== id));
  };

  const activos = items.filter(x => x.activo !== false);
  const total = activos.reduce((a, x) => a + num(x.monto), 0);

  // cuánto se lleva cada concepto
  const porConcepto = CONCEPTOS_EST.map(([k, l, c]) => ({
    k, l, c, monto: activos.filter(x => (x.concepto || "otro") === k).reduce((a, x) => a + num(x.monto), 0),
  })).filter(x => x.monto > 0);

  return (<div>
    {items.map(it => {
      const c = conceptoDe(it.concepto || "otro");
      const off = it.activo === false;
      return (<div key={it.id} style={{
        display: "flex", alignItems: "center", gap: 8, padding: "9px 0",
        borderBottom: `1px solid ${T.border}`, opacity: off ? 0.45 : 1,
      }}>
        <span style={{ width: 4, height: 30, borderRadius: 2, background: c[2], flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {it.nombre}{off && <span style={{ fontSize: 10, color: T.muted, fontWeight: 600 }}> · pausado</span>}
          </div>
          <div style={{ fontSize: 10.5, color: T.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {it.rol ? `${it.rol} · ` : ""}{c[1]}
          </div>
        </div>
        <input
          value={num(it.monto) ? fmtMiles(num(it.monto)) : ""}
          onChange={e => editar(it.id, "monto", numMoney(e.target.value))}
          inputMode="numeric" placeholder="0"
          style={{ ...inpSm, width: 105, textAlign: "right", fontWeight: 700, flexShrink: 0 }}
        />
        <button
          onClick={() => editar(it.id, "activo", off)}
          title={off ? "Volver a contar" : "Pausar (no lo cuento este tiempo)"}
          style={{ background: "none", border: `1px solid ${T.border}`, color: T.muted, borderRadius: 7, padding: "6px 8px", fontSize: 11, cursor: "pointer", flexShrink: 0, fontFamily: "inherit" }}>
          {off ? "▸" : "❚❚"}
        </button>
        <button onClick={() => borrar(it.id)} style={{ background: "none", border: "none", color: T.muted, fontSize: 13, cursor: "pointer", flexShrink: 0, padding: "0 2px" }}>✕</button>
      </div>);
    })}

    {items.length > 0 && (
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 11, marginTop: 2, borderTop: `2px solid ${T.text}` }}>
        <span style={{ fontSize: 13.5, fontWeight: 800 }}>
          Total por mes
          <span style={{ fontSize: 10.5, color: T.muted, fontWeight: 600 }}> · {activos.length} ítem{activos.length === 1 ? "" : "s"}</span>
        </span>
        <span style={{ fontSize: 17, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{money(total)}</span>
      </div>
    )}

    {porConcepto.length > 1 && (
      <div style={{ display: "flex", gap: 3, marginTop: 10, borderRadius: 5, overflow: "hidden", height: 7 }}>
        {porConcepto.map(x => (
          <div key={x.k} title={`${x.l}: ${money(x.monto)}`} style={{ flex: x.monto, background: x.c }} />
        ))}
      </div>
    )}
    {porConcepto.length > 1 && (
      <div style={{ display: "flex", flexWrap: "wrap", gap: 9, marginTop: 7 }}>
        {porConcepto.map(x => (
          <span key={x.k} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10.5, color: T.sub }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: x.c }} />
            {x.l} {total > 0 ? `${(x.monto / total * 100).toFixed(0)}%` : ""}
          </span>
        ))}
      </div>
    )}

    {!abrir && (
      <button onClick={() => setAbrir(true)} style={{
        width: "100%", background: T.al, color: T.accent, border: `1px dashed ${T.border}`,
        borderRadius: 9, padding: "11px", fontSize: 12.5, fontWeight: 700, cursor: "pointer",
        marginTop: items.length ? 12 : 0, fontFamily: "inherit",
      }}>＋ Agregar sueldo o gasto fijo</button>
    )}

    {abrir && (<div style={{ background: T.bg, borderRadius: 11, padding: 12, marginTop: 10 }}>
      <input value={f.nombre} onChange={e => setF({ ...f, nombre: e.target.value })} placeholder="Quién / qué (ej: Nicolás Arcusci, Alquiler oficina)" style={{ ...inp, marginTop: 0 }} />
      <input value={f.rol} onChange={e => setF({ ...f, rol: e.target.value })} placeholder="Puesto o detalle (opcional)" style={inp} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 9 }}>
        {CONCEPTOS_EST.map(([k, l, c]) => (
          <button key={k} onClick={() => setF({ ...f, concepto: k })} style={{
            background: f.concepto === k ? c : T.card, color: f.concepto === k ? "#fff" : T.sub,
            border: `1px solid ${f.concepto === k ? c : T.border}`, borderRadius: 8,
            padding: "7px 11px", fontSize: 11.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
          }}>{l}</button>
        ))}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10 }}>
        <span style={{ fontSize: 12.5, color: T.sub, fontWeight: 600 }}>Por mes $</span>
        <input value={f.monto} onChange={e => setF({ ...f, monto: fmtMiles(e.target.value) })} inputMode="numeric" placeholder="0" style={{ ...inp, marginTop: 0, flex: 1, textAlign: "right", fontWeight: 700 }} />
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <button onClick={() => { setAbrir(false); setF({ nombre: "", rol: "", monto: "", concepto: "sueldo" }); }} style={{ flex: 1, background: "none", border: `1px solid ${T.border}`, color: T.sub, borderRadius: 9, padding: "11px", fontSize: 12.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>Cancelar</button>
        <button onClick={agregar} style={{ flex: 2, background: T.accent, color: "#fff", border: "none", borderRadius: 9, padding: "11px", fontSize: 12.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>Agregar</button>
      </div>
    </div>)}

    {items.length === 0 && !abrir && (
      <div style={{ fontSize: 11, color: T.muted, marginTop: 8, lineHeight: 1.45 }}>
        Todavía no cargaste la estructura en detalle. Podés poner el total a mano acá abajo, o cargar uno por uno para saber en qué se te va.
      </div>
    )}
  </div>);
}

/* ── ESTADO DE IVA ──
   Registro del IVA de las facturas que vendemos: cuánto nos deben y cuánto fuimos cobrando.
   Cada factura tiene un total de IVA y una lista de cobros. Saldo = total − cobrado. */
function IvaPanel({ data, save }) {
  const facturas = data.ivaFacturas || [];
  const [abrir, setAbrir] = useState(false);
  const [f, setF] = useState({ obra: "", cliente: "", nroFactura: "", fecha: hoyISO(), montoTotal: "", montoIva: "" });
  const [cobrandoId, setCobrandoId] = useState(null);
  const [cob, setCob] = useState({ monto: "", fecha: hoyISO() });
  const [subiendoId, setSubiendoId] = useState("");

  const setFacturas = (next) => save(logH({ ...data, ivaFacturas: next }, "Estado de IVA"));

  // subir el archivo de la factura (PDF o foto) y guardarlo en la factura
  async function subirArchivoFactura(id, e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setSubiendoId(id);
    try {
      const url = await subirArchivo(file);
      if (url) setFacturas(facturas.map(x => x.id === id ? { ...x, archivoUrl: url, archivoNombre: file.name, archivoTipo: file.type || "" } : x));
      else alert("No se pudo subir el archivo. Revisá la conexión.");
    } catch { alert("No se pudo subir el archivo."); }
    setSubiendoId("");
  }
  const quitarArchivo = (id) => { if (!window.confirm("¿Quitar el archivo adjunto?")) return; setFacturas(facturas.map(x => x.id === id ? { ...x, archivoUrl: "", archivoNombre: "", archivoTipo: "" } : x)); };

  // compat: facturas viejas guardaban el IVA en "total" y la descripción en "desc"
  const ivaDe = (fx) => num(fx.montoIva != null ? fx.montoIva : fx.total);
  const cobradoDe = (fx) => (fx.cobros || []).reduce((s, c) => s + num(c.monto), 0);
  const totalFacturas = facturas.reduce((s, fx) => s + num(fx.montoTotal), 0);   // informativo: suma de montos totales
  const totalIva = facturas.reduce((s, fx) => s + ivaDe(fx), 0);
  const totalCobrado = facturas.reduce((s, fx) => s + cobradoDe(fx), 0);
  const saldo = totalIva - totalCobrado;   // IVA es lo único que se cobra; el total de factura no

  const agregar = () => {
    if (numMoney(f.montoIva) <= 0) { alert("Poné el monto del IVA de la factura."); return; }
    setFacturas([...facturas, { id: uid() + Date.now(), obra: f.obra.trim(), cliente: f.cliente.trim(), nroFactura: f.nroFactura.trim(), fecha: f.fecha || hoyISO(), montoTotal: numMoney(f.montoTotal), montoIva: numMoney(f.montoIva), cobros: [], ts: Date.now() }]);
    setF({ obra: "", cliente: "", nroFactura: "", fecha: hoyISO(), montoTotal: "", montoIva: "" });
    setAbrir(false);
  };
  const borrarFactura = (id) => { const fx = facturas.find(x => x.id === id); if (!window.confirm(`¿Borrar la factura ${fx?.nroFactura || fx?.obra || ""}?`)) return; setFacturas(facturas.filter(x => x.id !== id)); };
  const agregarCobro = (id) => {
    if (numMoney(cob.monto) <= 0) return;
    setFacturas(facturas.map(x => x.id === id ? { ...x, cobros: [...(x.cobros || []), { id: uid(), monto: numMoney(cob.monto), fecha: cob.fecha || hoyISO() }] } : x));
    setCob({ monto: "", fecha: hoyISO() });
    setCobrandoId(null);
  };
  const borrarCobro = (fxId, cId) => setFacturas(facturas.map(x => x.id === fxId ? { ...x, cobros: (x.cobros || []).filter(c => c.id !== cId) } : x));

  return (<div style={{ padding: "14px 16px 40px" }}>
    {/* Resumen */}
    <div style={{ background: GEMA, color: "#fff", borderRadius: 18, padding: 20, marginBottom: 14, boxShadow: SHD, borderTop: `3px solid ${BRASS}` }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: BRASS, letterSpacing: "0.1em", textTransform: "uppercase" }}>IVA a cobrar</div>
      <div style={{ fontSize: 38, fontWeight: 800, margin: "6px 0 2px", color: saldo > 0 ? "#F2C879" : "#7DE0A6", fontVariantNumeric: "tabular-nums", letterSpacing: "-0.02em" }}>{money(saldo)}</div>
      <div style={{ fontSize: 11.5, color: "rgba(255,255,255,.65)", marginBottom: 4 }}>IVA de las facturas menos lo que fuiste cobrando de ese IVA.</div>
      <div style={{ marginTop: 13, paddingTop: 13, borderTop: "1px solid rgba(255,255,255,.14)", display: "flex", gap: 18 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 10, color: "rgba(255,255,255,.6)", textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.06em" }}>IVA total</div>
          <div style={{ fontSize: 19, fontWeight: 800, fontVariantNumeric: "tabular-nums", marginTop: 3 }}>{money(totalIva)}</div>
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 10, color: "rgba(255,255,255,.6)", textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.06em" }}>Cobrado</div>
          <div style={{ fontSize: 19, fontWeight: 800, fontVariantNumeric: "tabular-nums", marginTop: 3, color: "#7DE0A6" }}>{money(totalCobrado)}</div>
        </div>
      </div>
      {totalIva > 0 && <div style={{ marginTop: 12, height: 7, borderRadius: 5, overflow: "hidden", background: "rgba(255,255,255,.14)" }}>
        <div style={{ width: `${Math.max(0, Math.min(100, totalCobrado / totalIva * 100))}%`, height: "100%", background: "#7DE0A6" }} />
      </div>}
      {totalFacturas > 0 && <div style={{ fontSize: 10.5, color: "rgba(255,255,255,.5)", marginTop: 9 }}>Total facturado (no lo cobrás vos): <b style={{ color: "rgba(255,255,255,.75)" }}>{money(totalFacturas)}</b></div>}
      <div style={{ fontSize: 10, color: "rgba(255,255,255,.45)", marginTop: 8, lineHeight: 1.45, fontStyle: "italic" }}>Solo informativo. No se suma a ningún resultado — es capital extra de obras particulares (IVA de facturas).</div>
    </div>

    {/* Alta de factura */}
    {!abrir
      ? <button onClick={() => setAbrir(true)} style={{ width: "100%", background: T.navy, color: "#fff", border: `1px solid ${BRASS}`, borderRadius: 12, padding: "13px", fontSize: 13.5, fontWeight: 700, cursor: "pointer", marginBottom: 14 }}>＋ Nueva factura de IVA</button>
      : <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, padding: 16, marginBottom: 14, boxShadow: SHDsm }}>
        <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 10 }}>Nueva factura</div>
        <div style={{ display: "flex", gap: 8 }}>
          <div style={{ flex: 1 }}><Field label="Obra"><input value={f.obra} onChange={e => setF({ ...f, obra: e.target.value })} placeholder="Castores 475" style={inp} /></Field></div>
          <div style={{ flex: 1 }}><Field label="Cliente"><input value={f.cliente} onChange={e => setF({ ...f, cliente: e.target.value })} placeholder="Belfast CM" style={inp} /></Field></div>
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
          <div style={{ flex: 1 }}><Field label="N° de factura"><input value={f.nroFactura} onChange={e => setF({ ...f, nroFactura: e.target.value })} placeholder="A 0001-00001234" style={inp} /></Field></div>
          <div style={{ flex: 1 }}><Field label="Fecha"><input type="date" value={f.fecha} onChange={e => setF({ ...f, fecha: e.target.value })} style={inp} /></Field></div>
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
          <div style={{ flex: 1 }}><Field label="Monto total factura $"><input value={f.montoTotal} onChange={e => setF({ ...f, montoTotal: fmtMiles(e.target.value) })} inputMode="numeric" placeholder="0" style={inp} /></Field></div>
          <div style={{ flex: 1 }}><Field label="Monto IVA $"><input value={f.montoIva} onChange={e => setF({ ...f, montoIva: fmtMiles(e.target.value) })} inputMode="numeric" placeholder="0" style={inp} /></Field></div>
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <button onClick={() => { setAbrir(false); setF({ obra: "", cliente: "", nroFactura: "", fecha: hoyISO(), montoTotal: "", montoIva: "" }); }} style={{ flex: 1, background: "none", border: `1px solid ${T.border}`, color: T.sub, borderRadius: 10, padding: "11px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Cancelar</button>
          <button onClick={agregar} style={{ flex: 2, background: T.accent, color: "#fff", border: "none", borderRadius: 10, padding: "11px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Agregar factura</button>
        </div>
      </div>}

    {facturas.length === 0 && !abrir && <div style={{ textAlign: "center", color: T.muted, fontSize: 12.5, padding: "20px 10px", lineHeight: 1.6 }}>Todavía no cargaste facturas de IVA.<br />Cargá cada factura vendida con su total de IVA, y después registrá lo que vas cobrando.</div>}

    {/* Lista de facturas */}
    {facturas.map(fx => {
      const iva = ivaDe(fx);
      const total = num(fx.montoTotal);   // total de la factura — informativo, no lo cobra él
      const cobrado = cobradoDe(fx);
      const saldoFx = iva - cobrado;      // lo que falta cobrar del IVA de ESTA factura
      const pagada = saldoFx <= 0 && iva > 0;
      const titulo = [fx.nroFactura, fx.obra].filter(Boolean).join(" · ") || fx.desc || "Factura";
      return (<div key={fx.id} style={{ background: T.card, border: `1px solid ${pagada ? T.ok : T.border}`, borderRadius: 14, padding: 15, marginBottom: 10, boxShadow: SHDsm }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 800 }}>{titulo}</div>
            <div style={{ fontSize: 10.5, color: T.muted }}>{[fx.cliente, fmtISO(fx.fecha)].filter(Boolean).join(" · ")}{pagada ? " · cobrada 100%" : ""}</div>
          </div>
          <button onClick={() => borrarFactura(fx.id)} style={{ background: "none", border: "none", color: T.muted, fontSize: 14, cursor: "pointer", flexShrink: 0 }}>✕</button>
        </div>

        {total > 0 && <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, marginTop: 9, paddingBottom: 8, borderBottom: `1px solid ${T.border}` }}>
          <span style={{ color: T.muted }}>Total factura <span style={{ fontSize: 9.5 }}>(no lo cobrás vos)</span></span>
          <b style={{ fontVariantNumeric: "tabular-nums", color: T.sub }}>{money(total)}</b>
        </div>}

        <div style={{ display: "flex", gap: 10, marginTop: 11 }}>
          <div style={{ flex: 1 }}><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 700 }}>IVA factura</div><div style={{ fontSize: 15, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{money(iva)}</div></div>
          <div style={{ flex: 1 }}><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 700 }}>Cobrado</div><div style={{ fontSize: 15, fontWeight: 800, fontVariantNumeric: "tabular-nums", color: T.ok }}>{money(cobrado)}</div></div>
          <div style={{ flex: 1 }}><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 700 }}>Saldo IVA</div><div style={{ fontSize: 15, fontWeight: 800, fontVariantNumeric: "tabular-nums", color: saldoFx > 0 ? T.warn : T.ok }}>{money(saldoFx)}</div></div>
        </div>

        {iva > 0 && <div style={{ marginTop: 10, height: 6, borderRadius: 4, overflow: "hidden", background: T.bg }}>
          <div style={{ width: `${Math.max(0, Math.min(100, cobrado / iva * 100))}%`, height: "100%", background: pagada ? T.ok : T.accent }} />
        </div>}

        {/* archivo de la factura (PDF o foto) */}
        <div style={{ marginTop: 11 }}>
          {fx.archivoUrl
            ? <div style={{ display: "flex", alignItems: "center", gap: 8, background: T.bg, borderRadius: 9, padding: "9px 11px" }}>
                <span style={{ fontSize: 16, flexShrink: 0 }}>{(fx.archivoTipo || "").includes("pdf") ? "📄" : (fx.archivoTipo || "").startsWith("image") ? "🖼️" : "📎"}</span>
                <a href={fx.archivoUrl} target="_blank" rel="noreferrer" style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: 700, color: T.accent, textDecoration: "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fx.archivoNombre || "Ver factura"}</a>
                <button onClick={() => quitarArchivo(fx.id)} style={{ background: "none", border: "none", color: T.muted, fontSize: 13, cursor: "pointer", flexShrink: 0 }}>✕</button>
              </div>
            : <label style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, background: T.al, color: T.accent, border: `1px dashed ${T.border}`, borderRadius: 9, padding: "9px", fontSize: 12, fontWeight: 700, cursor: subiendoId === fx.id ? "default" : "pointer", opacity: subiendoId === fx.id ? 0.5 : 1 }}>
                {subiendoId === fx.id ? "Subiendo…" : "📎 Subir la factura (PDF o foto)"}
                <input type="file" accept="application/pdf,image/*" disabled={subiendoId === fx.id} onChange={e => subirArchivoFactura(fx.id, e)} style={{ display: "none" }} />
              </label>}
        </div>

        {/* cobros registrados */}
        {(fx.cobros || []).length > 0 && <div style={{ marginTop: 11 }}>
          {(fx.cobros || []).map(c => (<div key={c.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11.5, padding: "4px 0", borderTop: `1px solid ${T.border}` }}>
            <span style={{ color: T.sub }}>Cobro · {fmtISO(c.fecha)}</span>
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}><b style={{ color: T.ok }}>{money(num(c.monto))}</b><button onClick={() => borrarCobro(fx.id, c.id)} style={{ background: "none", border: "none", color: T.muted, fontSize: 12, cursor: "pointer" }}>✕</button></span>
          </div>))}
        </div>}

        {/* agregar cobro */}
        {cobrandoId === fx.id
          ? <div style={{ display: "flex", gap: 7, marginTop: 11, alignItems: "center" }}>
            <input value={cob.monto} onChange={e => setCob({ ...cob, monto: fmtMiles(e.target.value) })} inputMode="numeric" placeholder="Monto cobrado $" style={{ ...inpSm, flex: 1 }} />
            <input type="date" value={cob.fecha} onChange={e => setCob({ ...cob, fecha: e.target.value })} style={{ ...inpSm, width: 130 }} />
            <button onClick={() => agregarCobro(fx.id)} style={{ background: T.accent, color: "#fff", border: "none", borderRadius: 8, padding: "9px 13px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>OK</button>
          </div>
          : !pagada && <button onClick={() => { setCobrandoId(fx.id); setCob({ monto: "", fecha: hoyISO() }); }} style={{ marginTop: 11, background: T.al, color: T.accent, border: `1px solid ${T.border}`, borderRadius: 9, padding: "9px 14px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>＋ Registrar cobro</button>}
      </div>);
    })}
  </div>);
}

function DiferenciaCertPanel({ obras, certsDe, indices, mensual }) {
  // Por cada certificado: Cliente − Costo directo − Imprevistos − Sueldos(estructura) = Neta.
  // La ESTRUCTURA es un costo fijo por quincena: mensual ÷ 2 = cuota quincenal.
  // Modo "Último": muestra solo los certificados de la FECHA MÁS NUEVA (la última quincena cargada).
  // El Resumen general de abajo suma SIEMPRE todos los certificados.
  const [verHist, setVerHist] = useState(false);
  const nObrasAct = obras.filter(o => certsDe(o.id).length > 0).length || 1;
  const sueldosPorCert = (num(mensual) / 2) / nObrasAct;
  // fecha del certificado más nuevo entre todas las obras
  const maxFecha = obras.flatMap(o => certsDe(o.id).map(c => c.fecha)).filter(Boolean).reduce((m, f) => (f > m ? f : m), "");
  const calcFila = (c, o, cs) => {
    const r = calcCert(c, o, cs, indices);
    const cliente = r.ajustado, costoDir = r.costoDirPeriodo, imprev = r.imprevPeriodo, sueldos = sueldosPorCert;
    return { id: c.id, n: cs.findIndex(x => x.id === c.id) + 1, fecha: c.fecha, cliente, costoDir, imprev, sueldos, aGuardar: imprev + sueldos, neta: cliente - costoDir - imprev - sueldos };
  };
  const grupos = [];
  let TC = 0, TCd = 0, TImp = 0, TSue = 0;   // visible (cartel de arriba + tarjetas)
  let AC = 0, ACd = 0, AImp = 0, ASue = 0;   // TODOS los certificados (resumen general de abajo)
  obras.forEach(o => {
    const cs = certsDe(o.id); if (!cs.length) return;
    const total = cs.length;
    // acumulo TODOS para el resumen general (siempre, sin importar el modo)
    cs.forEach(c => { const f = calcFila(c, o, cs); AC += f.cliente; ACd += f.costoDir; AImp += f.imprev; ASue += f.sueldos; });
    // visibles: en "último" solo los de la fecha más nueva; en historial, todos
    const visibles = verHist ? cs : cs.filter(c => c.fecha === maxFecha);
    if (!visibles.length) return;   // en "último": esta obra no certificó en la última fecha → va al historial
    const filas = visibles.map(c => { const f = calcFila(c, o, cs); TC += f.cliente; TCd += f.costoDir; TImp += f.imprev; TSue += f.sueldos; return f; });
    grupos.push({ o, total, filas, sub: filas.reduce((a, f) => ({ cliente: a.cliente + f.cliente, costoDir: a.costoDir + f.costoDir, imprev: a.imprev + f.imprev, sueldos: a.sueldos + f.sueldos, aGuardar: a.aGuardar + f.aGuardar, neta: a.neta + f.neta }), { cliente: 0, costoDir: 0, imprev: 0, sueldos: 0, aGuardar: 0, neta: 0 }) });
  });
  const totGuardar = TImp + TSue;   // visible
  const totNeta = TC - TCd - TImp - TSue;
  const gGuardar = AImp + ASue;      // todos (resumen general)
  const gNeta = AC - ACd - AImp - ASue;
  const totalCertsTodos = obras.reduce((s, o) => s + certsDe(o.id).length, 0);
  const obrasConCert = obras.filter(o => certsDe(o.id).length > 0).length;
  const hayHistorial = totalCertsTodos > 1;

  if (grupos.length === 0) return <div style={{ padding: "40px 20px", textAlign: "center", color: T.muted, fontSize: 13 }}>Todavía no hay certificados emitidos.</div>;

  const Line = ({ label, value, color, strong, top }) => (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, padding: "3px 0", borderTop: top ? `1px solid ${T.border}` : "none", marginTop: top ? 4 : 0, paddingTop: top ? 6 : 3 }}>
      <span style={{ fontSize: strong ? 12.5 : 12, fontWeight: strong ? 800 : 500, color: strong ? T.text : T.muted }}>{label}</span>
      <b style={{ fontSize: strong ? 15 : 12.5, fontWeight: strong ? 800 : 700, color: color || T.text, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{money(value)}</b>
    </div>
  );
  const Row = ({ f }) => (
    <div style={{ padding: "10px 0", borderBottom: `1px solid ${T.border}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
        <span style={{ fontSize: 11.5, fontWeight: 800, color: T.navy }}>Certificado N° {f.n}</span>
        <span style={{ fontSize: 10.5, color: T.muted }}>{fmtISO(f.fecha)}</span>
      </div>
      <Line label="Cobré (cliente)" value={f.cliente} />
      <Line label="Costo de obra" value={f.costoDir} />
      <Line label="Gasté de estructura (sueldos)" value={f.sueldos} color={T.warn} />
      <Line label="Guardo de imprevistos" value={f.imprev} color={T.warn} />
      <Line label="Puedo guardar (neta)" value={f.neta} color={f.neta >= 0 ? "#16A34A" : "#EF4444"} strong top />
    </div>
  );

  return (<div>
    {/* headline: total a guardar = tu utilidad neta (lo que te queda para vos) */}
    <div style={{ background: GEMA, color: "#fff", borderRadius: 18, padding: 20, marginBottom: 14, boxShadow: SHD, borderTop: `3px solid ${BRASS}` }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: BRASS, letterSpacing: "0.1em", textTransform: "uppercase" }}>Total a guardar para vos</div>
      <div style={{ fontSize: 34, fontWeight: 800, margin: "6px 0 2px", color: totNeta >= 0 ? "#7DE0A6" : "#FCA5A5", fontVariantNumeric: "tabular-nums", letterSpacing: "-0.02em" }}>{money(totNeta)}</div>
      <div style={{ fontSize: 11.5, color: "rgba(255,255,255,.65)" }}>{verHist ? "Tu utilidad neta de todos los certificados: lo que te queda para vos, después de sacar costo, estructura e imprevistos." : `Utilidad neta de la última quincena (certificados del ${maxFecha ? fmtISO(maxFecha) : "—"}). Abajo, en el resumen general, está el acumulado de todo.`}</div>
      <div style={{ marginTop: 13, paddingTop: 13, borderTop: "1px solid rgba(255,255,255,.14)", display: "flex", gap: 14 }}>
        <div style={{ flex: 1 }}><div style={{ fontSize: 9.5, color: "rgba(255,255,255,.6)", textTransform: "uppercase", fontWeight: 700 }}>Sueldos (estructura)</div><div style={{ fontSize: 16, fontWeight: 800, fontVariantNumeric: "tabular-nums", marginTop: 2, color: "#F2C879" }}>{money(TSue)}</div></div>
        <div style={{ flex: 1 }}><div style={{ fontSize: 9.5, color: "rgba(255,255,255,.6)", textTransform: "uppercase", fontWeight: 700 }}>Imprevistos</div><div style={{ fontSize: 16, fontWeight: 800, fontVariantNumeric: "tabular-nums", marginTop: 2, color: "#F2C879" }}>{money(TImp)}</div></div>
        <div style={{ flex: 1 }}><div style={{ fontSize: 9.5, color: "rgba(255,255,255,.6)", textTransform: "uppercase", fontWeight: 700 }}>A reservar (los dos)</div><div style={{ fontSize: 16, fontWeight: 800, fontVariantNumeric: "tabular-nums", marginTop: 2 }}>{money(totGuardar)}</div></div>
      </div>
    </div>

    <div style={{ fontSize: 11.5, color: T.muted, lineHeight: 1.5, marginBottom: 8 }}>Por cada certificado ves qué <b>cobraste</b>, qué te salió de <b>costo de obra</b>, cuánto se va en <b style={{ color: T.warn }}>estructura (sueldos)</b> e <b style={{ color: T.warn }}>imprevistos</b>, y abajo la <b style={{ color: "#16A34A" }}>neta</b>: lo que guardás para vos sin poner en riesgo nada.</div>
    <div style={{ background: T.al, border: `1px solid ${T.border}`, borderRadius: 10, padding: "9px 12px", marginBottom: 12, fontSize: 11.5, color: T.text, lineHeight: 1.5 }}>
      <b>Estructura por certificado:</b> {money(num(mensual))} por mes ÷ 2 (quincena) ÷ {nObrasAct} obra{nObrasAct !== 1 ? "s" : ""} activa{nObrasAct !== 1 ? "s" : ""} = <b style={{ color: T.warn }}>{money(sueldosPorCert)}</b> fijo por cada certificado. No depende del avance.
    </div>

    {/* toggle: último certificado / historial completo */}
    {hayHistorial && <div style={{ display: "flex", gap: 6, background: T.card, borderRadius: 10, padding: 4, marginBottom: 12, boxShadow: SHDsm }}>
      {[[false, "Último certificado"], [true, "Historial completo"]].map(([v, l]) => (
        <button key={l} onClick={() => setVerHist(v)} style={{ flex: 1, background: verHist === v ? T.navy : "transparent", color: verHist === v ? "#fff" : T.sub, border: "none", borderRadius: 8, padding: "9px 4px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>{l}</button>
      ))}
    </div>}

    {grupos.map(g => (<div key={g.o.id} style={{ background: T.card, borderRadius: 14, padding: "13px 15px", marginBottom: 11, boxShadow: SHDsm }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
        <span style={{ fontSize: 13.5, fontWeight: 800, color: T.navy }}>{g.o.nombre}</span>
        <span style={{ fontSize: 10.5, fontWeight: 700, color: T.muted }}>{verHist ? `${g.total} certificado${g.total !== 1 ? "s" : ""}` : `Último · N° ${g.filas[g.filas.length - 1].n} de ${g.total}`}</span>
      </div>
      {g.filas.map(f => <Row key={f.id} f={f} />)}
      {/* subtotal obra: solo tiene sentido en historial (varios certificados) */}
      {verHist && g.filas.length > 1 && <div style={{ marginTop: 9, paddingTop: 9, borderTop: `2px solid ${T.navy}` }}>
        <div style={{ fontSize: 12.5, fontWeight: 800, color: T.text, marginBottom: 3 }}>Subtotal · {g.filas.length} cert.</div>
        <Line label="Cobré (cliente)" value={g.sub.cliente} />
        <Line label="Costo de obra" value={g.sub.costoDir} />
        <Line label="Gasté de estructura (sueldos)" value={g.sub.sueldos} color={T.warn} />
        <Line label="Guardo de imprevistos" value={g.sub.imprev} color={T.warn} />
        <Line label="Puedo guardar (neta)" value={g.sub.neta} color={g.sub.neta >= 0 ? "#16A34A" : "#EF4444"} strong top />
      </div>}
    </div>))}

    {/* ── RESUMEN GENERAL: sigue el modo — en "Último" suma los últimos, en "Historial" suma todos ── */}
    <div style={{ background: GEMA, color: "#fff", borderRadius: 18, padding: 20, marginTop: 4, boxShadow: SHD, borderTop: `3px solid ${BRASS}` }}>
      <div style={{ fontSize: 11, fontWeight: 800, color: BRASS, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 3 }}>{verHist ? "Resumen general · acumulado de todo" : "Resumen general · última quincena"}</div>
      <div style={{ fontSize: 11, color: "rgba(255,255,255,.55)", marginBottom: 10 }}>{verHist ? `Sumando los ${totalCertsTodos} certificados de ${obrasConCert} obra${obrasConCert !== 1 ? "s" : ""} (todo el historial).` : `Solo los certificados de la última fecha (${maxFecha ? fmtISO(maxFecha) : "—"}), sumando ${grupos.reduce((s, g) => s + g.filas.length, 0)} obra${grupos.reduce((s, g) => s + g.filas.length, 0) !== 1 ? "s" : ""}.`}</div>
      {[
        ["Me entró (cobré a cliente)", verHist ? AC : TC, "rgba(255,255,255,.95)", false],
        ["Tengo que pagar de costo de obra", verHist ? ACd : TCd, "rgba(255,255,255,.95)", false],
        ["Guardar para estructura (sueldos)", verHist ? ASue : TSue, "#F2C879", false],
        ["Guardar para imprevistos", verHist ? AImp : TImp, "#F2C879", false],
        ["Utilidad neta a guardar (libre)", verHist ? gNeta : totNeta, (verHist ? gNeta : totNeta) >= 0 ? "#7DE0A6" : "#FCA5A5", true],
      ].map(([lbl, val, col, strong], i) => (
        <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, padding: strong ? "9px 0 0" : "5px 0", marginTop: strong ? 6 : 0, borderTop: strong ? "1px solid rgba(255,255,255,.18)" : "none" }}>
          <span style={{ fontSize: strong ? 13 : 12, fontWeight: strong ? 800 : 600, color: strong ? "#fff" : "rgba(255,255,255,.75)" }}>{lbl}</span>
          <b style={{ fontSize: strong ? 22 : 14.5, fontWeight: 800, color: col, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", letterSpacing: strong ? "-0.02em" : "0" }}>{money(val)}</b>
        </div>
      ))}
      <div style={{ marginTop: 12, paddingTop: 11, borderTop: "1px solid rgba(255,255,255,.14)", display: "flex", gap: 12 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 9.5, color: "rgba(255,255,255,.6)", textTransform: "uppercase", fontWeight: 700 }}>Total a guardar</div>
          <div style={{ fontSize: 16, fontWeight: 800, marginTop: 2, fontVariantNumeric: "tabular-nums", color: "#F2C879" }}>{money(verHist ? gGuardar : totGuardar)}</div>
          <div style={{ fontSize: 9.5, color: "rgba(255,255,255,.45)", marginTop: 1 }}>estructura + imprevistos</div>
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 9.5, color: "rgba(255,255,255,.6)", textTransform: "uppercase", fontWeight: 700 }}>Margen neto</div>
          <div style={{ fontSize: 16, fontWeight: 800, marginTop: 2, fontVariantNumeric: "tabular-nums" }}>{(verHist ? AC : TC) > 0 ? ((verHist ? gNeta : totNeta) / (verHist ? AC : TC) * 100).toFixed(1) : "0"}%</div>
          <div style={{ fontSize: 9.5, color: "rgba(255,255,255,.45)", marginTop: 1 }}>neta sobre lo cobrado</div>
        </div>
      </div>
    </div>
  </div>);
}

function ResultadoTab({ obras, certs, certsDe, indices, data, save }) {
  const [pin, setPin] = useState(""); const [ok, setOk] = useState(() => { try { return sessionStorage.getItem("finanzas_unlocked") === "1"; } catch { return false; } }); const [subtab, setSubtab] = useState("cliente");
  const desbloquear = () => { setOk(true); try { sessionStorage.setItem("finanzas_unlocked", "1"); } catch { } };
  const [estimPct, setEstimPct] = useState("");
  const [ipcInput, setIpcInput] = useState(data.config?.ipcProyManual != null ? String(data.config.ipcProyManual) : "");
  useEffect(() => { setIpcInput(data.config?.ipcProyManual != null ? String(data.config.ipcProyManual) : ""); }, [data.config?.ipcProyManual]);
  const PIN = (() => { try { return localStorage.getItem("finanzas_pin") || "1234"; } catch { return "1234"; } })();
  if (!ok) return (<div style={{ padding: "40px 24px", textAlign: "center" }}>
    <div style={{ fontSize: 40, marginBottom: 10 }}>🔒</div><div style={{ fontSize: 15, fontWeight: 800, marginBottom: 4 }}>Resultado — privado</div>
    <div style={{ fontSize: 12.5, color: T.sub, marginBottom: 18 }}>Solo para vos. Ingresá tu clave.</div>
    <input value={pin} onChange={e => setPin(e.target.value)} type="password" inputMode="numeric" placeholder="Clave" style={{ ...inp, maxWidth: 200, margin: "0 auto", textAlign: "center", letterSpacing: 4 }} onKeyDown={e => { if (e.key === "Enter") { if (pin === PIN) desbloquear(); else alert("Clave incorrecta."); } }} />
    <button onClick={() => { if (pin === PIN) desbloquear(); else alert("Clave incorrecta."); }} style={{ display: "block", margin: "12px auto 0", background: T.accent, color: "#fff", border: "none", borderRadius: 9, padding: "11px 26px", fontWeight: 700, cursor: "pointer" }}>Entrar</button>
    <div style={{ fontSize: 10.5, color: T.muted, marginTop: 14 }}>Clave por defecto: 1234</div>
  </div>);

  const est = data.estructura || {};
  // La estructura ahora se carga en detalle: quién cobra, cuánto y por qué concepto.
  // Si hay planilla cargada, el mensual sale de la SUMA. Si no, se sigue usando el
  // número suelto de siempre (para no romper lo que ya tenías cargado).
  const itemsEst = (est.items || []).filter(x => x && x.activo !== false);
  const totalItems = itemsEst.reduce((a, x) => a + num(x.monto), 0);
  const hayPlanilla = (est.items || []).length > 0;
  const mensual = hayPlanilla ? totalItems : num(est.mensual);
  const nObras = num(est.nObras);
  const cuota = nObras > 0 ? mensual / nObras : 0; // costo fijo por obra por MES
  const cuotaQ = cuota / 2; // por quincena (cada certificado)
  const setEst = (k, v) => save({ ...data, estructura: { ...(data.estructura || {}), [k]: v } });

  let totFact = 0, totCobro = 0, totCostoDir = 0, totImpuestos = 0, totUtil = 0, totFijo = 0, totImprev = 0, provisCount = 0, provisMonto = 0, totBruto = 0, totCobroBruto = 0; const porObra = {}; const provisMeses = new Set();
  // Se arranca creando la entrada de las obras que YA TIENEN GASTOS cargados aunque
  // todavía no tengan certificados — así esos gastos no quedan afuera del cálculo
  // (antes, una obra sin certs no aparecía en Resultados y sus gastos se perdían).
  const obrasConGastoSinCert = new Set((data.gastos || []).map(g => g.obraId).filter(Boolean));
  (obras || []).forEach(o => { if (obrasConGastoSinCert.has(o.id)) porObra[o.id] = { nombre: o.nombre, fact: 0, cobro: 0, costoDir: 0, impuestos: 0, imprev: 0, util: 0, nCert: 0, gastos: 0, imprevAcum: 0, imprevUsado: 0, anticipo: anticipoDe(o), amort: 0, presupCli: presupCliente(o), presupCos: presupCosto(o) }; });
  certs.forEach(c => { const o = obras.find(x => x.id === c.obraId); if (!o) return; const r = calcCert(c, o, certsDe(c.obraId), indices); const imp = r.extraMontoPeriodo + r.extraPctPeriodo; totFact += r.ajustado; totCobro += r.neto; totBruto += r.bruto; totCobroBruto += (r.bruto - r.amort); totCostoDir += r.costoDirPeriodo; totImpuestos += imp; totImprev += r.imprevPeriodo; totUtil += (r.ajustado - r.costoDirPeriodo); if (r.provisorio) { provisCount++; provisMonto += r.ajustado; provisMeses.add(mesDe(c.fecha)); } if (!porObra[o.id]) porObra[o.id] = { nombre: o.nombre, fact: 0, cobro: 0, costoDir: 0, impuestos: 0, imprev: 0, util: 0, nCert: 0, gastos: 0, imprevAcum: 0, imprevUsado: 0, anticipo: anticipoDe(o), amort: 0, presupCli: presupCliente(o), presupCos: presupCosto(o), bruto: 0 }; const p = porObra[o.id]; p.fact += r.ajustado; p.cobro += r.neto; p.costoDir += r.costoDirPeriodo; p.impuestos += imp; p.imprev += r.imprevPeriodo; p.util += (r.ajustado - r.costoDirPeriodo); p.nCert += 1; p.imprevAcum += r.imprevPeriodo; p.amort += r.amort; p.bruto = (p.bruto || 0) + r.bruto; });
  const gastosArr = data.gastos || []; let totGastos = 0, usadoImprev = 0; const imprevPorCat = {};
  gastosArr.forEach(g => { if (esImprev(g.cat)) { const mm = num(g.monto); usadoImprev += mm; imprevPorCat[g.cat] = (imprevPorCat[g.cat] || 0) + mm; if (g.obraId && porObra[g.obraId]) porObra[g.obraId].imprevUsado += mm; return; } totGastos += num(g.monto); if (g.obraId && porObra[g.obraId]) porObra[g.obraId].gastos += num(g.monto); });
  const saldoImprev = totImprev - usadoImprev;
  const gastosPorCat = {}; gastosArr.forEach(g => { if (esImprev(g.cat)) return; gastosPorCat[g.cat || "Otro"] = (gastosPorCat[g.cat || "Otro"] || 0) + num(g.monto); });
  Object.values(porObra).forEach(p => { p.fijo = cuotaQ * p.nCert; totFijo += p.fijo; p.costo = p.costoDir; p.res = p.util - p.impuestos - p.imprev - p.fijo - p.gastos; p.restoCobrar = Math.max(0, p.presupCli - p.cobro); p.restoPagar = Math.max(0, p.presupCos - p.costoDir); });

  // Obras marcadas como "histórico" (sin certificado): cobrado y ajuste salen solos de Caja/IPC.
  let totHistAjuste = 0;
  obras.forEach(o => {
    if (!o.esHistorico) return;                        // solo obras que vos marcaste como histórico
    const calc = ajusteInflacionSaldo(o, data.movimientos, data.cacMensual, obras);
    const hc = calc.cobrado, ha = calc.ajuste, hp = num(o.histPagado);
    const fact = hc + ha;             // facturado real = cobrado + ajuste
    totFact += fact; totCobro += fact; totCostoDir += hp; totUtil += (fact - hp); totHistAjuste += ha;
    if (!porObra[o.id]) porObra[o.id] = { nombre: o.nombre, fact: 0, cobro: 0, costoDir: 0, impuestos: 0, imprev: 0, util: 0, nCert: 0, gastos: 0, imprevAcum: 0, imprevUsado: 0, anticipo: anticipoDe(o), amort: 0, presupCli: presupCliente(o), presupCos: presupCosto(o), fijo: 0, costo: 0, res: 0, restoCobrar: 0, restoPagar: 0 };
    const p = porObra[o.id];
    p.fact += fact; p.cobro += fact; p.costoDir += hp; p.costo += hp; p.util += (fact - hp); p.res += (fact - hp); p.histAjuste = ha; p.esHist = true;
  });
  const totCosto = totCostoDir;

  // Cobrado/pagado real por obra — igual para TODAS las obras, tengan certificados,
  // estén en modo histórico, o solo tengan movimientos sueltos en Caja. Esto reemplaza
  // a totUtil (que antes solo miraba certificados+histórico) para que "Resultado
  // operativo" y "Cuánto deja cada obra" siempre den el mismo número.
  const movsResGlobal = data.movimientos || [];
  const filasPorObra = obras.map(o => {
    const p = porObra[o.id] || {};
    let cobrado = (p.nCert ? p.bruto : p.fact) || 0;  // certificados: bruto SIN ajuste por IPC
    let pagado = p.costoDir || 0;     // costo de obra
    let debug = "";
    if (!p.nCert) {
      const calc = ajusteInflacionSaldo(o, data.movimientos, data.cacMensual, obras);
      if (!calc.sinDatos) {
        cobrado = calc.cobrado;
        pagado = o.esHistorico ? num(o.histPagado) : 0;
        debug = `histórico · ${calc.meses} mes(es)`;
      }
      if (calc.sinDatos || !o.esHistorico) {
        const movsObra = movsResGlobal.filter(m => m.obraId === o.id);
        const cobradoDirecto = movsObra.filter(m => m.tipo === "cobro").reduce((s, m) => s + num(m.monto), 0);
        const pagadoDirecto = movsObra.filter(m => m.tipo === "pago").reduce((s, m) => s + num(m.monto), 0);
        if (calc.sinDatos) { cobrado = cobradoDirecto; pagado = pagadoDirecto; debug = `id:${String(o.id).slice(-6)} · movs:${movsObra.length}`; }
      }
    } else {
      debug = `${p.nCert} cert.`;
    }
    return { nombre: o.nombre, presup: presupCliente(o), cobrado, pagado, util: cobrado - pagado, debug };
  });
  const totBrutoTodo = filasPorObra.reduce((s, f) => s + f.cobrado, 0);
  const totCostoTodo = filasPorObra.reduce((s, f) => s + f.pagado, 0);
  totUtil = totBrutoTodo - totCostoTodo;
  const totRes = totUtil - totImpuestos - totImprev - totFijo - totGastos;
  const movs = data.movimientos || [];
  const cobroReal = movs.filter(m => m.tipo === "cobro").reduce((s, m) => s + num(m.monto), 0);
  const pagoReal = movs.filter(m => m.tipo === "pago").reduce((s, m) => s + num(m.monto), 0);
  const saldoCaja = cobroReal - pagoReal - totGastos;
  const arr = Object.values(porObra);
  const totPresupCli = arr.reduce((s, p) => s + p.presupCli, 0);
  const totRestoCobrar = arr.reduce((s, p) => s + p.restoCobrar, 0);
  const totRestoPagar = arr.reduce((s, p) => s + p.restoPagar, 0);
  const avanceGen = totPresupCli > 0 ? totFact / totPresupCli * 100 : 0;
  const margenGen = totFact > 0 ? totRes / totFact * 100 : 0;
  const fijoPctUtil = totUtil > 0 ? totFijo / totUtil * 100 : 0;
  // Proyección de utilidad esperada según plazo de obra
  const proy = {};
  obras.forEach(o => { const pm = num(o.plazoMeses); if (pm <= 0) return; const utilTot = presupCliente(o) - presupCosto(o); const utilMes = utilTot / pm; const b = (o.inicio || hoyISO()).slice(0, 7).split("-").map(Number); for (let i = 0; i < pm; i++) { const d = new Date(b[0], b[1] - 1 + i, 1); const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; proy[key] = (proy[key] || 0) + utilMes - cuota; } });
  const proyMeses = Object.keys(proy).sort();
  const utilEsperadaNeta = proyMeses.reduce((s, k) => s + proy[k], 0);
  const utilMensualProm = proyMeses.length ? utilEsperadaNeta / proyMeses.length : 0;
  const hayPlazo = obras.some(o => num(o.plazoMeses) > 0);
  const totalQuincenas = obras.reduce((s, o) => s + quincenasObra(o), 0);
  const utilPorQuincena = totalQuincenas > 0 ? utilEsperadaNeta / totalQuincenas : 0;
  const nCertsTot = arr.reduce((s, p) => s + p.nCert, 0);
  const promCobro = nCertsTot > 0 ? totCobro / nCertsTot : 0;
  const promPago = nCertsTot > 0 ? totCosto / nCertsTot : 0;

  // ── UTILIDAD ESPERADA DE TODAS LAS OBRAS DE CLIENTE ──
  // Lo que le cobrás (m² × precio cliente) menos lo que te cuesta (m² × costo/m²),
  // sumado en TODAS las obras cargadas. Es la utilidad del contrato completo, no la
  // de lo ya certificado: por eso no depende de cuánto avanzó la obra.
  // A esto se le suma una PROYECCIÓN del ajuste por inflación que todavía falta cobrar:
  // se toma el IPC promedio de los últimos meses cargados y se aplica, compuesto, sobre
  // el saldo pendiente de cada obra, por los meses de plazo que le quedan. El costo NO se
  // proyecta con inflación porque los subcontratistas están a precio cerrado, sin ajuste.
  const cac = indices || {};
  const mesesCacCargados = Object.keys(cac).filter(m => cac[m] != null && String(cac[m]).trim() !== "").sort();
  const ipcAuto = mesesCacCargados.length ? mesesCacCargados.slice(-8).reduce((s, m) => s + num(cac[m]), 0) / Math.min(8, mesesCacCargados.length) / 100 : 0;
  const ipcManualStr = data.config?.ipcProyManual;
  const usaManual = ipcManualStr != null && String(ipcManualStr).trim() !== "";
  const ipcProm = usaManual ? num(String(ipcManualStr).replace(",", ".")) / 100 : ipcAuto;
  const guardarIpcManual = (v) => save({ ...data, config: { ...(data.config || {}), ipcProyManual: v } });
  const hoyMesG = mesDe(hoyISO());
  const mesesEntre = (m1, m2) => { const [y1, mo1] = m1.split("-").map(Number), [y2, mo2] = m2.split("-").map(Number); return (y2 - y1) * 12 + (mo2 - mo1); };
  let totalAjusteProyectado = 0;
  obras.forEach(o => {
    const pm = num(o.plazoMeses);
    if (pm <= 0) return;
    const mesIni = mesDe(o.inicio || hoyISO());
    const mesesTranscurridos = Math.max(0, mesesEntre(mesIni, hoyMesG));
    const mesesRestantes = Math.max(0, pm - mesesTranscurridos);
    if (mesesRestantes <= 0) return;
    const cs = certsDe(o.id); const ult = cs[cs.length - 1];
    const yaCert = ult ? clienteAcumDe(ult.cantidades, o) : 0;
    const saldoPend = Math.max(0, presupCliente(o) - yaCert);
    totalAjusteProyectado += saldoPend * (Math.pow(1 + ipcProm, mesesRestantes) - 1);
  });
  const ventaEsperada = obras.reduce((s, o) => s + presupCliente(o), 0) + totalAjusteProyectado;
  const costoEsperado = obras.reduce((s, o) => s + presupCosto(o), 0);
  const utilEsperada = ventaEsperada - costoEsperado;   // BRUTA: todavía no pagó la estructura

  // Lo que YA ganamos: la utilidad contenida en lo certificado hasta hoy.
  // De cada obra tomo su último certificado (que trae el avance acumulado) y calculo
  // lo certificado al cliente menos su costo. Eso ya está ganado; el resto falta ganarlo.
  const utilGanada = obras.reduce((s, o) => {
    const cs = certsDe(o.id);
    const ult = cs[cs.length - 1];
    if (!ult) return s;
    return s + (clienteAcumDe(ult.cantidades, o) - costoAcumDe(ult.cantidades, o));
  }, 0);
  const utilRestante = utilEsperada - utilGanada;   // lo que falta ganar
  const pctGanado = utilEsperada > 0 ? utilGanada / utilEsperada * 100 : 0;
  const hayCerts = obras.some(o => certsDe(o.id).length > 0);
  const margenEsperado = ventaEsperada > 0 ? utilEsperada / ventaEsperada * 100 : 0;

  // ── DE LA BRUTA A LA NETA ──
  // La estructura (oficina, sueldos fijos) se le imputa a cada obra por mes de plazo:
  // cuota = costo mensual de estructura / cantidad de obras simultáneas.
  // Una obra que dura 10 meses se come 10 cuotas.
  const estructuraTotal = obras.reduce((s, o) => {
    const pm = num(o.plazoMeses);
    return pm > 0 ? s + cuota * pm : s;
  }, 0);
  const utilNeta = utilEsperada - estructuraTotal;
  const margenNeto = ventaEsperada > 0 ? utilNeta / ventaEsperada * 100 : 0;

  // Las 4 líneas del cuadro principal:
  //   1) bruta esperada = utilEsperada
  //   2) neta esperada  = utilNeta (bruta − estructura)
  //   3) utilidad a cobrar = lo que falta ganar de la neta = neta − lo ya realizado
  //   4) resultado operativo = totRes (lo ya realizado con los certificados de hoy)
  const resultadoOperativo = totRes;
  const utilidadACobrar = utilNeta - resultadoOperativo;

  // obras sin plazo cargado: no se les puede imputar estructura ni entran en la proyección mensual
  const sinPlazo = obras.filter(o => num(o.plazoMeses) <= 0);
  const utilSinPlazo = sinPlazo.reduce((s, o) => s + (presupCliente(o) - presupCosto(o)), 0);

  // los metros que vamos a construir, sumando todas las obras
  const m2Totales = obras.reduce((s, o) => s + num(o.m2), 0);
  // lo que deja cada metro cuadrado — bruto y neto
  const utilPorM2 = m2Totales > 0 ? utilEsperada / m2Totales : 0;
  const netaPorM2 = m2Totales > 0 ? utilNeta / m2Totales : 0;
  // obras a las que les falta el precio o el costo: distorsionan el número
  const obrasIncompletas = obras.filter(o => num(o.m2) <= 0 || num(o.precioCliente) <= 0 || num(o.costoM2) <= 0).length;

  return (<div style={{ padding: "14px 16px 40px" }}>
    <div style={{ background: T.card, borderRadius: 12, padding: 4, marginBottom: 14, boxShadow: SHDsm }}>
      {[[["general", "General"], ["cliente", "Cliente"], ["particulares", "Particul."], ["diferencia", "Dif. cert."]], [["iva", "IVA"], ["sociedad", "Sociedad"]]].map((fila, fi) => (
        <div key={fi} style={{ display: "flex", gap: 3, marginTop: fi === 0 ? 0 : 3 }}>
          {fila.map(([k, l]) => <button key={k} onClick={() => setSubtab(k)} style={{ flex: 1, background: subtab === k ? T.navy : "transparent", color: subtab === k ? "#fff" : T.sub, border: "none", borderRadius: 8, padding: "9px 2px", fontSize: 11.5, fontWeight: 700, cursor: "pointer", letterSpacing: "-0.02em" }}>{l}</button>)}
        </div>
      ))}
    </div>
    {subtab === "cliente" && <>
    {/* ── UTILIDAD ESPERADA — el número que más se mira ── */}
    {obras.length > 0 && (() => {
      return (<div style={{ background: GEMA, color: "#fff", borderRadius: 18, padding: 22, marginBottom: 14, boxShadow: SHD, borderTop: `3px solid ${BRASS}` }}>

        {/* ── LAS 4 LÍNEAS DEL RESULTADO ── */}
        {(() => {
          const filas = [
            { n: 1, lbl: "Utilidad bruta esperada", val: utilEsperada, sub: ventaEsperada > 0 ? `Margen ${margenEsperado.toFixed(1)}%` : "", desc: `Lo que le cobrás menos lo que te cuesta. Incluye ${money(totalAjusteProyectado)} de inflación proyectada (IPC ${(ipcProm * 100).toFixed(1)}%/mes ${usaManual ? "puesto a mano" : "promedio automático de los últimos meses cargados"}, sobre el saldo pendiente de cada obra, según meses de plazo que le quedan). El costo no se proyecta: los subcontratistas están a precio cerrado. Todavía no pagó la estructura.`, col: utilEsperada >= 0 ? "#7DE0A6" : "#FCA5A5", big: true },
            { n: 2, lbl: "Utilidad neta esperada", val: utilNeta, sub: ventaEsperada > 0 ? `Margen ${margenNeto.toFixed(1)}%` : "", desc: "La bruta menos el costo fijo de estructura. Es lo que esperás quedarte.", col: utilNeta >= 0 ? "#7DE0A6" : "#FCA5A5", resta: "Costo fijo de estructura" },
            { n: 3, lbl: "Utilidad a cobrar", val: utilidadACobrar, sub: "", desc: "Lo que todavía falta ganar de la neta. Lo cobrado ya es tuyo; esto es lo que queda por delante.", col: "#F2C879", resta: "Resultado operativo · lo que ya realizaste (ver 4)" },
            { n: 4, lbl: "Resultado operativo", val: resultadoOperativo, sub: hayCerts ? "" : "Sin certificados todavía", desc: "Lo que ya realizaste con los certificados emitidos, descontado todo (costos, impuestos, imprevistos y estructura).", col: resultadoOperativo >= 0 ? "rgba(255,255,255,.92)" : "#FCA5A5", noBorder: true },
          ];
          return filas.map((f, i) => {
            const prev = filas[i - 1];
            const restaMonto = f.resta && prev ? prev.val - f.val : null;
            return (<div key={f.n}>
              {/* conector: cuánto se le restó a la línea de arriba para llegar a esta */}
              {f.resta && restaMonto !== null && (
                <div style={{ display: "flex", alignItems: "center", gap: 7, margin: "11px 0 3px", paddingLeft: 2 }}>
                  <span style={{ fontSize: 13, fontWeight: 800, color: "#FCA5A5", flexShrink: 0 }}>−</span>
                  <span style={{ fontSize: 13.5, fontWeight: 800, color: "#FCA5A5", fontVariantNumeric: "tabular-nums" }}>{money(restaMonto)}</span>
                  <span style={{ fontSize: 10.5, color: "rgba(255,255,255,.55)", lineHeight: 1.3 }}>{f.resta}</span>
                </div>
              )}
              <div style={{ paddingTop: i === 0 ? 0 : 10, marginTop: i === 0 ? 0 : (f.resta ? 4 : 13), borderTop: i === 0 || f.resta ? "none" : "1px solid rgba(255,255,255,.14)" }}>
                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
                  <div style={{ fontSize: f.big ? 11 : 10.5, fontWeight: 700, color: BRASS, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                    <span style={{ color: "rgba(255,255,255,.4)", marginRight: 6 }}>{f.n}</span>{f.lbl}
                  </div>
                  {f.sub && <div style={{ fontSize: 11.5, fontWeight: 700, color: "rgba(255,255,255,.7)", flexShrink: 0 }}>{f.sub}</div>}
                </div>
                <div style={{ fontSize: f.big ? 40 : 27, fontWeight: 800, margin: "5px 0 2px", color: f.col, fontVariantNumeric: "tabular-nums", lineHeight: 1.05, letterSpacing: "-0.02em" }}>{money(f.val)}</div>
                <div style={{ fontSize: 10.5, color: "rgba(255,255,255,.55)", lineHeight: 1.45 }}>{f.desc}</div>
              </div>
            </div>);
          });
        })()}

        <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid rgba(255,255,255,.14)" }}>
          <div style={{ fontSize: 10, color: "rgba(255,255,255,.6)", textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.06em", marginBottom: 6 }}>% IPC mensual proyectado (línea 1)</div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input value={ipcInput} onChange={e => setIpcInput(e.target.value)} onBlur={e => guardarIpcManual(e.target.value)} inputMode="decimal" placeholder={`auto: ${(ipcAuto * 100).toFixed(1)}`}
              style={{ width: 90, background: "rgba(255,255,255,.08)", border: "1px solid rgba(255,255,255,.25)", borderRadius: 8, padding: "9px 8px", fontSize: 14, color: "#fff", textAlign: "center" }} />
            <span style={{ fontSize: 12, color: "rgba(255,255,255,.7)" }}>% por mes</span>
            {usaManual && <button onClick={() => { setIpcInput(""); guardarIpcManual(""); }} style={{ marginLeft: "auto", background: "none", border: "1px solid rgba(255,255,255,.3)", color: "rgba(255,255,255,.75)", borderRadius: 8, padding: "8px 11px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Volver a automático</button>}
          </div>
          <div style={{ fontSize: 10, color: "rgba(255,255,255,.5)", marginTop: 6, lineHeight: 1.4 }}>Vacío = automático (promedio de los últimos meses cargados en Precios, hoy {(ipcAuto * 100).toFixed(1)}%). Poné 0 para ver la utilidad SIN inflación proyectada (el valor real de contrato). Poné cualquier otro número para probar escenarios sin tener que cargar meses en Precios.</div>
        </div>

        <div style={{ marginTop: 16, paddingTop: 13, borderTop: "1px solid rgba(255,255,255,.14)", display: "flex", gap: 18 }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 10, color: "rgba(255,255,255,.6)", textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.06em" }}>Le cobrás</div>
            <div style={{ fontSize: 21, fontWeight: 800, fontVariantNumeric: "tabular-nums", marginTop: 3 }}>{money(ventaEsperada)}</div>
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 10, color: "rgba(255,255,255,.6)", textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.06em" }}>Te cuesta</div>
            <div style={{ fontSize: 21, fontWeight: 800, fontVariantNumeric: "tabular-nums", marginTop: 3, color: "rgba(255,255,255,.85)" }}>{money(costoEsperado)}</div>
          </div>
        </div>

        {/* Los metros a construir, y lo que deja cada uno (bruto) */}
        <div style={{ marginTop: 13, paddingTop: 13, borderTop: "1px solid rgba(255,255,255,.14)", display: "flex", gap: 18 }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 10, color: "rgba(255,255,255,.6)", textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.06em" }}>m² a construir</div>
            <div style={{ fontSize: 21, fontWeight: 800, fontVariantNumeric: "tabular-nums", marginTop: 3 }}>
              {m2Totales.toLocaleString("es-AR")} <span style={{ fontSize: 13, fontWeight: 700, color: "rgba(255,255,255,.65)" }}>m²</span>
            </div>
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 10, color: "rgba(255,255,255,.6)", textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.06em" }}>Bruta por m²</div>
            <div style={{ fontSize: 21, fontWeight: 800, fontVariantNumeric: "tabular-nums", marginTop: 3, color: utilPorM2 >= 0 ? "#7DE0A6" : "#FCA5A5" }}>
              {money(utilPorM2)}<span style={{ fontSize: 13, fontWeight: 700, color: "rgba(255,255,255,.65)" }}>/m²</span>
            </div>
          </div>
        </div>

        {/* Avisos que hacen falta para leer bien los números de arriba */}
        {estructuraTotal <= 0 && (
          <div style={{ fontSize: 10.5, color: "#FCD34D", marginTop: 12, lineHeight: 1.45 }}>
            No cargaste el costo de estructura, así que la neta es igual a la bruta. Cargalo en “Estructura” (más abajo) para ver lo que te queda de verdad.
          </div>
        )}
        {sinPlazo.length > 0 && (
          <div style={{ fontSize: 10.5, color: "#FCD34D", marginTop: 9, lineHeight: 1.45 }}>
            {sinPlazo.length} obra{sinPlazo.length === 1 ? "" : "s"} sin plazo cargado ({money(utilSinPlazo)} de utilidad): no se le{sinPlazo.length === 1 ? "" : "s"} puede imputar estructura, y no entra{sinPlazo.length === 1 ? "" : "n"} en la proyección mensual.
          </div>
        )}

        {obrasIncompletas > 0 && <div style={{ fontSize: 11, color: "#FCD34D", marginTop: 11, lineHeight: 1.45 }}>Ojo: {obrasIncompletas} obra{obrasIncompletas === 1 ? "" : "s"} sin m², precio o costo cargado. El número va a cambiar cuando los completes.</div>}
      </div>);
    })()}

    {/* ── PLANILLA POR OBRA: cuánto deja cada una (sin estructura) ── */}
    {obras.length > 0 && (() => {
      const filas = filasPorObra;
      const tCob = filas.reduce((s, f) => s + f.cobrado, 0);
      const tPag = filas.reduce((s, f) => s + f.pagado, 0);
      const tUtil = tCob - tPag;
      const conMov = filas.filter(f => f.cobrado > 0 || f.pagado > 0);
      return (<div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, padding: 16, marginBottom: 14, boxShadow: SHDsm }}>
        <div style={{ fontSize: 13.5, fontWeight: 800, marginBottom: 2 }}>Cuánto deja cada obra</div>
        <div style={{ fontSize: 10.5, color: T.muted, marginBottom: 12 }}>Lo cobrado menos lo pagado, por obra. Sin gastos de estructura.</div>

        {/* encabezado */}
        <div style={{ display: "flex", fontSize: 9.5, fontWeight: 700, color: T.muted, textTransform: "uppercase", letterSpacing: "0.04em", paddingBottom: 7, borderBottom: `1px solid ${T.border}` }}>
          <span style={{ flex: 1.4 }}>Obra</span>
          <span style={{ flex: 1, textAlign: "right" }}>Cobré</span>
          <span style={{ flex: 1, textAlign: "right" }}>Pagué</span>
          <span style={{ flex: 1, textAlign: "right" }}>Utilidad</span>
        </div>

        {filas.map((f, i) => {
          const mg = f.cobrado > 0 ? f.util / f.cobrado * 100 : 0;
          const sinMov = f.cobrado === 0 && f.pagado === 0;
          return (<div key={i} style={{ display: "flex", alignItems: "center", padding: "10px 0", borderBottom: `1px solid ${T.border}`, opacity: sinMov ? 0.5 : 1 }}>
            <div style={{ flex: 1.4, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.nombre}</div>
              <div style={{ fontSize: 9.5, color: T.muted }}>Presup. {money(f.presup)}</div>
              {f.debug && <div style={{ fontSize: 8.5, color: "#B45309" }}>🔧 {f.debug}</div>}
            </div>
            <span style={{ flex: 1, textAlign: "right", fontSize: 12, fontWeight: 600, fontVariantNumeric: "tabular-nums", color: T.sub }}>{sinMov ? "—" : money(f.cobrado)}</span>
            <span style={{ flex: 1, textAlign: "right", fontSize: 12, fontWeight: 600, fontVariantNumeric: "tabular-nums", color: T.sub }}>{sinMov ? "—" : money(f.pagado)}</span>
            <span style={{ flex: 1, textAlign: "right", fontSize: 12.5, fontWeight: 800, fontVariantNumeric: "tabular-nums", color: sinMov ? T.muted : (f.util >= 0 ? T.ok : "#EF4444") }}>{sinMov ? "—" : money(f.util)}</span>
          </div>);
        })}

        {/* total */}
        <div style={{ display: "flex", alignItems: "center", paddingTop: 11, marginTop: 2, borderTop: `2px solid ${T.text}` }}>
          <span style={{ flex: 1.4, fontSize: 13, fontWeight: 800 }}>TOTAL</span>
          <span style={{ flex: 1, textAlign: "right", fontSize: 12, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{money(tCob)}</span>
          <span style={{ flex: 1, textAlign: "right", fontSize: 12, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{money(tPag)}</span>
          <span style={{ flex: 1, textAlign: "right", fontSize: 14, fontWeight: 800, fontVariantNumeric: "tabular-nums", color: tUtil >= 0 ? T.ok : "#EF4444" }}>{money(tUtil)}</span>
        </div>

        {conMov.length === 0 && <div style={{ fontSize: 10.5, color: T.muted, marginTop: 10, lineHeight: 1.45 }}>Todavía ninguna obra tiene certificados ni histórico cargado. Cuando cargues, acá vas a ver cuánto deja cada una.</div>}
        <div style={{ fontSize: 10, color: T.muted, marginTop: 10, lineHeight: 1.45 }}>“Cobré” es lo facturado con ajuste (certificados + histórico). “Pagué” es el costo de obra. La utilidad es la diferencia, antes de estructura, impuestos e imprevistos.</div>
      </div>);
    })()}
    <div style={{ background: GEMA, color: "#fff", borderRadius: 18, padding: 20, marginBottom: 16, boxShadow: SHD, border: `1px solid rgba(176,137,79,.28)` }}>
      <div style={{ fontSize: 10.5, fontWeight: 700, color: BRASS, letterSpacing: "0.1em", textTransform: "uppercase" }}>Resultado operativo</div>
      <div style={{ fontSize: 30, fontWeight: 800, margin: "6px 0 4px", color: totRes >= 0 ? "#7DE0A6" : "#FCA5A5" }}>{money(totRes)}</div>
      <div style={{ fontSize: 11.5, color: "rgba(255,255,255,.75)", lineHeight: 1.5 }}>Lo que podés guardar sin comprometer nada. Descontado TODO: costos de obra, impuestos, imprevistos y el costo fijo de estructura.</div>
      <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid rgba(255,255,255,.12)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, padding: "2px 0" }}><span style={{ color: "rgba(255,255,255,.7)" }}>Certificado (facturado)</span><span style={{ fontWeight: 700 }}>{money(totBrutoTodo)}</span></div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, padding: "2px 0" }}><span style={{ color: "rgba(255,255,255,.7)" }}>− Costo de obra</span><span style={{ fontWeight: 700, color: "#FCA5A5" }}>− {money(totCostoDir)}</span></div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, padding: "2px 0", borderTop: "1px solid rgba(255,255,255,.1)", marginTop: 3, paddingTop: 5 }}><span style={{ color: "rgba(255,255,255,.85)", fontWeight: 700 }}>= Utilidad de obra</span><span style={{ fontWeight: 800 }}>{money(totUtil)}</span></div>
        {totImpuestos > 0 && <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, padding: "2px 0" }}><span style={{ color: "rgba(255,255,255,.7)" }}>− Impuestos / IIBB</span><span style={{ fontWeight: 700, color: "#FCA5A5" }}>− {money(totImpuestos)}</span></div>}
        {totImprev > 0 && <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, padding: "2px 0" }}><span style={{ color: "rgba(255,255,255,.7)" }}>− Imprevistos (5% → fondo)</span><span style={{ fontWeight: 700, color: "#FCA5A5" }}>− {money(totImprev)}</span></div>}
        {totFijo > 0 && <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, padding: "2px 0" }}><span style={{ color: "rgba(255,255,255,.7)" }}>− Costo fijo de estructura</span><span style={{ fontWeight: 700, color: "#FCA5A5" }}>− {money(totFijo)}</span></div>}
        {totGastos > 0 && <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, padding: "2px 0" }}><span style={{ color: "rgba(255,255,255,.7)" }}>− Gastos de obra</span><span style={{ fontWeight: 700, color: "#FCA5A5" }}>− {money(totGastos)}</span></div>}
      </div>
      <div style={{ display: "flex", gap: 16, marginTop: 12, paddingTop: 12, borderTop: "1px solid rgba(255,255,255,.12)" }}>
        <div><div style={{ fontSize: 10, color: "rgba(255,255,255,.6)", textTransform: "uppercase" }}>Cobrado</div><div style={{ fontSize: 15, fontWeight: 800 }}>{money(totBrutoTodo)}</div></div>
        <div><div style={{ fontSize: 10, color: "rgba(255,255,255,.6)", textTransform: "uppercase" }}>Costo obra</div><div style={{ fontSize: 15, fontWeight: 800, color: "#FCA5A5" }}>{money(totCostoTodo)}</div></div>
      </div>
    </div>

    {hayPlazo && <div style={{ background: T.card, borderRadius: 16, padding: 16, marginBottom: 12, boxShadow: SHDsm }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 3 }}>Resultado esperado (proyección)</div>
      <div style={{ fontSize: 10.5, color: T.muted, marginBottom: 12 }}>Cómo se reparte mes a mes la utilidad neta de arriba, según el plazo de cada obra.{sinPlazo.length > 0 ? " Las obras sin plazo no aparecen acá." : ""}</div>
      <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
        <div style={{ flex: 1, background: T.bg, borderRadius: 11, padding: "11px 12px" }}><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 600, letterSpacing: "0.05em" }}>Suma de la proyección{sinPlazo.length > 0 ? " (solo obras con plazo)" : ""}</div><div style={{ fontSize: 16, fontWeight: 700, color: utilEsperadaNeta >= 0 ? T.ok : "#EF4444", marginTop: 3, fontVariantNumeric: "tabular-nums" }}>{money(utilEsperadaNeta)}</div></div>
        <div style={{ flex: 1, background: T.bg, borderRadius: 11, padding: "11px 12px" }}><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 600, letterSpacing: "0.05em" }}>Promedio por mes</div><div style={{ fontSize: 16, fontWeight: 700, color: T.accent, marginTop: 3, fontVariantNumeric: "tabular-nums" }}>{money(utilMensualProm)}</div></div>
      </div>
      <div style={{ fontSize: 10.5, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 10 }}>Flujo de utilidad por mes</div>
      {(() => { const mx = Math.max(1, ...proyMeses.map(k => Math.abs(proy[k]))); return proyMeses.map(k => { const v = proy[k]; const pos = v >= 0; return <div key={k} style={{ marginBottom: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", fontSize: 11.5, marginBottom: 4 }}><span style={{ color: T.sub, fontWeight: 600 }}>{mesLabel(k)}</span><span style={{ fontWeight: 600, color: T.text, fontVariantNumeric: "tabular-nums" }}>{money(v)}</span></div>
        <div style={{ height: 4, background: T.bg, borderRadius: 3, overflow: "hidden" }}><div style={{ width: `${Math.abs(v) / mx * 100}%`, height: "100%", background: pos ? T.ok : "#EF4444", opacity: 0.5, borderRadius: 3 }} /></div>
      </div>; }); })()}
      <div style={{ display: "flex", gap: 8, margin: "14px 0 12px" }}>
        <div style={{ flex: 1, background: T.bg, borderRadius: 11, padding: "11px 12px" }}><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 600, letterSpacing: "0.05em" }}>Certificados quincenales</div><div style={{ fontSize: 16, fontWeight: 700, color: T.text, marginTop: 3, fontVariantNumeric: "tabular-nums" }}>{totalQuincenas}</div></div>
        <div style={{ flex: 1, background: T.bg, borderRadius: 11, padding: "11px 12px" }}><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 600, letterSpacing: "0.05em" }}>Utilidad por quincena</div><div style={{ fontSize: 16, fontWeight: 700, color: T.ok, marginTop: 3, fontVariantNumeric: "tabular-nums" }}>{money(utilPorQuincena)}</div></div>
      </div>
      <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 10 }}>
        {obras.filter(o => num(o.plazoMeses) > 0).map(o => { const q = quincenasObra(o); const ut = presupCliente(o) - presupCosto(o); return <div key={o.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, padding: "4px 0" }}><span style={{ color: T.sub, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.nombre} · {num(o.plazoMeses)}m · {q} quinc.</span><b style={{ fontVariantNumeric: "tabular-nums", flexShrink: 0, marginLeft: 8 }}>{money(q > 0 ? ut / q : 0)}/q</b></div>; })}
      </div>
      <div style={{ background: T.al, borderRadius: 10, padding: "10px 12px", marginTop: 12, fontSize: 11.5, color: T.sub }}>Pagos viernes de por medio (~26 al año). Esta es la utilidad estimada que libera cada quincena para reinvertir o retirar. Es una proyección, no un valor definitivo.</div>
    </div>}

    {!hayPlazo && obras.length > 0 && <div style={{ background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 12, padding: "12px 14px", marginBottom: 12, fontSize: 12, color: "#92400E" }}>Para ver la proyección de utilidad mensual, cargá el <b>plazo (meses)</b> de cada obra en Presupuesto.</div>}

    {arr.length > 0 && <>
      <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
        <KPI t="Facturado" v={money(totBrutoTodo)} c={T.accent} />
        <KPI t="Costo obra" v={money(totCostoTodo)} c={T.warn} />
      </div>
      <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
        <KPI t="Resultado" v={money(totRes)} c={totRes >= 0 ? T.ok : "#EF4444"} />
        <KPI t="Margen" v={margenGen.toFixed(1) + "%"} c={T.ok} />
      </div>

      <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, padding: 16, boxShadow: SHDsm, marginBottom: 12 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 10 }}>Composición de lo facturado</div>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <Donut segs={[{ value: totCostoDir, color: T.warn }, { value: totImpuestos, color: "#C2410C" }, { value: totImprev, color: "#D97706" }, { value: totFijo, color: BRASS }, { value: totGastos, color: T.muted }, { value: Math.max(0, totRes), color: T.ok }]} centro={margenGen.toFixed(0) + "%"} centroSub="ganancia" />
          <div style={{ flex: 1, fontSize: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}><span><Dot c={T.warn} />Costo de obra</span><b>{money(totCostoDir)}</b></div>
            {totImpuestos > 0 && <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}><span><Dot c="#C2410C" />Impuestos/IIBB</span><b>{money(totImpuestos)}</b></div>}
            {totImprev > 0 && <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}><span><Dot c="#D97706" />Imprevistos</span><b>{money(totImprev)}</b></div>}
            {totFijo > 0 && <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}><span><Dot c={BRASS} />Costo fijo</span><b>{money(totFijo)}</b></div>}
            {totGastos > 0 && <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}><span><Dot c={T.muted} />Gastos de obra</span><b>{money(totGastos)}</b></div>}
            <div style={{ display: "flex", justifyContent: "space-between" }}><span><Dot c={T.ok} />Ganancia</span><b style={{ color: totRes >= 0 ? T.ok : "#EF4444" }}>{money(totRes)}</b></div>
          </div>
        </div>
      </div>

      <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, padding: 16, boxShadow: SHDsm, marginBottom: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 7 }}><span style={{ fontWeight: 700, color: T.sub, textTransform: "uppercase", fontSize: 11 }}>Avance general de cobro</span><b>{avanceGen.toFixed(1)}%</b></div>
        <div style={{ height: 12, background: T.bg, borderRadius: 6, overflow: "hidden" }}><div style={{ width: Math.min(100, avanceGen) + "%", height: "100%", background: BRASS }} /></div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 10, fontSize: 11.5 }}>
          <span style={{ color: T.sub }}>Resto a cobrar <b style={{ color: T.accent }}>{money(totRestoCobrar)}</b></span>
          <span style={{ color: T.sub }}>Resto a pagar <b style={{ color: T.warn }}>{money(totRestoPagar)}</b></span>
        </div>
      </div>

      <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, padding: 16, boxShadow: SHDsm, marginBottom: 12 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 12 }}>Resultado por obra</div>
        <BarsH items={arr.map(p => ({ label: p.nombre, value: p.res, color: p.res >= 0 ? T.ok : "#EF4444" }))} />
      </div>

      <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, padding: 16, boxShadow: SHDsm, marginBottom: 12 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 12 }}>Avance por obra</div>
        <BarsH items={arr.map(p => { const av = p.presupCli > 0 ? p.cobro / p.presupCli * 100 : 0; return { label: p.nombre, value: av, valueLabel: av.toFixed(0) + "%", color: BRASS }; })} />
      </div>

      {nCertsTot > 0 && <div style={{ background: T.card, borderRadius: 16, padding: 16, marginBottom: 12, boxShadow: SHDsm }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 3 }}>Promedio por certificado</div>
        <div style={{ fontSize: 10.5, color: T.muted, marginBottom: 12 }}>Sobre {nCertsTot} {nCertsTot === 1 ? "certificado emitido" : "certificados emitidos"}.</div>
        <div style={{ display: "flex", gap: 8 }}>
          <div style={{ flex: 1, background: T.bg, borderRadius: 11, padding: "11px 12px" }}><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 600, letterSpacing: "0.05em" }}>Certificado de cobro</div><div style={{ fontSize: 16, fontWeight: 700, color: T.accent, marginTop: 3, fontVariantNumeric: "tabular-nums" }}>{money(promCobro)}</div></div>
          <div style={{ flex: 1, background: T.bg, borderRadius: 11, padding: "11px 12px" }}><div style={{ fontSize: 9.5, color: T.muted, textTransform: "uppercase", fontWeight: 600, letterSpacing: "0.05em" }}>Certificado de pago</div><div style={{ fontSize: 16, fontWeight: 700, color: T.warn, marginTop: 3, fontVariantNumeric: "tabular-nums" }}>{money(promPago)}</div></div>
        </div>
      </div>}

      {provisCount > 0 && <div style={{ background: T.card, borderRadius: 16, padding: 16, marginBottom: 12, boxShadow: SHDsm, borderTop: `3px solid #F59E0B` }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 3 }}>Redeterminación pendiente</div>
        <div style={{ fontSize: 10.5, color: T.muted, marginBottom: 12 }}>Certificados hechos con índice provisorio (falta el definitivo del mes por el atraso del CAC).</div>
        <Line t="Certificados provisorios" v={String(provisCount)} />
        <Line t="Meses sin índice definitivo" v={[...provisMeses].sort().map(mesLabel).join(", ")} />
        <Line t="Certificado a valor provisorio" v={money(provisMonto)} c={T.accent} />
        <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${T.border}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 9 }}><span style={{ flex: 1, fontSize: 12.5, fontWeight: 600 }}>Aumento estimado del mes (%)</span><input value={estimPct} onChange={e => setEstimPct(e.target.value)} inputMode="decimal" placeholder="3" style={{ ...inp, marginTop: 0, width: 90, textAlign: "right" }} /></div>
          {num(estimPct) > 0 && <div style={{ background: T.al, borderRadius: 10, padding: "10px 12px", marginTop: 10, display: "flex", justifyContent: "space-between", alignItems: "center" }}><span style={{ fontSize: 12.5, fontWeight: 700 }}>Diferencia estimada a cobrar</span><Money v={provisMonto * num(estimPct) / 100} c={T.ok} /></div>}
        </div>
        <div style={{ fontSize: 10.5, color: T.muted, marginTop: 10 }}>Cuando cargues el índice real del mes en Cert cliente, la app recalcula sola y esa diferencia queda cobrada. El % estimado es solo una previsión.</div>
      </div>}

      {obras.some(o => anticipoDe(o) > 0) && <div style={{ background: T.card, borderRadius: 16, padding: 16, marginBottom: 12, boxShadow: SHDsm, borderTop: `3px solid ${T.accent}` }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 3 }}>Anticipo (adelanto del cliente)</div>
        <div style={{ fontSize: 10.5, color: T.muted, marginBottom: 12 }}>Lo que cobraste de adelanto y cuánto te queda disponible. Se va amortizando (descontando) en cada certificado.</div>
        {arr.map((p, i) => { const disp = p.anticipo - p.amort; return (<div key={i} style={{ background: T.bg, borderRadius: 11, padding: "11px 12px", marginBottom: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}><span style={{ fontSize: 13, fontWeight: 800 }}>{p.nombre}</span></div>
          <Line t="Anticipo recibido" v={money(p.anticipo)} c={T.accent} />
          <Line t="Amortizado en certificados" v={"− " + money(p.amort)} c={T.warn} />
          <div style={{ borderTop: `1px solid ${T.border}`, marginTop: 5, paddingTop: 6, display: "flex", justifyContent: "space-between", alignItems: "center" }}><span style={{ fontSize: 12.5, fontWeight: 800 }}>Disponible del anticipo</span><Money v={disp} c={disp >= 0 ? T.ok : "#EF4444"} /></div>
        </div>); })}
        {arr.length === 0 && <div style={{ fontSize: 12, color: T.muted }}>Cargá un certificado para ver la amortización del anticipo.</div>}
      </div>}

      {obras.length > 0 && <div style={{ background: T.card, borderRadius: 16, padding: 16, marginBottom: 12, boxShadow: SHDsm, borderTop: `3px solid ${BRASS}` }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 3 }}>Fondo de imprevistos (caja separada)</div>
        <div style={{ fontSize: 10.5, color: T.muted, marginBottom: 12 }}>El 5% del total del presupuesto se reserva acá (se va acumulando con cada certificado). Cubre seguros del personal, multas de obra y de tránsito. Lo que queda se reparte.</div>
        <Line t="Acumulado (5% del presupuesto)" v={money(totImprev)} c={T.accent} />
        <Line t="Usado en imprevistos" v={"− " + money(usadoImprev)} c={T.warn} />
        <div style={{ borderTop: `1px solid ${T.border}`, marginTop: 6, paddingTop: 8, display: "flex", justifyContent: "space-between", alignItems: "center" }}><span style={{ fontSize: 13, fontWeight: 800 }}>Saldo disponible</span><Money v={saldoImprev} c={saldoImprev >= 0 ? T.ok : "#EF4444"} /></div>

        {Object.keys(imprevPorCat).length > 0 && <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: T.muted, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6 }}>Usado por tipo</div>
          {Object.entries(imprevPorCat).sort((a, b) => b[1] - a[1]).map(([k, v]) => <Line key={k} t={k} v={money(v)} c={T.warn} />)}
        </div>}

        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: T.muted, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 8 }}>Saldo por obra</div>
          {arr.map((p, i) => { const saldoO = p.imprevAcum - p.imprevUsado; return (<div key={i} style={{ background: T.bg, borderRadius: 10, padding: "9px 11px", marginBottom: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><span style={{ fontSize: 12.5, fontWeight: 700 }}>{p.nombre}</span><Money v={saldoO} c={saldoO >= 0 ? T.ok : "#EF4444"} /></div>
            <div style={{ fontSize: 10.5, color: T.muted, marginTop: 2, fontVariantNumeric: "tabular-nums" }}>Acumuló {money(p.imprevAcum)} · usó {money(p.imprevUsado)}</div>
          </div>); })}
        </div>

        {saldoImprev > 0 && <div style={{ background: T.al, borderRadius: 10, padding: "10px 12px", marginTop: 10, fontSize: 11.5, color: T.sub }}>Quedan <b style={{ color: T.ok }}>{money(saldoImprev)}</b> libres para repartir: herramientas o premios al personal administrativo / sobrestantes.</div>}
        <div style={{ fontSize: 10.5, color: T.muted, marginTop: 8 }}>Para descontar del fondo, cargá el gasto en Gastos eligiendo un tipo del grupo "Imprevisto (fondo)".</div>
      </div>}

      {totFijo > 0 && <div style={{ background: T.al, borderRadius: 12, padding: "12px 14px", marginBottom: 14, fontSize: 12, color: T.sub }}>El costo fijo de estructura se lleva el <b style={{ color: T.warn }}>{fijoPctUtil.toFixed(1)}%</b> de la utilidad de las obras.</div>}

      {(cobroReal > 0 || pagoReal > 0 || totGastos > 0) && <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, padding: 16, boxShadow: SHDsm, marginBottom: 12 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 10 }}>Caja real (lo que entró y salió)</div>
        <Line t="Cobrado real" v={money(cobroReal)} c={T.ok} />
        <Line t="Pagado real (proveedores/personal)" v={"− " + money(pagoReal)} c={T.warn} />
        <Line t="Gastos de obra" v={"− " + money(totGastos)} c={T.warn} />
        <div style={{ borderTop: `1px solid ${T.border}`, marginTop: 5, paddingTop: 6, display: "flex", justifyContent: "space-between" }}><span style={{ fontSize: 13, fontWeight: 800 }}>Saldo de caja</span><Money v={saldoCaja} c={saldoCaja >= 0 ? T.ok : "#EF4444"} /></div>
      </div>}

      {Object.keys(gastosPorCat).length > 0 && <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, padding: 16, boxShadow: SHDsm, marginBottom: 12 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 12 }}>Gastos de obra por tipo</div>
        <BarsH items={Object.entries(gastosPorCat).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: k, value: v, color: BRASS }))} />
      </div>}
    </>}

    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, padding: 16, boxShadow: SHDsm, marginBottom: 14 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, textTransform: "uppercase", marginBottom: 3 }}>Costo fijo de estructura</div>
      <div style={{ fontSize: 10.5, color: T.muted, marginBottom: 12 }}>Lo que pagás todos los meses aunque no haya obra: sueldos, oficina, camioneta. Cargá quién cobra y cuánto — el total se reparte entre las obras.</div>

      <PlanillaEstructura data={data} save={save} />

      <div style={{ display: "flex", alignItems: "center", gap: 9, marginTop: 12, marginBottom: 8 }}>
        <span style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>Dividir entre (obras simultáneas)</span>
        <input value={nObras || ""} onChange={e => setEst("nObras", num(e.target.value))} inputMode="numeric" placeholder="Ej: 8" style={{ ...inp, marginTop: 0, width: 110, textAlign: "right" }} />
      </div>

      {!hayPlanilla && (
        <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 8 }}>
          <span style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>…o el total mensual, a mano ($)</span>
          <input value={num(est.mensual) ? fmtMiles(num(est.mensual)) : ""} onChange={e => setEst("mensual", numMoney(e.target.value))} inputMode="numeric" placeholder="0" style={{ ...inp, marginTop: 0, width: 130, textAlign: "right" }} />
        </div>
      )}

      {cuota > 0 && (
        <div style={{ background: T.bg, borderRadius: 9, padding: 10, marginTop: 4 }}>
          <Line t={`Total de estructura por mes`} v={money(mensual)} c={T.text} />
          <Line t={`Por obra / mes (÷ ${nObras})`} v={money(cuota)} c={T.warn} />
          <Line t="Por certificado (quincena)" v={money(cuotaQ)} c={T.warn} />
        </div>
      )}
      {mensual > 0 && nObras <= 0 && (
        <div style={{ background: "rgba(180,83,9,.10)", border: "1px solid rgba(180,83,9,.35)", borderRadius: 9, padding: 10, marginTop: 6, fontSize: 11.5, color: T.warn, fontWeight: 700 }}>
          Falta poner entre cuántas obras se reparte. Sin eso, la estructura no se le imputa a ninguna obra.
        </div>
      )}
    </div>

    {Object.values(porObra).length === 0 && <div style={{ textAlign: "center", color: T.muted, fontSize: 13, padding: "20px" }}>Todavía no hay certificados.</div>}
    {Object.values(porObra).map((p, i) => { const mg = p.fact > 0 ? p.res / p.fact * 100 : 0; const alerta = p.costoDir > p.cobro; return (<div key={i} style={{ background: T.card, border: `1px solid ${alerta ? "#EF4444" : T.border}`, borderRadius: 14, padding: 16, marginBottom: 10, boxShadow: SHDsm }}>
      <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 8 }}>{p.nombre}</div>
      {alerta && <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 8, padding: "8px 10px", fontSize: 11.5, fontWeight: 700, color: "#EF4444", marginBottom: 9 }}>⚠ El costo de obra supera lo cobrado ({money(p.costoDir - p.cobro)} de más).</div>}
      <Line t="Certificado (facturado)" v={money(p.fact)} c={T.accent} />
      <Line t="− Costo de obra" v={money(p.costoDir)} c={T.warn} />
      <div style={{ borderTop: `1px solid ${T.border}`, margin: "4px 0", paddingTop: 4 }}><Line t="= Utilidad de obra" v={money(p.util)} c={T.ok} /></div>
      {p.impuestos > 0 && <Line t="− Impuestos / IIBB" v={money(p.impuestos)} c={T.warn} />}
      {p.imprev > 0 && <Line t="− Imprevistos (5% → fondo)" v={money(p.imprev)} c={T.warn} />}
      {cuotaQ > 0 && <Line t={`− Estructura (${p.nCert} ${p.nCert === 1 ? "cert" : "certs"})`} v={money(p.fijo)} c={T.warn} />}
      {p.gastos > 0 && <Line t="− Gastos de obra" v={money(p.gastos)} c={T.warn} />}
      <div style={{ borderTop: `1px solid ${T.border}`, marginTop: 5, paddingTop: 6, display: "flex", justifyContent: "space-between", alignItems: "center" }}><span style={{ fontSize: 13, fontWeight: 800 }}>Resultado · margen {mg.toFixed(1)}%</span><Money v={p.res} c={p.res >= 0 ? T.ok : "#EF4444"} /></div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8, paddingTop: 8, borderTop: `1px solid ${T.bg}`, fontSize: 11 }}><span style={{ color: T.muted }}>Resto a cobrar {money(p.restoCobrar)}</span><span style={{ color: T.muted }}>Resto a pagar {money(p.restoPagar)}</span></div>
    </div>); })}
    {(() => { const factMes = {}, cobroMes = {}, pagoMes = {}; certs.forEach(c => { const o = obras.find(x => x.id === c.obraId); if (!o) return; const r = calcCert(c, o, certsDe(c.obraId), indices); const m = mesDe(c.fecha); factMes[m] = (factMes[m] || 0) + r.ajustado; }); (data.movimientos || []).forEach(mv => { const m = mesDe(mv.fecha); if (mv.tipo === "cobro") cobroMes[m] = (cobroMes[m] || 0) + num(mv.monto); else if (mv.tipo === "pago") pagoMes[m] = (pagoMes[m] || 0) + num(mv.monto); }); const mF = Object.keys(factMes).sort(); const mC = Array.from(new Set([...Object.keys(cobroMes), ...Object.keys(pagoMes)])).sort(); return <>
      {mF.length > 0 && <BarrasMes titulo="Facturación por mes" meses={mF} series={[{ nombre: "Facturado", color: T.accent, data: factMes }]} />}
      {mC.length > 0 && <BarrasMes titulo="Cobros vs pagos por mes" meses={mC} series={[{ nombre: "Cobros", color: T.ok, data: cobroMes }, { nombre: "Pagos", color: T.warn, data: pagoMes }]} />}
    </>; })()}
    </>}
    {subtab === "particulares" && <PropiasPanel data={data} save={save} />}
    {subtab === "diferencia" && <DiferenciaCertPanel obras={obras} certsDe={certsDe} indices={indices} mensual={mensual} />}
    {subtab === "iva" && <IvaPanel data={data} save={save} />}
    {subtab === "sociedad" && <SociedadWrap data={data} save={save} />}
    {subtab === "edificios" && <EdificiosPanel data={data} save={save} />}
    {subtab === "general" && <GeneralPanel data={data} save={save} obras={obras} certs={certs} certsDe={certsDe} indices={indices} />}
    <button onClick={() => { const n = prompt("Nueva clave (números):", ""); if (n && n.trim()) { try { localStorage.setItem("finanzas_pin", n.trim()); } catch { } alert("Clave actualizada."); } }} style={{ display: "block", margin: "8px auto 0", background: "none", border: "none", color: T.muted, fontSize: 12, textDecoration: "underline", cursor: "pointer" }}>Cambiar clave</button>
  </div>);
}
function proxViernes() { const d = new Date(); const day = d.getDay(); let add = (5 - day + 7) % 7; if (add === 0) add = 7; d.setDate(d.getDate() + add); return d.toISOString().slice(0, 10); }