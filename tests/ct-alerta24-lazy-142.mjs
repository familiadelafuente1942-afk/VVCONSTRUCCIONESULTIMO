// Prueba #142 punto 8 (T2): disparo perezoso, ?alerta24=1, ?backup=1 y fallo del barrido (fetch simulado).
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent("export async function resolve(s,c,n){ if(s==='web-push') return {url:'data:text/javascript,'+encodeURIComponent('const wp={setVapidDetails(){},generateVAPIDKeys(){return{publicKey:\"p\",privateKey:\"q\"}},async sendNotification(){}};export default wp;'),shortCircuit:true}; return n(s,c); }"));
process.env.SUPABASE_URL = "http://sim.local"; process.env.SUPABASE_SERVICE_KEY = "sim"; process.env.NEXO_DIR_CODE = "DIRSIM1"; process.env.CRON_SECRET = "cronsim";
const h = 36e5, T0 = Date.now();
const DB = {
  codigos: { v: JSON.stringify({ dir: "DIRSIM1", obras: { o1: { j: "JEFE1" } } }) },
  ctcods: { items: [{ id: "ct1", cod: "CT-UNO", nombre: "Plomeria Uno", rubro: "Plomería", obra: "o1" }], nro: 5 },
  push_vapid: { pub: "x", priv: "y" }, push_dir: { subs: [{ endpoint: "https://sim/1" }] },
  ctrec_o1: { items: [{ id: "r1", obra: "o1", ctId: "ct1", titulo: "Reclamo", recl: { cat: "otra" }, estado: "abierto", creado: T0 - 30 * h, hist: [] }] },
};
let falla = false, likeCtrec = 0;
globalThis.fetch = async (url, o) => {
  const u = new URL(url); const c = u.searchParams.get("clave") || ""; let rows = [];
  if (o && o.method === "POST") {
    const j = JSON.parse(o.body);
    if (/ignore-duplicates/.test((o.headers || {}).Prefer || "")) { if (DB[j.clave] !== undefined) return { ok: true, status: 200, json: async () => [], text: async () => "" }; DB[j.clave] = j.valor; return { ok: true, status: 201, json: async () => [j], text: async () => "" }; }
    DB[j.clave] = j.valor; return { ok: true, status: 201, json: async () => [], text: async () => "" };
  }
  if (c === "like.ctrec_*") { likeCtrec++; if (falla) throw new Error("caída simulada"); }
  if (c.startsWith("eq.")) { const k = decodeURIComponent(c.slice(3)); if (DB[k] !== undefined) rows = [{ clave: k, valor: DB[k], actualizado: 1 }]; }
  else if (c.startsWith("like.")) { const p = c.slice(5).replace(/\*$/, ""); rows = Object.keys(DB).filter((k) => k.startsWith(p)).map((k) => ({ clave: k, valor: DB[k], actualizado: 1 })); }
  else if (!c) rows = Object.keys(DB).map((k) => ({ clave: k, valor: DB[k] }));
  return { ok: true, status: 200, json: async () => rows, text: async () => JSON.stringify(rows) };
};
const res = () => { const r = { code: 200, body: null, setHeader() { return r; }, status(x) { r.code = x; return r; }, json(x) { r.body = x; return r; }, send(x) { r.body = x; return r; }, end() { return r; } }; return r; };
const nexo2 = (await import("../api/nexo2.js")).default; let mal = 0;
const ok = (c, m) => { console.log((c ? "OK  " : "MAL ") + m); if (!c) mal++; };
const post = async (body) => { const r = res(); await nexo2({ method: "POST", headers: { host: "x" }, query: {}, body }, r); return r; };
const get = async (query, headers) => { const r = res(); await nexo2({ method: "GET", headers: { host: "x", ...(headers || {}) }, query }, r); return r; };
const nuevo = () => post({ op: "ct_new", obra: "o1", cred: { rol: "ct", codigo: "CT-UNO" }, rec: { tipo: "otro", titulo: "Algo", desc: "d" } });
// perezoso
let r = await nuevo();
ok(r.body && r.body.ok && DB.ctrec_o1.items[0].alerta24 && DB.alerta24_ult === undefined && DB.cid_alerta24_ult.t > 0, "op ct_ dispara el barrido y deja la última corrida");
const n1 = likeCtrec; await nuevo(); ok(likeCtrec === n1, "dentro de 10 min no vuelve a correr");
DB.cid_alerta24_ult = { t: Date.now() - 11 * 60e3 }; await nuevo(); ok(likeCtrec === n1 + 1, "pasados 10 min corre otra vez");
DB.cid_alerta24_ult = { t: Date.now() - 11 * 60e3 }; r = await post({ op: "zzz_nada", cred: { rol: "dir", codigo: "DIRSIM1" } }); ok(likeCtrec === n1 + 2, "llamada de Dirección también dispara");
// fallo del barrido no rompe la op
falla = true; DB.cid_alerta24_ult = { t: 0 }; r = await nuevo(); ok(r.code === 200 && r.body && r.body.ok, "barrido caído: la op responde igual (" + r.code + ")"); falla = false;
// GET
r = await get({ backup: "1" }); ok(r.code === 403, "?backup=1 sin auth: 403");
r = await get({ alerta24: "1" }); ok(r.code === 403, "?alerta24=1 sin auth: 403");
DB.ctrec_o2 = { items: [{ id: "r9", obra: "o2", ctId: "ct1", titulo: "R9", recl: { cat: "otra" }, estado: "abierto", creado: T0 - 50 * h, hist: [] }] };
r = await get({ alerta24: "1" }, { authorization: "Bearer cronsim" }); ok(r.code === 200 && r.body.alertas === 1 && DB.ctrec_o2.items[0].alerta24, "?alerta24=1 con cron: corre (" + JSON.stringify(r.body) + ")");
DB.ctrec_o3 = { items: [{ id: "r8", obra: "o3", ctId: "ct1", titulo: "R8", recl: { cat: "otra" }, estado: "abierto", creado: T0 - 50 * h, hist: [] }] };
r = await get({ backup: "1" }, { authorization: "Bearer cronsim" }); ok(r.code === 200 && r.body.ok && DB.ctrec_o3.items[0].alerta24 && /^bk_\d{8}$/.test(r.body.copia), "?backup=1 con cron: copia y alerta");
falla = true; r = await get({ backup: "1" }, { authorization: "Bearer cronsim" }); ok(r.code !== 500, "backup con barrido caído no se rompe por la alerta (" + r.code + ")"); falla = false;
process.exit(mal ? 1 : 0);
