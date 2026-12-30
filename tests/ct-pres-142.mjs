// Prueba #142 punto 7 tarea 2: ct_new presupuesto con q.pres (fetch simulado, datos inventados).
process.env.SUPABASE_URL = "http://sim.local"; process.env.SUPABASE_SERVICE_KEY = "sim"; process.env.NEXO_DIR_CODE = "DIRSIM1";
const DB = {
  codigos: { v: JSON.stringify({ dir: "DIRSIM1", obras: { o1: { j: "JEFE1" } } }) },
  ctcods: { items: [{ id: "ct1", cod: "CT-UNO", nombre: "Plomeria Uno", rubro: "Plomería", obra: "o1" }], nro: 5 },
  ctrec_o1: { items: [] },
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
const lista = async (cred) => { const r = res(); await nexo2({ method: "POST", headers: { host: "x" }, query: {}, body: { op: "ct_list_obra", obra: "o1", cred } }, r); return r; };
const P = "http://sim.local/storage/v1/object/public/nexo2-fotos/";
const base = { tipo: "presupuesto", titulo: "Presupuesto $ 999.999", desc: "total 999.999", f7: true, fotos: [P + "a.jpg"], archivos: [{ u: P + "p.pdf", n: "p.pdf" }] };
let r = await nuevo({ ...base, pres: { trabajo: "Bajada pluvial", precio: 1250000, dias: 12, inicio: "2026-12-10", vence: "2026-12-31", incluye: "Materiales y mano de obra" } });
const rc = r.body && r.body.rec;
ok(r.body && r.body.ok && rc.f7 === true && rc.monto === 1250000 && rc.estado === "recibido" && rc.num === "0006" && rc.titulo === "Presupuesto: Bajada pluvial" && !/\d{3}/.test(rc.titulo), "(a) alta f7 " + (rc && rc.titulo));
ok(rc.desc === "Materiales y mano de obra\nDías de trabajo: 12\nEmpieza: 10/12/2026\nVale hasta: 31/12/2026" && rc.pres.precio === undefined && rc.pres.trabajo === "Bajada pluvial" && rc.hist[0].tx === "Presupuesto enviado", "(a) desc/pres/hist sin precio");
ok(!rc.apr && !/1250000|1\.250\.000/.test(JSON.stringify([rc.titulo, rc.desc, rc.pres, rc.hist])), "(f) aviso (titulo) sin importe y sin apr");
r = await nuevo({ ...base, pres: { precio: 100 } }); ok(r.code === 400 && /trabajo/.test(r.body.error), "(b) sin trabajo 400");
r = await nuevo({ ...base, pres: { trabajo: "x" } }); ok(r.code === 400 && /precio/.test(r.body.error), "(b) sin precio 400");
r = await nuevo({ ...base, pres: { trabajo: "x", precio: 5, inicio: "2026-12-10", vence: "2026-12-01" } }); ok(r.code === 400, "(b) vence<inicio 400");
r = await nuevo({ ...base, monto: 777, pres: { trabajo: "x", vence: "2026-13-99" } }); ok(r.body.ok && r.body.rec.monto === 777 && r.body.rec.pres.vence === "", "monto de q.monto y fecha inválida vacía");
r = await nuevo({ tipo: "presupuesto", titulo: "Presupuesto $ 5.000", desc: "d", f7: true, monto: 5000 });
ok(r.body.ok && r.body.rec.f7 === undefined && !r.body.rec.pres && r.body.rec.titulo === "Presupuesto $ 5.000" && r.body.rec.monto === 5000, "(c)(e) sin pres: no f7, camino viejo");
const rj = (await lista({ rol: "jefe", codigo: "JEFE1" })).body, rd = (await lista({ rol: "dir", codigo: "DIRSIM1" })).body;
const j = rj.items.find((x) => x.id === rc.id), d = rd.items.find((x) => x.id === rc.id);
ok(j && j.monto === undefined && j.pres.precio === undefined && j.archivos.every((a) => a.oculto) && j.fotos.length === 1 && !rj.items.some((x) => x.f7 !== true && x.tipo === "presupuesto"), "(d) jefe sin monto, archivos ocultos, fotos; viejo oculto");
ok(d.monto === 1250000 && d.archivos[0].u && d.fotos.length === 1, "(d) dir conserva todo");
// ---- tarea 3: adicional nuevo con q.adic (f7)
const op = async (opName, cred, extra) => { const r = res(); await nexo2({ method: "POST", headers: { host: "x" }, query: {}, body: { op: opName, obra: "o1", cred, ...extra } }, r); return r; };
const CT = { rol: "ct", codigo: "CT-UNO" }, JE = { rol: "jefe", codigo: "JEFE1" }, DI = { rol: "dir", codigo: "DIRSIM1" };
const ab = { tipo: "adicional", titulo: "Titulo del cliente $ 888.888", desc: "desc cliente 888.888", simple: true, cert: { cot: 1 }, ncId: "nope", fotos: [P + "b.jpg"], archivos: [{ u: P + "c.pdf", n: "cotiz.pdf" }] };
const A = { hecho: "Contrapiso de cocina", que: "Rehacer pendiente del baño", porque: "Quedó mal nivelado", precio: 480000, dias: 3, detalle: "Incluye retiro de escombro" };
r = await nuevo({ ...ab, adic: A }); const ra = r.body && r.body.rec;
ok(r.body && r.body.ok && ra.f7 === true && ra.monto === 480000 && ra.titulo === "Adicional: Rehacer pendiente del baño" && ra.estado === "abierto" && ra.apr.fase === "jefe" && ra.tarea === "Contrapiso de cocina", "(adic) alta f7, monto, título, fase jefe, abierto");
ok(ra.desc === "Trabajo hecho: Contrapiso de cocina\nPor qué: Quedó mal nivelado\nDías de más: 3\nIncluye retiro de escombro" && ra.adic.precio === undefined && ra.adic.que === "Rehacer pendiente del baño", "(adic) desc y adic armados");
ok(!/480000|480\.000|888/.test(JSON.stringify([ra.titulo, ra.desc, ra.adic, ra.hist])) && !ra.simple && !ra.cert && !ra.ncId, "(adic) sin precio en textos; ignora simple/cert/ncId y título del cliente");
r = await nuevo({ ...ab, adic: { ...A, hecho: " " } }); ok(r.code === 400 && /ya hecho/.test(r.body.error), "(adic) sin hecho 400");
r = await nuevo({ ...ab, adic: { ...A, que: "" } }); ok(r.code === 400 && /corregir/.test(r.body.error), "(adic) sin qué 400");
r = await nuevo({ ...ab, adic: { ...A, porque: "" } }); ok(r.code === 400 && /por qué/.test(r.body.error), "(adic) sin porque 400");
r = await nuevo({ ...ab, adic: { ...A, precio: 0 } }); ok(r.code === 400 && /precio/.test(r.body.error), "(adic) sin precio 400");
r = await nuevo({ ...ab, monto: 1000, adic: { ...A, precio: undefined } }); ok(r.body.ok && r.body.rec.monto === 1000, "(adic) precio de q.monto");
r = await nuevo({ tipo: "adicional", titulo: "Adicional viejo", desc: "d", monto: 5000, simple: true });
ok(r.body.ok && r.body.rec.f7 === undefined && !r.body.rec.adic && r.body.rec.titulo === "Adicional viejo" && r.body.rec.simple === true && r.body.rec.apr.fase === "jefe", "(adic) sin adic: camino viejo igual");
let L = (await lista(JE)).body; let ja = L.items.find((x) => x.id === ra.id);
ok(ja && ja.monto === undefined && ja.adic.precio === undefined && ja.pdf === undefined && ja.archivos.length === 1 && ja.archivos[0].oculto === true && !ja.archivos[0].u && ja.fotos.length === 1, "(adic) jefatura: sin monto/pdf, archivos ocultos sin URL, fotos sí");
ok(!JSON.stringify(ja).includes("480000"), "(adic) jefatura sin el precio en ningún lado");
L = (await lista(DI)).body; ok(!L.items.some((x) => x.id === ra.id), "(adic) Dirección no lo ve mientras está en jefe");
r = await op("ct_apr", JE, { id: ra.id, acc: "ok", nom: "Jefe" }); ok(r.body && r.body.ok, "(adic) jefatura aprueba");
L = (await lista(DI)).body; const da = L.items.find((x) => x.id === ra.id);
ok(da && da.monto === 480000 && da.archivos[0].u, "(adic) Dirección lo ve con monto tras aprobar");
r = await op("ct_ad_resp", DI, { id: ra.id, acc: "ok", monto: 450000 });
ok(r.body && r.body.ok, "(adic) ct_ad_resp con otro monto " + JSON.stringify(r.body).slice(0, 120));
L = (await lista(JE)).body; ja = L.items.find((x) => x.id === ra.id);
ok(ja && !/450000|480000/.test(JSON.stringify(ja)), "(adic) jefatura no ve ni el monto aprobado ni el pedido");
// reenviar: la jefatura observa y el contratista corrige
const rb = (await nuevo({ ...ab, adic: A })).body.rec;
await op("ct_apr", JE, { id: rb.id, acc: "obs", txt: "Falta foto", nom: "Jefe" });
r = await op("ct_reenviar", CT, { id: rb.id, desc: "DESC DEL CLIENTE", monto: 500000, txt: "ok" });
ok(r.body && r.body.ok && r.body.rec.desc === rb.desc && r.body.rec.monto === 500000 && r.body.rec.apr.fase === "jefe", "(adic) ct_reenviar ignora b.desc en f7 y acepta monto");
process.exit(mal ? 1 : 0);
