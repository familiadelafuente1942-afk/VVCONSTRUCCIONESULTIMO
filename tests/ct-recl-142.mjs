// Prueba #142 8a: ct_new con recl (fetch simulado, sin red, datos inventados).
process.env.SUPABASE_URL = "http://sim.local"; process.env.SUPABASE_SERVICE_KEY = "sim"; process.env.NEXO_DIR_CODE = "DIRSIM1";
const DB = {
  codigos: { v: JSON.stringify({ dir: "DIRSIM1", obras: { o1: { j: "JEFE1" }, o2: { j: "JEFE2" } } }) },
  ctcods: { items: [{ id: "ct1", cod: "CT-UNO", nombre: "Plomeria Uno", rubro: "Plomería", obra: "o1" }, { id: "ct2", cod: "CT-DOS", nombre: "Gas Dos", rubro: "Gas", obra: "o2" }], nro: 5 },
  ctrec_o1: { items: [{ id: "p1", obra: "o1", ctId: "ct1", ped: true, pnum: 7, num: "0003", tipo: "pedplano", titulo: "Plano: bajada pluvial", tarea: "Pluvial", para: "2026-12-01", items: [], hist: [] }, { id: "p2", obra: "o1", ctId: "ct9", ped: true, pnum: 8, titulo: "Ajeno", hist: [] }] },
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
const nuevo = async (rec) => { const r = res(); await nexo2({ method: "POST", headers: { host: "x" }, query: {}, body: { op: "ct_new", obra: "o1", cred: { rol: "ct", codigo: "CT-UNO" }, rec } }, r); return r; };
let r = await nuevo({ tipo: "otro", recl: { cat: "pedido", pedId: "p1", tarea: "Pluvial", desde: "2026-12-02", gente: 3, que: "Sin respuesta\ndel plano" } });
ok(r.body && r.body.ok, "alta ok " + JSON.stringify(r.body).slice(0, 80));
const rc = r.body.rec; console.log(rc.titulo, "|", rc.desc, "|", JSON.stringify(rc.recl));
ok(rc.titulo === "Pedido N° 7 sin respuesta: Pluvial" && rc.pnum === 7 && rc.para === "2026-12-01" && rc.recl.pedId === "p1" && !rc.ped, "reclamo con pedido");
const p = DB.ctrec_o1.items.find((x) => x.id === "p1");
ok(p.reclId === rc.id && p.reclNum === rc.num && p.hist.some((h) => /Reclamo N° \d+ cargado/.test(h.tx)), "pedido enlazado: " + p.reclNum);
r = await nuevo({ tipo: "otro", recl: { cat: "pedido", pedId: "p2", que: "x", desde: "2026-13-45", gente: 5000 } });
ok(r.body.ok && !r.body.rec.recl.pedId && r.body.rec.recl.desde === "" && r.body.rec.recl.gente === 999 && !DB.ctrec_o1.items.find((x) => x.id === "p2").reclId, "pedido ajeno ignorado, fecha y gente saneadas");
r = await nuevo({ tipo: "otro", recl: { cat: "zzz", que: "algo" } });
ok(r.body.ok && r.body.rec.recl.cat === "otra" && r.body.rec.titulo === "Otra cosa: algo", "categoría inválida -> otra");
r = await nuevo({ tipo: "otro", titulo: "Reclamo común", desc: "d" });
ok(r.body.ok && !r.body.rec.recl && r.body.rec.titulo === "Reclamo común", "sin recl igual que hoy");
process.exit(mal ? 1 : 0);
