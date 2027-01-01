// Pedido #144 tarea 6: aparatos push del contratista (fetch simulado, códigos inventados).
process.env.SUPABASE_URL = "http://sim.local"; process.env.SUPABASE_SERVICE_KEY = "sim"; process.env.NEXO_DIR_CODE = "DIRSIM1";
const DB = {
  codigos: { v: JSON.stringify({ dir: "DIRSIM1", obras: { o1: { j: "JEFE1", a: "AUD1", clave: "PROP1" }, o2: { j: "JEFE2", a: "AUD2", clave: "PROP2" } } }) },
  ctcods: { items: [{ id: "c1", cod: "CT1", nombre: "Uno", obra: "o1", obraNombre: "O1" }, { id: "c2", cod: "CT2", nombre: "Dos", obra: "o2", obraNombre: "O2" }], nro: 1 },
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
const sub = (n) => ({ endpoint: "https://push.sim/" + n, keys: { p256dh: "pk" + n, auth: "au" + n } });
let r = await op("ct_push_rol", "o1", { rol: "ct", codigo: "CT1" }, { sub: sub(1) });
ok(r.code === 200 && r.body.ok && DB.push_ct_c1.subs.length === 1, "ct código correcto: aparato guardado en su clave");
r = await op("ct_push_rol", "o1", { rol: "ct", codigo: "NOEXISTE" }, { sub: sub(2) });
ok(r.code === 403 && DB.push_ct_c1.subs.length === 1, "código inválido: 403");
r = await op("ct_push_rol", "o1", { rol: "ct", codigo: "CT2" }, { sub: sub(3) });
ok(r.code === 200 && !DB.push_ct_c1.subs.some((x) => x.endpoint.endsWith("/3")) && DB.push_ct_c2.subs.length === 1, "código de otra obra: queda en su propio contratista, no en el de o1");
r = await op("ct_push_rol", "o1", { rol: "ct", codigo: "CT1" }, { sub: sub(1) });
ok(DB.push_ct_c1.subs.length === 1, "mismo endpoint no se duplica");
for (let i = 10; i < 30; i++) await op("ct_push_rol", "o1", { rol: "ct", codigo: "CT1" }, { sub: sub(i) });
ok(DB.push_ct_c1.subs.length === 12, "tope de 12 aparatos");
r = await op("ct_push_rol", "o1", { rol: "ct", codigo: "CT1" }, { sub: { endpoint: "http://x", keys: {} } });
ok(r.code === 400, "suscripción inválida: 400");
r = await op("ct_aviso_prueba", "o1", { rol: "ct", codigo: "CT1" }, { endpoint: "https://push.sim/no-existe" });
ok(r.code === 200 && r.body.ok && r.body.aparatos === 0 && r.body.enviados === 0, "prueba con endpoint ajeno: no manda a ningún aparato");
process.exit(mal ? 1 : 0);
