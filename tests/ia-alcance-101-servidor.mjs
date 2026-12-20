// Parte servidor de la prueba #101 T6-T7: fetch simulado (sin red) contra api/nexo2.js (ens_get) y api/mcp-apps.js (link personal).
import crypto from "crypto";
process.env.SUPABASE_URL = "http://sim.local"; process.env.SUPABASE_SERVICE_KEY = "sim"; process.env.NEXO_DIR_CODE = "DIRSIM1";
const norm = (t) => String(t || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const huella = (c) => crypto.createHash("sha256").update("c:" + norm(c)).digest("hex").slice(0, 16);
const ctRows = (obra, ctId, ctNom) => ({ items: [{ id: "r-" + obra, num: obra === "o1" ? "0001" : "0002", tipo: "material", titulo: "Reclamo de " + obra, estado: "abierto", creado: Date.now(), ctId, ctNombre: ctNom, obra, hist: [], tipo_: 1 }] });
const DB = {
  codigos: { v: JSON.stringify({ dir: "DIRSIM1", obras: { o1: { j: "JEFE1", e: "EST1", a: "AUD1", clave: "PROP1" }, o2: { j: "JEFE2", e: "EST2", a: "AUD2", clave: "PROP2" }, o3: { j: "JEFE2", e: "EST3", a: "AUD3", clave: "PROP3" } } }) },
  ctcods: { items: [{ id: "ct1", cod: "CT-UNO", nombre: "Plomeria Uno", rubro: "Plomería", obra: "o1", obraNombre: "Castores 475" }, { id: "ct2", cod: "CT-DOS", nombre: "Gas Dos", rubro: "Gas", obra: "o2", obraNombre: "Golf 293" }] },
  mcptok: { items: [] },
  enseres: { tipos: [{ id: "puntales", n: "Puntales" }], items: [{ id: "e1", tipo: "puntales", cant: 5, ubic: "Golf 293" }], pedidos: [
    { id: "p1", obra: "o1", tipo: "puntales", cant: 10, estado: "pendiente" }, { id: "p2", obra: "o2", tipo: "puntales", cant: 99, estado: "pendiente", pidio: "Otro jefe" }], inv: [] },
  snap_o1: { nombre: "Castores 475", info: { avance: 40 }, t: 1 }, snap_o2: { nombre: "Golf 293", info: { avance: 55 }, t: 1 }, snap_o3: { nombre: "Puentes 246", info: { avance: 70 }, t: 1 },
  ctrec_o1: ctRows("o1", "ct1", "Plomeria Uno"), ctrec_o2: ctRows("o2", "ct2", "Gas Dos"),
};
const claves = [["jefe", "JEFE1"], ["est", "EST1"], ["aud", "AUD1"], ["prop", "PROP1"]];
const linkKeys = {};
claves.forEach(([rol, cod], i) => { const k = "k".repeat(19) + String(i) + "abcdefghij"; linkKeys[rol] = k; DB.mcptok.items.push({ id: "t" + i, rol, obra: "o1", h: crypto.createHash("sha256").update("u:" + k).digest("hex"), ch: huella(cod), nombre: rol }); });
{ const k = "z".repeat(25); linkKeys.ct = k; DB.mcptok.items.push({ id: "tct", rol: "ct", ctId: "ct1", h: crypto.createHash("sha256").update("u:" + k).digest("hex"), ch: huella("CT-UNO"), nombre: "ct" }); }
globalThis.fetch = async (url, o) => {
  const u = new URL(url); const c = u.searchParams.get("clave") || "";
  let rows = [];
  if (c.startsWith("eq.")) { const k = decodeURIComponent(c.slice(3)); if (DB[k] !== undefined) rows = [{ clave: k, valor: DB[k], actualizado: 1 }]; }
  else if (c.startsWith("like.")) { const p = c.slice(5).replace(/\*$/, ""); rows = Object.keys(DB).filter((k) => k.startsWith(p)).map((k) => ({ clave: k, valor: DB[k], actualizado: 1 })); }
  if (o && o.method === "POST") return { ok: true, status: 201, json: async () => [], text: async () => "" };
  return { ok: true, status: 200, json: async () => rows, text: async () => JSON.stringify(rows) };
};
const res = () => { const r = { code: 200, body: null, setHeader() { return r; }, status(x) { r.code = x; return r; }, json(x) { r.body = x; return r; }, send(x) { r.body = x; return r; }, end() { return r; } }; return r; };
export default async function (ok) {
  const nexo2 = (await import("../api/nexo2.js")).default, mcp = (await import("../api/mcp-apps.js")).default;
  // 1) ens_get: la jefatura de o1 no recibe los pedidos de enseres de otras obras
  { const r = res(); await nexo2({ method: "POST", headers: { host: "x" }, query: {}, body: { op: "ens_get", obra: "o1", cred: { rol: "jefe", codigo: "JEFE1" } } }, r);
    ok(r.body && r.body.ok && r.body.pedidos.length === 1 && r.body.pedidos[0].obra === "o1", "ens_get jefe: " + JSON.stringify(r.body && r.body.pedidos));
    ok(r.body.items.length === 1, "ens_get jefe sigue viendo el stock de enseres de todas las obras (excepción)"); }
  { const r = res(); await nexo2({ method: "POST", headers: { host: "x" }, query: {}, body: { op: "ens_get", obra: "o1", cred: { rol: "dir", codigo: "DIRSIM1" } } }, r);
    ok(r.body && r.body.pedidos.length === 2, "ens_get dirección ve todos los pedidos"); }
  // 2) ens_inv_list: aún devuelve solo campos públicos
  // 3) link personal (MCP) de cada rol pidiendo una obra ajena
  const llamar = async (rol, name, args) => { const r = res(); await mcp({ method: "POST", query: { app: "u", k: linkKeys[rol] }, body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } } }, r); return r.body && r.body.result ? r.body.result.content[0].text : JSON.stringify(r.body); };
  for (const rol of ["jefe", "est", "aud", "prop", "ct"]) {
    const prop = await llamar(rol, "mis_obras", {});
    ok(!/Golf|Puentes/.test(prop) && /Castores/.test(prop), `${rol} mis_obras: ${prop.slice(0, 150)}`);
    for (const aj of ["Golf 293", "Puentes 246", "golf", "lote 246"]) {
      const t = await llamar(rol, "estado_obra", { obra: aj });
      ok(t === "No tengo acceso a esa obra.", `${rol} estado_obra "${aj}": ${t.slice(0, 150)}`);
      if (["jefe", "ct"].includes(rol)) { const q = await llamar(rol, "reclamos", { obra: aj }); ok(q === "No tengo acceso a esa obra.", `${rol} reclamos "${aj}": ${q.slice(0, 120)}`); }
      if (["aud", "prop"].includes(rol)) { const q = await llamar(rol, "constancias", { obra: aj }); ok(q === "No tengo acceso a esa obra.", `${rol} constancias "${aj}": ${q.slice(0, 120)}`); }
    }
    for (const prohibida of ["novedades", "buscar", "revision_planos"]) { const t = await llamar(rol, prohibida, { texto: "Golf", obra: "Golf" }); ok(/No se pudo|habilitada/.test(t), `${rol} ${prohibida} debería estar bloqueada: ${t.slice(0, 100)}`); }
    if (["jefe", "ct"].includes(rol)) { const t = await llamar(rol, "reclamos", {}); ok(!/Golf|Reclamo de o2/.test(t), `${rol} reclamos sin obra mezcla obras: ${t.slice(0, 200)}`); const d = await llamar(rol, "reclamo", { num: "0002" }); ok(/No encontré/.test(d), `${rol} reclamo N° 0002 (ajeno): ${d.slice(0, 120)}`); }
    if (rol === "jefe") { const d = await llamar(rol, "responder_reclamo", { num: "0002", respuesta: "x", confirmado: true }); ok(/No encontré/.test(d), `jefe responder reclamo ajeno: ${d.slice(0, 120)}`); }
    if (rol === "ct") { const d = await llamar(rol, "cargar_reclamo", { obra: "Golf 293", que_pasa: "x", confirmado: true }); ok(d === "No tengo acceso a esa obra.", `ct cargar_reclamo ajeno: ${d.slice(0, 120)}`); }
  }
}
