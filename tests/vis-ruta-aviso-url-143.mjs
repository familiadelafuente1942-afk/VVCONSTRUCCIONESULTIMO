// Prueba #143 T3/T4: ruta ?visitas=1, disparo desde agenda-diaria y url de ct_aviso (stubs, sin red).
import { readFileSync } from "node:fs";
process.env.SUPABASE_URL = "http://sim.local"; process.env.SUPABASE_SERVICE_KEY = "sim"; process.env.CRON_SECRET = "sec"; process.env.VERCEL_PROJECT_PRODUCTION_URL = "app.test";
let mal = 0; const ok = (c, m) => { console.log((c ? "OK  " : "MAL ") + m); if (!c) mal++; };
const llamadas = []; const DB = { codigos: { obras: { o1: { nombre: "A" } } }, vis_o1: { visitas: [{ id: "s", tipo: "sup", fecha: Math.floor((Date.now() - 108e5) / 864e5) * 864e5 + 3 * 864e5 }] } }; const escr = [];
globalThis.fetch = async (url, o) => {
  const u = new URL(url); llamadas.push(String(url));
  if (u.hostname === "app.test") { return { ok: true, status: 200, json: async () => ({}) }; }
  if (o && o.method === "POST") { escr.push(JSON.parse(o.body).clave); return { ok: true, status: 201, json: async () => [], text: async () => "" }; }
  const c = u.searchParams.get("clave") || ""; let rows = []; if (c.startsWith("eq.")) { const k = decodeURIComponent(c.slice(3)); if (DB[k] !== undefined) rows = [{ clave: k, valor: DB[k], actualizado: 1 }]; }
  return { ok: true, status: 200, json: async () => rows, text: async () => JSON.stringify(rows) };
};
const mk = (h, q) => { const r = { code: 0, body: null, headers: {}, setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() {} }; return [{ method: "GET", query: q, headers: h, url: "/api/nexo2" }, r]; };
const { default: nx } = await import("../api/nexo2.js");
let [q, r] = mk({ "user-agent": "x" }, { visitas: "1" }); await nx(q, r); ok(r.code === 403, "sin credencial: 403");
delete process.env.VIS_PUSH; [q, r] = mk({ authorization: "Bearer sec" }, { visitas: "1" }); await nx(q, r);
ok(r.code === 200 && r.body.ok === true && r.body.avisos === 1, "con Bearer: ok y avisos=" + (r.body && r.body.avisos));
ok(!escr.some((k) => k.startsWith("cid_visaviso_")), "VIS_PUSH apagada: no escribe cid_visaviso_*");
const { default: ag } = await import("../api/agenda-diaria.js");
process.env.NTFY_TOPIC = "t"; llamadas.length = 0;
[q, r] = mk({ "user-agent": "vercel-cron/1.0", host: "evil.test" }, {}); await ag(q, r);
ok(!llamadas.some((u) => u.includes("evil.test")), "no usa el header Host");
ok(llamadas.some((u) => u === "https://app.test/api/nexo2?visitas=1"), "agenda dispara /api/nexo2?visitas=1");
globalThis.fetch = async (url) => { if (String(url).includes("app.test")) throw new Error("caído"); return { ok: true, status: 200, json: async () => [] }; };
[q, r] = mk({ "user-agent": "vercel-cron/1.0", host: "app.test" }, {}); await ag(q, r);
ok(r.code === 200 && r.body.ok, "si el barrido falla, la agenda responde igual");
// T4: regex de url
const src = readFileSync(new URL("../api/nexo2.js", import.meta.url), "utf8"); const m = src.match(/url: \(typeof b\.url === "string"[^\n]*? \? b\.url : "\/nexo2\.html" \}\)/);
ok(!!m, "expresión de url presente");
const sel = (b) => eval(m[0].replace(/^url: /, "").replace(/ \}\)$/, ""));
ok(sel({ url: "/nexo2.html?ir=audit&o=casa_1" }) === "/nexo2.html?ir=audit&o=casa_1", "url válida pasa");
ok(sel({ url: "/nexo2.html?ir=audit&o=a%20b" }) === "/nexo2.html?ir=audit&o=a%20b", "url con %20 pasa");
for (const x of ["https://evil.com", "/nexo2.html?ir=a&o=b&x=1", "/nexo2.html?ir=a-b&o=c", "/nexo2.html?ir=a&o=" + "x".repeat(120), "//evil.com", undefined, 5]) ok(sel({ url: x }) === "/nexo2.html", "rechaza " + String(x).slice(0, 30));
// T4: sw
const sw = readFileSync(new URL("../public/nexo2-sw.js", import.meta.url), "utf8");
let nc, msgs = [], opened = [], foc = 0;
const L = {}; globalThis.self = { addEventListener: (k, f) => { L[k] = f; }, clients: { matchAll: async () => (self.__cs), openWindow: async (u) => { opened.push(u); } }, registration: {} };
new Function("self", "caches", "fetch", sw)(self, {}, () => {});
const click = async (url, cs) => { self.__cs = cs; msgs = []; opened = []; let p; await L.notificationclick({ notification: { close() {}, data: { url } }, waitUntil: (x) => { p = x; } }); await p; };
const win = { url: "https://x/nexo2.html", postMessage: (m) => msgs.push(m), focus: async () => { foc++; } };
await click("/nexo2.html?ir=audit&o=casa_1", [win]); ok(msgs.length === 1 && msgs[0].tipo === "abrirIr" && msgs[0].ir === "audit" && msgs[0].o === "casa_1" && foc === 1, "sw: ventana abierta -> abrirIr + focus");
await click("/nexo2.html?adic=77", [win]); ok(msgs.length === 1 && msgs[0].tipo === "abrirAdic" && msgs[0].id === "77", "sw: abrirAdic sigue igual");
await click("/nexo2.html?ir=audit&o=casa_1", []); ok(opened[0] === "/nexo2.html?ir=audit&o=casa_1", "sw: sin ventana -> openWindow url completa");
console.log(mal ? "FALLÓ " + mal : "TODO OK"); process.exit(mal ? 1 : 0);
