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
// ---- tarea 4: ct_pres_resp
const mkP = async (extra) => (await nuevo({ ...base, pres: { trabajo: "Obra " + Math.random().toString(36).slice(2, 6), precio: 700000 }, ...extra })).body.rec;
const mine = async () => (await op("ct_mine", CT, {})).body;
const pa = await mkP(); const hn = pa.hist.length;
r = await op("ct_pres_resp", DI, { id: pa.id, acc: "ok", cmt: "Dale" });
ok(r.body && r.body.ok && r.body.rec.estado === "resuelto" && r.body.rec.res.acc === "ok" && r.body.rec.res.nom === "Dirección" && r.body.rec.monto === 700000 && r.body.rec.hist.length === hn + 1 && r.body.rec.resHist.length === 1 && r.body.rec.primeraPor === "dir", "(t4) dir aprueba, monto intacto, hist+1");
ok(!/700000|700\.000/.test(JSON.stringify(r.body.rec.hist)), "(t4) hist sin importe");
r = await op("ct_pres_resp", DI, { id: pa.id, acc: "des", cmt: "x" }); ok(r.code === 400 && /Ya tiene/.test(r.body.error), "(t4) segunda respuesta 400");
const pb = await mkP();
r = await op("ct_pres_resp", DI, { id: pb.id, acc: "des", cmt: "  " }); ok(r.code === 400 && /por qué/.test(r.body.error), "(t4) desestima sin motivo 400");
r = await op("ct_pres_resp", DI, { id: pb.id, acc: "zzz" }); ok(r.code === 400, "(t4) acc inválida 400");
r = await op("ct_pres_resp", DI, { id: pb.id, acc: "des", cmt: "Muy caro para el alcance" });
ok(r.body && r.body.ok && r.body.rec.estado === "rechazado" && r.body.rec.res.acc === "des", "(t4) desestima con motivo -> rechazado");
const mp = (await mine()).items.find((x) => x.id === pb.id); ok(mp && mp.res && mp.res.cmt === "Muy caro para el alcance", "(t4) el contratista ve el motivo en ct_mine");
const pc = await mkP();
for (const [n, c] of [["jefe", JE], ["ct", CT], ["est", { rol: "est", codigo: "EST1" }]]) { r = await op("ct_pres_resp", c, { id: pc.id, acc: "ok" }); ok(r.code === 403, "(t4) " + n + " 403 (" + r.code + ")"); }
r = await op("ct_pres_resp", DI, { id: "noexiste", acc: "ok" }); ok(r.code === 404, "(t4) id inexistente 404");
r = await op("ct_pres_resp", DI, { id: ra.id, acc: "ok" }); ok(r.code === 404, "(t4) tipo adicional 404");
L = (await lista(JE)).body; const jb = L.items.find((x) => x.id === pb.id), ja2 = L.items.find((x) => x.id === pa.id);
ok(jb && jb.res.acc === "des" && jb.res.nom === "Dirección" && jb.res.cmt === undefined && jb.monto === undefined && jb.pres.precio === undefined && jb.archivos.every((a) => a.oculto) && !/Muy caro|700000/.test(JSON.stringify(jb)), "(t4) jefatura: res.acc/nom sin cmt, sin monto/precio/archivos");
ok(ja2 && ja2.res.acc === "ok" && ja2.res.cmt === undefined, "(t4) jefatura aprobado sin cmt");
r = await op("ct_cmt", CT, { id: pb.id, txt: "Reabro", estado: "abierto" }); ok(r.body && r.body.ok && r.body.rec.estado === "rechazado", "(t4) ct_cmt no reabre desestimado");
r = await op("ct_cmt", CT, { id: pb.id, txt: "Solo comento" }); ok(r.body && r.body.ok, "(t4) ct_cmt comenta");
r = await op("ct_cmt", CT, { id: pa.id, txt: "Reabro ok", estado: "abierto" }); ok(r.body && r.body.ok && r.body.rec.estado === "abierto", "(t4) aprobado sí se puede reabrir (como antes)");
const pv = (await nuevo({ tipo: "presupuesto", titulo: "Presupuesto viejo", desc: "d", monto: 5000 })).body.rec;
r = await op("ct_pres_resp", DI, { id: pv.id, acc: "ok" }); ok(r.body && r.body.ok && r.body.rec.estado === "resuelto" && r.body.rec.monto === 5000, "(t4) presupuesto viejo sin f7 respondible");
const pd = await mkP(); const bas = pd.editado || 1;
r = await op("ct_pres_resp", DI, { id: pd.id, acc: "ok", chk: 1, base: bas - 1 }); ok(r.code === 409 && r.body.error === "viejo", "(t4) base vieja 409 (" + r.code + ")");
r = await op("ct_pres_resp", DI, { id: pd.id, acc: "ok", chk: 1, base: bas }); ok(r.body && r.body.ok, "(t4) base al día ok");
// ---- #142 punto 5: jefatura/estudio sin texto libre ni monto en ningún lado
const ES = { rol: "est", codigo: "EST1" };
const px = (await nuevo({ ...base, pres: { trabajo: "Muro medianero", precio: 640000, dias: 4, inicio: "2026-12-10", vence: "2026-12-31", incluye: "Total $ 500.000 todo incluido" } })).body.rec;
const ax = (await nuevo({ ...ab, adic: { ...A, precio: 123456, detalle: "Son mil pesos de pintura" } })).body.rec;
await op("ct_apr", JE, { id: ax.id, acc: "ok", nom: "Jefe" });
const LJ = (await lista(JE)).body, jpx = LJ.items.find((x) => x.id === px.id), jax = LJ.items.find((x) => x.id === ax.id);
ok(jpx && jpx.pres.incluye === undefined && jpx.desc === "Días de trabajo: 4\nEmpieza: 10/12/2026\nVale hasta: 31/12/2026" && !/500\.000|500000|640000|\$/.test(JSON.stringify(jpx)), "(p5) jefe presupuesto: sin incluye ni números de plata");
ok(jax && jax.adic.detalle === undefined && jax.desc === "Trabajo hecho: Contrapiso de cocina\nPor qué: Quedó mal nivelado\nDías de más: 3" && !/mil pesos|123456|123\.456/.test(JSON.stringify(jax)), "(p5) jefe adicional: sin detalle ni precio");
const rsx = await lista({ rol: "est", codigo: "EST1" }); ok(rsx.code === 200 || rsx.code === 403, "(p5) est lista responde " + rsx.code);
const DD = (await lista(DI)).body, dpx = DD.items.find((x) => x.id === px.id), dax = DD.items.find((x) => x.id === ax.id);
ok(dpx.pres.incluye === "Total $ 500.000 todo incluido" && dpx.desc.startsWith("Total $ 500.000 todo incluido\n") && dpx.monto === 640000 && dax.adic.detalle === "Son mil pesos de pintura" && dax.desc.endsWith("\nSon mil pesos de pintura") && dax.monto === 123456, "(p5) dirección recibe todo completo");
// estudio: ct_list_obra con items ped/pasa; paraJefe directo vía ct_cmt como jefe
for (const [n, c] of [["jefe", JE], ["est", ES]]) {
  for (const id of [px.id, ax.id]) {
    for (const [o, ex] of [["ct_cmt", { txt: "hola" }], ["ct_ad_resp", { acc: "ok", monto: 1 }], ["ct_pres_resp", { acc: "ok" }], ["ct_pdf", { url: P + "z.pdf", dir: 1 }], ["ct_up_url", { name: "a.pdf", size: 10 }]]) {
      const rr = await op(o, c, { id, ...ex }); const js = JSON.stringify(rr.body || {});
      ok(!/640000|123456|450000|"monto"|pdfDir|500\.000|mil pesos/.test(js), "(p5) " + n + " " + o + " sin monto/pdfDir (" + rr.code + ")");
    }
  }
}
process.exit(mal ? 1 : 0);
