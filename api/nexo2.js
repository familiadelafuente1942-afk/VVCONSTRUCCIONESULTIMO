// NEXO 2.0 en el servidor: sincroniza la configuración de las obras y valida los códigos de acceso.
// Variables en Vercel:
//   SUPABASE_SERVICE_KEY -> secret / service_role key del proyecto nexo-entorno
//   NEXO_DIR_CODE        -> código inicial de Dirección (después se puede cambiar desde la app)
//   SUPABASE_URL         -> opcional
// Tabla: public.nexo2_estado (clave, valor jsonb, actualizado), cerrada para la clave pública.
// Los códigos viven SOLO acá: nunca se devuelven salvo a quien presenta el código de Dirección.

import crypto from "crypto";
import { leerCfg, escribirCfg, horaCfg, cfgDeFilas, tamanos, aplicarOps } from "./_cfg.js";
import { NEXO_BUILD } from "./_build.js";
import { guardarEnRegistro as waGuardarReg, verificar as waVerificar, recibir as waRecibir, autGet as waAutGet, autSet as waAutSet, logGet as waLogGet } from "./_wa_livella.js";

const URL_BASE = process.env.SUPABASE_URL || "https://qaubkwiwtszebdgfrizr.supabase.co";
const OLD_URL = "https://bxhjgxzvayszfqwlwinq.supabase.co"; // app anterior (fotos de avance ya cargadas)
const OLD_KEY = "sb_publishable_13lg1fm-zw7UHvCkVPdFFQ_07TSH4i5";
const OLD_PUB = OLD_URL + "/storage/v1/object/public/";
const NEW_PUB = URL_BASE + "/storage/v1/object/public/nexo2-fotos/";
const norm = (t) => String(t || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

// Códigos vigentes al momento de cerrar el sistema (se usan una sola vez, hasta que Dirección los guarde).
const SEED = {
  o1: { clave: "LP132-4827", j: "J-LP132-3516", a: "A-LP132-8240" },
  o2: { clave: "CA475-3159", j: "J-CA475-6127", a: "A-CA475-4093" },
  o3: { clave: "GO293-7062", j: "J-GO293-9051", a: "A-GO293-2674" },
  o4: { clave: "LP246-9514", j: "J-LP246-1738", a: "A-LP246-5809" },
  o5: { clave: "SB88-2406", j: "J-SB88-7342", a: "A-SB88-3961" },
};
const FIELD = { prop: "clave", jefe: "j", aud: "a", est: "e" };
// MODO PRUEBAS (temporal): con true, la app entra sin códigos. El código "PRUEBAS" vale como Dirección y los contratistas
// entran con "PRUEBAS:<id>". Los códigos reales NO se tocan ni se mandan al navegador. Poner false para volver a pedir códigos.
const MODO_PRUEBAS = false;

function headers(sk) {
  return { apikey: sk, Authorization: "Bearer " + sk, "Content-Type": "application/json" };
}
async function leer(H, clave) {
  const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=valor&clave=eq.${clave}`, { headers: H });
  if (!r.ok) throw new Error("db " + r.status);
  const rows = await r.json();
  const v = rows[0] ? rows[0].valor : null;
  // en los cumplimientos cada obra numera sus puntos 1, 2, 3… (no sigue la numeración del informe de todas las obras)
  let cambio = false;
  if (v && /^ctrec_/.test(clave) && Array.isArray(v.items)) v.items.forEach((x) => { if (x && x.aud && x.aud.inf && Array.isArray(x.aud.items)) x.aud.items.forEach((z, k) => { if (z && z.n !== k + 1) { z.n = k + 1; cambio = true; } }); });
  if (cambio) { try { await escribir(H, clave, v); } catch (e) {} }
  return v;
}
async function escribir(H, clave, valor) {
  const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?on_conflict=clave`, {
    method: "POST",
    headers: { ...H, Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ clave, valor, actualizado: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error("db " + r.status);
}
// inserta solo si la clave no existe (atómico en la base); devuelve true si insertó, false si ya había una fila
async function escribirSiNo(H, clave, valor) {
  const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?on_conflict=clave`, {
    method: "POST",
    headers: { ...H, Prefer: "resolution=ignore-duplicates,return=representation" },
    body: JSON.stringify({ clave, valor, actualizado: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error("db " + r.status);
  const rows = await r.json().catch(() => []);
  return Array.isArray(rows) && rows.length > 0;
}
/* FIX-01 · registro de cambios: una fila por obra y por día (reg_<obra>_<AAAAMMDD>), se conserva 90 días */
async function registrar(H, reg, meta, build, req) {
  if (!Array.isArray(reg) || !reg.length) return;
  meta = meta || {}; const t = Date.now(), dia = new Date(t - 108e5).toISOString().slice(0, 10).replace(/-/g, "");
  const ua = String((req && req.headers && req.headers["user-agent"]) || "").slice(0, 160);
  const ip = String((req && req.headers && (req.headers["x-forwarded-for"] || req.headers["x-real-ip"])) || "").split(",")[0].trim().slice(0, 45);
  const base = { t, rol: String(meta.rol || "").slice(0, 20), nom: String(meta.nom || "").slice(0, 60), cod: String(meta.cod || "").slice(0, 8), panel: String(meta.panel || "").slice(0, 60), build: String(build || "").slice(0, 20), ua, ip };
  // un renglón por obra con los campos guardados; aparte, uno por cada cambio de cronograma/base/borrado, conflicto, rechazo o marca ignorada
  const porObra = {}; reg.forEach((r) => { const L = (porObra[r.obra] = porObra[r.obra] || []); if (r.res === "ok" && r.antes === undefined && !r.tipo) { let j = L.find((x) => x._junto); if (!j) { j = { obra: r.obra, campos: [], res: "ok", _junto: 1, n: 0 }; L.push(j); } j.n++; if (j.campos.length < 40) j.campos.push(...r.campos); } else L.push(r); });
  Object.values(porObra).forEach((L) => L.forEach((x) => { if (x._junto) { if (x.n > x.campos.length) x.campos.push("y " + (x.n - x.campos.length) + " más"); delete x._junto; delete x.n; } }));
  for (const [obra, L] of Object.entries(porObra)) {
    const k = "reg_" + String(obra).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) + "_" + dia; const cur = (await leer(H, k)) || { items: [] };
    cur.items = (cur.items || []).concat(L.map((r) => ({ ...base, ...r }))).slice(-3000); await escribir(H, k, cur);
  }
}
async function fix2Recuperar(CX, v) {
  const ids = ["o3", "o2", "o4", "o7269"]; const C = JSON.parse(v.v); const ops = [];
  ids.forEach((id) => { const e = (C.mod && C.mod[id]) || (C.nuevas || []).find((x) => x && x.id === id); if (e && e.sinCrono === true) ops.push({ p: [C.mod && C.mod[id] ? "m" : "n", id, "sinCrono"], v: false, t: Date.now(), x: "recuperacion" }); });
  if (ops.length) { const w = await aplicarOps(CX, v, ops, { b: Date.now() }); try { await registrar(CX.H, w.reg, { rol: "sistema", nom: "Recuperación FIX-01 (sin regenerar, sin tocar ov ni baseOv)" }, NEXO_BUILD, null); } catch (e) {} }
  const v2 = await leerCfg(CX); const ix = { ...v2._ix, fix2: Date.now() }; await CX.escribir(CX.H, "cfgx", ix); return await leerCfg(CX);
}
/* CON-01 · constancia de tarea no convencional: limpieza y validación de los datos */
const NC_MOT = ["detalle", "material", "redef", "gremio", "cond", "falta", "otro"];
function ncTiempo(x) { x = x || {}; const n = Math.min(9999, Math.max(0, Number(String(x.n == null ? "" : x.n).replace(",", ".")) || 0)); return { n: Math.round(n * 10) / 10, u: x.u === "h" ? "h" : "d", p: Math.min(999, Math.max(1, Math.round(Number(x.p) || 1))) }; }
function ncLimpio(x) {
  x = x || {}; const s = (v, n) => String(v == null ? "" : v).slice(0, n).trim();
  return { tareaId: s(x.tareaId, 60).replace(/[^A-Za-z0-9_:#-]/g, ""), tareaNom: s(x.tareaNom, 200), otra: !!x.otra, ubic: s(x.ubic, 120),
    motivos: (Array.isArray(x.motivos) ? x.motivos : []).filter((k) => NC_MOT.includes(k)).filter((k, i, a) => a.indexOf(k) === i), otroTxt: s(x.otroTxt, 300), desc: s(x.desc, 3000),
    hab: ncTiempo(x.hab), real: ncTiempo(x.real), estadoT: ["hacer", "ejec", "fin"].includes(x.estadoT) ? x.estadoT : "hacer", pideEcon: x.mt ? false : !!x.pideEcon, ...(x.simple ? { simple: true } : {}),
    ...(x.mt && typeof x.mt === "object" ? { mt: { dias: (() => { const d = Math.round(Number(x.mt.dias)); return isFinite(d) && d >= 1 && d <= 999 ? d : 0; })(), terminaria: /^\d{4}-\d{2}-\d{2}$/.test(String(x.mt.terminaria || "")) && !isNaN(Date.parse(x.mt.terminaria)) ? String(x.mt.terminaria) : "" } } : {}) };
}
function ncError(nc) {
  if (nc.mt) return !nc.tareaNom ? "Elegí la tarea" : !nc.motivos.length ? "Marcá por qué" : !nc.mt.dias ? "Poné cuántos días más (1 a 999)" : "";
  if (nc.simple) return !nc.tareaNom ? "Escribí qué tarea es" : !nc.real.n ? "Poné cuántos días" : "";
  if (!nc.tareaNom) return "Elegí la tarea del cronograma afectada";
  if (!nc.motivos.length) return "Marcá por qué no es convencional";
  if (nc.motivos.includes("otro") && !nc.otroTxt) return "Escribí cuál es el otro motivo";
  if (nc.desc.length < 20) return "La descripción tiene que tener al menos 20 caracteres";
  if (!nc.hab.n || !nc.real.n) return "Completá el tiempo habitual y el tiempo real";
  return "";
}
async function leerCodigos(H) {
  let v = await leer(H, "codigos");
  if (v && typeof v.v === "string") { try { v = JSON.parse(v.v); } catch { v = null; } }
  if (v && v.obras) return { dir: v.dir || "", obras: v.obras, seed: false };
  return { dir: "", obras: JSON.parse(JSON.stringify(SEED)), seed: true };
}
const dirVigente = (c) => c.dir || process.env.NEXO_DIR_CODE || process.env.NEXO2_DIR_CODE || "";
// pedido #147 · EXIGIR_COD: ausente/apagada = todo igual que hoy; "log" = igual pero anota (sin el código) lo que se pediría sin código válido; "1" = 403 sin código válido de esa obra
const modoExigir = () => { const m = String(process.env.EXIGIR_COD || "").trim().toLowerCase(); return m === "1" ? 1 : m === "log" ? "log" : 0; };
const ROL_CAMPO = { cli: "clave", prop: "clave", jefe: "j", aud: "a", est: "e" };
// ¿la credencial vale para esa obra? (obra vacía = vale para alguna obra). Dirección vale para todas.
function credObra(cods, cr, obra) {
  cr = cr && typeof cr === "object" ? cr : {};
  if (cr.rol === "dir") { if (MODO_PRUEBAS && norm(cr.codigo) === "PRUEBAS") return true; const d = norm(dirVigente(cods)); return !!d && norm(cr.codigo) === d; }
  if (cr.rol === "ct") { const S = cods && cods.ctObras; return !!S && !!norm(cr.codigo) && (obra ? S.has(obra) : S.size > 0); }
  const f = ROL_CAMPO[cr.rol]; const c = norm(cr.codigo);
  if (!f || !c) return false;
  const O = (cods && cods.obras) || {};
  if (obra) return norm((O[obra] || {})[f]) === c;
  return Object.keys(O).some((o) => norm((O[o] || {})[f]) === c);
}
// obras a las que da acceso el código de un contratista (mismas reglas que ct_*: su código, los vinculados y las cargadas con su mismo nombre)
async function ctObrasDe(H, cr) {
  try {
    const reg = (await leer(H, "ctcods")) || {}; const lista = Array.isArray(reg.items) ? reg.items : [];
    const nomN = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9+]/g, "");
    const real = (c) => { if (!MODO_PRUEBAS) return c; const m = /^PRUEBAS:(.+)$/i.exec(String(c || "")); if (!m) return c; const x = lista.find((y) => String(y.id).toLowerCase() === m[1].toLowerCase()); return x ? x.cod : c; };
    const grupos = Array.isArray(reg.vinc) ? reg.vinc : [];
    let cs = new Set([real(cr.codigo), ...(Array.isArray(cr.codigos) ? cr.codigos : []).map(real)].map(norm).filter(Boolean));
    grupos.forEach((g) => { if (g.some((c) => cs.has(c))) g.forEach((c) => cs.add(c)); });
    const out = new Set();
    [...cs].slice(0, 40).forEach((n) => {
      const propios = lista.filter((c) => norm(c.cod) === n); if (!propios.length) return;
      const noms = new Set(propios.map((c) => nomN(c.nombre)).filter(Boolean));
      lista.filter((c) => norm(c.cod) === n || noms.has(nomN(c.nombre))).forEach((c) => c.obra && out.add(c.obra));
    });
    return out;
  } catch (e) { return new Set(); }
}
// devuelve true si la operación puede seguir. En modo 1 sin credencial válida responde 403 y devuelve false. En modo log solo anota (nunca el código).
async function puertaCred(cods, cr, obra, op, res, roles) {
  const m = modoExigir(); if (!m) return true;
  if (credObra(cods, cr, obra) && (!roles || roles.includes(cr && cr.rol))) return true; // roles (opcional): solo esos roles pasan
  if (m === "log") { try { console.log("[EXIGIR_COD] sin código válido op=" + String(op).slice(0, 40) + " obra=" + String(obra || "-").slice(0, 40) + " rol=" + String((cr && cr.rol) || "-").slice(0, 10)); } catch (e) {} return true; }
  await pausa(600); res.status(403).json({ error: "Volvé a ingresar tu código." }); return false;
}
// para listas de obras (crono_get, vis_get): deja solo las permitidas; false si no queda ninguna y se pidieron
async function filtrarObras(cods, cr, ids, op, res) {
  const m = modoExigir(); if (!m) return ids;
  const ok = ids.filter((i) => credObra(cods, cr, i));
  if (ok.length === ids.length) return ids;
  if (m === "log") { try { console.log("[EXIGIR_COD] sin código válido op=" + op + " obras=" + (ids.length - ok.length) + " rol=" + String((cr && cr.rol) || "-").slice(0, 10)); } catch (e) {} return ids; }
  if (!ok.length && ids.length) { await pausa(600); res.status(403).json({ error: "Volvé a ingresar tu código." }); return null; }
  return ok;
}
// Dirección válida (para otras funciones del servidor, ej. CAD Check)
export async function esDir(H, c) { const cods = await leerCodigos(H); const d = norm(dirVigente(cods)); return !!d && norm(c) === d; }
// ===== Conector personal de Claude (un link por persona y rol; se guarda solo la huella) =====
const huellaCod = (c) => crypto.createHash("sha256").update("c:" + norm(c)).digest("hex").slice(0, 16);
const CAMPO_ROL = { jefe: "j", aud: "a", est: "e", prop: "clave" };
// devuelve la credencial vigente de un link (o null si el código cambió o se dio de baja). Solo se usa dentro del servidor.
export async function credToken(H, z) {
  if (!z || !z.rol) return null;
  const cods = await leerCodigos(H);
  if (z.rol === "dir") { const d = dirVigente(cods); return d && huellaCod(d) === z.ch ? { rol: "dir", cred: { rol: "dir", codigo: d }, obras: null } : null; }
  if (z.rol === "ct") { const reg = (await leer(H, "ctcods")) || {}; const x = (reg.items || []).find((c) => c.id === z.ctId); return x && huellaCod(x.cod) === z.ch ? { rol: "ct", cred: { rol: "ct", codigo: x.cod }, ct: x } : null; }
  const f = CAMPO_ROL[z.rol]; if (!f) return null;
  const cod = ((cods.obras || {})[z.obra] || {})[f];
  if (!norm(cod) || huellaCod(cod) !== z.ch) return null;
  return { rol: z.rol, cred: { rol: z.rol, codigo: cod }, obras: Object.keys(cods.obras || {}).filter((o) => norm((cods.obras[o] || {})[f]) === norm(cod)) };
}

// ===== sesión del aparato (cookie firmada de 400 días) =====
// Recuerda en el servidor qué códigos ya se ingresaron en este aparato, así no se vuelven a pedir aunque
// el navegador borre su memoria local. No usa la IP (cambia con el wifi/datos y la comparten varias personas).
const COOKIE = "nexo2_dev";
const secreto = () => process.env.NEXO_COOKIE_SECRET || process.env.SUPABASE_SERVICE_KEY || "";
function firmar(obj) {
  const p = Buffer.from(JSON.stringify(obj)).toString("base64url");
  return p + "." + crypto.createHmac("sha256", secreto()).update(p).digest("base64url");
}
function abrirTok(tok) {
  try {
    const [p, f] = String(tok || "").split(".");
    if (!p || !f) return null;
    const e = crypto.createHmac("sha256", secreto()).update(p).digest("base64url");
    const a = Buffer.from(f), c = Buffer.from(e);
    if (a.length !== c.length || !crypto.timingSafeEqual(a, c)) return null;
    return JSON.parse(Buffer.from(p, "base64url").toString("utf8"));
  } catch { return null; }
}
// ===== Visitas de obra: nunca se pierden por un equipo desactualizado =====
// Une las visitas de dos versiones (por id); dentro de cada visita une fotos, audios y videos (por id).
// Lo borrado a propósito queda anotado (o.visDel / v.del) y no vuelve.
const VCAMPOS = ["fotos", "aud", "videos"];
function unirVisitas(base, otra) {
  // devuelve true si "base" cambió
  if (!base || !otra || !Array.isArray(base.obras) || !Array.isArray(otra.obras)) return false;
  let ch = false;
  otra.obras.forEach((oo, i) => {
    if (!oo || !Array.isArray(oo.vis)) return;
    const ob = base.obras.find((x) => x && x.nombre && x.nombre === oo.nombre) || base.obras[i];
    if (!ob) return;
    const del = new Set([...(ob.visDel || []), ...(oo.visDel || [])]);
    if ((oo.visDel || []).some((d) => !(ob.visDel || []).includes(d))) { ob.visDel = [...del]; ch = true; }
    ob.vis = Array.isArray(ob.vis) ? ob.vis : [];
    const antes = ob.vis.length;
    ob.vis = ob.vis.filter((v) => v && !del.has(v.id));
    if (ob.vis.length !== antes) ch = true;
    for (const vo of oo.vis) {
      if (!vo || !vo.id || del.has(vo.id)) continue;
      const vb = ob.vis.find((x) => x.id === vo.id);
      if (!vb) { if (visConDatos(vo)) { ob.vis.push(JSON.parse(JSON.stringify(vo))); ch = true; } continue; }
      const vdel = new Set([...(vb.del || []), ...(vo.del || [])]);
      if ((vo.del || []).some((d) => !(vb.del || []).includes(d))) { vb.del = [...vdel]; ch = true; }
      for (const c of VCAMPOS) {
        const A = Array.isArray(vb[c]) ? vb[c] : [], B = Array.isArray(vo[c]) ? vo[c] : [];
        const n0 = A.length; let L = A.filter((x) => x && !vdel.has(x.id));
        for (const x of B) {
          if (!x || vdel.has(x.id)) continue;
          const y = L.find((z) => z.id === x.id);
          if (!y) { L.push(x); ch = true; }
          else if (c === "aud") { if (!y.u && x.u) { y.u = x.u; ch = true; } if (String(x.tx || "").length > String(y.tx || "").length) { y.tx = x.tx; ch = true; } }
          else if (String(x.n || "").length > String(y.n || "").length) { y.n = x.n; ch = true; }
        }
        if (L.length !== n0 || A.length !== L.length) ch = true;
        if (L.length || vb[c]) vb[c] = L;
      }
      for (const k of Object.keys(vo)) {
        if (VCAMPOS.includes(k) || k === "del" || k === "id") continue;
        const a = vb[k], b2 = vo[k];
        if (typeof b2 === "string") { if (b2.length > String(a || "").length && (!a || k !== "f")) { vb[k] = b2; ch = true; } }
        else if (k === "inf") { if (b2 && (!a || (b2.ts || 0) > (a.ts || 0))) { vb[k] = b2; ch = true; } }
        else if (a == null && b2 != null) { vb[k] = b2; ch = true; }
      }
    }
    if (ob.vis.length > 1) ob.vis.sort((a, b) => String(a.f || "").localeCompare(String(b.f || "")));
  });
  return ch;
}
// saca fotos/audios/videos repetidos (mismo archivo): se queda con el que tiene clasificación o descripción
function sinRepetidos(doc) {
  let ch = false;
  for (const o of (doc && doc.obras) || []) for (const v of (o && o.vis) || []) for (const c of ["fotos", "aud", "videos"]) {
    if (!Array.isArray(v[c])) continue; const m = new Map();
    for (const x of v[c]) { const k = (x && (x.u || (x.partes && x.partes[0]))) || (x && x.id); if (!k) continue; const y = m.get(k);
      if (!y) m.set(k, x); else { const pesa = (z) => (z.tag && z.tag !== "o" ? 2 : 0) + (z.n || z.tx ? 1 : 0); if (pesa(x) > pesa(y)) m.set(k, x); } }
    if (m.size !== v[c].length) { const quedan = new Set(m.values()); v.del = [...new Set([...(v.del || []), ...v[c].filter((x) => !quedan.has(x)).map((x) => x.id).filter(Boolean)])]; v[c] = v[c].filter((x) => quedan.has(x)); ch = true; }
  }
  return ch;
}
function visConDatos(v) {
  return !!(v && ((v.fotos || []).length || (v.aud || []).length || (v.videos || []).length || ["notas", "dem", "cons", "tec", "tar", "pres"].some((k) => String(v[k] || "").trim())));
}
// Fotos, audios y videos subidos a la visita que quedaron sin anotar en la base (p. ej. un equipo pisó los datos): se vuelven a colgar en la visita de su día.
async function recuperarArchivos(H, app, doc) {
  const r = await fetch(`${URL_BASE}/storage/v1/object/list/nexo2-fotos`, { method: "POST", headers: H, body: JSON.stringify({ prefix: app + "/", limit: 1000, offset: 0, sortBy: { column: "created_at", order: "desc" } }) });
  if (!r.ok) return 0;
  const L = await r.json(); if (!Array.isArray(L)) return 0;
  const o = (doc.obras || [])[0]; if (!o) return 0;
  const txt = JSON.stringify(doc); let n = 0; const lim = Date.now() - 4 * 864e5;
  for (const f of L) {
    const m = /^(fot|aud|vid)-(\d{13})-[a-z0-9]+\.(\w+)$/.exec(f && f.name || ""); if (!m) continue;
    const ts = Number(m[2]); if (ts < lim || txt.includes(f.name)) continue;
    const u = NEW_PUB + app + "/" + f.name, dia = new Date(ts - 108e5).toISOString().slice(0, 10);
    o.vis = Array.isArray(o.vis) ? o.vis : [];
    let v = o.vis.filter((x) => x.f === dia).pop();
    if (!v) { v = { id: "vr" + dia.replace(/-/g, ""), f: dia, lugar: (o.vis[0] && o.vis[0].lugar) || "", pres: "", notas: "", dem: "", cons: "", tec: "", tar: "", aud: [], fotos: [] }; o.vis.push(v); }
    const id = m[1][0] + "r" + ts;
    if (m[1] === "fot") (v.fotos = v.fotos || []).push({ id, u, tag: "o", n: "", ts });
    else if (m[1] === "aud") (v.aud = v.aud || []).push({ id, d: 0, ts, u, tx: "" });
    else (v.videos = v.videos || []).push({ id, u, n: "", ts });
    n++;
  }
  if (n) o.vis.sort((a, b) => String(a.f || "").localeCompare(String(b.f || "")));
  return n;
}

function leerSes(req) {
  const m = String(req.headers.cookie || "").match(new RegExp("(?:^|;\\s*)" + COOKIE + "=([^;]+)"));
  const d = m && abrirTok(decodeURIComponent(m[1]));
  return d && typeof d === "object" ? d : {};
}
function ponerSes(res, d) {
  res.setHeader("Set-Cookie", `${COOKIE}=${encodeURIComponent(firmar(d))}; Max-Age=34560000; Path=/; HttpOnly; Secure; SameSite=Lax`);
}
const limpio = (c) => String(c || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 24);
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));


function audSan(A) {
  if (!A || typeof A !== "object") return null;
  const S = (v, n) => String(v == null ? "" : v).slice(0, n);
  const K = A.k || {};
  const l = (Array.isArray(A.l) ? A.l : []).slice(0, 60).map((x) => {
    const d = x.doc || {};
    return { nf: Math.min(4, Number(x.nf) || 0), id: S(x.id, 20), tipo: ["sup", "rev", "cert"].includes(x.tipo) ? x.tipo : "sup", num: S(x.num, 30), fecha: Number(x.fecha) || 0,
      doc: { titulo: S(d.titulo, 80), sub: S(d.sub, 80), obra: S(d.obra, 80), num: S(d.num, 30), fecha: S(d.fecha, 30), resultado: S(d.resultado, 40), conclusion: S(d.conclusion, 600), intro: S(d.intro, 600),
        campos: (Array.isArray(d.campos) ? d.campos : []).slice(0, 8).map((c) => [S(c && c[0], 60), S(c && c[1], 200)]),
        secciones: (Array.isArray(d.secciones) ? d.secciones : []).slice(0, 8).map((q) => ({ h: S(q.h, 80), texto: q.texto != null ? S(q.texto, 800) : undefined,
          lista: Array.isArray(q.lista) ? q.lista.slice(0, 20).map((t) => S(t, 400)) : undefined,
          tabla: q.tabla && Array.isArray(q.tabla.cols) ? { cols: q.tabla.cols.slice(0, 5).map((t) => S(t, 40)), rows: (Array.isArray(q.tabla.rows) ? q.tabla.rows : []).slice(0, 25).map((r) => (Array.isArray(r) ? r : []).slice(0, 5).map((t) => S(t, 700))) } : undefined })),
        fotos: (Array.isArray(d.fotos) ? d.fotos : []).filter((u) => /^https:\/\//.test(String(u))).slice(0, 8).map((u) => S(u, 600)), firmas: (Array.isArray(d.firmas) ? d.firmas : []).slice(0, 3).map((f) => [S(f && f[0], 60), S(f && f[1], 80)]) } };
  });
  return { k: { prox: Number(K.prox) || 0, rev: Number(K.rev) || 0, cert: Number(K.cert) || 0 }, l };
}
// ===== Avisos push (Web Push) para cotizaciones de proveedores =====
async function pushLib(H) {
  const wp = (await import("web-push")).default;
  let v = await leer(H, "push_vapid");
  if (!v || !v.pub || !v.priv) { const k = wp.generateVAPIDKeys(); v = { pub: k.publicKey, priv: k.privateKey }; await escribir(H, "push_vapid", v); }
  wp.setVapidDetails("mailto:avisos@nexoentorno.vercel.app", v.pub, v.priv);
  return { wp, pub: v.pub };
}
async function pushEnviar(H, subs, payload) {
  if (!subs || !subs.length) return subs || [];
  const { wp } = await pushLib(H);
  const vivos = [];
  await Promise.all(subs.map(async (s) => {
    try { await wp.sendNotification(s, JSON.stringify(payload), { TTL: 86400 }); vivos.push(s); }
    catch (e) { if (!(e && (e.statusCode === 404 || e.statusCode === 410))) vivos.push(s); }
  }));
  return vivos;
}

// avisos al celular de Dirección y de cada jefatura (llegan con la app cerrada y ponen el globito en el ícono)
const EST_TXT = { gestion: "Está en gestión", resuelto: "Quedó resuelto: confirmalo", rechazado: "No corresponde", cerrado: "Cerrado" };
async function avisarRol(H, rol, obra, payload, ctId) {
  try {
    const k = rol === "ct" ? "push_ct_" + String(ctId || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 60) : rol === "dir" ? "push_dir" : rol === "est" ? "push_est_" + String(obra || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) : rol === "aud" ? "push_aud_" + String(obra || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) : rol === "prop" ? "push_prop_" + String(obra || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) : "push_jefe_" + String(obra || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
    const v = await leer(H, k); const subs = (v && v.subs) || []; if (!subs.length) return;
    const vivos = await pushEnviar(H, subs, { url: rol === "ct" ? "/contratistas.html" : "/nexo2.html", ...payload });
    if (vivos.length !== subs.length) await escribir(H, k, { subs: vivos });
  } catch (e) { /* un aviso que falla no frena nada */ }
}
// Pedido #142 punto 8: alerta de 24 h. Reclamo nuevo (it.recl) sin primera respuesta de Jefatura/Dirección (recibidoJ NO cuenta) y sin escalar:
// una sola alerta a Dirección (marca it.alerta24 escrita ANTES del push). Si después contesta, se apaga (alerta24.off) sin sonar. No toca reclamos viejos sin recl.
export async function barridoAlerta24(H, ahora) {
  const now = ahora || Date.now(); let n = 0;
  const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave,valor&clave=like.ctrec_*&limit=5000`, { headers: H });
  const filas = r.ok ? await r.json() : [];
  const sinAlerta = (it) => it && it.recl && !it.alerta24 && !it.primeraResp && it.estado !== "cerrado" && !it.cerradoT && !(it.esc && !it.esc.ok) && it.creado && now - Number(it.creado) >= 24 * 36e5;
  const porApagar = (it) => it && it.recl && it.alerta24 && it.primeraResp && !it.alerta24.off;
  for (const f of filas) {
    const m = /^ctrec_([A-Za-z0-9_-]+)$/.exec(f.clave || ""); const v0 = f.valor;
    if (!m || !v0 || !Array.isArray(v0.items) || !v0.items.some((it) => sinAlerta(it) || porApagar(it))) continue; const obra = m[1];
    const v = await leer(H, f.clave); // se relee justo antes de escribir: no pisa cambios hechos mientras tanto
    if (!v || !Array.isArray(v.items)) continue; const nuevas = []; let cambio = false;
    for (const it of v.items) {
      if (porApagar(it)) { it.alerta24 = { ...it.alerta24, off: it.primeraResp }; it.hist = (Array.isArray(it.hist) ? it.hist : []).concat([{ t: now, por: "sis", nom: "Sistema", tx: "Contestó Jefatura (alerta apagada)", interno: true }]).slice(-100); it.editado = now; cambio = true; continue; }
      if (!sinAlerta(it)) continue;
      if (!(await escribirSiNo(H, "cid_a24_" + String(it.id).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 60), { t: now }))) continue; // otro barrido ya la tomó
      it.alerta24 = { t: now }; it.hist = (Array.isArray(it.hist) ? it.hist : []).concat([{ t: now, por: "sis", nom: "Sistema", tx: "24 h sin respuesta de Jefatura · alerta a Dirección", interno: true }]).slice(-100); it.editado = now; cambio = true; nuevas.push(it);
    }
    if (!cambio) continue;
    await escribir(H, f.clave, { ...v, items: v.items }); // marca escrita antes del aviso
    for (const it of nuevas) { await avisarRol(H, "dir", obra, { title: "24 h sin respuesta: reclamo", body: String(it.titulo || "").slice(0, 100), tag: "ct24-" + it.id }); n++; }
  }
  return n;
}
// Pedido #143 punto 2.4: aviso push de visitas de supervisión (tipo 'sup') a 7/3/1/0 días, hora Argentina (UTC-3). Una sola vez por visitaId+etapa:
// marca en cid_visaviso_<obra> escrita ANTES del push. Apagado por defecto: sin VIS_PUSH=1 devuelve la lista sin mandar ni marcar. enviar:false tampoco escribe ni manda. Nunca lanza error.
export async function barridoVisitas(H, ahora, opc) {
  const out = [];
  try {
    const enviar = !(opc && opc.enviar === false); const DIA = 864e5, now = ahora || Date.now();
    const hoy = Math.floor((now - 108e5) / DIA) * DIA; // medianoche (UTC) del día calendario argentino
    const cods = await leerCodigos(H); const prendido = String(process.env.VIS_PUSH || "").trim() === "1";
    for (const obra of Object.keys((cods && cods.obras) || {})) {
      try {
        if (!/^[A-Za-z0-9_-]{1,40}$/.test(obra)) continue;
        const v = await leer(H, "vis_" + obra); if (!v || !Array.isArray(v.visitas)) continue;
        const nom = String(((cods.obras[obra] || {}).nombre) || obra).slice(0, 60); const hallados = [];
        for (const x of v.visitas) {
          if (!x || x.tipo !== "sup" || !x.id || !Number(x.fecha)) continue;
          const d = Math.round((Number(x.fecha) - hoy) / DIA); if (![7, 3, 1, 0].includes(d)) continue;
          const cuando = d === 0 ? "Hoy" : d === 1 ? "Mañana" : "Faltan " + d + " días";
          hallados.push({ obra, visitaId: String(x.id), etapa: d, titulo: "Livella · " + nom, texto: "Supervisión de obra · " + cuando, url: "/nexo2.html?ir=audit&o=" + encodeURIComponent(obra) });
        }
        if (!hallados.length) continue;
        if (!(enviar && prendido)) { out.push(...hallados); continue; }
        const ck = "cid_visaviso_" + obra; const marcas = (await leer(H, ck)) || {}; const nuevas = hallados.filter((h) => !marcas[h.visitaId + "|" + h.etapa]);
        if (!nuevas.length) continue;
        const m2 = { ...marcas }; for (const h of nuevas) m2[h.visitaId + "|" + h.etapa] = now;
        await escribir(H, ck, m2); // marca escrita antes del aviso
        for (const h of nuevas) { for (const rol of ["jefe", "dir", "est"]) await avisarRol(H, rol, obra, { title: h.titulo, body: h.texto, tag: "vis-" + obra + "-" + h.visitaId, url: h.url }); out.push(h); }
      } catch (e) { /* una obra que falla no frena a las demás */ }
    }
  } catch (e) { /* el barrido de visitas nunca rompe nada */ }
  return out;
}
// Pedido #144 parte 1 (tarea 4): push diario de las 8 (hora Argentina) con el recordatorio «Para resolver» guardado por rec_save (devped_rec_*).
// Apagado por defecto: sin REC_PUSH=1 devuelve la lista y no manda ni escribe nada. Un push por persona por día (marca cid_recpush_* escrita ANTES del push).
// No manda si posponer_hasta es hoy o futuro, ni si cantidad es 0. Texto fijo sin montos ni datos internos (igual para todos los roles). Nunca lanza error.
export async function barridoRecordatorios(H, ahora, opc) {
  const out = [];
  try {
    const enviar = !(opc && opc.enviar === false); const now = ahora || Date.now();
    const hoy = new Date(now - 108e5).toISOString().slice(0, 10); const prendido = String(process.env.REC_PUSH || "").trim() === "1";
    const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave,valor&clave=like.devped_rec_*&limit=5000`, { headers: H });
    const filas = r.ok ? await r.json() : []; let cts = null;
    for (const f of filas) {
      try {
        const m = /^devped_rec_(?:(dir)|(ct)_([A-Za-z0-9_-]{1,60})|(jefe|est|aud|prop)_([A-Za-z0-9_-]{1,40}))$/.exec(f.clave || ""); const v = f.valor;
        if (!m || !v || typeof v !== "object") continue;
        const n = Math.round(Number(v.cantidad) || 0); if (n < 1) continue;
        if (typeof v.posponer_hasta === "string" && v.posponer_hasta >= hoy) continue; // pospuesto hasta hoy o más adelante
        const rol = m[1] ? "dir" : m[2] ? "ct" : m[4]; let obra = m[5] || "", ctId = m[3] || "";
        if (rol === "ct") { if (!cts) cts = (await leer(H, "ctcods")) || {}; const c = ((cts.items) || []).find((x) => x && x.id === ctId); obra = c && /^[A-Za-z0-9_-]{1,40}$/.test(c.obra || "") ? c.obra : ""; }
        else if (rol === "dir") obra = (v.item && /^[A-Za-z0-9_-]{1,40}$/.test(v.item.obra || "") ? v.item.obra : "");
        const h = { rol, obra, ctId, titulo: "Livella · Para resolver", texto: n === 1 ? "Tenés 1 pendiente para resolver" : "Tenés " + n + " pendientes para resolver", url: (rol === "ct" ? "/contratistas.html" : "/nexo2.html") + "?ir=rec" + (obra ? "&o=" + encodeURIComponent(obra) : "") };
        if (!(enviar && prendido)) { out.push(h); continue; }
        const ck = "cid_recpush_" + f.clave.slice(11); const marca = await leer(H, ck); if (marca && marca.dia === hoy) continue;
        await escribir(H, ck, { dia: hoy, t: now }); // marca escrita antes del aviso
        await avisarRol(H, rol, obra, { title: h.titulo, body: h.texto, tag: "rec-" + f.clave.slice(11) + "-" + hoy, url: h.url }, ctId); out.push(h);
      } catch (e) { /* una fila que falla no frena a las demás */ }
    }
  } catch (e) { /* el barrido del recordatorio nunca rompe nada */ }
  return out;
}
// disparo perezoso: corre el barrido como mucho cada 10 min (última corrida en cid_alerta24_ult, fuera de la copia). Nunca lanza error.
export async function alerta24Perezosa(H, ahora) {
  try {
    const now = ahora || Date.now(); const u = await leer(H, "cid_alerta24_ult");
    if (u && now - Number(u.t || 0) < 10 * 6e4) return 0;
    await escribir(H, "cid_alerta24_ult", { t: now });
    return await barridoAlerta24(H, now);
  } catch (e) { return 0; }
}
// el adicional que manda el contratista entra también en la planilla de Adicionales de NEXO 2 (misma obra, su propio N° correlativo)
// Circuito de aprobación (pedido p8): el adicional / tarea no convencional NUEVO del contratista pasa primero por la jefatura SIN monto (rec.apr.fase = "jefe" | "obs" | "dir").
// Los anteriores no tienen rec.apr y siguen como estaban. La jefatura nunca ve el monto de los del circuito nuevo (ni antes ni después de aprobar).
// pedido Nico 29/12 · punto 3: el adicional que crea Jefatura desde un «Cambio». Jefatura nunca pone ni ve valor: lo pone Dirección (adic_dir_act) y lo aprueba el Estudio (adic_est_act).
// Id fijo por cambio (aj_<cambio>): tocar dos veces o reenviar desde la cola nunca lo duplica.
async function crearAdicJefe(H, obra, cam) {
  const idc = String((cam && cam.id) || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 36); if (!idc) return null;
  const id = "aj_" + idc, clave = "adic_" + obra; const v = await leer(H, clave); const L = (v && v.items) || [];
  const ya = L.find((x) => x.id === id || (x.cambioId && x.cambioId === idc)); if (ya) return { rec: ya, nuevo: false };
  const t = Date.now(), n = String(L.length + 1).padStart(3, "0");
  const f = new Date((cam.t || t) - 108e5).toISOString().slice(0, 10).split("-").reverse().join("/");
  const rec = { id, obra, n, sector: "A definir", descripcionTecnica: String(cam.txt || "").slice(0, 1200), txt: String(cam.txt || "").slice(0, 1200), origen: "Registro del " + f, origenJefe: true, cambioId: idc, estadoJ: "espera_dir", quienProvoco: String(cam.quien || "").slice(0, 120), diasProv: Number(cam.dias) || 0, fotos: (cam.fotos || []).slice(0, 20), docs: (cam.docs || []).slice(0, 5), hist: [{ t, por: "jefe", nom: "Jefatura de obra", tx: "Creado desde un cambio" }], requisitos: [], docsAdjuntos: [], medioPedido: "Registro de obra", solicitadoPor: "Jefatura de obra", incidenciaPlazo: "", diasIncidencia: "", editado: t, creado: t, por: "jefe" };
  L.push(rec); await escribir(H, clave, { items: L.slice(-300) });
  await avisarRol(H, "dir", obra, { title: "Adicional para valorizar", body: String(cam.txt || "").slice(0, 100), tag: "ajv-" + id });
  return { rec, nuevo: true };
}
const ESTJ = { espera_dir: "Espera a Dirección", enviado_est: "Enviado al estudio", aprobado: "Aprobado", observado: "Observado", obs_est: "Observado por el estudio", desestimado: "Desestimado" };
const enCirc = (x) => !!(x && x.apr && x.apr.fase);
const visibleDir = (x) => !enCirc(x) || x.apr.fase === "dir"; // Dirección recibe recién lo aprobado por la jefatura
// Migración (pedido #11): las constancias / adicionales de contratista cargados ANTES del circuito, que Dirección todavía no resolvió (sin res, no cerrados),
// quedan esperando a la jefatura (apr.fase "jefe", sin monto para ella). Los ya resueltos o cerrados siguen en Dirección tal cual. No borra ni cambia ningún otro dato.
const tipoAviso = (t) => ["material", "definicion", "retraso", "otro", "pedmat", "pedplano", "peddef", "noconv"].includes(t); // avisos que cuentan como prueba del cierre semanal (sin montos)
function migraCirc(items) { let n = 0; const t = Date.now(); for (const x of items || []) { if (x && (x.tipo === "adicional" || x.tipo === "noconv") && !x.apr && !x.res && !["cerrado", "rechazado"].includes(x.estado)) { x.apr = { fase: "jefe", t, migrado: true }; n++; } } return n; }
const paraDir = (x) => (x && x.pdfDir ? { ...x, pdf: x.pdfDir } : x); // el PDF con monto es solo para Dirección
const esRestr = (x) => !!(x && (x.tipo === "presupuesto" || x.f7 === true)); // presupuestos y adicionales nuevos (f7): la jefatura y el estudio nunca ven precio ni archivos con monto
function paraJefe(x) {
  const rs = esRestr(x);
  if (!x || typeof x !== "object" || (!rs && !enCirc(x))) return x;
  const { monto, montoOrig, pdfDir, ...r } = x;
  if (rs) { delete r.precio; delete r.montoPedido; if (r.pres && typeof r.pres === "object") { const { monto: m0, precio: p0, incluye: i0, ...pp } = r.pres; r.pres = pp; const fd = (x) => String(x).split("-").reverse().join("/"); r.desc = [pp.dias ? "Días de trabajo: " + pp.dias : "", pp.inicio ? "Empieza: " + fd(pp.inicio) : "", pp.vence ? "Vale hasta: " + fd(pp.vence) : ""].filter(Boolean).join("\n"); } if (r.adic && typeof r.adic === "object") { const { precio: p1, monto: m1, detalle: d1, ...aa } = r.adic; r.adic = aa; r.desc = ["Trabajo hecho: " + (aa.hecho || ""), "Por qué: " + (aa.porque || ""), aa.dias ? "Días de más: " + aa.dias : ""].filter(Boolean).join("\n"); } }
  if ((r.tipo === "adicional" || rs) && !r.pdfSM) delete r.pdf; // un PDF que no se armó «sin monto» no se le muestra a la jefatura
  if (rs && Array.isArray(r.archivos)) r.archivos = r.archivos.map((a) => ({ n: String((a && (a.n || a.nombre)) || "archivo"), oculto: true })); // los archivos (con monto) no se envían: solo el nombre
  if (r.cert) { const { cot, ...c } = r.cert; r.cert = { ...c, sinMonto: true }; }
  if (r.res) { const { monto: m2, montoPedido: m3, ...rs2 } = r.res; if (r.tipo === "presupuesto") delete rs2.cmt; r.res = rs2; }
  if (Array.isArray(r.resHist)) r.resHist = r.resHist.map((h) => { if (!h) return h; const { monto: m4, montoPedido: m5, ...hh } = h; if (r.tipo === "presupuesto") delete hh.cmt; return hh; });
  r.hist = (Array.isArray(r.hist) ? r.hist : []).map((h) => { if (!h || !h.conMonto) return h; const { conMonto, txJefe, ...hh } = h; return { ...hh, tx: txJefe || "" }; });
  return r;
}
async function ctAdicSync(H, rec) {
  try {
    if (!rec || rec.tipo !== "adicional" || !/^[A-Za-z0-9_-]{1,40}$/.test(String(rec.obra || ""))) return;
    if (enCirc(rec) && rec.apr.fase !== "dir") return; // todavía no lo aprobó la jefatura: no entra a la planilla
    const c = rec.cert || {}; const clave = "adic_" + rec.obra; const id = "ct" + String(rec.id).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 36);
    const v = await leer(H, clave); const items = ((v && v.items) || []); const prev = items.find((x) => x.id === id);
    const nro = prev && prev.adicionalNro ? prev.adicionalNro : String(items.reduce((m, x) => Math.max(m, parseInt(x.adicionalNro, 10) || 0), 0) + 1).padStart(3, "0");
    const cot = {}; ["materiales", "manoObra", "equipos", "subcontratos", "otros"].forEach((k) => { const x = (c.cot || {})[k] || {}; cot[k] = { unidad: String(x.u || ""), cant: String(x.c || ""), punit: String(x.p || "") }; });
    if (!rec.cert && rec.monto) cot.otros = { unidad: "gl", cant: "1", punit: String(rec.monto) };
    if (rec.res && (rec.res.acc === "otro" || rec.res.acc === "ok") && Number(rec.res.monto) > 0) { ["materiales", "manoObra", "equipos", "subcontratos"].forEach((k) => { cot[k] = { unidad: "", cant: "", punit: "" }; }); cot.otros = { unidad: "gl", cant: "1", punit: String(Math.round(Number(rec.res.monto))) }; }
    const resDir = rec.res ? ({ ok: "Aprobado", conf: "Aprobado", otro: "Aprobado", obs: "Observado", des: "Rechazado" })[rec.res.acc] : ""; // «Rechazado» es el valor de la planilla para lo desestimado
    const cres = String(c.res && c.res !== "En revisión" ? c.res : "");
    const resFinal = rec.res && rec.res.acc === "des" && (!cres || rec.res.editado) ? "Rechazado" : (cres || resDir || c.res || "En revisión"); // un «Aprobado» previo no se pisa salvo que lo cambie la edición
    const fe = new Date(rec.creado || Date.now()); const iso = new Date(fe.getTime() - 3 * 36e5).toISOString().slice(0, 10);
    const r = {
      id, obra: rec.obra, adicionalNro: nro, ubicacion: String(c.ubic || rec.tarea || ""), fecha: iso, contratista: "Belfast Construction Management", comitente: String(c.comit || ""),
      solicitadoPor: String(c.solic || ""), fechaPedido: String(c.fped || ""), medioPedido: String(c.medio || "Verbal"), requerimiento: String(c.req || ""), tipoAdicional: String(c.tipoAd || "Tarea nueva"),
      descripcionTecnica: rec.desc && String(rec.desc).trim().toLowerCase().startsWith(String(rec.titulo || "").trim().toLowerCase()) ? String(rec.desc) : [rec.titulo, rec.desc].filter(Boolean).join("\n"), modificaCert: !!c.modCert, detalleModificacion: String(c.detMod || ""), docsAdjuntos: Array.isArray(c.docs) ? c.docs : [], identificacionPlanos: "",
      cotiz: cot, incidenciaPlazo: c.plazo === "dias" ? "dias" : "sin", diasIncidencia: c.plazo === "dias" ? String(c.dias || "") : "", validezCotizacion: String(c.validez || "15"), requisitos: Array.isArray(c.reqs) ? c.reqs : [],
      resolucion: String(rec.res && rec.res.editado ? resDir || cres || "En revisión" : resFinal), autorizadoPor: String(c.aut || ""), ctRec: rec.id, ctNum: rec.num || "", fotos: rec.fotos || [], editado: Date.now(), por: "ct",
    };
    const out = items.filter((x) => x.id !== id); out.push(prev ? { ...prev, ...r } : r);
    await escribir(H, clave, { items: out.slice(-300) });
    return id;
  } catch (e) { return; }
}
// certificado de tarea adicional (contratistas): solo datos simples, con tope de tamaño
function certLimpio(c) {
  try {
    const raw = JSON.stringify(c || {}); if (raw.length > 12000) return null;
    const lim = (v, d) => { if (d > 4) return undefined; if (typeof v === "string") return v.slice(0, 3000); if (typeof v === "number" || typeof v === "boolean") return v; if (Array.isArray(v)) return v.slice(0, 40).map((x) => lim(x, d + 1)); if (v && typeof v === "object") { const o = {}; Object.keys(v).slice(0, 40).forEach((k) => { o[String(k).slice(0, 40)] = lim(v[k], d + 1); }); return o; } return undefined; };
    return lim(JSON.parse(raw), 0);
  } catch (e) { return null; }
}
// Espera a que termine de guardarse la respuesta idempotente (cid_) antes de cerrar la función
export default async function handler(req, res) {
  const ctx = {}; req.__cidCtx = ctx;
  await handlerInner(req, res);
  if (ctx.alerta24) { try { await alerta24Perezosa(headers(process.env.SUPABASE_SERVICE_KEY)); } catch (e) {} } // ya respondió: no demora la op
  if (ctx.pend) { try { await ctx.pend; } catch (e) {} }
}
async function handlerInner(req, res) {
  const sk = process.env.SUPABASE_SERVICE_KEY;
  if (!sk) { res.status(500).json({ error: "Falta SUPABASE_SERVICE_KEY en Vercel." }); return; }
  const H = headers(sk);
  const CX = { leer, escribir, H, URL_BASE };
  res.setHeader("Cache-Control", "no-store");
  try {
    // pedido #105 · WhatsApp de Livella: verificación y mensajes entrantes de Meta (el POST de Meta no trae "op")
    if (req.method === "GET" && req.query && req.query["hub.mode"]) {
      const ch = waVerificar(req.query);
      if (ch === null) { res.status(403).send("No autorizado"); return; }
      res.setHeader("Content-Type", "text/plain"); res.status(200).send(ch); return;
    }
    if (req.method === "POST" && req.body && typeof req.body === "object" && req.body.object === "whatsapp_business_account") {
      const r = await waRecibir(H, req.body, req.headers["x-hub-signature-256"], null);
      res.status(r.status || 200).json({ ok: r.status === 200 }); return;
    }
    if (req.method === "GET" && req.query && req.query.stats) {
      // solo conteos (sin nombres ni contenido) para el panel NEXO Control
      res.setHeader("Access-Control-Allow-Origin", "*");
      const cods = await leerCodigos(H);
      const ids = Object.keys(cods.obras || {});
      const ahora = Date.now(), DIA = 864e5, ini = Math.floor((ahora - 108e5) / DIA) * DIA + 108e5;
      const out = { ok: true, obras: ids.length, informes: 0, informesHoy: 0, informes7: 0, avances: 0, avancesHoy: 0, avances7: 0, fotos: 0, ultima: 0, obrasConInforme: 0 };
      for (const id of ids) {
        if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) continue;
        const [iv, av] = await Promise.all([leer(H, "informes_" + id), leer(H, "avances_" + id)]);
        const I = (iv && iv.items) || [], A = (av && av.items) || [];
        if (I.length) out.obrasConInforme++;
        I.forEach((x) => { out.informes++; const t = Number(x.editado) || Number(x.fecha) || 0; if (t >= ini) out.informesHoy++; if (t >= ahora - 7 * DIA) out.informes7++; if (t > out.ultima) out.ultima = t; });
        A.forEach((x) => { out.avances++; out.fotos += (x.fotos || []).length; const t = Number(x.creado) || Number(x.fecha) || 0; if (t >= ini) out.avancesHoy++; if (t >= ahora - 7 * DIA) out.avances7++; });
      }
      const cfgT = await horaCfg(CX); if (cfgT > out.ultima) out.ultima = cfgT;
      res.status(200).json(out);
      return;
    }
    if (req.method === "GET" && req.query && req.query.backup) {
      // copia completa diaria de la base (todas las filas de nexo2_estado), guardada 30 días. La llama el cron de Vercel.
      const cronOk = (process.env.CRON_SECRET && req.headers.authorization === "Bearer " + process.env.CRON_SECRET) || /vercel-cron/i.test(String(req.headers["user-agent"] || ""));
      if (!cronOk) { res.status(403).json({ error: "No autorizado" }); return; }
      const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave,valor&clave=not.like.bk_*&clave=not.like.reg_*&clave=not.like.devped_*&clave=not.like.cid_*&clave=not.like.cad_google*&limit=5000`, { headers: H });
      if (!r.ok) { res.status(502).json({ error: "No se pudo leer la base" }); return; }
      const filas = await r.json();
      const hoy = new Date(Date.now() - 108e5).toISOString().slice(0, 10).replace(/-/g, "");
      await escribir(H, "bk_" + hoy, { t: Date.now(), n: filas.length, filas });
      // FIX-01 · el registro de cambios se conserva 90 días
      try { const lim = new Date(Date.now() - 108e5 - 91 * 864e5).toISOString().slice(0, 10).replace(/-/g, ""); const rr = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave&clave=like.reg_*&limit=5000`, { headers: H }); const regs = rr.ok ? await rr.json() : []; for (const f of regs) { const m = /^reg_.+_(\d{8})$/.exec(f.clave); if (m && m[1] < lim) await fetch(`${URL_BASE}/rest/v1/nexo2_estado?clave=eq.${encodeURIComponent(f.clave)}`, { method: "DELETE", headers: H }); } } catch (e) {}
      // pedido #49 · marcas de idempotencia (cid_): solo se borran las de más de 14 días; ninguna otra clave
      try { const lc = Date.now() - 14 * 864e5; const rc = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave,actualizado&clave=like.cid_*&limit=5000`, { headers: H }); const cs = rc.ok ? await rc.json() : []; for (const f of cs) { if (/^cid_[A-Za-z0-9_-]+$/.test(f.clave) && f.actualizado && Date.parse(f.actualizado) < lc) await fetch(`${URL_BASE}/rest/v1/nexo2_estado?clave=eq.${encodeURIComponent(f.clave)}`, { method: "DELETE", headers: H }); } } catch (e) {}
      const l = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave&clave=like.bk_*`, { headers: H });
      let borradas = 0;
      if (l.ok) {
        const lim = new Date(Date.now() - 108e5 - 30 * 864e5).toISOString().slice(0, 10).replace(/-/g, "");
        for (const x of await l.json()) {
          if (/^bk_\d{8}$/.test(x.clave) && x.clave.slice(3) < lim) { await fetch(`${URL_BASE}/rest/v1/nexo2_estado?clave=eq.${x.clave}`, { method: "DELETE", headers: H }); borradas++; }
        }
      }
      try { await barridoAlerta24(H); } catch (e) { /* la alerta de 24 h nunca rompe la copia */ }
      res.status(200).json({ ok: true, copia: "bk_" + hoy, filas: filas.length, borradas });
      return;
    }
    if (req.method === "GET" && req.query && req.query.alerta24) {
      const cronOk = (process.env.CRON_SECRET && req.headers.authorization === "Bearer " + process.env.CRON_SECRET) || /vercel-cron/i.test(String(req.headers["user-agent"] || ""));
      if (!cronOk) { res.status(403).json({ error: "No autorizado" }); return; }
      let n = 0; try { n = await barridoAlerta24(H); await escribir(H, "cid_alerta24_ult", { t: Date.now() }); } catch (e) { res.status(502).json({ error: "No se pudo correr el barrido" }); return; }
      res.status(200).json({ ok: true, alertas: n }); return;
    }
    if (req.method === "GET" && req.query && req.query.visitas) {
      const cronOk = (process.env.CRON_SECRET && req.headers.authorization === "Bearer " + process.env.CRON_SECRET) || /vercel-cron/i.test(String(req.headers["user-agent"] || ""));
      if (!cronOk) { res.status(403).json({ error: "No autorizado" }); return; }
      let av = []; try { av = await barridoVisitas(H); } catch (e) {}
      res.status(200).json({ ok: true, avisos: av.length }); return;
    }
    if (req.method === "GET" && req.query && req.query.recordatorios) {
      const cronOk = (process.env.CRON_SECRET && req.headers.authorization === "Bearer " + process.env.CRON_SECRET) || /vercel-cron/i.test(String(req.headers["user-agent"] || ""));
      if (!cronOk) { res.status(403).json({ error: "No autorizado" }); return; }
      let av = []; try { av = await barridoRecordatorios(H); } catch (e) {}
      res.status(200).json({ ok: true, avisos: av.length }); return;
    }
    if (req.method === "GET" && req.query && req.query.t) {
      // consulta liviana: solo la versión (para enterarse de cambios en segundos sin bajar todo)
      res.status(200).json({ t: await horaCfg(CX), build: process.env.NEXO_BUILD_TEST || NEXO_BUILD, now: Date.now() });
      return;
    }
    if (req.method === "GET") {
      if (modoExigir()) { // pedido #147: la config de obras solo con credencial por cabeceras
        const hd = req.headers || {};
        const cr0 = { rol: String(hd["x-cred-rol"] || ""), codigo: String(hd["x-cred-cod"] || "") };
        if (!(await puertaCred(await leerCodigos(H), cr0, "", "get_cfg", res))) return;
      }
      let v = await leerCfg(CX);
      if (!v || typeof v.v !== "string") { res.status(200).json({ build: NEXO_BUILD, now: Date.now() }); return; }
      // FIX-01 · recuperación (una sola vez): las 4 obras a las que un aparato desactualizado les volvió a poner sinCrono
      try { if (v._ix && !v._ix.fix2) v = await fix2Recuperar(CX, v); } catch (e) {}
      // aviso interno: alguna fila pasó el 70 % del tope
      const tm = tamanos(v);
      res.status(200).json({ cfg: { t: v.t, v: v.v }, build: process.env.NEXO_BUILD_TEST || NEXO_BUILD, now: Date.now(), ...(tm && tm.pct >= 70 ? { cap: tm } : {}) });
      return;
    }
    if (req.method !== "POST") { res.status(405).json({ error: "Método no permitido" }); return; }
    const b = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    if (typeof b.op === "string" && (b.op.startsWith("ct_") || (b.cred && b.cred.rol === "dir")) && req.__cidCtx) req.__cidCtx.alerta24 = true; // pedido #142 punto 8: barrido perezoso después de responder

    // ===== Idempotencia por `cid` (pedido #49): un reintento con el mismo cid no repite la escritura. Sin cid, el flujo es el de siempre. =====
    // Fila cid_<cid> en nexo2_estado {estado:"en curso"|"hecho", op, t, status, resp}. Solo se guardan como hechas las respuestas 2xx.
    if (typeof b.cid === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(b.cid) && typeof b.op === "string" && !b.op.startsWith("dev_")
        && !/(^|_)(get|list|all|mine|leer|ver|login|resumen|comparar|diag2?|panel|pdf|foto|fotos|planos|up_url|recuperables|log)$/.test(b.op) && !b.op.startsWith("sesion") && b.op !== "mas_cod") {
      const ck = "cid_" + b.cid, ctx = req.__cidCtx || {};
      const previo = await leer(H, ck).catch(() => null);
      if (previo && previo.op !== b.op) { /* cid de otra operación: ejecutar normal, sin marca */ }
      else {
      if (previo && previo.estado === "hecho") {
        res.status(Number(previo.status) || 200).json({ ...(previo.resp && typeof previo.resp === "object" ? previo.resp : { ok: true }), dup: true });
        return;
      }
      if (previo && previo.estado === "en curso" && Date.now() - Number(previo.t || 0) < 60000) {
        res.status(409).json({ error: "en proceso", reintentar: true });
        return;
      }
      const t0 = Date.now(), opN = b.op;
      await escribir(H, ck, { estado: "en curso", op: opN, t: t0 });
      const jsonOrig = res.json.bind(res);
      res.json = (obj) => {
        const st = res.statusCode || 200;
        ctx.pend = (async () => {
          try {
            if (st >= 200 && st < 300) {
              let resp = obj; try { if (JSON.stringify(obj).length > 200000) resp = { ok: true, dup: true }; } catch (e) { resp = { ok: true, dup: true }; }
              await escribir(H, ck, { estado: "hecho", op: opN, t: t0, status: st, resp });
            } else {
              await fetch(`${URL_BASE}/rest/v1/nexo2_estado?clave=eq.${encodeURIComponent(ck)}`, { method: "DELETE", headers: H });
            }
          } catch (e) {}
        })();
        return ctx.pend.then(() => jsonOrig(obj), () => jsonOrig(obj)) && res;
      };
      }
    }

    // Código de MÁS (Compras y CAD Check): lo damos nosotros al cambiar el valor de la suscripción. Solo se guarda la huella; se cambia con MAS_SHA256 en Vercel.
    if (b.op === "mas_cod") {
      const { createHash, timingSafeEqual } = await import("crypto");
      const esp = String(process.env.MAS_SHA256 || "12ea281235477226bbb748262e2d2f964802b883bbe42d53ea036c9f1e55bb8d");
      const got = createHash("sha256").update(String(b.codigo || "").trim().toUpperCase()).digest("hex");
      let ok = got.length === esp.length; try { ok = ok && timingSafeEqual(Buffer.from(got), Buffer.from(esp)); } catch (e) { ok = false; }
      if (!ok) { await new Promise((r) => setTimeout(r, 800)); res.status(403).json({ error: "Código incorrecto" }); return; }
      res.status(200).json({ ok: true }); return;
    }

    // ===== NX-PED · buzón interno de pedidos entre asistentes (solo desarrollo; NO es de las obras ni de los clientes) =====
    // Código propio de desarrollo (distinto de Dirección/Jefatura). Se guarda solo su huella; se puede cambiar con DEV_PEDIDOS_SHA256 en Vercel.
    // Filas aparte en nexo2_estado: devped_p<número>. Quedan fuera de la copia diaria y de la lectura externa (auditoria.js).
    if (typeof b.op === "string" && b.op.startsWith("dev_")) {
      const { createHash, timingSafeEqual } = await import("crypto");
      const esp = String(process.env.DEV_PEDIDOS_SHA256 || "9a979e4eb8f9b1c5532e640cb210e700592431660e6c6e3cbdf0780a1c0d931e");
      const got = createHash("sha256").update(String(b.codigo || "")).digest("hex");
      let ok = got.length === esp.length; try { ok = ok && timingSafeEqual(Buffer.from(got), Buffer.from(esp)); } catch (e) { ok = false; }
      if (!ok) { await new Promise((r) => setTimeout(r, 800)); res.status(403).json({ error: "Código de desarrollo incorrecto" }); return; }
      const ESTADOS = ["pendiente", "en curso", "hecho", "a revisar", "descartado"];
      const cut = (v, n) => String(v == null ? "" : v).slice(0, n);
      const por = cut(b.por, 40) || "dev";
      const listar = async () => {
        const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave,valor&clave=like.devped_p*&limit=2000`, { headers: H });
        if (!r.ok) throw new Error("db " + r.status);
        return (await r.json()).map((x) => x.valor).filter((x) => x && x.numero).sort((a, c) => a.numero - c.numero);
      };
      const clavePed = (n) => "devped_p" + String(n).padStart(5, "0");
      // «Pidió»: Nico / Sebastián. Si no viene, se deduce de quién lo cargó («Claude de Nico» = Nico, «Claude (Sebastián)» = Sebastián).
      const normPidio = (v) => { const t = String(v || "").toLowerCase(); return /sebasti/.test(t) ? "Sebastián" : /nico/.test(t) ? "Nico" : ""; };
      const conPidio = (x) => ({ ...x, pidio: normPidio(x.pidio) || normPidio(x.por) });
      // pedido #105 · números autorizados del WhatsApp de Livella cargados por el equipo de desarrollo (con el código de desarrollo)
      if (b.op === "dev_wa_cargar_test") {
        if (String(b.obra) !== "o5189") { res.status(400).json({ error: "Solo la OBRA DE PRUEBA (o5189)" }); return; }
        const f = await fetch(String(b.url)); if (!f.ok) { res.status(400).json({ error: "no pude bajar la foto" }); return; }
        const buf = Buffer.from(await f.arrayBuffer());
        const r = await waGuardarReg(H, "o5189", "Prueba Clara · por WhatsApp", "Prueba de carga por WhatsApp", [{ tipo: "image/jpeg", b64: buf.toString("base64") }]);
        res.status(200).json({ ok: r.ok, n: r.n, item: r.item }); return;
      }
      if (b.op === "dev_nubelog") { const v = (await leer(H, "nubelog")) || {}; res.status(200).json({ ok: true, l: v.l || [] }); return; }
      if (b.op === "dev_wa_keys") {
        const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave,valor&limit=3000&clave=not.like.audfot_*&clave=not.like.wa_*&clave=not.like.devped_*&clave=not.like.reg_*&clave=not.like.bk_*`, { headers: H }); const L = r.ok ? await r.json() : [];
        const pref = {}; const urls = {};
        for (const x of L) { const k = String(x.clave).replace(/[A-Za-z0-9]{6,}$/, "*").replace(/_o?\d+.*$/, "_*"); pref[k] = (pref[k] || 0) + 1; const j = JSON.stringify(x.valor || ""); const m = j.match(/https:\/\/[^"\\]+/g) || []; if (m.length) { urls[k] = (urls[k] || 0) + m.length; urls[k + "#ej"] = urls[k + "#ej"] || m[0].slice(0, 140); } }
        res.status(200).json({ ok: true, pref, urls }); return;
      }
      if (b.op === "dev_wa_msgs") { const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave,actualizado&clave=like.wa_msg_*&order=actualizado.desc&limit=10`, { headers: H }); res.status(200).json({ ok: true, items: r.ok ? await r.json() : [] }); return; }
      if (b.op === "dev_wa_diag") {
        const tk = process.env.LIVELLA_WA_TOKEN, W = (/^\d{10,20}$/.test(String(b.waba || "")) ? String(b.waba) : process.env.LIVELLA_WA_WABA_ID), P = process.env.LIVELLA_WA_PHONE_ID, G = "https://graph.facebook.com/v25.0", hh = { Authorization: "Bearer " + tk };
        const g = async (u, o) => { try { const r = await fetch(G + u, { ...(o || {}), headers: hh }); return { st: r.status, d: await r.json() }; } catch (e) { return { err: String(e.message) }; } };
        const out = { env: { tk: !!tk, waba: !!W, phone: !!P } };
        if (tk && W) {
          if (b.subscribe) out.subscribe = await g(`/${W}/subscribed_apps`, { method: "POST" });
          if (b.cfg) out.cfg = await g(`/${P}?fields=webhook_configuration,is_official_business_account,messaging_limit_tier,health_status`);
          if (b.owned) { out.owned = await g(`/1657059819530809/owned_whatsapp_business_accounts?fields=id,name,account_review_status`); out.client = await g(`/1657059819530809/client_whatsapp_business_accounts?fields=id,name`); out.me = await g(`/me/assigned_whatsapp_business_accounts?fields=id,name`); }
          if (b.scopes) { const d = await g(`/debug_token?input_token=${encodeURIComponent(tk)}&access_token=${encodeURIComponent(tk)}`); out.scopes = d.d && d.d.data ? { app: d.d.data.app_id, type: d.d.data.type, scopes: d.d.data.scopes, gran: d.d.data.granular_scopes } : d; out.wabaEnv = W; }
          out.subscribed = await g(`/${W}/subscribed_apps`);
          out.phone = await g(`/${P}?fields=display_phone_number,verified_name,status,name_status,quality_rating,platform_type,code_verification_status,account_mode,throughput`);
        }
        res.status(200).json({ ok: true, ...out }); return;
      }
      if (b.op === "dev_wa_log") { res.status(200).json({ ok: true, items: (await waLogGet(H)).slice(0, 30) }); return; }
      if (b.op === "dev_wa_aut_get") { res.status(200).json({ ok: true, items: await waAutGet(H) }); return; }
      if (b.op === "dev_wa_aut_set") { res.status(200).json({ ok: true, items: await waAutSet(H, b.items) }); return; }
      if (b.op === "dev_ping") { res.status(200).json({ ok: true }); return; }
      if (b.op === "dev_cola_get") { res.status(200).json({ ok: true, v: (await leer(H, "devped_coladiag")) || null }); return; }
      // pedido #131 · borrar la OBRA DE PRUEBA (o5189) y las filas propias que generó. Pedido por Sebastián. {dry:true} solo lista. Solo esa obra; no toca copias diarias (bk_*).
      if (b.op === "dev_borrar_prueba") {
        const ID = "o5189"; const out = { ok: true, dry: !!b.dry, filas: [], cfg: {} };
        const lf = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave&clave=like.*${ID}*`, { headers: H });
        const filas = lf.ok ? (await lf.json()).map((x) => x.clave).filter((k) => !/^bk_/.test(k) && !/^devped_/.test(k)) : [];
        out.filas = filas;
        const cur = await leerCfg(CX); let C = {}; try { C = cur && cur.v ? JSON.parse(cur.v) : {}; } catch { C = {}; }
        C.nuevas = Array.isArray(C.nuevas) ? C.nuevas : []; C.delN = Array.isArray(C.delN) ? C.delN : [];
        const hay = C.nuevas.some((x) => x && x.id === ID); out.cfg = { esta_en_config: hay };
        if (!b.dry) {
          let borradas = 0;
          for (const k of filas) { const d = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?clave=eq.${encodeURIComponent(k)}`, { method: "DELETE", headers: H }); if (d.ok) borradas++; }
          out.filas_borradas = borradas;
          if (hay) {
            C.nuevas = C.nuevas.filter((x) => !(x && x.id === ID)); if (!C.delN.includes(ID)) C.delN.push(ID);
            const t = Math.max(Date.now(), (cur && Number(cur.t) || 0) + 1);
            const w = await escribirCfg(CX, cur, JSON.stringify(C), t, null); out.cfg.guardado = !!w.ok;
          }
        }
        res.status(200).json(out); return;
      }
      // Control rápido de sincronización (lo usa Sofía): latidos de la base y de Storage, ida y vuelta con una fila propia
      // «devped_sincro_<ts>» (queda fuera de las copias, igual que el buzón) (no es de ninguna obra; se borra al terminar) y datos recientes. Solo lectura sobre las obras.
      if (b.op === "dev_sync") {
        const out = { ok: true, t: new Date().toISOString(), base: {}, storage: {}, ida_vuelta: {}, ultimos_cambios: [] };
        try {
          const t0 = Date.now();
          const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave,actualizado&order=actualizado.desc&limit=8`, { headers: H });
          out.base = { ok: r.ok, status: r.status, ms: Date.now() - t0 };
          if (r.ok) out.ultimos_cambios = (await r.json()).filter((x) => !/^devped_/.test(x.clave)).slice(0, 5).map((x) => ({ clave: String(x.clave).replace(/_[0-9a-f-]{8,}.*$/, "_…"), actualizado: x.actualizado }));
        } catch (e) { out.base = { ok: false, error: String(e.message || e) }; }
        try {
          const t0 = Date.now();
          const r = await fetch(`${URL_BASE}/storage/v1/object/list/nexo2-fotos`, { method: "POST", headers: H, body: JSON.stringify({ prefix: "devped/", limit: 1, offset: 0 }) });
          out.storage = { ok: r.ok, status: r.status, ms: Date.now() - t0 };
        } catch (e) { out.storage = { ok: false, error: String(e.message || e) }; }
        try {
          const k = "devped_sincro_" + Date.now(), marca = "sincro-" + Math.random().toString(36).slice(2, 10), t0 = Date.now();
          await escribir(H, k, { marca });
          const v = await leer(H, k);
          out.ida_vuelta = { ok: !!(v && v.marca === marca), ms: Date.now() - t0 };
          const d = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?clave=eq.${encodeURIComponent(k)}`, { method: "DELETE", headers: H });
          out.ida_vuelta.borrada = d.ok;
        } catch (e) { out.ida_vuelta = { ok: false, error: String(e.message || e) }; }
        /* pedido #128: tamaño de la configuración de obras. Más de ~4 MB se acerca al tope de respuesta de Vercel (4,5 MB) y los aparatos dejarían de bajar las obras */
        try {
          const c = await leerCfg(CX); const n = c && typeof c.v === "string" ? c.v.length : 0;
          out.cfg = { caracteres: n, aviso: n > 3_500_000 ? "CRÍTICO: mover respaldos (resp) fuera de la config" : n > 2_800_000 ? "atención: la config crece, planificar mover respaldos (resp)" : "ok" };
          if (n > 3_500_000) out.ok = false;
        } catch (e) { out.cfg = { error: String(e.message || e) }; }
        out.ok = !!(out.ok && out.base.ok && out.storage.ok && out.ida_vuelta.ok);
        res.status(200).json(out); return;
      }
      // Adjuntos (imágenes y PDF) en pedidos y respuestas. Se guardan en el mismo bucket de fotos de Nexo (nexo2-fotos/devped/...).
      // Formato de «adjuntos» en dev_add / dev_resp (hasta 10): lista de
      //   { "nombre": "captura.png", "tipo": "image/png", "base64": "<contenido en base64, sin el prefijo data:>" }   (se sube en el servidor; máx. ~3 MB por archivo)
      //   { "url": "https://…/nexo2-fotos/devped/…", "nombre": "x.png", "tipo": "image/png" }                        (ya subido con dev_subir)
      //   o directamente un texto con la URL.
      const EXT_ADJ = /^(jpg|jpeg|png|webp|gif|pdf)$/;
      const extAdj = (nm, tp) => { const e = ((/\.([A-Za-z0-9]{1,5})$/.exec(String(nm || "")) || [])[1] || "").toLowerCase(); if (EXT_ADJ.test(e)) return e === "jpeg" ? "jpg" : e; const t = String(tp || "").toLowerCase(); return t === "application/pdf" ? "pdf" : t === "image/png" ? "png" : t === "image/webp" ? "webp" : t === "image/gif" ? "gif" : /^image\//.test(t) ? "jpg" : ""; };
      const firmarAdj = async (ext) => {
        const path = `devped/adj-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const f1 = () => fetch(`${URL_BASE}/storage/v1/object/upload/sign/nexo2-fotos/${path}`, { method: "POST", headers: H, body: "{}" });
        let r = await f1();
        if (!r.ok) { await fetch(`${URL_BASE}/storage/v1/bucket`, { method: "POST", headers: H, body: JSON.stringify({ id: "nexo2-fotos", name: "nexo2-fotos", public: true }) }); r = await f1(); }
        if (!r.ok) throw new Error("No se pudo preparar la subida");
        const j = await r.json(); const rel = String(j.url || "");
        const up = rel.startsWith("http") ? rel : rel ? `${URL_BASE}/storage/v1${rel.startsWith("/") ? "" : "/"}${rel}` : j.token ? `${URL_BASE}/storage/v1/object/upload/sign/nexo2-fotos/${path}?token=${j.token}` : "";
        if (!up) throw new Error("No se pudo preparar la subida");
        return { up, pub: NEW_PUB + path };
      };
      const MIME_ADJ = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", pdf: "application/pdf" };
      const procAdj = async (arr) => {
        const L = (Array.isArray(arr) ? arr : []).slice(0, 10), out = [];
        for (let a of L) {
          if (typeof a === "string") a = { url: a };
          if (!a || typeof a !== "object") continue;
          a = { ...a, url: a.url || a.u, nombre: a.nombre || a.n, tipo: a.tipo || a.t };
          if (a.url) { const u = String(a.url); if (!/^https:\/\//.test(u)) throw new Error("URL de adjunto inválida"); out.push({ u: cut(u, 500), n: cut(a.nombre || u.split("/").pop(), 120), t: cut(a.tipo || "", 60) }); continue; }
          if (a.base64) {
            const ext = extAdj(a.nombre, a.tipo); if (!ext) throw new Error("Adjunto no permitido (solo PNG, JPG, WEBP, GIF o PDF): " + cut(a.nombre, 60));
            const buf = Buffer.from(String(a.base64).replace(/^data:[^,]*,/, ""), "base64"); if (!buf.length || buf.length > 3.2e6) throw new Error("Adjunto vacío o mayor a 3 MB: usá dev_subir para archivos grandes");
            const { up, pub } = await firmarAdj(ext);
            const r = await fetch(up, { method: "PUT", headers: { "Content-Type": MIME_ADJ[ext] }, body: buf }); if (!r.ok) throw new Error("No se pudo subir el adjunto (HTTP " + r.status + ")");
            out.push({ u: pub, n: cut(a.nombre || "adjunto." + ext, 120), t: MIME_ADJ[ext] });
          }
        }
        return out;
      };
      if (b.op === "dev_subir") {
        const ext = extAdj(b.nombre, b.tipo); if (!ext) { res.status(400).json({ error: "Solo PNG, JPG, WEBP, GIF o PDF" }); return; }
        if (!(Number(b.size) > 0 && Number(b.size) <= 25e6)) { res.status(400).json({ error: "El archivo debe pesar hasta 25 MB" }); return; }
        try { const { up, pub } = await firmarAdj(ext); res.status(200).json({ ok: true, up, pub, tipo: MIME_ADJ[ext] }); } catch (e) { res.status(502).json({ error: String(e.message || e) }); }
        return;
      }
      if (b.op === "dev_list") {
        let L = (await listar()).map(conPidio);
        if (b.pidio && normPidio(b.pidio)) L = L.filter((x) => x.pidio === normPidio(b.pidio));
        if (b.estado && ESTADOS.includes(b.estado)) L = L.filter((x) => x.estado === b.estado);
        if (!b.completo) L = L.map((x) => ({ ...x, texto: cut(x.texto, 400), respuestas: undefined, nResp: (x.respuestas || []).length }));
        res.status(200).json({ ok: true, items: L }); return;
      }
      if (b.op === "dev_get") {
        const v = await leer(H, clavePed(Number(b.numero) || 0));
        if (!v) { res.status(404).json({ error: "No existe ese pedido" }); return; }
        res.status(200).json({ ok: true, item: conPidio(v) }); return;
      }
      if (b.op === "dev_add") {
        const titulo = cut(b.titulo, 160).trim(), texto = cut(b.texto, 60000).trim();
        if (!titulo || !texto) { res.status(400).json({ error: "Falta el título o el texto" }); return; }
        let adj = []; try { adj = await procAdj(b.adjuntos); } catch (e) { res.status(400).json({ error: String(e.message || e) }); return; }
        const L = await listar(); const numero = (L.length ? L[L.length - 1].numero : 0) + 1;
        const it = { id: "p" + numero, numero, titulo, texto, app: cut(b.app, 40) || "Nexo 2", prioridad: b.prioridad === "alta" ? "alta" : "normal", estado: "pendiente", creado: Date.now(), por, pidio: normPidio(b.pidio) || normPidio(por), respuestas: [] };
        if (adj.length) it.adjuntos = adj;
        if (b.estado === "hecho" && b.creado_ts) { it.creado = Number(b.creado_ts) || it.creado; } // historial cargado a posteriori
        if (b.estado === "hecho") { it.estado = "hecho"; if (b.respuesta) it.respuestas.push({ t: Date.now(), por, texto: cut(b.respuesta, 20000), version: cut(b.version, 40) }); }
        await escribir(H, clavePed(numero), it);
        res.status(200).json({ ok: true, item: conPidio(it) }); return;
      }
      if (b.op === "dev_resp") {
        const k = clavePed(Number(b.numero) || 0); const it = await leer(H, k);
        if (!it) { res.status(404).json({ error: "No existe ese pedido" }); return; }
        const texto = cut(b.texto, 20000).trim(); const est = b.estado ? String(b.estado) : "";
        if (est && !ESTADOS.includes(est)) { res.status(400).json({ error: "Estado inválido" }); return; }
        const pd = normPidio(b.pidio); if (pd) it.pidio = pd;
        let adj = []; try { adj = await procAdj(b.adjuntos); } catch (e) { res.status(400).json({ error: String(e.message || e) }); return; }
        if (!texto && !est && !pd && !adj.length) { res.status(400).json({ error: "Nada para guardar" }); return; }
        it.respuestas = Array.isArray(it.respuestas) ? it.respuestas : [];
        if (texto || adj.length) it.respuestas.push({ t: Date.now(), por, texto: texto || "(adjuntos)", version: cut(b.version, 40), ...(adj.length ? { adjuntos: adj } : {}) });
        if (est && est !== it.estado) { it.respuestas.push({ t: Date.now(), por, texto: "Estado: " + it.estado + " → " + est, version: "", sis: true }); it.estado = est; }
        it.respuestas = it.respuestas.slice(-300); it.editado = Date.now();
        await escribir(H, k, it);
        res.status(200).json({ ok: true, item: conPidio(it) }); return;
      }
      res.status(400).json({ error: "Operación inválida" }); return;
    }

    // ===== Paseo Colón · presupuesto y cronograma sincronizados entre dispositivos (último cambio gana) =====
    const pcKey = b.app === "industria" ? "industria_db" : b.app === "barracas" ? "barracas_db" : b.app === "casa" ? "casa_db" : b.app === "canning" ? "canning_db" : b.app === "milanocasa" ? "milanocasa_db" : "paseocolon_db";
    if (b.op === "pc_diag") {
      // resumen (sin contenido) de las visitas guardadas en la base, sus copias y los archivos subidos, para diagnosticar pérdidas
      const res1 = (d) => { try { const n = JSON.parse(d.v); return { t: d.t, kb: Math.round(d.v.length / 1024), visDel: (n.obras || []).map((o) => o.visDel || []), vis: (n.obras || []).map((o) => (o.vis || []).map((v) => [v.id, v.f, String(v.notas || "").length + String(v.tar || "").length + String(v.dem || "").length + String(v.cons || "").length + String(v.tec || "").length, (v.fotos || []).length, (v.aud || []).length, (v.videos || []).length, (v.del || []).length])) }; } catch (e) { return { err: e.message }; } };
      const out = {};
      for (const k of [pcKey, pcKey + "_prev", ...Array.from({ length: 24 }, (_, h) => pcKey + "_h" + h)]) { const d = await leer(H, k).catch(() => null); if (d && d.v) out[k] = res1(d); }
      for (const pre of [b.app + "/", b.app]) {
        const r = await fetch(`${URL_BASE}/storage/v1/object/list/nexo2-fotos`, { method: "POST", headers: H, body: JSON.stringify({ prefix: pre, limit: 1000, offset: 0, sortBy: { column: "created_at", order: "desc" } }) });
        const j = await r.json().catch(() => null);
        out["st_" + pre] = { s: r.status, n: Array.isArray(j) ? j.length : j, top: Array.isArray(j) ? j.slice(0, 60).map((x) => x.name) : null };
      }
      res.status(200).json(out); return;
    }
    if (b.op === "pc_diag2") {
      // solo cantidades (sin importes): cuántos rubros, ítems y compras con monto tiene cada copia
      const out = {};
      for (const k of [pcKey, pcKey + "_prev", ...Array.from({ length: 24 }, (_, h) => pcKey + "_h" + h)]) {
        const d = await leer(H, k).catch(() => null);
        if (!d || !d.v) continue;
        try { const n = JSON.parse(d.v); out[k] = { t: d.t, iso: new Date(Number(d.t)).toISOString(), obras: (n.obras || []).map((o) => ({ rubConMonto: (o.rub || []).filter((r) => r.m || r.e).length, intConMonto: (o.int || []).reduce((a2, g) => a2 + (g.items || []).filter((i) => i.m || i.e).length, 0), comprasConPrecio: (o.compras || []).filter((c) => c.pu).length, compras: (o.compras || []).length, cotiz: (o.cotiz || []).length, cfv: ((o.cf || {}).v || []).length, gg: o.gg || 0, rz: o.rz })) }; } catch {}
      }
      res.status(200).json(out); return;
    }
    if (b.op === "pc_restaurar") {
      // vuelve los montos (presupuesto, compras, pagos, cash flow) desde una copia; deja intactas las visitas y lo demás. Solo si hoy está en cero.
      if (pcKey !== "barracas_db" || !/^_(prev|h\d{1,2})$/.test(String(b.de || ""))) { res.status(400).json({ error: "Copia inválida" }); return; }
      const cur = await leer(H, pcKey), cop = await leer(H, pcKey + b.de).catch(() => null);
      if (!cur || !cur.v || !cop || !cop.v) { res.status(404).json({ error: "No hay copia" }); return; }
      const n = JSON.parse(cur.v), o2 = JSON.parse(cop.v);
      const cuenta = (d) => (d.obras || []).reduce((a2, o) => a2 + (o.rub || []).filter((r) => r.m || r.e).length + (o.compras || []).filter((c) => c.pu).length, 0);
      if (cuenta(n) > 0) { res.status(409).json({ error: "La nube ya tiene montos; no se pisa" }); return; }
      if (cuenta(o2) === 0) { res.status(409).json({ error: "Esa copia no tiene montos" }); return; }
      const CAMPOS = ["rub", "int", "compras", "cot", "m2c", "m2v", "gg", "ut", "imp", "lote", "plus", "zona", "cotiz", "cotped", "cotcmp", "cf", "hot", "pub"];
      (n.obras || []).forEach((o, i) => { const so = (o2.obras || [])[i]; if (!so) return; CAMPOS.forEach((k) => { if (so[k] !== undefined) o[k] = JSON.parse(JSON.stringify(so[k])); }); });
      await escribir(H, pcKey + "_prev", cur);
      const nv = { t: Date.now(), v: JSON.stringify(n) };
      await escribir(H, pcKey, nv);
      res.status(200).json({ ok: true, restaurado: cuenta(n) }); return;
    }
    if (b.op === "pc_get") {
      let v = await leer(H, pcKey);
      // una sola vez: recupera visitas, fotos, audios y videos que un equipo desactualizado haya pisado
      if (v && v.v && pcKey === "barracas_db" && !String(v.v).includes('"_recVis":2')) {
        try {
          const n = JSON.parse(v.v); let ch = false;
          const fuentes = [await leer(H, pcKey + "_prev")];
          for (let h = 0; h < 24; h++) fuentes.push(await leer(H, pcKey + "_h" + h).catch(() => null));
          for (const f of fuentes) { if (f && f.v) { try { if (unirVisitas(n, JSON.parse(f.v))) ch = true; } catch {} } }
          if (await recuperarArchivos(H, "barracas", n).catch(() => 0)) ch = true;
          n._recVis = 2; const t = ch ? Date.now() : Number(v.t) || Date.now();
          const nv = { t, v: JSON.stringify(n) };
          if (ch) await escribir(H, pcKey + "_prev", v);
          await escribir(H, pcKey, nv); v = nv;
        } catch {}
      }
      if (v && v.v && pcKey === "barracas_db" && !String(v.v).includes('"_dedup":1')) {
        try { const n = JSON.parse(v.v); sinRepetidos(n); n._dedup = 1; const nv = { t: Date.now(), v: JSON.stringify(n) }; await escribir(H, pcKey + "_prev", v); await escribir(H, pcKey, nv); v = nv; } catch {}
      }
      // una sola vez: saca la visita de prueba del 15/11 que la recuperación había vuelto a traer (ya estaba borrada)
      if (v && v.v && pcKey === "barracas_db" && !String(v.v).includes('"_fixVr":1')) {
        try {
          const n = JSON.parse(v.v);
          (n.obras || []).forEach((o) => { const fu = (o.vis || []).filter((x) => /^vr\d{8}$/.test(x.id || "") && (x.fotos || []).concat(x.aud || [], x.videos || []).every((y) => /^[fav]r\d+$/.test(y.id || ""))); if (fu.length) { o.visDel = [...new Set([...(o.visDel || []), ...fu.map((x) => x.id)])]; o.vis = o.vis.filter((x) => !fu.includes(x)); } });
          n._fixVr = 1; const nv = { t: Date.now(), v: JSON.stringify(n) };
          await escribir(H, pcKey + "_prev", v); await escribir(H, pcKey, nv); v = nv;
        } catch {}
      }
      res.status(200).json({ ok: true, doc: v || null }); return;
    }
    if (b.op === "pc_put") {
      if (typeof b.v !== "string" || b.v.length > 4_000_000 || typeof b.t !== "number") { res.status(400).json({ error: "Datos inválidos" }); return; }
      const cur = await leer(H, pcKey);
      if (cur && Number(cur.t) > b.t) { res.status(409).json({ error: "Hay una versión más nueva", doc: cur }); return; }
      // guardia: un equipo viejo o vacío no puede pisar con ceros un presupuesto ya cargado
      if (pcKey === "barracas_db" && cur && cur.v) {
        try {
          const cuenta = (d) => (d.obras || []).reduce((a2, o) => a2 + (o.rub || []).filter((r) => r.m || r.e).length + (o.compras || []).filter((c) => c.pu).length + (o.int || []).reduce((a3, gr) => a3 + (gr.items || []).filter((i) => i.m || i.e).length, 0), 0);
          if (cuenta(JSON.parse(cur.v)) >= 3 && cuenta(JSON.parse(b.v)) === 0) { res.status(409).json({ error: "Ese equipo tiene el presupuesto vacío; se conserva el de la nube", doc: cur }); return; }
        } catch {}
      }
      let v = b.v, t = b.t, unido = false;
      // lo que viene nunca borra visitas, fotos, audios ni videos que ya estaban (salvo los que se borraron a propósito)
      if (cur && cur.v && cur.v !== b.v) {
        try { const n = JSON.parse(b.v); const u1 = unirVisitas(n, JSON.parse(cur.v)), u2 = sinRepetidos(n); if (u1 || u2) { v = JSON.stringify(n); t = Date.now(); unido = true; } } catch {}
        await escribir(H, pcKey + "_prev", cur);
        // copia por hora (las últimas 24 horas) para poder volver atrás
        const hs = "_h" + new Date().getUTCHours(); const hc = await leer(H, pcKey + hs).catch(() => null);
        if (!hc || Date.now() - Number(hc.t || 0) > 3600e3) await escribir(H, pcKey + hs, cur).catch(() => {});
      }
      await escribir(H, pcKey, { t, v });
      res.status(200).json(unido ? { ok: true, doc: { t, v } } : { ok: true }); return;
    }

    // ===== Pedidos de cotización a proveedores (link público "Cotizador Belfast") =====
    // El proveedor solo puede ver el pedido (cz_ver) y enviar su cotización (cz_resp). Leer las respuestas pide la clave k del pedido.
    // ===== Barracas · paneles de solo lectura (Estudio y Cliente): devuelve una copia SIN datos internos =====
    if (b.op === "bar_panel") {
      const k = String(b.k || "");
      const cur = await leer(H, "barracas_db");
      let n = null; try { n = cur && cur.v ? JSON.parse(cur.v) : null; } catch { n = null; }
      const pn = (n && n.panel) || {};
      const rol = /^[a-z0-9]{16,40}$/.test(k) ? (k === pn.e ? "estudio" : k === pn.c ? "cliente" : "") : "";
      if (!rol || !n || !Array.isArray(n.obras)) { await new Promise((r) => setTimeout(r, 500)); res.status(403).json({ error: "Link inválido" }); return; }
      const obras = n.obras.map((o) => {
        const cf = o.cf || {};
        return {
          nombre: o.nombre, rv: o.rv, rz: 99, rub: (o.rub || []).map((r) => ({ n: r.n, m: 0, e: 0 })), int: [], compras: [],
          gg: 0, ut: 0, imp: 0, cot: 0, m2c: o.m2c || 0, m2v: o.m2v || 0, lote: 0, plus: 0, zona: 0,
          pre: rol === "estudio" ? o.pre : undefined,
          cf: { ini: cf.ini, n: cf.n, curva: cf.curva, v: cf.v, it: cf.it, bx: cf.bx, es: cf.es, av: cf.av, esI: cf.esI, avI: cf.avI, pre: 100, ant: 0, cuo: 0, stop: 0 },
          seg: { it: ((o.seg && o.seg.it) || []).filter((x) => rol === "estudio" || x.k !== "a") },
          pub: rol === "estudio" ? (o.pub || null) : null,
        };
      });
      res.status(200).json({ ok: true, rol, t: cur.t, db: { obras, act: Math.min(Number(n.act) || 0, obras.length - 1) } }); return;
    }
    if (b.op === "push_key") { const { pub } = await pushLib(H); res.status(200).json({ ok: true, pub }); return; }
    if (typeof b.op === "string" && b.op.startsWith("cz_")) {
      const id = String(b.id || "");
      if (!/^[a-z0-9]{10,24}$/.test(id)) { res.status(400).json({ error: "Pedido inválido" }); return; }
      const K = "cotped_" + id;
      const cur = await leer(H, K);
      if (b.op === "cz_crear") {
        if (typeof b.k !== "string" || b.k.length < 10 || b.k.length > 60 || JSON.stringify(b.ped || {}).length > 60000) { res.status(400).json({ error: "Datos inválidos" }); return; }
        if (cur && cur.k !== b.k) { res.status(403).json({ error: "No autorizado" }); return; }
        await escribir(H, K, { k: b.k, ped: b.ped || {}, resps: (cur && cur.resps) || [], subs: (cur && cur.subs) || [], cerrado: !!b.cerrado, t: Date.now() });
        res.status(200).json({ ok: true }); return;
      }
      if (!cur) { res.status(404).json({ error: "El pedido no existe" }); return; }
      if (b.op === "cz_up_url") {
        // el proveedor sube su presupuesto (PDF o foto) desde la página del link
        if (cur.cerrado) { res.status(403).json({ error: "Este pedido ya está cerrado" }); return; }
        const nm = String(b.name || "").slice(0, 120), sz = Number(b.size) || 0;
        if (sz <= 0 || sz > 25e6) { res.status(400).json({ error: "El archivo debe pesar hasta 25 MB" }); return; }
        const ext = ((/\.([A-Za-z0-9]{1,5})$/.exec(nm) || [])[1] || "").toLowerCase();
        if (!/^(pdf|jpg|jpeg|png|webp|heic|xls|xlsx|doc|docx)$/.test(ext)) { res.status(400).json({ error: "Subí el presupuesto en PDF, foto, Excel o Word" }); return; }
        const path = `cotiz/${id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const firmar = () => fetch(`${URL_BASE}/storage/v1/object/upload/sign/nexo2-fotos/${path}`, { method: "POST", headers: H, body: "{}" });
        let r = await firmar();
        if (!r.ok) { await fetch(`${URL_BASE}/storage/v1/bucket`, { method: "POST", headers: H, body: JSON.stringify({ id: "nexo2-fotos", name: "nexo2-fotos", public: true }) }); r = await firmar(); }
        if (!r.ok) { res.status(502).json({ error: "No se pudo preparar la subida" }); return; }
        const j = await r.json(); const rel = String(j.url || "");
        const up = rel.startsWith("http") ? rel : rel ? `${URL_BASE}/storage/v1${rel.startsWith("/") ? "" : "/"}${rel}` : j.token ? `${URL_BASE}/storage/v1/object/upload/sign/nexo2-fotos/${path}?token=${j.token}` : "";
        if (!up) { res.status(502).json({ error: "No se pudo preparar la subida" }); return; }
        res.status(200).json({ ok: true, up, pub: NEW_PUB + path }); return;
      }
      if (b.op === "cz_ver") { res.status(200).json({ ok: true, ped: cur.ped || {}, cerrado: !!cur.cerrado }); return; }
      if (b.op === "cz_resp") {
        if (cur.cerrado) { res.status(403).json({ error: "Este pedido ya está cerrado" }); return; }
        const r = b.resp || {};
        if (typeof r !== "object" || JSON.stringify(r).length > 40000 || !String(r.prov || "").trim()) { res.status(400).json({ error: "Datos inválidos" }); return; }
        if ((cur.resps || []).length >= 20) { res.status(429).json({ error: "El pedido ya recibió el máximo de cotizaciones" }); return; }
        cur.resps = [...(cur.resps || []), { ...r, rid: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), t: Date.now() }];
        await escribir(H, K, cur);
        try {
          if ((cur.subs || []).length) {
            const vivos = await pushEnviar(H, cur.subs, { title: "Nueva cotización", body: String(r.prov).trim().slice(0, 60) + " cotizó " + String((cur.ped && cur.ped.g) || "tu pedido").slice(0, 80), url: (typeof (cur.ped && cur.ped.url) === "string" && /^\/[a-z0-9._-]+\.html$/.test(cur.ped.url)) ? cur.ped.url : "/correo-barracas.html", tag: "cz-" + id });
            if (vivos.length !== cur.subs.length) { const c2 = await leer(H, K); if (c2) { c2.subs = vivos; await escribir(H, K, c2); } }
          }
        } catch {}
        res.status(200).json({ ok: true }); return;
      }
      if (b.op === "cz_sub") {
        if (cur.k !== b.k) { res.status(403).json({ error: "No autorizado" }); return; }
        const sb = b.sub || {};
        if (typeof sb.endpoint !== "string" || !/^https:\/\//.test(sb.endpoint) || sb.endpoint.length > 1000 || !sb.keys || typeof sb.keys.p256dh !== "string" || typeof sb.keys.auth !== "string") { res.status(400).json({ error: "Suscripción inválida" }); return; }
        const lim = { endpoint: sb.endpoint, keys: { p256dh: sb.keys.p256dh.slice(0, 200), auth: sb.keys.auth.slice(0, 100) } };
        cur.subs = [...(cur.subs || []).filter((x) => x.endpoint !== lim.endpoint), lim].slice(-10);
        if (b.quitar) cur.subs = cur.subs.filter((x) => x.endpoint !== lim.endpoint);
        await escribir(H, K, cur);
        res.status(200).json({ ok: true }); return;
      }
      if (b.op === "cz_leer") {
        if (cur.k !== b.k) { res.status(403).json({ error: "No autorizado" }); return; }
        res.status(200).json({ ok: true, resps: cur.resps || [] }); return;
      }
      res.status(400).json({ error: "Operación inválida" }); return;
    }

    if (b.op === "bar_up_url") {
      // Barracas · Visita: URL firmada de subida directa (fotos y audio de la visita)
      if (b.app !== "barracas" && b.app !== "paseo" && b.app !== "milanocasa" && b.app !== "casa" && b.app !== "industria") { res.status(400).json({ error: "App inválida" }); return; }
      const nm = String(b.name || "").slice(0, 120), sz = Number(b.size) || 0;
      if (sz <= 0 || sz > 50e6) { res.status(400).json({ error: "El archivo debe pesar entre 1 byte y 50 MB" }); return; }
      const ext = ((/\.([A-Za-z0-9]{1,5})$/.exec(nm) || [])[1] || "bin").toLowerCase();
      if (!/^(jpg|jpeg|png|webp|webm|m4a|mp4|mov|ogg|mp3|wav|pdf|heic|xls|xlsx|csv|doc|docx|dwg|dxf|zip)$/.test(ext)) { res.status(400).json({ error: "Tipo de archivo no permitido" }); return; }
      const path = `${b.app === "industria" ? "industria" : b.app === "paseo" ? "paseo" : b.app === "milanocasa" ? "milanocasa" : b.app === "casa" ? "casa" : "barracas"}/${String(b.pref || "adj").replace(/[^a-z]/g, "").slice(0, 8) || "adj"}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const firmar = () => fetch(`${URL_BASE}/storage/v1/object/upload/sign/nexo2-fotos/${path}`, { method: "POST", headers: H, body: "{}" });
      let r = await firmar();
      if (!r.ok) { await fetch(`${URL_BASE}/storage/v1/bucket`, { method: "POST", headers: H, body: JSON.stringify({ id: "nexo2-fotos", name: "nexo2-fotos", public: true }) }); r = await firmar(); }
      if (!r.ok) { res.status(502).json({ error: "No se pudo preparar la subida" }); return; }
      const j = await r.json(); const rel = String(j.url || "");
      const up = rel.startsWith("http") ? rel : rel ? `${URL_BASE}/storage/v1${rel.startsWith("/") ? "" : "/"}${rel}` : j.token ? `${URL_BASE}/storage/v1/object/upload/sign/nexo2-fotos/${path}?token=${j.token}` : "";
      if (!up) { res.status(502).json({ error: "No se pudo preparar la subida" }); return; }
      res.status(200).json({ ok: true, up, pub: NEW_PUB + path }); return;
    }

    // FIX-01 · guardado por cambios (la única forma de guardar la configuración desde la app)
    if (b.op === "cfg_ops") {
      const BMIN = process.env.NEXO_BUILD_TEST || NEXO_BUILD;
      if (!b.build || String(b.build) < BMIN) { res.status(426).json({ error: "version", build: BMIN }); return; }
      if (!Array.isArray(b.ops) || JSON.stringify(b.ops).length > 4_000_000) { res.status(400).json({ error: "Datos inválidos" }); return; }
      let prev = null; try { prev = await leerCfg(CX); } catch { prev = null; }
      // protección: no se puede guardar un "primer cronograma" sobre una obra que ya tiene uno en la nube
      if (Array.isArray(b.nuevos) && b.nuevos.length && prev && typeof prev.v === "string") {
        try { const P = JSON.parse(prev.v); const tiene = (id) => !!((P.mod && P.mod[id] && P.mod[id].tpl && !P.mod[id].sinCrono) || (P.nuevas || []).some((x) => x && x.id === id && x.tpl && !x.sinCrono));
          const choca = b.nuevos.filter((id) => typeof id === "string" && tiene(id)); if (choca.length) { res.status(409).json({ error: "ya_existe", ids: choca, t: Number(prev.t) || 0 }); return; } } catch {}
      }
      const offset = typeof b.now === "number" ? Date.now() - b.now : 0;
      const w = await aplicarOps(CX, prev, b.ops, { b: Number(b.bt) || 0, offset });
      if (w.error === "grande") { res.status(413).json({ error: "grande", ids: w.ids }); return; }
      try { await registrar(H, w.reg, b.meta, b.build, req); } catch (e) {}
      res.status(200).json({ ok: true, t: w.t, rech: w.rech, ign: w.ign, n: w.aplicadas.length }); return;
    }

    // configuración de obras con el formato anterior (la obra entera): ya no se acepta, para que un aparato desactualizado no pise datos más nuevos
    if (!b.op) { res.status(426).json({ error: "version", build: NEXO_BUILD }); return; }
    if (false) {
      if (b.key !== "cfg" || typeof b.v !== "string" || b.v.length > 4_000_000 || typeof b.t !== "number") {
        res.status(400).json({ error: "Datos inválidos" }); return;
      }
      // la hora de versión la pone el servidor (siempre creciente): los relojes de cada aparato pueden estar desfasados
      let prev = null; try { prev = await leerCfg(CX); } catch { prev = null; }
      // protección: no se puede guardar un "primer cronograma" sobre una obra que ya tiene uno en la nube
      if (Array.isArray(b.nuevos) && b.nuevos.length && prev && typeof prev.v === "string") {
        try {
          const P = JSON.parse(prev.v);
          const tiene = (id) => !!((P.mod && P.mod[id] && P.mod[id].tpl) || (P.nuevas || []).some((x) => x && x.id === id && x.tpl));
          const choca = b.nuevos.filter((id) => typeof id === "string" && tiene(id));
          if (choca.length) { res.status(409).json({ error: "ya_existe", ids: choca, t: Number(prev.t) || 0 }); return; }
        } catch { /* si no se puede leer, no bloquea */ }
      }
      const t = Math.max(Date.now(), (prev && Number(prev.t) || 0) + 1);
      // ningún aparato (ni con una versión vieja de la app) puede borrar obras nuevas: solo se van las que Dirección eliminó a propósito (delN)
      let vOut = b.v;
      try {
        if (prev && typeof prev.v === "string") {
          const P = JSON.parse(prev.v), N = JSON.parse(b.v); N.nuevas = Array.isArray(N.nuevas) ? N.nuevas : [];
          const dn = new Set([...(P.delN || []), ...(N.delN || [])]); let ch = false;
          for (const x of (P.nuevas || [])) if (x && x.id && !dn.has(x.id) && !N.nuevas.some((y) => y && y.id === x.id)) { N.nuevas.push(x); ch = true; }
          if (dn.size && JSON.stringify([...dn]) !== JSON.stringify(N.delN || [])) { N.delN = [...dn].slice(-300); ch = true; }
          // los avisos entre roles se suman (nunca se pisan): si dos aparatos guardan casi juntos, no se pierde ninguno
          if (Array.isArray(P.avisos) && P.avisos.length) {
            const L = Array.isArray(N.avisos) ? N.avisos.slice() : []; const ids = new Set(L.map((x) => x && x.id)); let add = 0;
            for (const x of P.avisos) if (x && x.id && !ids.has(x.id) && Date.now() - Number(x.t || 0) < 14 * 864e5) { L.push(x); add++; }
            if (add) { L.sort((x, y) => (Number(x.t || 0) - Number(y.t || 0)) || String(x.id).localeCompare(String(y.id))); const L2 = L.slice(-40); if (L2.map((z) => z.id).join() !== (N.avisos || []).map((z) => z && z.id).join()) { N.avisos = L2; ch = true; } }
          }
          // cronograma borrado por Dirección (sinCrono): un aparato con una versión vieja de la app no lo puede deshacer sin querer
          for (const [id, ch0] of Object.entries(P.mod || {})) if (ch0 && ch0.sinCrono === true) { N.mod = N.mod || {}; const e = N.mod[id] || {}; if (e.sinCrono === undefined && !(Number(e.cg) > Number(ch0.cg || 0))) { N.mod[id] = { ...e, sinCrono: true }; ch = true; } }
          for (const x of (P.nuevas || [])) if (x && x.sinCrono === true) { const y = N.nuevas.find((z) => z && z.id === x.id); if (y && y.sinCrono === undefined && !(Number(y.cg) > Number(x.cg || 0))) { y.sinCrono = true; ch = true; } }
          if (ch) vOut = JSON.stringify(N);
        }
      } catch { /* si no se puede leer, se guarda como vino */ }
      const w = await escribirCfg(CX, prev, vOut, t, typeof b.bt === "number" ? b.bt : null);
      if (w.error === "conflicto") { res.status(409).json({ error: "conflicto", ids: w.ids, t: prev ? Number(prev.t) || 0 : 0 }); return; }
      if (w.error === "grande") { res.status(413).json({ error: "grande", ids: w.ids }); return; }
      // si la nube tenía obras que este aparato no traía, se le devuelve lo que quedó guardado para que se ponga al día
      res.status(200).json(vOut !== b.v ? { ok: true, t, v: vOut } : { ok: true, t });
      return;
    }

    const cods = await leerCodigos(H);
    if (modoExigir() && b && b.cred && b.cred.rol === "ct") cods.ctObras = await ctObrasDe(H, b.cred); // pedido #147: obras de un contratista (mismo método que ct_*)
    const dirOk = (c) => { if (MODO_PRUEBAS && norm(c) === "PRUEBAS") return true; const d = norm(dirVigente(cods)); return !!d && norm(c) === d; };

    // pedido #105 · números autorizados del WhatsApp de Livella (solo Dirección)
    if (b.op === "wa_aut_get" || b.op === "wa_aut_set" || b.op === "wa_log") {
      const cr = b.cred || {}; if (!(cr.rol === "dir" && dirOk(cr.codigo))) { await pausa(600); res.status(403).json({ error: "Solo Dirección" }); return; }
      if (b.op === "wa_aut_set") { res.status(200).json({ ok: true, items: await waAutSet(H, b.items) }); return; }
      if (b.op === "wa_log") { res.status(200).json({ ok: true, items: (await waLogGet(H)).slice(0, 100) }); return; }
      res.status(200).json({ ok: true, items: await waAutGet(H) }); return;
    }

    if (b.op === "reg_nota") {
      // CTL-01 · acciones explícitas de la app que tienen que quedar en el historial de cambios (quién, cuándo, qué)
      const cr = b.cred || {}; const obra = String(b.obra || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40); if (!obra) { res.status(400).json({ error: "Obra inválida" }); return; }
      let rol = cr.rol === "dir" && dirOk(cr.codigo) ? "dir" : "";
      if (!rol && cr.rol === "jefe" && norm(cr.codigo) && norm(((cods.obras || {})[obra] || {}).j) === norm(cr.codigo)) rol = "jefe";
      if (!rol) { await pausa(600); res.status(403).json({ error: "Sin permiso" }); return; }
      const sx = (x, n) => String(x == null ? "" : x).slice(0, n);
      const ACC = ["no aplica en esta obra", "volver a aplicar la tarea", "pedido de tarea nueva a Dirección"]; if (!ACC.includes(b.accion)) { res.status(400).json({ error: "Acción inválida" }); return; }
      try { await registrar(H, [{ obra, campos: [sx(b.campo, 160)], res: "ok", accion: b.accion, antes: sx(b.antes, 200), despues: sx(b.despues, 300) }], { rol, nom: rol === "dir" ? "Dirección" : "Jefatura de obra" + (b.nom ? " · " + sx(b.nom, 40) : ""), panel: sx(b.panel, 40) || "Cronograma" }, sx(b.build, 20), req); } catch (e) { res.status(500).json({ error: "No se pudo registrar" }); return; }
      res.status(200).json({ ok: true }); return;
    }
    if (b.op === "reg_list") {
      // FIX-01 · registro de cambios de una obra (Dirección)
      const cr = b.cred || {}; if (!(cr.rol === "dir" && dirOk(cr.codigo))) { res.status(403).json({ error: "Solo Dirección" }); return; }
      const obra = String(b.obra || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40); const dias = Math.min(90, Math.max(1, Number(b.dias) || 30));
      const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave,valor&clave=like.reg_${obra}_*&limit=200`, { headers: H }); const L = r.ok ? await r.json() : [];
      const desde = Date.now() - dias * 864e5; const items = L.flatMap((x) => (x.valor && x.valor.items) || []).filter((x) => x.t >= desde).sort((a, c) => c.t - a.t).slice(0, 1500).map(({ ip, ...x }) => x);
      res.status(200).json({ ok: true, items }); return;
    }
    if (b.op === "respaldo_manual") {
      // respaldo con nombre (no lo borra la limpieza de 30 días): todas las filas, incluidos cfg, auditorías, registro y obras
      const cr = b.cred || {}; if (!(cr.rol === "dir" && dirOk(cr.codigo))) { res.status(403).json({ error: "Solo Dirección" }); return; }
      const nom = "bk_" + String(b.nombre || "manual").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 40) + "_" + new Date(Date.now() - 108e5).toISOString().slice(0, 16).replace(/[-:T]/g, "");
      const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave,valor&clave=not.like.bk_*&clave=not.like.reg_*&clave=not.like.devped_*&clave=not.like.cid_*&clave=not.like.cad_google*&limit=5000`, { headers: H });
      if (!r.ok) { res.status(502).json({ error: "No se pudo leer la base" }); return; }
      const filas = await r.json();
      await escribir(H, nom, { t: Date.now(), n: filas.length, filas });
      const chk = await leer(H, nom);
      const tipos = {}; filas.forEach((f) => { const k = String(f.clave).replace(/_[^_]*$/, "").replace(/\d+$/, ""); tipos[k] = (tipos[k] || 0) + 1; });
      res.status(200).json({ ok: !!(chk && chk.n === filas.length), copia: nom, filas: filas.length, bytes: JSON.stringify(filas).length, tipos }); return;
    }
    if (b.op === "login") {
      const n = norm(b.codigo);
      if (b.rol === "dir") {
        if (!dirVigente(cods)) { res.status(200).json({ ok: false, error: "Falta NEXO_DIR_CODE en Vercel." }); return; }
        if (dirOk(b.codigo)) { const ses = leerSes(req); ses.dir = limpio(b.codigo); ses.last = { r: "dir" }; ponerSes(res, ses); res.status(200).json({ ok: true }); return; }
      } else if (FIELD[b.rol] && n) {
        const id = Object.keys(cods.obras).find((k) => norm((cods.obras[k] || {})[FIELD[b.rol]]) === n);
        if (id && n !== norm(dirVigente(cods))) {
          const ses = leerSes(req); const k = b.rol; ses[k] = ses[k] || {}; ses[k][id] = limpio(b.codigo);
          ses.last = { r: k === "prop" ? "cli" : k, cobra: k === "prop" ? id : undefined };
          ponerSes(res, ses);
          res.status(200).json({ ok: true, obra: id }); return;
        }
      }
      await pausa(600);
      res.status(200).json({ ok: false });
      return;
    }

    if (b.op === "sesion") {
      // devuelve lo que este aparato ya tenía autorizado (y sigue siendo válido con los códigos de hoy)
      const ses = leerSes(req);
      const out = { ok: true, prop: [], jefe: [], aud: [], est: [], last: ses.last || null };
      if (ses.dir && dirOk(ses.dir)) out.dir = ses.dir; else delete ses.dir;
      for (const rol of ["prop", "jefe", "aud", "est"]) {
        for (const [id, cod] of Object.entries(ses[rol] || {})) {
          const o = cods.obras[id];
          if (o && norm(o[FIELD[rol]]) === norm(cod)) out[rol].push({ id, codigo: cod }); else delete ses[rol][id];
        }
      }
      if (!out.dir && !out.prop.length && !out.jefe.length && !out.aud.length && !out.est.length && !(ses.last && ses.last.r === "est")) { res.status(200).json({ ok: false }); return; }
      ponerSes(res, ses);
      res.status(200).json(out); return;
    }
    if (b.op === "sesion_set") {
      const ses = leerSes(req); const l = b.last || {};
      if (["dir", "jefe", "aud", "cli", "est"].includes(l.r)) { ses.last = { r: l.r, cobra: String(l.cobra || "").slice(0, 40) || undefined, cons: String(l.cons || "").slice(0, 80) || undefined }; ponerSes(res, ses); }
      res.status(200).json({ ok: true }); return;
    }
    if (b.op === "sesion_borrar") {
      res.setHeader("Set-Cookie", `${COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`);
      res.status(200).json({ ok: true }); return;
    }

    if (b.op === "obras_recuperables" || b.op === "obras_restaurar") {
      // obras que estaban en la nube (copias diarias o fotos de obra) y ya no aparecen; Dirección elige cuáles volver a traer
      if (!dirOk(b.dir)) { await pausa(600); res.status(403).json({ error: "No autorizado" }); return; }
      const cur = await leerCfg(CX); let C = {}; try { C = cur && cur.v ? JSON.parse(cur.v) : {}; } catch { C = {}; }
      C.mod = C.mod || {}; C.nuevas = Array.isArray(C.nuevas) ? C.nuevas : []; C.del = Array.isArray(C.del) ? C.del : []; C.delN = Array.isArray(C.delN) ? C.delN : [];
      const ya = new Set(C.nuevas.map((x) => x && x.id)), cand = new Map();
      const lb = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave&clave=like.bk_*&order=clave.desc`, { headers: H });
      const bks = lb.ok ? (await lb.json()).map((x) => x.clave).filter((k) => /^bk_\d{8}$/.test(k)).slice(0, 30) : [];
      for (const k of bks) {
        const r = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=valor&clave=eq.${k}`, { headers: H }); const j = r.ok ? await r.json() : [];
        const f = { valor: cfgDeFilas((j[0] && j[0].valor && j[0].valor.filas) || []) }; if (!f.valor || !f.valor.v) continue;
        let B; try { B = JSON.parse(f.valor.v); } catch { continue; }
        const dia = k.slice(3, 7) + "-" + k.slice(7, 9) + "-" + k.slice(9, 11);
        for (const x of (B.nuevas || [])) if (x && x.id && !ya.has(x.id) && !cand.has(x.id)) cand.set(x.id, { id: x.id, nombre: x.nombre || x.id, tipo: "nueva", dia, cfg: x });
        for (const id of C.del) if (!(B.del || []).includes(id) && !cand.has(id)) cand.set(id, { id, nombre: (B.mod && B.mod[id] && B.mod[id].nombre) || id, tipo: "base", dia });
      }
      const rs = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave,valor&clave=like.snap_*`, { headers: H });
      if (rs.ok) for (const x of await rs.json()) { const id = String(x.clave).slice(5); if (!ya.has(id) && !cand.has(id) && !/^o[1-6]$/.test(id)) cand.set(id, { id, nombre: (x.valor && x.valor.nombre) || id, tipo: "solo_nombre", dia: "" }); }
      if (b.op === "obras_recuperables") { res.status(200).json({ ok: true, items: [...cand.values()].map(({ cfg, ...r }) => r) }); return; }
      const ids = (Array.isArray(b.ids) ? b.ids : []).map(String); let n = 0;
      for (const id of ids) {
        const c = cand.get(id); if (!c) continue;
        if (c.tipo === "nueva") { C.nuevas.push(c.cfg); n++; }
        else if (c.tipo === "base") { C.del = C.del.filter((x) => x !== id); n++; }
        else if (c.tipo === "solo_nombre" && b.min && typeof b.min === "object") { C.nuevas.push({ ...b.min, id, nombre: c.nombre, recuperada: Date.now() }); n++; }
        C.delN = C.delN.filter((x) => x !== id);
      }
      if (n) { const t = Math.max(Date.now(), (cur && Number(cur.t) || 0) + 1); const w = await escribirCfg(CX, cur, JSON.stringify(C), t, null); if (!w.ok) { res.status(500).json({ error: "No se pudo guardar" }); return; } }
      res.status(200).json({ ok: true, n }); return;
    }
    if (b.op === "cods_get") {
      if (!dirOk(b.dir)) { await pausa(600); res.status(403).json({ error: "No autorizado" }); return; }
      res.status(200).json({ dir: dirVigente(cods), obras: cods.obras, seed: cods.seed });
      return;
    }

    if (b.op === "cods_set") {
      if (!dirOk(b.dir)) { await pausa(600); res.status(403).json({ error: "No autorizado" }); return; }
      const d = b.data || {};
      // pedido #33 · 5: un código que ya existe solo cambia si el pedido lo nombra en `cambia` ("obra:campo"); un aparato atrasado que manda toda la lista ya no pisa los códigos de los demás
      const cambia = new Set((Array.isArray(b.cambia) ? b.cambia : []).map((x) => String(x).slice(0, 60)));
      const limpio = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 24);
      const obras = {};
      for (const [id, x] of Object.entries(cods.obras || {})) obras[id] = { ...x };
      for (const [id, x] of Object.entries(d.obras || {})) {
        if (!/^[A-Za-z0-9_-]{1,40}$/.test(id) || typeof x !== "object") continue;
        const prev = obras[id] || {}; const o = { ...prev };
        for (const f of ["clave", "j", "a", "e"]) {
          const nv = limpio(x[f]);
          if (norm(prev[f]) && norm(nv) !== norm(prev[f]) && !cambia.has(id + ":" + f)) continue; // se conserva el que estaba
          if (nv || cambia.has(id + ":" + f)) o[f] = nv; else if (o[f] == null) o[f] = "";
        }
        obras[id] = o;
      }
      const vistos = new Set();
      const nd = norm(d.dir || dirVigente(cods));
      if (nd.length < 4) { res.status(400).json({ error: "Código de Dirección inválido" }); return; }
      vistos.add(nd);
      for (const [id, o] of Object.entries(obras)) for (const f of ["clave", "j", "a", "e"]) {
        const n = norm(o[f]); if (!n) continue;
        if (vistos.has(n)) { if (cambia.has(id + ":" + f)) { res.status(400).json({ error: "Código repetido: " + o[f] }); return; } continue; }
        vistos.add(n);
      }
      const dir = String(d.dir || dirVigente(cods)).toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 24);
      await escribir(H, "codigos", { dir, obras });
      res.status(200).json({ ok: true, dir, obras });
      return;
    }


    // ===== traer lo cargado en la app anterior (solo Dirección) =====
    if (b.op === "av_import") {
      if (!dirOk(b.dir)) { await pausa(600); res.status(403).json({ error: "No autorizado" }); return; }
      const oh = { apikey: OLD_KEY, Authorization: "Bearer " + OLD_KEY };
      const leerOld = async (k) => {
        const r = await fetch(`${OLD_URL}/rest/v1/bco_storage?key=eq.${k}&select=value&limit=1`, { headers: oh });
        if (!r.ok) throw new Error("old " + r.status);
        const rows = await r.json();
        return rows[0] ? JSON.parse(rows[0].value) : null;
      };
      const obrasOld = (await leerOld("vv_obras")) || [];
      const avOld = (await leerOld("vv_avance")) || {};
      const nombre = {};
      (Array.isArray(obrasOld) ? obrasOld : []).forEach((o) => { if (o && o.id) nombre[o.id] = o.nombre || o.name || o.id; });
      if (b.modo !== "run") {
        const lista = Object.keys(avOld).map((id) => ({
          id, nombre: nombre[id] || id,
          n: (avOld[id] || []).length,
          fotos: (avOld[id] || []).reduce((t, h) => t + ((h.fotos && h.fotos.length) || (h.fotoUrl ? 1 : 0)), 0),
        })).filter((x) => x.n > 0);
        res.status(200).json({ obras: lista });
        return;
      }
      const map = b.map || {};
      let creados = 0, saltados = 0, completados = 0;
      for (const [oldId, nuevo] of Object.entries(map)) {
        if (!nuevo || !/^[A-Za-z0-9_-]{1,40}$/.test(nuevo) || !Array.isArray(avOld[oldId])) continue;
        const clave = "avances_" + nuevo;
        const v = await leer(H, clave);
        const items = (v && v.items) || [];
        const ids = new Set(items.map((x) => x.id));
        const porId = new Map(items.map((x) => [x.id, x]));
        for (const h of avOld[oldId]) {
          if (!h || !h.id) continue;
          const id = "imp_" + String(h.id).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
          if (ids.has(id)) {
            // los informes importados antes se habían cortado a 700 caracteres: se completan
            const ex = porId.get(id), full = String(h.avance || "").replace(/\s+/g, " ").trim().slice(0, 4000);
            if (ex && ex.importado && full.length > String(ex.resumen || "").length) { ex.resumen = full; completados++; }
            saltados++; continue;
          }
          let fotos = Array.isArray(h.fotos) ? h.fotos : [];
          if (!fotos.length && h.fotoUrl) fotos = [h.fotoUrl];
          fotos = fotos.filter((u) => typeof u === "string" && u.startsWith(OLD_PUB)).slice(0, 12);
          let fecha = Number(h.ts) || 0;
          if (!fecha && typeof h.fecha === "string") { const [d, m, a] = h.fecha.split("/"); if (a) fecha = Date.parse(`20${a.slice(-2)}-${m}-${d}T12:00:00-03:00`); }
          if (!fecha) fecha = Date.now();
          const resumen = String(h.avance || "").replace(/\s+/g, " ").trim().slice(0, 4000);
          const txt = String(h.descripcion || "").replace(/\s+/g, " ").trim().slice(0, 700);
          if (!fotos.length && !resumen && !txt) continue;
          items.push({ id, fecha, sector: "", txt: resumen ? "" : txt, resumen, autor: "App anterior", fotos, importado: true });
          creados++;
        }
        await escribir(H, clave, { items: items.sort((x, y) => x.fecha - y.fecha).slice(-1000) });
      }
      res.status(200).json({ ok: true, creados, saltados, completados });
      return;
    }

    // ===== Planos de la obra: carpetas y planos editables (estructura compartida por obra), papelera de 30 días y plantillas =====
    if (typeof b.op === "string" && (b.op.startsWith("pla_") || b.op === "nube_log")) {
      const DIAS30 = 30 * 864e5;
      if (b.op === "pla_tpl_list" && !(await puertaCred(cods, b.cred, "", b.op, res))) return;
      if (b.op === "nube_log" && !(await puertaCred(cods, b.cred, "", b.op, res))) return;
      if (b.op === "pla_tpl_list") { const v = await leer(H, "planos_plantillas"); res.status(200).json({ ok: true, items: (v && v.items) || [] }); return; }
      if (b.op === "pla_tpl_save" || b.op === "pla_tpl_del") {
        const cr = b.cred || {};
        if (!(cr.rol === "dir" && dirOk(cr.codigo))) { await pausa(600); res.status(403).json({ error: "Solo Dirección puede guardar plantillas." }); return; }
        const v = await leer(H, "planos_plantillas"); let items = (v && v.items) || [];
        const id = String(b.id || (b.tpl && b.tpl.id) || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
        if (!id) { res.status(400).json({ error: "Plantilla inválida" }); return; }
        items = items.filter((x) => x.id !== id);
        if (b.op === "pla_tpl_save") {
          const raw = JSON.stringify(b.tpl || {});
          if (raw.length > 200000) { res.status(400).json({ error: "La plantilla es demasiado grande" }); return; }
          items.push({ ...JSON.parse(raw), id, nombre: String((b.tpl || {}).nombre || "Plantilla").slice(0, 60), editado: Date.now() });
        }
        await escribir(H, "planos_plantillas", { items: items.slice(-30) });
        res.status(200).json({ ok: true, items }); return;
      }
      if (b.op === "nube_log") { // diagnóstico de subida de planos (sin datos sensibles): últimas 40 entradas
        const v = (await leer(H, "nubelog")) || {}; const L = Array.isArray(v.l) ? v.l : [];
        L.push({ t: new Date().toISOString(), m: String(b.m || "").slice(0, 400) }); await escribir(H, "nubelog", { l: L.slice(-40) });
        res.status(200).json({ ok: true }); return;
      }
      const obra = String(b.obra || "");
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(obra)) { res.status(400).json({ error: "Obra inválida" }); return; }
      const clave = "planos_" + obra;
      // Archivos de planos subidos: se anotan acá (Supabase) apenas suben, para que no dependan de ningún aparato
      if ((b.op === "pla_doc_list" || b.op === "pla_list") && !(await puertaCred(cods, b.cred, obra, b.op, res))) return;
      if (b.op === "pla_doc_list") { const v = await leer(H, "pldocs_" + obra); const xs = (v && v.x) || {}; res.status(200).json({ ok: true, m: (v && v.m) || {}, x: Object.keys(xs).filter((k) => Date.now() - Number(xs[k]) < 7 * 864e5) }); return; }
      if (b.op === "pla_doc_del") { // borrar un archivo de carpeta: sale de la lista y queda anotado como borrado para que ningún aparato lo vuelva a subir
        const cr = b.cred || {};
        const okc = cr.rol === "dir" ? dirOk(cr.codigo) : (FIELD[cr.rol] && cr.rol !== "prop" && norm(cr.codigo) && norm((cods.obras[obra] || {})[FIELD[cr.rol]]) === norm(cr.codigo));
        if (!okc) { await pausa(600); res.status(403).json({ error: "Volvé a ingresar tu código." }); return; }
        const k = String(b.k || "").slice(0, 300); if (!k) { res.status(400).json({ error: "Falta el archivo" }); return; }
        const cur = (await leer(H, "pldocs_" + obra)) || { m: {} }; const m = { ...(cur.m || {}) }; const x = { ...(cur.x || {}) };
        delete m[k]; x[k] = Date.now(); Object.keys(x).forEach((q) => { if (Date.now() - Number(x[q]) > 7 * 864e5) delete x[q]; });
        await escribir(H, "pldocs_" + obra, { m, x, t: Date.now() });
        res.status(200).json({ ok: true }); return;
      }
      if (b.op === "pla_doc_put") {
        const cr = b.cred || {};
        const okc = cr.rol === "dir" ? dirOk(cr.codigo) : (FIELD[cr.rol] && cr.rol !== "prop" && norm(cr.codigo) && norm((cods.obras[obra] || {})[FIELD[cr.rol]]) === norm(cr.codigo));
        if (!okc) { await pausa(600); res.status(403).json({ error: "Volvé a ingresar tu código." }); return; }
        const d = b.d || {}; const cut = (v, n) => String(v == null ? "" : v).slice(0, n);
        if (!String(d.u || "").startsWith(NEW_PUB) || !cut(d.k, 300)) { res.status(400).json({ error: "Archivo inválido" }); return; }
        const cur = (await leer(H, "pldocs_" + obra)) || { m: {} }; const m = { ...(cur.m || {}) };
        if (cur.x && cur.x[cut(d.k, 300)] && (!d.re || Date.now() - Number(cur.x[cut(d.k, 300)]) < 15000)) { res.status(200).json({ ok: true, borrado: true }); return; } // pedido #33 · 1: un archivo borrado solo vuelve si alguien lo sube de nuevo a propósito (re), nunca por la sincronización // lo acaban de borrar: un aparato atrasado no lo revive
        // un mismo archivo no se anota dos veces: si ya está en su casillero, la copia suelta (c:carpeta) que manda un aparato recién recargado no se guarda
        const uK = cut(d.u, 500), nK = cut(d.n, 160), kK = cut(d.k, 300);
        if (kK.startsWith("c:") && !cut(d.sk, 300) && Object.keys(m).some((k) => k !== kK && m[k].sk && m[k].u === uK && m[k].n === nK)) { res.status(200).json({ ok: true, dup: true }); return; }
        if (cut(d.sk, 300)) Object.keys(m).forEach((k) => { if (k !== kK && k.startsWith("c:") && !m[k].sk && m[k].u === uK && m[k].n === nK) delete m[k]; });
        const ant = m[cut(d.k, 300)]; // pedido #31 · 4 y 5: se guarda quién lo subió y la hora real de la primera subida (un aparato que lo vuelve a mandar no las pisa)
        m[cut(d.k, 300)] = { k: cut(d.k, 300), cat: cut(d.cat, 80), n: cut(d.n, 160), v: cut(d.v, 8), e: cut(d.e, 40), p: cut(d.p, 80), f: Number(d.f) || 0, sk: cut(d.sk, 300), u: cut(d.u, 500), t: (ant && ant.u === cut(d.u, 500) && ant.t) || Date.now(), r: (ant && ant.u === cut(d.u, 500) && ant.r) || (["dir", "jefe", "est", "aud"].includes(cr.rol) ? cr.rol : "") };
        const ks = Object.keys(m); if (ks.length > 1500) { ks.sort((x, y) => (m[x].t || 0) - (m[y].t || 0)).slice(0, ks.length - 1500).forEach((k) => delete m[k]); }
        const xs2 = { ...(cur.x || {}) }; delete xs2[cut(d.k, 300)]; await escribir(H, "pldocs_" + obra, { m, x: xs2, t: Date.now() });
        res.status(200).json({ ok: true }); return;
      }
      if (b.op === "pla_list") { const v = await leer(H, clave); res.status(200).json({ ok: true, doc: v || null }); return; }
      if (b.op === "pla_save") {
        const cr = b.cred || {};
        const quien = cr.rol === "dir" && dirOk(cr.codigo) ? "Dirección" : cr.rol === "jefe" && norm(cr.codigo) && norm((cods.obras[obra] || {}).j) === norm(cr.codigo) ? "Jefatura de obra" : "";
        if (!quien) { await pausa(600); res.status(403).json({ error: "Volvé a ingresar tu código para guardar los cambios de Planos." }); return; }
        const raw = JSON.stringify(b.doc || {});
        if (raw.length > 400000) { res.status(400).json({ error: "La estructura de planos es demasiado grande" }); return; }
        const cur = await leer(H, clave);
        const rev = cur && Number(cur.rev) || 0;
        if (Number(b.rev) !== rev) { res.status(409).json({ error: "Alguien cambió Planos mientras tanto", doc: cur }); return; }
        const d = JSON.parse(raw);
        const sl = {}; const ahora = Date.now();
        Object.entries(d.sl || {}).forEach(([k, v]) => { if (v && v.x && ahora - Number(v.x) > DIAS30) return; sl[String(k).slice(0, 200)] = v; });
        const fdel = {}; Object.entries(d.fdel || {}).forEach(([k, t]) => { if (ahora - Number(t) <= DIAS30) fdel[k] = t; });
        const doc = { ...d, sl, fdel, log: (Array.isArray(d.log) ? d.log : []).slice(-150), rev: rev + 1, t: ahora, por: quien };
        await escribir(H, clave, doc);
        res.status(200).json({ ok: true, rev: doc.rev }); return;
      }
      res.status(400).json({ error: "Operación desconocida" }); return;
    }

    // ===== Certificados de tareas adicionales (los carga la jefatura de obra o Dirección; incluyen cotización) =====
    // ===== Stock de enseres (pedido #89): puntales, fenólicos y peris. Lo cargan Jefatura (cualquier obra) y Dirección. Clave única "enseres" = { tipos, items }. =====
    // ===== pedido #95 · Dirección de obra: el director de obra (estudio) carga visitas, modificaciones, novedades y reuniones desde un link; Jefatura, Dirección y Estudio leen y contestan.
    // Clave por obra dobra_<obra> = { items, tok, abierto }. Link abierto (código LIBRE) salvo que Dirección o Estudio lo cierren.
    // pedido #141 · diagnóstico de la cola de subidas: la app manda un resumen chico (sin datos de obras) cuando hay cientos de pendientes; se lee con dev_cola_get
    if (b.op === "cola_diag") {
      if (!(await puertaCred(cods, b.cred, "", b.op, res))) return;
      const d = JSON.stringify(b.d || {}).slice(0, 3000);
      await escribir(H, "devped_coladiag", { t: Date.now(), d: JSON.parse(d.endsWith("}") ? d : "{}") });
      res.status(200).json({ ok: true }); return;
    }
    // pedido #135 · lo que carga el director de obra del Estudio llega como aviso a Dirección y Jefatura: lista de lo reciente por obra (solo lectura; cada obra se valida con su propia credencial)
    if (b.op === "dob_nuevos") {
      const L = (Array.isArray(b.lista) ? b.lista : []).slice(0, 30), out = [], desde = Date.now() - 14 * 864e5;
      for (const e of L) {
        const obra = String((e && e.obra) || ""), cr = (e && e.cred) || {};
        if (!/^[A-Za-z0-9_-]{1,40}$/.test(obra)) continue;
        const ok = (cr.rol === "dir" && dirOk(cr.codigo)) || (cr.rol === "jefe" && norm(cr.codigo) && norm((cods.obras[obra] || {}).j) === norm(cr.codigo)) || (cr.rol === "est" && norm(cr.codigo) && norm((cods.obras[obra] || {}).e) === norm(cr.codigo));
        if (!ok) continue;
        const v = (await leer(H, "dobra_" + obra)) || {};
        for (const x of (Array.isArray(v.items) ? v.items : [])) {
          if ((x.rol === "dob" || (x.rol === "est" && cr.rol !== "est")) && (x.creado || 0) >= desde) out.push({ obra, id: x.id, tipo: x.tipo, por: x.por, rol: x.rol, creado: x.creado, txt: String(x.resumen || x.txt || x.transc || "").slice(0, 140) });
        }
      }
      res.status(200).json({ ok: true, items: out.slice(0, 200) }); return;
    }
    if (typeof b.op === "string" && b.op.startsWith("dob_")) {
      const obra = String(b.obra || "");
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(obra)) { res.status(400).json({ error: "Obra inválida" }); return; }
      const cr = b.cred || {};
      const clave = "dobra_" + obra;
      const v = (await leer(H, clave)) || {};
      const abierto = v.abierto !== false;
      const quien = cr.rol === "dir" && dirOk(cr.codigo) ? "dir"
        : cr.rol === "jefe" && norm(cr.codigo) && norm((cods.obras[obra] || {}).j) === norm(cr.codigo) ? "jefe"
        : cr.rol === "est" && norm(cr.codigo) && norm((cods.obras[obra] || {}).e) === norm(cr.codigo) ? "est"
        : cr.rol === "dob" && (cods.obras || {})[obra] && ((typeof v.tok === "string" && v.tok.length >= 16 && String(cr.codigo || "") === v.tok) || (abierto && String(cr.codigo || "") === "LIBRE")) ? "dob" : "";
      if (!quien) { await pausa(600); res.status(403).json({ error: "Este link no tiene acceso. Pedile a Dirección o al Estudio el link nuevo." }); return; }
      const tx = (x, n) => String(x == null ? "" : x).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ").trim().slice(0, n);
      const NOMQ = { dir: "Dirección", jefe: "Jefatura", est: "Estudio", dob: "Director de obra" };
      let items = Array.isArray(v.items) ? v.items : [];
      const guardar = async () => { await escribir(H, clave, { ...v, items: items.slice(-400) }); };
      if (b.op === "dob_list") {
        res.status(200).json({ ok: true, items: items.slice().sort((x, y) => String(y.fecha).localeCompare(String(x.fecha)) || (y.creado || 0) - (x.creado || 0)).slice(0, 300), ...(quien === "dir" || quien === "est" ? { tok: v.tok || "", abierto } : {}) });
        return;
      }
      if (b.op === "dob_link") {
        if (quien !== "dir" && quien !== "est") { res.status(403).json({ error: "Sin permiso" }); return; }
        const nv = { ...v };
        if (typeof b.abierto === "boolean") nv.abierto = b.abierto;
        if (b.nuevo === true || (nv.abierto === false && !(typeof nv.tok === "string" && nv.tok.length >= 16))) nv.tok = crypto.randomBytes(16).toString("hex");
        await escribir(H, clave, { ...nv, items });
        res.status(200).json({ ok: true, tok: nv.tok || "", abierto: nv.abierto !== false });
        return;
      }
      const id = tx((b.rec && b.rec.id) || b.id, 40).replace(/[^A-Za-z0-9_-]/g, "");
      if (b.op === "dob_save") {
        if (quien === "jefe") { res.status(403).json({ error: "Jefatura contesta dentro de cada ítem" }); return; }
        const r0 = b.rec || {};
        const tipo = ["visita", "modif", "novedad", "reunion"].includes(r0.tipo) ? r0.tipo : "novedad";
        const hoy = new Date(Date.now() - 108e5).toISOString().slice(0, 10);
        const fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(r0.fecha || "")) && String(r0.fecha) <= hoy ? String(r0.fecha) : hoy;
        const fotos = (Array.isArray(r0.fotos) ? r0.fotos : []).filter((u) => typeof u === "string" && u.startsWith(NEW_PUB)).slice(0, 20);
        const nuevo = { tipo, fecha, txt: tx(r0.txt, 4000), transc: tx(r0.transc, 40000), resumen: tx(r0.resumen, 4000), fotos };
        if (!nuevo.txt && !nuevo.transc && !nuevo.resumen && !fotos.length) { res.status(400).json({ error: "Cargá un texto o una foto" }); return; }
        const i = id ? items.findIndex((x) => x.id === id) : -1;
        if (i >= 0) items[i] = { ...items[i], ...nuevo, editado: Date.now() };
        else {
          const nid = "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
          items.push({ id: nid, ...nuevo, creado: Date.now(), por: quien === "dob" ? (tx(r0.por, 60) || NOMQ.dob) : NOMQ[quien], rol: quien, resp: [] });
        }
        await guardar();
        res.status(200).json({ ok: true, item: i >= 0 ? items[i] : items[items.length - 1] });
        return;
      }
      if (b.op === "dob_resp") {
        const i = items.findIndex((x) => x.id === id);
        if (i < 0) { res.status(404).json({ error: "No existe" }); return; }
        const t = tx(b.txt, 1500);
        if (!t) { res.status(400).json({ error: "Escribí la respuesta" }); return; }
        items[i] = { ...items[i], resp: [...(Array.isArray(items[i].resp) ? items[i].resp : []), { t: Date.now(), rol: quien, por: quien === "dob" ? (tx(b.por, 60) || NOMQ.dob) : NOMQ[quien], txt: t }].slice(-100), editado: Date.now() };
        await guardar();
        res.status(200).json({ ok: true, item: items[i] });
        return;
      }
      if (b.op === "dob_del") {
        if (quien === "jefe") { res.status(403).json({ error: "Sin permiso" }); return; }
        items = items.filter((x) => x.id !== id);
        await guardar();
        res.status(200).json({ ok: true });
        return;
      }
      res.status(400).json({ error: "Operación desconocida" }); return;
    }

    // pedido #127 · Fotos de la obra por rubro (galería): las cargan Jefatura de la obra y Dirección; las ven también Estudio, Auditoría y Propietario
    if (typeof b.op === "string" && b.op.startsWith("fob_")) {
      const obra = String(b.obra || "");
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(obra)) { res.status(400).json({ error: "Obra inválida" }); return; }
      const cr = b.cred || {};
      const okO = (f) => !!norm(cr.codigo) && norm((cods.obras[obra] || {})[f]) === norm(cr.codigo);
      const mEx = modoExigir(); // pedido #147: con rol cli sin código, hoy pasa; en modo "log" se anota y en modo 1 se exige el código del propietario de esa obra
      if (cr.rol === "cli" && mEx === "log" && !okO("clave")) { try { console.log("[EXIGIR_COD] sin código válido op=fob_get obra=" + obra + " rol=cli"); } catch (e) {} }
      const quien = cr.rol === "dir" && dirOk(cr.codigo) ? "dir" : cr.rol === "jefe" && okO("j") ? "jefe" : b.op === "fob_get" && ((cr.rol === "est" && okO("e")) || (cr.rol === "aud" && okO("a")) || (cr.rol === "prop" && okO("clave")) || (cr.rol === "cli" && (mEx === 1 ? okO("clave") : true))) ? "ver" : "";
      if (!quien) { await pausa(600); res.status(403).json({ error: "Volvé a ingresar tu código para ver o cargar las fotos." }); return; }
      const RUB = ["Estructura", "Mampostería", "Instalaciones", "Pisos", "Terminaciones", "Pintura", "Exteriores", "Otros"];
      const clave = "fotosobra_" + obra;
      const v = (await leer(H, clave)) || {};
      let fotos = Array.isArray(v.fotos) ? v.fotos : [];
      if (b.op === "fob_get") { res.status(200).json({ ok: true, fotos }); return; }
      if (quien !== "dir" && quien !== "jefe") { res.status(403).json({ error: "Solo la jefatura de obra y Dirección cargan fotos." }); return; }
      if (b.op === "fob_add") {
        const rub = RUB.includes(String(b.rubro || "")) ? String(b.rubro) : "";
        if (!rub) { res.status(400).json({ error: "Elegí el rubro de las fotos" }); return; }
        const urls = (Array.isArray(b.urls) ? b.urls : []).map((u) => String(u || "")).filter((u) => u.startsWith(NEW_PUB) && u.length < 400).slice(0, 20);
        if (!urls.length) { res.status(400).json({ error: "No hay fotos para guardar" }); return; }
        if (fotos.length + urls.length > 800) { res.status(400).json({ error: "Esta obra llegó al máximo de fotos de la galería" }); return; }
        const f = /^\d{4}-\d{2}-\d{2}$/.test(String(b.fecha || "")) ? String(b.fecha) : new Date(Date.now() - 108e5).toISOString().slice(0, 10);
        const por = quien === "dir" ? "Dirección" : "Jefatura de obra";
        const nuevas = urls.map((u, i) => ({ id: "f" + Date.now().toString(36) + i + Math.random().toString(36).slice(2, 5), rub, u, f, por, creado: Date.now() }));
        fotos = fotos.concat(nuevas);
        await escribir(H, clave, { ...v, fotos }); res.status(200).json({ ok: true, fotos }); return;
      }
      if (b.op === "fob_del") {
        const id = String(b.id || "").slice(0, 60);
        if (!fotos.some((x) => x.id === id)) { res.status(404).json({ error: "No existe esa foto" }); return; }
        fotos = fotos.filter((x) => x.id !== id);
        await escribir(H, clave, { ...v, fotos }); res.status(200).json({ ok: true, fotos }); return;
      }
      res.status(400).json({ error: "Operación inválida" }); return;
    }
    // pedido #120 · Terminaciones y final de obra: lista de ítems/materiales con estado, fecha y gasto + fecha de entrega (Jefatura de la obra y Dirección)
    if (typeof b.op === "string" && b.op.startsWith("ter_")) {
      const obra = String(b.obra || "");
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(obra)) { res.status(400).json({ error: "Obra inválida" }); return; }
      const cr = b.cred || {};
      const quien = cr.rol === "dir" && dirOk(cr.codigo) ? "dir" : cr.rol === "jefe" && norm(cr.codigo) && norm((cods.obras[obra] || {}).j) === norm(cr.codigo) ? "jefe" : "";
      if (!quien) { await pausa(600); res.status(403).json({ error: "Volvé a ingresar tu código para ver o cargar las terminaciones." }); return; }
      const clave = "termin_" + obra;
      const v = (await leer(H, clave)) || {};
      const tx = (x, n) => String(x == null ? "" : x).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ").trim().slice(0, n);
      const ESTT = ["pendiente", "comprado", "entregado", "instalado"];
      const iso = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(String(x || "")) ? String(x) : "");
      let items = Array.isArray(v.items) ? v.items : [];
      let entrega = iso(v.entrega);
      let inicio = iso(v.inicio);
      const GREM0 = ["Colocadores de piso", "Durlockeros", "Electricistas", "Plomeros", "Pintores", "Maquilladores de hormigón", "Piscina"];
      let gremios = Array.isArray(v.gremios) ? v.gremios.map((g) => tx(g, 60)).filter(Boolean).slice(0, 40) : GREM0;
      let plan = Array.isArray(v.plan) ? v.plan : [];
      let defs = Array.isArray(v.defs) ? v.defs : [];
      const guardar = async () => { await escribir(H, clave, { ...v, entrega, inicio, items: items.slice(0, 300), gremios, plan: plan.slice(0, 400), defs: defs.slice(0, 200) }); };
      const NOMQ = quien === "dir" ? "Dirección" : "Jefatura";
      if (b.op === "ter_get") { res.status(200).json({ ok: true, entrega, inicio, items, gremios, plan, defs }); return; }
      if (b.op === "ter_gremio") {
        const n = tx(b.nombre, 60);
        if (!n) { res.status(400).json({ error: "Poné el nombre del gremio" }); return; }
        if (!gremios.some((g) => g.toLowerCase() === n.toLowerCase())) gremios.push(n);
        await guardar(); res.status(200).json({ ok: true, gremios }); return;
      }
      if (b.op === "ter_plan_save") {
        const r0 = b.rec || {};
        const tipo = ["definicion", "materiales", "rrhh"].includes(r0.tipo) ? r0.tipo : "rrhh";
        const gremio = tx(r0.gremio, 60);
        if (tipo === "rrhh" && !gremio) { res.status(400).json({ error: "Elegí el gremio" }); return; }
        if (gremio && tipo === "rrhh" && !gremios.some((g) => g.toLowerCase() === gremio.toLowerCase())) gremios.push(gremio);
        const tarea = tx(r0.tarea, 140);
        if (!tarea) { res.status(400).json({ error: "Poné la tarea" }); return; }
        const desde = iso(r0.desde), hasta = iso(r0.hasta) || desde;
        if (!desde) { res.status(400).json({ error: "Poné desde qué día" }); return; }
        if (hasta < desde) { res.status(400).json({ error: "La fecha final no puede ser anterior a la inicial" }); return; }
        const pe = Math.round(Number(r0.personas) || 0);
        const nuevo = { tipo, gremio, personas: pe >= 0 && pe < 1000 ? pe : 0, tarea, desde, hasta, nota: tx(r0.nota, 300) };
        const id = tx(r0.id, 40).replace(/[^A-Za-z0-9_-]/g, "");
        const i = id ? plan.findIndex((x) => x.id === id) : -1;
        if (i >= 0) plan[i] = { ...plan[i], ...nuevo, editado: Date.now() };
        else plan.push({ id: "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), ...nuevo, creado: Date.now(), por: NOMQ });
        await guardar(); res.status(200).json({ ok: true, plan, gremios }); return;
      }
      if (b.op === "ter_def_save") {
        const r0 = b.rec || {};
        const n = tx(r0.n, 160);
        if (!n) { res.status(400).json({ error: "Poné qué hay que definir" }); return; }
        const nuevo = { n, tarea: tx(r0.tarea, 60).replace(/[^A-Za-z0-9_.-]/g, ""), tareaN: tx(r0.tareaN, 140), ok: !!r0.ok, nota: tx(r0.nota, 300) };
        const id = tx(r0.id, 40).replace(/[^A-Za-z0-9_-]/g, "");
        const i = id ? defs.findIndex((x) => x.id === id) : -1;
        if (i >= 0) defs[i] = { ...defs[i], ...nuevo, editado: Date.now() };
        else defs.push({ id: "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), ...nuevo, creado: Date.now(), por: NOMQ });
        await guardar(); res.status(200).json({ ok: true, defs }); return;
      }
      if (b.op === "ter_def_del") {
        const id = tx(b.id, 40);
        defs = defs.filter((x) => x.id !== id);
        await guardar(); res.status(200).json({ ok: true, defs }); return;
      }
      if (b.op === "ter_plan_del") {
        const id = tx(b.id, 40);
        plan = plan.filter((x) => x.id !== id);
        await guardar(); res.status(200).json({ ok: true, plan }); return;
      }
      if (b.op === "ter_entrega") {
        entrega = iso(b.fecha);
        const ini = iso(b.inicio);
        if (ini && entrega && ini > entrega) { res.status(400).json({ error: "La fecha de inicio no puede ser posterior a la de entrega" }); return; }
        inicio = ini;
        await guardar(); res.status(200).json({ ok: true, entrega, inicio }); return;
      }
      if (b.op === "ter_base") {
        if (items.length) { res.status(200).json({ ok: true, entrega, items }); return; }
        const BASE = ["Guardas ganadas", "Varillas de terminación", "Pegamentos", "Pastina", "Rejillas para amurar", "Toalleros", "Portarrollos", "Jaboneros", "Extractores de baños", "Luces LED (tiras)", "Iluminación (tipo y cantidades)", "Bombas, skimmer, cámara de fondo, jets, tapa de caseta, luces, controladoras", "Térmicas, disyuntores, cables, UTP", "Sanitarios (inodoros, bidet)", "Elementos de herrería", "Tacho de basura (lo que exige el barrio)", "Luces de jardín (antes de la parquización)", "Campana de cocina", "Parrilla completa", "Revestimiento de paredes"];
        items = BASE.map((n, i) => ({ id: "t" + Date.now().toString(36) + i, n, cant: "", estado: "pendiente", gasto: 0, fecha: "", nota: "", creado: Date.now(), por: NOMQ }));
        await guardar(); res.status(200).json({ ok: true, entrega, items }); return;
      }
      if (b.op === "ter_save") {
        const r0 = b.rec || {};
        const n = tx(r0.n, 140);
        if (!n) { res.status(400).json({ error: "Poné el nombre del ítem" }); return; }
        const id = tx(r0.id, 40).replace(/[^A-Za-z0-9_-]/g, "");
        const g = Math.round(Number(r0.gasto) || 0);
        const nuevo = { n, rubro: tx(r0.rubro, 60), cant: tx(r0.cant, 80), estado: ESTT.includes(r0.estado) ? r0.estado : "pendiente", gasto: g >= 0 && g < 1e12 ? g : 0, fecha: iso(r0.fecha), nota: tx(r0.nota, 400) };
        const i = id ? items.findIndex((x) => x.id === id) : -1;
        if (i >= 0) items[i] = { ...items[i], ...nuevo, editado: Date.now(), editor: NOMQ };
        else items.push({ id: "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), ...nuevo, creado: Date.now(), por: NOMQ });
        await guardar(); res.status(200).json({ ok: true, items, entrega }); return;
      }
      if (b.op === "ter_del") {
        const id = tx(b.id, 40);
        items = items.filter((x) => x.id !== id);
        await guardar(); res.status(200).json({ ok: true, items }); return;
      }
      res.status(400).json({ error: "Operación desconocida" }); return;
    }

    if (typeof b.op === "string" && b.op.startsWith("ens_")) {
      const obra = String(b.obra || "");
      const cr = b.cred || {};
      const v = (await leer(H, "enseres")) || {};
      const quien = cr.rol === "dir" && dirOk(cr.codigo) ? "dir" : cr.rol === "jefe" && /^[A-Za-z0-9_-]{1,40}$/.test(obra) && norm(cr.codigo) && norm((cods.obras[obra] || {}).j) === norm(cr.codigo) ? "jefe" : cr.rol === "ens" && ((typeof v.tok === "string" && v.tok.length >= 16 && String(cr.codigo || "") === v.tok) || (v.abierto !== false && String(cr.codigo || "") === "LIBRE")) ? "ens" : "";
      if (!quien) { await pausa(600); res.status(403).json({ error: "Volvé a ingresar tu código para ver o cargar el stock de enseres." }); return; }
      const TIPOS0 = [{ id: "puntales", n: "Puntales", estado: false }, { id: "fenolicos", n: "Fenólicos negros", estado: true }, { id: "peris_propios", n: "Peris propios", estado: true }, { id: "peris_alq", n: "Peris alquilados", estado: true }];
      const tipos = Array.isArray(v.tipos) && v.tipos.length ? v.tipos : TIPOS0;
      let items = Array.isArray(v.items) ? v.items : [];
      const pedidos = Array.isArray(v.pedidos) ? v.pedidos : [];
      let inv = Array.isArray(v.inv) ? v.inv : []; // inventario compartido (pedido #101 t2): se conserva en todos los ens_*
      const txt = (x, n) => String(x == null ? "" : x).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
      // pedido #101 T6: los pedidos de enseres de otras obras no son stock compartido: la jefatura solo recibe los de sus obras
      const obrasJefe = quien === "jefe" ? Object.keys(cods.obras || {}).filter((o) => norm((cods.obras[o] || {}).j) === norm(cr.codigo)) : null;
      const pedV = (L) => (obrasJefe ? L.filter((p) => p && obrasJefe.includes(p.obra)) : L);
      if (b.op === "ens_get") { res.status(200).json({ ok: true, tipos, items, pedidos: pedV(pedidos), ...(quien === "dir" ? { tok: v.tok || "", abierto: v.abierto !== false } : {}) }); return; }
      if (b.op === "ens_link") { // solo Dirección: crea (o cambia, invalidando el anterior) el código del link del encargado
        if (quien !== "dir") { res.status(403).json({ error: "Solo Dirección" }); return; }
        const tok = !v.tok || b.nuevo ? crypto.randomBytes(18).toString("base64url") : v.tok;
        const abierto = typeof b.abierto === "boolean" ? b.abierto : v.abierto;
        await escribir(H, "enseres", { tipos, items, tok, abierto, inv, pedidos }); res.status(200).json({ ok: true, tok, abierto: abierto !== false }); return;
      }
      if (b.op === "ens_tipo") {
        const n = txt(b.nombre, 40); if (!n) { res.status(400).json({ error: "Falta el nombre" }); return; }
        if (tipos.some((t) => t.n.toLowerCase() === n.toLowerCase())) { res.status(200).json({ ok: true, tipos, items }); return; }
        const t = { id: "t" + Date.now().toString(36), n, estado: b.estado !== false };
        const T2 = tipos.concat([t]).slice(0, 40);
        await escribir(H, "enseres", { tipos: T2, items, tok: v.tok, abierto: v.abierto, inv, pedidos }); res.status(200).json({ ok: true, tipos: T2, items }); return;
      }
      if (b.op === "ens_orden") { // pedido #96: mover un ítem (tipo) a otra posición
        const id = txt(b.id, 40), i = tipos.findIndex((t) => t.id === id);
        if (i < 0) { res.status(200).json({ ok: true, tipos, items }); return; }
        const pos = Math.max(0, Math.min(tipos.length - 1, (parseInt(b.pos, 10) || 1) - 1));
        const T2 = tipos.slice(); const [m] = T2.splice(i, 1); T2.splice(pos, 0, m);
        await escribir(H, "enseres", { tipos: T2, items, tok: v.tok, abierto: v.abierto, inv, pedidos }); res.status(200).json({ ok: true, tipos: T2, items }); return;
      }
      if (b.op === "ens_del") { const id = txt(b.id, 40); items = items.filter((x) => x.id !== id); await escribir(H, "enseres", { tipos, items, tok: v.tok, abierto: v.abierto, inv, pedidos }); res.status(200).json({ ok: true, tipos, items }); return; }
      if (b.op === "ens_save") {
        const r = b.rec || {}; const tipo = tipos.find((t) => t.id === txt(r.tipo, 40));
        if (!tipo) { res.status(400).json({ error: "Tipo de enser inválido" }); return; }
        const cant = Math.round(Number(r.cant)); if (!(cant >= 0) || cant > 1000000) { res.status(400).json({ error: "Cantidad inválida" }); return; }
        const ubic = txt(r.ubic, 80); if (!ubic) { res.status(400).json({ error: "Falta la ubicación" }); return; }
        const id = /^[A-Za-z0-9_-]{6,40}$/.test(String(r.id || "")) ? String(r.id) : "e" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        const rec = { id, tipo: tipo.id, cant, ubic, estado: tipo.estado ? txt(r.estado, 40) : "", nota: txt(r.nota, 200), destino: txt(r.destino, 80), cuando: /^\d{4}-\d{2}-\d{2}$/.test(String(r.cuando || "")) ? String(r.cuando) : "", editado: Date.now(), por: quien };
        items = items.filter((x) => x.id !== id).concat([rec]).slice(-2000);
        await escribir(H, "enseres", { tipos, items, tok: v.tok, abierto: v.abierto, inv, pedidos }); res.status(200).json({ ok: true, rec, tipos, items }); return;
      }
      if (b.op === "ens_ped_add") { // pedido #100: pedido de enseres de una obra (no toca items ni stock)
        const r = b.rec || {}; const tipo = tipos.find((t) => t.id === txt(r.tipo, 40));
        if (!tipo) { res.status(400).json({ error: "Tipo de enser inválido" }); return; }
        const cant = Math.round(Number(r.cant)); if (!(cant > 0) || cant > 1000000) { res.status(400).json({ error: "Cantidad inválida" }); return; }
        const ob = txt(r.obra || obra, 80); if (!ob) { res.status(400).json({ error: "Falta la obra" }); return; }
        if (quien === "jefe" && ob !== obra) { res.status(403).json({ error: "Solo podés pedir para tu obra" }); return; }
        const id = "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        const rec = { id, obra: ob, tipo: tipo.id, cant, medida: txt(r.medida, 60), cuando: /^\d{4}-\d{2}-\d{2}$/.test(String(r.cuando || "")) ? String(r.cuando) : "", sugerencias: txt(r.sugerencias, 300), pidio: txt(r.pidio, 60), estado: "pendiente", creado: Date.now(), por: quien };
        const P2 = pedidos.concat([rec]).slice(-500);
        await escribir(H, "enseres", { tipos, items, tok: v.tok, abierto: v.abierto, inv, pedidos: P2 }); res.status(200).json({ ok: true, rec, pedidos: pedV(P2) }); return;
      }
      if (b.op === "ens_ped_estado") { // solo Dirección
        if (quien !== "dir") { res.status(403).json({ error: "Solo Dirección" }); return; }
        const id = txt(b.id, 40), est = txt(b.estado, 20);
        if (!["pendiente", "atendido", "cancelado"].includes(est)) { res.status(400).json({ error: "Estado inválido" }); return; }
        const i = pedidos.findIndex((x) => x.id === id); if (i < 0) { res.status(404).json({ error: "No existe el pedido" }); return; }
        const P2 = pedidos.slice(); P2[i] = { ...P2[i], estado: est, editado: Date.now() };
        await escribir(H, "enseres", { tipos, items, tok: v.tok, abierto: v.abierto, inv, pedidos: P2 }); res.status(200).json({ ok: true, rec: P2[i], pedidos: P2 }); return;
      }
      // ===== Inventario compartido (pedido #101 t2): herramientas, máquinas y sobrantes de todas las obras =====
      if (b.op === "ens_inv_list") { // cualquier jefe de obra o Dirección ve el de todas las obras; de las ajenas solo los campos públicos
        if (quien !== "dir" && quien !== "jefe") { res.status(403).json({ error: "Sin permiso" }); return; }
        res.status(200).json({ ok: true, inv: inv.map((x) => ({ id: x.id, obra: x.obra, clase: x.clase, nombre: x.nombre, cantidad: x.cantidad, estado: x.estado, foto: x.foto, disponible: x.disponible })) }); return;
      }
      if (b.op === "ens_inv_up_url") { // URL firmada para subir la foto de un ítem del inventario (solo imágenes, hasta 10 MB)
        if (quien !== "dir" && quien !== "jefe") { res.status(403).json({ error: "Sin permiso" }); return; }
        const nm = txt(b.name, 120), sz = Number(b.size) || 0, tipoF = txt(b.tipo, 60);
        if (sz <= 0 || sz > 10e6) { res.status(400).json({ error: "La foto debe pesar hasta 10 MB" }); return; }
        if (tipoF && !/^image\//i.test(tipoF)) { res.status(400).json({ error: "Solo imágenes" }); return; }
        const ext = ((/\.([A-Za-z0-9]{1,5})$/.exec(nm) || [])[1] || "jpg").toLowerCase();
        const obraF = quien === "jefe" ? obra : (/^[A-Za-z0-9_-]{1,40}$/.test(obra) ? obra : "inv");
        const path = `${obraF}/inv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const firmar = () => fetch(`${URL_BASE}/storage/v1/object/upload/sign/nexo2-fotos/${path}`, { method: "POST", headers: H, body: "{}" });
        let r = await firmar();
        if (!r.ok) { await fetch(`${URL_BASE}/storage/v1/bucket`, { method: "POST", headers: H, body: JSON.stringify({ id: "nexo2-fotos", name: "nexo2-fotos", public: true }) }); r = await firmar(); }
        if (!r.ok) { res.status(502).json({ error: "No se pudo preparar la subida" }); return; }
        const j = await r.json(); const rel = String(j.url || "");
        const up = rel.startsWith("http") ? rel : rel ? `${URL_BASE}/storage/v1${rel.startsWith("/") ? "" : "/"}${rel}` : j.token ? `${URL_BASE}/storage/v1/object/upload/sign/nexo2-fotos/${path}?token=${j.token}` : "";
        if (!up) { res.status(502).json({ error: "No se pudo preparar la subida" }); return; }
        res.status(200).json({ ok: true, up, pub: NEW_PUB + path }); return;
      }
      if (b.op === "ens_inv_add" || b.op === "ens_inv_edit" || b.op === "ens_inv_del") {
        if (quien !== "dir" && quien !== "jefe") { res.status(403).json({ error: "Sin permiso" }); return; }
        const guardar = async (L) => { await escribir(H, "enseres", { tipos, items, pedidos, inv: L, tok: v.tok, abierto: v.abierto }); };
        if (b.op === "ens_inv_add") {
          const r = b.rec || {};
          const clase = txt(r.clase, 20); if (!["herramienta", "máquina", "sobrante", "enser"].includes(clase)) { res.status(400).json({ error: "Clase inválida" }); return; }
          const nombre = txt(r.nombre, 80); if (!nombre) { res.status(400).json({ error: "Falta el nombre" }); return; }
          const cantidad = Number(r.cantidad); if (!Number.isInteger(cantidad) || cantidad < 0 || cantidad > 1000000) { res.status(400).json({ error: "Cantidad inválida" }); return; }
          const foto = txt(r.foto, 500); if (foto && !/^https:\/\//.test(foto)) { res.status(400).json({ error: "Foto inválida" }); return; }
          if (r.disponible != null && typeof r.disponible !== "boolean") { res.status(400).json({ error: "Disponible inválido" }); return; }
          const obraI = quien === "jefe" ? obra : txt(r.obra || b.obra, 40);
          if (!/^[A-Za-z0-9_-]{1,40}$/.test(obraI)) { res.status(400).json({ error: "Obra inválida" }); return; }
          if (inv.length >= 3000) { res.status(400).json({ error: "Inventario lleno" }); return; }
          const rec = { id: "i" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), obra: obraI, clase, nombre, cantidad, estado: txt(r.estado, 40), foto, disponible: r.disponible !== false, editado: Date.now(), por: quien };
          inv = inv.concat([rec]); await guardar(inv); res.status(200).json({ ok: true, rec }); return;
        }
        const id = txt(b.id || (b.rec && b.rec.id), 40);
        const ant = inv.find((x) => x.id === id);
        if (!ant) { res.status(404).json({ error: "Ítem no encontrado" }); return; }
        if (quien === "jefe" && ant.obra !== obra) { res.status(403).json({ error: "Solo podés modificar el inventario de tu obra" }); return; }
        if (b.op === "ens_inv_del") { inv = inv.filter((x) => x.id !== id); await guardar(inv); res.status(200).json({ ok: true }); return; }
        const r = b.rec || {}; const rec = { ...ant };
        if (r.clase != null) { const c = txt(r.clase, 20); if (!["herramienta", "máquina", "sobrante", "enser"].includes(c)) { res.status(400).json({ error: "Clase inválida" }); return; } rec.clase = c; }
        if (r.nombre != null) { const n = txt(r.nombre, 80); if (!n) { res.status(400).json({ error: "Falta el nombre" }); return; } rec.nombre = n; }
        if (r.cantidad != null) { const c = Number(r.cantidad); if (!Number.isInteger(c) || c < 0 || c > 1000000) { res.status(400).json({ error: "Cantidad inválida" }); return; } rec.cantidad = c; }
        if (r.estado != null) rec.estado = txt(r.estado, 40);
        if (r.foto != null) { const f = txt(r.foto, 500); if (f && !/^https:\/\//.test(f)) { res.status(400).json({ error: "Foto inválida" }); return; } rec.foto = f; }
        if (r.disponible != null) { if (typeof r.disponible !== "boolean") { res.status(400).json({ error: "Disponible inválido" }); return; } rec.disponible = r.disponible; }
        rec.editado = Date.now(); rec.por = quien; // la obra del ítem no se cambia
        inv = inv.map((x) => (x.id === id ? rec : x)); await guardar(inv); res.status(200).json({ ok: true, rec }); return;
      }
      res.status(400).json({ error: "Operación desconocida" }); return;
    }

    if (typeof b.op === "string" && b.op.startsWith("adic_")) {
      const obra = String(b.obra || "");
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(obra)) { res.status(400).json({ error: "Obra inválida" }); return; }
      const cr = b.cred || {};
      const quien = cr.rol === "dir" && dirOk(cr.codigo) ? "dir" : cr.rol === "jefe" && norm(cr.codigo) && norm((cods.obras[obra] || {}).j) === norm(cr.codigo) ? "jefe" : cr.rol === "est" && norm(cr.codigo) && norm((cods.obras[obra] || {}).e) === norm(cr.codigo) ? "est" : "";
      if (!quien) { await pausa(600); res.status(403).json({ error: "Volvé a ingresar tu código para ver o guardar adicionales." }); return; }
      if (quien === "est" && b.op !== "adic_list" && b.op !== "adic_est_act") { res.status(403).json({ error: "El estudio solo aprueba u observa lo que le manda Dirección" }); return; }
      // lo que sale hacia cada rol: Jefatura NUNCA recibe el valor de un adicional que creó ella; el Estudio solo ve los que Dirección le envió
      const paraRol = (x) => {
        if (!x || !x.origenJefe) return x;
        if (quien === "jefe") { const { valor, cotiz, cert, ...r } = x; return { ...r, cotiz: {}, sinMonto: true }; }
        return x;
      };
      const clave = "adic_" + obra;
      // adicionales del circuito nuevo (pedido p8): la jefatura no ve la cotización
      const idsCirc = async () => { const w = await leer(H, "ctrec_" + obra); return new Set(((w && w.items) || []).filter(enCirc).map((x) => String(x.id))); };
      if (b.op === "adic_list") {
        const v = await leer(H, clave); let L = (v && v.items) || [];
        if (quien === "jefe") { const C = await idsCirc(); L = L.map((x) => (x.ctRec && C.has(String(x.ctRec)) ? { ...x, cotiz: {}, sinMonto: true } : x)); }
        if (quien === "est") L = L.filter((x) => x.origenJefe && ["enviado_est", "aprobado", "obs_est"].includes(x.estadoJ));
        res.status(200).json({ ok: true, items: L.map(paraRol) }); return;
      }
      const id = String((b.rec && b.rec.id) || b.id || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
      if (!id) { res.status(400).json({ error: "Adicional inválido" }); return; }
      if (b.op === "adic_dir_act") {
        if (quien !== "dir") { res.status(403).json({ error: "Solo Dirección" }); return; }
        const v = await leer(H, clave); const L = (v && v.items) || []; const it = L.find((x) => x.id === id && x.origenJefe);
        if (!it) { res.status(404).json({ error: "No existe" }); return; }
        const acc = String(b.acc || ""), t = Date.now(), motivo = String(b.motivo || "").slice(0, 400).trim();
        if (acc === "enviar") {
          const val = Math.round(Number(b.valor));
          if (!(val > 0) || val > 1e12) { res.status(400).json({ error: "Poné el valor" }); return; }
          if (!["espera_dir", "obs_est"].includes(it.estadoJ)) { res.status(400).json({ error: "Ya no está esperando a Dirección" }); return; }
          it.valor = val; it.estadoJ = "enviado_est"; it.hist = (it.hist || []).concat([{ t, por: "dir", nom: "Dirección", tx: "Enviado al estudio" }]).slice(-60);
        } else if (acc === "observar" || acc === "desestimar") {
          if (!motivo) { res.status(400).json({ error: "Escribí el motivo" }); return; }
          if (!["espera_dir", "obs_est"].includes(it.estadoJ)) { res.status(400).json({ error: "Ya no está esperando a Dirección" }); return; }
          it.estadoJ = acc === "observar" ? "observado" : "desestimado"; it.motivo = motivo;
          it.hist = (it.hist || []).concat([{ t, por: "dir", nom: "Dirección", tx: (acc === "observar" ? "Observado: " : "Desestimado: ") + motivo }]).slice(-60);
        } else { res.status(400).json({ error: "Acción inválida" }); return; }
        it.editado = t; await escribir(H, clave, { items: L });
        if (acc === "enviar") await avisarRol(H, "est", obra, { title: "Adicional para aprobar", body: String(it.txt || "").slice(0, 100), tag: "aje-" + id });
        else await avisarRol(H, "jefe", obra, { title: acc === "observar" ? "Dirección observó el adicional" : "Dirección desestimó el adicional", body: motivo.slice(0, 100), tag: "ajr-" + id });
        res.status(200).json({ ok: true, rec: it }); return;
      }
      if (b.op === "adic_est_act") {
        if (quien !== "est") { res.status(403).json({ error: "Solo el estudio" }); return; }
        const v = await leer(H, clave); const L = (v && v.items) || []; const it = L.find((x) => x.id === id && x.origenJefe && x.estadoJ === "enviado_est");
        if (!it) { res.status(404).json({ error: "Ya no está esperando al estudio" }); return; }
        const acc = String(b.acc || ""), t = Date.now(), motivo = String(b.motivo || "").slice(0, 400).trim();
        if (acc === "aprobar") { it.estadoJ = "aprobado"; it.autorizadoPor = "Estudio de arquitectura"; it.resolucion = "APROBADO para ejecutar"; it.hist = (it.hist || []).concat([{ t, por: "est", nom: "Estudio", tx: "Aprobado" }]).slice(-60); }
        else if (acc === "observar") { if (!motivo) { res.status(400).json({ error: "Escribí el motivo" }); return; } it.estadoJ = "obs_est"; it.motivo = motivo; it.hist = (it.hist || []).concat([{ t, por: "est", nom: "Estudio", tx: "Observado: " + motivo }]).slice(-60); }
        else { res.status(400).json({ error: "Acción inválida" }); return; }
        it.editado = t; await escribir(H, clave, { items: L });
        await avisarRol(H, "dir", obra, { title: acc === "aprobar" ? "El estudio aprobó el adicional" : "El estudio observó el adicional", body: String(it.txt || "").slice(0, 100), tag: "aja-" + id });
        if (acc === "aprobar") await avisarRol(H, "jefe", obra, { title: "Adicional aprobado", body: String(it.txt || "").slice(0, 100), tag: "ajj-" + id });
        res.status(200).json({ ok: true, rec: paraRol(it) }); return;
      }
      if (b.op === "adic_jefe_new") {
        if (quien !== "jefe") { res.status(403).json({ error: "Lo crea la jefatura de obra" }); return; }
        const rg = ((await leer(H, "regobra_" + obra)) || {}).items || []; const cam = rg.find((x) => x && x.id === String(b.cambio || "") && x.tipo === "cambio");
        if (!cam) { res.status(404).json({ error: "No existe ese cambio" }); return; }
        const r = await crearAdicJefe(H, obra, cam); res.status(200).json({ ok: true, rec: paraRol(r.rec), nuevo: r.nuevo }); return;
      }
      if (b.op === "adic_del") { const v = await leer(H, clave); await escribir(H, clave, { items: ((v && v.items) || []).filter((x) => x.id !== id) }); res.status(200).json({ ok: true }); return; }
      if (b.op === "adic_save") {
        const raw = JSON.stringify(b.rec || {});
        if (raw.length > 20000) { res.status(400).json({ error: "El certificado es demasiado largo" }); return; }
        let rec = { ...JSON.parse(raw), id, obra, editado: Date.now(), por: quien };
        if (Array.isArray(rec.fotos)) rec.fotos = rec.fotos.filter((u) => typeof u === "string" && u.startsWith(NEW_PUB)).slice(0, 20); // pedido #94: fotos del adicional
        const v = await leer(H, clave);
        const prevA = ((v && v.items) || []).find((x) => x.id === id);
        if (prevA) ["ctRec", "ctNum", "fotos"].forEach((k) => { if (prevA[k] != null && rec[k] == null) rec[k] = prevA[k]; });
        if (prevA && prevA.origenJefe) {
          rec = { ...prevA, ...rec };
          // el circuito Jefatura → Dirección → Estudio solo se mueve con sus propias acciones; guardar el certificado no toca valor, estado ni historial
          ["origenJefe", "cambioId", "estadoJ", "valor", "hist", "motivo", "autorizadoPor", "resolucion", "cotiz", "creado"].forEach((k) => { if (prevA[k] !== undefined) rec[k] = prevA[k]; else delete rec[k]; });
          if (quien === "jefe" && prevA.estadoJ === "observado") { rec.estadoJ = "espera_dir"; rec.hist = (prevA.hist || []).concat([{ t: Date.now(), por: "jefe", nom: "Jefatura de obra", tx: "Corregido y reenviado" }]).slice(-60); }
          if (quien === "jefe") delete rec.sinMonto;
        } else if (quien === "jefe" && !prevA && !rec.ctRec) {
          // pedido Nico 29/12 punto 5: el adicional que arma Jefatura entra en el circuito Jefatura → Dirección (valor) → Estudio; Jefatura no pone cotización ni autorización
          rec.origenJefe = true; rec.estadoJ = "espera_dir"; delete rec.valor; delete rec.cotiz; delete rec.resolucion; delete rec.autorizadoPor; delete rec.cambioId; rec.creado = Date.now();
          rec.hist = [{ t: Date.now(), por: "jefe", nom: "Jefatura de obra", tx: "Creado por la jefatura" }];
        } else if (quien !== "dir") { delete rec.origenJefe; delete rec.estadoJ; delete rec.valor; delete rec.cambioId; delete rec.hist; }
        const circ = quien === "jefe" && prevA && prevA.ctRec ? (await idsCirc()).has(String(prevA.ctRec)) : false;
        if (circ) { rec.cotiz = prevA.cotiz; delete rec.sinMonto; } // la jefatura no puede tocar la cotización
        const items = ((v && v.items) || []).filter((x) => x.id !== id); items.push(rec);
        await escribir(H, clave, { items: items.slice(-300) });
        if (quien === "jefe" && rec.origenJefe && !prevA) await avisarRol(H, "dir", obra, { title: "Adicional para valorizar", body: String(rec.txt || rec.descripcionTecnica || "").slice(0, 100), tag: "ajv-" + id });
        if (quien === "jefe" && prevA && prevA.origenJefe && prevA.estadoJ === "observado") await avisarRol(H, "dir", obra, { title: "Adicional corregido por la jefatura", body: String(rec.txt || "").slice(0, 100), tag: "ajv-" + id });
        if (rec.ctRec) {
          // la resolución de Dirección vuelve al contratista (aprobado para ejecutar → en verde en su app)
          try {
            const k2 = "ctrec_" + obra; const v2 = await leer(H, k2); const it = v2 && (v2.items || []).find((x) => x.id === String(rec.ctRec));
            if (it) {
              const res0 = (it.cert && it.cert.res) || "En revisión"; const res1 = String(rec.resolucion || "En revisión").slice(0, 60);
              it.cert = { ...(it.cert || {}), res: res1, aut: String(rec.autorizadoPor || "").slice(0, 120) };
              if (rec.cotiz && !circ) { it.cert.cot = {}; Object.entries(rec.cotiz).slice(0, 8).forEach(([kk, x]) => { it.cert.cot[kk] = { u: String((x || {}).unidad || ""), c: String((x || {}).cant || ""), p: String((x || {}).punit || "") }; }); }
              const t = Date.now(); it.editado = t;
              if (res1 !== res0) { it.hist = (Array.isArray(it.hist) ? it.hist : []).concat([{ t, por: "dir", nom: "Dirección", tx: "Adicional: " + res1 + (rec.autorizadoPor ? " · " + rec.autorizadoPor : "") }]).slice(-100); if (!it.primeraResp) it.primeraResp = t; }
              await escribir(H, k2, { ...v2, items: v2.items });
            }
          } catch (e) {}
        }
        res.status(200).json({ ok: true, rec: paraRol(rec) }); return;
      }
      res.status(400).json({ error: "Operación desconocida" }); return;
    }

    // ===== Remitos (pedido #51 V1): los carga la jefatura de la obra; Dirección los lee todos. Claves propias remito_<id> + índice remitos_<obra>. =====
    // La jefatura NUNCA guarda ni recibe precios o montos (se arma el registro solo con campos conocidos y, al devolver, paraJefeRem quita todo lo de precio).
    if (typeof b.op === "string" && b.op.startsWith("rem_")) {
      const OKR = (x) => /^[A-Za-z0-9_-]{1,40}$/.test(String(x || ""));
      const cr = b.cred || {};
      const esDir = cr.rol === "dir" && dirOk(cr.codigo);
      const quien = esDir ? "dir" : (cr.rol === "jefe" && norm(cr.codigo) && OKR(b.obra) && norm((cods.obras[String(b.obra)] || {}).j) === norm(cr.codigo) ? "jefe" : "");
      if (!quien) { await pausa(600); res.status(403).json({ error: "Volvé a ingresar tu código para ver o guardar remitos." }); return; }
      const paraJefeRem = (x) => {
        if (!x || typeof x !== "object") return x;
        const { precio, monto, total, subtotal, importe, ...r } = x;
        r.renglones = (Array.isArray(x.renglones) ? x.renglones : []).map((g) => { const { precio: p1, punit, subtotal: s1, monto: m1, importe: i1, total: t1, ...rr } = g || {}; return rr; });
        return r;
      };
      const salida = (x) => (quien === "jefe" ? paraJefeRem(x) : x);
      const rStr = (x, n) => String(x == null ? "" : x).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
      const leerIdx = async (o) => { const v = await leer(H, "remitos_" + o); return Array.isArray(v && v.ids) ? v.ids.map(String) : []; };
      if (b.op === "rem_list") {
        const obras = quien === "jefe" ? [String(b.obra)] : (OKR(b.obra) ? [String(b.obra)] : Object.keys(cods.obras || {}).filter(OKR).slice(0, 80));
        const out = [];
        for (const o of obras) {
          let ids = (await leerIdx(o)).filter(OKR);
          try { // completa el índice con las claves remito_* de la obra (altas simultáneas pueden haber perdido ids); no borra nada
            const q = await fetch(`${URL_BASE}/rest/v1/nexo2_estado?select=clave&clave=like.${encodeURIComponent("remito_*")}&valor->>obra=eq.${encodeURIComponent(o)}&limit=1000`, { headers: H });
            const rows = q.ok ? await q.json() : [];
            const extra = (Array.isArray(rows) ? rows : []).map((x) => String((x && x.clave) || "")).filter((k) => /^remito_/.test(k)).map((k) => k.slice(7)).filter((i) => OKR(i) && !ids.includes(i));
            if (extra.length) { ids = [...ids, ...extra]; await escribir(H, "remitos_" + o, { ids: ids.slice(-500) }); }
          } catch (e) { /* sin reconciliar: queda el índice que hay */ }
          ids = ids.slice(-200);
          const rs = await Promise.all(ids.map((i) => leer(H, "remito_" + i).catch(() => null)));
          rs.forEach((r) => { if (r && r.obra === o) out.push(salida(r)); });
        }
        out.sort((a, c) => (c.t || 0) - (a.t || 0));
        res.status(200).json({ ok: true, items: out.slice(0, 300) }); return;
      }
      if (b.op === "rem_get") {
        const id = String(b.id || (b.rec && b.rec.id) || "");
        if (!OKR(id)) { res.status(400).json({ error: "Remito inválido" }); return; }
        const r = await leer(H, "remito_" + id);
        if (!r || (quien === "jefe" && r.obra !== String(b.obra))) { res.status(404).json({ error: "No encontrado" }); return; }
        res.status(200).json({ ok: true, rec: salida(r) }); return;
      }
      if (b.op === "rem_save") {
        const R = b.rec && typeof b.rec === "object" ? b.rec : {};
        const id = String(R.id || b.id || "");
        const obra = String(b.obra || R.obra || "");
        if (!OKR(id) || id.length < 8 || !OKR(obra) || !cods.obras[obra]) { res.status(400).json({ error: "Remito inválido" }); return; }
        if (quien === "jefe" && R.obra && String(R.obra) !== obra) { res.status(403).json({ error: "Ese remito es de otra obra." }); return; }
        if (JSON.stringify(R).length > 400000) { res.status(400).json({ error: "El remito es demasiado largo" }); return; }
        const previo = await leer(H, "remito_" + id);
        if (previo) { // reenvío o id ya usado: nunca se pisa
          if (previo.obra !== obra) { res.status(403).json({ error: "Ese remito es de otra obra." }); return; }
          res.status(200).json({ ok: true, dup: true, rec: salida(previo) }); return;
        }
        const ESTR = ["llegó", "faltó"];
        const renglones = (Array.isArray(R.renglones) ? R.renglones : []).slice(0, 200).map((g, i) => {
          g = g || {}; const cant = Math.max(0, Math.min(1e9, Number(String(g.cant == null ? "" : g.cant).replace(",", ".")) || 0));
          const o = { id: OKR(g.id) ? String(g.id) : "r" + (i + 1), material: rStr(g.material, 120), cant: Math.round(cant * 100) / 100, unidad: rStr(g.unidad, 20), estado: ESTR.includes(g.estado) ? g.estado : "llegó" };
          if (quien === "dir" && g.precio != null && g.precio !== "") o.precio = Math.max(0, Math.min(1e12, Math.round(Number(g.precio) || 0)));
          return o;
        }).filter((g) => g.material);
        const fotos = (Array.isArray(R.fotos) ? R.fotos : []).filter((u) => typeof u === "string" && u.startsWith(NEW_PUB)).slice(0, 10).map((u) => u.slice(0, 600));
        const fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(R.fecha || "")) ? String(R.fecha) : "";
        const rec = { id, obra, etapa: rStr(R.etapa, 120), proveedor: rStr(R.proveedor, 120), nro: rStr(R.nro, 40), fecha, estado: "enviado", por: quien, t: Date.now(), renglones, fotos };
        if (typeof b.cid === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(b.cid)) rec.cid = b.cid;
        if (!(await escribirSiNo(H, "remito_" + id, rec))) { const p2 = await leer(H, "remito_" + id); if (p2 && p2.obra === obra) { res.status(200).json({ ok: true, dup: true, rec: salida(p2) }); return; } res.status(403).json({ error: "Ese remito es de otra obra." }); return; }
        // índice de la obra: se agrega el id y se verifica (si dos remitos entran a la vez, se reintenta para no perder ninguno)
        for (let k = 0; k < 4; k++) { const ids = await leerIdx(obra); if (!ids.includes(id)) await escribir(H, "remitos_" + obra, { ids: [...ids, id].slice(-500) }); if ((await leerIdx(obra)).includes(id)) break; }
        const nomObra = rStr(b.obraNombre, 60) || obra;
        await avisarRol(H, "dir", obra, { title: "Remito recibido · " + (rec.proveedor || "sin proveedor") + " · " + nomObra, body: (renglones.length || 0) + (renglones.length === 1 ? " renglón" : " renglones") + (renglones.some((g) => g.estado === "faltó") ? " · con faltantes" : ""), tag: "rem-" + id });
        res.status(200).json({ ok: true, rec: salida(rec) }); return;
      }
      if (b.op === "rem_edit") { // pedido #83: la jefatura corrige su propio remito mientras siga "enviado"; no toca precios ni estado
        if (quien !== "jefe") { res.status(403).json({ error: "Solo la jefatura de obra edita sus remitos." }); return; }
        const R = b.rec && typeof b.rec === "object" ? b.rec : {};
        const id = String(b.id || R.id || "");
        if (!OKR(id)) { res.status(400).json({ error: "Remito inválido" }); return; }
        if (JSON.stringify(R).length > 400000) { res.status(400).json({ error: "El remito es demasiado largo" }); return; }
        const r = await leer(H, "remito_" + id);
        if (!r) { res.status(404).json({ error: "No encontrado" }); return; }
        if (r.obra !== String(b.obra) || r.por !== "jefe" || r.estado !== "enviado") { res.status(403).json({ error: "Este remito ya no se puede editar." }); return; }
        const cidE = typeof b.cid === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(b.cid) ? b.cid : "";
        if (cidE && r.ecid === cidE) { res.status(200).json({ ok: true, dup: true, rec: salida(r) }); return; }
        const exEd = Number(r.editado && r.editado.t) || Number(r.t) || 0;
        if (b.chk && Number(b.base) > 0 && exEd > Number(b.base)) { res.status(409).json({ error: "El servidor ya tiene una copia más nueva.", rec: salida(r) }); return; }
        const ESTE = ["llegó", "faltó"];
        const nm = (t) => String(t == null ? "" : t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
        const prev = {}; (Array.isArray(r.renglones) ? r.renglones : []).forEach((g) => { if (g && g.id != null) prev[String(g.id)] = g; });
        const renglones = (Array.isArray(R.renglones) ? R.renglones : []).slice(0, 200).map((g, i) => {
          g = g || {}; const cant = Math.max(0, Math.min(1e9, Number(String(g.cant == null ? "" : g.cant).replace(",", ".")) || 0));
          const gid = OKR(g.id) ? String(g.id) : "r" + (i + 1);
          const o = { id: gid, material: rStr(g.material, 120), cant: Math.round(cant * 100) / 100, unidad: rStr(g.unidad, 20), estado: ESTE.includes(g.estado) ? g.estado : "llegó" };
          const pv = prev[gid]; if (pv && pv.precio != null && pv.precio !== "" && nm(pv.material) === nm(o.material)) o.precio = pv.precio;
          return o;
        }).filter((g) => g.material);
        if (!renglones.length) { res.status(400).json({ error: "El remito tiene que tener al menos un renglón." }); return; }
        const keep = Array.isArray(r.fotos) ? r.fotos : []; // las fotos existentes se conservan siempre completas
        const nuevas = (Array.isArray(R.fotos) ? R.fotos : []).filter((u) => typeof u === "string" && u.startsWith(NEW_PUB)).map((u) => u.slice(0, 600)).filter((u, i, a) => !keep.includes(u) && a.indexOf(u) === i).slice(0, Math.max(0, 10 - keep.length));
        const rec = { ...r, renglones, fotos: [...keep, ...nuevas], editado: { t: Date.now(), por: "Jefatura de obra" } };
        if (R.proveedor != null) rec.proveedor = rStr(R.proveedor, 120);
        if (R.nro != null) rec.nro = rStr(R.nro, 40);
        if (R.etapa != null) rec.etapa = rStr(R.etapa, 120);
        if (R.fecha != null) rec.fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(R.fecha)) ? String(R.fecha) : (r.fecha || "");
        if (cidE) rec.ecid = cidE;
        const r2 = await leer(H, "remito_" + id); // si lo revisaron o borraron mientras tanto, no se pisa
        if (!r2) { res.status(404).json({ error: "No encontrado" }); return; }
        if (r2.estado !== "enviado") { res.status(403).json({ error: "Este remito ya no se puede editar." }); return; }
        await escribir(H, "remito_" + id, rec);
        res.status(200).json({ ok: true, rec: salida(rec) }); return;
      }
      if (b.op === "rem_del") { // solo el propio remito, todavía no aprobado
        const id = String(b.id || (b.rec && b.rec.id) || "");
        if (!OKR(id)) { res.status(400).json({ error: "Remito inválido" }); return; }
        const r = await leer(H, "remito_" + id);
        if (!r) { res.status(200).json({ ok: true, ya: true }); return; }
        if (r.obra !== String(b.obra || r.obra) || (quien === "jefe" && r.obra !== String(b.obra)) || r.por !== quien || r.estado !== "enviado") { res.status(403).json({ error: "Este remito ya no se puede borrar." }); return; }
        await fetch(`${URL_BASE}/rest/v1/nexo2_estado?clave=eq.${encodeURIComponent("remito_" + id)}`, { method: "DELETE", headers: H });
        const ids = await leerIdx(r.obra); await escribir(H, "remitos_" + r.obra, { ids: ids.filter((x) => x !== id) });
        res.status(200).json({ ok: true }); return;
      }
      // ---- pedido #51 V3b: revisión de Dirección. Solo toca estado, etapa, obra y el precio de cada renglón del MISMO remito; nunca borra renglones ni fotos. ----
      const nrmR = (t) => String(t == null ? "" : t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
      const keyP = (g) => (nrmR(g.material) + "|" + nrmR(g.unidad)).slice(0, 160);
      const precioN = (v) => { const n = Math.round(Number(v)); return isFinite(n) && n > 0 ? Math.min(1e12, n) : 0; };
      if (b.op === "rem_precios") { // precios de la última vez, por obra, en clave propia remprecios_<obra>
        if (quien !== "dir") { res.status(403).json({ error: "Solo Dirección." }); return; }
        const obras = OKR(b.obra) ? [String(b.obra)] : Object.keys(cods.obras || {}).filter(OKR).slice(0, 80);
        const out = {};
        for (const o of obras) { const v = await leer(H, "remprecios_" + o); if (v && v.p && typeof v.p === "object") out[o] = v.p; }
        res.status(200).json({ ok: true, precios: out }); return;
      }
      if (b.op === "rem_rev") {
        if (quien !== "dir") { res.status(403).json({ error: "Solo Dirección." }); return; }
        const id = String(b.id || "");
        if (!OKR(id)) { res.status(400).json({ error: "Remito inválido" }); return; }
        const r = await leer(H, "remito_" + id);
        if (!r) { res.status(404).json({ error: "No encontrado" }); return; }
        if (r.estado !== "enviado") { res.status(409).json({ error: "Este remito ya fue revisado.", rec: r }); return; }
        if (b.baseEd != null && Number(r.editado && r.editado.t) > Number(b.baseEd) && Number(b.baseEd) >= 0) { res.status(409).json({ error: "El jefe de obra editó este remito. Revisalo de nuevo.", rec: r }); return; }
        const acc = String(b.accion || "guardar");
        if (!["guardar", "aprobar", "devolver"].includes(acc)) { res.status(400).json({ error: "Acción inválida" }); return; }
        const obraAnt = String(r.obra || "");
        let obraNva = obraAnt;
        if (b.obraNueva != null && String(b.obraNueva) !== obraAnt) {
          if (!OKR(b.obraNueva) || !cods.obras[String(b.obraNueva)]) { res.status(400).json({ error: "Obra inválida" }); return; }
          obraNva = String(b.obraNueva);
        }
        const rec = { ...r, obra: obraNva };
        if (b.etapa != null) rec.etapa = rStr(b.etapa, 120);
        const pr = b.precios && typeof b.precios === "object" ? b.precios : {};
        const rec_ = new Set(Array.isArray(b.recordar) ? b.recordar.map(String) : []);
        const memo = {};
        rec.renglones = (Array.isArray(r.renglones) ? r.renglones : []).map((g) => {
          const n = precioN(pr[g.id]);
          if (!n || g.estado === "faltó") return g;
          const g2 = { ...g, precio: n };
          if (rec_.has(String(g.id)) && g.estado !== "faltó") { const k = keyP(g); if (k.length > 1) memo[k] = n; }
          return g2;
        });
        if (acc === "aprobar") { rec.estado = "aprobado"; rec.revT = Date.now(); rec.revPor = "dir"; }
        else if (acc === "devolver") { rec.estado = "devuelto"; rec.devT = Date.now(); rec.revPor = "dir"; }
        const r2 = await leer(H, "remito_" + id); // si lo borraron mientras tanto, no se recrea
        if (!r2) { res.status(404).json({ error: "No encontrado" }); return; }
        if (r2.estado !== "enviado") { res.status(409).json({ error: "Este remito ya fue revisado.", rec: r2 }); return; }
        if (b.baseEd != null && Number(r2.editado && r2.editado.t) > Number(b.baseEd)) { res.status(409).json({ error: "El jefe de obra editó este remito. Revisalo de nuevo.", rec: r2 }); return; }
        await escribir(H, "remito_" + id, rec);
        if (obraNva !== obraAnt) {
          for (let k = 0; k < 4; k++) { const ids = await leerIdx(obraNva); if (!ids.includes(id)) await escribir(H, "remitos_" + obraNva, { ids: [...ids, id].slice(-500) }); if ((await leerIdx(obraNva)).includes(id)) break; }
          const ant = await leerIdx(obraAnt); if (ant.includes(id)) await escribir(H, "remitos_" + obraAnt, { ids: ant.filter((x) => x !== id) });
        }
        if (Object.keys(memo).length) { // se suma a lo guardado, sin pisar los demás precios
          const v = await leer(H, "remprecios_" + obraNva); const p = v && v.p && typeof v.p === "object" ? { ...v.p } : {};
          Object.assign(p, memo);
          const ks = Object.keys(p); if (ks.length > 600) ks.slice(0, ks.length - 600).forEach((k) => delete p[k]);
          await escribir(H, "remprecios_" + obraNva, { p, t: Date.now() });
        }
        res.status(200).json({ ok: true, rec }); return;
      }
      res.status(400).json({ error: "Operación desconocida" }); return;
    }

    // ===== Compras (solo Dirección): ítems, pedidos de cotización y presupuestos de cada obra =====
    if (typeof b.op === "string" && b.op.startsWith("cmpr_")) {
      const cr = b.cred || {};
      if (!(cr.rol === "dir" && dirOk(cr.codigo))) { await pausa(600); res.status(403).json({ error: "Volvé a ingresar tu código de Dirección." }); return; }
      const OK = (x) => /^[A-Za-z0-9_-]{1,40}$/.test(String(x || ""));
      if (b.op === "cmpr_all") {
        const ids = (Array.isArray(b.obras) ? b.obras : []).map(String).filter(OK).slice(0, 60);
        const docs = {};
        await Promise.all(ids.map(async (id) => { const v = await leer(H, "compras_" + id); if (v && v.doc) docs[id] = { doc: v.doc, t: v.t || 0 }; }));
        res.status(200).json({ ok: true, docs }); return;
      }
      if (!OK(b.obra)) { res.status(400).json({ error: "Obra inválida" }); return; }
      const clave = "compras_" + b.obra;
      if (b.op === "cmpr_get") { const v = await leer(H, clave); res.status(200).json({ ok: true, doc: (v && v.doc) || null, t: (v && v.t) || 0 }); return; }
      if (b.op === "cmpr_set") {
        const raw = JSON.stringify(b.doc || {});
        if (raw.length > 900000) { res.status(400).json({ error: "Compras ocupa demasiado: borrá pedidos o presupuestos viejos." }); return; }
        const t = Date.now();
        await escribir(H, clave, { doc: JSON.parse(raw), t });
        res.status(200).json({ ok: true, t }); return;
      }
      res.status(400).json({ error: "Operación desconocida" }); return;
    }

    // ===== Conectar con Claude: Dirección genera, lista y da de baja los links personales de cada persona =====
    if (b.op === "mcp_list" || b.op === "mcp_new" || b.op === "mcp_del") {
      const cr = b.cred || {};
      if (!(cr.rol === "dir" && dirOk(cr.codigo))) { await pausa(600); res.status(403).json({ error: "Volvé a ingresar tu código de Dirección." }); return; }
      const regC = (await leer(H, "ctcods")) || {}; const listaC = Array.isArray(regC.items) ? regC.items : [];
      const tk = (await leer(H, "mcptok")) || { items: [] }; let items = Array.isArray(tk.items) ? tk.items : [];
      const vista = async (z) => ({ id: z.id, rol: z.rol, obra: z.obra || "", ctId: z.ctId || "", nombre: z.nombre || "", creado: z.creado, ult: z.ult || 0, vigente: !!(await credToken(H, z)) });
      if (b.op === "mcp_list") { res.status(200).json({ ok: true, items: await Promise.all(items.map(vista)), roles: Object.fromEntries(Object.entries(cods.obras || {}).map(([o, c]) => [o, Object.keys(CAMPO_ROL).filter((r) => norm((c || {})[CAMPO_ROL[r]]))])) }); return; }
      if (b.op === "mcp_del") { items = items.filter((z) => z.id !== String(b.id || "")); await escribir(H, "mcptok", { items }); res.status(200).json({ ok: true }); return; }
      const rol = String(b.rol || ""); let z = null;
      const nom = String(b.nombre || "").trim().slice(0, 60);
      if (rol === "dir") { const d = dirVigente(cods); if (!nom) { res.status(400).json({ error: "Poné el nombre de la persona" }); return; } z = { key: "dir:" + norm(nom), rol, nombre: nom, ch: huellaCod(d) }; }
      else if (rol === "ct") { const x = listaC.find((c) => c.id === String(b.id || "")); if (!x) { res.status(404).json({ error: "No existe ese contratista" }); return; } z = { key: "ct:" + norm(x.cod), rol, ctId: x.id, nombre: x.nombre, ch: huellaCod(x.cod) }; }
      else if (CAMPO_ROL[rol]) {
        const ob = String(b.obra || ""); const cod = ((cods.obras || {})[ob] || {})[CAMPO_ROL[rol]];
        if (!/^[A-Za-z0-9_-]{1,40}$/.test(ob) || !norm(cod)) { res.status(400).json({ error: "Esa obra no tiene código para ese rol: cargalo primero en Códigos de acceso." }); return; }
        z = { key: rol + ":" + ob, rol, obra: ob, nombre: nom, ch: huellaCod(cod) };
      } else { res.status(400).json({ error: "Rol inválido" }); return; }
      const k = crypto.randomBytes(18).toString("base64url");
      z = { id: "m" + Date.now().toString(36) + crypto.randomBytes(3).toString("hex"), h: crypto.createHash("sha256").update("u:" + k).digest("hex"), ...z, creado: Date.now(), ult: 0 };
      items = items.filter((y) => y.key !== z.key).concat([z]).slice(-500);
      await escribir(H, "mcptok", { items });
      res.status(200).json({ ok: true, link: "https://" + (req.headers.host || "nexoentorno.vercel.app") + "/mcp/u/" + k, item: await vista(z) }); return;
    }

    // ===== Contratistas / subcontratistas (4.º panel): avisan faltantes, falta de definiciones, retrasos y adicionales DIRECTO a Dirección y Jefatura =====
    if (typeof b.op === "string" && (b.op.startsWith("ct_") || b.op === "rec_save" || b.op === "rec_get")) {
      const str = (x, n) => String(x == null ? "" : x).slice(0, n);
      const num = (x, lo, hi) => Math.min(hi, Math.max(lo, Number(x) || 0));
      const idOk = (x) => String(x || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
      const TIPOS = ["material", "definicion", "retraso", "adicional", "otro", "presupuesto", "materiales", "auditoria", "noconv", "pedmat", "pedplano", "peddef"];
      const PED = (t) => t === "pedmat" || t === "pedplano" || t === "peddef"; // pedido Nico 29/12 · #142 punto 3: pedidos de materiales, plano y definición
      const arHoy = (t) => new Date((t || Date.now()) - 108e5).toISOString().slice(0, 10);
      const DOC = (t) => t === "presupuesto" || t === "materiales"; // la auditoría entra como un reclamo más (se responde y cuenta en los tiempos)
      const ESTADOS = ["abierto", "gestion", "resuelto", "rechazado", "cerrado", "recibido"];
      const reg = (await leer(H, "ctcods")) || { items: [] };
      const lista = Array.isArray(reg.items) ? reg.items : [];
      const cr = b.cred || {};
      if (MODO_PRUEBAS) {
        // modo pruebas: "PRUEBAS:<id del contratista>" se cambia acá por su código real (nunca sale del servidor)
        const real = (c) => { const m = /^PRUEBAS:(.+)$/i.exec(String(c || "")); if (!m) return c; const x = lista.find((y) => String(y.id).toLowerCase() === m[1].toLowerCase()); return x ? x.cod : c; };
        if (b.op === "ct_pruebas_list") { res.status(200).json({ ok: true, items: lista.map((c) => ({ id: c.id, nombre: c.nombre, rubro: c.rubro, obra: c.obra, obraNombre: c.obraNombre })) }); return; }
        b.codigo = real(b.codigo); cr.codigo = real(cr.codigo); if (Array.isArray(cr.codigos)) cr.codigos = cr.codigos.map(real);
      }
      let quien = "", ct = null;
      // Todas las obras de un contratista: las que tienen su código y las cargadas con el mismo nombre (ej. "V+V" con un código distinto en cada obra)
      const nomN = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9+]/g, "");
      // códigos vinculados entre sí (el contratista sumó otra obra con otro código): vale en todos sus equipos
      const grupos = Array.isArray(reg.vinc) ? reg.vinc : [];
      const conVinc = (cs) => { const out = new Set(cs); grupos.forEach((g) => { if (g.some((c) => out.has(c))) g.forEach((c) => out.add(c)); }); return [...out]; };
      const misAccesos = (n) => {
        if (!n) return [];
        const propios = lista.filter((c) => norm(c.cod) === n);
        if (!propios.length) return [];
        const noms = new Set(propios.map((c) => nomN(c.nombre)).filter(Boolean));
        const todos = lista.filter((c) => norm(c.cod) === n || noms.has(nomN(c.nombre)));
        const vistos = new Set(); // una entrada por obra (primero la de su propio código)
        return [...propios, ...todos.filter((c) => !propios.includes(c))].filter((c) => (vistos.has(c.obra) ? false : (vistos.add(c.obra), true)));
      };
      if (b.op === "ct_login") {
        const n = norm(b.codigo);
        const vx = new Set(); const xs = n ? conVinc([n]).flatMap(misAccesos).filter((c) => (vx.has(c.obra) ? false : (vx.add(c.obra), true))) : [];
        const x = xs[0];
        if (!x) { await pausa(600); res.status(200).json({ ok: false }); return; }
        // un mismo contratista puede tener acceso a varias obras (mismo código): devuelve todas
        const obras = xs.map((c) => ({ id: c.obra, nombre: c.obraNombre, jw: ((reg.jw || {})[c.obra]) || "" }));
        res.status(200).json({ ok: true, ct: { id: x.id, obra: x.obra, obraNombre: x.obraNombre, nombre: x.nombre, rubro: x.rubro, jw: ((reg.jw || {})[x.obra]) || "", obras } }); return;
      }
      const obraAll = String(b.obra || "");
      let misCt = [];
      if (cr.rol === "ct") {
        // puede tener varios códigos (uno por obra): junta todas sus obras
        const cods = conVinc([cr.codigo, ...(Array.isArray(cr.codigos) ? cr.codigos : [])].map(norm).filter(Boolean)).slice(0, 40);
        const vistos = new Set(); misCt = cods.flatMap(misAccesos).filter((c) => (vistos.has(c.obra) ? false : (vistos.add(c.obra), true))); ct = misCt.find((c) => c.obra === obraAll) || misCt[0] || null; if (ct) quien = "ct"; }
      else if (cr.rol === "dir" && dirOk(cr.codigo)) quien = "dir";
      else if (cr.rol === "jefe" && norm(cr.codigo) && /^[A-Za-z0-9_-]{1,40}$/.test(obraAll) && norm((cods.obras[obraAll] || {}).j) === norm(cr.codigo)) quien = "jefe";
      // auditoría y propietario: solo leen las constancias de tarea no convencional (la auditoría todas; el propietario las que Dirección compartió)
      else if (cr.rol === "est" && (b.op === "ct_up_url" || b.op === "ct_push_rol" || b.op === "ct_aviso" || b.op === "ct_list_obra" || b.op === "ct_ped_rta" || b.op === "rec_save" || b.op === "rec_get") && norm(cr.codigo) && /^[A-Za-z0-9_-]{1,40}$/.test(obraAll) && norm((cods.obras[obraAll] || {}).e) === norm(cr.codigo)) quien = "est";
      else if (cr.rol === "aud" && (b.op === "ct_list_obra" || b.op === "ct_push_rol" || b.op === "ct_aviso_prueba" || b.op === "rec_save" || b.op === "rec_get") && norm(cr.codigo) && /^[A-Za-z0-9_-]{1,40}$/.test(obraAll) && norm((cods.obras[obraAll] || {}).a) === norm(cr.codigo)) quien = "aud";
      else if (cr.rol === "prop" && (b.op === "ct_list_obra" || b.op === "ct_push_rol" || b.op === "ct_aviso_prueba" || b.op === "rec_save" || b.op === "rec_get") && norm(cr.codigo) && /^[A-Za-z0-9_-]{1,40}$/.test(obraAll) && norm((cods.obras[obraAll] || {}).clave) === norm(cr.codigo)) quien = "prop";
      if (!quien) { await pausa(600); res.status(403).json({ error: "Volvé a ingresar tu código." }); return; }
      // la jefatura nunca recibe el monto de los adicionales del circuito nuevo: cualquier respuesta con un registro pasa por paraJefe
      if (quien === "jefe" || quien === "est") { const j0 = res.json.bind(res); res.json = (o) => j0(o && (o.rec || Array.isArray(o.items)) ? { ...o, ...(o.rec ? { rec: quien === "est" ? { ...paraJefe(o.rec), alerta24: undefined } : paraJefe(o.rec) } : {}), ...(Array.isArray(o.items) && o.items.some((y) => y && typeof y === "object" && (y.tipo || y.apr)) ? { items: o.items.map((y) => paraJefe(y)) } : {}) } : o); }
      if (quien === "ct") { const c0 = res.json.bind(res); res.json = (o) => c0(o && o.rec && typeof o.rec === "object" ? { ...o, rec: { ...o.rec, resHist: undefined, alerta24: undefined, hist: Array.isArray(o.rec.hist) ? o.rec.hist.filter((h) => !(h && h.interno)) : o.rec.hist } } : o); } // el contratista no recibe resHist ni lo interno
      const obra = quien === "ct" ? ct.obra : obraAll;
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(obra) && b.op !== "ct_list_all" && !((b.op === "ct_push_rol" || b.op === "rec_save" || b.op === "rec_get" || b.op === "ct_aviso_prueba" || b.op === "ct_unificar") && quien === "dir")) { res.status(400).json({ error: "Obra inválida" }); return; }
      const clave = "ctrec_" + obra;
      const pubOk = (u) => typeof u === "string" && (u.startsWith(NEW_PUB) || u.startsWith(OLD_PUB));
      const fts = (arr) => (Array.isArray(arr) ? arr : []).filter(pubOk).slice(0, 10);
      const arch = (arr) => (Array.isArray(arr) ? arr : []).filter((a) => a && pubOk(a.u)).map((a) => ({ u: a.u, n: str(a.n, 120) })).slice(0, 10);
      if (b.op === "ct_push_rol") {
        if (quien !== "dir" && quien !== "jefe" && quien !== "ct" && quien !== "est" && quien !== "aud" && quien !== "prop") { res.status(403).json({ error: "Solo Dirección, jefatura, estudio, auditoría, propietario o contratista" }); return; }
        const sb = b.sub || {};
        if (typeof sb.endpoint !== "string" || !/^https:\/\//.test(sb.endpoint) || sb.endpoint.length > 1000 || !sb.keys || typeof sb.keys.p256dh !== "string" || typeof sb.keys.auth !== "string") { res.status(400).json({ error: "Suscripción inválida" }); return; }
        const lim = { endpoint: sb.endpoint, keys: { p256dh: sb.keys.p256dh.slice(0, 200), auth: sb.keys.auth.slice(0, 100) } };
        const kp = quien === "dir" ? "push_dir" : quien === "est" ? "push_est_" + obra : quien === "aud" ? "push_aud_" + obra : quien === "prop" ? "push_prop_" + obra : quien === "ct" ? "push_ct_" + String(ct.id).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 60) : "push_jefe_" + obra;
        const vp = await leer(H, kp); let subs = ((vp && vp.subs) || []).filter((x) => x.endpoint !== lim.endpoint);
        if (!b.quitar) subs.push(lim);
        await escribir(H, kp, { subs: subs.slice(-12) });
        res.status(200).json({ ok: true }); return;
      }

      // pedido #144 parte 1: recordatorio diario. Guarda SOLO cantidad, ítem más urgente, antigüedad/vencimiento y posponer_hasta. Sin montos. No envía push.
      // La fila lleva prefijo devped_rec_: queda fuera de la copia diaria y de la lectura externa (auditoria.js), igual que el buzón.
      // pedido #144 tarea 3: lectura del recordatorio guardado (para tomar el posponer_hasta de la nube). Misma clave que rec_save.
      if (b.op === "rec_get" || b.op === "rec_save") {
        const kr = "devped_rec_" + (quien === "dir" ? "dir" : quien === "ct" ? "ct_" + String(ct.id).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 60) : quien + "_" + obra);
        if (b.op === "rec_get") {
          const v = await leer(H, kr);
          let rec = v && typeof v === "object" ? v : null;
          if (rec && quien === "prop") { const OK_TOP = ["cantidad", "item", "dias", "vence", "posponer_hasta"]; rec = Object.fromEntries(Object.entries(rec).filter(([k]) => OK_TOP.includes(k))); }
          res.status(200).json({ ok: true, rec }); return;
        }
      }
      if (b.op === "rec_save") {
        const rc = b.rec && typeof b.rec === "object" && !Array.isArray(b.rec) ? b.rec : null;
        if (!rc) { res.status(400).json({ error: "Falta el recordatorio" }); return; }
        if (JSON.stringify(rc).length > 2000) { res.status(413).json({ error: "Recordatorio demasiado grande" }); return; }
        const OK_TOP = ["cantidad", "item", "dias", "vence", "posponer_hasta"], OK_IT = ["obra", "titulo", "id"];
        if (quien === "prop" && (Object.keys(rc).some((k) => !OK_TOP.includes(k)) || (rc.item && typeof rc.item === "object" && Object.keys(rc.item).some((k) => !OK_IT.includes(k))))) { res.status(400).json({ error: "Campos no permitidos" }); return; }
        const fec = (x) => (typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) && !isNaN(Date.parse(x + "T12:00:00Z")) ? x : "");
        const it = rc.item && typeof rc.item === "object" ? rc.item : {};
        const val = { cantidad: Math.round(num(rc.cantidad, 0, 9999)), item: { obra: idOk(it.obra), titulo: str(it.titulo, 120), id: idOk(it.id) }, dias: Math.round(num(rc.dias, 0, 3650)), vence: fec(rc.vence), posponer_hasta: fec(rc.posponer_hasta), t: Date.now() };
        const kr = "devped_rec_" + (quien === "dir" ? "dir" : quien === "ct" ? "ct_" + String(ct.id).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 60) : quien + "_" + obra);
        // pedido #144 t10d: si el aparato no manda posponer_hasta, se conserva el ya guardado (no pisa el posponer hecho desde otro aparato)
        if (rc.posponer_hasta === undefined) { const ant = await leer(H, kr); val.posponer_hasta = ant && typeof ant === "object" ? fec(ant.posponer_hasta) : ""; }
        await escribir(H, kr, val);
        res.status(200).json({ ok: true }); return;
      }

      // pedido #12 · 4: aviso de prueba al aparato de quien lo pide (misma clave que usan los avisos reales) + diagnóstico de cuántos aparatos hay registrados
      if (b.op === "ct_aviso_prueba") {
        if (quien !== "dir" && quien !== "jefe" && quien !== "est" && quien !== "ct" && quien !== "aud" && quien !== "prop") { res.status(403).json({ error: "Rol inválido" }); return; }
        const kp = quien === "dir" ? "push_dir" : quien === "est" ? "push_est_" + obra : quien === "aud" ? "push_aud_" + obra : quien === "prop" ? "push_prop_" + obra : quien === "ct" ? "push_ct_" + String(ct.id).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 60) : "push_jefe_" + obra;
        const vp = await leer(H, kp); const todas = (vp && vp.subs) || [];
        // Dirección: la prueba va SOLO al aparato que la pide (su endpoint); otros roles, como siempre; las demás suscripciones de la clave no se tocan
        const ep = typeof b.endpoint === "string" ? b.endpoint : "";
        const subs = quien !== "dir" && quien !== "aud" && quien !== "prop" && !(quien === "ct" && ep) ? todas : ep ? todas.filter((x) => x && x.endpoint === ep) : [];
        if (!subs.length) { res.status(200).json({ ok: true, aparatos: 0, enviados: 0 }); return; }
        let vivos = [];
        try { vivos = await pushEnviar(H, subs, { title: "Aviso de prueba · Livella", body: "Si ves esto en la barra de notificaciones, los avisos funcionan.", tag: "prueba-" + Date.now().toString(36), url: quien === "ct" ? "/contratistas.html" : "/nexo2.html" }); }
        catch (e) { res.status(200).json({ ok: true, aparatos: subs.length, enviados: 0, error: "El servicio de avisos no respondió" }); return; }
        if (vivos.length !== subs.length) await escribir(H, kp, { subs: todas.filter((x) => !subs.includes(x) || vivos.includes(x)) });
        res.status(200).json({ ok: true, aparatos: subs.length, enviados: vivos.length }); return;
      }

      // aviso al celular de otro rol de la misma obra (consultas al estudio, reuniones en obra): lo manda Dirección, la jefatura o el estudio ya identificados
      if (b.op === "ct_aviso") {
        if (quien !== "dir" && quien !== "jefe" && quien !== "est") { res.status(403).json({ error: "Solo Dirección, jefatura o estudio" }); return; }
        const para = ["dir", "jefe", "est"].includes(b.para) ? b.para : "";
        if (!para) { res.status(400).json({ error: "Destinatario inválido: usá dir, jefe o est" }); return; }
        if (para === quien) { res.status(200).json({ ok: true, omitido: "es tu propio rol" }); return; }
        const txt = str(b.txt, 140); if (!txt) { res.status(400).json({ error: "Falta el texto" }); return; }
        await avisarRol(H, para, obra, { title: str(b.titulo, 60) || "Livella", body: txt, tag: "av-" + String(b.tag || Date.now()).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40), url: (typeof b.url === "string" && b.url.length <= 120 && /^\/nexo2\.html\?ir=[A-Za-z0-9_]+&o=[A-Za-z0-9_%-]+$/.test(b.url)) ? b.url : "/nexo2.html" });
        res.status(200).json({ ok: true }); return;
      }

      if (b.op === "ct_up_url") {
        const nm = str(b.name, 120), sz = Number(b.size) || 0;
        if (sz <= 0 || sz > 50e6) { res.status(400).json({ error: "El archivo debe pesar hasta 50 MB" }); return; }
        const ext = ((/\.([A-Za-z0-9]{1,5})$/.exec(nm) || [])[1] || "jpg").toLowerCase();
        const path = `${obra}/ct-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const firmar = () => fetch(`${URL_BASE}/storage/v1/object/upload/sign/nexo2-fotos/${path}`, { method: "POST", headers: H, body: "{}" });
        if (!global.__bucketOk) { global.__bucketOk = 1; try { await fetch(`${URL_BASE}/storage/v1/bucket/nexo2-fotos`, { method: "PUT", headers: H, body: JSON.stringify({ public: true, file_size_limit: 52428800, allowed_mime_types: null }) }); } catch (e) {} } // sin tope bajo de tamaño ni de tipo: planos de hasta 50 MB
        let r = await firmar();
        if (!r.ok) { await fetch(`${URL_BASE}/storage/v1/bucket`, { method: "POST", headers: H, body: JSON.stringify({ id: "nexo2-fotos", name: "nexo2-fotos", public: true }) }); r = await firmar(); }
        if (!r.ok) { res.status(502).json({ error: "No se pudo preparar la subida" }); return; }
        const j = await r.json(); const rel = String(j.url || "");
        const up = rel.startsWith("http") ? rel : rel ? `${URL_BASE}/storage/v1${rel.startsWith("/") ? "" : "/"}${rel}` : j.token ? `${URL_BASE}/storage/v1/object/upload/sign/nexo2-fotos/${path}?token=${j.token}` : "";
        if (!up) { res.status(502).json({ error: "No se pudo preparar la subida" }); return; }
        res.status(200).json({ ok: true, up, pub: NEW_PUB + path }); return;
      }
      // ===== SEM-01 · Semana de obra en el panel del contratista: sus compromisos, el cierre de sus tareas y su respuesta (48 h) =====
      if (b.op === "ct_sem_mine" || b.op === "ct_sem_resp") {
        if (quien !== "ct") { res.status(403).json({ error: "Solo para contratistas" }); return; }
        // NX-01 · 8: la respuesta al informe de la Semana de obra reemplaza a «Contestar el informe de la jefatura». Prendida por defecto; SEM_CT=0 la apaga.
        if (process.env.SEM_CT === "0") { if (b.op === "ct_sem_mine") res.status(200).json({ ok: true, semanas: [], obrasPlan: [], off: true }); else res.status(403).json({ error: "Todavía no está disponible." }); return; }
        const nrmN = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9+]/g, "");
        const esMia = (c, t) => t.ct === c.id || (t.ctN && nrmN(t.ctN) === nrmN(c.nombre));
        const H48 = 48 * 36e5, CAUS = ["Contratista", "Jefatura", "Corralón / proveedor", "Estudio", "Comitente", "Clima", "Otro gremio"];
        if (b.op === "ct_sem_resp") {
          const c = misCt.find((x) => x.obra === String(b.obra || "")); if (!c) { res.status(403).json({ error: "No tenés acceso a esa obra" }); return; }
          const k = "semanas_" + c.obra; const v = (await leer(H, k)) || { items: [] }; const w = (v.items || []).find((x) => x.id === String(b.sem || ""));
          if (!w || w.est !== "cerrada" || !w.cierre) { res.status(400).json({ error: "Esa semana todavía no está cerrada" }); return; }
          const t = (w.tareas || []).find((x) => x.id === String(b.tarea || "") && esMia(c, x)); if (!t) { res.status(404).json({ error: "No es una tarea tuya" }); return; }
          if (!(t.res === "par" || t.res === "no")) { res.status(400).json({ error: "Esa tarea quedó cumplida" }); return; }
          if (t.final) { res.status(400).json({ error: "Dirección ya definió el responsable" }); return; }
          if (Date.now() - w.cierre.t > H48) { res.status(400).json({ error: "Pasaron las 48 horas para responder: quedó como lo cerró la jefatura" }); return; }
          const de = b.de === "no" ? "no" : "ok";
          if (de === "no" && !CAUS.includes(b.causa)) { res.status(400).json({ error: "Elegí la causa" }); return; }
          const foto = typeof b.foto === "string" && (b.foto.startsWith(NEW_PUB) || b.foto.startsWith(OLD_PUB)) ? b.foto : "";
          t.rta = { t: Date.now(), de, causa: de === "no" ? b.causa : "", txt: de === "no" ? String(b.txt || "").slice(0, 300) : "", foto: de === "no" ? foto : "", por: c.nombre };
          w.editado = Date.now(); await escribir(H, k, v); res.status(200).json({ ok: true, rta: t.rta }); return;
        }
        const out = [];
        for (const c of misCt) {
          const v = await leer(H, "semanas_" + c.obra); const L = ((v && v.items) || []).filter((w) => w.est !== "plan").slice(-12); if (!L.length) continue;
          const recs = (((await leer(H, "ctrec_" + c.obra)) || {}).items || []).filter((x) => x.ctId === c.id || nrmN(x.ctNombre) === nrmN(c.nombre));
          const rgs = (((await leer(H, "regobra_" + c.obra)) || {}).items || []).filter((x) => x.tipo === "traba").map((x) => ({ id: x.id, t: x.t, tipo: "Traba", txt: x.txt, ct: x.ct, ctN: x.ctN, res: x.res, por: x.por }));
          for (const w of L) {
            const T = (w.tareas || []).filter((t) => esMia(c, t)); if (!T.length) continue; const cerr = w.est === "cerrada";
            const avisos = recs.filter((r) => tipoAviso(r.tipo) && r.creado >= w.desde && r.creado < w.desde + 7 * 864e5).map((r) => ({ id: r.id, t: r.creado, tipo: r.tipo, txt: String(r.titulo || r.desc || "").slice(0, 200), res: r.estado === "cerrado" || r.estado === "resuelto" }))
              .concat((w.avisos || []).concat(rgs.filter((x) => x.t >= w.desde && x.t < w.desde + 7 * 864e5)).filter((a) => a.ct === c.id || nrmN(a.ctN) === nrmN(c.nombre)).map((a) => ({ id: a.id, t: a.t, tipo: a.tipo, txt: a.txt, res: !!a.res, por: a.por })));
            const pres = {}; [0, 1, 2, 3, 4].forEach((d) => { const o = (w.pres || {})[d] || {}; const n = o[c.id] != null ? o[c.id] : Object.entries(o).find(([id]) => T.some((t) => t.ct === id)); if (n != null) pres[d] = Array.isArray(n) ? n[1] : n; });
            const refN = L.find((z) => Number(z.n) > 0); const nSem = Number(w.n) > 0 ? w.n : refN ? Math.max(1, Number(refN.n) + Math.round((w.desde - refN.desde) / (7 * 864e5))) : L.indexOf(w) + 1; // pedido #31 · 6
            out.push({ obra: c.obra, obraNombre: c.obraNombre, id: w.id, n: nSem, desde: w.desde, est: w.est, fer: w.fer || {}, pub: w.pub ? w.pub.t : 0, cambio: ((w.cambios || []).filter((x) => (x.cts || []).includes(c.id)).slice(-1)[0] || {}).t || 0,
              cierre: cerr && w.cierre ? w.cierre.t : 0, vence: cerr && w.cierre ? w.cierre.t + H48 : 0,
              tareas: (w.tareas || []).map((t) => { const mia = esMia(c, t); return { id: t.id, txt: t.txt, sec: t.sec, obj: t.obj, objPct: t.objPct, extra: !!t.extra, dias: t.dias || {}, mia, ctN: t.ctN || "", ...(cerr ? { res: t.res, pct: t.pct, causa: t.causa, causaTxt: t.causaTxt, ...(mia ? { rta: t.rta, final: t.final } : {}) } : {}) }; }),
              avisos, pres }); // Compras es interna: se la muestra Dirección en la discusión, no viaja al contratista
          }
        }
        res.status(200).json({ ok: true, semanas: out.sort((x, y) => y.desde - x.desde), obrasPlan: [...new Set(out.map((x) => x.obra))] }); return;
      }
      // ===== Pedido #27 · «Respuesta del contratista» del lunes: estado de situación y restricciones (aditivo: no toca semanas_, ct_sem_resp ni ct_sem_mine) =====
      if (b.op === "ct_plan_resp" || b.op === "ct_plan_mine") {
        if (quien !== "ct") { res.status(403).json({ error: "Solo para contratistas" }); return; }
        const nrmP = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9+]/g, "");
        const miaP = (c, t) => t.ct === c.id || (t.ctN && nrmP(t.ctN) === nrmP(c.nombre));
        const cutP = (x, n) => String(x == null ? "" : x).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n);
        const okIdP = (x) => cutP(x, 40).replace(/[^A-Za-z0-9_-]/g, "");
        const CATP = ["Material", "Plano o definición", "Otro gremio", "Servicio", "Clima", "Otro"];
        const fechaP = (x) => { if (typeof x === "number" && x > 0 && x < 4e12) return Math.round(x); if (typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x)) { const f = Date.parse(x + "T12:00:00Z"); return isNaN(f) ? 0 : f; } return 0; };
        const fotosP = (a) => (Array.isArray(a) ? a : []).map((f) => (f && typeof f === "object" ? f.u : f)).filter((u) => typeof u === "string" && (u.startsWith(NEW_PUB) || u.startsWith(OLD_PUB))).map((u) => u.slice(0, 600)).slice(0, 10);
        // v5: lo que ve el contratista de SUS restricciones: estado, a quién se pidió y cuándo, respuesta y adjuntos; nunca el texto interno ni la consulta al estudio
        const verRestCt = (r) => ({ id: r.id, obra: r.obra, sem: r.sem, ct: r.ct, tarea: r.tarea, tareaTxt: r.tareaTxt, general: !!r.general, cat: r.cat, detalle: r.detalle, antes: r.antes, t: r.t, ed: r.ed || r.t || 0, estado: r.estado,
          esc: r.esc ? { a: r.esc.a, t: r.esc.t } : undefined, res: r.res ? { t: r.res.t, rol: r.res.rol, txt: r.res.txt || "", fotos: (r.res.fotos || []).slice(0, 10) } : undefined,
          hist: (r.hist || []).filter((h) => !h.interno).map((h) => ({ t: h.t, rol: h.rol, acc: h.acc, a: h.a, txt: h.acc === "resolvió" ? h.txt : undefined, fotos: h.acc === "resolvió" ? h.fotos : undefined })) });
        if (b.op === "ct_plan_resp") {
          const c = misCt.find((x) => x.obra === String(b.obra || "")); if (!c) { res.status(403).json({ error: "No tenés acceso a esa obra" }); return; }
          const sv = (await leer(H, "semanas_" + c.obra)) || { items: [] }; const w = (sv.items || []).find((x) => x.id === String(b.sem || ""));
          if (!w || w.est !== "pub") { res.status(400).json({ error: "Esa semana no está publicada para responder" }); return; }
          if (Date.now() > w.desde + 5 * 864e5 + 3 * 36e5) { res.status(400).json({ error: "Ya pasó el viernes: la respuesta del lunes quedó cerrada" }); return; }
          const mias = (w.tareas || []).filter((t) => miaP(c, t)); const porId = {}; mias.forEach((t) => { porId[t.id] = t; });
          const entrada = Array.isArray(b.tareas) ? b.tareas : [];
          for (const q of entrada) { if (!q || !porId[String(q.id || "")]) { res.status(403).json({ error: "Hay una tarea que no es tuya" }); return; } }
          const kr = "semrta_" + c.obra, kq = "semrest_" + c.obra; const ahora = Date.now();
          const rv = (await leer(H, kr)) || { items: [] }; const items = rv.items || []; const rid = okIdP(w.id) + "_" + okIdP(c.id);
          const prev = items.find((x) => x.id === rid);
          const qv = (await leer(H, kq)) || { items: [] }; const rests = qv.items || [];
          const ponerRest = (idR, base, q) => {
            const cat = CATP.includes(q.cat) ? q.cat : "Otro", detalle = cutP(q.detalle, 400), antes = fechaP(q.antes);
            let r = rests.find((x) => x.id === idR);
            if (!r) { r = { id: idR, obra: c.obra, sem: w.id, ct: c.id, ctN: c.nombre, ...base, cat, detalle, antes, t: ahora, estado: "avisada", hist: [{ t: ahora, por: c.nombre, acc: "avisó" }] }; rests.push(r); }
            else if (r.estado === "avisada") { if (r.cat !== cat || r.detalle !== detalle || r.antes !== antes) { r.cat = cat; r.detalle = detalle; r.antes = antes; r.hist = (r.hist || []).concat([{ t: ahora, por: c.nombre, acc: "actualizó" }]).slice(-60); } }
            return idR;
          };
          const tareas = []; const vistas = new Set();
          for (const q of entrada.slice(0, 200)) {
            const tid = String(q.id); if (vistas.has(tid)) continue; vistas.add(tid); const t = porId[tid];
            const estado = ["puedo", "cond", "no"].includes(q.estado) ? q.estado : ""; if (!estado) { res.status(400).json({ error: "Elegí si podés cumplir cada tarea" }); return; }
            const o = { id: tid, txt: cutP(t.txt, 200), estado, pct: Math.min(100, Math.max(0, Math.round(Number(q.pct) || 0))), avance: ["Pendiente", "En curso", "Terminado"].includes(q.avance) ? q.avance : "Pendiente", obs: cutP(q.obs, 300), fotos: fotosP(q.fotos) };
            if (estado !== "puedo" && q.rest && typeof q.rest === "object") {
              const idR = "r_" + okIdP(w.id) + "_" + okIdP(c.id) + "_" + okIdP(tid);
              o.rest = ponerRest(idR, { tarea: tid, tareaTxt: cutP(t.txt, 200) }, q.rest);
            }
            tareas.push(o);
          }
          const gen = []; (Array.isArray(b.generales) ? b.generales : []).slice(0, 20).forEach((g, i) => {
            if (!g || typeof g !== "object") return; const txt = cutP(g.txt || g.detalle, 400); if (!txt) return;
            const idR = "r_" + okIdP(w.id) + "_" + okIdP(c.id) + "_g" + (okIdP(g.id).slice(0, 20) || i);
            ponerRest(idR, { general: true }, { cat: g.cat, detalle: txt, antes: g.antes }); gen.push(idR);
          });
          const pr = b.presentismo != null ? b.presentismo : b.pres; const pres = pr === null || pr === undefined || pr === "" ? null : Math.min(999, Math.max(0, Math.round(Number(pr) || 0)));
          const doc = { id: rid, obra: c.obra, sem: w.id, ct: c.id, ctN: c.nombre, t: prev ? prev.t : ahora, ed: ahora, n: prev ? (prev.n || 1) + 1 : 1, por: cutP(b.por, 80) || c.nombre, tareas, gen, pres, obs: cutP(b.obs, 600) };
          const i0 = items.findIndex((x) => x.id === rid); if (i0 >= 0) items[i0] = doc; else items.push(doc);
          await escribir(H, kq, { items: rests.slice(-1500) }); await escribir(H, kr, { items: items.slice(-1500) });
          res.status(200).json({ ok: true, rta: doc, restricciones: rests.filter((r) => r.sem === w.id && r.ct === c.id).map(verRestCt) }); return;
        }
        const out = [];
        for (const c of (b.obra ? misCt.filter((x) => x.obra === String(b.obra)) : misCt)) {
          const sv = await leer(H, "semanas_" + c.obra); const L = ((sv && sv.items) || []).filter((w) => w.est === "pub" || w.est === "cerrada").slice(-6);
          const rtas = (((await leer(H, "semrta_" + c.obra)) || {}).items || []).filter((x) => x.ct === c.id); const rests = (((await leer(H, "semrest_" + c.obra)) || {}).items || []).filter((x) => x.ct === c.id);
          for (const w of L) { const T = (w.tareas || []).filter((t) => miaP(c, t)); if (!T.length) continue;
            out.push({ obra: c.obra, obraNombre: c.obraNombre, sem: w.id, desde: w.desde, est: w.est, abierta: w.est === "pub" && Date.now() <= w.desde + 5 * 864e5 + 3 * 36e5, tareas: T.map((t) => ({ id: t.id, txt: t.txt, sec: t.sec, obj: t.obj, objPct: t.objPct, dias: t.dias || {} })),
              rta: rtas.find((x) => x.sem === w.id) || null, restricciones: rests.filter((r) => r.sem === w.id).map(verRestCt) }); }
        }
        res.status(200).json({ ok: true, semanas: out.sort((x, y) => y.desde - x.desde) }); return;
      }
      if (b.op === "ct_obra_ocultar") { // quita la obra de la lista del contratista (no borra nada: se puede volver a mostrar); pide el código de Dirección
        if (quien !== "ct" || !ct) { res.status(403).json({ error: "No autorizado" }); return; }
        if (!dirOk(b.dirCodigo)) { await pausa(600); res.status(403).json({ error: "Código de Dirección incorrecto" }); return; }
        const tgt = misCt.find((c) => c.obra === obraAll);
        if (!tgt) { res.status(404).json({ error: "No existe" }); return; }
        await escribir(H, "ctoc_" + tgt.id, { oculta: !b.restaurar, t: Date.now() });
        res.status(200).json({ ok: true }); return;
      }
      if (b.op === "ct_mine") {
        if (quien !== "ct") { res.status(403).json({ error: "Solo para contratistas" }); return; }
        // todas las obras donde tiene acceso, cada reclamo con su obra
        const ocs = await Promise.all(misCt.map((c) => leer(H, "ctoc_" + c.id).catch(() => null)));
        const ocultas = misCt.filter((c, i) => ocs[i] && ocs[i].oculta).map((c) => ({ id: c.obra, nombre: c.obraNombre }));
        const oIds = new Set(ocultas.map((x) => x.id)); const misVis = misCt.filter((c) => !oIds.has(c.obra));
        const ids = new Set(misCt.map((c) => c.id));
        const porObra = await Promise.all(misVis.map(async (c) => { const v = await leer(H, "ctrec_" + c.obra); return ((v && v.items) || []).filter((x) => ids.has(x.ctId)).map((x) => ({ ...x, asig: undefined, resHist: undefined, alerta24: undefined, hist: (x.hist || []).filter((h) => !h.interno), obraNombre: c.obraNombre })); }));
        // pedido #29 · 1: cada obra con foto, etapa, avance y entrega (de la última foto guardada por Dirección/Jefatura)
        const snaps = await Promise.all(misVis.map((c) => leer(H, "snap_" + c.obra).catch(() => null)));
        const fobs = await Promise.all(misVis.map((c) => leer(H, "fotosobra_" + c.obra).catch(() => null)));
        const obras = misVis.map((c, i) => { const I = (snaps[i] && snaps[i].info) || {}; const fl = []; (Array.isArray(I.fotos) ? I.fotos : []).forEach((u) => { u = String(u || ""); if (fl.length < 6 && /^https:\/\//.test(u) && !fl.includes(u)) fl.push(u.slice(0, 400)); }); const pf = /^https:\/\//.test(String(I.foto || "")) ? String(I.foto).slice(0, 400) : ""; if (pf && !fl.includes(pf)) fl.unshift(pf); ((fobs[i] && fobs[i].fotos) || []).slice().sort((x, y) => String(y.f || "").localeCompare(String(x.f || ""))).forEach((x) => { const u = String((x && x.u) || ""); if (fl.length < 6 && /^https:\/\//.test(u) && !fl.includes(u)) fl.push(u.slice(0, 400)); }); return { fotos: fl, id: c.obra, nombre: c.obraNombre, jw: ((reg.jw || {})[c.obra]) || "", av: Number(I.avance) || 0, etapa: String(I.etapa || "").slice(0, 120), entrega: Number(I.entrega) || 0, foto: /^https:\/\//.test(String(I.foto || "")) ? String(I.foto).slice(0, 400) : "" }; });
        res.status(200).json({ ok: true, jw: ((reg.jw || {})[ct.obra]) || "", obras, ocultas, yo: { nombre: ct.nombre, rubro: ct.rubro }, items: porObra.flat() }); return;
      }
      if (b.op === "ct_obra_ver") { // el contratista ve (solo lectura) lo mismo que Jefatura y Dirección de SU obra, sin precios ni lo interno
        if (quien !== "ct" || !ct || ct.obra !== obraAll) { res.status(403).json({ error: "No autorizado" }); return; }
        const sec = String(b.sec || "");
        if (sec === "conteo") { const [c, a, i, f, r] = await Promise.all([leer(H, "crono_" + ct.obra), leer(H, "avances_" + ct.obra), leer(H, "informes_" + ct.obra), leer(H, "fotosobra_" + ct.obra), leer(H, "regobra_" + ct.obra)]); const T = ((c && c.tasks) || []).filter((t) => t && t.s && t.f); res.status(200).json({ ok: true, tareas: T.length, av: T.length ? Math.round(T.reduce((n, t) => n + (+t.av || 0), 0) / T.length) : 0, avances: ((a && a.items) || []).filter((x) => x && ((x.pf || []).length || x.pt)).length, informes: ((i && i.items) || []).filter((x) => x && x.prop && x.prop.txt).length, fotos: Array.isArray(f && f.fotos) ? f.fotos.length : 0, registro: ((r && r.items) || []).filter((x) => x && (x.tipo === "novedad" || x.tipo === "cambio")).length }); return; }
        if (sec === "crono") { const v = await leer(H, "crono_" + ct.obra); const mio = await leer(H, "ctmio_" + ct.obra + "_" + String(ct.id).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40)); const vis = ((await leer(H, "vis_" + ct.obra)) || {}).visitas; res.status(200).json({ ok: true, visitas: (Array.isArray(vis) ? vis : []).slice(0, 200).map((x) => ({ fecha: x.fecha, tipo: x.tipo === "sup" ? "sup" : "cert", motivo: String(x.motivo || "").slice(0, 80) })), mio: (mio && mio.m) || {}, tasks: ((v && v.tasks) || []).map((t) => ({ id: t.id, n: t.n, e: t.e, s: t.s, f: t.f, bs: t.bs, bf: t.bf, av: t.av, h: !!t.h, na: !!t.na })), t: v && v.t }); return; }
        if (sec === "avances") { const v = await leer(H, "avances_" + ct.obra); res.status(200).json({ ok: true, items: ((v && v.items) || []).filter((x) => x && ((x.pf || []).length || x.pt)).map((x) => ({ id: x.id, fecha: x.fecha, pt: x.pt || "", pf: (x.pf || []).slice(0, 4) })) }); return; }
        if (sec === "informes") { const v = await leer(H, "informes_" + ct.obra); res.status(200).json({ ok: true, items: ((v && v.items) || []).map((x) => ({ id: x.id, fecha: x.fecha, n: x.n, desde: x.desde, hasta: x.hasta, etapa: x.etapa, pct: x.pct, prop: x.prop && x.prop.txt ? { txt: x.prop.txt, fotos: Array.isArray(x.prop.fotos) ? x.prop.fotos.slice(0, 4) : undefined } : null })).filter((x) => x.prop) }); return; }
        if (sec === "fotos") { const v = (await leer(H, "fotosobra_" + ct.obra)) || {}; res.status(200).json({ ok: true, fotos: (Array.isArray(v.fotos) ? v.fotos : []).slice(-200) }); return; }
        if (sec === "registro") { const v = await leer(H, "regobra_" + ct.obra); res.status(200).json({ ok: true, items: ((v && v.items) || []).filter((x) => x && (x.tipo === "novedad" || x.tipo === "cambio")).slice(-200).map((x) => ({ id: x.id, t: x.t, tipo: x.tipo, txt: String(x.txt || "").slice(0, 600) })) }); return; }
        if (sec === "mis") { const v = await leer(H, "ctreg_" + ct.obra + "_" + String(ct.id).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40)); res.status(200).json({ ok: true, items: ((v && v.items) || []).slice(-200) }); return; }
        res.status(400).json({ error: "Sección inválida" }); return;
      }
      if (b.op === "ct_crono_mio") { // el contratista anota SUS tiempos sobre el cronograma de la obra; no toca el cronograma de Jefatura
        if (quien !== "ct" || !ct || ct.obra !== obraAll) { res.status(403).json({ error: "No autorizado" }); return; }
        const kk = "ctmio_" + ct.obra + "_" + String(ct.id).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
        const cur = (await leer(H, kk)) || { m: {} }; const m = { ...(cur.m || {}) };
        const id = String(b.id || "").slice(0, 80); if (!id) { res.status(400).json({ error: "Falta la tarea" }); return; }
        if (b.borrar) delete m[id];
        else { const s0 = Number(b.s), f0 = Number(b.f); if (!isFinite(s0) || !isFinite(f0) || f0 < s0 || s0 < 946684800000 || f0 > 4102444800000) { res.status(400).json({ error: "Fechas inválidas" }); return; } m[id] = { s: s0, f: f0, t: Date.now() }; }
        if (Object.keys(m).length > 600) { res.status(400).json({ error: "Demasiadas tareas" }); return; }
        await escribir(H, kk, { m, t: Date.now() }); res.status(200).json({ ok: true, mio: m }); return;
      }
      if (b.op === "ct_reg_add") { // registros del contratista: quedan en su registro interno y, si él lo marca, también en los de la obra (con su nombre)
        if (quien !== "ct" || !ct || ct.obra !== obraAll) { res.status(403).json({ error: "No autorizado" }); return; }
        const tipo = ["obra", "avance", "foto"].includes(b.tipo) ? b.tipo : "";
        if (!tipo) { res.status(400).json({ error: "Tipo inválido" }); return; }
        const txt = String(b.txt || "").trim().slice(0, 2000);
        const fotos = (Array.isArray(b.fotos) ? b.fotos : []).filter((u) => typeof u === "string" && u.startsWith(NEW_PUB) && u.length < 400).slice(0, 10);
        if (tipo === "foto" ? !fotos.length : (tipo === "obra" ? !txt : (!txt && !fotos.length))) { res.status(400).json({ error: tipo === "foto" ? "Cargá al menos una foto" : tipo === "obra" ? "Escribí qué pasó" : "Cargá una foto o un texto" }); return; }
        const pub = !!b.pub, ahora = Date.now(), nom = String(ct.nombre || "Contratista").slice(0, 60), idr = "cr" + ahora.toString(36) + Math.random().toString(36).slice(2, 5);
        const kk = "ctreg_" + ct.obra + "_" + String(ct.id).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
        const cur = (await leer(H, kk)) || { items: [] };
        const items = [...(cur.items || []), { id: idr, t: ahora, tipo, txt, fotos, pub }].slice(-300);
        await escribir(H, kk, { items });
        if (pub) {
          const por = "Contratista · " + nom;
          if (tipo === "obra") { const v = (await leer(H, "regobra_" + ct.obra)) || {}; await escribir(H, "regobra_" + ct.obra, { ...v, items: [...(v.items || []), { id: idr, t: ahora, tipo: "novedad", txt, fotos, por, ctN: nom }] }); }
          else if (tipo === "avance") { const v = await leer(H, "avances_" + ct.obra); await escribir(H, "avances_" + ct.obra, { items: [...((v && v.items) || []), { id: "av" + idr, fecha: ahora, sector: "", txt, autor: por, fotos, man: true }].slice(-500) }); }
          else { const v = (await leer(H, "fotosobra_" + ct.obra)) || {}; const RUBS = ["Estructura", "Mampostería", "Instalaciones", "Pisos", "Terminaciones", "Pintura", "Exteriores", "Otros"]; const rub = RUBS.includes(String(b.rub || "")) ? String(b.rub) : "Otros"; const f = new Date(ahora - 108e5).toISOString().slice(0, 10); await escribir(H, "fotosobra_" + ct.obra, { ...v, fotos: (Array.isArray(v.fotos) ? v.fotos : []).concat(fotos.map((u, i) => ({ id: "f" + ahora.toString(36) + i + Math.random().toString(36).slice(2, 5), rub, u, f, por, creado: ahora }))) }); }
        }
        res.status(200).json({ ok: true }); return;
      }
      if (b.op === "ct_planos") { // pedido #29 (Nico 15/12): todo contratista ve y descarga TODOS los planos vigentes de sus obras; no sube
        if (quien !== "ct") { res.status(403).json({ error: "Solo para contratistas" }); return; }
        const FNOM = { gen: "Generales y gestión", prel: "Preliminares y suelos", est: "Estructura", arq: "Arquitectura", mamp: "Mampostería", aisl: "Aislaciones y cubiertas", revo: "Revoques y contrapisos", san: "Sanitaria y gas", ele: "Eléctrica y corrientes débiles", cli: "Climatización", carp: "Carpinterías", term: "Terminaciones", mes: "Mesadas y amoblamiento", pil: "Pileta", ext: "Exteriores y paisajismo", ren: "Renders", otros: "Otros" };
        const solo = String(b.obra || "");
        const ord = {};
        const por = await Promise.all(misCt.filter((c) => !solo || c.obra === solo).map(async (c) => {
          const [v, est] = await Promise.all([leer(H, "pldocs_" + c.obra), leer(H, "planos_" + c.obra)]);
          const ext = {}; ((est && est.ext) || []).forEach((e) => { if (Array.isArray(e) && e[0]) ext[String(e[0])] = String(e[1] || ""); });
          const ren = (est && est.ren) || {}; const fdel = (est && est.fdel) || {};
          const nom = (k) => String(ren[k] || ext[k] || FNOM[k] || "Otros").slice(0, 80);
          const orden = []; ((est && est.ord) || []).forEach((k) => { if (!orden.includes(k)) orden.push(k); }); Object.keys(FNOM).forEach((k) => { if (!orden.includes(k)) orden.push(k); }); Object.keys(ext).forEach((k) => { if (!orden.includes(k)) orden.push(k); });
          const so = (est && est.so) || {}; const sl = (est && est.sl) || {}; ord[c.obra] = orden.filter((k) => !fdel[k]).map((k) => ({ k, n: nom(k), slots: (Array.isArray(so[k]) ? so[k] : []).filter((sk) => !(sl[sk] && sl[sk].x)).slice(0, 80).map((sk) => ({ sk: String(sk).slice(0, 200), n: String(sk).split("|").slice(2).join("|").slice(0, 160) })) }));
          const m = (v && v.m) || {};
          return Object.values(m).filter((d) => d && /^https:\/\//.test(String(d.u || "")) && String(d.e || "") !== "reemplazado" && !fdel[String(d.cat || "")]).map((d) => ({ obra: c.obra, cat: String(d.cat || ""), carpeta: nom(String(d.cat || "otros")), n: String(d.n || "").slice(0, 160), v: String(d.v || "").slice(0, 8), f: Number(d.f) || 0, en: String(d.e || "").slice(0, 20), sk: String(d.sk || "").slice(0, 200), u: String(d.u).slice(0, 500) }));
        }));
        res.status(200).json({ ok: true, items: por.flat().slice(0, 1500), ord }); return;
      }
      if (b.op === "ct_new") {
        if (quien !== "ct") { res.status(403).json({ error: "Solo para contratistas" }); return; }
        const q = b.rec || {};
        const tipo = TIPOS.includes(q.tipo) ? q.tipo : "otro";
        const esDoc = DOC(tipo);
        let pedX = null;
        if (PED(tipo)) {
          // la fecha del pedido la pone el servidor y nadie la cambia: es lo que respalda si se pidió a tiempo (la hora del teléfono se guarda aparte)
          const para = /^\d{4}-\d{2}-\d{2}$/.test(String(q.para || "")) ? String(q.para) : "";
          if (!para) { res.status(400).json({ error: "Poné para cuándo lo necesitás" }); return; }
          const quienP = str(q.quien, 80).trim(); if (!quienP) { res.status(400).json({ error: "Poné quién lo pide" }); return; }
          let its = [];
          if (tipo === "pedmat") {
            its = (Array.isArray(q.items) ? q.items : []).slice(0, 40).map((x) => ({ mat: str(x && x.mat, 120).trim(), cant: str(x && x.cant, 20).trim(), unidad: str(x && x.unidad, 20).trim() })).filter((x) => x.mat);
            if (!its.length) { res.status(400).json({ error: "Poné al menos un material" }); return; }
            q.titulo = "Materiales: " + its.slice(0, 3).map((x) => x.mat).join(", ") + (its.length > 3 ? " y " + (its.length - 3) + " más" : "");
          } else {
            const que = str(q.que, 300).trim(); if (!que) { res.status(400).json({ error: "Poné qué necesitás" }); return; }
            q.titulo = (tipo === "pedplano" ? "Plano: " : "Definición: ") + que;
          }
          pedX = { para, quienP, aquien: str(q.aquien, 80).trim() || "Jefatura de obra", its, tarea: str(q.tarea, 200).trim(), locT: Number(q.locT) > 0 && Number(q.locT) < 4e12 ? Math.round(Number(q.locT)) : 0 };
          q.desc = str(q.desc, 1500);
        }
        // CON-01 · constancia de tarea no convencional / mayor tiempo de ejecución
        let nc = null;
        if (tipo === "noconv") { nc = ncLimpio(q.nc); const e = ncError(nc); if (e) { res.status(400).json({ error: e }); return; } q.titulo = (nc.mt ? "Más tiempo · " : "Tarea no convencional · ") + nc.tareaNom; q.desc = nc.desc; if (nc.mt) { q.monto = 0; nc.real = { n: nc.mt.dias, u: "d", p: 1 }; nc.hab = { n: 0, u: "d", p: 1 }; } q.tarea = nc.tareaNom + (nc.ubic ? " · " + nc.ubic : ""); }
        // pedido #142 (8a) · reclamo guiado: tipo «otro» con q.recl; título y detalle los arma el servidor
        let recl = null, reclPed = null;
        if (tipo === "otro" && q.recl && typeof q.recl === "object") {
          const r0 = q.recl; const cat = ["pedido", "servicio", "gremio", "otra"].includes(r0.cat) ? r0.cat : "otra";
          const desde = /^\d{4}-\d{2}-\d{2}$/.test(String(r0.desde || "")) && !isNaN(Date.parse(String(r0.desde) + "T12:00:00Z")) ? String(r0.desde) : "";
          recl = { cat, tarea: str(r0.tarea, 200).trim(), desde, gente: num(r0.gente, 0, 999), que: str(r0.que, 300).replace(/\s+/g, " ").trim() };
          if (cat === "pedido" && r0.pedId) { const vP = await leer(H, clave); reclPed = ((vP && vP.items) || []).find((x) => x && x.ped && x.id === idOk(r0.pedId) && x.ctId === ct.id && x.obra === obra) || null; if (reclPed) recl.pedId = reclPed.id; }
          const nPed = reclPed && reclPed.pnum ? " N° " + reclPed.pnum : "";
          const tt = recl.tarea || recl.que;
          q.titulo = (cat === "pedido" ? "Pedido" + nPed + " sin respuesta" : cat === "servicio" ? "Falta un servicio" : cat === "gremio" ? "Otro gremio no terminó" : "Otra cosa") + (tt ? ": " + tt : "");
          const fd = recl.desde ? recl.desde.split("-").reverse().join("/") : "";
          q.desc = [recl.tarea && recl.que ? recl.que : "", fd ? "Desde: " + fd : "", recl.gente ? "Gente parada: " + recl.gente : ""].filter(Boolean).join("\n");
          if (!q.tarea && recl.tarea) q.tarea = recl.tarea;
        }
        // pedido #142 (punto 7) · presupuesto nuevo (f7): el servidor arma título y detalle sin precio; la jefatura no ve el monto
        let presF7 = null;
        if (tipo === "presupuesto" && q.pres && typeof q.pres === "object") {
          const p0 = q.pres; const fOk = (x) => /^\d{4}-\d{2}-\d{2}$/.test(String(x || "")) && !isNaN(Date.parse(String(x) + "T12:00:00Z")) ? String(x) : "";
          const trabajo = str(p0.trabajo, 300).trim(); if (!trabajo) { res.status(400).json({ error: "Poné qué trabajo cotizás" }); return; }
          const precio = num(p0.precio != null ? p0.precio : q.monto, 0, 1e12); if (precio <= 0) { res.status(400).json({ error: "Poné el precio" }); return; }
          const inicio = fOk(p0.inicio), vence = fOk(p0.vence);
          if (inicio && vence && vence < inicio) { res.status(400).json({ error: "La fecha de vencimiento no puede ser anterior al inicio" }); return; }
          const dias = num(p0.dias, 0, 999), incluye = str(p0.incluye, 1500).trim(); const fd = (x) => x.split("-").reverse().join("/");
          presF7 = { trabajo, dias, inicio, vence, incluye, precio };
          q.titulo = ("Presupuesto: " + trabajo).slice(0, 200); q.monto = precio;
          q.desc = [incluye, dias ? "Días de trabajo: " + dias : "", inicio ? "Empieza: " + fd(inicio) : "", vence ? "Vale hasta: " + fd(vence) : ""].filter(Boolean).join("\n");
        }
        // pedido #142 (punto 7) · adicional nuevo (f7): el servidor arma título y detalle sin precio; la jefatura no ve el monto
        let adicF7 = null;
        if (tipo === "adicional" && q.adic && typeof q.adic === "object") {
          const a0 = q.adic;
          const hecho = str(a0.hecho, 300).trim(); if (!hecho) { res.status(400).json({ error: "Poné qué trabajo ya hecho" }); return; }
          const que = str(a0.que, 300).trim(); if (!que) { res.status(400).json({ error: "Poné qué hay que corregir o modificar" }); return; }
          const porque = str(a0.porque, 600).trim(); if (!porque) { res.status(400).json({ error: "Poné por qué" }); return; }
          const precio = num(a0.precio != null ? a0.precio : q.monto, 0, 1e12); if (precio <= 0) { res.status(400).json({ error: "Poné el precio" }); return; }
          const dias = num(a0.dias, 0, 999), detalle = str(a0.detalle, 1500).trim();
          adicF7 = { hecho, que, porque, dias, detalle, precio };
          q.titulo = ("Adicional: " + que).slice(0, 200); q.monto = precio;
          q.desc = ["Trabajo hecho: " + hecho, "Por qué: " + porque, dias ? "Días de más: " + dias : "", detalle].filter(Boolean).join("\n");
          if (!q.tarea) q.tarea = hecho;
        }
        if (!esDoc && !str(q.titulo, 200).trim()) { res.status(400).json({ error: "Escribí qué pasa" }); return; }
        if (!pedX && PED(tipo)) { res.status(400).json({ error: "Pedido inválido" }); return; }
        if (tipo === "auditoria" && !(q.aud && Array.isArray(q.aud.items) && q.aud.items.length)) { res.status(400).json({ error: "Cargá al menos una tarea en la auditoría" }); return; }
        if (esDoc && tipo !== "auditoria" && !str(q.desc, 3000).trim() && !arch(q.archivos).length && !num(q.monto, 0, 1e12)) { res.status(400).json({ error: "Adjuntá el archivo o escribí el detalle" }); return; }
        const t = Date.now();
        const rec = {
          id: "r" + t.toString(36) + Math.random().toString(36).slice(2, 5), obra, ctId: ct.id, ctNombre: ct.nombre, rubro: ct.rubro,
          tipo, titulo: str(q.titulo, 200).trim() || (tipo === "presupuesto" ? "Presupuesto" : tipo === "auditoria" ? "Auditoría de obra" : "Listado de materiales"), desc: str(q.desc, tipo === "auditoria" ? 8000 : 3000), tarea: str(q.tarea, 200), diasRetraso: esDoc ? 0 : num(q.diasRetraso, 0, 999),
          monto: num(q.monto, 0, 1e12), fotos: fts(q.fotos), archivos: arch(q.archivos), doc: esDoc, estado: esDoc ? "recibido" : "abierto", creado: t, editado: t,
          hist: [{ t, por: "ct", nom: ct.nombre, tx: esDoc ? (tipo === "presupuesto" ? "Presupuesto enviado" : tipo === "auditoria" ? "Auditoría de obra enviada" : "Listado de materiales enviado") : tipo === "noconv" ? "Constancia cargada · informada" : q.via === "claude" ? "Reclamo cargado por voz desde Claude" : "Reclamo cargado" }],
        };
        if (nc) rec.nc = nc;
        if (adicF7) { rec.f7 = true; rec.adic = { hecho: adicF7.hecho, que: adicF7.que, porque: adicF7.porque, dias: adicF7.dias, detalle: adicF7.detalle }; rec.monto = adicF7.precio; }
        if (presF7) { rec.f7 = true; rec.pres = { trabajo: presF7.trabajo, dias: presF7.dias, inicio: presF7.inicio, vence: presF7.vence, incluye: presF7.incluye }; rec.monto = presF7.precio; }
        if (recl) {
          rec.recl = recl;
          if (reclPed) { rec.pnum = reclPed.pnum; rec.tarea = reclPed.tarea || rec.tarea; rec.para = reclPed.para; rec.items = reclPed.items; recl.lo = String(reclPed.titulo || "").slice(0, 200); }
        }
        if (pedX) {
          // número propio por obra y días de anticipación (fecha del servidor contra «para cuándo»)
          const v0 = await leer(H, clave); const L0 = ((v0 && v0.items) || []).filter((x) => x && x.ped);
          rec.ped = true; rec.pnum = L0.reduce((m, x) => Math.max(m, Number(x.pnum) || 0), 0) + 1;
          rec.para = pedX.para; rec.pidio = pedX.quienP; rec.aquien = pedX.aquien; rec.items = pedX.its; rec.tarea = pedX.tarea || rec.tarea; rec.locT = pedX.locT || undefined;
          rec.anticipo = Math.round((Date.parse(pedX.para + "T12:00:00Z") - Date.parse(arHoy(t) + "T12:00:00Z")) / 864e5);
          rec.hist[0].tx = "Pedido enviado";
        }
        if (typeof b.cid === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(b.cid)) rec.cid = b.cid; // pedido #49: la app sabe qué envío de su cola ya subió
        if (/^\d{4}-\d{2}-\d{2}$/.test(String(q.fecha || ""))) rec.fecha = q.fecha;
        if (q.simple && tipo === "adicional" && !adicF7) rec.simple = true;
        if (nc && nc.simple) rec.simple = true;
        if (q.via === "claude") rec.via = "claude";
        if (tipo === "adicional" || tipo === "noconv") { rec.apr = { fase: "jefe", t }; rec.hist[0].tx = (tipo === "noconv" ? "Constancia cargada" : "Adicional cargado") + " · enviado a la jefatura para su aprobación"; }
        if (tipo === "adicional" && q.cert && !adicF7) { const cc = certLimpio(q.cert); if (cc) rec.cert = cc; }
        if (tipo === "auditoria") {
          // auditoría del estado de la obra: qué se puede avanzar y qué no (y por qué), con la gente que hay
          const a = q.aud || {};
          const EA = ["avanza", "material", "definicion", "otro", "terminado", "parcial", "pendiente", "noconv"];
          rec.aud = { fecha: str(a.fecha, 10), personal: num(a.personal, 0, 999), ociosos: num(a.ociosos, 0, 999), concl: str(a.concl, 3000),
            items: (Array.isArray(a.items) ? a.items : []).slice(0, 80).map((x, k) => ({ n: a.inf ? k + 1 : (num(x.n, 0, 999) || undefined), tarea: str(x.tarea, 300), est: EA.includes(x.est) ? x.est : "otro", parcial: x.est === "parcial" ? (num(x.pct || x.parcial, 0, 100) || 50) : undefined, falta: str(x.falta, 300), pedido: str(x.pedido, 10), gente: num(x.gente, 0, 999), fin: str(x.fin, 10), nota: str(x.nota, 600), fotos: fts(x.fotos), nc: x.est === "noconv" && x.nc ? idOk(x.nc) : undefined, ncNum: x.est === "noconv" && x.ncNum ? str(x.ncNum, 8) : undefined })),
            reclamos: (Array.isArray(a.reclamos) ? a.reclamos : []).slice(0, 40).map((r) => ({ id: idOk(r.id), num: str(r.num, 8), titulo: str(r.titulo, 200), tipo: str(r.tipo, 40), dias: num(r.dias, 0, 9999) })),
            clase: a.clase === "def" ? "def" : undefined,
            inf: a.inf && typeof a.inf === "object" ? { semana: str(a.inf.semana, 160), resp: str(a.inf.resp, 120), obraTxt: str(a.inf.obraTxt, 120), u: pubOk(a.inf.u) ? a.inf.u : "", n: str(a.inf.n, 120), total: num(a.inf.total, 0, 999) } : undefined,
            fotosP: (Array.isArray(a.fotosP) ? a.fotosP : []).filter((f) => f && pubOk(f.u)).slice(0, 12).map((f) => ({ u: f.u, n: str(f.n, 400) })) };
        }
        // número correlativo para todos los reclamos (0001, 0002, …), desde el 16/11/2026
        const reg2 = (await leer(H, "ctcods")) || reg;
        const nro = (Number(reg2.nro) || 0) + 1;
        rec.num = String(nro).padStart(4, "0");
        await escribir(H, "ctcods", { ...reg2, nro });
        const v = await leer(H, clave);
        const items = ((v && v.items) || []);
        if (rec.aud) rec.aud.items.forEach((z) => { if (z.nc) { const c0 = items.find((y) => y.id === z.nc && y.tipo === "noconv"); if (c0) z.ncNum = c0.num; else { delete z.nc; delete z.ncNum; } } });
        if (rec.aud) {
          // los reclamos que el contratista incluyó en la auditoría quedan adentro de ella: llega un solo aviso
          const ids = new Set(rec.aud.reclamos.map((r) => r.id).filter(Boolean));
          items.forEach((x) => { if (ids.has(x.id) && x.ctId === ct.id && !x.doc) { x.enAud = rec.id; x.enAudNum = rec.num; } });
        }
        if (rec.tipo === "adicional") rec.adicId = await ctAdicSync(H, rec);
        // adicional creado desde una constancia: quedan vinculados entre sí
        if (rec.tipo === "adicional" && q.ncId && !adicF7) { const c0 = items.find((x) => x.id === idOk(q.ncId) && x.tipo === "noconv" && x.ctId === ct.id); if (c0) { rec.ncId = c0.id; rec.ncNum = c0.num; c0.nc = { ...(c0.nc || {}), adic: { id: rec.id, num: rec.num } }; c0.hist = (c0.hist || []).concat([{ t, por: "ct", nom: ct.nombre, tx: "Adicional N° " + rec.num + " cargado con estos datos" }]).slice(-100); c0.editado = t; } }
        if (rec.recl && rec.recl.pedId) { const p0 = items.find((y) => y.id === rec.recl.pedId && y.ped && y.ctId === ct.id); if (p0) { p0.reclId = rec.id; p0.reclNum = rec.num; p0.hist = (p0.hist || []).concat([{ t, por: "ct", nom: ct.nombre, tx: "Reclamo N° " + rec.num + " cargado" }]).slice(-100); p0.editado = t; } }
        items.push(rec);
        await escribir(H, clave, { items: items.slice(-500) });
        { const que = rec.tipo === "adicional" ? "adicional" : rec.tipo === "noconv" ? "tarea no convencional" : rec.ped ? "pedido" : rec.doc ? "documento" : "reclamo";
          if (rec.apr) { await avisarRol(H, "jefe", obra, { title: "Para aprobar: " + que + " de " + ct.nombre, body: (ct.obraNombre ? ct.obraNombre + ": " : "") + String(rec.titulo || "").slice(0, 100), tag: "ct-" + rec.id }); } // sin monto, y todavía no le llega a Dirección
          else { const pl = { title: "Nuevo " + que + " de " + ct.nombre, body: (ct.obraNombre ? ct.obraNombre + ": " : "") + String(rec.titulo || "").slice(0, 100), tag: "ct-" + rec.id };
            await Promise.all([avisarRol(H, "jefe", obra, pl), avisarRol(H, "dir", obra, pl)]); } }
        res.status(200).json({ ok: true, rec }); return;
      }
      if (b.op === "ct_ped_rta") {
        // la jefatura (o Dirección) marca «Recibido» o contesta el pedido: cuándo llega, quién lo trae y una nota
        if (quien !== "jefe" && quien !== "est") { res.status(403).json({ error: "Solo contesta la jefatura de obra" }); return; }
        const id = idOk(b.id); const v = await leer(H, clave); const items = (v && v.items) || []; const it = items.find((x) => x.id === id && x.ped);
        if (!it) { res.status(404).json({ error: "No existe ese pedido" }); return; }
        // el estudio solo contesta lo que la jefatura le pasó
        if (quien === "est" && !(it.pasa && it.pasa.a === "est" && b.acc === "contestar")) { res.status(403).json({ error: "Este pedido no pasó al estudio" }); return; }
        const t = Date.now(); const nom = str(b.nom, 80).trim() || (quien === "dir" ? "Dirección" : "Jefatura de obra");
        if (b.acc === "recibido") {
          if (!it.recibidoJ && !it.rta) { it.recibidoJ = { t, por: quien, nom }; it.hist = (it.hist || []).concat([{ t, por: quien, nom, tx: "Recibido" }]).slice(-100); it.editado = t; }
        } else if (b.acc === "pasar") {
          const a = b.a === "est" ? "est" : b.a === "dir" ? "dir" : ""; if (!a) { res.status(400).json({ error: "Elegí a quién pasarlo" }); return; }
          if (it.rta) { res.status(400).json({ error: "Ya está contestado" }); return; }
          it.pasa = { a, t, por: quien, nom }; it.hist = (it.hist || []).concat([{ t, por: quien, nom, tx: a === "est" ? "Pasó al estudio" : "Pasó a Dirección" }]).slice(-100); it.editado = t;
        } else if (b.acc === "contestar") {
          const llega = String(b.llega || ""); if (!/^\d{4}-\d{2}-\d{2}$/.test(llega)) { res.status(400).json({ error: "Poné cuándo llega" }); return; }
          const trae = str(b.trae, 120).trim(), nota = str(b.nota, 400).trim();
          it.rta = { fecha: llega, trae, nota, t, por: quien, nom }; if (!it.primeraResp) { it.primeraResp = t; it.primeraPor = quien; }
          it.estado = "gestion"; it.llego = 0;
          it.hist = (it.hist || []).concat([{ t, por: quien, nom, tx: "Contestó: llega el " + llega.split("-").reverse().join("/") + (trae ? " · lo trae " + trae : "") + (nota ? " · " + nota : "") }]).slice(-100); it.editado = t;
        } else { res.status(400).json({ error: "Acción inválida" }); return; }
        await escribir(H, clave, { items });
        if (b.acc === "contestar") {
          await avisarRol(H, "ct", obra, { title: "Contestaron tu pedido", body: String(it.titulo || "").slice(0, 100), tag: "ctr-" + it.id }, it.ctId);
          if (quien === "est") await avisarRol(H, "jefe", obra, { title: "El estudio contestó un pedido", body: String(it.titulo || "").slice(0, 100), tag: "ctr-" + it.id }, it.ctId);
        }
        if (b.acc === "pasar") await avisarRol(H, it.pasa.a === "est" ? "est" : "dir", obra, { title: "Pedido para vos", body: String(it.titulo || "").slice(0, 100), tag: "ctr-" + it.id }, it.ctId);
        res.status(200).json({ ok: true, rec: it }); return;
      }
      if (b.op === "ct_ped_wa") {
        // queda asentado que el contratista lo compartió por WhatsApp (la app no puede saber si se terminó de mandar)
        if (quien !== "ct" && quien !== "jefe") { res.status(403).json({ error: "Solo el contratista o la jefatura" }); return; }
        const id = idOk(b.id); const v = await leer(H, clave); const items = (v && v.items) || []; const it = items.find((x) => x.id === id && x.ped);
        if (!it || (quien === "ct" && it.ctId !== ct.id)) { res.status(404).json({ error: "No existe ese pedido" }); return; }
        const t = Date.now(); it.hist = (it.hist || []).concat([{ t, por: quien, nom: quien === "jefe" ? (str(b.nom, 80).trim() || "Jefatura de obra") : ct.nombre, tx: "Compartido por WhatsApp" }]).slice(-100); it.editado = t; await escribir(H, clave, { items });
        res.status(200).json({ ok: true, rec: it }); return;
      }
      if (b.op === "ct_ped_ya") {
        // el contratista cierra el pedido cuando lo recibió
        if (quien !== "ct") { res.status(403).json({ error: "Solo el contratista que lo pidió" }); return; }
        const id = idOk(b.id); const v = await leer(H, clave); const items = (v && v.items) || []; const it = items.find((x) => x.id === id && x.ped);
        if (!it || it.ctId !== ct.id) { res.status(404).json({ error: "No existe ese pedido" }); return; }
        if (!it.llego) { const t = Date.now(); it.llego = t; it.estado = "cerrado"; it.cerradoT = t; it.editado = t; it.hist = (it.hist || []).concat([{ t, por: "ct", nom: ct.nombre, tx: "Ya lo tengo" }]).slice(-100); await escribir(H, clave, { items });
          const pl = { title: ct.nombre + " recibió lo que pidió", body: String(it.titulo || "").slice(0, 100), tag: "ctl-" + it.id }; await Promise.all([avisarRol(H, "jefe", obra, pl), avisarRol(H, "dir", obra, pl)]); }
        res.status(200).json({ ok: true, rec: it }); return;
      }
      if (b.op === "ct_recl_ya") {
        // pedido #142 (8f): el contratista cierra su reclamo guiado cuando ya recibió lo que reclamaba
        if (quien !== "ct") { res.status(403).json({ error: "Solo el contratista que lo cargó" }); return; }
        const id = idOk(b.id); const v = await leer(H, clave); const items = (v && v.items) || []; const it = items.find((x) => x.id === id && x.recl);
        if (!it || it.ctId !== ct.id) { res.status(404).json({ error: "No existe ese reclamo" }); return; }
        if (it.estado === "cerrado") { res.status(200).json({ ok: true, rec: it }); return; }
        if (!(it.rta || it.estado === "resuelto" || it.primeraResp)) { res.status(400).json({ error: "Todavía no tiene respuesta" }); return; }
        const t = Date.now(); const dt = new Date(t - 3 * 3600 * 1000); const p2 = (n) => String(n).padStart(2, "0");
        const fh = p2(dt.getUTCDate()) + "/" + p2(dt.getUTCMonth() + 1) + "/" + dt.getUTCFullYear() + " " + p2(dt.getUTCHours()) + ":" + p2(dt.getUTCMinutes());
        it.estado = "cerrado"; it.cerradoT = t; it.editado = t;
        it.hist = (Array.isArray(it.hist) ? it.hist : []).concat([{ t, por: "ct", nom: ct.nombre, tx: "Ya lo recibí · " + fh, estado: "cerrado" }]).slice(-100);
        const p0 = it.recl.pedId ? items.find((y) => y.id === it.recl.pedId && y.ped && y.ctId === ct.id) : null;
        if (p0) { p0.hist = (Array.isArray(p0.hist) ? p0.hist : []).concat([{ t, por: "ct", nom: ct.nombre, tx: "Reclamo N° " + (it.num || "") + ": ya lo recibí" }]).slice(-100); p0.editado = t; }
        await escribir(H, clave, { items });
        const pl = { title: ct.nombre + " recibió lo que reclamaba", body: String(it.titulo || "").slice(0, 100), tag: "ctl-" + it.id }; await Promise.all([avisarRol(H, "jefe", obra, pl), avisarRol(H, "dir", obra, pl)]);
        res.status(200).json({ ok: true, rec: it }); return;
      }
      if (b.op === "ct_apr") {
        // la jefatura aprueba u observa un adicional / tarea no convencional del circuito nuevo (sin ver el monto)
        if (quien !== "jefe") { res.status(403).json({ error: "Solo la jefatura de la obra" }); return; }
        const id = idOk(b.id); const v = await leer(H, clave); const items = (v && v.items) || []; const it = items.find((x) => x.id === id);
        if (!it || !enCirc(it)) { res.status(404).json({ error: "No existe ese pedido" }); return; }
        if (it.apr.fase !== "jefe") { res.status(400).json({ error: it.apr.fase === "dir" ? "Ya lo aprobaste" : "Está esperando la corrección del contratista" }); return; }
        const acc = b.acc === "ok" ? "ok" : b.acc === "obs" ? "obs" : ""; if (!acc) { res.status(400).json({ error: "Elegí aprobar u observar" }); return; }
        const txt = str(b.txt, 1500).trim(); const nom = str(b.nom, 80).trim() || "Jefatura de obra";
        if (acc === "obs" && !txt) { res.status(400).json({ error: "Escribí qué observás" }); return; }
        const t = Date.now(); const que = it.tipo === "noconv" ? "tarea no convencional" : "adicional";
        if (!it.primeraResp) { it.primeraResp = t; it.primeraPor = "jefe"; }
        if (acc === "ok") {
          it.apr = { fase: "dir", t, nom, cmt: txt };
          it.hist = (Array.isArray(it.hist) ? it.hist : []).concat([{ t, por: "jefe", nom, tx: "Aprobado por la jefatura (" + nom + ")" + (txt ? ": " + txt : "") + " · pasa a la Dirección" }]).slice(-100);
          it.editado = t; if (it.tipo === "adicional") it.adicId = (await ctAdicSync(H, it)) || it.adicId;
        } else {
          it.apr = { fase: "obs", t, nom, cmt: txt };
          it.hist = (Array.isArray(it.hist) ? it.hist : []).concat([{ t, por: "jefe", nom, tx: "Observado por la jefatura: " + txt }]).slice(-100);
          it.editado = t;
        }
        await escribir(H, clave, { ...(v || {}), items });
        if (acc === "obs") await avisarRol(H, "ct", obra, { title: "La jefatura te observó " + (it.tipo === "noconv" ? "la tarea no convencional" : "el adicional"), body: String(txt || it.titulo || "").slice(0, 100), url: "/contratistas.html", tag: "ctobs-" + it.id }, it.ctId);
        if (acc === "ok") await avisarRol(H, "dir", obra, { title: "Aprobado por la jefatura: " + que + " de " + (it.ctNombre || ""), body: String(it.titulo || "").slice(0, 100) + (it.tipo === "adicional" && it.monto ? " · $ " + Number(it.monto).toLocaleString("es-AR") : ""), tag: "apr-" + it.id });
        res.status(200).json({ ok: true, rec: paraJefe(it) }); return;
      }
      if (b.op === "ct_reenviar") {
        // el contratista corrige lo que observó la jefatura (o la Dirección) y lo reenvía; puede ajustar descripción y monto
        if (quien !== "ct") { res.status(403).json({ error: "Solo para contratistas" }); return; }
        const id = idOk(b.id); const v = await leer(H, clave); const items = (v && v.items) || []; const it = items.find((x) => x.id === id);
        if (!it || it.ctId !== ct.id || !enCirc(it)) { res.status(404).json({ error: "No existe ese pedido" }); return; }
        const porJefe = it.apr.fase === "obs", porDir = it.apr.fase === "dir" && it.res && it.res.acc === "obs";
        if (!porJefe && !porDir) { res.status(400).json({ error: "No tiene ninguna observación para corregir" }); return; }
        const t = Date.now(); const txt = str(b.txt, 1500).trim();
        if (b.desc != null && it.tipo === "adicional" && !it.f7) it.desc = str(b.desc, 3000);
        if (b.monto != null && it.tipo === "adicional" && !(it.cert && it.cert.cot)) it.monto = num(b.monto, 0, 1e12); // con certificado, el monto sale de la cotización
        if (Array.isArray(b.fotos)) it.fotos = fts(b.fotos);
        if (porJefe) it.apr = { ...it.apr, fase: "jefe", t, reenviado: t }; else { it.resPrev = it.res; it.res = null; }
        it.estado = "abierto"; it.resuelto = 0; it.reabierto = (it.reabierto || 0) + 1; it.editado = t;
        it.hist = (Array.isArray(it.hist) ? it.hist : []).concat([{ t, por: "ct", nom: ct.nombre, estado: "abierto", tx: "Corregido y reenviado" + (porJefe ? " a la jefatura" : " a la Dirección") + (txt ? ": " + txt : "") }]).slice(-100);
        if (it.tipo === "adicional" && !porJefe) it.adicId = (await ctAdicSync(H, it)) || it.adicId;
        await escribir(H, clave, { ...(v || {}), items });
        await avisarRol(H, porJefe ? "jefe" : "dir", obra, { title: ct.nombre + " corrigió y reenvió", body: String(it.titulo || "").slice(0, 100), tag: "rev-" + it.id });
        res.status(200).json({ ok: true, rec: it }); return;
      }
      if (b.op === "ct_ad_resp" || b.op === "ct_ad_resp_edit" || b.op === "ct_ad_resp_del") {
        // Dirección decide un adicional: Aprobar (ok, opcional con otro monto) · Observar (obs) · Desestimar (des, lo cierra). Se puede editar o borrar la respuesta (el adicional y sus datos no se borran nunca).
        if (quien !== "dir") { res.status(403).json({ error: "Solo la Dirección responde los adicionales" }); return; }
        const id = idOk(b.id); const v = await leer(H, clave); const items = (v && v.items) || []; const it = items.find((x) => x.id === id);
        if (!it || it.tipo !== "adicional") { res.status(404).json({ error: "No existe ese adicional" }); return; }
        if (enCirc(it) && it.apr.fase !== "dir") { res.status(403).json({ error: "Todavía no lo aprobó la jefatura" }); return; }
        if (b.op === "ct_ad_resp" && b.chk && Number(b.base) > 0 && (Number(it.editado) || 0) > Number(b.base)) { res.status(409).json({ error: "viejo" }); return; } // se decidió sobre una copia vieja (envío que esperó en la cola)
        const t = Date.now(); const esDel = b.op === "ct_ad_resp_del", esEdit = b.op === "ct_ad_resp_edit";
        const hist = (x) => { it.hist = (Array.isArray(it.hist) ? it.hist : []).concat([x]).slice(-100); };
        const rh = (x) => { it.resHist = (Array.isArray(it.resHist) ? it.resHist : []).concat([x]).slice(-60); };
        const volverMonto = () => { if (it.res && it.res.montoPedido != null && it.montoOrig != null) { it.monto = it.montoOrig; } delete it.montoOrig; };
        if ((esEdit || esDel) && !it.res) { res.status(400).json({ error: "No hay respuesta para " + (esDel ? "borrar" : "editar") }); return; }
        if (esDel) {
          const p = it.res; volverMonto();
          rh({ t, ev: "del", acc: p.acc, nom: p.nom, cmt: p.cmt, por: "dir", ...(p.monto ? { monto: p.monto } : {}) });
          hist({ t, por: "dir", nom: p.nom || "Dirección", interno: true, conMonto: !!p.monto, txJefe: "Respuesta de la Dirección borrada", tx: "Respuesta de la Dirección borrada (era: " + (({ ok: "Aprobado", conf: "Aprobado", otro: "Aprobado", obs: "Observado", des: "Desestimado" })[p.acc] || "") + ")" });
          it.res = null; it.estado = "abierto"; it.resuelto = 0; delete it.resueltoPor; it.editado = t;
          it.adicId = (await ctAdicSync(H, it)) || it.adicId;
          await escribir(H, clave, { ...(v || {}), items }); res.status(200).json({ ok: true, rec: it }); return;
        }
        if (!esEdit && it.res) { res.status(400).json({ error: "Ya tiene respuesta: editala" }); return; }
        const acc0 = b.acc === "conf" || b.acc === "otro" ? "ok" : b.acc; const acc = ["ok", "obs", "des"].includes(acc0) ? acc0 : ""; if (!acc) { res.status(400).json({ error: "Elegí aprobar, observar o desestimar" }); return; }
        const nom = str(b.nombre, 80).trim() || "Dirección", cmt = str(b.cmt, 1500).trim(); const mo = acc === "ok" ? num(String(b.monto == null ? "" : b.monto).replace(/\D/g, ""), 0, 1e12) : 0;
        if (acc === "obs" && !cmt) { res.status(400).json({ error: "Escribí qué se observa" }); return; }
        if (acc === "des" && !cmt) { res.status(400).json({ error: "Escribí por qué se desestima" }); return; }
        const prev = it.res; if (esEdit) volverMonto();
        const base = Number(it.monto) || 0; const otro = mo > 0 && mo !== base;
        it.res = { acc, nom, cmt, t: esEdit ? prev.t : t, por: "dir", ...(esEdit ? { editado: t } : {}), ...(otro ? { monto: mo, montoPedido: base } : {}) };
        if (otro) { it.montoOrig = it.montoOrig != null ? it.montoOrig : it.monto; it.monto = mo; }
        if (!it.primeraResp) { it.primeraResp = t; it.primeraPor = "dir"; }
        if (acc === "obs") { it.estado = "gestion"; it.resuelto = 0; delete it.resueltoPor; } else { it.estado = acc === "des" ? "rechazado" : "resuelto"; it.resuelto = t; it.resueltoPor = "dir"; }
        const L = { ok: "Aprobado", obs: "Observado", des: "Desestimado" }[acc];
        rh({ t, ev: esEdit ? "edit" : "resp", acc, nom, cmt, por: "dir", ...(otro ? { monto: mo, montoPedido: base } : {}) });
        hist({ t, por: "dir", nom, estado: it.estado, conMonto: otro, txJefe: (esEdit ? "Respuesta corregida: " : "") + L + (cmt ? ": " + cmt : ""), tx: (esEdit ? "Respuesta corregida: " : "") + L + (otro ? " con otro monto: $ " + mo.toLocaleString("es-AR") + " (pedido $ " + base.toLocaleString("es-AR") + ")" : "") + (cmt ? ": " + cmt : "") });
        it.editado = t; it.adicId = (await ctAdicSync(H, it)) || it.adicId;
        await escribir(H, clave, { ...(v || {}), items });
        await avisarRol(H, "ct", obra, { title: (esEdit ? "Dirección corrigió su respuesta: " : "Dirección: ") + ({ ok: "adicional aprobado", obs: "adicional observado", des: "adicional desestimado" })[acc], body: String(it.titulo || "").slice(0, 100), url: "/contratistas.html?adic=" + encodeURIComponent(it.id), tag: "adres-" + it.id }, it.ctId);
        res.status(200).json({ ok: true, rec: it }); return;
      }
      if (b.op === "ct_pres_resp") {
        // Dirección aprueba (ok) o desestima (des, con motivo) un presupuesto. No toca el monto ni el pres; la jefatura ve el resultado pero no el comentario.
        if (quien !== "dir") { res.status(403).json({ error: "Solo la Dirección responde los presupuestos" }); return; }
        const id = idOk(b.id); const v = await leer(H, clave); const items = (v && v.items) || []; const it = items.find((x) => x.id === id);
        if (!it || it.tipo !== "presupuesto") { res.status(404).json({ error: "No existe ese presupuesto" }); return; }
        const acc = b.acc === "ok" || b.acc === "des" ? b.acc : ""; if (!acc) { res.status(400).json({ error: "Elegí aprobar o desestimar" }); return; }
        const cmt = str(b.cmt, 1500).trim(), nom = str(b.nombre, 80).trim() || "Dirección";
        if (acc === "des" && !cmt) { res.status(400).json({ error: "Escribí por qué se desestima" }); return; }
        if (it.res) { res.status(400).json({ error: "Ya tiene respuesta" }); return; }
        if (b.chk && Number(b.base) > 0 && (Number(it.editado) || 0) > Number(b.base)) { res.status(409).json({ error: "viejo" }); return; }
        const t = Date.now(); const L = acc === "ok" ? "Aprobado" : "Desestimado";
        it.res = { acc, nom, cmt, t, por: "dir" };
        it.estado = acc === "des" ? "rechazado" : "resuelto"; it.resuelto = t; it.resueltoPor = "dir";
        if (!it.primeraResp) { it.primeraResp = t; it.primeraPor = "dir"; }
        it.resHist = (Array.isArray(it.resHist) ? it.resHist : []).concat([{ t, ev: "resp", acc, nom, cmt, por: "dir" }]).slice(-60);
        it.hist = (Array.isArray(it.hist) ? it.hist : []).concat([{ t, por: "dir", nom, estado: it.estado, conMonto: true, txJefe: L, tx: L + (cmt ? ": " + cmt : "") }]).slice(-100);
        it.editado = t;
        await escribir(H, clave, { ...(v || {}), items });
        await avisarRol(H, "ct", obra, { title: acc === "ok" ? "Dirección: presupuesto aprobado" : "Dirección: presupuesto desestimado", body: String(it.titulo || "").slice(0, 100), tag: "pres-" + it.id }, it.ctId);
        res.status(200).json({ ok: true, rec: it }); return;
      }
      if (b.op === "ct_cert_set") {
        // el contratista completa o corrige el certificado de un adicional ya enviado (cotización, autorización…)
        const id = idOk(b.id); const cc = certLimpio(b.cert);
        if (!cc) { res.status(400).json({ error: "Certificado inválido" }); return; }
        const v = await leer(H, clave); const items = (v && v.items) || []; const it = items.find((x) => x.id === id);
        if (!it || it.tipo !== "adicional") { res.status(404).json({ error: "No existe ese adicional" }); return; }
        if (quien === "ct" && it.ctId !== ct.id) { res.status(403).json({ error: "No es tuyo" }); return; }
        if (quien === "jefe" && enCirc(it)) { res.status(403).json({ error: "La cotización la ve solo la Dirección" }); return; }
        if (quien === "dir" && !visibleDir(it)) { res.status(403).json({ error: "Todavía no lo aprobó la jefatura" }); return; }
        const t = Date.now(); it.cert = cc; const tot = ["materiales", "manoObra", "equipos", "subcontratos", "otros"].reduce((a, k) => { const x = (cc.cot || {})[k] || {}; const n = (z) => Number(String(z == null ? "" : z).replace(/\./g, "").replace(",", ".").replace(/[^\d.-]/g, "")) || 0; return a + n(x.c) * n(x.p); }, 0);
        if (tot) it.monto = Math.round(tot);
        it.adicId = (await ctAdicSync(H, it)) || it.adicId;
        it.hist = (Array.isArray(it.hist) ? it.hist : []).concat([{ t, por: quien === "ct" ? "ct" : quien, nom: quien === "ct" ? ct.nombre : "Dirección", tx: "Certificado del adicional actualizado" + (cc.res ? " · " + cc.res : "") }]).slice(-100); it.editado = t;
        await escribir(H, clave, { items }); res.status(200).json({ ok: true, rec: it }); return;
      }
      if (b.op === "ct_titulo") {
        // el contratista corrige el título de lo que mandó (ej. "Otro": que diga de qué se trata)
        const id = idOk(b.id); const tit = String(b.titulo == null ? "" : b.titulo).replace(/\s+/g, " ").trim().slice(0, 200);
        if (!tit) { res.status(400).json({ error: "Escribí el título" }); return; }
        const v = await leer(H, clave); const items = (v && v.items) || []; const it = items.find((x) => x.id === id);
        if (!it) { res.status(404).json({ error: "No existe" }); return; }
        if (quien === "ct" && it.ctId !== ct.id) { res.status(403).json({ error: "No es tuyo" }); return; }
        if (it.ped) { res.status(400).json({ error: "Un pedido enviado no se edita: se puede comentar" }); return; }
        if (tit !== it.titulo) { const t = Date.now(); it.hist = (Array.isArray(it.hist) ? it.hist : []).concat([{ t, por: quien === "ct" ? "ct" : quien, nom: quien === "ct" ? ct.nombre : "Dirección", tx: "Título cambiado: " + tit }]).slice(-100); it.titulo = tit; it.editado = t; await escribir(H, clave, { items }); }
        res.status(200).json({ ok: true, rec: it }); return;
      }
      if (b.op === "ct_aud_editar") {
        // sumar, corregir o quitar puntos de un cumplimiento ya enviado (se recorre la obra y aparecen cosas nuevas)
        const id = idOk(b.id);
        const v = await leer(H, clave);
        const items = ((v && v.items) || []);
        const it = items.find((x) => x.id === id);
        if (!it || !it.aud || !Array.isArray(it.aud.items)) { res.status(404).json({ error: "No existe ese cumplimiento" }); return; }
        if (quien === "ct" && it.ctId !== ct.id) { res.status(403).json({ error: "No es tu cumplimiento" }); return; }
        const txt = (x) => String(x == null ? "" : x).replace(/\s+/g, " ").trim().slice(0, 300);
        const I = it.aud.items, ed = [], qu = [], ad = [];
        (Array.isArray(b.cambios) ? b.cambios : []).slice(0, 200).forEach((c) => { const x = I[Number(c && c.i)]; const t = txt(c && c.tarea); if (x && t && t !== x.tarea) { ed.push(t); x.tarea = t; } });
        const Q = new Set((Array.isArray(b.quitar) ? b.quitar : []).map(Number).filter((k) => I[k]));
        Q.forEach((k) => qu.push((I[k].n ? I[k].n + ". " : "") + (I[k].tarea || "")));
        it.aud.items = I.filter((x, k) => !Q.has(k));
        let mx = it.aud.items.reduce((m, x) => Math.max(m, Number(x.n) || 0), 0);
        (Array.isArray(b.add) ? b.add : []).slice(0, 60).map(txt).filter(Boolean).forEach((t) => { if (it.aud.items.length >= 200) return; mx++; it.aud.items.push({ n: mx, tarea: t, est: "pendiente", obra: it.obra, nuevo: Date.now() }); ad.push(mx + ". " + t); });
        let cl = "";
        if (b.clase === "def" || b.clase === "cump") { const ya = it.aud.clase === "def" ? "def" : "cump"; if (b.clase !== ya) { if (b.clase === "def") it.aud.clase = "def"; else delete it.aud.clase; cl = b.clase === "def" ? "Pasado a Pedido de definiciones" : "Pasado a Cumplimiento semanal"; if (typeof it.titulo === "string") it.titulo = b.clase === "def" ? it.titulo.replace(/^(Cumplimiento semanal|Respuesta al informe)/, "Pedido de definiciones") : it.titulo.replace(/^Pedido de definiciones/, "Cumplimiento semanal"); } }
        if (!ed.length && !qu.length && !ad.length && !cl) { res.status(400).json({ error: "No cambiaste ningún punto" }); return; }
        const t = Date.now(), nom = quien === "ct" ? ct.nombre : quien === "dir" ? "Dirección" : "Jefatura de obra";
        const tx = [cl, ad.length ? "Puntos nuevos: " + ad.join("; ") : "", ed.length ? "Puntos corregidos: " + ed.join("; ") : "", qu.length ? "Puntos quitados: " + qu.join("; ") : ""].filter(Boolean).join(" · ");
        it.hist = (Array.isArray(it.hist) ? it.hist : []).concat([{ t, por: quien === "ct" ? "ct" : quien, nom, tx }]).slice(-100);
        it.editado = t;
        await escribir(H, clave, { items });
        res.status(200).json({ ok: true, rec: it }); return;
      }
      if (b.op === "ct_aud_cumplir") {
        // marcar tareas de una auditoría / respuesta al informe como cumplidas (o desmarcarlas)
        const id = idOk(b.id);
        const v = await leer(H, clave);
        const items = ((v && v.items) || []);
        const it = items.find((x) => x.id === id);
        if (!it || !it.aud || !Array.isArray(it.aud.items)) { res.status(404).json({ error: "No existe esa auditoría" }); return; }
        if (quien === "ct" && it.ctId !== ct.id) { res.status(403).json({ error: "No es tu reclamo" }); return; }
        const t = Date.now(), si = [], no = [], pz = [], fo = [];
        (Array.isArray(b.marcas) ? b.marcas : []).slice(0, 80).forEach((m) => {
          const k = Number(m && m.i); const x = it.aud.items[k]; if (!x) return;
          const nom = (x.n ? x.n + ". " : "") + (x.tarea || "");
          // fotos de terminada / de lo hecho (solo direcciones de la nube)
          if (Array.isArray(m.fotos)) {
            const F = m.fotos.filter((u) => typeof u === "string" && /^https:\/\//.test(u) && u.length < 600).slice(0, 6);
            const antes = JSON.stringify(x.fotosFin || []);
            if (JSON.stringify(F) !== antes) { const nuevas = F.filter((u) => !(x.fotosFin || []).includes(u)).length; x.fotosFin = F; if (nuevas) fo.push(nom + " (" + nuevas + " foto" + (nuevas > 1 ? "s" : "") + ")"); }
          }
          const pa = Math.round(Number(m.parcial) || 0);
          if (m.e === "par" && pa > 0 && pa < 100) {
            if (x.cumplida) x.cumplida = 0;
            if (Number(x.parcial) !== pa) { x.parcial = pa; pz.push(nom + " (" + pa + "%)"); }
          } else if (m.ok) {
            if (x.parcial) x.parcial = 0;
            if (!x.cumplida) { x.cumplida = t; si.push(nom); }
          } else {
            // motivo de lo no cumplido: sigue en curso, o retraso por falta de material / definición / otro
            const MO = ["avanza", "material", "definicion", "otro", "noconv"];
            if (m.e === "no" && m.motivo === "noconv" && (idOk(m.nc) || "") !== (x.nc || "")) { const c0 = items.find((z) => z.id === idOk(m.nc) && z.tipo === "noconv"); x.nc = c0 ? c0.id : undefined; x.ncNum = c0 ? c0.num : undefined; if (x.est === "noconv") no.push(nom + (c0 ? " (constancia N° " + c0.num + ")" : "")); }
            if (m.e === "no" && typeof m.falta === "string" && m.falta.trim().slice(0, 300) !== (x.falta || "")) { x.falta = m.falta.trim().slice(0, 300); if (!no.includes(nom)) no.push(nom + (x.falta ? " (falta " + x.falta + ")" : "")); }
            if (m.e === "no" && MO.includes(m.motivo) && x.est !== m.motivo) { x.est = m.motivo; if (x.cumplida) x.cumplida = 0; if (x.parcial) x.parcial = 0; no.push(nom + (m.motivo === "avanza" ? "" : " (retraso: " + (m.motivo === "material" ? "falta material" : m.motivo === "definicion" ? "falta definición" : m.motivo === "noconv" ? "tarea no convencional / mayor tiempo" + (x.ncNum ? ", constancia N° " + x.ncNum : "") : "otro motivo") + ")")); }
            if (m.e === "no" && x.est === "pendiente") { x.est = "avanza"; if (!x.cumplida) no.push(nom); }
            if (x.cumplida) { x.cumplida = 0; no.push(nom); }
            if (x.parcial) { x.parcial = 0; if (!no.includes(nom)) no.push(nom); }
            if (m.e === "no" && (x.est === "terminado" || x.est === "parcial")) { x.est = "avanza"; if (!no.includes(nom)) no.push(nom); }
          }
        });
        if (!si.length && !no.length && !pz.length && !fo.length) { res.status(400).json({ error: "No cambiaste ninguna tarea" }); return; }
        const nom = quien === "ct" ? ct.nombre : quien === "dir" ? "Dirección" : "Jefatura de obra";
        const tx = [si.length ? "Tareas cumplidas: " + si.join("; ") : "", pz.length ? "Cumplimiento parcial: " + pz.join("; ") : "", no.length ? "No cumplidas / con retraso: " + no.join("; ") : "", fo.length ? "Fotos de cómo quedó: " + fo.join("; ") : ""].filter(Boolean).join(" · ");
        it.hist = (Array.isArray(it.hist) ? it.hist : []).concat([{ t, por: quien === "ct" ? "ct" : quien, nom, tx }]).slice(-100);
        it.editado = t;
        await escribir(H, clave, { items });
        res.status(200).json({ ok: true, rec: it }); return;
      }
      if (b.op === "ct_cmt") {
        const id = idOk(b.id);
        const v = await leer(H, clave);
        const items = ((v && v.items) || []);
        const it = items.find((x) => x.id === id);
        if (!it) { res.status(404).json({ error: "No existe ese reclamo" }); return; }
        if (quien === "ct" && it.ctId !== ct.id) { res.status(403).json({ error: "No es tu reclamo" }); return; }
        if (quien === "dir" && !visibleDir(it)) { res.status(403).json({ error: "Todavía no lo aprobó la jefatura" }); return; }
        const tx = str(b.txt, 2000).trim();
        let est = ESTADOS.includes(b.estado) ? b.estado : "";
        if (quien === "ct") { if (est && est !== "cerrado" && est !== "abierto") est = ""; if (est === "abierto" && it.tipo === "adicional" && it.res && it.res.acc === "des") est = ""; if (est === "abierto" && it.tipo === "presupuesto" && it.res && it.res.acc === "des") est = ""; } // un adicional desestimado queda cerrado: se puede comentar pero no reabrir
        else if (est === "cerrado") est = "";
        if (!tx && !est) { res.status(400).json({ error: "Escribí una respuesta" }); return; }
        if (quien !== "ct" && est === "rechazado" && !tx) { res.status(400).json({ error: "Explicá por qué no corresponde" }); return; }
        const t = Date.now();
        const por = quien === "ct" ? "ct" : quien;
        const nom = quien === "ct" ? ct.nombre : quien === "dir" ? "Dirección" : "Jefatura de obra";
        if (quien !== "ct" && !it.primeraResp) { it.primeraResp = t; it.primeraPor = por; }
        if (it.ped && quien !== "ct" && /^\d{4}-\d{2}-\d{2}$/.test(String(b.llega || ""))) it.rta = { fecha: String(b.llega), trae: str(b.trae, 120).trim(), nota: tx.slice(0, 400), t, por, nom };
        if (est) { it.estado = est; if (est === "resuelto") { it.resuelto = t; it.resueltoPor = por; } if (est === "abierto") { it.resuelto = 0; it.reabierto = (it.reabierto || 0) + 1; } if (est === "cerrado") it.cerradoT = t; }
        it.hist = (Array.isArray(it.hist) ? it.hist : []).concat([{ t, por, nom, tx, estado: est || undefined, fotos: fts(b.fotos) }]).slice(-100);
        it.editado = t;
        await escribir(H, clave, { items });
        if (quien === "ct") { const pl = { title: ct.nombre + " respondió su reclamo", body: String(tx || it.titulo || "").slice(0, 100), tag: "ctc-" + it.id }; await Promise.all([avisarRol(H, "jefe", obra, pl), visibleDir(it) ? avisarRol(H, "dir", obra, pl) : null]); }
        else await avisarRol(H, "ct", obra, { title: (quien === "dir" ? "Dirección" : "La jefatura") + " respondió tu reclamo", body: String(tx || EST_TXT[est] || it.titulo || "").slice(0, 100), tag: "ctr-" + it.id }, it.ctId);
        res.status(200).json({ ok: true, rec: it }); return;
      }
      if (b.op === "ct_nc_resp" || b.op === "ct_nc_set" || b.op === "ct_nc_share") {
        const id = idOk(b.id); const v = await leer(H, clave); const items = (v && v.items) || []; const it = items.find((x) => x.id === id);
        if (!it || it.tipo !== "noconv") { res.status(404).json({ error: "No existe esa constancia" }); return; }
        const t = Date.now(); const H2 = (x) => { it.hist = (Array.isArray(it.hist) ? it.hist : []).concat([x]).slice(-100); it.editado = t; };
        if (b.op === "ct_nc_resp") {
          // NX-01 · 6: Conforme · Conforme con otro tiempo · Observado: SOLO Dirección (la jefatura recibe el aviso y lo ve, sin botones)
          if (quien !== "dir") { res.status(403).json({ error: "Solo la Dirección da la conformidad" }); return; }
          if (!visibleDir(it)) { res.status(403).json({ error: "Todavía no la aprobó la jefatura" }); return; }
          const acc = ["conf", "otro", "obs"].includes(b.acc) ? b.acc : ""; if (!acc) { res.status(400).json({ error: "Elegí una respuesta" }); return; }
          const nom = str(b.nombre, 80).trim(), cmt = str(b.cmt, 1500).trim();
          if (acc !== "obs" && !nom) { res.status(400).json({ error: "Escribí el nombre de quien da la conformidad" }); return; }
          if (acc === "obs" && !cmt) { res.status(400).json({ error: "Explicá qué se observa" }); return; }
          const acep = acc === "otro" ? ncTiempo(b.acep) : null;
          if (acc === "otro" && !acep.n) { res.status(400).json({ error: "Poné el tiempo aceptado" }); return; }
          const porNom = quien === "dir" ? "Dirección" : "Jefatura de obra";
          it.nc = { ...(it.nc || {}), res: { acc, nom: nom || porNom, cmt, t, por: quien, porNom, ...(acep ? { acep } : {}) } };
          if (!it.primeraResp) { it.primeraResp = t; it.primeraPor = quien; }
          if (acc === "obs") it.estado = "gestion"; else { it.estado = "resuelto"; it.resuelto = t; it.resueltoPor = quien; }
          const tt = (x) => (x && x.n ? x.n + (x.u === "h" ? " h" : " días") + " · " + (x.p || 1) + " pers." : "");
          H2({ t, por: quien, nom: nom || porNom, estado: it.estado, tx: (acc === "conf" ? "Conforme" : acc === "otro" ? "Conforme con otro tiempo: " + tt(acep) + " (declarado " + tt(it.nc.real) + ")" : "Observado") + (cmt ? ": " + cmt : "") });
        } else if (b.op === "ct_nc_set") {
          // el contratista corrige y reenvía (por ejemplo después de una observación)
          if (quien !== "ct" || it.ctId !== ct.id) { res.status(403).json({ error: "No es tuya" }); return; }
          if (it.nc && it.nc.res && it.nc.res.acc !== "obs") { res.status(400).json({ error: "Ya tiene conformidad" }); return; }
          const nc = ncLimpio({ ...(it.nc || {}), ...(b.nc || {}) }); const e = ncError(nc); if (e) { res.status(400).json({ error: e }); return; }
          nc.adic = (it.nc || {}).adic; nc.prop = (it.nc || {}).prop; nc.res = null;
          it.nc = nc; it.titulo = "Tarea no convencional · " + nc.tareaNom; it.desc = nc.desc; it.tarea = nc.tareaNom + (nc.ubic ? " · " + nc.ubic : "");
          if (Array.isArray(b.fotos)) it.fotos = fts(b.fotos); if (Array.isArray(b.archivos)) it.archivos = arch(b.archivos);
          it.estado = "abierto"; it.resuelto = 0; it.reabierto = (it.reabierto || 0) + 1;
          const aJefe = enCirc(it) && it.apr.fase === "obs"; if (aJefe) it.apr = { ...it.apr, fase: "jefe", t, reenviado: t };
          H2({ t, por: "ct", nom: ct.nombre, estado: "abierto", tx: "Constancia corregida y reenviada" + (aJefe ? " a la jefatura" : "") + (str(b.txt, 1500).trim() ? ": " + str(b.txt, 1500).trim() : "") });
        } else {
          if (quien !== "dir") { res.status(403).json({ error: "Solo Dirección" }); return; }
          it.nc = { ...(it.nc || {}), prop: !!b.v };
          H2({ t, por: "dir", nom: "Dirección", tx: b.v ? "Compartida con el propietario" : "Dejó de compartirse con el propietario" });
        }
        await escribir(H, clave, { ...(v || {}), items });
        if (b.op === "ct_nc_set") { const pl = { title: ct.nombre + " corrigió su constancia", body: String(it.titulo || "").slice(0, 100), tag: "ctn-" + it.id }; await (enCirc(it) && it.apr.fase !== "dir" ? avisarRol(H, "jefe", obra, pl) : Promise.all([avisarRol(H, "jefe", obra, pl), avisarRol(H, "dir", obra, pl)])); }
        res.status(200).json({ ok: true, rec: it }); return;
      }
      if (b.op === "ct_fotos_add") {
        // el contratista suma fotos a un adicional o a una constancia de tarea no convencional ya enviada (hasta 10 en total)
        if (quien !== "ct") { res.status(403).json({ error: "Solo para contratistas" }); return; }
        const id = idOk(b.id); const v = await leer(H, clave); const items = ((v && v.items) || []); const it = items.find((x) => x.id === id);
        if (!it || it.ctId !== ct.id) { res.status(404).json({ error: "No existe ese aviso" }); return; }
        const nuevas = fts(b.fotos).filter((u) => !(it.fotos || []).includes(u)); const lugar = Math.max(0, 10 - (it.fotos || []).length);
        if (!nuevas.length) { res.status(400).json({ error: lugar ? "No llegó ninguna foto" : "Ya tiene las 10 fotos" }); return; }
        const t = Date.now(); it.fotos = (it.fotos || []).concat(nuevas.slice(0, lugar)); it.editado = t;
        it.hist = (Array.isArray(it.hist) ? it.hist : []).concat([{ t, por: "ct", nom: ct.nombre, tx: "Sumó " + Math.min(nuevas.length, lugar) + (Math.min(nuevas.length, lugar) === 1 ? " foto" : " fotos") }]).slice(-100);
        await escribir(H, clave, { items });
        if (it.tipo === "adicional") await ctAdicSync(H, it);
        { const pl = { title: ct.nombre + " sumó fotos", body: String(it.titulo || "").slice(0, 100), tag: "ctf-" + it.id }; await Promise.all([avisarRol(H, "jefe", obra, pl), visibleDir(it) ? avisarRol(H, "dir", obra, pl) : null]); }
        res.status(200).json({ ok: true, rec: it }); return;
      }
      if (b.op === "ct_escalar") {
        // la jefatura pasa el reclamo del contratista a la Dirección (el estudio no responde); la Dirección o la jefatura lo cierran
        if (quien === "ct") { res.status(403).json({ error: "Solo la jefatura o la Dirección" }); return; }
        const id = idOk(b.id); const v = await leer(H, clave); const items = ((v && v.items) || []); const it = items.find((x) => x.id === id);
        if (!it) { res.status(404).json({ error: "No existe ese reclamo" }); return; }
        const t = Date.now(); const nom = quien === "dir" ? "Dirección" : "Jefatura de obra";
        if (b.cerrar) { if (it.esc) it.esc = { ...it.esc, ok: t, okPor: quien }; it.hist = (Array.isArray(it.hist) ? it.hist : []).concat([{ t, por: quien, nom, tx: "Pedido a la Dirección cerrado (destrabado)" }]).slice(-100); }
        else {
          const m = ["doc", "def", "mat", "otro"].includes(b.m) ? b.m : "otro"; const tx = str(b.txt, 1500).trim(); const por = str(b.por, 60).trim() || nom;
          it.esc = { t, m, txt: tx, por, quien };
          if (!it.primeraResp) { it.primeraResp = t; it.primeraPor = quien; }
          if (it.estado === "abierto") it.estado = "gestion";
          it.hist = (Array.isArray(it.hist) ? it.hist : []).concat([{ t, por: quien, nom: por, tx: "Pasado a la Dirección para destrabar con el estudio" + (tx ? ": " + tx : ""), estado: it.estado }]).slice(-100);
        }
        it.editado = t; await escribir(H, clave, { items });
        { const tt = String(it.titulo || "").slice(0, 100); if (b.cerrar) { if (quien === "dir") await avisarRol(H, "jefe", obra, { title: "La Dirección destrabó un reclamo", body: tt, tag: "esc-" + it.id }); } else await avisarRol(H, "dir", obra, { title: "La jefatura pide ayuda para destrabar", body: tt, tag: "esc-" + it.id }); }
        res.status(200).json({ ok: true, rec: it }); return;
      }
      if (b.op === "ct_enc_set") {
        // personas encargadas (nombre + WhatsApp) a las que la Dirección les asigna reclamos
        if (quien !== "dir") { res.status(403).json({ error: "Solo Dirección" }); return; }
        const enc = (Array.isArray(b.enc) ? b.enc : []).slice(0, 30).map((e) => ({ id: idOk(e.id) || ("e" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)), nombre: str(e.nombre, 60).trim(), tel: String(e.tel || "").replace(/\D/g, "").slice(0, 16) })).filter((e) => e.nombre && e.tel.length >= 10);
        await escribir(H, "ctcods", { ...reg, items: lista, enc });
        res.status(200).json({ ok: true, enc }); return;
      }
      if (b.op === "ct_asignar") {
        // la Dirección asigna el reclamo a hasta 2 encargados (queda registrado; el WhatsApp se manda desde NEXO 2)
        if (quien !== "dir") { res.status(403).json({ error: "Solo Dirección" }); return; }
        const v = await leer(H, clave); const items = ((v && v.items) || []); const it = items.find((x) => x.id === idOk(b.id));
        if (!it) { res.status(404).json({ error: "No existe ese reclamo" }); return; }
        const E = Array.isArray(reg.enc) ? reg.enc : [];
        const asig = (Array.isArray(b.ids) ? b.ids : []).map((i) => E.find((e) => e.id === i)).filter(Boolean).slice(0, 2).map((e) => ({ id: e.id, nombre: e.nombre, tel: e.tel }));
        const t = Date.now();
        it.asig = asig; it.editado = t;
        it.hist = (Array.isArray(it.hist) ? it.hist : []).concat([{ t, por: "dir", nom: "Dirección", tx: asig.length ? "Asignado a " + asig.map((e) => e.nombre).join(" y ") : "Sin encargados asignados", interno: true }]).slice(-100);
        await escribir(H, clave, { items });
        res.status(200).json({ ok: true, rec: it }); return;
      }
      if (b.op === "ct_leer_informe") {
        // lee el Informe Diario / Semanal que manda la jefatura (PDF o foto) y devuelve los pedidos con su gremio
        if (quien !== "ct") { res.status(403).json({ error: "No autorizado" }); return; }
        const key = process.env.ANTHROPIC_API_KEY; if (!key) { res.status(500).json({ error: "Falta la IA en el servidor" }); return; }
        if (!pubOk(b.url)) { res.status(400).json({ error: "Archivo inválido" }); return; }
        const f = await fetch(b.url); if (!f.ok) { res.status(400).json({ error: "No pude abrir el archivo" }); return; }
        const buf = Buffer.from(await f.arrayBuffer()); if (buf.length > 20e6) { res.status(400).json({ error: "El archivo es muy pesado" }); return; }
        const ct0 = (f.headers.get("content-type") || "").toLowerCase(), esPdf = ct0.includes("pdf") || /\.pdf($|\?)/i.test(b.url) || buf.slice(0, 4).toString() === "%PDF";
        const mt = esPdf ? "application/pdf" : (/png/.test(ct0) ? "image/png" : /webp/.test(ct0) ? "image/webp" : "image/jpeg");
        const bloque = esPdf ? { type: "document", source: { type: "base64", media_type: mt, data: buf.toString("base64") } } : { type: "image", source: { type: "base64", media_type: mt, data: buf.toString("base64") } };
        const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
          body: JSON.stringify({ model: "claude-sonnet-5", max_tokens: 8000,
            system: "Leés informes de obra (Informe Diario / Semanal de la jefatura de obra) y devolvés SOLO un JSON válido, sin texto extra ni ```.",
            messages: [{ role: "user", content: [bloque, { type: "text", text: 'Extraé del informe: {"obra":"nombre de la obra (si el informe abarca varias obras, poné: Todas las obras)","semana":"ej: Semana 69. Del 16 al 20 de Noviembre","responsable":"nombre","tareas":[{"n":1,"texto":"texto exacto de la tarea","gremio":"gremio o persona asignada tal como figura (ej: V+V, Cesar)","obra":"obra a la que corresponde esta tarea (por el título o la sección donde está)"}]}. Incluí TODAS las tareas numeradas, en orden, con el texto completo.' + (Array.isArray(b.obras) && b.obras.length ? ' Las obras posibles son: ' + b.obras.slice(0, 40).map((x) => str(x, 80)).join(' | ') + '. En "obra" de cada tarea usá uno de esos nombres tal cual.' : '') + ' Si un dato no está, dejalo vacío.' }] }] }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { res.status(502).json({ error: (d.error && d.error.message) || "La IA no pudo leer el informe" }); return; }
        const txt = ((d.content || []).find((c) => c.type === "text") || {}).text || "";
        let j = null; try { j = JSON.parse(txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1)); } catch {}
        if (!j || !Array.isArray(j.tareas) || !j.tareas.length) { res.status(200).json({ ok: false, error: "No encontré tareas en el informe. Probá con el PDF original o una foto más nítida." }); return; }
        res.status(200).json({ ok: true, inf: { obra: str(j.obra, 120), semana: str(j.semana, 160), responsable: str(j.responsable, 120), tareas: j.tareas.slice(0, 200).map((t, i) => ({ n: num(t.n, 0, 999) || i + 1, texto: str(t.texto, 300), gremio: str(t.gremio, 80), obra: str(t.obra, 120) })).filter((t) => t.texto) } }); return;
      }
      if (b.op === "ct_borr_get" || b.op === "ct_borr_set" || b.op === "ct_borr_del") {
        // auditorías en borrador: se precargan en un equipo y se terminan en la obra desde otro
        if (quien !== "ct") { res.status(403).json({ error: "No autorizado" }); return; }
        const kb = "ctborr_" + (norm(ct.nombre).slice(0, 40) || norm(ct.id));
        const cur = (await leer(H, kb)) || { items: [] }; let L = Array.isArray(cur.items) ? cur.items : [];
        if (b.op === "ct_borr_set") {
          const x = b.borr; const raw = JSON.stringify(x || null);
          if (!x || typeof x !== "object" || !/^b\d{6,16}$/.test(String(x.id || "")) || raw.length > 200000) { res.status(400).json({ error: "Borrador inválido" }); return; }
          const y = JSON.parse(raw); y.t = Date.now(); delete y.enviando; delete y.subiendo;
          L = [...L.filter((z) => z.id !== y.id), y].slice(-20);
          await escribir(H, kb, { items: L });
          res.status(200).json({ ok: true, t: y.t }); return;
        }
        if (b.op === "ct_borr_del") { L = L.filter((z) => z.id !== String(b.id || "")); await escribir(H, kb, { items: L }); }
        res.status(200).json({ ok: true, items: L }); return;
      }
      if (b.op === "ct_vincular") {
        // el contratista suma otra obra con otro código: queda guardado en el servidor para que la vea en la PC, el iPad y el celular
        if (quien !== "ct") { res.status(403).json({ error: "No autorizado" }); return; }
        const nuevo = norm(b.nuevo);
        if (!nuevo || !lista.some((c) => norm(c.cod) === nuevo)) { await pausa(600); res.status(200).json({ ok: false, error: "Código incorrecto" }); return; }
        const mios = conVinc([norm(cr.codigo), ...(Array.isArray(cr.codigos) ? cr.codigos : []).map(norm)].filter(Boolean)).filter((c) => lista.some((x) => norm(x.cod) === c));
        const todos = new Set([...mios, nuevo]);
        const resto = grupos.filter((g) => !g.some((c) => todos.has(c)));
        grupos.filter((g) => g.some((c) => todos.has(c))).forEach((g) => g.forEach((c) => todos.add(c)));
        await escribir(H, "ctcods", { ...reg, items: lista, vinc: [...resto, [...todos]] });
        res.status(200).json({ ok: true }); return;
      }
      if (b.op === "ct_pdf") {
        // el contratista armó el PDF del reclamo / auditoría: queda guardado para que lo vean Dirección y Jefatura
        if (quien !== "ct") { res.status(403).json({ error: "No autorizado" }); return; }
        const u = String(b.url || ""); if (!pubOk(u)) { res.status(400).json({ error: "PDF inválido" }); return; }
        const v = await leer(H, clave); const items = ((v && v.items) || []); const it = items.find((x) => x.id === idOk(b.id));
        if (!it) { res.status(404).json({ error: "No existe" }); return; }
        if (it.ctId !== ct.id) { res.status(403).json({ error: "No es tuyo" }); return; }
        if (b.dir && enCirc(it)) it.pdfDir = u; else { it.pdf = u; it.pdfSM = !!b.sm; } // el PDF con monto (pdfDir) lo ve solo Dirección
        await escribir(H, clave, { items });
        res.status(200).json({ ok: true }); return;
      }
      if (b.op === "ct_mover") {
        // el contratista lo cargó en la obra equivocada: lo pasa a otra de sus obras (mantiene el número)
        if (quien !== "ct") { res.status(403).json({ error: "No autorizado" }); return; }
        const id = idOk(b.id), dest = misCt.find((c) => c.obra === String(b.hacia || ""));
        if (!dest || dest.obra === obra) { res.status(400).json({ error: "Elegí otra de tus obras" }); return; }
        const v = await leer(H, clave); const items = (v && v.items) || [];
        const it = items.find((x) => x.id === id);
        if (!it) { res.status(404).json({ error: "No existe" }); return; }
        if (it.ctId !== ct.id) { res.status(403).json({ error: "No es tuyo" }); return; }
        if (it.ped) { res.status(400).json({ error: "Un pedido enviado no se mueve de obra" }); return; }
        const kd = "ctrec_" + dest.obra, vd = await leer(H, kd); const itemsD = (vd && vd.items) || [];
        const nuevo = { ...it, obra: dest.obra, obraNombre: dest.obraNombre, ctId: dest.id, pdf: undefined, editado: Date.now(), hist: [...(it.hist || []), { t: Date.now(), por: "ct", nom: ct.nombre, tx: "Pasado de " + (ct.obraNombre || obra) + " a " + (dest.obraNombre || dest.obra) }] };
        if (nuevo.aud && Array.isArray(nuevo.aud.items)) nuevo.aud = { ...nuevo.aud, items: nuevo.aud.items.map((z) => (z && z.obra ? { ...z, obra: dest.obra } : z)) };
        await escribir(H, kd, { ...(vd || {}), items: [...itemsD.filter((x) => x.id !== id), nuevo] });
        await escribir(H, clave, { ...(v || {}), items: items.filter((x) => x.id !== id) });
        res.status(200).json({ ok: true, rec: nuevo }); return;
      }
      if (b.op === "ct_del") {
        if (quien !== "ct") { res.status(403).json({ error: "Solo el contratista puede borrar lo que cargó" }); return; }
        const id = idOk(b.id);
        const v = await leer(H, clave);
        const items = ((v && v.items) || []);
        const it = items.find((x) => x.id === id);
        if (!it) { res.status(404).json({ error: "No existe" }); return; }
        if (it.ctId !== ct.id) { res.status(403).json({ error: "No es tuyo" }); return; }
        if (it.ped) { res.status(400).json({ error: "Un pedido enviado no se borra: respalda la fecha en que se pidió" }); return; }
        await escribir(H, clave, { items: items.filter((x) => x.id !== id) });
        res.status(200).json({ ok: true }); return;
      }
      if (b.op === "ct_list_obra") {
        if (quien === "ct") { res.status(403).json({ error: "No autorizado" }); return; }
        const v = await leer(H, clave);
        if (v && v.items && migraCirc(v.items)) await escribir(H, clave, v);
        if (quien === "est") { // el estudio solo ve los pedidos que Jefatura le pasó, sin precios
          res.status(200).json({ ok: true, items: ((v && v.items) || []).filter((x) => x.ped && x.pasa && x.pasa.a === "est").map((x) => ({ ...paraJefe(x), alerta24: undefined })), cts: [] }); return;
        }
        if (quien === "aud" || quien === "prop") {
          const L = ((v && v.items) || []).filter((x) => x.tipo === "noconv" && visibleDir(x) && (quien === "aud" || (x.nc && x.nc.prop)));
          res.status(200).json({ ok: true, items: L.map((x) => { const { ctId, asig, esc, alerta24, ...r } = x; return r; }), cts: [] }); return;
        }
        res.status(200).json({ ok: true, items: ((v && v.items) || []).filter((x) => quien === "dir" ? visibleDir(x) : (x.tipo !== "presupuesto" || x.f7 === true)).map((x) => (quien === "dir" ? paraDir(x) : paraJefe(x))), cts: lista.filter((c) => c.obra === obra).map((c) => (quien === "dir" ? c : { id: c.id, nombre: c.nombre, rubro: c.rubro })) }); return;
      }
      if (b.op === "ct_list_all") {
        if (quien !== "dir") { res.status(403).json({ error: "Solo Dirección" }); return; }
        const ids = Array.from(new Set([...Object.keys(cods.obras || {}), ...lista.map((c) => c.obra)]));
        const out = {};
        await Promise.all(ids.map(async (id) => { const v = await leer(H, "ctrec_" + id); if (v && v.items && v.items.length) {
          // adicionales con certificado que todavía no pasaron a la planilla de Adicionales
          let cambio = migraCirc(v.items) > 0; for (const x of v.items) { if (x.tipo === "adicional" && x.cert && !x.adicId) { x.adicId = await ctAdicSync(H, x); if (x.adicId) cambio = true; } }
          if (cambio) await escribir(H, "ctrec_" + id, { ...v, items: v.items });
          out[id] = v.items.filter(visibleDir).map(paraDir); } }));
        const tk0 = (await leer(H, "mcptok")) || {}; const mcp = {};
        (tk0.items || []).filter((z) => z.rol === "ct").forEach((z) => { const base = lista.find((c) => c.id === z.ctId); if (base) lista.filter((c) => norm(c.cod) === norm(base.cod)).forEach((c) => (mcp[c.id] = { id: z.id, creado: z.creado, ult: z.ult || 0 })); });
        res.status(200).json({ ok: true, obras: out, cts: lista, jw: reg.jw || {}, enc: reg.enc || [], mcp }); return;
      }
      if (b.op === "ct_cod_edit") {
        // Dirección corrige el nombre de la empresa y el rubro de un contratista
        if (quien !== "dir") { res.status(403).json({ error: "Solo Dirección" }); return; }
        const x = lista.find((c) => c.id === idOk(b.id));
        if (!x) { res.status(404).json({ error: "No existe" }); return; }
        const nombre = str(b.nombre, 80).trim(), rubro = str(b.rubro, 60).trim();
        if (!nombre) { res.status(400).json({ error: "Poné el nombre de la empresa" }); return; }
        const viejo = x.nombre;
        lista.forEach((c) => { if (c === x || (b.todas && norm(c.cod) === norm(x.cod)) || (b.todas && viejo && c.nombre === viejo)) { c.nombre = nombre; if (c === x || b.rubroTodas) c.rubro = rubro; } });
        await escribir(H, "ctcods", { ...reg, items: lista });
        res.status(200).json({ ok: true, cts: lista }); return;
      }
      if (b.op === "ct_jw_set") {
        // WhatsApp de la jefatura de cada obra: los contratistas le mandan el PDF del reclamo a ese número
        if (quien !== "dir") { res.status(403).json({ error: "Solo Dirección" }); return; }
        const tel = String(b.tel || "").replace(/\D/g, "").slice(0, 16);
        const jw = { ...(reg.jw || {}) }; if (tel) jw[obra] = tel; else delete jw[obra];
        await escribir(H, "ctcods", { ...reg, items: lista, jw });
        res.status(200).json({ ok: true, jw }); return;
      }
      if (b.op === "ct_cod_save") {
        if (quien !== "dir") { res.status(403).json({ error: "Solo Dirección" }); return; }
        // sumarle esta obra a un contratista que ya tiene código (mismo código para todas sus obras)
        if (b.cod) {
          const base = lista.find((c) => norm(c.cod) === norm(b.cod));
          if (!base) { res.status(400).json({ error: "No existe ese contratista" }); return; }
          if (lista.some((c) => c.obra === obra && (norm(c.cod) === norm(b.cod) || nomN(c.nombre) === nomN(base.nombre)))) { res.status(400).json({ error: "Ya tiene acceso a esa obra" }); return; }
          const x = { id: "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 4), obra, obraNombre: str(b.obraNombre, 120), nombre: base.nombre, rubro: str(b.rubro, 60).trim() || base.rubro, cod: base.cod, creado: Date.now() };
          lista.push(x);
          await escribir(H, "ctcods", { ...reg, items: lista });
          res.status(200).json({ ok: true, ct: x }); return;
        }
        const nombre = str(b.nombre, 80).trim(), rubro = str(b.rubro, 60).trim();
        if (!nombre) { res.status(400).json({ error: "Poné el nombre del contratista" }); return; }
        // pedido Nico 29/12 · punto 4: un contratista aparece una sola vez por obra y usa un solo código (nombres sin mayúsculas, tildes ni espacios)
        if (lista.some((c) => c.obra === obra && nomN(c.nombre) === nomN(nombre))) { res.status(400).json({ error: "Ya tiene acceso a esa obra" }); return; }
        const yaCt = lista.filter((c) => nomN(c.nombre) === nomN(nombre)).sort((a, z) => (a.creado || 0) - (z.creado || 0))[0];
        if (yaCt) {
          const x = { id: "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 4), obra, obraNombre: str(b.obraNombre, 120), nombre: yaCt.nombre, rubro: rubro || yaCt.rubro, cod: yaCt.cod, creado: Date.now() };
          lista.push(x);
          await escribir(H, "ctcods", { ...reg, items: lista });
          res.status(200).json({ ok: true, ct: x, usoCodigoExistente: true }); return;
        }
        const usados = new Set([norm(dirVigente(cods)), ...lista.map((c) => norm(c.cod))]);
        Object.values(cods.obras || {}).forEach((o) => ["clave", "j", "a", "e"].forEach((f) => { if (norm(o[f])) usados.add(norm(o[f])); }));
        const AL = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let cod = "";
        for (let k = 0; k < 50; k++) { cod = "CT-" + Array.from({ length: 5 }, () => AL[Math.floor(Math.random() * AL.length)]).join(""); if (!usados.has(norm(cod))) break; }
        const x = { id: "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 4), obra, obraNombre: str(b.obraNombre, 120), nombre, rubro, cod, creado: Date.now() };
        lista.push(x);
        await escribir(H, "ctcods", { ...reg, items: lista });
        res.status(200).json({ ok: true, ct: x }); return;
      }
      if (b.op === "ct_unificar") {
        // PED-10 · un solo código por contratista: el principal es el código MÁS ANTIGUO (pedido Nico 29/12); los otros siguen entrando como alias (vinc).
        // Una sola fila por contratista y obra: la sobrante se quita de la lista de accesos y sus pedidos pasan a la fila que queda (no se pierde ningún dato). Antes de aplicar se guarda una copia.
        if (quien !== "dir") { res.status(403).json({ error: "Solo Dirección" }); return; }
        const por = {}; lista.forEach((c) => { const k = nomN(c.nombre); if (k) (por[k] = por[k] || []).push(c); });
        const plan = [];
        Object.values(por).forEach((g) => {
          const cods = [...new Set(g.map((c) => norm(c.cod)).filter(Boolean))];
          const prim = {}; g.forEach((c) => { const k = norm(c.cod); prim[k] = Math.min(prim[k] || Infinity, c.creado || Infinity); });
          const princ = cods.slice().sort((a, z) => prim[a] - prim[z])[0];
          const real = (g.find((c) => norm(c.cod) === princ) || g[0]).cod;
          const sobran = []; const vistoObra = {};
          g.slice().sort((a, z) => (a.creado || 0) - (z.creado || 0)).forEach((c) => { if (vistoObra[c.obra]) sobran.push({ sobra: c, queda: vistoObra[c.obra] }); else vistoObra[c.obra] = c; });
          if (cods.length < 2 && !sobran.length) return;
          plan.push({ nombre: g[0].nombre, principal: real, alias: g.map((c) => c.cod).filter((c) => norm(c) !== princ), obras: Object.keys(vistoObra).length, filasRepetidas: sobran.length, cods, princ, g, sobran });
        });
        const resumen = plan.map((p) => ({ nombre: p.nombre, principal: p.principal, alias: [...new Set(p.alias)], obras: p.obras, filasRepetidas: p.filasRepetidas }));
        if (b.solo || !plan.length) { res.status(200).json({ ok: true, aplicado: false, plan: resumen }); return; }
        const sello = new Date().toISOString().replace(/[^0-9]/g, "").slice(0, 14);
        await escribir(H, "bk_ctcods_" + sello, { ...reg, copiaDe: "ctcods", cuando: Date.now() });
        let vinc = grupos.slice(); const quitar = new Set();
        for (const p of plan) {
          const set = new Set(p.cods);
          p.g.forEach((c) => { c.cod = p.principal; });
          vinc = vinc.filter((gr) => !gr.some((c) => set.has(c)));
          vinc.push([...set]);
          const porObra = {};
          p.sobran.forEach((x) => { quitar.add(x.sobra.id); (porObra[x.sobra.obra] = porObra[x.sobra.obra] || {})[x.sobra.id] = x.queda.id; });
          for (const ob of Object.keys(porObra)) {
            if (!/^[A-Za-z0-9_-]{1,40}$/.test(ob)) continue;
            const rc = await leer(H, "ctrec_" + ob);
            if (rc && Array.isArray(rc.items) && rc.items.some((x) => porObra[ob][x.ctId])) {
              await escribir(H, "bk_ctrec_" + ob + "_" + sello, rc);
              rc.items.forEach((x) => { if (porObra[ob][x.ctId]) x.ctId = porObra[ob][x.ctId]; });
              await escribir(H, "ctrec_" + ob, rc);
            }
          }
        }
        const nuevaLista = lista.filter((c) => !quitar.has(c.id));
        await escribir(H, "ctcods", { ...reg, items: nuevaLista, vinc });
        res.status(200).json({ ok: true, aplicado: true, cts: nuevaLista, plan: resumen, copia: "bk_ctcods_" + sello }); return;
      }
      if (b.op === "ct_cod_cambiar") {
        // PED-10 · «⋯ Cambiar código»: código nuevo para el contratista en todas sus obras; el anterior (y sus alias) deja de servir
        if (quien !== "dir") { res.status(403).json({ error: "Solo Dirección" }); return; }
        const x = lista.find((c) => c.id === idOk(b.id));
        if (!x) { res.status(404).json({ error: "No existe" }); return; }
        const k = nomN(x.nombre), viejo = norm(x.cod);
        const grupo = lista.filter((c) => norm(c.cod) === viejo || (k && nomN(c.nombre) === k));
        const viejos = new Set(grupo.map((c) => norm(c.cod)));
        const usados = new Set([norm(dirVigente(cods)), ...lista.map((c) => norm(c.cod))]);
        Object.values(cods.obras || {}).forEach((o) => ["clave", "j", "a", "e"].forEach((f) => { if (norm(o[f])) usados.add(norm(o[f])); }));
        const AL = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let cod = "";
        for (let i = 0; i < 50; i++) { cod = "CT-" + Array.from({ length: 5 }, () => AL[Math.floor(Math.random() * AL.length)]).join(""); if (!usados.has(norm(cod))) break; }
        grupo.forEach((c) => { c.cod = cod; });
        const vinc = grupos.filter((gr) => !gr.some((c) => viejos.has(c)));
        await escribir(H, "ctcods", { ...reg, items: lista, vinc });
        res.status(200).json({ ok: true, cod, cts: lista }); return;
      }
      if (b.op === "ct_cod_del") {
        if (quien !== "dir") { res.status(403).json({ error: "Solo Dirección" }); return; }
        await escribir(H, "ctcods", { ...reg, items: lista.filter((c) => c.id !== idOk(b.id)) });
        res.status(200).json({ ok: true }); return;
      }
      res.status(400).json({ error: "Operación desconocida" }); return;
    }

    // ===== Gestión de obra (interna, solo Dirección): registros de retrasos con causa, fotos y perjuicio =====
    if (typeof b.op === "string" && b.op.startsWith("ges_")) {
      const obra = String(b.obra || "");
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(obra)) { res.status(400).json({ error: "Obra inválida" }); return; }
      const cr = b.cred || {};
      if (!(cr.rol === "dir" && dirOk(cr.codigo))) { await pausa(600); res.status(403).json({ error: "Volvé a ingresar tu código de Dirección." }); return; }
      const clave = "gestion_" + obra;
      if (b.op === "ges_list") {
        const v = await leer(H, clave);
        res.status(200).json({ items: (v && v.items) || [] });
        return;
      }
      if (b.op === "ges_del") {
        const v = await leer(H, clave);
        await escribir(H, clave, { items: ((v && v.items) || []).filter((x) => x.id !== b.id) });
        res.status(200).json({ ok: true });
        return;
      }
      if (b.op === "ges_save") {
        const q = b.registro || {};
        const id = String(q.id || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
        if (!id) { res.status(400).json({ error: "Registro inválido" }); return; }
        const str = (x, n) => String(x == null ? "" : x).slice(0, n);
        const num = (x, lo, hi) => Math.min(hi, Math.max(lo, Number(x) || 0));
        const fts = (arr) => (Array.isArray(arr) ? arr : [])
          .filter((f) => f && typeof f.u === "string" && (f.u.startsWith(NEW_PUB) || f.u.startsWith(OLD_PUB)))
          .map((f) => ({ u: f.u, f: num(f.f, 0, 4e12) })).slice(0, 40);
        const r = {
          id, titulo: str(q.titulo, 200), tid: str(q.tid, 60), tarea: str(q.tarea, 200), etapa: str(q.etapa, 120),
          resp: str(q.resp, 120), personal: str(q.personal, 400),
          posible: num(q.posible, 0, 4e12), inicio: num(q.inicio, 0, 4e12), fin: num(q.fin, 0, 4e12),
          estDias: num(q.estDias, 0, 2000), realDias: num(q.realDias, 0, 2000), arranqueDias: num(q.arranqueDias, 0, 2000),
          causas: (Array.isArray(q.causas) ? q.causas : []).slice(0, 10).map((c) => str(c, 120)), causaTxt: str(q.causaTxt, 500),
          evitable: !!q.evitable, imputable: str(q.imputable, 120), detenida: str(q.detenida, 300), certAfecta: str(q.certAfecta, 300),
          personas: num(q.personas, 0, 500), valor: num(q.valor, 0, 1e9), nota: str(q.nota, 2000),
          tipo: q.tipo === "hecho" ? "hecho" : "retraso", desc: str(q.desc, 3000), fecha: num(q.fecha, 0, 4e12), costo: num(q.costo, 0, 1e12),
          fotosIni: fts(q.fotosIni), fotosFin: fts(q.fotosFin), creado: num(q.creado, 0, 4e12) || Date.now(), editado: Date.now(),
        };
        const v = await leer(H, clave);
        // 49-1b: un envío que esperó en la cola (chk) trae `base` = el editado que el aparato vio; si el servidor ya tiene algo más nuevo, no se pisa
        { const ex = ((v && v.items) || []).find((x) => x.id === id); if (b.chk && Number(b.base) > 0 && ex && Number(ex.editado) > Number(b.base)) { res.status(409).json({ ok: false, error: "viejo", msg: "El servidor ya tiene una copia más nueva. Revisala antes de volver a subir este cambio." }); return; } }
        const items = ((v && v.items) || []).filter((x) => x.id !== id);
        items.push(r);
        await escribir(H, clave, { items: items.slice(-300) });
        res.status(200).json({ ok: true, registro: r });
        return;
      }
      res.status(400).json({ error: "Operación desconocida" });
      return;
    }

    // ===== resumen de tarjetas abiertas (lo publica NEXO 2 para la app interna de seguimiento; solo se lee desde allá) =====
    if (typeof b.op === "string" && b.op.startsWith("aud_") && b.op !== "aud_fotos_save") {
      const obra = String(b.obra || "");
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(obra)) { res.status(400).json({ error: "Obra inválida" }); return; }
      const clave = "audreg_" + obra, claveT = "audtrash_" + obra;
      const DIAS30 = 30 * 864e5;
      const limpiarPapelera = async (tv) => { const t = ((tv && tv.items) || []); const vivos = t.filter((x) => Date.now() - (x.delAt || 0) < DIAS30); if (vivos.length !== t.length) await escribir(H, claveT, { items: vivos }); return vivos; };
      if (b.op === "aud_list" && !(await puertaCred(cods, b.cred, obra, b.op, res, ["dir", "jefe", "aud", "est"]))) return;
      if (b.op === "aud_list") { const [v, tv] = await Promise.all([leer(H, clave), leer(H, claveT)]); const tr = await limpiarPapelera(tv); res.status(200).json({ ok: true, items: (v && v.items) || [], trash: tr.map((x) => ({ id: x.id, tipo: x.tipo, num: x.num, fecha: x.fecha, delAt: x.delAt, delBy: x.delBy })) }); return; }
      const cr = b.cred || {};
      const quien = cr.rol === "dir" && dirOk(cr.codigo) ? "dir" : cr.rol === "aud" && norm(cr.codigo) && norm((cods.obras[obra] || {}).a) === norm(cr.codigo) ? "aud" : "";
      if (!quien) { await pausa(600); res.status(403).json({ error: "Volvé a ingresar tu código para guardar el acta." }); return; }
      const S = (x, n) => String(x == null ? "" : x).slice(0, n);
      const subirB64 = async (dataUrl, pref) => {
        const m = /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,(.+)$/.exec(String(dataUrl || ""));
        if (!m || m[2].length > 4_000_000) return "";
        const ext = m[1] === "image/jpeg" ? "jpg" : m[1] === "application/pdf" ? "pdf" : m[1].split("/")[1];
        const path = `${obra}/${pref}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const subir = () => fetch(`${URL_BASE}/storage/v1/object/nexo2-fotos/${path}`, { method: "POST", headers: { apikey: sk, Authorization: "Bearer " + sk, "Content-Type": m[1], "x-upsert": "true" }, body: Buffer.from(m[2], "base64") });
        let r = await subir();
        if (!r.ok) { await fetch(`${URL_BASE}/storage/v1/bucket`, { method: "POST", headers: H, body: JSON.stringify({ id: "nexo2-fotos", name: "nexo2-fotos", public: true }) }); r = await subir(); }
        return r.ok ? `${NEW_PUB}${path}` : "";
      };
      if (b.op === "aud_up_url") {
        // URL firmada de subida directa al almacenamiento (evita el límite de 4,5 MB del pedido)
        const nm = S(b.name, 120), sz = Number(b.size) || 0;
        if (sz <= 0 || sz > 40e6) { res.status(400).json({ error: "El archivo debe pesar entre 1 byte y 40 MB" }); return; }
        const ext = ((/\.([A-Za-z0-9]{1,5})$/.exec(nm) || [])[1] || "bin").toLowerCase();
        const path = `${obra}/${S(b.pref, 8).replace(/[^a-z]/g, "") || "adj"}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const firmar = () => fetch(`${URL_BASE}/storage/v1/object/upload/sign/nexo2-fotos/${path}`, { method: "POST", headers: H, body: "{}" });
        let r = await firmar();
        if (!r.ok) { await fetch(`${URL_BASE}/storage/v1/bucket`, { method: "POST", headers: H, body: JSON.stringify({ id: "nexo2-fotos", name: "nexo2-fotos", public: true }) }); r = await firmar(); }
        if (!r.ok) { res.status(502).json({ error: "No se pudo preparar la subida" }); return; }
        const j = await r.json(); const rel = String(j.url || "");
        const up = rel.startsWith("http") ? rel : rel ? `${URL_BASE}/storage/v1${rel.startsWith("/") ? "" : "/"}${rel}` : j.token ? `${URL_BASE}/storage/v1/object/upload/sign/nexo2-fotos/${path}?token=${j.token}` : "";
        if (!up) { res.status(502).json({ error: "No se pudo preparar la subida" }); return; }
        res.status(200).json({ ok: true, up, pub: NEW_PUB + path }); return;
      }
      if (b.op === "aud_foto") { const u = await subirB64(b.data, S(b.pref, 8).replace(/[^a-z]/g, "") || "aud"); if (!u) { res.status(400).json({ error: "No se pudo subir el archivo" }); return; } res.status(200).json({ ok: true, url: u }); return; }
      if (b.op === "aud_save") {
        const q = b.rec || {}; const D = q.data || {};
        const id = String(q.id || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 30);
        if (!id || !["sup", "rev", "cert"].includes(q.tipo)) { res.status(400).json({ error: "Acta inválida" }); return; }
        const pub = (u) => String(u || "").startsWith(NEW_PUB) ? String(u).slice(0, 600) : "";
        const fotos = []; for (const u of (Array.isArray(D.fotos) ? D.fotos : []).slice(0, 40)) { const s = String(u || ""); const r = s.startsWith(NEW_PUB) ? s : await subirB64(s, "aud"); if (!r) { res.status(400).json({ error: "Una foto no está subida: reintentá la subida antes de guardar" }); return; } fotos.push(r); }
        const adjuntos = []; for (const x of (Array.isArray(D.adjuntos) ? D.adjuntos : []).slice(0, 30)) { let u = pub(x && x.u); if (!u && x && x.data) u = await subirB64(x.data, "adj"); if (!u) { res.status(400).json({ error: "Un archivo adjunto no está subido: reintentá la subida antes de guardar" }); return; } adjuntos.push({ u, n: S(x && x.n, 120), t: S(x && x.t, 60), d: S(x && x.d, 300) }); }
        // pedido #30 · punto 4: un resultado, una reseña y adjuntos por plano revisado
        const docsAud = []; for (const x of (Array.isArray(D.docs) ? D.docs : []).slice(0, 30)) { const adj = []; for (const y of (Array.isArray(x && x.adj) ? x.adj : []).slice(0, 10)) { let u = pub(y && y.u); if (!u && y && y.data) u = await subirB64(y.data, "adj"); if (!u) { res.status(400).json({ error: "Un adjunto de un plano no está subido: reintentá la subida antes de guardar" }); return; } adj.push({ u, n: S(y && y.n, 120), t: S(y && y.t, 60) }); } const rr = S(x && x.res, 40); docsAud.push({ nombre: S(x.nombre, 200), rev: S(x.rev, 20), doc: S(x.doc, 40), res: ["Conforme", "Conforme con observaciones", "No conforme"].includes(rr) ? rr : "", tx: S(x.tx, 1500), adj }); }
        let firma = null; const Fm = D.firma;
        if (Fm && typeof Fm === "object") {
          let fu = pub(Fm.png); if (!fu && Fm.data) fu = await subirB64(Fm.data, "firma");
          let pts = 0; const strokes = (Array.isArray(Fm.strokes) ? Fm.strokes : []).slice(0, 60).map((s) => (Array.isArray(s) ? s : []).slice(0, 800).map((p) => [Math.round(Number(p && p[0]) || 0), Math.round(Number(p && p[1]) || 0)])).filter((s) => (pts += s.length) < 4000);
          firma = { png: fu, strokes, w: Math.min(2000, Number(Fm.w) || 0), h: Math.min(2000, Number(Fm.h) || 0), at: Math.min(4e12, Number(Fm.at) || Date.now()), nombre: S(Fm.nombre, 200) };
        }
        const v = await leer(H, clave); const prev = ((v && v.items) || []).find((x) => x.id === id);
        let numFinal = S(prev ? prev.num : q.num, 30);
        if (!prev) { const pre = numFinal.replace(/\d+$/, ""); if (numFinal && ((v && v.items) || []).some((x) => x.num === numFinal && x.id !== id)) { const mx = ((v && v.items) || []).reduce((m, x) => (String(x.num).startsWith(pre) ? Math.max(m, parseInt(String(x.num).split("-").pop(), 10) || 0) : m), 0); numFinal = pre + String(mx + 1).padStart(3, "0"); } }
        const rec = { id, tipo: q.tipo, num: numFinal, fecha: Math.min(4e12, Math.max(0, Number(q.fecha) || 0)), resultado: S(q.resultado, 40), editado: Date.now(), por: prev ? prev.por : quien, ver: prev ? (prev.ver || 1) + 1 : 1,
          hist: prev ? [...(prev.hist || []), { ver: prev.ver || 1, editado: prev.editado || 0, fecha: prev.fecha, resultado: prev.resultado, data: prev.data }].slice(-12) : [], log: prev ? prev.log || [] : [],
          data: { periodo: S(D.periodo, 200), presentes: S(D.presentes, 200), resultado: S(D.resultado, 40), conclusion: S(D.conclusion, 1500), responsable: S(D.responsable, 200), etapa: S(D.etapa, 160), plano: S(D.plano, 80), rev: S(D.rev, 20), directiva: S(D.directiva, 1500), ejecutado: S(D.ejecutado, 80), certId: S(D.certId, 40), supId: S(D.supId, 40),
            obs: (Array.isArray(D.obs) ? D.obs : []).slice(0, 40).map((x) => ({ desc: S(x.desc, 1200), sol: S(x.sol, 1200), sector: S(x.sector, 100), crit: S(x.crit, 20) })),
            interf: (Array.isArray(D.interf) ? D.interf : []).slice(0, 20).map((x) => S(x, 600)),
            docs: docsAud, fotos, adjuntos, firma } };
        const items = ((v && v.items) || []).filter((x) => x.id !== id); items.push(rec);
        await escribir(H, clave, { items: items.slice(-400) });
        res.status(200).json({ ok: true, rec }); return;
      }
      if (b.op === "aud_pdf") {
        const id = String(b.id || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 30), u = String(b.url || "");
        if (!id || !u.startsWith(NEW_PUB)) { res.status(400).json({ error: "PDF inválido" }); return; }
        const v = await leer(H, clave); const items = (v && v.items) || []; const it = items.find((x) => x.id === id);
        if (!it) { res.status(404).json({ error: "Acta inexistente" }); return; }
        it.pdf = u.slice(0, 600); it.pdfVer = it.ver || 1;
        await escribir(H, clave, { items });
        res.status(200).json({ ok: true }); return;
      }
      if (b.op === "aud_del") {
        const id = String(b.id || ""); const [v, tv] = await Promise.all([leer(H, clave), leer(H, claveT)]);
        const rec = ((v && v.items) || []).find((x) => x.id === id);
        if (!rec) { res.status(200).json({ ok: true }); return; }
        const tr = await limpiarPapelera(tv);
        tr.push({ ...rec, delAt: Date.now(), delBy: S(b.quien || (quien === "dir" ? "Dirección" : "Auditoría"), 60), log: [...(rec.log || []), { t: Date.now(), a: "eliminó", q: S(b.quien || quien, 60) }] });
        await escribir(H, claveT, { items: tr.slice(-200) });
        await escribir(H, clave, { items: ((v && v.items) || []).filter((x) => x.id !== id) });
        res.status(200).json({ ok: true }); return;
      }
      if (b.op === "aud_trash") { const tr = await limpiarPapelera(await leer(H, claveT)); res.status(200).json({ ok: true, items: tr }); return; }
      if (b.op === "aud_restore") {
        const id = String(b.id || ""); const [v, tv] = await Promise.all([leer(H, clave), leer(H, claveT)]);
        const tr = await limpiarPapelera(tv); const rec = tr.find((x) => x.id === id);
        if (!rec) { res.status(404).json({ error: "No está en la papelera (pasaron más de 30 días)." }); return; }
        const { delAt, delBy, ...limpio } = rec; limpio.log = [...(rec.log || []), { t: Date.now(), a: "restauró", q: S(b.quien || quien, 60) }];
        const items = ((v && v.items) || []).filter((x) => x.id !== id); items.push(limpio);
        await escribir(H, clave, { items: items.slice(-400) });
        await escribir(H, claveT, { items: tr.filter((x) => x.id !== id) });
        res.status(200).json({ ok: true, rec: limpio }); return;
      }
    }
    if (b.op === "aud_fotos_save") {
      const obra = String(b.obra || "");
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(obra)) { res.status(400).json({ error: "Obra inválida" }); return; }
      const cr = b.cred || {};
      if (!(cr.rol === "dir" && dirOk(cr.codigo))) { await pausa(600); res.status(403).json({ error: "Volvé a ingresar tu código de Dirección." }); return; }
      const m = {}; let tot = 0;
      for (const [id, arr] of Object.entries(b.fotos && typeof b.fotos === "object" ? b.fotos : {}).slice(0, 12)) {
        if (!/^[A-Za-z0-9_-]{1,20}$/.test(id) || !Array.isArray(arr)) continue;
        m[id] = arr.filter((u) => /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(String(u)) && String(u).length < 150000).slice(0, 4).filter((u) => (tot += String(u).length) < 3000000).map(String);
      }
      await escribir(H, "audfot_" + obra, { t: Date.now(), fotos: m });
      res.status(200).json({ ok: true }); return;
    }
    // ===== 9.3 · cronograma armado en la nube (fuente única de fechas y avance) =====
    if (b.op === "crono_get") {
      const ids = (Array.isArray(b.obras) ? b.obras : []).map(String).filter((x) => /^[A-Za-z0-9_-]{1,40}$/.test(x)).slice(0, 40);
      const out = {};
      const idsOk = await filtrarObras(cods, b.cred, ids, b.op, res); if (!idsOk) return;
      await Promise.all(idsOk.map(async (id) => { const v = await leer(H, "crono_" + id); if (v) out[id] = v; }));
      res.status(200).json({ ok: true, crono: out }); return;
    }
    if (b.op === "crono_save") {
      const obra = String(b.obra || "");
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(obra)) { res.status(400).json({ error: "Obra inválida" }); return; }
      const cr = b.cred || {};
      const ok = (cr.rol === "dir" && dirOk(cr.codigo)) || (cr.rol === "jefe" && norm(cr.codigo) && norm(((cods.obras || {})[obra] || {}).j) === norm(cr.codigo));
      if (!ok) { await pausa(600); res.status(403).json({ error: "Solo Dirección o la jefatura de la obra" }); return; }
      const str = (x, n) => String(x == null ? "" : x).slice(0, n), num = (x) => (x == null || x === "" ? null : Math.min(4e12, Math.max(-4e12, Number(x) || 0)));
      const tareas = (Array.isArray(b.tareas) ? b.tareas : []).slice(0, 800).map((t) => ({ id: str(t.id, 60), n: str(t.n, 140), s: num(t.s), e: num(t.e), bs: num(t.bs), be: num(t.be), ri: num(t.ri), rf: num(t.rf), av: num(t.av) }));
      const prev = await leer(H, "crono_" + obra);
      const build = str(b.build, 20);
      if (prev && prev.build && build && prev.build > build) { res.status(409).json({ error: "Hay una versión más nueva de la app", build: prev.build }); return; }
      const val = { t: Date.now(), build, por: cr.rol === "dir" ? "dir" : "jefe", n: tareas.length, tareas };
      await escribir(H, "crono_" + obra, val);
      res.status(200).json({ ok: true, t: val.t }); return;
    }
    // ===== pedido #34 etapa 2 · visitas de Auditoría publicadas (vis_<obra>): una sola lista para todos los paneles =====
    // vis_get: lectura abierta como crono_get (solo fechas y motivos). vis_save: Dirección o Jefatura de esa obra.
    // Sin `reemplazar`, solo guarda si todavía no hay nada publicado (no pisa lo existente: FIX-01).
    if (b.op === "vis_get") {
      const ids = (Array.isArray(b.obras) ? b.obras : []).map(String).filter((x) => /^[A-Za-z0-9_-]{1,40}$/.test(x)).slice(0, 40);
      const out = {};
      const idsOk = await filtrarObras(cods, b.cred, ids, b.op, res); if (!idsOk) return;
      await Promise.all(idsOk.map(async (id) => { const v = await leer(H, "vis_" + id); if (v && Array.isArray(v.visitas)) out[id] = v; }));
      res.status(200).json({ ok: true, vis: out }); return;
    }
    if (b.op === "vis_save") {
      const obra = String(b.obra || "");
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(obra)) { res.status(400).json({ error: "Obra inválida" }); return; }
      const cr = b.cred || {};
      const esDir = cr.rol === "dir" && dirOk(cr.codigo);
      const esJefe = cr.rol === "jefe" && norm(cr.codigo) && norm(((cods.obras || {})[obra] || {}).j) === norm(cr.codigo);
      const esAud = cr.rol === "aud" && norm(cr.codigo) && norm(((cods.obras || {})[obra] || {}).a) === norm(cr.codigo);
      // Auditoría de esa obra: solo puede mover o agregar UNA visita (b.mover / b.agregar); nunca publicar ni reemplazar la lista entera
      const cambio = b.mover || b.agregar;
      if (!(esDir || esJefe || (esAud && cambio)) || (esJefe && b.agregar)) { await pausa(600); res.status(403).json({ error: esJefe ? "La jefatura solo puede mover una visita" : "Solo Dirección, la jefatura o la auditoría de la obra" }); return; }
      const prev = await leer(H, "vis_" + obra);
      const limpia = (arr) => {
        const seen = new Set();
        return (Array.isArray(arr) ? arr : []).slice(0, 200).map((v) => {
          const f = Number(v && v.fecha), tipo = ["sup", "prev", "hito", "cert"].includes(v && v.tipo) ? v.tipo : "";
          const id = String((v && v.id) || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
          if (!id || !tipo || !(f > 9e11 && f < 4.2e12) || seen.has(id)) return null;
          seen.add(id);
          const o = { id, fecha: Math.round(f), tipo, motivo: String((v && v.motivo) || "").slice(0, 120) };
          const og = Number(v && v.orig); if (og > 9e11 && og < 4.2e12) o.orig = Math.round(og);
          if (["dir", "jefe", "aud"].includes(v && v.por)) o.por = v.por;
          return o;
        }).filter(Boolean).sort((x, y) => x.fecha - y.fecha);
      };
      if (cambio) {
        // mover/agregar UNA visita sobre la lista publicada; nunca borra las demás. Auditoría SÍ puede mover/agregar (lo pidió Nico).
        // Sin lista publicada: Auditoría no puede inventarla (se ignora b.visitas y no se publica nada: {ok:false,sinlista:true});
        // Dirección/Jefatura la siembran con la del aparato con escribirSiNo y, si otro publicó antes, se relee y se aplica sobre esa.
        // Limitación aceptada: leer-modificar-escribir sin candado; dos cambios simultáneos sobre una lista ya publicada, gana el último.
        const quien = esDir ? "dir" : esJefe ? "jefe" : "aud";
        const ahora = Date.now();
        for (let intento = 0; intento < 2; intento++) {
          const pv = intento ? await leer(H, "vis_" + obra) : prev;
          const hay = !!(pv && Array.isArray(pv.visitas));
          if (!hay && esAud) { res.status(200).json({ ok: false, sinlista: true }); return; }
          let lista = hay ? limpia(pv.visitas) : limpia(b.visitas);
          if (b.mover) {
            const id = String(b.mover.id || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40), f = Number(b.mover.fecha);
            if (!(f > 9e11 && f < 4.2e12) || f < ahora - 2 * 864e5) { res.status(400).json({ error: "Fecha inválida" }); return; }
            const v = lista.find((x) => x.id === id);
            if (!v) { res.status(404).json({ error: "No está esa visita" }); return; }
            if (!v.orig) v.orig = v.fecha;
            v.fecha = Math.round(f); v.por = quien;
          } else {
            const f = Number(b.agregar.fecha), tipo = ["sup", "prev", "hito", "cert"].includes(b.agregar.tipo) ? b.agregar.tipo : "sup";
            if (!(f > 9e11 && f < 4.2e12) || f < ahora - 2 * 864e5) { res.status(400).json({ error: "Fecha inválida" }); return; }
            if (lista.length >= 200) { res.status(400).json({ error: "Demasiadas visitas" }); return; }
            let id = String(b.agregar.id || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) || "add-" + ahora.toString(36);
            if (lista.some((x) => x.id === id)) { res.status(200).json({ ok: true, ya: true, t: (pv || {}).t, visitas: lista }); return; }
            lista.push({ id, fecha: Math.round(f), tipo, motivo: String(b.agregar.motivo || "Visita de Auditoría").slice(0, 120), por: quien });
          }
          lista = limpia(lista);
          const val2 = { t: ahora, por: quien, visitas: lista };
          if (hay) await escribir(H, "vis_" + obra, val2);
          else if (!(await escribirSiNo(H, "vis_" + obra, val2))) continue; // otro publicó justo antes: releer y aplicar sobre su lista
          res.status(200).json({ ok: true, t: val2.t, visitas: lista }); return;
        }
        res.status(409).json({ error: "Se publicó otra lista a la vez, probá de nuevo" }); return;
      }
      if (prev && Array.isArray(prev.visitas) && !b.reemplazar) { res.status(200).json({ ok: true, ya: true, t: prev.t, visitas: prev.visitas }); return; }
      const seen = new Set();
      const visitas = (Array.isArray(b.visitas) ? b.visitas : []).slice(0, 200).map((v) => {
        const f = Number(v && v.fecha), tipo = ["sup", "prev", "hito", "cert"].includes(v && v.tipo) ? v.tipo : "";
        const id = String((v && v.id) || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
        if (!id || !tipo || !(f > 9e11 && f < 4.2e12) || seen.has(id)) return null;
        seen.add(id);
        return { id, fecha: Math.round(f), tipo, motivo: String((v && v.motivo) || "").slice(0, 120) };
      }).filter(Boolean).sort((x, y) => x.fecha - y.fecha);
      if (!visitas.length && !b.reemplazar) { res.status(200).json({ ok: true, vacio: true }); return; }
      const val = { t: Date.now(), por: cr.rol === "dir" ? "dir" : "jefe", visitas };
      // carrera (Dirección y Jefatura a la vez): sin reemplazar se inserta solo si no existe; si otro ganó, se devuelve su lista
      if (!b.reemplazar) {
        if (!(await escribirSiNo(H, "vis_" + obra, val))) { const ya2 = await leer(H, "vis_" + obra); if (ya2 && Array.isArray(ya2.visitas)) { res.status(200).json({ ok: true, ya: true, t: ya2.t, visitas: ya2.visitas }); return; } }
      } else await escribir(H, "vis_" + obra, val);
      res.status(200).json({ ok: true, t: val.t, visitas }); return;
    }
    if (b.op === "inicio_save") {
      const cr = b.cred || {};
      if (!(cr.rol === "dir" && dirOk(cr.codigo))) { await pausa(600); res.status(403).json({ error: "Volvé a ingresar tu código." }); return; }
      const str = (x, n) => String(x == null ? "" : x).slice(0, n);
      const num = (x) => Math.min(4e12, Math.max(0, Number(x) || 0));
      const nov = (Array.isArray(b.nov) ? b.nov : []).slice(0, 150).map((x) => ({ f: num(x.f), obra: str(x.obra, 80), og: str(x.og, 30), ty: str(x.ty, 30), t: str(x.t, 200), sec: str(x.sec, 200), est: str(x.est, 30) }));
      const rs = (Array.isArray(b.res) ? b.res : []).slice(0, 150).map((x) => ({ f: num(x.f), obra: str(x.obra, 80), og: str(x.og, 30), ty: str(x.ty, 30), t: str(x.t, 200), tags: (Array.isArray(x.tags) ? x.tags : []).slice(0, 5).map((g) => str(g, 60)) }));
      await escribir(H, "dir_inicio", { t: Date.now(), nov, res: rs });
      res.status(200).json({ ok: true }); return;
    }
    if (b.op === "snap_save") {
      const obra = String(b.obra || "");
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(obra)) { res.status(400).json({ error: "Obra inválida" }); return; }
      const cr = b.cred || {};
      // CON-02: también la Jefatura de esa obra actualiza la foto que lee el conector (antes solo Dirección, y quedaba vieja)
      let porSnap = cr.rol === "dir" && dirOk(cr.codigo) ? "Dirección" : "";
      if (!porSnap && cr.rol === "jefe" && norm(cr.codigo)) { const cs = await leerCodigos(H); if (norm(((cs.obras || {})[obra] || {}).j) === norm(cr.codigo)) porSnap = "Jefatura de obra"; }
      if (!porSnap) { await pausa(600); res.status(403).json({ error: "Volvé a ingresar tu código." }); return; }
      const str = (x, n) => String(x == null ? "" : x).slice(0, n);
      const num = (x) => Math.min(4e12, Math.max(0, Number(x) || 0));
      const cards = (Array.isArray(b.cards) ? b.cards : []).slice(0, 80).map((c) => ({
        id: str(c.id, 40), tipo: c.tipo === "mat" ? "mat" : "doc", tarea: str(c.tarea, 120), limite: num(c.limite), color: str(c.color, 12), n: num(c.n),
        pend: (Array.isArray(c.pend) ? c.pend : []).slice(0, 12).map((i) => ({ txt: str(i.txt, 160), resp: str(i.resp, 60), tipo: str(i.tipo, 40) })),
      }));
      const I = b.info || {}; const dots = I.dots || {};
      const info = { avance: num(I.avance), modelo: str(I.modelo, 120), jefe: str(I.jefe, 60), estudio: str(I.estudio, 60), entrega: num(I.entrega), base: num(I.base), desvio: Math.max(-999, Math.min(999, Math.round(Number(I.desvio) || 0))), vencidas: num(I.vencidas), defsOk: num(I.defsOk), defsTot: num(I.defsTot), etapa: str(I.etapa, 120), foto: /^https:\/\//.test(String(I.foto || "")) ? str(I.foto, 600) : /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(String(I.foto || "")) && String(I.foto).length < 300000 ? String(I.foto) : "", ubic: str(I.ubic, 80), plan: num(I.plan), fotosLoc: num(I.fotosLoc), fotos: (Array.isArray(I.fotos) ? I.fotos : []).filter((u) => /^https:\/\//.test(String(u))).slice(0, 12).map((u) => str(u, 600)), aud: audSan(I.aud), dots: { rojo: num(dots.rojo), naranja: num(dots.naranja), amarillo: num(dots.amarillo), verde: num(dots.verde), ok: num(dots.ok) } };
      await escribir(H, "snap_" + obra, { t: Date.now(), nombre: str(b.nombre, 80), cards, info, b: str(b.build, 20), por: porSnap });
      // CRO-01: el cronograma tal cual está en NEXO 2 (conforme a obra + base), para que el Seguimiento lo copie. Va en su propia clave para no engordar la foto.
      if (Array.isArray(b.crono) && b.crono.length) {
        const tasks = b.crono.slice(0, 500).map((t) => ({ id: str(t.id, 60).replace(/[^A-Za-z0-9_:#.|-]/g, "_"), n: str(t.n, 160), e: str(t.e, 80), r: str(t.r, 60), s: num(t.s), f: num(t.f), bs: num(t.bs), bf: num(t.bf), av: Math.min(100, num(t.av)), h: !!t.h, na: !!t.na, eq: str(t.eq, 60), k: (Array.isArray(t.k) ? t.k : []).slice(0, 6).map((c) => ({ p: ["doc", "mat", "ope", "ser"].includes(c && c.p) ? c.p : "ope", a: Math.min(26, Math.max(0, Number(c && c.a) || 0)), i: (Array.isArray(c && c.i) ? c.i : []).slice(0, 60).map((x) => [str(x[0], 200), str(x[1], 60), str(x[2], 40), str(x[3], 40), str(x[4], 12), num(x[5])]) })) })).filter((t) => t.n && t.s && t.f);
        if (tasks.length) await escribir(H, "crono_" + obra, { t: Date.now(), nombre: str(b.nombre, 80), tasks, por: porSnap });
      }
      res.status(200).json({ ok: true });
      return;
    }

    // ===== SEM-01 · Dirección: causas en discusión (todas las obras) y causa final; de ahí sale el desempeño =====
    if (b.op === "semd_all" || b.op === "semd_final") {
      const cr = b.cred || {};
      if (!(cr.rol === "dir" && dirOk(cr.codigo))) { await pausa(600); res.status(403).json({ error: "Solo Dirección" }); return; }
      if (process.env.SEM_CT === "0") { if (b.op === "semd_all") res.status(200).json({ ok: true, obras: {}, off: true, t: Date.now() }); else res.status(403).json({ error: "Todavía no está disponible." }); return; }
      const OKID = (x) => /^[A-Za-z0-9_-]{1,40}$/.test(x), CAUS = ["Contratista", "Jefatura", "Corralón / proveedor", "Estudio", "Comitente", "Clima", "Otro gremio"];
      const nrmN = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9+]/g, "");
      if (b.op === "semd_final") {
        const obra = String(b.obra || ""); if (!OKID(obra)) { res.status(400).json({ error: "Obra inválida" }); return; }
        const k = "semanas_" + obra, v = (await leer(H, k)) || { items: [] }, w = (v.items || []).find((x) => x.id === String(b.sem || ""));
        const t = w && (w.tareas || []).find((x) => x.id === String(b.tarea || ""));
        if (!w || !t || w.est !== "cerrada") { res.status(404).json({ error: "No encontré esa tarea en una semana cerrada" }); return; }
        if (b.quitar) { const antes = t.final ? t.final.causa : ""; delete t.final; w.editado = Date.now(); await escribir(H, k, v);
          try { await registrar(H, [{ obra, campos: ["Semana de obra N° " + (w.n || "") + " · " + t.txt], res: "ok", accion: "quitar responsable final", antes, despues: "" }], { rol: "dir", nom: "Dirección", panel: "Causas en discusión" }, String(b.build || "").slice(0, 20), req); } catch (e) {}
          res.status(200).json({ ok: true }); return; }
        if (!CAUS.includes(b.causa)) { res.status(400).json({ error: "Elegí el responsable" }); return; }
        const antes = t.final ? t.final.causa : (t.causa || "");
        t.final = { t: Date.now(), causa: b.causa, txt: String(b.txt || "").slice(0, 300), por: "Dirección" }; w.editado = Date.now(); await escribir(H, k, v);
        try { await registrar(H, [{ obra, campos: ["Semana de obra N° " + (w.n || "") + " · " + t.txt], res: "ok", accion: "responsable final", antes, despues: b.causa }], { rol: "dir", nom: "Dirección", panel: "Causas en discusión" }, String(b.build || "").slice(0, 20), req); } catch (e) {}
        res.status(200).json({ ok: true, final: t.final }); return;
      }
      const ids = (Array.isArray(b.obras) ? b.obras : []).map(String).filter(OKID).slice(0, 60), out = {};
      await Promise.all(ids.map(async (id) => {
        const v = await leer(H, "semanas_" + id); const L = ((v && v.items) || []).filter((w) => w.est === "cerrada").sort((x, y) => x.desde - y.desde).slice(-30); if (!L.length) return;
        const hayDisc = L.some((w) => (w.tareas || []).some((t) => t.rta && t.rta.de === "no"));
        let recs = [], comp = [];
        if (hayDisc) {
          recs = (((await leer(H, "ctrec_" + id)) || {}).items || []);
          try { const cm = (await leer(H, "compras_" + id)) || {}; comp = ((cm.doc || {}).items || []).filter((x) => x && x.n && /^\d{4}-\d{2}-\d{2}$/.test(x.fn || "")); } catch (e) {}
        }
        const rgs2 = hayDisc ? (((await leer(H, "regobra_" + id)) || {}).items || []).filter((x) => x.tipo === "traba").map((x) => ({ id: x.id, t: x.t, tipo: "Traba", txt: x.txt, ct: x.ct, ctN: x.ctN, res: x.res, por: x.por })) : [];
        out[id] = L.map((w) => {
          const fin = w.desde + 7 * 864e5;
          return { id: w.id, n: w.n, desde: w.desde, cierre: w.cierre ? w.cierre.t : 0, fer: w.fer || {}, pres: w.pres || {},
            tareas: (w.tareas || []).map((t) => {
              const o = { id: t.id, txt: t.txt, sec: t.sec, ct: t.ct, ctN: t.ctN, obj: t.obj, objPct: t.objPct, extra: !!t.extra, res: t.res, pct: t.pct, causa: t.causa, causaTxt: t.causaTxt, rta: t.rta, final: t.final };
              if (t.rta && t.rta.de === "no") {
                // pruebas, en orden: avisos del contratista (con fecha y hora), avisos de la semana y compras de la obra que hacían falta esa semana (sin montos)
                const ev = recs.filter((r) => (r.ctId === t.ct || nrmN(r.ctNombre) === nrmN(t.ctN)) && r.creado >= w.desde && r.creado < fin && tipoAviso(r.tipo))
                  .map((r) => ({ t: r.creado, k: "aviso", por: r.ctNombre || t.ctN, txt: String(r.titulo || r.desc || "").slice(0, 200), res: r.estado === "cerrado" || r.estado === "resuelto" }))
                  .concat((w.avisos || []).concat(rgs2.filter((x) => x.t >= w.desde && x.t < fin)).filter((a) => !a.ct || a.ct === t.ct || nrmN(a.ctN) === nrmN(t.ctN)).map((a) => ({ t: a.t, k: "aviso", por: a.por || "Jefatura", txt: String(a.txt || a.tipo || "").slice(0, 200), res: !!a.res })))
                  .concat(comp.filter((x) => { const f = Date.parse(x.fn + "T00:00:00Z"); return f >= w.desde - 7 * 864e5 && f < fin; }).slice(0, 15).map((x) => ({ t: Date.parse(x.fn + "T00:00:00Z"), k: "compra", txt: String(x.n).slice(0, 120), est: String(x.es || "p"), prov: String(x.prov || "").slice(0, 60) })));
                o.ev = ev.sort((x, y) => x.t - y.t).slice(0, 40);
              }
              return o;
            }) };
        });
      }));
      res.status(200).json({ ok: true, obras: out, t: Date.now() }); return;
    }

    // ===== determinaciones con proveedores externos (reuniones de coordinación: herrero, carpintero, piscina, etc.): lo carga Jefatura; no toca informes ni avances =====
    if (typeof b.op === "string" && b.op.startsWith("det_")) {
      const obra = String(b.obra || "");
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(obra)) { res.status(400).json({ error: "Obra inválida" }); return; }
      const esEst = ((b.cred || {}).rol === "est");
      if (!(await puertaCred(cods, b.cred, obra, b.op, res, esEst ? ["est"] : ["dir", "jefe"]))) return;
      if (esEst && b.op !== "det_list" && b.op !== "det_rev" && b.op !== "det_firma") { res.status(403).json({ error: "No autorizado" }); return; }
      if (!esEst && (b.op === "det_rev" || b.op === "det_firma")) { res.status(403).json({ error: "Solo el Estudio revisa los planos" }); return; }
      const clave = "detprov_" + obra;
      const v = await leer(H, clave); let its = (v && v.items) || [];
      // el Estudio solo ve los informes que Jefatura le envió y solo los datos que necesita para revisar los planos
      const paraEst = (x) => ({ id: x.id, tipo: x.tipo, fab: x.fab, fecha: x.fecha, titulo: x.titulo, muebles: x.muebles, planos: x.planos, cron: x.cron, rev: x.rev, firma: x.firma, envio: x.envio });
      // huella del contenido que se aprueba: si Jefatura lo cambia, la revisión y la firma del Estudio dejan de valer
      const huella = (x) => crypto.createHash("sha1").update(JSON.stringify(x.tipo === "avance" ? (x.cron || []) : (x.planos || []).map((y) => [y.id, y.u]))).digest("hex").slice(0, 16);
      if (b.op === "det_list") { res.status(200).json({ ok: true, items: esEst ? its.filter((x) => x.envio && x.envio.t && (x.tipo === "doc" || x.tipo === "avance")).map(paraEst) : its }); return; }
      if (b.op === "det_firma") {
        const x = its.find((y) => y.id === String(b.id || ""));
        if (!x || !x.envio || !x.envio.t || (x.tipo !== "doc" && x.tipo !== "avance")) { res.status(404).json({ error: "No existe" }); return; }
        const ok = x.tipo === "avance" ? (x.rev && x.rev.est === "ok") : ((x.planos || []).length > 0 && x.planos.every((y) => y.est === "ok"));
        if (!ok) { res.status(400).json({ error: "Falta la conformidad antes de firmar" }); return; }
        const nombre = String(b.nombre || "").trim().slice(0, 80), img = String(b.img || "");
        if (nombre.length < 3 || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(img) || img.length > 220000) { res.status(400).json({ error: "Firma inválida" }); return; }
        x.firma = { nombre, img, t: Date.now(), h: huella(x) };
        await escribir(H, clave, { items: its });
        res.status(200).json({ ok: true, item: paraEst(x) }); return;
      }
      if (b.op === "det_rev" && b.pid === "cron") {
        const x = its.find((y) => y.id === String(b.id || ""));
        if (!x || !x.envio || x.tipo !== "avance") { res.status(404).json({ error: "No existe" }); return; }
        const e = b.est === "ok" ? "ok" : b.est === "mod" ? "mod" : "";
        if (!e) { res.status(400).json({ error: "Estado inválido" }); return; }
        x.rev = { est: e, nota: String(b.nota || "").slice(0, 1500), t: Date.now(), h: huella(x) };
        if (x.firma) delete x.firma;
        await escribir(H, clave, { items: its });
        res.status(200).json({ ok: true, item: paraEst(x) }); return;
      }
      if (b.op === "det_rev") {
        const x = its.find((y) => y.id === String(b.id || "")); const pl = x && (x.planos || []).find((y) => y.id === String(b.pid || ""));
        if (!x || !x.envio || !pl) { res.status(404).json({ error: "No existe" }); return; }
        const e = b.est === "ok" ? "ok" : b.est === "mod" ? "mod" : "";
        if (!e) { res.status(400).json({ error: "Estado inválido" }); return; }
        pl.est = e; pl.nota = String(b.nota || "").slice(0, 1500); pl.rev = Date.now(); if (x.firma) delete x.firma;
        await escribir(H, clave, { items: its });
        res.status(200).json({ ok: true, item: paraEst(x) }); return;
      }
      if (b.op === "det_send") {
        const x = its.find((y) => y.id === String(b.id || ""));
        if (!x) { res.status(404).json({ error: "No existe" }); return; }
        x.envio = { t: Date.now(), por: (b.cred || {}).rol === "jefe" ? "Jefatura de obra" : "Dirección" };
        await escribir(H, clave, { items: its });
        res.status(200).json({ ok: true, item: x }); return;
      }
      const st = (x, n) => String(x == null ? "" : x).slice(0, n);
      const fe = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(String(x || "")) ? String(x) : "");
      if (b.op === "det_save") {
        const q = b.det || {};
        const id = String(q.id || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
        if (!id) { res.status(400).json({ error: "Informe inválido" }); return; }
        const lst = (a, n, f) => (Array.isArray(a) ? a.slice(0, n).map(f).filter(Boolean) : []);
        const item = {
          id, tipo: q.tipo === "doc" ? "doc" : q.tipo === "avance" ? "avance" : "", cron: lst(q.cron, 60, (e) => (e && (e.g || e.q) ? { g: st(e.g, 80), q: st(e.q, 200), ent: fe(e.ent), col: fe(e.col), n: st(e.n, 300) } : null)), fab: st(q.fab, 120), fecha: fe(q.fecha), titulo: st(q.titulo, 120), primero: st(q.primero, 400), marmol: fe(q.marmol),
          entregas: lst(q.entregas, 20, (e) => (e && (e.q || e.f) ? { q: st(e.q, 200), f: fe(e.f) } : null)),
          muebles: lst(q.muebles, 40, (e) => (e && (e.m || e.n) ? { m: st(e.m, 120), n: st(e.n, 600) } : null)),
          provs: lst(q.provs, 30, (e) => (e && (e.g || e.p || e.t) ? { g: st(e.g, 60), p: st(e.p, 120), t: st(e.t, 3000), f: fe(e.f), n: st(e.n, 600) } : null)),
          planos: lst(q.planos, 30, (e) => (e && typeof e.u === "string" && (e.u.startsWith(NEW_PUB) || e.u.startsWith(OLD_PUB)) ? { id: String(e.id || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) || ("p" + Math.random().toString(36).slice(2, 8)), n: st(e.n, 160), u: e.u, t: st(e.t, 60) } : null)),
          obs: st(q.obs, 3000), por: (b.cred || {}).rol === "jefe" ? "Jefatura de obra" : "Dirección",
        };
        const ex = its.find((x) => x.id === id);
        item.creado = ex ? ex.creado : Date.now(); item.editado = Date.now();
        if (ex && ex.envio) item.envio = ex.envio;
        if (ex && ex.rev && ex.rev.h === huella(item)) item.rev = ex.rev; // la conformidad del cronograma se conserva solo si no cambió
        if (ex && ex.firma && ex.firma.h === huella(item)) item.firma = ex.firma;
        // la revisión del Estudio no se pisa desde Jefatura: se conserva mientras el archivo sea el mismo; si Jefatura sube otro archivo, vuelve a «sin revisar»
        item.planos = item.planos.map((pl) => { const o0 = ex && (ex.planos || []).find((y) => y.id === pl.id); return o0 && o0.u === pl.u ? { ...pl, est: o0.est, nota: o0.nota, rev: o0.rev } : pl; });
        its = [item, ...its.filter((x) => x.id !== id)].slice(0, 300);
        await escribir(H, clave, { items: its });
        res.status(200).json({ ok: true, item }); return;
      }
      if (b.op === "det_del") { const id = String(b.id || ""); await escribir(H, clave, { items: its.filter((x) => x.id !== id) }); res.status(200).json({ ok: true }); return; }
      res.status(400).json({ error: "Operación inválida" }); return;
    }
    // ===== informes semanales (único punto de carga; de ahí salen los avances) =====
    if (typeof b.op === "string" && (b.op.startsWith("inf_") || b.op.startsWith("sem_") || b.op === "plan_rtas" || b.op === "plan_metricas" || b.op === "plan_rest_resolver" || b.op === "plan_rest_escalar")) {
      const obra = String(b.obra || "");
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(obra)) { res.status(400).json({ error: "Obra inválida" }); return; }
      const clave = "informes_" + obra, claveAv = "avances_" + obra;
      if (b.op === "inf_list") {
        if (!(await puertaCred(cods, b.cred, obra, b.op, res, ["dir", "jefe", "est", "aud", "cli", "prop"]))) return;
        const v = await leer(H, clave);
        let its = (v && v.items) || [];
        // pedido #113 · 8.1: con código de propietario solo sale la versión para él (sin resumen interno, análisis ni autor)
        if ((b.cred || {}).rol === "cli" || ((b.cred || {}).rol === "prop" && modoExigir() === 1)) its = its.map((x) => ({ id: x.id, fecha: x.fecha, editado: x.editado, n: x.n, desde: x.desde, hasta: x.hasta, etapa: x.etapa, pct: x.pct, prop: x.prop && x.prop.txt ? { txt: x.prop.txt, fotos: Array.isArray(x.prop.fotos) ? x.prop.fotos.slice(0, 4) : undefined } : null }));
        res.status(200).json({ items: its });
        return;
      }
      const cr = b.cred || {};
      // pedido #58 vuelta 4 · informe semanal para el Estudio: solo lectura, solo con el código de Estudio de ESTA obra, y solo los campos de la lista (sin registros internos, avisos de contratistas, personal ni montos)
      if (b.op === "sem_estudio") {
        if (!((cr.rol === "dir" && dirOk(cr.codigo)) || (cr.rol === "est" && norm(cr.codigo) && norm((cods.obras[obra] || {}).e) === norm(cr.codigo)))) { await pausa(600); res.status(403).json({ error: "Volvé a ingresar tu código." }); return; }
        // fuente: el último informe de informes_<obra> (el real de Jefatura); la semana de semanas_<obra> solo complementa (pendientes del Estudio y pasos)
        const inf0 = ((await leer(H, "informes_" + obra)) || {}).items || [];
        const ult = inf0.filter((x) => x && typeof x === "object").sort((x, y) => (Number(y.hasta) || Number(y.desde) || 0) - (Number(x.hasta) || Number(x.desde) || 0) || (Number(y.fecha) || 0) - (Number(x.fecha) || 0))[0] || null;
        const sv = (await leer(H, "semanas_" + obra)) || {}; const todas = (sv.items || []).filter((x) => x && (x.est === "cerrada" || x.est === "pub")).sort((x, y) => y.desde - x.desde);
        const w = todas.find((x) => x.est === "cerrada") || todas[0] || null;
        const urlOk = (u) => typeof u === "string" && (u.startsWith(NEW_PUB) || u.startsWith(OLD_PUB));
        const cut = (x, n) => String(x == null ? "" : x).slice(0, n);
        const avT = (t) => t.res === "ok" ? (t.pct != null ? t.pct : t.obj === "ter" ? 100 : t.obj === "av" ? (t.objPct || 0) : 10) : t.res === "emp" ? (t.pct == null || t.pct === 0 ? 10 : t.pct) : (t.pct == null ? null : t.pct);
        const rg = ((await leer(H, "regobra_" + obra)) || {}).items || [];
        const espera = rg.filter((x) => x && x.tipo === "traba" && !x.res && (x.falta === "Falta plano" || x.falta === "Falta definición")).sort((x, y) => y.t - x.t).slice(0, 20).map((x) => ({ falta: x.falta, txt: cut(x.txt, 300), t: x.t }));
        const wEsp = w ? (w.tareas || []).filter((t) => t.causa === "Estudio").slice(0, 30).map((t) => ({ txt: cut(t.txt, 200), det: cut(t.causaTxt, 300) })) : [];
        const wPasos = w ? (w.pasos || []).slice(0, 30).map((x) => ({ txt: cut(x.txt, 300), prio: !!x.prio })) : [];
        let sem = null;
        if (ult) {
          sem = { id: cut(ult.id, 40), fuente: "informe", n: Number(ult.n) || 0, desde: Number(ult.desde) || 0, hasta: Number(ult.hasta) || 0, etapa: cut(ult.etapa, 80),
            tareas: (Array.isArray(ult.tareas) ? ult.tareas : []).slice(0, 200).map((t) => ({ nombre: cut(t && t.name, 200), pct: t && t.av != null && isFinite(Number(t.av)) ? Number(t.av) : null, estado: cut(t && t.estado, 20) })),
            ejecutados: cut(ult.ejecutados, 6000), proxima: cut(ult.proxima, 4000),
            fotos: (Array.isArray(ult.fotos) ? ult.fotos : []).filter((f) => f && urlOk(f.u)).slice(0, 12).map((f) => ({ u: f.u, f: f.f })),
            espera_estudio: wEsp, pasos: wPasos };
        }
        res.status(200).json({ ok: true, semana: sem, pendientes: espera }); return;
      }
      let quien = "";
      if (cr.rol === "dir" && dirOk(cr.codigo)) quien = "dir";
      else if (cr.rol === "jefe" && norm(cr.codigo) && norm((cods.obras[obra] || {}).j) === norm(cr.codigo)) quien = "jefe";
      else if (b.op === "sem_list" && cr.rol === "aud" && norm(cr.codigo) && norm((cods.obras[obra] || {}).a) === norm(cr.codigo)) quien = "aud";
      if (!quien) { await pausa(600); res.status(403).json({ error: "Volvé a ingresar tu código para guardar el informe." }); return; }
      const dia = (t) => new Date(t - 108e5).toISOString().slice(0, 10);
      const quitarAv = async (infId) => {
        const a = await leer(H, claveAv);
        const items = ((a && a.items) || []);
        const quedan = items.filter((x) => x.inf !== infId);
        return { items, quedan };
      };
      // ===== NX-01 · Registro de obra: UNO SOLO. Lo carga Jefatura; Dirección solo lo lee. Las trabas son las «Trabas de la semana» =====
      if (b.op === "sem_rego_list") {
        const v = await leer(H, "regobra_" + obra); res.status(200).json({ ok: true, items: ((v && v.items) || []).slice(-400) }); return;
      }
      if (b.op === "sem_rego_fwd") {
        if (quien !== "dir") { res.status(403).json({ ok: false, error: "Solo la Dirección reenvía al estudio" }); return; }
        const kf = "regobra_" + obra; const vf = await leer(H, kf); const itf = ((vf && vf.items) || []).find((x) => x.id === String(b.id || "").slice(0, 40));
        if (!itf) { res.status(404).json({ ok: false, error: "No existe" }); return; }
        itf.fwd = { t: Date.now(), txt: String(b.txt || "").slice(0, 600).trim(), por: "Dirección" };
        await escribir(H, kf, { items: vf.items }); res.status(200).json({ ok: true, item: itf }); return;
      }
      if (b.op === "sem_rego_add" || b.op === "sem_rego_res" || b.op === "sem_rego_del" || b.op === "sem_rego_edit") {
        if (quien !== "jefe" && !(quien === "dir" && b.op === "sem_rego_res")) { res.status(403).json({ ok: false, error: "Dirección no carga registros: los carga la jefatura de obra." }); return; }
        const kk = "regobra_" + obra; const v = await leer(H, kk); let items = (v && v.items) || [];
        const sx = (x, n) => String(x == null ? "" : x).slice(0, n);
        if (b.op === "sem_rego_add") {
          const q = b.reg || {}; const tipo = ["novedad", "traba", "cambio", "nota"].includes(q.tipo) ? q.tipo : "novedad"; const txt = sx(q.txt, 1200).trim();
          if (!txt) { res.status(400).json({ ok: false, error: "Escribí qué pasó" }); return; }
          const id = sx(q.id, 40).replace(/[^A-Za-z0-9_-]/g, "") || ("g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5));
          if (items.some((x) => x.id === id)) { const ex = items.find((x) => x.id === id); if (ex.tipo === "cambio" && q.genAdic === true && quien === "jefe") { try { await crearAdicJefe(H, obra, ex); } catch (e) {} } res.status(200).json({ ok: true, item: ex }); return; }
          const fotos = (Array.isArray(q.fotos) ? q.fotos : []).filter((f) => typeof f === "string" && (f.startsWith(NEW_PUB) || f.startsWith(OLD_PUB))).slice(0, 10);
          const docs = (Array.isArray(q.docs) ? q.docs : []).filter((d) => d && typeof d.u === "string" && (d.u.startsWith(NEW_PUB) || d.u.startsWith(OLD_PUB))).slice(0, 5).map((d) => ({ u: d.u.slice(0, 600), n: sx(d.n, 120) }));
          const r = { id, t: Date.now(), tipo, txt, falta: tipo === "traba" && ["Falta plano", "Falta definición", "Falta material", "Falta servicio", "Otro gremio"].includes(q.falta) ? q.falta : "", quien: sx(q.quien, 120), dias: Math.min(2000, Math.max(0, Number(q.dias) || 0)), fotos, docs, ct: sx(q.ct, 60), ctN: sx(q.ctN, 120), por: (quien === "dir" ? "Dirección" : "Jefatura de obra") };
          items.push(r); await escribir(H, kk, { items: items.slice(-600) });
          let adicN = null; if (tipo === "cambio" && q.genAdic === true && quien === "jefe") { try { const g = await crearAdicJefe(H, obra, r); adicN = g && g.rec ? g.rec.id : null; } catch (e) {} }
          if (adicN) r.adicId = adicN;
          if (tipo === "traba") await avisarRol(H, "dir", obra, { title: "Nuevo pendiente de la jefatura", body: txt.slice(0, 100), tag: "rg-" + id });
          res.status(200).json({ ok: true, item: r }); return;
        }
        if (b.op === "sem_rego_edit") {
          // Pedido 64 B: la jefatura edita un registro ya subido. Las fotos existentes se conservan salvo las que `quitar` pide sacar; `reg.fotos` solo suma fotos nuevas.
          const q = b.reg || {}; const eid = sx(q.id, 40); const it0 = items.find((x) => x.id === eid);
          if (!it0) { res.status(404).json({ ok: false, error: "No existe" }); return; }
          if (typeof b.cid === "string" && b.cid && it0.ecid === b.cid) { res.status(200).json({ ok: true, item: it0 }); return; }
          const exEd = Number(it0.editado && it0.editado.t) || Number(it0.t) || 0;
          if (b.chk && Number(b.base) > 0 && exEd > Number(b.base)) { res.status(409).json({ ok: false, error: "viejo", msg: "El servidor ya tiene una copia más nueva. Revisala antes de volver a subir este cambio." }); return; }
          const txt = sx(q.txt, 1200).trim(); if (!txt) { res.status(400).json({ ok: false, error: "Escribí qué pasó" }); return; }
          const tipo = ["novedad", "traba", "cambio", "nota"].includes(q.tipo) ? q.tipo : it0.tipo;
          const quitar = new Set((Array.isArray(b.quitar) ? b.quitar : []).filter((f) => typeof f === "string").map((f) => f.slice(0, 600)));
          const keep = (Array.isArray(it0.fotos) ? it0.fotos : []).filter((f) => !quitar.has(f));
          const nuevas = (Array.isArray(q.fotos) ? q.fotos : []).filter((f) => typeof f === "string" && (f.startsWith(NEW_PUB) || f.startsWith(OLD_PUB)) && !keep.includes(f));
          it0.tipo = tipo; it0.txt = txt;
          it0.falta = tipo === "traba" && ["Falta plano", "Falta definición", "Falta material", "Falta servicio", "Otro gremio"].includes(q.falta) ? q.falta : "";
          it0.quien = sx(q.quien, 120); it0.dias = Math.min(2000, Math.max(0, Number(q.dias) || 0)); it0.ct = sx(q.ct, 60); it0.ctN = sx(q.ctN, 120);
          it0.fotos = [...new Set([...keep, ...nuevas])].slice(0, 10);
          { const qd = new Set((Array.isArray(b.quitarDocs) ? b.quitarDocs : []).filter((f) => typeof f === "string").map((f) => f.slice(0, 600)));
            const dk = (Array.isArray(it0.docs) ? it0.docs : []).filter((d) => d && !qd.has(d.u));
            const dn = (Array.isArray(q.docs) ? q.docs : []).filter((d) => d && typeof d.u === "string" && (d.u.startsWith(NEW_PUB) || d.u.startsWith(OLD_PUB)) && !dk.some((x) => x.u === d.u)).map((d) => ({ u: d.u.slice(0, 600), n: sx(d.n, 120) }));
            it0.docs = [...dk, ...dn].slice(0, 5); }
          it0.editado = { t: Date.now(), por: "Jefatura de obra" }; if (typeof b.cid === "string" && b.cid) it0.ecid = b.cid.slice(0, 64);
          await escribir(H, kk, { items });
          res.status(200).json({ ok: true, item: it0 }); return;
        }
        const it = items.find((x) => x.id === sx(b.id, 40)); if (!it) { if (b.op === "sem_rego_del") { res.status(200).json({ ok: true }); return; } res.status(404).json({ ok: false, error: "No existe" }); return; }
        if (b.op === "sem_rego_res") { if (it.tipo !== "traba") { res.status(400).json({ ok: false, error: "Solo las trabas se marcan resueltas" }); return; } if (it.res) delete it.res; else it.res = { t: Date.now(), por: (quien === "dir" ? "Dirección" : "Jefatura de obra") }; { const tx = sx(b.txt, 600).trim(); if (tx) it.resp = { t: Date.now(), txt: tx, por: (quien === "dir" ? "Dirección" : "Jefatura de obra") }; } await escribir(H, kk, { items });
          if (quien === "dir" && it.res) await avisarRol(H, "jefe", obra, { title: "La Dirección destrabó tu registro", body: String((it.resp && it.resp.txt) || it.txt || "").slice(0, 100), tag: "rg-" + it.id });
          res.status(200).json({ ok: true, item: it }); return; }
        items = items.filter((x) => x.id !== it.id); await escribir(H, kk, { items }); res.status(200).json({ ok: true }); return;
      }
      // ===== SEM-01 · Semana de obra: plan del lunes, seguimiento diario y cierre del viernes (un documento por obra y por semana) =====
      const claveSem = "semanas_" + obra;
      const sStr = (x, n) => String(x == null ? "" : x).slice(0, n), sNum = (x, lo, hi) => Math.min(hi, Math.max(lo, Number(x) || 0));
      const CAUSAS_SEM = ["Contratista", "Jefatura", "Corralón / proveedor", "Estudio", "Comitente", "Clima", "Otro gremio"];
      const fotoOk = (u) => typeof u === "string" && (u.startsWith(NEW_PUB) || u.startsWith(OLD_PUB));
      const limpiarSem = (q, prev) => {
        const id = sStr(q.id, 40).replace(/[^A-Za-z0-9_-]/g, ""); const desde = sNum(q.desde, 0, 4e12);
        const dias = (o) => { const r = {}; if (o && typeof o === "object") for (const k of ["0", "1", "2", "3", "4"]) if (o[k]) r[k] = 1; return r; };
        const tareas = (Array.isArray(q.tareas) ? q.tareas : []).slice(0, 200).map((t) => ({
          id: sStr(t.id, 30).replace(/[^A-Za-z0-9_-]/g, "") || "t" + Math.random().toString(36).slice(2, 8), tid: sStr(t.tid, 60), txt: sStr(t.txt, 200), sec: sStr(t.sec, 60),
          ct: sStr(t.ct, 60), ctN: sStr(t.ctN, 80), obj: ["emp", "av", "ter"].includes(t.obj) ? t.obj : "av", objPct: sNum(t.objPct, 0, 100), extra: !!t.extra, dias: dias(t.dias),
          res: ["ok", "par", "no", "emp"].includes(t.res) ? t.res : "", pct: t.pct === null || t.pct === undefined || t.pct === "" ? null : sNum(t.pct, 0, 100),
          est2: ["frenada", "reanudada", "adelantada"].includes(t.est2) ? t.est2 : "", fCausa: sStr(t.fCausa, 120), fResp: sStr(t.fResp, 40), fDesde: sNum(t.fDesde, 0, 4e12),
          causa: CAUSAS_SEM.includes(t.causa) ? t.causa : "", causaTxt: sStr(t.causaTxt, 300), causaMot: sStr(t.causaMot, 300) || undefined, causaPre: t.causaPre && typeof t.causaPre === "object" && CAUSAS_SEM.includes(t.causaPre.causa) ? { cat: sStr(t.causaPre.cat, 40), rid: sStr(t.causaPre.rid, 120), causa: t.causaPre.causa } : undefined, contra: t.contra && typeof t.contra === "object" ? { id: sStr(t.contra.id, 60), txt: sStr(t.contra.txt, 200), t: sNum(t.contra.t, 0, 4e12), visto: sNum(t.contra.visto, 0, 4e12) } : undefined,
          fin: sNum(t.fin, 0, 4e12), ini: sNum(t.ini, 0, 4e12), tarde: sNum(t.tarde, 0, 4e12) || undefined,
          // respuesta del contratista y causa final de Dirección: no las pisa la jefatura
          // (si la jefatura cambia el resultado o la causa después de reabrir, la respuesta vieja ya no vale)
          ...((pv) => (pv.rta || pv.final) && (pv.res || "") === (["ok", "par", "no", "emp"].includes(t.res) ? t.res : "") && (pv.causa || "") === (CAUSAS_SEM.includes(t.causa) ? t.causa : "") ? { rta: pv.rta, final: pv.final } : {})((prev && (prev.tareas || []).find((x) => x.id === t.id)) || {}),
        }));
        const pres = {}; if (q.pres && typeof q.pres === "object") for (const k of ["0", "1", "2", "3", "4"]) { const o = q.pres[k]; if (o && typeof o === "object") { pres[k] = {}; Object.entries(o).slice(0, 40).forEach(([c, n]) => { pres[k][sStr(c, 60)] = sNum(n, 0, 999); }); } }
        const E = q.enc && typeof q.enc === "object" ? q.enc : {};
        return {
          id, v: 1, desde, hasta: desde + 4 * 864e5, est: ["plan", "pub", "cerrada"].includes(q.est) ? q.est : "plan",
          enc: { fase: sNum(E.fase, 0, 9), etapa: sStr(E.etapa, 80), mes: sStr(E.mes, 30), fpres: sNum(E.fpres, 0, 4e12), auto: E.auto === false ? false : true },
          tareas, pres, lluvia: dias(q.lluvia), fer: dias(q.fer),
          trab: q.trab === null || q.trab === undefined || q.trab === "" ? null : sNum(q.trab, 0, 6), lluviaN: q.lluviaN === null || q.lluviaN === undefined || q.lluviaN === "" ? null : sNum(q.lluviaN, 0, 6),
          cal: q.cal && typeof q.cal === "object" ? { lab: sNum(q.cal.lab, 0, 9999), fer: sNum(q.cal.fer, 0, 999), llu: sNum(q.cal.llu, 0, 999) } : undefined,
          hitos: (Array.isArray(q.hitos) ? q.hitos : []).slice(0, 20).map((h) => ({ txt: sStr(h.txt, 160), fecha: sNum(h.fecha, 0, 4e12), conf: !!h.conf, tid: sStr(h.tid, 60), lado: h.lado === "px" ? "px" : "ej" })),
          fotos: (Array.isArray(q.fotos) ? q.fotos : []).filter((f) => f && fotoOk(f.u)).slice(0, 40).map((f) => ({ u: f.u, f: Number(f.f) > 0 && Number(f.f) <= Date.now() + 36e5 ? Number(f.f) : Date.now(), sec: sStr(f.sec, 60) })),
          pasos: (Array.isArray(q.pasos) ? q.pasos : []).slice(0, 30).map((x) => ({ txt: sStr(x.txt, 300), prio: !!x.prio, ped: sStr(x.ped, 60) })).filter((x) => x.txt),
          avisos: (Array.isArray(q.avisos) ? q.avisos : []).slice(0, 60).map((x) => ({ id: sStr(x.id, 30).replace(/[^A-Za-z0-9_-]/g, ""), t: sNum(x.t, 0, 4e12), por: sStr(x.por, 60), tipo: sStr(x.tipo, 40), txt: sStr(x.txt, 300), ct: sStr(x.ct, 60), ctN: sStr(x.ctN, 80), foto: fotoOk(x.foto) ? x.foto : "", res: x.res && typeof x.res === "object" ? { t: sNum(x.res.t, 0, 4e12), por: sStr(x.res.por, 60) } : undefined })).filter((x) => x.id && x.txt),
          finObra: sStr(q.finObra, 40), reprog: sStr(q.reprog, 40), resumen: sStr(q.resumen, 4000), sinIA: !!q.sinIA, prop: q.prop && typeof q.prop === "object" ? { txt: sStr(q.prop.txt, 700), fotos: (Array.isArray(q.prop.fotos) ? q.prop.fotos : []).filter((f) => f && fotoOk(f.u)).slice(0, 6).map((f) => ({ u: f.u, f: Number(f.f) > 0 ? Number(f.f) : Date.now() })), auto: q.prop.auto !== false, ed: q.prop.ed && typeof q.prop.ed === "object" ? { t: sNum(q.prop.ed.t, 0, 4e12), por: sStr(q.prop.ed.por, 60) } : undefined } : undefined, n: sNum(q.n, 0, 9999), prox: (Array.isArray(q.prox) ? q.prox : []).slice(0, 80).map((x) => ({ sec: sStr(x.sec, 60), txt: sStr(x.txt, 200) })),
          pub: prev && prev.pub ? prev.pub : undefined, cierre: prev && prev.cierre ? prev.cierre : undefined, reab: prev && prev.reab ? prev.reab : undefined, cambios: prev && prev.cambios ? prev.cambios : undefined, hist: prev && prev.hist ? prev.hist : undefined, editado: Date.now(),
        };
      };
      const quienTxt = quien === "dir" ? "Dirección" : "Jefatura de obra";
      // el cierre arma el informe (v3) que ya leen el conforme a obra, Avances, el propietario y los PDF
      const informeDeSemana = (w, cronoT) => {
        // pedido #70: una tarea sin nombre toma el del cronograma (por tid) o «Tarea sin nombre»; no se guarda vacío
        const nomDe = (t) => String(t.txt || "").trim() || String(((cronoT || []).find((c) => c && c.id === t.tid) || {}).n || "").trim() || "Tarea sin nombre";
        const hasta = w.hasta, T = w.tareas.filter((t) => t.res).map((t) => ({ ...t, txt: nomDe(t) }));
        // cumplida: si el objetivo era terminar, 100 %; si era avanzar hasta X %, X; si era empezar, 10 % (salvo que la jefatura ponga otro %)
        const avDe = (t) => t.res === "ok" ? (t.pct != null ? t.pct : t.obj === "ter" ? 100 : t.obj === "av" ? (t.objPct || 0) : 10) : t.res === "no" ? (t.pct == null ? null : t.pct) : t.res === "emp" ? (t.pct == null || t.pct === 0 ? 10 : t.pct) : t.pct;
        const hito = (t) => (w.hitos || []).find((h) => h.tid && h.tid === t.tid && h.fecha);
        const tareas = T.filter((t) => t.tid).map((t) => { const av = avDe(t), h = hito(t); return { tid: t.tid, name: t.txt, equipo: t.ctN, fase: 0, etapa: "", nivel: t.sec, tipo: t.extra ? "agregada" : "curso", av: av == null ? null : av, previsto: 0, estado: t.est2 || "", causa: t.est2 === "frenada" ? (t.fCausa || "Otra") : "", causaTxt: "", resp: t.est2 === "frenada" ? (t.fResp || "Constructora") : "", desdeF: t.est2 === "frenada" ? (t.fDesde || w.desde) : 0, card: "", vinc: [], add: !!t.extra, sd: false, fin: av >= 100 ? (h ? h.fecha : (t.fin || hasta)) : 0, ini: t.ini || 0, res: t.res }; });
        const porSec = (L) => { const g = {}; L.forEach((t) => { (g[t.sec || "General"] = g[t.sec || "General"] || []).push(t.txt); }); return Object.entries(g).map(([sec, its]) => ({ sec, its })); };
        const hechas = T.filter((t) => t.res !== "no"), bloques = porSec(hechas), prox = porSec((w.prox || []).map((x) => ({ sec: x.sec, txt: x.txt })));
        const lineas = (B) => B.map((b) => b.sec.toUpperCase() + "\n" + b.its.map((x) => "- " + x).join("\n")).join("\n");
        const diasTrab = w.trab == null ? [0, 1, 2, 3, 4].filter((k) => !w.fer[k]).length : w.trab, llu = w.lluviaN == null ? Object.keys(w.lluvia || {}).length : w.lluviaN;
        const sumas = [0, 1, 2, 3, 4].map((k) => Object.values((w.pres || {})[k] || {}).reduce((a, n) => a + n, 0)).filter((n) => n > 0);
        return { id: "sw" + w.id, v: 3, n: 0, desde: w.desde, hasta, cierre: hasta, etapa: w.enc.etapa, fase: w.enc.fase, av: 0, avPlan: 0, trab: diasTrab, lluvia: llu, dot: sumas.length ? Math.round(sumas.reduce((a, n) => a + n, 0) / sumas.length) : 0, fin: w.finObra,
          tareas, ejecutados: lineas(bloques) || "Sin tareas ejecutadas.", proxima: lineas(prox), obs: (w.pasos || []).map((x) => "- " + x.txt + (x.prio ? " (prioritario)" : "")).join("\n") || "Sin observaciones.",
          resumen: w.resumen, fotos: w.fotos.map((f) => ({ u: f.u, f: f.f })), prop: w.prop && (w.prop.txt || (w.prop.fotos || []).length) ? { txt: w.prop.txt || "", fotos: w.prop.fotos || [], auto: w.prop.auto !== false, ed: w.prop.ed } : undefined, fecha: Date.now(), autor: quienTxt, editado: Date.now(), sw: w.id, semN: w.n,
          bloques, prox, hitos: w.hitos, pasos: w.pasos, cal: w.cal, reprog: w.reprog, fotoSec: w.fotos.map((f) => f.sec || "") };
      };
      const ponerInforme = async (inf) => {
        const v = await leer(H, clave); let items = ((v && v.items) || []).filter((x) => x.id !== inf.id && x.desde !== inf.desde); items.push(inf); items = items.sort((x, y) => x.desde - y.desde).slice(-300); await escribir(H, clave, { items });
        const { quedan } = await quitarAv(inf.id); const grupos = {}; inf.fotos.forEach((f) => { (grupos[dia(f.f)] = grupos[dia(f.f)] || []).push(f); }); const ds = Object.keys(grupos).sort(); const corto = inf.ejecutados.replace(/\s+/g, " ").trim().slice(0, 420);
        const nuevos = ds.map((dk, k) => ({ id: "av" + inf.id + "_" + dk.replace(/-/g, ""), fecha: Math.min(...grupos[dk].map((f) => f.f)), sector: inf.etapa, txt: k === ds.length - 1 ? corto : "", autor: inf.autor, fotos: grupos[dk].map((f) => f.u), inf: inf.id, sw: inf.sw, ...(inf.prop ? { pf: grupos[dk].map((f) => f.u).filter((u) => inf.prop.fotos.some((x) => x.u === u)), pt: k === ds.length - 1 ? inf.prop.txt : "" } : {}) }));
        await escribir(H, claveAv, { items: [...quedan, ...nuevos].sort((x, y) => x.fecha - y.fecha).slice(-500) });
      };
      const nrmC = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9+]/g, "");
      if (b.op === "plan_rtas") { // pedido #27: jefatura/Dirección leen todas las respuestas del lunes, las restricciones y el resumen
        if (quien === "aud") { res.status(403).json({ error: "Sin permiso" }); return; }
        const sv = (await leer(H, claveSem)) || { items: [] }; const L = (sv.items || []).filter((w) => w.est === "pub" || w.est === "cerrada").sort((x, y) => x.desde - y.desde);
        const w = b.sem ? L.find((x) => x.id === String(b.sem)) : L[L.length - 1]; if (!w) { res.status(200).json({ ok: true, sem: null, rtas: [], restricciones: [], resumen: { ok: 0, cond: 0, no: 0, sinResp: 0, total: 0 } }); return; }
        const rtas = (((await leer(H, "semrta_" + obra)) || {}).items || []).filter((x) => x.sem === w.id); const rests = (((await leer(H, "semrest_" + obra)) || {}).items || []).filter((x) => x.sem === w.id);
        const rs = { ok: 0, cond: 0, no: 0, sinResp: 0, total: 0 };
        (w.tareas || []).forEach((t) => { rs.total++; const rt = rtas.find((x) => (x.tareas || []).some((y) => y.id === t.id)); const e = rt && rt.tareas.find((y) => y.id === t.id).estado; if (e === "puedo") rs.ok++; else if (e === "cond") rs.cond++; else if (e === "no") rs.no++; else rs.sinResp++; });
        res.status(200).json({ ok: true, sem: { id: w.id, n: w.n || 0, desde: w.desde, est: w.est }, rtas, restricciones: rests, resumen: rs }); return;
      }
      if (b.op === "plan_metricas") { // pedido #27 v8: solo lectura, solo Dirección. Todas las restricciones de la obra (todas las semanas) con la historia mínima para las métricas
        if (quien !== "dir") { res.status(403).json({ error: "Sin permiso" }); return; }
        const sv = (await leer(H, claveSem)) || { items: [] }; const dsd = {}; (sv.items || []).forEach((w) => { dsd[w.id] = w.desde; });
        const rests = (((await leer(H, "semrest_" + obra)) || {}).items || []).map((r) => ({ id: r.id, sem: r.sem || "", desde: dsd[r.sem] || 0, t: r.t || 0, antes: r.antes || 0, estado: r.estado || "avisada", res: r.res && r.res.t ? { t: r.res.t } : null, esc: r.esc ? { a: r.esc.a, t: r.esc.t } : null, general: !!r.general }));
        res.status(200).json({ ok: true, restricciones: rests }); return;
      }
      if (b.op === "plan_rest_resolver" || b.op === "plan_rest_escalar") { // pedido #27 v4: la jefatura (o Dirección) resuelve o escala UNA restricción; solo toca esa fila (estado, historia agregando)
        if (quien !== "jefe" && quien !== "dir") { res.status(403).json({ error: "Sin permiso" }); return; }
        const cutR = (x, n) => String(x == null ? "" : x).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n);
        const idR = cutR(b.id, 120); if (!/^[A-Za-z0-9_-]{1,120}$/.test(idR)) { res.status(400).json({ error: "Restricción inválida" }); return; }
        const kq = "semrest_" + obra; const qv = (await leer(H, kq)) || { items: [] }; const rests = qv.items || []; const r = rests.find((x) => x.id === idR);
        if (!r) { res.status(404).json({ error: "No existe esa restricción" }); return; }
        if (b.chk && Number(b.base) > 0 && Number(r.ed || r.t || 0) > Number(b.base)) { res.status(409).json({ ok: false, error: "viejo", msg: "La restricción cambió mientras tanto. Revisala antes de volver a guardar.", rest: r }); return; }
        const ahora = Date.now(), por = cutR(b.por, 80) || (quien === "dir" ? "Dirección" : "Jefatura"), rol = quien === "dir" ? "Dirección" : "Jefatura";
        const fotosR = (Array.isArray(b.adjuntos) ? b.adjuntos : []).map((f) => (f && typeof f === "object" ? f.u : f)).filter((u) => typeof u === "string" && (u.startsWith(NEW_PUB) || u.startsWith(OLD_PUB))).map((u) => u.slice(0, 600)).slice(0, 10);
        if (r.estado === "resuelta" || r.estado === "cerrada") { res.status(409).json({ ok: false, error: "ya_resuelta", rest: r }); return; }
        if (b.op === "plan_rest_resolver") {
          const txt = cutR(b.txt, 800); if (!txt && !fotosR.length) { res.status(400).json({ error: "Escribí la respuesta o adjuntá el plano" }); return; }
          r.estado = "resuelta"; r.res = { t: ahora, por, rol, txt, fotos: fotosR }; r.ed = ahora;
          r.hist = (r.hist || []).concat([{ t: ahora, por, rol, acc: "resolvió", txt, fotos: fotosR }]).slice(-60);
        } else {
          const para = b.para === "estudio" ? "estudio" : b.para === "direccion" ? "direccion" : ""; if (!para) { res.status(400).json({ error: "Elegí a quién se lo pedís" }); return; }
          if (para === "direccion" && quien === "dir") { res.status(400).json({ error: "Ya es de Dirección" }); return; }
          if (r.estado === "escalada" && r.esc && r.esc.a === para) { res.status(409).json({ ok: false, error: "ya_pedida", rest: r }); return; }
          const nota = cutR(b.txt, 800), dest = para === "estudio" ? "al estudio" : "a la Dirección";
          r.estado = "escalada"; r.esc = { a: para, t: ahora, por, rol, consulta: cutR(b.consulta, 60) || (r.esc && r.esc.consulta) || "" }; r.ed = ahora;
          const ev = [{ t: ahora, por, rol, acc: "lo pidió " + dest, a: para }]; // el contratista ve a quién se lo pidió y cuándo; el texto y los adjuntos del pedido quedan solo para la jefatura
          if (nota || fotosR.length) ev.push({ t: ahora, por, rol, acc: "detalle del pedido " + dest, txt: nota, fotos: fotosR, interno: true });
          r.hist = (r.hist || []).concat(ev).slice(-60);
        }
        const i0 = rests.findIndex((x) => x.id === idR); rests[i0] = r;
        await escribir(H, kq, { items: rests.slice(-1500) });
        res.status(200).json({ ok: true, rest: r }); return;
      }
      if (b.op === "sem_list") { const v = await leer(H, claveSem); const g = await leer(H, "semcts"); res.status(200).json({ ok: true, items: (v && v.items) || [], cts: (g && g.items) || [] }); return; }
      if (b.op === "sem_ct_add") { // SEM-02 · 4: «Otro…» → nombre (y rubro) que queda para todas las obras
        if (quien === "aud") { res.status(403).json({ error: "Sin permiso" }); return; }
        const nombre = sStr(b.nombre, 80).trim(), rubro = sStr(b.rubro, 60).trim(); if (nombre.length < 2) { res.status(400).json({ error: "Escribí el nombre" }); return; }
        const reg0 = ((await leer(H, "ctcods")) || {}).items || []; const conApp = reg0.find((c) => c.obra === obra && nrmC(c.nombre) === nrmC(nombre));
        const g = (await leer(H, "semcts")) || { items: [] }; let it = (g.items || []).find((x) => nrmC(x.nombre) === nrmC(nombre));
        if (conApp) { res.status(200).json({ ok: true, ct: { id: conApp.id, nombre: conApp.nombre, app: true }, cts: g.items || [] }); return; }
        if (!it) { it = { id: "n_" + nrmC(nombre).slice(0, 24) + "_" + Math.random().toString(36).slice(2, 6), nombre, rubro, t: Date.now() }; g.items = (g.items || []).concat([it]).slice(-600); await escribir(H, "semcts", g); }
        else if (rubro && !it.rubro) { it.rubro = rubro; await escribir(H, "semcts", g); }
        res.status(200).json({ ok: true, ct: conApp ? { id: conApp.id, nombre: conApp.nombre, app: true } : { id: it.id, nombre: it.nombre, rubro: it.rubro || "" }, cts: g.items }); return;
      }
      if (b.op === "sem_save") {
        const v = await leer(H, claveSem); let items = (v && v.items) || []; const q = b.semana || {}; const prev = items.find((x) => x.id === String(q.id || ""));
        const w = limpiarSem(q, prev); if (!w.id || !w.desde) { res.status(400).json({ error: "Semana inválida" }); return; }
        // 49-1b: un envío que esperó en la cola (chk) trae `base` = el editado que el aparato vio; si el servidor ya tiene algo más nuevo, no se pisa
        if (b.chk && Number(b.base) > 0 && prev && Number(prev.editado) > Number(b.base)) { res.status(409).json({ ok: false, error: "viejo", msg: "El servidor ya tiene una copia más nueva. Revisala antes de volver a subir este cambio." }); return; }
        const otra = items.find((x) => x.id !== w.id && x.desde === w.desde); if (otra) { res.status(409).json({ ok: false, error: "dup", id: otra.id }); return; }
        const infs = ((await leer(H, clave)) || {}).items || []; const viejo = infs.find((x) => x.desde === w.desde && x.sw !== w.id);
        if (viejo) { res.status(409).json({ ok: false, error: "dup_inf", id: viejo.id, msg: "Esa semana ya tiene un informe con el formato anterior. No puede haber informe viejo y Semana de obra en la misma semana." }); return; }
        const reg = [];
        const respondida = (x) => (x.tareas || []).some((t) => t.rta || t.final);
        const reabre = !!(prev && prev.est === "cerrada" && b.reabrir);
        // SEM-02 · 3: plan, seguimiento y cierre se cargan SOLO desde Jefatura. Dirección solo reabre (o elimina) una semana.
        if (quien === "dir" && !reabre) { res.status(403).json({ ok: false, error: "solo_jefatura", msg: "El plan, el seguimiento y el cierre se cargan desde el panel de Jefatura. Dirección los ve en modo lectura." }); return; }
        if (prev && prev.est === "cerrada") {
          if (!b.reabrir) { res.status(409).json({ ok: false, error: "cerrada", msg: "La semana ya está cerrada. Para corregirla hay que reabrirla." }); return; }
          if (quien !== "dir" && respondida(prev)) { res.status(403).json({ ok: false, error: "respondida", msg: "Los contratistas ya respondieron esa semana: solo Dirección la puede reabrir." }); return; }
          // «Reabrir para corregir»: la semana vuelve editable con todo lo cargado; se deshace lo que el cierre aplicó
          const ap = (prev.cierre && prev.cierre.ap) || {}; const base = JSON.parse(JSON.stringify(prev));
          Object.keys(w).forEach((k) => { delete w[k]; }); Object.assign(w, base);
          w.est = "pub"; w.reab = (prev.reab || []).concat([{ t: Date.now(), por: quienTxt }]).slice(-20); w.cierre = undefined; w.editado = Date.now();
          w.tareas.forEach((t) => { delete t.rta; delete t.final; }); // se anula el pedido de respuesta y las causas en discusión
          reg.push({ obra, campos: ["Semana de obra N° " + (w.n || "")], res: "ok", accion: "reabrir semana", antes: "cerrada", despues: "abierta · se sacó el informe, " + (ap.avances || 0) + " de Avances y el avance de " + ((ap.tareas || []).length) + " tareas del conforme; las tarjetas cerradas por ese cierre se reabren" });
        }
        { // SEM-02 · 3: nada de presentismo, «se trabajó hoy» ni lluvia en días que todavía no llegaron
          const hoyAR = Math.floor((Date.now() - 108e5) / 864e5) * 864e5;
          [0, 1, 2, 3, 4].forEach((k) => { if (w.desde + k * 864e5 > hoyAR) { w.tareas.forEach((t) => { if (t.dias) delete t.dias[k]; }); if (w.pres) delete w.pres[k]; if (w.lluvia) delete w.lluvia[k]; } });
        }
        if (w.est === "cerrada") {
          const falta = []; const plan = w.tareas.filter((t) => !t.extra);
          if (plan.some((t) => !t.res) || w.tareas.some((t) => !t.res)) falta.push("el estado de cada tarea");
          if (w.tareas.some((t) => (t.res === "par" || t.res === "no") && !t.causa)) falta.push("la causa de las parciales o no cumplidas");
          if (w.tareas.some((t) => t.res === "par" && (t.pct == null || t.pct < 1 || t.pct > 99))) falta.push("el % de las parciales (entre 1 y 99)");
          if (!w.fotos.length) falta.push("al menos una foto"); if (!w.pasos.length) falta.push("al menos un próximo paso");
          if (!w.tareas.length) falta.push("al menos una tarea");
          if (falta.length) { res.status(400).json({ ok: false, error: "Falta " + falta.join(", ") + "." }); return; }
          w.cierre = { t: Date.now(), por: quienTxt }; if (!w.pub) w.pub = { t: Date.now(), por: quienTxt };
          const cronoV = await leer(H, "crono_" + obra).catch(() => null); const infW = informeDeSemana(w, cronoV && (Array.isArray(cronoV.tasks) ? cronoV.tasks : Array.isArray(cronoV.tareas) ? cronoV.tareas : [])); await ponerInforme(infW);
          // registro de lo que este cierre aplicó, para poder deshacerlo exacto (SEM-02 · 6)
          w.cierre.ap = { informe: infW.id, avances: Object.keys(infW.fotos.reduce((g, f) => { g[dia(f.f)] = 1; return g; }, {})).length, tareas: infW.tareas.map((x) => ({ tid: x.tid, av: x.av, fin: x.fin || 0 })), lluvia: infW.lluvia, trab: infW.trab };
          reg.push({ obra, campos: ["Semana de obra N° " + (w.n || "")], res: "ok", accion: "cerrar semana", antes: "abierta", despues: "cerrada" });
        } else if (w.est === "pub") {
          if (!w.pub) w.pub = { t: Date.now(), por: quienTxt };
          else if (prev && prev.est === "pub") { // cambios al plan ya publicado: queda a quién avisar
            const antes = new Map((prev.tareas || []).map((t) => [t.id, t])), cts = new Set();
            w.tareas.forEach((t) => { const a = antes.get(t.id); if (!a || a.txt !== t.txt || a.ct !== t.ct || a.obj !== t.obj || a.objPct !== t.objPct) cts.add(t.ct); }); (prev.tareas || []).forEach((t) => { if (!w.tareas.some((x) => x.id === t.id)) cts.add(t.ct); });
            if (cts.size) w.cambios = (prev.cambios || []).concat([{ t: Date.now(), por: quienTxt, cts: [...cts].filter(Boolean) }]).slice(-30);
            // pedido #26: lo que se agrega o se quita del plan después del miércoles queda en el historial (y cuenta aparte en el cumplimiento)
            if (Date.now() - 108e5 >= w.desde + 3 * 864e5) {
              const hs = [], ahora = Date.now();
              w.tareas.forEach((t) => { if (!antes.has(t.id) && !t.extra) { if (!t.tarde) t.tarde = ahora; hs.push({ t: ahora, por: quienTxt, acc: "agregada", txt: t.txt, ctN: t.ctN || "" }); } });
              (prev.tareas || []).forEach((t) => { if (!t.extra && !w.tareas.some((x) => x.id === t.id)) hs.push({ t: ahora, por: quienTxt, acc: "quitada", txt: t.txt, ctN: t.ctN || "" }); });
              if (hs.length) w.hist = (prev.hist || []).concat(hs).slice(-60);
            }
          }
          if (prev && prev.est === "cerrada") { const { quedan } = await quitarAv("sw" + w.id); await escribir(H, claveAv, { items: quedan }); await escribir(H, clave, { items: infs.filter((x) => x.id !== "sw" + w.id) }); }
        }
        items = items.filter((x) => x.id !== w.id); items.push(w); items = items.sort((x, y) => x.desde - y.desde).slice(-400); await escribir(H, claveSem, { items });
        if (reg.length) { try { await registrar(H, reg, { rol: quien, nom: quienTxt, panel: "Semana de obra" }, sStr(b.build, 20), req); } catch (e) {} }
        res.status(200).json({ ok: true, semana: w }); return;
      }
      if (b.op === "sem_del") { // SEM-02 · 6: eliminar una semana (cerrada o con el plan publicado) deshaciendo todo lo que generó
        const v = await leer(H, claveSem); const items = (v && v.items) || []; const x = items.find((y) => y.id === String(b.id || "")); if (!x) { res.status(200).json({ ok: true }); return; }
        if (quien === "aud") { res.status(403).json({ error: "Sin permiso" }); return; }
        if (quien !== "dir" && (x.tareas || []).some((t) => t.rta || t.final)) { res.status(403).json({ ok: false, error: "respondida", msg: "Los contratistas ya respondieron esa semana: solo Dirección la puede eliminar." }); return; }
        await escribir(H, claveSem, { items: items.filter((y) => y.id !== x.id) });
        let nAv = 0;
        if (x.est === "cerrada") { const infs = ((await leer(H, clave)) || {}).items || []; await escribir(H, clave, { items: infs.filter((y) => y.id !== "sw" + x.id) }); const { items: todos, quedan } = await quitarAv("sw" + x.id); nAv = todos.length - quedan.length; await escribir(H, claveAv, { items: quedan }); }
        try { await registrar(H, [{ obra, campos: ["Semana de obra N° " + (x.n || "")], res: "ok", accion: x.est === "cerrada" ? "eliminar informe semanal" : "descartar plan de la semana", antes: x.est === "cerrada" ? "cerrada" : x.est === "pub" ? "plan publicado" : "borrador", despues: x.est === "cerrada" ? "eliminada · se sacó el informe, " + nAv + " de Avances y el avance de " + (((x.cierre || {}).ap || {}).tareas || []).length + " tareas del conforme; las tarjetas cerradas por ese cierre se reabren; se anularon las respuestas de contratistas" : "eliminada" }], { rol: quien, nom: quienTxt, panel: "Semana de obra" }, sStr(b.build, 20), req); } catch (e) {}
        res.status(200).json({ ok: true }); return;
      }
      if (b.op.startsWith("sem_")) { res.status(400).json({ error: "Operación inválida" }); return; }
      if (quien === "aud") { res.status(403).json({ error: "No autorizado" }); return; }
      if (b.op === "inf_save") {
        const q = b.informe || {};
        const id = String(q.id || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
        if (!id) { res.status(400).json({ error: "Informe inválido" }); return; }
        const num = (x, lo, hi) => Math.min(hi, Math.max(lo, Number(x) || 0));
        const str = (x, n) => String(x == null ? "" : x).slice(0, n);
        const fotos = (Array.isArray(q.fotos) ? q.fotos : [])
          .filter((f) => f && typeof f.u === "string" && (f.u.startsWith(NEW_PUB) || f.u.startsWith(OLD_PUB)))
          .map((f) => ({ u: f.u, f: Number(f.f) > 0 && Number(f.f) <= Date.now() + 36e5 ? Number(f.f) : Date.now() }))
          .slice(0, 40);
        const inf = {
          id, n: num(q.n, 1, 9999), desde: num(q.desde, 0, 4e12), hasta: num(q.hasta, 0, 4e12),
          etapa: str(q.etapa, 80), av: num(q.av, 0, 100), avPlan: num(q.avPlan, 0, 100), trab: num(q.trab, 0, 7), lluvia: num(q.lluvia, 0, 7),
          dot: num(q.dot, 0, 9999), fin: str(q.fin, 40),
          v: num(q.v, 0, 9), cierre: num(q.cierre, 0, 4e12),
          tareas: (Array.isArray(q.tareas) ? q.tareas : []).slice(0, 150).map((t) => ({
            tid: str(t.tid, 60), name: str(t.name, 120).trim() || "Tarea sin nombre", equipo: str(t.equipo, 80), fase: num(t.fase, 0, 9), etapa: str(t.etapa, 80), nivel: str(t.nivel, 40), tipo: str(t.tipo, 20),
            av: (t.av === null || t.av === undefined || t.av === "") ? null : num(t.av, 0, 100), previsto: num(t.previsto, 0, 100),
            estado: str(t.estado, 20), causa: str(t.causa, 120), causaTxt: str(t.causaTxt, 200), resp: str(t.resp, 40), desdeF: num(t.desdeF, 0, 4e12), card: str(t.card, 200),
            vinc: (Array.isArray(t.vinc) ? t.vinc : []).slice(0, 12).map((x) => str(x, 60)), add: !!t.add,
            sd: !!t.sd,
            nueva: t.nueva && typeof t.nueva === "object" ? { name: str(t.nueva.name, 120), etapa: str(t.nueva.etapa, 80) } : undefined,
          })),
          ejecutados: str(q.ejecutados, 6000), proxima: str(q.proxima, 4000), obs: str(q.obs, 4000), resumen: str(q.resumen, 4000),
          fotos, fecha: num(q.fecha, 0, 4e12), autor: quien === "dir" ? "Dirección" : "Jefatura de obra", editado: Date.now(),
        };
        if (!inf.ejecutados || !fotos.length) { res.status(400).json({ error: "El informe necesita lo ejecutado y al menos una foto" }); return; }
        const v = await leer(H, clave);
        // 49-1b: un envío que esperó en la cola (chk) trae `base` = el editado que el aparato vio; si el servidor ya tiene algo más nuevo, no se pisa
        { const ex = ((v && v.items) || []).find((x) => x.id === id); if (b.chk && Number(b.base) > 0 && ex && Number(ex.editado) > Number(b.base)) { res.status(409).json({ ok: false, error: "viejo", msg: "El servidor ya tiene una copia más nueva. Revisala antes de volver a subir este cambio." }); return; } }
        // Pedido 64 B: marca «editado» (solo si la pantalla lo pide al editar uno ya subido; se conserva en guardados siguientes)
        { const ex0 = ((v && v.items) || []).find((x) => x.id === id); if (ex0 && ex0.edita) inf.edita = ex0.edita; if (ex0 && b.edicion) inf.edita = { t: inf.editado, por: quien === "dir" ? "Dirección" : "Jefatura de obra" }; }
        const semDe = (((await leer(H, "semanas_" + obra)) || {}).items || []).find((x) => x.desde === inf.desde);
        if (semDe) { res.status(409).json({ ok: false, error: "sem", msg: "Esa semana ya tiene una Semana de obra: el informe sale de ahí." }); return; }
        const choque = ((v && v.items) || []).find((x) => x.id !== id && x.desde === inf.desde);
        if (choque && String(b.reemplazar || "") !== choque.id) { res.status(409).json({ ok: false, error: "dup", id: choque.id }); return; }
        if (choque) { const { quedan: q2 } = await quitarAv(choque.id); await escribir(H, claveAv, { items: q2 }); }
        let items = ((v && v.items) || []).filter((x) => x.id !== id && x.desde !== inf.desde);
        items.push(inf);
        items = items.sort((x, y) => x.desde - y.desde).slice(-300);
        await escribir(H, clave, { items });
        // los avances de este informe se rearman: una entrada por día de foto, con el resumen del informe
        const { items: avPrev, quedan } = await quitarAv(id);
        const prevRes = {};
        avPrev.filter((x) => x.inf === id).forEach((x) => { if (x.resumen) prevRes[x.fotos && x.fotos[0] ? x.fotos[0] : x.id] = x.resumen; });
        const grupos = {};
        fotos.forEach((f) => { (grupos[dia(f.f)] = grupos[dia(f.f)] || []).push(f); });
        const dias = Object.keys(grupos).sort();
        const corto = inf.ejecutados.replace(/\s+/g, " ").trim().slice(0, 420);
        const nuevos = dias.map((dk, k) => {
          const fs = grupos[dk];
          const ts = Math.min(...fs.map((f) => f.f));
          const it = { id: "av" + id + "_" + dk.replace(/-/g, ""), fecha: ts, sector: inf.etapa, txt: k === dias.length - 1 ? corto : "", autor: inf.autor, fotos: fs.map((f) => f.u), inf: id };
          const rr = prevRes[it.fotos[0]]; if (rr) it.resumen = rr;
          return it;
        });
        await escribir(H, claveAv, { items: [...quedan, ...nuevos].sort((x, y) => x.fecha - y.fecha).slice(-500) });
        res.status(200).json({ ok: true, informe: inf, avances: nuevos.map((x) => x.id) });
        return;
      }
      if (b.op === "inf_del") {
        const id = String(b.id || "");
        const v = await leer(H, clave);
        await escribir(H, clave, { items: ((v && v.items) || []).filter((x) => x.id !== id) });
        const { quedan } = await quitarAv(id);
        await escribir(H, claveAv, { items: quedan });
        res.status(200).json({ ok: true });
        return;
      }
    }

    // ===== avances de obra con fotos =====
    if (typeof b.op === "string" && b.op.startsWith("av_")) {
      const obra = String(b.obra || "");
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(obra)) { res.status(400).json({ error: "Obra inválida" }); return; }
      const clave = "avances_" + obra;
      if (b.op === "av_list") {
        if (!(await puertaCred(cods, b.cred, obra, b.op, res, ["dir", "jefe", "est", "aud", "cli", "prop"]))) return;
        const v = await leer(H, clave);
        let its = (v && v.items) || [];
        // pedido #113 · 8.1: con código de propietario solo sale lo preparado para él (texto corto y hasta 4 fotos)
        if ((b.cred || {}).rol === "cli" || ((b.cred || {}).rol === "prop" && modoExigir() === 1)) its = its.filter((x) => x && ((x.pf || []).length || x.pt)).map((x) => ({ id: x.id, fecha: x.fecha, sw: x.sw ? 1 : 0, pt: x.pt || "", pf: (x.pf || []).slice(0, 4) }));
        res.status(200).json({ items: its });
        return;
      }
      // el resto exige código de Dirección o de la jefatura de esa obra
      const cr = b.cred || {};
      let quien = "";
      if (cr.rol === "dir" && dirOk(cr.codigo)) quien = "dir";
      else if (cr.rol === "jefe" && norm(cr.codigo) && norm((cods.obras[obra] || {}).j) === norm(cr.codigo)) quien = "jefe";
      // pedido #95: el director de obra y el estudio solo pueden subir fotos (av_foto) para su obra
      else if (cr.rol === "est" && b.op === "av_foto" && norm(cr.codigo) && norm((cods.obras[obra] || {}).e) === norm(cr.codigo)) quien = "est";
      else if (cr.rol === "dob" && b.op === "av_foto" && (cods.obras || {})[obra]) { const dv = (await leer(H, "dobra_" + obra)) || {}; if ((typeof dv.tok === "string" && dv.tok.length >= 16 && String(cr.codigo || "") === dv.tok) || (dv.abierto !== false && String(cr.codigo || "") === "LIBRE")) quien = "dob"; }
      if (!quien) { await pausa(600); res.status(403).json({ error: "Volvé a ingresar tu código para cargar avances." }); return; }

      if (b.op === "av_foto") {
        const m = /^data:(?:image\/(jpeg|png|webp)|application\/(pdf));base64,(.+)$/.exec(String(b.data || "")); // pedido #51: el remito puede venir en PDF
        if (!m || m[3].length > 4_000_000) { res.status(400).json({ error: "Foto inválida o muy pesada" }); return; }
        const buf = Buffer.from(m[3], "base64");
        const esPdf = !!m[2];
        const ini = (a) => buf.length > a.length && a.every((v, i) => buf[i] === v);
        const okBytes = esPdf ? ini([0x25, 0x50, 0x44, 0x46, 0x2d]) : m[1] === "jpeg" ? ini([0xff, 0xd8, 0xff]) : m[1] === "png" ? ini([0x89, 0x50, 0x4e, 0x47]) : (ini([0x52, 0x49, 0x46, 0x46]) && buf.slice(8, 12).toString() === "WEBP");
        if (!okBytes) { res.status(400).json({ error: "Foto inválida o muy pesada" }); return; }
        const mime = esPdf ? "application/pdf" : "image/" + m[1];
        const ext = esPdf ? "pdf" : m[1] === "jpeg" ? "jpg" : m[1];
        const path = `${obra}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const subir = () => fetch(`${URL_BASE}/storage/v1/object/nexo2-fotos/${path}`, {
          method: "POST", headers: { apikey: sk, Authorization: "Bearer " + sk, "Content-Type": mime, "x-upsert": "true" }, body: buf,
        });
        let r = await subir();
        if (!r.ok) {
          await fetch(`${URL_BASE}/storage/v1/bucket`, { method: "POST", headers: H, body: JSON.stringify({ id: "nexo2-fotos", name: "nexo2-fotos", public: true }) });
          r = await subir();
        }
        if (!r.ok) { res.status(502).json({ error: "No se pudo guardar la foto" }); return; }
        res.status(200).json({ url: `${URL_BASE}/storage/v1/object/public/nexo2-fotos/${path}` });
        return;
      }
      // SEM-01 · paso 6: Avances sale solo del cierre semanal. Ya no hay carga suelta de fotos ni análisis de fotos con IA; lo cargado antes queda como historial.
      // pedido #92: la carga suelta de avances (fotos de visita a obra) vuelve en todas las obras; el cierre semanal sigue aparte.
      if (b.op === "av_comparar") { res.status(200).json({ ok: true, off: true, resumen: "", texto: "" }); return; }
      if (b.op === "av_add") {
        const it = b.item || {};
        const fotos = (Array.isArray(it.fotos) ? it.fotos : []).filter((u) => typeof u === "string" && u.startsWith(NEW_PUB)).slice(0, 30);
        const item = {
          id: "av" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
          fecha: Number(it.fecha) > 0 && Number(it.fecha) <= Date.now() + 36e5 ? Number(it.fecha) : Date.now(),
          sector: String(it.sector || "").slice(0, 120),
          txt: String(it.txt || "").slice(0, 2000),
          autor: String(it.autor || (quien === "dir" ? "Dirección" : "Jefatura de obra")).slice(0, 80),
          fotos,
          man: true,
        };
        if (!item.txt && !fotos.length) { res.status(400).json({ error: "Cargá una foto o un texto" }); return; }
        const v = await leer(H, clave);
        const items = [...((v && v.items) || []), item].slice(-500);
        await escribir(H, clave, { items });
        res.status(200).json({ ok: true, item });
        return;
      }
      if (b.op === "av_resumen") {
        const key = process.env.ANTHROPIC_API_KEY;
        if (!key) { res.status(500).json({ error: "Falta ANTHROPIC_API_KEY" }); return; }
        const v = await leer(H, clave);
        const items = (v && v.items) || [];
        const i = items.findIndex((x) => x.id === b.id);
        if (i < 0) { res.status(404).json({ error: "No existe" }); return; }
        const cur = items[i];
        if (!cur.fotos || !cur.fotos.length) { res.status(200).json({ ok: true }); return; }
        const prev = items.filter((x) => x.id !== cur.id && x.fecha < cur.fecha && x.fotos && x.fotos.length).sort((p, q) => q.fecha - p.fecha)[0];
        const img = (u) => ({ type: "image", source: { type: "url", url: u } });
        const content = [];
        if (prev) { content.push({ type: "text", text: "FOTOS ANTERIORES:" }); prev.fotos.slice(0, 3).forEach((u) => content.push(img(u))); }
        content.push({ type: "text", text: prev ? "FOTOS ACTUALES:" : "FOTOS ACTUALES (no hay fotos anteriores para comparar):" });
        cur.fotos.slice(0, 4).forEach((u) => content.push(img(u)));
        const fechaTxt = (t) => new Date(t - 108e5).toISOString().slice(0, 10);
        content.push({ type: "text", text: (prev ? `Las fotos anteriores son del ${fechaTxt(prev.fecha)} y las actuales del ${fechaTxt(cur.fecha)}. ` : "") + (cur.sector ? `Sector: ${cur.sector}. ` : "") + (cur.txt ? `El jefe de obra escribió: "${cur.txt}". ` : "") + (prev ? "Resumí en 2 o 3 oraciones qué avanzó entre las fotos anteriores y las actuales y qué se ve pendiente. Si no se puede comparar, decilo." : "Describí en 2 oraciones qué se ve y en qué etapa está.") });
        const r = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
          body: JSON.stringify({
            model: "claude-sonnet-5", max_tokens: 1200,
            system: "Sos un inspector de obra civil en Argentina. Comparás fotos de avance con criterio técnico y sos honesto: no inventes lo que no se ve. Respondé en español rioplatense (vos), claro y breve, sin títulos ni listas, máximo 4 oraciones, y terminá siempre la última oración completa.",
            messages: [{ role: "user", content }],
          }),
        });
        const d = await r.json();
        const txt = d && d.content && d.content.find((c) => c.type === "text");
        if (!r.ok || !txt) { res.status(502).json({ error: "No se pudo analizar las fotos" }); return; }
        items[i] = { ...cur, resumen: txt.text.trim().slice(0, 3000) };
        const v2 = await leer(H, clave);
        const items2 = ((v2 && v2.items) || []).map((x) => (x.id === cur.id ? items[i] : x));
        await escribir(H, clave, { items: items2 });
        res.status(200).json({ ok: true, resumen: items[i].resumen });
        return;
      }
      if (b.op === "av_comparar") {
        const key = process.env.ANTHROPIC_API_KEY;
        if (!key) { res.status(500).json({ error: "Falta ANTHROPIC_API_KEY" }); return; }
        const v = await leer(H, clave);
        const items = (v && v.items) || [];
        const cur = items.find((x) => x.id === b.id);
        if (!cur) { res.status(404).json({ error: "No existe el avance" }); return; }
        if (!cur.fotos || !cur.fotos.length) { res.status(200).json({ ok: false, error: "Este avance no tiene fotos para comparar." }); return; }
        const prev = items.filter((x) => x.id !== cur.id && x.fecha < cur.fecha && x.fotos && x.fotos.length).sort((p, q) => q.fecha - p.fecha)[0];
        if (!prev) { res.status(200).json({ ok: false, error: "No hay fotos anteriores de esta obra para comparar." }); return; }
        const img = (u) => ({ type: "image", source: { type: "url", url: u } });
        const fechaTxt = (t) => new Date(t - 108e5).toISOString().slice(0, 10);
        const content = [{ type: "text", text: "FOTOS ANTERIORES (" + fechaTxt(prev.fecha) + "):" }];
        prev.fotos.slice(0, 3).forEach((u) => content.push(img(u)));
        content.push({ type: "text", text: "FOTOS ACTUALES (" + fechaTxt(cur.fecha) + "):" });
        cur.fotos.slice(0, 4).forEach((u) => content.push(img(u)));
        content.push({ type: "text", text: `Las fotos anteriores son del ${fechaTxt(prev.fecha)} y las actuales del ${fechaTxt(cur.fecha)}. ` + (cur.sector ? `Sector: ${cur.sector}. ` : "") + (cur.txt ? `El jefe de obra escribió: "${cur.txt}". ` : "") + "Resumí en 2 o 3 oraciones qué cambió y qué avance se ve entre las fotos anteriores y las actuales, y qué se ve pendiente. Si no se puede comparar, decilo." });
        const r = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
          body: JSON.stringify({
            model: "claude-sonnet-5", max_tokens: 1200,
            system: "Sos un inspector de obra civil en Argentina. Comparás fotos de avance con criterio técnico y sos honesto: no inventes lo que no se ve. Respondé en español rioplatense (vos), claro y breve, sin títulos ni listas, máximo 4 oraciones, y terminá siempre la última oración completa.",
            messages: [{ role: "user", content }],
          }),
        });
        const d = await r.json();
        const txt = d && d.content && d.content.find((c) => c.type === "text");
        if (!r.ok || !txt) { res.status(502).json({ error: "No se pudo analizar las fotos" }); return; }
        // es una sugerencia: no se guarda hasta que el usuario la confirme
        res.status(200).json({ ok: true, texto: txt.text.trim().slice(0, 3000), previo: { id: prev.id, fecha: prev.fecha }, actual: { id: cur.id, fecha: cur.fecha } });
        return;
      }
      if (b.op === "av_edit") {
        if (quien === "dir") { res.status(403).json({ error: "Dirección no edita ni borra avances." }); return; }
        const it = b.item || {};
        const v = await leer(H, clave);
        const items = (v && v.items) || [];
        const i = items.findIndex((x) => x.id === b.id);
        if (i < 0) { res.status(404).json({ error: "No existe el avance" }); return; }
        const fotos = (Array.isArray(it.fotos) ? it.fotos : []).filter((u) => typeof u === "string" && (u.startsWith(NEW_PUB) || u.startsWith(OLD_PUB))).slice(0, 30);
        const nuevo = { ...items[i], sector: String(it.sector || "").slice(0, 120), txt: String(it.txt || "").slice(0, 2000), fotos, editado: Date.now() };
        if (Number(it.fecha) > 0 && Number(it.fecha) <= Date.now() + 36e5) nuevo.fecha = Number(it.fecha);
        if (typeof it.resumen === "string") nuevo.resumen = it.resumen.replace(/\s+/g, " ").trim().slice(0, 4000);
        if (!nuevo.txt && !fotos.length && !nuevo.resumen) { res.status(400).json({ error: "El avance quedaría vacío" }); return; }
        items[i] = nuevo;
        await escribir(H, clave, { items });
        res.status(200).json({ ok: true, item: nuevo });
        return;
      }
      if (b.op === "av_del") {
        if (quien === "dir") { res.status(403).json({ error: "Dirección no edita ni borra avances." }); return; }
        const v = await leer(H, clave);
        const items = ((v && v.items) || []).filter((x) => x.id !== b.id);
        await escribir(H, clave, { items });
        res.status(200).json({ ok: true });
        return;
      }
    }
    res.status(400).json({ error: "Operación inválida" });
  } catch (e) {
    res.status(500).json({ error: "Error del servidor" });
  }
}
