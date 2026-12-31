// Prueba #142 T3a: alerta24 no sale hacia contratista/estudio/auditoria/propietario; Dirección y Jefatura la reciben (fetch simulado, códigos inventados).
process.env.SUPABASE_URL = "http://sim.local"; process.env.SUPABASE_SERVICE_KEY = "sim"; process.env.NEXO_DIR_CODE = "DIRSIM1";
const A = { t: 1700000000000 };
const DB = {
  codigos: { v: JSON.stringify({ dir: "DIRSIM1", obras: { o1: { j: "JEFE1", e: "EST1", a: "AUD1", clave: "PROP1" } } }) },
  ctcods: { items: [{ id: "ct1", cod: "CT-UNO", nombre: "Plomeria Uno", rubro: "Plomería", obra: "o1" }], nro: 5 },
  ctrec_o1: { items: [
    { id: "r1", obra: "o1", ctId: "ct1", num: "0010", titulo: "Reclamo", recl: { cat: "otra" }, estado: "abierto", creado: 1, alerta24: A, hist: [] },
    { id: "p1", obra: "o1", ctId: "ct1", ped: true, pnum: 1, num: "0011", titulo: "Pedido", pasa: { a: "est" }, estado: "abierto", alerta24: A, hist: [] },
    { id: "n1", obra: "o1", ctId: "ct1", tipo: "noconv", apr: { fase: "dir" }, num: "0012", titulo: "Constancia", nc: { prop: true }, estado: "abierto", alerta24: A, hist: [] } ] },
};
globalThis.fetch = async (url, o) => {
  const u = new URL(url); const c = u.searchParams.get("clave") || ""; let rows = [];
  if (o && o.method === "POST") { const j = JSON.parse(o.body); (Array.isArray(j) ? j : [j]).forEach((r) => { DB[r.clave] = r.valor; }); return { ok: true, status: 201, json: async () => [], text: async () => "" }; }
  if (c.startsWith("eq.")) { const k = decodeURIComponent(c.slice(3)); if (DB[k] !== undefined) rows = [{ clave: k, valor: DB[k], actualizado: 1 }]; }
  else if (c.startsWith("like.")) { const p = c.slice(5).replace(/\*$/, ""); rows = Object.keys(DB).filter((k) => k.startsWith(p)).map((k) => ({ clave: k, valor: DB[k], actualizado: 1 })); }
  return { ok: true, status: 200, json: async () => rows, text: async () => JSON.stringify(rows) };
};
const res = () => { const r = { code: 200, body: null, setHeader() { return r; }, status(x) { r.code = x; return r; }, json(x) { r.body = x; return r; }, send(x) { r.body = x; return r; }, end() { return r; } }; return r; };
const nexo2 = (await import("../api/nexo2.js")).default; let mal = 0;
const ok = (c, m) => { console.log((c ? "OK  " : "MAL ") + m); if (!c) mal++; };
const op = async (o, cred, extra) => { const r = res(); await nexo2({ method: "POST", headers: { host: "x" }, query: {}, body: { op: o, obra: "o1", cred, ...extra } }, r); return r; };
const tiene = (r) => JSON.stringify(r.body).includes("alerta24");
const CT = { rol: "ct", codigo: "CT-UNO" };
let r = await op("ct_mine", CT, {});
ok(r.body && r.body.ok && JSON.stringify(r.body).includes("Reclamo") && !tiene(r), "ct_mine contratista: trae el reclamo sin alerta24");
r = await op("ct_cmt", CT, { id: "r1", txt: "Hola" });
ok(r.body && r.body.ok && r.body.rec && !tiene(r), "ct_cmt contratista: rec sin alerta24");
ok(DB.ctrec_o1.items[0].alerta24 && DB.ctrec_o1.items[0].alerta24.t === A.t, "el dato guardado no se toca");
r = await op("ct_ped_rta", { rol: "est", codigo: "EST1" }, { id: "p1", acc: "contestar", llega: "2026-12-05", trae: "Juan", nota: "ok" });
ok(r.body && r.body.ok && r.body.rec && !tiene(r), "ct_ped_rta estudio: rec sin alerta24");
r = await op("ct_list_obra", { rol: "est", codigo: "EST1" }, {});
ok(r.body && r.body.items && r.body.items.length === 1 && !tiene(r), "ct_list_obra estudio: sin alerta24");
r = await op("ct_list_obra", { rol: "aud", codigo: "AUD1" }, {});
ok(r.body && r.body.items && r.body.items.length === 1 && !tiene(r), "ct_list_obra auditoría: sin alerta24");
r = await op("ct_list_obra", { rol: "prop", codigo: "PROP1" }, {});
ok(r.body && r.body.items && r.body.items.length === 1 && !tiene(r), "ct_list_obra propietario: sin alerta24");
r = await op("ct_list_obra", { rol: "jefe", codigo: "JEFE1" }, {});
ok(r.body && r.body.items && r.body.items.some((x) => x.id === "r1" && x.alerta24 && x.alerta24.t === A.t), "ct_list_obra jefe: SÍ trae alerta24");
r = await op("ct_list_all", { rol: "dir", codigo: "DIRSIM1" }, {});
ok(r.body && tiene(r), "ct_list_all dirección: SÍ trae alerta24 " + JSON.stringify(r.body).slice(0, 60));
process.exit(mal ? 1 : 0);
