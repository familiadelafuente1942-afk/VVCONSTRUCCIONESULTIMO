// Prueba #142 punto 8: barridoAlerta24 (fetch simulado, sin red, datos inventados).
import { register } from "node:module";
// web-push puede no estar instalado en local: se reemplaza por un doble que deja la misma instancia para espiar los envíos
register("data:text/javascript," + encodeURIComponent("export async function resolve(s,c,n){ if(s==='web-push') return {url:'data:text/javascript,'+encodeURIComponent('const wp={setVapidDetails(){},generateVAPIDKeys(){return{publicKey:\"p\",privateKey:\"q\"}},async sendNotification(){}};globalThis.__wp=wp;export default wp;'),shortCircuit:true}; return n(s,c); }"));
process.env.SUPABASE_URL = "http://sim.local"; process.env.SUPABASE_SERVICE_KEY = "sim";
const H = { apikey: "sim" }; const NOW = 2e12, h = 36e5;
const mk = (id, o) => ({ id, obra: "o1", ctId: "ct1", titulo: "Reclamo " + id, recl: { cat: "otra" }, estado: "abierto", hist: [], ...o });
const DB = {
  push_vapid: { pub: "x", priv: "y" }, push_dir: { subs: [{ endpoint: "https://sim/1" }] },
  ctrec_o1: { items: [
    mk("a25", { creado: NOW - 25 * h }), mk("a23", { creado: NOW - 10 * h }), mk("conresp", { creado: NOW - 30 * h, primeraResp: NOW - 5 * h }),
    mk("recibidoJ", { creado: NOW - 30 * h, recibidoJ: { t: NOW - 20 * h, por: "jefe" } }), mk("esc", { creado: NOW - 30 * h, esc: { t: NOW - 3 * h, txt: "x" } }),
    mk("cerr", { creado: NOW - 30 * h, estado: "cerrado", cerradoT: 1 }),
    { id: "viejo", obra: "o1", ctId: "ct1", titulo: "Viejo", estado: "abierto", creado: NOW - 99 * h, hist: [] },
    { id: "ped", obra: "o1", ctId: "ct1", ped: true, titulo: "Pedido", creado: NOW - 99 * h, hist: [] },
    { id: "adic", obra: "o1", ctId: "ct1", tipo: "adicional", titulo: "Adic", creado: NOW - 99 * h, hist: [] } ] },
  ctrec_o2: { items: [mk("b25", { obra: "o2", creado: NOW - 40 * h })] },
};
let escrituras = [];
globalThis.fetch = async (url, o) => {
  const u = new URL(url); const c = u.searchParams.get("clave") || ""; let rows = [];
  if (o && o.method === "POST") {
    const j = JSON.parse(o.body);
    if (/ignore-duplicates/.test((o.headers || {}).Prefer || "")) { if (DB[j.clave] !== undefined) return { ok: true, status: 200, json: async () => [], text: async () => "" }; DB[j.clave] = j.valor; return { ok: true, status: 201, json: async () => [j], text: async () => "" }; }
    DB[j.clave] = j.valor; escrituras.push(j.clave); return { ok: true, status: 201, json: async () => [], text: async () => "" };
  }
  if (c.startsWith("eq.")) { const k = decodeURIComponent(c.slice(3)); if (DB[k] !== undefined) rows = [{ clave: k, valor: DB[k], actualizado: 1 }]; }
  else if (c.startsWith("like.")) { const p = c.slice(5).replace(/\*$/, ""); rows = Object.keys(DB).filter((k) => k.startsWith(p)).map((k) => ({ clave: k, valor: DB[k], actualizado: 1 })); }
  return { ok: true, status: 200, json: async () => rows, text: async () => JSON.stringify(rows) };
};
const pushes = []; const wp = (await import("web-push")).default; wp.sendNotification = async (s, p) => { pushes.push(JSON.parse(p)); };
const { barridoAlerta24 } = await import("../api/nexo2.js"); let mal = 0;
const ok = (c, m) => { console.log((c ? "OK  " : "MAL ") + m); if (!c) mal++; };
const it = (ob, id) => DB["ctrec_" + ob].items.find((x) => x.id === id);
const viejosAntes = JSON.stringify(["viejo", "ped", "adic"].map((i) => it("o1", i)));
const n1 = await barridoAlerta24(H, NOW);
ok(n1 === 3 && pushes.length === 3, "1er barrido: 3 alertas, 3 push (" + n1 + "/" + pushes.length + ")");
const a = it("o1", "a25");
ok(a.alerta24 && a.alerta24.t === NOW && a.editado === NOW && a.hist.length === 1 && a.hist[0].interno === true && a.hist[0].tx === "24 h sin respuesta de Jefatura · alerta a Dirección", "25 h: marca, historial interno y editado");
ok(pushes.some((p) => p.tag === "ct24-a25" && p.title === "24 h sin respuesta: reclamo") && pushes.some((p) => p.tag === "ct24-b25"), "push a Dirección con tag ct24-<id> (y otra obra)");
ok(!it("o1", "a23").alerta24 && !it("o1", "conresp").alerta24 && !it("o1", "esc").alerta24 && !it("o1", "cerr").alerta24, "menos de 24 h, con primeraResp, escalado y cerrado: nada");
ok(!!it("o1", "recibidoJ").alerta24, "solo recibidoJ: sí alerta");
ok(JSON.stringify(["viejo", "ped", "adic"].map((i) => it("o1", i))) === viejosAntes, "viejos, pedidos y adicionales intactos");
escrituras = []; const n2 = await barridoAlerta24(H, NOW + 2 * h);
ok(n2 === 0 && pushes.length === 3 && escrituras.length === 0, "2do barrido: sin cambios ni push ni escrituras");
const [x, y] = await Promise.all([barridoAlerta24(H, NOW + 3 * h), barridoAlerta24(H, NOW + 3 * h)]);
ok(x + y === 0 && pushes.length === 3, "barridos simultáneos sobre lo ya alertado: nada");
// contesta después -> se apaga sin sonar
it("o1", "a25").primeraResp = NOW + 5 * h; const n3 = await barridoAlerta24(H, NOW + 6 * h);
const a2 = it("o1", "a25");
ok(n3 === 0 && pushes.length === 3 && a2.alerta24.t === NOW && a2.alerta24.off === NOW + 5 * h && a2.hist.length === 2 && a2.hist[1].tx === "Contestó Jefatura (alerta apagada)" && a2.hist[1].interno, "contesta después: off + línea, sin push");
escrituras = []; await barridoAlerta24(H, NOW + 7 * h); ok(escrituras.length === 0 && it("o1", "a25").hist.length === 2, "apagada una sola vez");
// carrera: dos barridos a la vez sobre un reclamo nuevo -> un solo push
DB.ctrec_o3 = { items: [mk("c25", { obra: "o3", creado: NOW - 25 * h })] }; const p0 = pushes.length;
await Promise.all([barridoAlerta24(H, NOW + 8 * h), barridoAlerta24(H, NOW + 8 * h)]);
ok(pushes.length - p0 === 1, "dos barridos simultáneos: un solo push (" + (pushes.length - p0) + ")");
DB.ctrec_o4 = { items: [mk("d23", { obra: "o4", creado: NOW - 23 * h })] }; const p1 = pushes.length; await barridoAlerta24(H, NOW);
ok(pushes.length === p1 && !it("o4", "d23").alerta24, "23 h exactas: nada");
process.exit(mal ? 1 : 0);
