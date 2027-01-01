// Pedido #144 tarea 4: aparatos push de Auditoría y Propietario (fetch simulado, códigos inventados).
process.env.SUPABASE_URL = "http://sim.local"; process.env.SUPABASE_SERVICE_KEY = "sim"; process.env.NEXO_DIR_CODE = "DIRSIM1";
const DB = {
  codigos: { v: JSON.stringify({ dir: "DIRSIM1", obras: { o1: { j: "JEFE1", a: "AUD1", clave: "PROP1" }, o2: { j: "JEFE2", a: "AUD2", clave: "PROP2" } } }) },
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
const sub = (n) => ({ endpoint: "https://push.sim/" + n, keys: { p256dh: "pk" + n, auth: "au" + n } });
let r = await op("ct_push_rol", "o1", { rol: "aud", codigo: "AUD1" }, { sub: sub(1) });
ok(r.code === 200 && r.body.ok && DB.push_aud_o1.subs.length === 1, "aud código correcto: ok y aparato guardado");
r = await op("ct_push_rol", "o1", { rol: "prop", codigo: "PROP1" }, { sub: sub(2) });
ok(r.code === 200 && r.body.ok && DB.push_prop_o1.subs.length === 1 && DB.push_aud_o1.subs.length === 1, "prop código correcto: ok, clave propia");
r = await op("ct_push_rol", "o1", { rol: "aud", codigo: "AUD2" }, { sub: sub(3) });
ok(r.code === 403 && DB.push_aud_o1.subs.length === 1, "aud con código de otra obra: 403");
r = await op("ct_push_rol", "o1", { rol: "prop", codigo: "PROP2" }, { sub: sub(4) });
ok(r.code === 403 && DB.push_prop_o1.subs.length === 1, "prop con código de otra obra: 403");
r = await op("ct_push_rol", "o1", { rol: "aud", codigo: "AUD1" }, { sub: sub(1) });
ok(DB.push_aud_o1.subs.length === 1, "mismo endpoint no se duplica");
for (let i = 10; i < 25; i++) await op("ct_push_rol", "o1", { rol: "aud", codigo: "AUD1" }, { sub: sub(i) });
ok(DB.push_aud_o1.subs.length === 12, "límite de 12 aparatos");
r = await op("ct_push_rol", "o1", { rol: "aud", codigo: "AUD1" }, { sub: sub(24), quitar: true });
ok(DB.push_aud_o1.subs.length === 11, "quitar");
ok(DB.push_est_o1.subs.length === 1 && DB.push_est_o1.subs[0].endpoint === "https://x/est", "fila push_est_o1 intacta");
r = await op("ct_aviso_prueba", "o1", { rol: "prop", codigo: "PROP1" }, {});
ok(r.code === 200 && r.body.ok && r.body.aparatos === 0, "prueba sin endpoint: no manda a nadie");
r = await op("ct_aviso_prueba", "o1", { rol: "prop", codigo: "PROP2" }, { endpoint: "https://push.sim/2" });
ok(r.code === 403, "prueba con código de otra obra: 403");
r = await op("ct_aviso_prueba", "o1", { rol: "aud", codigo: "AUD1" }, { endpoint: "https://push.sim/20" });
ok(r.code === 200 && r.body.ok && r.body.aparatos === 1, "prueba aud: solo el aparato que la pide");
process.exit(mal ? 1 : 0);
