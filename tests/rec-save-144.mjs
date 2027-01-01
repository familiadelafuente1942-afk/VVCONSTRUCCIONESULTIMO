// Pedido #144 parte 1: rec_save (recordatorio diario) (fetch simulado, códigos inventados).
process.env.SUPABASE_URL = "http://sim.local"; process.env.SUPABASE_SERVICE_KEY = "sim"; process.env.NEXO_DIR_CODE = "DIRSIM1";
const DB = {
  codigos: { v: JSON.stringify({ dir: "DIRSIM1", obras: { o1: { j: "JEFE1", e: "EST1", a: "AUD1", clave: "PROP1" }, o2: { j: "JEFE2", a: "AUD2", clave: "PROP2" } } }) },
  ctcods: { items: [], nro: 1 },
  push_est_o1: { subs: [{ endpoint: "https://x/est", keys: { p256dh: "a", auth: "b" } }] },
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
const op = async (o, obra, cred, extra) => { const r = res(); await nexo2({ method: "POST", headers: { host: "x" }, query: {}, body: { op: o, obra, cred, ...extra } }, r); return r; };
const rec = { cantidad: 3, item: { obra: "o1", titulo: "Aprobar adicional", id: "ad_7" }, dias: 5, vence: "2027-01-10", posponer_hasta: "2027-01-03" };
for (const [rol, cod, k] of [["dir", "DIRSIM1", "devped_rec_dir"], ["jefe", "JEFE1", "devped_rec_jefe_o1"], ["est", "EST1", "devped_rec_est_o1"], ["aud", "AUD1", "devped_rec_aud_o1"], ["prop", "PROP1", "devped_rec_prop_o1"]]) {
  const r = await op("rec_save", "o1", { rol, codigo: cod }, { rec });
  ok(r.code === 200 && r.body.ok && DB[k] && DB[k].cantidad === 3 && DB[k].item.id === "ad_7" && DB[k].dias === 5 && DB[k].vence === "2027-01-10" && DB[k].posponer_hasta === "2027-01-03", rol + ": guarda en " + k);
}
for (const [rol, cod] of [["jefe", "JEFE2"], ["est", "EST2"], ["aud", "AUD2"], ["prop", "PROP2"]]) {
  const r = await op("rec_save", "o1", { rol, codigo: cod }, { rec: { ...rec, cantidad: 99 } });
  ok(r.code === 403 && DB["devped_rec_" + rol + "_o1"].cantidad === 3, rol + " con código de otra obra: 403");
}
let r = await op("rec_save", "o1", { rol: "dir", codigo: "MAL" }, { rec });
ok(r.code === 403, "dir con código malo: 403");
r = await op("rec_save", "o1", { rol: "dir", codigo: "DIRSIM1" }, { rec: { ...rec, monto: 5000000, total: 1, item: { ...rec.item, monto: 99, precio: 1 }, extra: "x" } });
ok(r.code === 200 && JSON.stringify(DB.devped_rec_dir) === JSON.stringify({ cantidad: 3, item: { obra: "o1", titulo: "Aprobar adicional", id: "ad_7" }, dias: 5, vence: "2027-01-10", posponer_hasta: "2027-01-03", t: DB.devped_rec_dir.t }), "montos y campos no listados descartados");
r = await op("rec_save", "o1", { rol: "dir", codigo: "DIRSIM1" }, { rec: { ...rec, item: { ...rec.item, titulo: "x".repeat(5000) } } });
ok(r.code === 413, "tope de tamaño: 413");
r = await op("rec_save", "o1", { rol: "dir", codigo: "DIRSIM1" }, { rec: { ...rec, item: { ...rec.item, titulo: "y".repeat(500) }, cantidad: 999999, vence: "mañana" } });
ok(r.code === 200 && DB.devped_rec_dir.item.titulo.length === 120 && DB.devped_rec_dir.cantidad === 9999 && DB.devped_rec_dir.vence === "", "recorta título, cantidad y fecha inválida");
r = await op("rec_save", "o1", { rol: "prop", codigo: "PROP1" }, { rec: { ...rec, interno: "nota", hist: [] } });
ok(r.code === 400 && !DB.devped_rec_prop_o1.interno, "propietario rechaza campos internos");
r = await op("rec_save", "o1", { rol: "prop", codigo: "PROP1" }, { rec: { ...rec, item: { ...rec.item, ctId: "c1" } } });
ok(r.code === 400, "propietario rechaza campos internos dentro del ítem");
ok(Object.keys(DB).filter((k) => k.startsWith("devped_rec_")).every((k) => k.startsWith("devped_")), "filas con prefijo devped_ (fuera de copia y lectura externa)");
// rec_get (tarea 3)
for (const [rol, cod, k] of [["dir", "DIRSIM1", "devped_rec_dir"], ["jefe", "JEFE1", "devped_rec_jefe_o1"], ["est", "EST1", "devped_rec_est_o1"], ["aud", "AUD1", "devped_rec_aud_o1"]]) {
  const r = await op("rec_get", rol === "dir" ? "" : "o1", { rol, codigo: cod });
  ok(r.code === 200 && r.body.ok && r.body.rec && r.body.rec.cantidad === DB[k].cantidad && r.body.rec.item && r.body.rec.item.titulo === DB[k].item.titulo, "rec_get " + rol + ": lee lo suyo");
}
DB.devped_rec_prop_o1 = { cantidad: 2, item: { obra: "o1", titulo: "T", id: "i" }, dias: 1, vence: "", posponer_hasta: "2027-01-05", t: 1, interno: "x", monto: 5 };
r = await op("rec_get", "o1", { rol: "prop", codigo: "PROP1" });
ok(r.code === 200 && r.body.rec && r.body.rec.posponer_hasta === "2027-01-05" && !("interno" in r.body.rec) && !("monto" in r.body.rec) && !("t" in r.body.rec), "rec_get prop: solo campos permitidos");
for (const [rol, cod] of [["jefe", "JEFE2"], ["est", "EST2"], ["aud", "AUD2"], ["prop", "PROP2"]]) { r = await op("rec_get", "o1", { rol, codigo: cod }); ok(r.code === 403 && !r.body.rec, "rec_get " + rol + " código de otra obra: 403"); }
r = await op("rec_get", "o1", { rol: "dir", codigo: "MAL" }); ok(r.code === 403, "rec_get dir código malo: 403");
r = await op("rec_get", "o2", { rol: "jefe", codigo: "JEFE2" }); ok(r.code === 200 && r.body.ok === true && r.body.rec === null, "rec_get sin fila: rec null");
process.exit(mal ? 1 : 0);
