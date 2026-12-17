// CAD Check (NEXO 2 · Dirección): se suben los planos en PDF de una obra y la IA revisa qué documentación falta,
// qué les falta a los planos (cotas, ejes, niveles…), inconsistencias y un cómputo preliminar. Datos en nexo2_estado:
//   cad_idx                 lista de proyectos (obras de NEXO o proyectos sueltos)
//   cad_<pid>               { nombre, obra, docs:[{id,n,u,disc,kb,t}], an:{t,modelo,docs,r}, prev:[…] }
import crypto from "crypto";
import { esDir } from "./nexo2.js";
import { resumenObs, estadoV, esValida, numCant } from "./_cadregla.js";
import { abrir, paginas, prepararHoja, recorte, marcar, difTextos, textosHoja, vistaHoja, esRender, renderJpg, tipoHoja, tituloHoja } from "./_cadmotor.js";

const URL_BASE = process.env.SUPABASE_URL || "https://qaubkwiwtszebdgfrizr.supabase.co";
const PUB = URL_BASE + "/storage/v1/object/public/nexo2-fotos/";
const MODELO = process.env.CAD_MODEL || "claude-opus-5-5"; // el Claude que mejor lee planos en las pruebas públicas de 2026
const MODELO_VERIF = process.env.CAD_MODEL_VERIF || MODELO;
const DISC = ["Arquitectura", "Estructura", "Sanitaria", "Eléctrica", "Gas", "Climatización", "Incendio", "Carpinterías", "Detalles", "Memoria / pliego", "Estudio de suelos", "Otro"];
const idOk = (x) => String(x || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
const S = (x, n) => String(x == null ? "" : x).slice(0, n);
let H = null;
const RESERVADOS = /^(idx|google|google_nonce|nonce)$/i;
// rutas del propio CAD en el bucket: cad/<pid>/… (Drive, recortes) o <pid>/ct-… (subida a mano del aparato)
const pathDe = (u) => { try { return decodeURIComponent(String(u).slice(PUB.length).split("?")[0]); } catch (e) { return ""; } };
const esPropia = (u, pid) => { const u2 = String(u || ""); if (!u2.startsWith(PUB) || !pid) return false; const p = pathDe(u2); return !p.includes("..") && (p.startsWith("cad/" + pid + "/") || p.startsWith(pid + "/ct-")); };
// cantidades: formato argentino («1.200,5»), con unidad pegada («45 m2») y decimales; si no se entiende queda «a revisar»
const UNID = (s) => { const t = String(s || "").toLowerCase().replace(/²/g, "2").replace(/³/g, "3").replace(/\s+/g, ""); return t === "u" || t === "un" || t === "unidad" || t === "unidades" ? "un" : t === "m" || t === "ml" ? "ml" : /^(m2|m3|kg)$/.test(t) ? t : ""; };
export function parseCant(x) {
  if (typeof x === "number") return Number.isFinite(x) && x >= 0 ? { c: x, u: "", rev: false } : { c: null, rev: true, crudo: String(x) };
  const s = String(x == null ? "" : x).trim(); if (!s) return { c: null, rev: false, crudo: "" };
  const m = /^[~≈]?\s*(\d[\d.,\s]*)\s*([A-Za-zµ][A-Za-z0-9²³µ]*)?\.?$/.exec(s); if (!m || /^e\d/i.test(m[2] || "")) return { c: null, rev: true, crudo: S(s, 40) }; // notación científica («1e3») o texto raro: a revisar
  let n = m[1].replace(/\s/g, ""), rev = false; if ((n.match(/,/g) || []).length > 1) return { c: null, rev: true, crudo: S(s, 40) }; // «1,2,3»
  const ld = n.lastIndexOf("."), lc = n.lastIndexOf(",");
  if (ld >= 0 && lc >= 0) { n = ld > lc ? n.replace(/,/g, "") : n.replace(/\./g, "").replace(",", "."); }
  else if (lc >= 0) { const ps = n.split(","); {  if (/^\d{3}$/.test(ps[1]) && ps[0] !== "0") rev = true; n = ps[0] + "." + ps[1]; } }
  else if (ld >= 0) { if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(n)) { if (n.split(".").length === 2) rev = true; n = n.replace(/\./g, ""); } }
  const c = Number(n); if (!Number.isFinite(c)) return { c: null, rev: true, crudo: S(s, 40) };
  return { c, u: UNID(m[2] || ""), rev };
}
async function leer(clave) { const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=valor&clave=eq.${encodeURIComponent(clave)}`, { headers: H }); if (!r.ok) throw new Error("db " + r.status); const x = await r.json(); return x[0] ? x[0].valor : null; }
async function escribir(clave, valor) { const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?on_conflict=clave`, { method: "POST", headers: { ...H, Prefer: "resolution=merge-duplicates" }, body: JSON.stringify({ clave, valor, actualizado: new Date().toISOString() }) }); if (!r.ok) throw new Error("db " + r.status); }
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
// guardado con control de versión (columna «actualizado»): si otro guardó entre la lectura y la escritura, se relee y se reaplica. No cambia el formato guardado.
async function mutar(K, f, def) {
  for (let i = 0; i < 10; i++) {
    const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=valor,actualizado&clave=eq.${encodeURIComponent(K)}`, { headers: H }); if (!r.ok) throw new Error("db " + r.status);
    const x = (await r.json())[0]; const v = x && x.valor ? x.valor : (typeof def === "function" ? def() : {});
    if ((await f(v)) === false) return null;
    if (!x) { await escribir(K, v); return v; }
    const w = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?clave=eq.${encodeURIComponent(K)}&actualizado=${x.actualizado ? "eq." + encodeURIComponent(x.actualizado) : "is.null"}`, { method: "PATCH", headers: { ...H, Prefer: "return=representation" }, body: JSON.stringify({ valor: v, actualizado: new Date().toISOString() }) });
    if (!w.ok) throw new Error("db " + w.status);
    const rows = await w.json().catch(() => []); if (Array.isArray(rows) && rows.length) return v;
    await pausa(30 + Math.random() * 120 * (i + 1));
  }
  throw new Error("No se pudo guardar: había otra persona guardando a la vez. Probá de nuevo.");
}
const resumenAn = (an) => (an && an.r ? { t: an.t, legajoFalta: (an.r.legajo || []).filter((x) => x.estado !== "RECIBIDO").length, planosConFaltas: (an.r.planos || []).filter((x) => (x.faltan || []).length).length, hallazgos: (an.r.hallazgos || []).length, computo: (an.r.computo || []).length } : null);

const SISTEMA = `Sos un técnico de obra de una constructora argentina (V+V Construcciones, trabaja con Belfast). Recibís el primer juego de planos de una obra y tenés que decir qué documentación falta para poder construir, qué les falta a los planos recibidos y hacer un cómputo preliminar.

Revisá:
1) LEGAJO: qué documentación está y cuál falta o está incompleta. Considerá: plantas de arquitectura de cada nivel, cortes, vistas/fachadas, planta de techos, planta de replanteo con ejes, niveles (NPT/NPC, nivel ±0,00 de referencia), estructura (fundaciones, plantas de encofrado, armaduras/planillas de doblado, cálculo), estudio de suelos, instalación sanitaria (agua fría/caliente, cloacal, pluvial), eléctrica, gas, climatización, incendio si corresponde, planilla de carpinterías, planilla de locales/terminaciones, detalles constructivos (escaleras, baños, cocina, aislaciones, encuentros), memoria descriptiva o pliego de especificaciones.
2) PLANOS: en cada plano o lámina recibida, qué le falta: cotas (parciales y totales), ejes, niveles, escala, rótulo (fecha, revisión, firma, profesional), norte, referencias de cortes, medidas de vanos, espesores de muros, pendientes, designación de locales, especificación de materiales.
3) HALLAZGOS: inconsistencias entre planos (por ejemplo, medidas o niveles que no coinciden entre planta y corte, estructura que no coincide con arquitectura, interferencias con instalaciones) y riesgos constructivos.
4) CÓMPUTO preliminar: solo con datos que surjan de los planos (superficie cubierta, semicubierta, superficie de losas, m3 de hormigón si hay datos, m2 de mampostería por tipo, m2 de contrapiso y carpeta, m2 de pisos, ml de zócalos, cantidad de aberturas, etc.). Si no hay datos suficientes para un ítem, no lo pongas.
5) PEDIDO: la lista concreta de lo que hay que pedirle al estudio de arquitectura, redactada para mandarla tal cual.

Reglas: no inventes nada que no esté en los documentos; si algo no se puede leer, decilo. Escribí en español rioplatense, claro y corto. Usá los nombres de archivo exactos.
Devolvé SOLO un JSON válido, sin texto antes ni después, con este formato:
{"resumen":"2 o 3 oraciones",
 "legajo":[{"documento":"…","disciplina":"…","estado":"RECIBIDO"|"INCOMPLETO"|"FALTA","detalle":"…"}],
 "planos":[{"plano":"nombre del archivo y lámina","faltan":["cotas","ejes","niveles",…],"detalle":"…"}],
 "hallazgos":[{"gravedad":"ALTA"|"MEDIA"|"BAJA","titulo":"…","detalle":"…","planos":["…"]}],
 "computo":[{"item":"…","unidad":"m2"|"m3"|"ml"|"un"|"kg","cantidad":número,"base":"de dónde sale el dato","confianza":0-100}],
 "pedido":["…"]}
Máximo 25 ítems de legajo, 20 planos, 15 hallazgos, 25 ítems de cómputo y 20 de pedido.`;

// ===== Revisor de planos: cada observación es algo que hay que pedirle o corregirle al estudio =====
const TIPOS_OBS = ["COTA", "NIVEL", "MURO", "EJE", "ABERTURA", "ESTRUCTURA", "INSTALACION", "DETALLE", "ESPECIFICACION", "INCONSISTENCIA", "DIBUJO", "ROTULO", "OTRO"];
const CHECK = `Revisá el plano como lo revisaría un jefe de obra con experiencia antes de empezar a construir. Recorré TODO el plano, local por local, eje por eje y tramo por tramo, y anotá CADA problema por separado, con su ubicación exacta. No agrupes ni resumas: si faltan cotas en tres tramos distintos, son tres observaciones. Controlá:
- COTA: cotas parciales y totales de cada tramo y de cada local; que la suma de las parciales dé la total (hacé la cuenta); cotas a ejes; ancho y alto de vanos y antepechos; escaleras (huella, contrahuella, ancho, cantidad de escalones); alturas de locales; retiros y medidas del terreno; cotas ilegibles o superpuestas.
- NIVEL: NPT de cada local, nivel ±0,00 de referencia, niveles de losa, de fundación, de cielorraso (NPC), desniveles entre locales secos, húmedos y exteriores, umbrales, pendientes de patios, terrazas y desagües.
- MURO: espesor de cada muro y tabique (15, 20, 30…), tipo de mampostería o material, muros sin espesor, muros que cambian de espesor sin explicación o que no coinciden entre plantas.
- EJE: grilla de ejes, ejes sin nombre o sin cota, columnas o muros fuera de eje.
- ABERTURA: designación de cada puerta y ventana, que coincida con la planilla, medidas, sentido de apertura, dinteles.
- ESTRUCTURA: columnas, vigas y losas que interfieren con vanos o circulaciones, alturas de vigas vs dinteles, apoyos que no coinciden con la estructura.
- INSTALACION: bajadas, plenos, ventilaciones, conductos y artefactos sin ubicar o que chocan con estructura o aberturas.
- DETALLE: referencias a detalles, cortes o vistas que no existen o no se entienden; encuentros sin resolver (escaleras, baños, cocinas, aislaciones, carpetas, zócalos, cubiertas).
- ESPECIFICACION: materiales y terminaciones sin especificar (pisos, revoques, aislaciones, contrapisos, carpetas).
- INCONSISTENCIA: medidas, niveles, nombres o elementos que no coinciden dentro del mismo plano o con otro plano.
- DIBUJO: errores de dibujo, superposiciones, elementos cortados, textos ilegibles.
- ROTULO: escala, fecha, revisión, profesional, firma, norte, referencias.
Reglas: no inventes nada; si no estás seguro, decilo en la observación ("verificar"). Cada observación dice qué hay que pedirle o corregirle al estudio, redactado para mandarlo tal cual. Gravedad: FRENA (no se puede construir sin eso), IMPORTANTE (hay que resolverlo antes de llegar a esa tarea), MENOR (prolijidad o aclaración). Español rioplatense, corto y claro.`;
const SIS_PLANO = `Sos un revisor técnico de planos de obra de una constructora argentina (V+V Construcciones con Belfast). ${CHECK}
Devolvé SOLO un JSON válido, sin texto antes ni después:
{"lamina":"nombre o número de la lámina y qué muestra","escala":"…","obs":[{"tipo":"${TIPOS_OBS.join('"|"')}","grav":"FRENA"|"IMPORTANTE"|"MENOR","ubic":"dónde: local, eje, tramo, nivel","txt":"qué está mal o qué falta","pedir":"qué hay que pedirle o corregirle al estudio"}]}
Hasta 120 observaciones, de las más graves a las menores.`;
const SIS_CRUCE = `Sos un revisor técnico de planos de obra de una constructora argentina (V+V Construcciones con Belfast). Tenés TODOS los planos de la obra juntos. Ahora no revises cada plano por separado (eso ya se hizo): buscá lo que solo aparece al compararlos entre sí, y lo que falta en el legajo.
1) CRUCE: medidas, niveles y alturas que no coinciden entre plantas, cortes y vistas; estructura que no coincide con arquitectura (columnas, vigas, losas, huecos); instalaciones que chocan con estructura o aberturas; aberturas que no coinciden con la planilla de carpinterías; locales o nombres distintos entre planos; cortes indicados que no están dibujados. Cada caso por separado, con los planos involucrados.
2) LEGAJO: qué documentación falta o está incompleta para construir: plantas de cada nivel, cortes, vistas, planta de techos, replanteo con ejes, niveles, estructura (fundaciones, encofrados, armaduras, planillas, cálculo), estudio de suelos, sanitaria (agua, cloaca, pluvial), eléctrica, gas, climatización, incendio, planilla de carpinterías, planilla de locales y terminaciones, detalles constructivos, memoria o pliego.
3) CÓMPUTO preliminar solo con datos de los planos (superficies cubiertas y semicubiertas, losas, hormigón, mampostería por tipo, contrapiso y carpeta, pisos, zócalos, aberturas). Sin datos suficientes, no lo pongas.
Reglas: no inventes nada; usá los nombres de archivo exactos; español rioplatense, corto y claro. Gravedad: FRENA, IMPORTANTE o MENOR.
Devolvé SOLO un JSON válido:
{"resumen":"3 o 4 oraciones: cómo está la documentación y qué es lo más grave",
 "obs":[{"tipo":"INCONSISTENCIA"|"ESTRUCTURA"|"INSTALACION"|"ABERTURA"|"NIVEL"|"COTA"|"OTRO","grav":"FRENA"|"IMPORTANTE"|"MENOR","planos":["…"],"ubic":"…","txt":"…","pedir":"…"}],
 "legajo":[{"documento":"…","disciplina":"…","estado":"RECIBIDO"|"INCOMPLETO"|"FALTA","detalle":"…"}],
 "computo":[{"item":"…","unidad":"m2"|"m3"|"ml"|"un"|"kg","cantidad":número,"base":"de dónde sale","confianza":0-100}]}
Hasta 80 observaciones de cruce, 30 de legajo y 30 de cómputo.`;
const gravOk = (x) => (["FRENA", "IMPORTANTE", "MENOR"].includes(x) ? x : x === "ALTA" ? "FRENA" : x === "BAJA" ? "MENOR" : "IMPORTANTE");
const limpiarObs = (L, pref, n) => (Array.isArray(L) ? L : []).slice(0, n).map((o, i) => (!o || typeof o !== "object") ? null : ({ id: pref + "-" + (i + 1), tipo: TIPOS_OBS.includes(o.tipo) ? o.tipo : "OTRO", grav: gravOk(o.grav), ubic: S(o.ubic, 200), txt: S(o.txt, 700), pedir: S(o.pedir, 500), planos: (Array.isArray(o.planos) ? o.planos : []).slice(0, 6).map((x) => S(x, 160)), e: "p" })).filter((o) => o && o.txt);
// tiempo de la función (maxDuration 300 s): el total de llamadas a la IA no pasa de ~280 s medidos desde el inicio del handler
let T0 = Date.now(); const LIM_FN = 280000; const restaFn = () => LIM_FN - (Date.now() - T0);
async function claudeJSON(sistema, content, maxTok, opt) {
  const key = process.env.ANTHROPIC_API_KEY; if (!key) throw new Error("Falta ANTHROPIC_API_KEY en el servidor");
  const o = { t: 200000, reint: 0, ...(opt || {}) }; let r, j, fallo = null;
  for (let i = 0; i <= o.reint; i++) {
    // presupuesto TOTAL de la función (maxDuration 300 s): cada intento usa lo que queda, y no se reintenta con menos de ~60 s
    const resta = restaFn(); if (resta < (i ? 60000 : 15000)) { if (i && fallo) break; fallo = new Error("Se acabó el tiempo de esta tarea antes de que la IA respondiera. Reintentá: lo ya guardado no se pierde."); fallo.timeout = true; break; }
    fallo = null; const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), Math.min(o.t, resta));
    try { r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", signal: ac.signal, headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" }, body: JSON.stringify({ model: MODELO, max_tokens: maxTok, system: sistema, messages: [{ role: "user", content }] }) }); j = await r.json().catch(() => ({})); }
    catch (e) { fallo = new Error("La IA no respondió a tiempo. Probá de nuevo."); fallo.timeout = !!(e && e.name === "AbortError"); }
    clearTimeout(tm);
    if (!fallo && !r.ok && (r.status === 429 || r.status >= 500)) fallo = new Error("La IA no pudo revisar: " + String((j.error && j.error.message) || r.status).slice(0, 200));
    if (!fallo || fallo.timeout) break; if (i < o.reint) await new Promise((x) => setTimeout(x, 1500));
  }
  if (fallo) throw fallo;
  if (!r.ok) { const m = String((j.error && j.error.message) || r.status); throw new Error(/too large|exceed|maximum|pages/i.test(m) ? "El plano es demasiado pesado para revisarlo (máximo 100 páginas y 32 MB)." : "La IA no pudo revisar: " + m.slice(0, 200)); }
  const txt = ((j.content || []).find((c) => c.type === "text") || {}).text || "";
  const a = txt.indexOf("{"); let z = txt.lastIndexOf("}");
  try { return JSON.parse(txt.slice(a, z + 1)); } catch (e) {
    // respuesta cortada por largo: se rescatan las observaciones completas y se marca la hoja como incompleta
    if (j.stop_reason === "max_tokens") { const k = txt.lastIndexOf("},"); if (k > a) { try { const R = JSON.parse(txt.slice(a, k + 1) + "]}"); R._trunc = true; return R; } catch (e2) {} } }
    throw new Error("La IA devolvió una respuesta que no se pudo leer. Probá de nuevo.");
  }
}
// ===== Motor de revisión (v2): hoja por hoja con recortes de alta resolución + capa de texto, y verificación de cada observación =====
async function subirJpg(path, buf) { const r = await fetch(`${URL_BASE}/storage/v1/object/nexo2-fotos/${path}`, { method: "POST", headers: { apikey: H.apikey, Authorization: H.Authorization, "Content-Type": "image/jpeg", "x-upsert": "true" }, body: buf }); if (!r.ok) throw new Error("No se pudo guardar una imagen del plano (" + r.status + ")"); return PUB + path; }
async function subirPdf(path, buf) { const r = await fetch(`${URL_BASE}/storage/v1/object/nexo2-fotos/${path}`, { method: "POST", headers: { apikey: H.apikey, Authorization: H.Authorization, "Content-Type": "application/pdf", "x-upsert": "true" }, body: buf }); if (!r.ok) throw new Error("No se pudo guardar el PDF (" + r.status + ")"); return PUB + path; }
async function bajarPdf(u) { const r = await fetch(u); if (!r.ok) throw new Error("No se pudo abrir el plano (" + r.status + ")"); return Buffer.from(await r.arrayBuffer()); }
const SIS_COMP = `Sos el revisor técnico de V+V Construcciones. El estudio mandó una VERSIÓN NUEVA de un plano. Para cada observación que le habíamos hecho te paso el recorte de esa zona en la versión ANTERIOR y en la NUEVA. Decidí si la corrigieron:
- CORREGIDA: en la versión nueva se ve resuelto lo que pedíamos (ej. ahora está la cota, el nivel, el espesor).
- SIGUE: sigue igual o sigue faltando.
- DUDA: no se puede asegurar (la zona cambió mucho, se movió o no se lee).
Sé estricto: ante la duda, DUDA. Devolvé SOLO JSON: {"res":[{"k":número,"v":"CORREGIDA"|"SIGUE"|"DUDA","motivo":"corto"}]}`;
const SIS_EXT = `Sos el revisor técnico de V+V Construcciones (obra gris y pisos, Argentina). Te paso tres bloques de datos de la MISMA obra:
1) INTERNO: el check que se hizo antes a mano (Claude + ChatGPT) al cotizar, numerado desde 0.
2) CAD: las observaciones que encontró CAD Check revisando cada hoja de los planos (id, número, gravedad, qué es, qué pedir, plano), el legajo y el cómputo preliminar.
3) COTIZADOR: las cantidades con las que se cotizó la obra (rubro | ítem | unidad | cantidad).
Tareas:
a) Para cada ítem INTERNO decí si CAD Check también lo detectó: COINCIDE (lo mismo), PARCIAL (algo relacionado pero no igual) o SOLO_INTERNO (CAD Check no lo vio). Poné los ids de las observaciones CAD relacionadas y una nota corta.
b) Elegí las observaciones CAD más importantes que el check interno NO tenía (hasta 25, primero las que frenan obra o cambian el precio) y decí en una línea por qué importan para cotizar o construir.
c) Compará cantidades: para cada ítem del cómputo CAD que tenga un equivalente en el COTIZADOR, poné las dos cantidades con unidad y la diferencia en % (CAD contra cotizador). Si una diferencia supera 10%, explicá qué revisar. No inventes equivalencias dudosas.
d) Un resumen de 2 a 3 oraciones: qué tan cerca están los dos checks y qué es lo más urgente.
Hablá en castellano rioplatense de obra, sin decimales en los porcentajes. Devolvé SOLO JSON: {"resumen":"…","internos":[{"i":0,"estado":"COINCIDE"|"PARCIAL"|"SOLO_INTERNO","obs":["id"],"nota":"…"}],"nuevos":[{"id":"…","por":"…"}],"computo":[{"item":"…","cad":"…","cotizador":"…","dif":12,"nota":"…"}]}`;
const SIS_CAMBIOS = `Sos el revisor técnico de V+V Construcciones. Te paso la hoja de un plano en su versión ANTERIOR y en la NUEVA, y la lista exacta de textos del PDF que cambiaron, aparecieron o desaparecieron (con su posición 0-1000). Describí los cambios que hizo el estudio, uno por uno, en lenguaje de obra (ej. "La cota del muro norte de la cocina pasó de 4,50 a 4,60", "Se agregó el nivel NPT +0,15 en el baño", "Se movió la puerta del dormitorio 2"). Marcá cuáles pueden afectar lo que ya se construyó o compró (gravedad FRENA / IMPORTANTE / MENOR). No inventes: solo lo que se ve o lo que dice la lista. Devolvé SOLO JSON: {"cambios":[{"txt":"…","grav":"FRENA"|"IMPORTANTE"|"MENOR","zona":[x0,y0,x1,y1]}]} (hasta 40).`;
const PDFS = new Map(); // caché por instancia: no bajar el mismo PDF en cada llamada
async function pdfDe(u) { if (PDFS.has(u)) return PDFS.get(u); const r = await fetch(u); if (!r.ok) throw new Error("No se pudo abrir el plano (" + r.status + ")"); const d = abrir(Buffer.from(await r.arrayBuffer())); if (PDFS.size > 4) PDFS.clear(); PDFS.set(u, d); return d; }
// cotas que hay que sumar: números en una misma línea y el número que los abarca justo arriba o abajo
function sumasACtrl(tx) {
  const N = tx.map((t) => ({ ...t, v: /^\d{1,3}([.,]\d{1,3})?$/.test(t.t) ? Number(t.t.replace(",", ".")) : NaN })).filter((t) => t.v > 0);
  const filas = []; N.slice().sort((a, b) => a.y - b.y).forEach((t) => { const f = filas.find((F) => Math.abs(F.y - t.y) <= 6); if (f) { f.L.push(t); } else filas.push({ y: t.y, L: [t] }); });
  const out = [];
  for (const F of filas) { if (F.L.length < 2) continue; const L = F.L.sort((a, b) => a.x - b.x); const x0 = L[0].x, x1 = L[L.length - 1].x + L[L.length - 1].w; const suma = Math.round(L.reduce((a, t) => a + t.v, 0) * 100) / 100;
    for (const G of filas) { if (G === F || Math.abs(G.y - F.y) > 45) continue; for (const t of G.L) { if (t.x < x0 || t.x > x1) continue; if (Math.abs(t.v - suma) > 0.011 && Math.abs(t.v - suma) / t.v < 0.25) out.push(`Parciales ${L.map((q) => q.t).join(" + ")} = ${suma} pero cerca dice ${t.t} (zona x ${x0}-${x1}, y ${Math.min(F.y, t.y)}-${Math.max(F.y, t.y) + 15})`); } } }
  return [...new Set(out)].slice(0, 30);
}
const CHECK_HOJA = CHECK + `
Te paso: (1) la hoja completa achicada para que veas el conjunto, (2) recortes en alta resolución que la cubren entera con solape (cada uno dice qué zona es, en coordenadas 0 a 1000 de la hoja: x de izquierda a derecha, y de arriba a abajo), (3) la capa de texto del PDF con la posición de cada texto (es exacta: usala para leer cotas y niveles sin errores), y (4) sumas de cotas que el sistema ya detectó que no cierran (confirmalas mirando el dibujo: a veces el número de arriba es otra cosa).
Para cada observación da la zona exacta donde está, en coordenadas 0 a 1000 de la hoja ("zona":[x0,y0,x1,y1], lo más ajustada posible) y la "evidencia": qué se ve o qué texto/valor lo prueba. Si es algo que FALTA en toda la hoja (ej. no hay ningún nivel), la zona es la hoja entera [0,0,1000,1000].`;
const SIS_HOJA = `Sos un revisor técnico de planos de obra de una constructora argentina (V+V Construcciones con Belfast). ${CHECK_HOJA}
Devolvé SOLO un JSON válido, sin texto antes ni después:
{"lamina":"nombre o número de la lámina y qué muestra","escala":"…","obs":[{"tipo":"${TIPOS_OBS.join('"|"')}","grav":"FRENA"|"IMPORTANTE"|"MENOR","ubic":"dónde: local, eje, tramo, nivel","txt":"qué está mal o qué falta","evidencia":"qué se ve o qué valor lo prueba","pedir":"qué hay que pedirle o corregirle al estudio","zona":[x0,y0,x1,y1]}]}
Hasta 120 observaciones, de las más graves a las menores.`;
const SIS_VERIF = `Sos el segundo revisor, el que controla al primero: tu trabajo es que al estudio no le llegue NINGUNA observación equivocada. Para cada observación te paso un recorte ampliado de la zona del plano y el texto del PDF que hay en esa zona. Mirá con cuidado y decidí:
- CONFIRMADA: se ve claramente que es así.
- DESCARTADA: no es así (la cota, el nivel o el dato está, o la lectura fue un error).
- DUDOSA: no se puede asegurar con lo que se ve (hay que mirarlo a mano).
Si está confirmada pero el texto tiene un dato mal, corregilo en "txt". Sé estricto: ante la duda, DUDOSA, nunca CONFIRMADA.
Devolvé SOLO un JSON válido: {"res":[{"k":número,"v":"CONFIRMADA"|"DESCARTADA"|"DUDOSA","motivo":"corto","txt":"texto corregido o vacío"}]}`;
const txCompacto = (tx, max) => tx.slice(0, max).map((t) => `${t.t} @${t.x},${t.y}`).join("\n");

// ---- borrar de verdad: filas de la revisión y archivos (PDF, recortes, evidencias) ----
async function borrarFila(clave) { await fetch(`${URL_BASE}/rest/v1/nexo2_estado?clave=eq.${encodeURIComponent(clave)}`, { method: "DELETE", headers: H }); }
async function borrarArchivos(urls, pid) {
  const paths = [...new Set(urls.filter((u) => esPropia(u, pid)).map(pathDe))]; // solo archivos del propio CAD de ese proyecto
  for (let i = 0; i < paths.length; i += 500) { try { await fetch(`${URL_BASE}/storage/v1/object/nexo2-fotos`, { method: "DELETE", headers: { apikey: H.apikey, Authorization: H.Authorization, "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: paths.slice(i, i + 500) }) }); } catch (e) {} }
}
async function borrarPlano(pid, d) {
  const pr = await leer("cadp_" + pid + "_" + d.id), r = await leer("cadr_" + pid + "_" + d.id);
  const urls = [d.u]; if (pr && pr.hojas) Object.values(pr.hojas).forEach((h) => { urls.push(h.ov); (h.tiles || []).forEach((t) => urls.push(t.u)); });
  if (r && r.obs) r.obs.forEach((o) => urls.push(o.img));
  await borrarArchivos(urls, pid); await borrarFila("cadp_" + pid + "_" + d.id); await borrarFila("cadr_" + pid + "_" + d.id);
}

// cada plano revisado tiene su propia fila (cadr_<pid>_<docId>): así las revisiones en paralelo no se pisan
async function conRev(pid, v) {
  if (!v) return v; const ids = (v.docs || []).map((d) => d.id); v.rev = v.rev || null;
  const filas = await Promise.all(ids.map(async (id) => [id, await leer("cadr_" + pid + "_" + id)]));
  const porDoc = {}; filas.forEach(([id, r]) => { if (r) porDoc[id] = r; });
  if (Object.keys(porDoc).length || (v.rev && v.rev.cruce)) v.rev = { ...(v.rev || {}), porDoc };
  return v;
}
// guarda una parte de la revisión sin pisar lo que se guardó mientras tanto (las revisiones de planos corren en paralelo)
async function guardarRev(K, f) { const v = (await leer(K)) || {}; v.rev = v.rev || { porDoc: {} }; v.rev.porDoc = v.rev.porDoc || {}; f(v.rev, v); await escribir(K, v); return v; }

function limpiarR(r) {
  const arr = (x, n) => (Array.isArray(x) ? x.slice(0, n) : []);
  const g = (x) => (["ALTA", "MEDIA", "BAJA"].includes(x) ? x : "MEDIA");
  const e = (x) => (["RECIBIDO", "INCOMPLETO", "FALTA"].includes(x) ? x : "INCOMPLETO");
  return {
    resumen: S(r.resumen, 1200),
    legajo: arr(r.legajo, 30).map((x) => ({ documento: S(x.documento, 160), disciplina: S(x.disciplina, 60), estado: e(x.estado), detalle: S(x.detalle, 500) })),
    planos: arr(r.planos, 25).map((x) => ({ plano: S(x.plano, 200), faltan: arr(x.faltan, 15).map((f) => S(f, 60)), detalle: S(x.detalle, 600) })),
    hallazgos: arr(r.hallazgos, 20).map((x) => ({ gravedad: g(x.gravedad), titulo: S(x.titulo, 160), detalle: S(x.detalle, 800), planos: arr(x.planos, 6).map((p) => S(p, 160)) })),
    computo: arr(r.computo, 30).filter((x) => x && typeof x === "object").map((x) => { const q = parseCant(x.cantidad); const ok = q.c != null && q.c > 0; const o = { item: S(x.item, 160), unidad: UNID(x.unidad) || q.u || S(x.unidad, 8), cantidad: ok ? Math.round(q.c * 100) / 100 : 0, base: S(x.base, 300), confianza: Math.max(0, Math.min(100, Math.round(Number(x.confianza) || 0))) }; if (q.rev || (!ok && (q.c != null || q.crudo))) { o.rev = 1; if (!ok) o.crudo = q.crudo != null ? q.crudo : S(x.cantidad, 40); } return o; }).filter((x) => x.cantidad > 0 || x.rev),
    pedido: arr(r.pedido, 25).map((x) => S(x, 400)),
  };
}

// ---- Google Drive: Dirección conecta su cuenta de Google una vez; el estudio le comparte la carpeta y los planos se traen solos ----
const discDe = (n) => /estruct|encofr|armad|fundac|hormig/i.test(n) ? "Estructura" : /sanit|cloac|agua|pluv|desag/i.test(n) ? "Sanitaria" : /electr|ilum|tomas/i.test(n) ? "Eléctrica" : /\bgas\b/i.test(n) ? "Gas" : /clima|aire|hvac|calef/i.test(n) ? "Climatización" : /incend/i.test(n) ? "Incendio" : /carpint|abert/i.test(n) ? "Carpinterías" : /detall/i.test(n) ? "Detalles" : /suelo/i.test(n) ? "Estudio de suelos" : /memor|pliego|espec/i.test(n) ? "Memoria / pliego" : "Arquitectura";
const idDrive = (link) => { const t = String(link || "").trim(); const m = /\/folders\/([A-Za-z0-9_-]{10,})/.exec(t) || /\/d\/([A-Za-z0-9_-]{10,})/.exec(t) || /[?&]id=([A-Za-z0-9_-]{10,})/.exec(t) || /^([A-Za-z0-9_-]{20,})$/.exec(t); return m ? m[1] : ""; };
class DriveError extends Error { constructor(m, cod) { super(m); this.cod = cod; } }
async function tokenDrive() {
  const g = await leer("cad_google"); if (!g || !g.rt) throw new DriveError("Primero conectá Google Drive (una sola vez).", "sin_google");
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID || "", client_secret: process.env.GOOGLE_CLIENT_SECRET || "", refresh_token: g.rt, grant_type: "refresh_token" }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new DriveError("Google pidió volver a conectar la cuenta de Drive.", "sin_google");
  return j.access_token;
}
async function gd(tok, path) {
  const r = await fetch("https://www.googleapis.com/drive/v3/" + path + (path.includes("?") ? "&" : "?") + "supportsAllDrives=true", { headers: { Authorization: "Bearer " + tok } });
  if (r.ok) return r;
  const j = await r.json().catch(() => ({})); const m = String((j.error && j.error.message) || r.status); const why = ((j.error && j.error.errors) || [])[0] || {};
  if (/accessNotConfigured|has not been used|is disabled/i.test(m + why.reason)) throw new DriveError("Falta activar la API de Google Drive en el proyecto de Google de la app (es un clic en la consola de Google Cloud): " + (m.match(/https:\/\/\S+/) || [""])[0], "api_off");
  if (r.status === 404 || r.status === 403) throw new DriveError("Tu cuenta de Google no tiene acceso a esa carpeta o archivo. Pedí acceso al estudio.", "sin_acceso");
  if (r.status === 401) throw new DriveError("Google pidió volver a conectar la cuenta de Drive.", "sin_google");
  throw new DriveError("Google Drive respondió: " + m.slice(0, 160), "otro");
}
async function listarDrive(tok, id) {
  const F = "id,name,mimeType,modifiedTime,size,webViewLink";
  const raiz = await (await gd(tok, `files/${id}?fields=${F}`)).json();
  if (raiz.mimeType !== "application/vnd.google-apps.folder") return { raiz, files: [{ ...raiz, ruta: "" }] };
  const out = []; const cola = [{ id, ruta: "", nivel: 0 }]; let corta = false;
  while (cola.length && out.length < 300) {
    const c = cola.shift(); let pt = "";
    do {
      const q = encodeURIComponent(`'${c.id}' in parents and trashed=false`);
      const j = await (await gd(tok, `files?q=${q}&fields=nextPageToken,files(${F})&pageSize=200&includeItemsFromAllDrives=true${pt ? "&pageToken=" + pt : ""}`)).json();
      for (const f of j.files || []) { if (f.mimeType === "application/vnd.google-apps.folder") { if (c.nivel < 3) cola.push({ id: f.id, ruta: (c.ruta ? c.ruta + " / " : "") + f.name, nivel: c.nivel + 1 }); } else out.push({ ...f, ruta: c.ruta }); }
      pt = j.nextPageToken || "";
    } while (pt && out.length < 300);
  }
  if (cola.length || out.length >= 300) corta = true;
  return { raiz, files: out, corta };
}

export default async function handler(req, res) {
  if (req.method !== "POST") { res.status(405).json({ error: "Método no permitido" }); return; }
  const sk = process.env.SUPABASE_SERVICE_KEY; if (!sk) { res.status(500).json({ error: "Falta SUPABASE_SERVICE_KEY" }); return; }
  T0 = Date.now();
  H = { apikey: sk, Authorization: "Bearer " + sk, "Content-Type": "application/json" };
  let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } } b = b || {};
  try {
    if (b.op === "cad_salud") { let motor = false; try { const d = abrir(Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 100 100]>>endobj\ntrailer<</Root 1 0 R>>")); motor = paginas(d) === 1; } catch (e) {} res.status(200).json({ ok: true, motor, modelo: MODELO }); return; }
    if (!(await esDir(H, (b.cred || {}).codigo))) { await new Promise((r) => setTimeout(r, 600)); res.status(403).json({ error: "Volvé a ingresar tu código de Dirección." }); return; }
    const idx = (await leer("cad_idx")) || { items: [] }; const L = Array.isArray(idx.items) ? idx.items : [];
    // la fuente de verdad son las filas cad_<id>: si dos altas simultáneas pisaron la lista, se recompone sola
    const reparar = async () => {
      const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave,valor->>nombre,valor->>obra&clave=like.cad_*`, { headers: H }); if (!r.ok) return;
      let cambio = false;
      for (const f of await r.json()) { const id = String(f.clave).slice(4); if (!id || !f.clave.startsWith("cad_") || /^(idx|google|google_nonce)$/.test(id)) continue; if (!L.some((x) => x.id === id)) { L.push({ id, nombre: f.nombre || id, obra: f.obra || "", t: Date.now() }); cambio = true; } }
      if (cambio) await escribir("cad_idx", { items: L });
    };
    if (b.op === "cad_list") {
      await reparar();
      const filas = await Promise.all(L.map(async (p) => { const v = await conRev(p.id, await leer("cad_" + p.id)); const R = resumenObs(v); return { ...p, docs: ((v && v.docs) || []).length, an: resumenAn(v && v.an), rev: v && v.rev ? { t: v.rev.t || 0, pendientes: R.pendientes, frenan: R.frenan, dudosas: R.dudosas.length, sinVerificar: R.sinVerificar.length } : null }; }));
      res.status(200).json({ ok: true, items: filas, disc: DISC }); return;
    }
    if (b.op === "cad_new") {
      const nombre = S(b.nombre, 120).trim(); const obra = idOk(b.obra);
      if (!nombre) { res.status(400).json({ error: "Poné el nombre del proyecto" }); return; }
      if (obra && RESERVADOS.test(obra)) { res.status(400).json({ error: "Ese identificador está reservado" }); return; }
      const id = obra || "p" + Date.now().toString(36);
      const v = (await leer("cad_" + id)) || { nombre, obra: obra || "", docs: [] };
      if (!(await leer("cad_" + id))) await escribir("cad_" + id, v);
      const idx2 = (await leer("cad_idx")) || { items: [] }; const L2 = Array.isArray(idx2.items) ? idx2.items : [];
      if (!L2.some((x) => x.id === id)) { L2.push({ id, nombre, obra: obra || "", t: Date.now() }); await escribir("cad_idx", { items: L2 }); }
      res.status(200).json({ ok: true, id, p: v }); return;
    }
    if (b.op === "cad_google_estado") { const g = await leer("cad_google"); res.status(200).json({ ok: true, conectado: !!(g && g.rt), email: (g && g.email) || "" }); return; }
    if (b.op === "cad_google_url") {
      const cid = process.env.GOOGLE_CLIENT_ID, ru = process.env.GOOGLE_OAUTH_REDIRECT_URI;
      if (!cid || !ru) { res.status(500).json({ error: "Falta la configuración de Google en Vercel" }); return; }
      const n = crypto.randomBytes(16).toString("hex"); await escribir("cad_google_nonce", { n, t: Date.now() });
      const url = "https://accounts.google.com/o/oauth2/v2/auth?client_id=" + encodeURIComponent(cid) + "&redirect_uri=" + encodeURIComponent(ru) + "&response_type=code&access_type=offline&prompt=consent&include_granted_scopes=true&state=" + encodeURIComponent("cad:" + n) + "&scope=" + encodeURIComponent("https://www.googleapis.com/auth/drive.readonly openid email");
      res.status(200).json({ ok: true, url }); return;
    }
    if (b.op === "cad_drive_ver") {
      // explorador del Drive: compartidos conmigo, mi unidad, una carpeta o una búsqueda (solo carpetas y PDF)
      try {
        const tok = await tokenDrive(); const F = "files(id,name,mimeType,modifiedTime,size,owners(displayName)),nextPageToken";
        const tipos = b.img ? "(mimeType='application/vnd.google-apps.folder' or mimeType='application/pdf' or mimeType contains 'image/')" : "(mimeType='application/vnd.google-apps.folder' or mimeType='application/pdf')";
        const en = String(b.en || "compartidos"), busca = String(b.q || "").replace(/['\\]/g, " ").trim().slice(0, 80);
        let q, ord = "&orderBy=folder,name";
        if (busca) { q = `name contains '${busca}' and trashed=false and ${tipos}`; ord = "&orderBy=modifiedTime desc"; }
        else if (en === "compartidos") { q = `sharedWithMe and trashed=false and ${tipos}`; ord = ""; }
        else if (en === "mia") q = `'root' in parents and trashed=false and ${tipos}`;
        else { if (!/^[A-Za-z0-9_-]{10,80}$/.test(en)) { res.status(400).json({ error: "Carpeta inválida" }); return; } q = `'${en}' in parents and trashed=false and ${tipos}`; }
        const j = await (await gd(tok, `files?q=${encodeURIComponent(q)}&fields=${encodeURIComponent(F)}&pageSize=200&includeItemsFromAllDrives=true${ord}`)).json(); const corta = !!j.nextPageToken;
        let L = (j.files || []).map((f) => ({ id: f.id, n: f.name, dir: f.mimeType === "application/vnd.google-apps.folder", img: /^image\//.test(f.mimeType || ""), mod: f.modifiedTime, kb: Math.round((Number(f.size) || 0) / 1024), de: ((f.owners || [])[0] || {}).displayName || "" }));
        if (en === "compartidos" && !busca) L.sort((a, b) => (b.dir - a.dir) || String(b.mod).localeCompare(String(a.mod)));
        let nombre = en === "compartidos" ? "Compartidos conmigo" : en === "mia" ? "Mi unidad" : "";
        if (!nombre && !busca) { try { nombre = (await (await gd(tok, `files/${en}?fields=name`)).json()).name || "Carpeta"; } catch (e) { nombre = "Carpeta"; } }
        res.status(200).json({ ok: true, nombre: busca ? "Buscar: " + busca : nombre, items: L, corta });
      } catch (e) { if (!(e instanceof DriveError)) throw e; res.status(200).json({ ok: false, falla: e.message, cod: e.cod }); }
      return;
    }
    if (b.op === "cad_google_salir") {
      // se vacía la fila y además se revoca el permiso en Google (si Google no responde, igual queda desconectado acá)
      const g = await leer("cad_google"); await escribir("cad_google", { rt: "", email: "", t: Date.now() }); let revocado = false;
      if (g && g.rt) { const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 6000); try { const rr = await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", signal: ac.signal, headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: g.rt }) }); revocado = !!(rr && rr.ok); } catch (e) {} clearTimeout(tm); }
      res.status(200).json({ ok: true, revocado }); return;
    }
    const pid = idOk(b.pid); let P = L.find((x) => x.id === pid);
    if (!P && pid) { await reparar(); P = L.find((x) => x.id === pid); }
    if (!P) { res.status(404).json({ error: "No existe ese proyecto" }); return; }
    const K = "cad_" + pid; const v = (await leer(K)) || { nombre: P.nombre, obra: P.obra, docs: [] }; v.docs = Array.isArray(v.docs) ? v.docs : [];
    if (b.op === "cad_get") { res.status(200).json({ ok: true, p: await conRev(pid, v), disc: DISC }); return; }
    if (b.op === "cad_doc_add") {
      const u = String(b.u || ""); if (!esPropia(u, pid)) { res.status(400).json({ error: "Archivo inválido" }); return; }
      const d = { id: "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), n: S(b.n, 160) || "plano.pdf", u, disc: DISC.includes(b.disc) ? b.disc : "Arquitectura", kb: Math.round((Number(b.size) || 0) / 1024), t: Date.now() };
      let lleno = false; const nv = await mutar(K, (w) => { w.docs = Array.isArray(w.docs) ? w.docs : []; if (w.docs.length >= 300) { lleno = true; return false; } w.docs.push(d); }, () => ({ nombre: P.nombre, obra: P.obra, docs: [] }));
      if (lleno) { res.status(400).json({ error: "Hasta 300 planos por proyecto" }); return; }
      res.status(200).json({ ok: true, p: await conRev(pid, nv) }); return;
    }
    if (b.op === "cad_doc_set" || b.op === "cad_doc_del") {
      const d = v.docs.find((x) => x.id === idOk(b.id)); if (!d) { res.status(404).json({ error: "No existe ese plano" }); return; }
      if (b.op === "cad_doc_del") {
        // se borra el plano y todo lo que la revisión encontró en él; la comparación entre planos queda vieja y se borra
        await borrarPlano(pid, d);
        if (v.rev && v.rev.cruce) await borrarArchivos((v.rev.cruce.obs || []).map((o) => o.img), pid);
        const nv = await mutar(K, (w) => { w.docs = (Array.isArray(w.docs) ? w.docs : []).filter((x) => x.id !== d.id); w.rev = null; if (w.an) w.an = null; w.prev = []; });
        res.status(200).json({ ok: true, p: await conRev(pid, nv) }); return;
      }
      const nv = DISC.includes(b.disc) ? await mutar(K, (w) => { const x = (w.docs || []).find((y) => y.id === d.id); if (x) x.disc = b.disc; }) : v;
      res.status(200).json({ ok: true, p: await conRev(pid, nv) }); return;
    }
    if (b.op === "cad_drive_list") {
      const id = b.link ? idDrive(b.link) : String((v.drive && v.drive.id) || ""); if (!id) { res.status(400).json({ error: "Pegá el link de la carpeta o del archivo de Google Drive" }); return; }
      try {
        const tok = await tokenDrive(); const { raiz, files, corta } = await listarDrive(tok, id);
        v.drive = { id, nombre: raiz.name, link: raiz.webViewLink || String(b.link || ""), t: Date.now() }; await escribir(K, v); await conRev(pid, v);
        const pdf = files.filter((f) => f.mimeType === "application/pdf" || /\.pdf$/i.test(f.name));
        const esImg = (f) => /^image\//.test(f.mimeType || "") || /\.(jpe?g|png|webp)$/i.test(f.name); const imgs = files.filter((f) => !pdf.includes(f) && esImg(f)); const yaR = new Set((v.renders || []).map((x) => x.drive));
        const otros = files.filter((f) => !pdf.includes(f) && !imgs.includes(f));
        const est = (f) => { const d = v.docs.find((x) => x.drive === f.id); return !d ? "nuevo" : d.dmod !== f.modifiedTime ? "cambiado" : "importado"; };
        res.status(200).json({ ok: true, carpeta: raiz.name, corta: !!(corta || files.filter((f) => /^image\//.test(f.mimeType || "")).length > 120), p: v, imgs: imgs.slice(0, 120).map((f) => ({ id: f.id, n: f.name, ruta: f.ruta, img: true, est: yaR.has(f.id) ? "importado" : "nuevo" })), files: pdf.map((f) => ({ id: f.id, n: f.name, ruta: f.ruta, kb: Math.round((Number(f.size) || 0) / 1024), mod: f.modifiedTime, est: est(f) })), otros: otros.slice(0, 50).map((f) => ({ n: f.name, ruta: f.ruta, tipo: /dwg|dxf/i.test(f.name) ? "CAD" : (f.mimeType || "").replace("application/vnd.google-apps.", "Google ") })) });
      } catch (e) { if (!(e instanceof DriveError)) throw e; res.status(200).json({ ok: false, falla: e.message, cod: e.cod, link: String(b.link || "") }); }
      return;
    }
    if (b.op === "cad_drive_import") {
      const fid = /^[A-Za-z0-9_-]{10,80}$/.test(String(b.fid || "")) ? String(b.fid) : ""; if (!fid) { res.status(400).json({ error: "Archivo inválido" }); return; }
      try {
        const tok = await tokenDrive();
        const meta = await (await gd(tok, `files/${fid}?fields=id,name,mimeType,modifiedTime,size,thumbnailLink`)).json();
        if (/^image\//.test(meta.mimeType || "") || /\.(jpe?g|png|webp)$/i.test(meta.name || "")) {
          // render de la obra: se guarda una copia liviana (hasta 1600 px) para la galería
          let buf = null, tipo = "image/jpeg";
          if (meta.thumbnailLink) { try { const t = await fetch(String(meta.thumbnailLink).replace(/=s\d+$/, "=s1600"), { headers: { Authorization: "Bearer " + tok } }); if (t.ok) { buf = Buffer.from(await t.arrayBuffer()); tipo = t.headers.get("content-type") || tipo; } } catch (e) {} }
          if (!buf || buf.length < 2000) { if (Number(meta.size) > 12e6) { res.status(200).json({ ok: false, falla: `“${meta.name}” pesa más de 12 MB` }); return; } buf = Buffer.from(await (await gd(tok, `files/${fid}?alt=media`)).arrayBuffer()); tipo = meta.mimeType || tipo; }
          const ext = /png/.test(tipo) ? "png" : /webp/.test(tipo) ? "webp" : "jpg"; const pathR = `cad/${pid}/r/${fid}.${ext}`;
          const upR = await fetch(`${URL_BASE}/storage/v1/object/nexo2-fotos/${pathR}`, { method: "POST", headers: { apikey: H.apikey, Authorization: H.Authorization, "Content-Type": tipo, "x-upsert": "true" }, body: buf });
          if (!upR.ok) { res.status(502).json({ error: "No se pudo guardar el render (" + upR.status + ")" }); return; }
          let lleno = false;
          const vr = await mutar(K, (w) => { w.renders = Array.isArray(w.renders) ? w.renders : []; if (w.renders.some((x) => x.drive === fid)) return false; if (w.renders.length >= 120) { lleno = true; return false; } w.renders.push({ id: "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), n: S(meta.name, 160), u: PUB + pathR, drive: fid, t: Date.now() }); }, () => v);
          if (lleno) { res.status(200).json({ ok: false, falla: "Hasta 120 renders por obra" }); return; }
          res.status(200).json({ ok: true, render: true, p: await conRev(pid, vr || (await leer(K)) || v) }); return;
        }
        if (Number(meta.size) > 45e6) { res.status(200).json({ ok: false, falla: `“${meta.name}” pesa más de 45 MB` }); return; }
        const buf = Buffer.from(await (await gd(tok, `files/${fid}?alt=media`)).arrayBuffer());
        const path = `cad/${pid}/${fid}-${Date.now().toString(36)}.pdf`;
        const up = await fetch(`${URL_BASE}/storage/v1/object/nexo2-fotos/${path}`, { method: "POST", headers: { apikey: H.apikey, Authorization: H.Authorization, "Content-Type": "application/pdf", "x-upsert": "true" }, body: buf });
        if (!up.ok) { res.status(502).json({ error: "No se pudo guardar el plano (" + up.status + ")" }); return; }
        let lleno = false, hubo = false;
        const v2 = await mutar(K, (w) => {
          w.docs = Array.isArray(w.docs) ? w.docs : []; const prev = w.docs.find((x) => x.drive === fid); hubo = !!prev;
          const d = { id: prev ? prev.id : "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), n: S(meta.name, 160), u: PUB + path, disc: prev ? prev.disc : discDe(meta.name), kb: Math.round(buf.length / 1024), t: Date.now(), drive: fid, dmod: meta.modifiedTime, ruta: S(b.ruta, 200) };
          if (prev && prev.u) { d.prevU = prev.u; d.prevN = prev.n; d.ver = (prev.ver || 1) + 1; }
          if (prev) w.docs = w.docs.map((x) => (x === prev ? d : x)); else { if (w.docs.length >= 300) { lleno = true; return false; } w.docs.push(d); }
        }, () => v);
        if (lleno) { res.status(200).json({ ok: false, falla: "Hasta 300 planos por proyecto" }); return; }
        res.status(200).json({ ok: true, p: await conRev(pid, v2), cambiado: hubo });
      } catch (e) { if (!(e instanceof DriveError)) throw e; res.status(200).json({ ok: false, falla: e.message, cod: e.cod }); }
      return;
    }
    if (b.op === "cad_del") {
      // borra todo el proyecto de CAD Check: planos, revisiones, recortes y evidencias
      for (let i = 0; i < v.docs.length; i += 8) await Promise.all(v.docs.slice(i, i + 8).map((d) => borrarPlano(pid, d)));
      await borrarArchivos([...(v.renders || []), ...(v.planos || [])].map((x) => x.u), pid); await borrarFila(K);
      const idx2 = (await leer("cad_idx")) || { items: [] }; await escribir("cad_idx", { items: (idx2.items || []).filter((x) => x.id !== pid) });
      res.status(200).json({ ok: true }); return;
    }
    if (b.op === "cad_render_pdf") {
      // mira cada hoja del PDF: las que son renders quedan como renders de la obra y las láminas como imágenes de planos (para verlas sin abrir el PDF)
      const d = v.docs.find((x) => x.id === idOk(b.id)); if (!d) { res.status(404).json({ error: "No existe ese plano" }); return; }
      const t0 = Date.now(); const doc = await pdfDe(d.u); const N = Math.min(120, paginas(doc));
      let pags = Array.isArray(d.rp) ? d.rp : null, lams = Array.isArray(d.lp) ? d.lp : null;
      if (!pags || !lams) { pags = []; lams = []; for (let i = 0; i < N; i++) { try { const t = tipoHoja(doc, i); if (t === "render") pags.push(i); else if (t === "plano" && lams.length < 40) lams.push(i); } catch (e) {} } }
      const yaR = new Set((v.renders || []).filter((x) => x.pdf === d.id).map((x) => x.pag)), yaL = new Set((v.planos || []).filter((x) => x.pdf === d.id).map((x) => x.pag));
      const nuevos = [], nuevosL = []; const base = S(d.n, 120).replace(/\.pdf$/i, ""); const hayT = () => Date.now() - t0 < 35000;
      for (const pg of pags) {
        if (yaR.has(pg)) continue; if ((v.renders || []).length + nuevos.length >= 120 || !hayT()) break;
        const j = renderJpg(doc, pg, 1600); const u = await subirJpg(`cad/${pid}/r/${d.id}-${pg}.jpg`, j.buf);
        nuevos.push({ id: "r" + d.id.slice(-5) + "p" + pg, n: `${base} · hoja ${pg + 1}`, u, pdf: d.id, pag: pg, t: Date.now() });
      }
      for (const pg of lams) {
        if (yaL.has(pg)) continue; if ((v.planos || []).length + nuevosL.length >= 80 || !hayT()) break;
        const j = renderJpg(doc, pg, 2400); const u = await subirJpg(`cad/${pid}/r/${d.id}-l${pg}.jpg`, j.buf);
        nuevosL.push({ id: "l" + d.id.slice(-5) + "p" + pg, n: tituloHoja(doc, pg) || `${base} · hoja ${pg + 1}`, u, pdf: d.id, pag: pg });
      }
      let hR = 0, hL = 0, sigue = false;
      const vr = await mutar(K, (vr) => { vr.renders = Array.isArray(vr.renders) ? vr.renders : []; vr.planos = Array.isArray(vr.planos) ? vr.planos : []; const d2 = (vr.docs || []).find((x) => x.id === d.id);
        for (const r of nuevos) if (!vr.renders.some((x) => x.pdf === r.pdf && x.pag === r.pag)) vr.renders.push(r);
        for (const r of nuevosL) if (!vr.planos.some((x) => x.pdf === r.pdf && x.pag === r.pag)) vr.planos.push(r);
        hR = vr.renders.filter((x) => x.pdf === d.id).length; hL = vr.planos.filter((x) => x.pdf === d.id).length;
        sigue = (hR < pags.length || hL < lams.length) && nuevos.length + nuevosL.length > 0;
        if (d2) { d2.rp = pags; d2.lp = lams; if (!sigue) { d2.rok = 1; d2.rok2 = 1; } } }, () => v);
      res.status(200).json({ ok: true, p: await conRev(pid, vr), sigue, hechos: hR, total: pags.length }); return;
    }
    if (b.op === "cad_render_add") {
      // render subido desde el aparato (ya está en el almacenamiento)
      const u = String(b.u || ""); if (!esPropia(u, pid)) { res.status(400).json({ error: "Imagen inválida" }); return; }
      let lleno = false; const vr = await mutar(K, (w) => { w.renders = Array.isArray(w.renders) ? w.renders : []; if (w.renders.length >= 120) { lleno = true; return false; } w.renders.push({ id: "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), n: S(b.n, 160), u, t: Date.now() }); }, () => v);
      if (lleno) { res.status(400).json({ error: "Hasta 120 renders por obra" }); return; }
      res.status(200).json({ ok: true, p: await conRev(pid, vr) }); return;
    }
    if (b.op === "cad_render_del") {
      const r0 = ((await leer(K)) || v).renders; const x0 = (r0 || []).find((x) => x.id === String(b.id || "")); let vr = (await leer(K)) || v;
      if (x0) { await borrarArchivos([x0.u], pid); vr = (await mutar(K, (w) => { w.renders = (w.renders || []).filter((x) => x.id !== x0.id); }, () => v)) || vr; }
      res.status(200).json({ ok: true, p: await conRev(pid, vr) }); return;
    }
    if (b.op === "cad_rev_borrar") {
      // borra solo la revisión (deja los planos)
      const unaRev = async (d) => { const pr = await leer("cadp_" + pid + "_" + d.id), r = await leer("cadr_" + pid + "_" + d.id); if (!pr && !r) return; const urls = []; if (pr && pr.hojas) Object.values(pr.hojas).forEach((h) => { urls.push(h.ov); (h.tiles || []).forEach((t) => urls.push(t.u)); }); if (r && r.obs) r.obs.forEach((o) => { urls.push(o.img); urls.push(o.imgAnt); urls.push(o.imgNueva); }); await borrarArchivos(urls.filter(Boolean), pid); await borrarFila("cadp_" + pid + "_" + d.id); await borrarFila("cadr_" + pid + "_" + d.id); };
      for (let i = 0; i < v.docs.length; i += 8) await Promise.all(v.docs.slice(i, i + 8).map(unaRev));
      const vb = (await mutar(K, (w) => { (w.docs || []).forEach((d) => { delete d.hojas; delete d.rev; }); w.rev = null; w.an = null; w.prev = []; w.ext = null; }, () => v)) || v;
      res.status(200).json({ ok: true, p: await conRev(pid, vb) }); return;
    }
    if (b.op === "cad_version") {
      // el estudio mandó una versión nueva de un plano (subida a mano): queda la anterior para comparar
      const d = v.docs.find((x) => x.id === idOk(b.id)); const u = String(b.u || "");
      if (!d) { res.status(404).json({ error: "No existe ese plano" }); return; }
      if (!esPropia(u, pid)) { res.status(400).json({ error: "Archivo inválido" }); return; }
      const nv = await mutar(K, (w) => { const x = (w.docs || []).find((y) => y.id === d.id); if (!x) return false; x.prevU = x.u; x.prevN = x.n; x.ver = (x.ver || 1) + 1; x.u = u; x.n = S(b.n, 160) || x.n; x.kb = Math.round((Number(b.size) || 0) / 1024); x.t = Date.now(); });
      res.status(200).json({ ok: true, p: await conRev(pid, nv || v) }); return;
    }
    if (b.op === "cad_marcado") {
      // un PDF con las hojas que tienen observaciones, cada una marcada con su número (solo lo que va al estudio)
      const nums = b.nums && typeof b.nums === "object" ? b.nums : {};
      const lista = [];
      for (const d of v.docs) {
        const r = await leer("cadr_" + pid + "_" + d.id); if (!r || !r.obs) continue;
        const marcas = r.obs.filter((o) => o && o.e === "p" && esValida(o, r.motor) && nums[o.id]).map((o) => ({ hoja: o.hoja || 0, zona: o.zona, num: S(nums[o.id], 12), txt: o.txt }));
        if (marcas.length) lista.push({ d, marcas });
      }
      if (!lista.length) { res.status(200).json({ ok: false, falla: "No hay observaciones pendientes para marcar" }); return; }
      const docs = []; for (const x of lista) docs.push({ buf: await bajarPdf(x.d.u), marcas: x.marcas });
      const R = marcar(docs); if (!R.buf) { res.status(200).json({ ok: false, falla: "No se pudo armar el plano marcado" }); return; }
      const url = await subirPdf(`cad/${pid}/m/marcado-${Date.now().toString(36)}.pdf`, R.buf);
      res.status(200).json({ ok: true, url, hojas: R.hojas, kb: Math.round(R.buf.length / 1024) }); return;
    }
    if (b.op === "cad_externo") {
      // compara el check propio de otra app (ej. el cotizador Belfast) con lo que encontró CAD Check en esta obra
      const R0 = await conRev(pid, v); const rev = R0.rev || {}; const obs = [];
      (v.docs || []).forEach((d) => { const r = (rev.porDoc || {})[d.id]; if (r) (r.obs || []).forEach((o) => { if (o.v !== "DESCARTADA" && o.e !== "n") obs.push({ ...o, pl: d.n }); }); });
      ((rev.cruce && rev.cruce.obs) || []).forEach((o) => { if (o.v !== "DESCARTADA" && o.e !== "n") obs.push({ ...o, pl: "Entre planos" }); });
      if (!obs.length) { res.status(400).json({ error: "Primero revisá los planos con CAD Check." }); return; }
      const ord = { FRENA: 0, IMPORTANTE: 1, MENOR: 2 }; obs.sort((a, c) => (ord[a.grav] ?? 3) - (ord[c.grav] ?? 3));
      const int = (Array.isArray(b.internos) ? b.internos : []).slice(0, 60).map((x, i) => i + ". " + S(x.t, 160) + ": " + S(x.d, 600));
      const cot = (Array.isArray(b.cotizador) ? b.cotizador : []).slice(0, 300).map((x) => [S(x.r, 60), S(x.i, 140), S(x.u, 8), Number(x.q) || 0].join(" | "));
      const cr = rev.cruce || {};
      const txt = "INTERNO:\n" + int.join("\n") + "\n\nCAD — observaciones:\n" + obs.slice(0, 450).map((o) => [o.id, o.grav, o.tipo, S(o.txt, 240), "pedir: " + S(o.pedir, 160), o.pl].join(" | ")).join("\n")
        + "\n\nCAD — legajo que falta:\n" + (cr.legajo || []).filter((x) => x.estado !== "RECIBIDO").map((x) => x.documento + " (" + x.estado + ")").join("\n")
        + "\n\nCAD — cómputo preliminar:\n" + (cr.computo || []).map((x) => x.item + ": " + x.cantidad + " " + x.unidad + " (" + S(x.base, 120) + ")").join("\n")
        + "\n\nCOTIZADOR:\n" + cot.join("\n");
      const R = await claudeJSON(SIS_EXT, [{ type: "text", text: txt }], 12000);
      const ids = new Set(obs.map((o) => o.id));
      const ext = { t: Date.now(), de: S(b.de, 80) || "Check interno", nObs: obs.length, resumen: S(R.resumen, 900),
        internos: (Array.isArray(R.internos) ? R.internos : []).slice(0, 60).map((x) => ({ i: Math.max(0, Number(x.i) || 0), estado: ["COINCIDE", "PARCIAL", "SOLO_INTERNO"].includes(x.estado) ? x.estado : "SOLO_INTERNO", obs: (Array.isArray(x.obs) ? x.obs : []).filter((y) => ids.has(y)).slice(0, 8), nota: S(x.nota, 400) })),
        nuevos: (Array.isArray(R.nuevos) ? R.nuevos : []).filter((x) => ids.has(x.id)).slice(0, 25).map((x) => ({ id: x.id, por: S(x.por, 300) })),
        computo: (Array.isArray(R.computo) ? R.computo : []).slice(0, 40).map((x) => ({ item: S(x.item, 160), cad: S(x.cad, 60), cotizador: S(x.cotizador, 60), dif: Number.isFinite(Number(x.dif)) && x.dif !== null && x.dif !== "" ? Math.round(Number(x.dif)) : null, nota: S(x.nota, 300) })) };
      const v2 = (await leer(K)) || v; v2.ext = ext; await escribir(K, v2);
      res.status(200).json({ ok: true, ext, p: await conRev(pid, v2) }); return;
    }
    if (b.op === "cad_comparar") {
      // versión nueva vs anterior: cada observación pendiente se mira en las dos versiones; y se listan los cambios del estudio
      const d = v.docs.find((x) => x.id === idOk(b.id)); if (!d) { res.status(404).json({ error: "No existe ese plano" }); return; }
      if (!d.prevU) { res.status(200).json({ ok: false, falla: "Este plano no tiene una versión anterior para comparar" }); return; }
      const KR = "cadr_" + pid + "_" + d.id; const r = (await leer(KR)) || { obs: [] };
      const viejo = await pdfDe(d.prevU), nuevo = await pdfDe(d.u); const nV = paginas(viejo), nN = paginas(nuevo);
      const pend = (r.obs || []).filter((o) => o.e === "p" && o.v !== "DESCARTADA" && o.cmpU !== d.u).slice(0, 48);
      const base = `cad/${pid}/c/${d.id}-${Date.now().toString(36)}`;
      await Promise.all(pend.map(async (o, i) => {
        const h = o.hoja || 0; if (h >= nN) { o.cmp = "DUDA"; o.cmpM = "La versión nueva no tiene esa hoja"; return; }
        const a = recorte(viejo, Math.min(h, nV - 1), o.zona), c = recorte(nuevo, h, o.zona);
        o.imgAnt = await subirJpg(`${base}-${i}-a.jpg`, a.buf); o.imgNueva = await subirJpg(`${base}-${i}-n.jpg`, c.buf);
      }));
      const conImg = pend.filter((o) => o.imgNueva); const lotes = []; for (let i = 0; i < conImg.length; i += 6) lotes.push(conImg.slice(i, i + 6));
      await Promise.all(lotes.map(async (lote) => {
        const content = [{ type: "text", text: `Plano "${d.n}" (antes "${d.prevN || d.n}"). ${lote.length} observaciones para controlar.` }];
        lote.forEach((o, k) => { content.push({ type: "text", text: `Observación ${k + 1} [${o.tipo} · ${o.grav}] ${o.ubic ? "(" + o.ubic + ") " : ""}${o.txt}${o.pedir ? " · Pedido: " + o.pedir : ""}\nVersión ANTERIOR:` }); content.push({ type: "image", source: { type: "url", url: o.imgAnt } }); content.push({ type: "text", text: "Versión NUEVA:" }); content.push({ type: "image", source: { type: "url", url: o.imgNueva } }); });
        try { const R = await claudeJSON(SIS_COMP, content, 3000); (R.res || []).forEach((x) => { const o = lote[Number(x.k) - 1]; if (o) { o.cmp = ["CORREGIDA", "SIGUE", "DUDA"].includes(x.v) ? x.v : "DUDA"; o.cmpM = S(x.motivo, 300); } }); } catch (e) { lote.forEach((o) => { o.cmp = "DUDA"; o.cmpM = "No se pudo comparar: " + S(e.message, 100); }); }
      }));
      pend.forEach((o) => { if (!o.cmp) { o.cmp = "DUDA"; o.cmpM = "Sin respuesta"; } o.cmpU = d.u; o.cmpT = Date.now(); if (o.cmp === "CORREGIDA") { o.e = "r"; o.et = Date.now(); o.vm = "Corregida en la versión nueva (comparada)"; } if (o.imgNueva) o.img = o.imgNueva; });
      const faltan = (r.obs || []).filter((o) => o.e === "p" && o.v !== "DESCARTADA" && o.cmpU !== d.u).length;
      // cambios que hizo el estudio (una sola vez por versión)
      let cambios = (r.comp && r.comp.u === d.u) ? r.comp.cambios : null;
      if (!cambios) {
        cambios = []; const hojas = [];
        for (let h = 0; h < Math.min(nN, 40); h++) { const dif = difTextos(h < nV ? textosHoja(viejo, h) : [], textosHoja(nuevo, h)); const tot = dif.cambios.length + dif.quitados.length + dif.nuevos.length; if (tot) hojas.push({ h, dif, tot }); }
        hojas.sort((a, b) => b.tot - a.tot);
        await Promise.all(hojas.slice(0, 6).map(async ({ h, dif }) => {
          const va = h < nV ? vistaHoja(viejo, h) : null, vn = vistaHoja(nuevo, h);
          const content = [{ type: "text", text: `Plano "${d.n}", hoja ${h + 1}.` }];
          if (va) { content.push({ type: "text", text: "Versión ANTERIOR:" }); content.push({ type: "image", source: { type: "url", url: await subirJpg(`${base}-h${h}-a.jpg`, va.buf) } }); }
          content.push({ type: "text", text: "Versión NUEVA:" }); content.push({ type: "image", source: { type: "url", url: await subirJpg(`${base}-h${h}-n.jpg`, vn.buf) } });
          content.push({ type: "text", text: `Textos que cambiaron (antes → ahora @x,y):\n${dif.cambios.map((c) => `${c.de} → ${c.a} @${c.x},${c.y}`).join("\n") || "(ninguno)"}\nTextos nuevos:\n${dif.nuevos.map((t) => `${t.t} @${t.x},${t.y}`).join("\n") || "(ninguno)"}\nTextos que ya no están:\n${dif.quitados.map((t) => `${t.t} @${t.x},${t.y}`).join("\n") || "(ninguno)"}` });
          try { const R = await claudeJSON(SIS_CAMBIOS, content, 4000); (R.cambios || []).slice(0, 40).forEach((c) => cambios.push({ hoja: h, txt: S(c.txt, 400), grav: gravOk(c.grav), zona: Array.isArray(c.zona) ? c.zona.slice(0, 4).map((x) => Math.max(0, Math.min(1000, Math.round(Number(x) || 0)))) : null })); }
          catch (e) { dif.cambios.slice(0, 20).forEach((c) => cambios.push({ hoja: h, txt: `"${c.de}" pasó a "${c.a}"`, grav: "IMPORTANTE", zona: null })); }
        }));
        if (nN !== nV) cambios.unshift({ hoja: 0, txt: `La versión nueva tiene ${nN} hoja${nN === 1 ? "" : "s"} y la anterior tenía ${nV}.`, grav: "IMPORTANTE", zona: null });
      }
      const r2 = (await leer(KR)) || r; const M = new Map(pend.map((o) => [o.id, o])); r2.obs = (r2.obs || []).map((o) => M.get(o.id) || o);
      const cmpd = r2.obs.filter((o) => o.cmpU === d.u);
      r2.comp = { u: d.u, t: Date.now(), de: d.prevN || d.n, ver: d.ver || 2, corregidas: cmpd.filter((o) => o.cmp === "CORREGIDA").length, siguen: cmpd.filter((o) => o.cmp === "SIGUE").length, dudas: cmpd.filter((o) => o.cmp === "DUDA").length, cambios };
      r2.u = d.u; await escribir(KR, r2);
      res.status(200).json({ ok: true, faltan, p: await conRev(pid, (await leer(K)) || v) }); return;
    }
    if (b.op === "cad_prep" || b.op === "cad_hoja" || b.op === "cad_verif") {
      const d = v.docs.find((x) => x.id === idOk(b.id)); if (!d) { res.status(404).json({ error: "No existe ese plano" }); return; }
      const KP = "cadp_" + pid + "_" + d.id, KR = "cadr_" + pid + "_" + d.id;
      if (b.op === "cad_prep") {
        // cuántas hojas tiene; se reinicia la revisión del plano si cambió el archivo
        const doc = await pdfDe(d.u); const n = Math.min(40, paginas(doc));
        let pr = await leer(KP); if (!pr || pr.u !== d.u) { pr = { u: d.u, n, hojas: {} }; await escribir(KP, pr); }
        const total = paginas(doc);
        let r = await leer(KR); if (!r || r.u !== d.u || r.motor !== 2) { r = { t: Date.now(), u: d.u, n: d.n, motor: 2, hojas: {}, obs: [], tot: total, lim: n }; await escribir(KR, r); }
        else if (r.tot !== total || r.lim !== n) { r.tot = total; r.lim = n; await escribir(KR, r); } // hojas del plano y cuántas se revisan (tope 40)
        // hojas que son renders (no planos): el cotizador las saltea en la revisión
        let saltar = Array.isArray(d.rp) ? d.rp : null; if (!saltar && b.renders) { saltar = []; for (let i = 0; i < n; i++) { try { if (esRender(doc, i)) saltar.push(i); } catch (e) {} } }
        res.status(200).json({ ok: true, hojas: n, total: paginas(doc), saltar: saltar || [] }); return;
      }
      const doc = await pdfDe(d.u); const hn = Number(b.hoja);
      if (!Number.isInteger(hn) || hn < 0 || hn >= Math.min(40, paginas(doc))) { res.status(400).json({ error: "Hoja inválida: ese plano tiene " + Math.min(40, paginas(doc)) + " hoja(s) para revisar" }); return; } const pr = (await leer(KP)) || { u: d.u, hojas: {} };
      if (b.op === "cad_hoja") {
        // 1) preparar la hoja (si no estaba): textos + vista general + recortes
        let hj = pr.hojas && pr.hojas[hn];
        if (!hj) {
          const P = prepararHoja(doc, hn); const base = `cad/${pid}/h/${d.id}-${Date.now().toString(36)}-${hn}`;
          const ov = await subirJpg(base + "-ov.jpg", P.ov.buf);
          const tiles = await Promise.all(P.tiles.map(async (t, i) => ({ u: await subirJpg(`${base}-t${i}.jpg`, t.buf), zona: t.zona })));
          hj = { W: Math.round(P.W), H: Math.round(P.H), dpi: P.s, esc: P.escaneado, ov, tiles, tx: P.tx.slice(0, 2500) };
          const pr2 = (await leer(KP)) || pr; pr2.hojas = pr2.hojas || {}; pr2.hojas[hn] = hj; await escribir(KP, pr2);
        }
        // 2) buscar todo lo que falta o está mal
        const sumas = sumasACtrl(hj.tx);
        const content = [{ type: "text", text: `Obra: "${v.nombre}". Plano: "${d.n}" (${d.disc}), hoja ${hn + 1}.${hj.esc ? " ATENCIÓN: la hoja no tiene capa de texto (es una imagen escaneada): leé todo del dibujo y marcá DUDOSA cualquier lectura que no sea clara." : ""}\n(1) Hoja completa:` }, { type: "image", source: { type: "url", url: hj.ov } }, { type: "text", text: `(2) Recortes en alta resolución (${hj.tiles.length}):` }];
        hj.tiles.forEach((t, i) => { content.push({ type: "text", text: `Recorte ${i + 1} · zona x ${t.zona[0]}-${t.zona[2]}, y ${t.zona[1]}-${t.zona[3]}` }); content.push({ type: "image", source: { type: "url", url: t.u } }); });
        content.push({ type: "text", text: `(3) Capa de texto del PDF (texto @x,y en 0-1000):\n${txCompacto(hj.tx, 1800) || "(sin texto)"}\n\n(4) Sumas de cotas que no cierran según el sistema:\n${sumas.join("\n") || "(ninguna detectada)"}\n\nRevisá la hoja completa y devolvé el JSON.` });
        let R; try { R = await claudeJSON(SIS_HOJA, content, 16000, { reint: 1 }); } catch (e) {
          // la hoja queda marcada con error (y se puede reintentar) y el resto del plano sigue
          const msg = S(e && e.message, 160); const r = (await leer(KR)) || { u: d.u, n: d.n, motor: 2, hojas: {}, obs: [] }; r.hojas = r.hojas || {}; r.hojas[hn] = { err: msg, n: 0, t: Date.now() }; await escribir(KR, r);
          res.status(200).json({ ok: true, n: 0, err: msg, p: await conRev(pid, (await leer(K)) || v) }); return;
        }
        const raw = Array.isArray(R.obs) ? R.obs : [];
        // cada observación se alinea con SU zona y SU evidencia por el número original (aunque otra venga vacía); sin verificar hasta que la controle el segundo revisor
        const obs = limpiarObs(raw, d.id + "-h" + (hn + 1), 150).map((o) => { const src = raw[Number(String(o.id).split("-").pop()) - 1] || {}; return { ...o, hoja: hn, planos: [d.n], v: "SIN_VERIFICAR", zona: (Array.isArray(src.zona) ? src.zona : [0, 0, 1000, 1000]).slice(0, 4).map((x) => Math.max(0, Math.min(1000, Math.round(Number(x) || 0)))), evid: S(src.evidencia, 500) }; });
        const r = (await leer(KR)) || { u: d.u, n: d.n, motor: 2, hojas: {}, obs: [] };
        r.hojas = r.hojas || {}; r.hojas[hn] = { lamina: S(R.lamina, 200), escala: S(R.escala, 40), esc: hj.esc, n: obs.length, t: Date.now(), ...(R._trunc ? { inc: 1 } : {}) };
        r.obs = (r.obs || []).filter((o) => o && (o.hoja !== hn || (o.e === "r" && o.cmp === "CORREGIDA"))).concat(obs); r.t = Date.now(); r.lamina = Object.values(r.hojas).map((x) => x.lamina).filter(Boolean).join(" · ").slice(0, 300);
        await escribir(KR, r);
        res.status(200).json({ ok: true, n: obs.length, inc: !!R._trunc, p: await conRev(pid, (await leer(K)) || v) }); return;
      }
      // 3) verificación: cada observación de la hoja se vuelve a mirar en un recorte ampliado de su zona
      const r = (await leer(KR)) || { obs: [] }; const hj = (pr.hojas || {})[hn] || { tx: [] };
      const L = (r.obs || []).filter((o) => o && o.hoja === hn && (!o.v || o.v === "SIN_VERIFICAR"));
      if (!L.length) { res.status(200).json({ ok: true, n: 0, p: await conRev(pid, (await leer(K)) || v) }); return; }
      const base = `cad/${pid}/e/${d.id}-${Date.now().toString(36)}`;
      await Promise.all(L.map(async (o, i) => { const c = recorte(doc, hn, o.zona); o.img = await subirJpg(`${base}-${i}.jpg`, c.buf); o.zr = c.zona; }));
      const lotes = []; for (let i = 0; i < L.length; i += 8) lotes.push(L.slice(i, i + 8));
      await Promise.all(lotes.map(async (lote) => {
        const content = [{ type: "text", text: `Obra "${v.nombre}", plano "${d.n}", hoja ${hn + 1}. Verificá estas ${lote.length} observaciones.` }];
        lote.forEach((o, k) => { const z = o.zr || o.zona; const txz = (hj.tx || []).filter((t) => t.x >= z[0] && t.x <= z[2] && t.y >= z[1] && t.y <= z[3]).slice(0, 80);
          content.push({ type: "text", text: `Observación ${k + 1} [${o.tipo} · ${o.grav}] ${o.ubic ? "(" + o.ubic + ") " : ""}${o.txt}${o.evid ? " · Evidencia que dio el primer revisor: " + o.evid : ""}\nTexto del PDF en esta zona: ${txz.map((t) => t.t).join(" | ") || "(ninguno)"}\nRecorte ampliado de la zona:` });
          content.push({ type: "image", source: { type: "url", url: o.img } }); });
        try { const R = await claudeJSON(SIS_VERIF, content, 4000, { t: 100000, reint: 1 }); (R.res || []).forEach((x) => { const o = lote[Number(x.k) - 1]; if (!o) return; o.v = ["CONFIRMADA", "DESCARTADA", "DUDOSA"].includes(x.v) ? x.v : "DUDOSA"; o.vm = S(x.motivo, 300); if (x.txt && o.v === "CONFIRMADA") o.txt = S(x.txt, 700); });
        } catch (e) { lote.forEach((o) => { o.v = "SIN_VERIFICAR"; o.vm = "No se pudo verificar"; }); return; } // nunca queda como válida: se reintenta la verificación
        lote.forEach((o) => { if (!o.v || o.v === "SIN_VERIFICAR") { o.v = "DUDOSA"; o.vm = "Sin respuesta del verificador"; } });
      }));
      const r2 = (await leer(KR)) || r; const M = new Map(L.map((o) => [o.id, o])); r2.obs = (r2.obs || []).map((o) => M.get(o.id) || o); await escribir(KR, r2);
      res.status(200).json({ ok: true, n: L.length, sin: L.filter((o) => o.v === "SIN_VERIFICAR").length, conf: L.filter((o) => o.v === "CONFIRMADA").length, desc: L.filter((o) => o.v === "DESCARTADA").length, p: await conRev(pid, (await leer(K)) || v) }); return;
    }
    if (b.op === "cad_rev_doc") {
      const d = v.docs.find((x) => x.id === idOk(b.id)); if (!d) { res.status(404).json({ error: "No existe ese plano" }); return; }
      const R = await claudeJSON(SIS_PLANO, [{ type: "document", source: { type: "url", url: d.u }, title: d.n }, { type: "text", text: `Obra: "${v.nombre}". Plano: "${d.n}" (disciplina: ${d.disc}). Revisalo completo y devolvé el JSON.` }], 16000);
      const obs = limpiarObs(R.obs, d.id, 150).map((o) => ({ ...o, planos: [d.n] }));
      await escribir("cadr_" + pid + "_" + d.id, { t: Date.now(), u: d.u, n: d.n, lamina: S(R.lamina, 200), escala: S(R.escala, 40), obs });
      res.status(200).json({ ok: true, p: await conRev(pid, (await leer(K)) || v), n: obs.length }); return;
    }
    if (b.op === "cad_rev_cruce") {
      const docs = v.docs.slice(0, 12);
      if (!docs.length) { res.status(400).json({ error: "Subí al menos un plano en PDF" }); return; }
      const content = docs.map((d) => ({ type: "document", source: { type: "url", url: d.u }, title: d.n + " (" + d.disc + ")" }));
      content.push({ type: "text", text: `Obra: "${v.nombre}". Planos (${docs.length}):\n` + docs.map((d) => `- ${d.n} · ${d.disc}`).join("\n") + `\nDisciplinas que NO se subieron: ${DISC.filter((x) => x !== "Otro" && !docs.some((d) => d.disc === x)).join(", ") || "ninguna"}.\nHacé el cruce, el legajo y el cómputo y devolvé el JSON.` });
      // datos exactos de cada hoja (capa de texto): niveles, cotas y locales para comparar entre planos
      const hechos = [];
      for (const d of docs) { const pr = await leer("cadp_" + pid + "_" + d.id); if (!pr || !pr.hojas) continue; for (const [hn, hj] of Object.entries(pr.hojas)) { const tx = (hj.tx || []).map((t) => t.t); const niv = tx.filter((t) => /N\.?P\.?T|N\.?P\.?C|NIVEL|[±+-]\s?\d+[.,]\d{2}/i.test(t)); const esc = tx.filter((t) => /ESC|1:\d+/i.test(t)); hechos.push(`${d.n} hoja ${Number(hn) + 1}: escala ${esc.slice(0, 2).join(" / ") || "?"} · niveles: ${niv.slice(0, 40).join(" | ") || "ninguno"}`); } }
      if (hechos.length) content.push({ type: "text", text: "Datos exactos de la capa de texto de cada hoja (para comparar niveles y escalas entre planos):\n" + hechos.join("\n").slice(0, 20000) });
      const R = await claudeJSON(SIS_CRUCE, content, 16000);
      const L = limpiarR({ legajo: R.legajo, computo: R.computo });
      const obs = limpiarObs(R.obs, "x", 100).map((o) => ({ ...o, v: "DUDOSA", vm: "Comparación entre planos: confirmala mirando los planos involucrados" }));
      // lo que Dirección marcó a mano (resuelta / no corresponde / confirmada) se conserva; solo se agregan las observaciones nuevas
      const kk = (o) => String(o.tipo + "|" + o.txt).toLowerCase().normalize("NFD").replace(/[^a-z0-9|]/g, "").slice(0, 90);
      const v2 = await mutar(K, (w) => {
        const previas = (((w.rev || {}).cruce || {}).obs || []).filter((o) => o && o.et);
        const ya = new Set(previas.map(kk)); let nn = Math.max(0, ...previas.map((o) => Number(String(o.id).replace(/^x-/, "")) || 0));
        const nuevas = obs.filter((o) => !ya.has(kk(o))).map((o) => ({ ...o, id: "x-" + (++nn) }));
        w.rev = { t: Date.now(), cruce: { t: Date.now(), resumen: S(R.resumen, 1500), obs: [...previas, ...nuevas], legajo: L.legajo, computo: L.computo, docs: docs.map((d) => d.id), sin: Math.max(0, (w.docs || []).length - docs.length) } };
      }, () => v);
      res.status(200).json({ ok: true, p: await conRev(pid, v2 || v) }); return;
    }
    if (b.op === "cad_obs_set") {
      // estado de una observación: p = pendiente (se pide), r = resuelta, n = no corresponde
      const oid = String(b.id || "").slice(0, 60), e = ["p", "r", "n"].includes(b.e) ? b.e : "p", vv = ["CONFIRMADA", "DESCARTADA"].includes(b.v) ? b.v : "";
      const aplicar = (o) => { o.e = e; o.et = Date.now(); o.eq = "Dirección"; if (vv) { o.v = vv; o.vm = vv === "CONFIRMADA" ? "Confirmada a mano" : "Descartada a mano"; } };
      let ok = false;
      if (/^x-/.test(oid)) { const v2 = (await leer(K)) || v; const o = (((v2.rev || {}).cruce || {}).obs || []).find((x) => x.id === oid); if (o) { aplicar(o); ok = true; await escribir(K, v2); } }
      else { const did = idOk(oid.split("-")[0]); const kr = "cadr_" + pid + "_" + did; const r = await leer(kr); const o = r && (r.obs || []).find((x) => x.id === oid); if (o) { aplicar(o); ok = true; await escribir(kr, r); } }
      if (!ok) { res.status(404).json({ error: "No existe esa observación" }); return; }
      res.status(200).json({ ok: true, p: await conRev(pid, (await leer(K)) || v) }); return;
    }
    if (b.op === "cad_analizar") {
      const key = process.env.ANTHROPIC_API_KEY; if (!key) { res.status(500).json({ error: "Falta ANTHROPIC_API_KEY en el servidor" }); return; }
      const ids = Array.isArray(b.ids) && b.ids.length ? new Set(b.ids.map(idOk)) : null;
      const docs = v.docs.filter((d) => !ids || ids.has(d.id)).slice(0, 12);
      if (!docs.length) { res.status(400).json({ error: "Subí al menos un plano en PDF" }); return; }
      const content = docs.map((d) => ({ type: "document", source: { type: "url", url: d.u }, title: d.n + " (" + d.disc + ")" }));
      content.push({ type: "text", text: `Obra: "${v.nombre}". Planos recibidos (${docs.length}):\n` + docs.map((d) => `- ${d.n} · disciplina declarada: ${d.disc}`).join("\n") + `\n\nDisciplinas que NO se subieron: ${DISC.filter((x) => !["Otro"].includes(x) && !docs.some((d) => d.disc === x)).join(", ") || "ninguna"}.\nHacé la revisión completa y devolvé el JSON.` });
      const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" }, body: JSON.stringify({ model: MODELO, max_tokens: 12000, system: SISTEMA, messages: [{ role: "user", content }] }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { const m = String((j.error && j.error.message) || r.status); res.status(502).json({ error: /too large|exceed|maximum|pages/i.test(m) ? "Los planos son demasiado pesados para revisarlos juntos (máximo 100 páginas y 32 MB en total): elegí menos planos y probá de nuevo." : "La IA no pudo revisar los planos: " + m.slice(0, 200) }); return; }
      const txt = ((j.content || []).find((c) => c.type === "text") || {}).text || "";
      let R; try { const a = txt.indexOf("{"), z = txt.lastIndexOf("}"); R = limpiarR(JSON.parse(txt.slice(a, z + 1))); } catch (e) { res.status(502).json({ error: "La IA devolvió una respuesta que no se pudo leer. Probá de nuevo." }); return; }
      const v2 = (await leer(K)) || v; // por si se subió algo mientras tanto
      if (v2.an) v2.prev = [{ t: v2.an.t, r: v2.an.r }, ...(v2.prev || [])].slice(0, 3);
      v2.an = { t: Date.now(), modelo: MODELO, docs: docs.map((d) => d.id), r: R };
      await escribir(K, v2);
      res.status(200).json({ ok: true, p: v2 }); return;
    }
    res.status(400).json({ error: "Operación desconocida" });
  } catch (e) { const m = String((e && e.message) || e); try { console.error("cad", b.op, m.slice(0, 200)); } catch (_) {} res.status(500).json({ error: /^(La IA|El plano|No se pudo|Falta|Primero|Google|Tu cuenta|Los planos|Hoja|Hasta)/.test(m) ? m : "No se pudo completar. Probá de nuevo." }); }
}
