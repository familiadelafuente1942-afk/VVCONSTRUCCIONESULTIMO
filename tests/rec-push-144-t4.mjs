// Prueba #144 tarea 4: barridoRecordatorios (fetch simulado, sin red, datos inventados).
import { register } from "node:module";
// web-push puede no estar instalado en local: se reemplaza por un doble que deja la misma instancia para espiar los envíos
register("data:text/javascript," + encodeURIComponent("export async function resolve(s,c,n){ if(s==='web-push') return {url:'data:text/javascript,'+encodeURIComponent('const wp={setVapidDetails(){},generateVAPIDKeys(){return{publicKey:\"p\",privateKey:\"q\"}},async sendNotification(){}};globalThis.__wp=wp;export default wp;'),shortCircuit:true}; return n(s,c); }"));
process.env.SUPABASE_URL = "http://sim.local"; process.env.SUPABASE_SERVICE_KEY = "sim";
const H = { apikey: "sim" }; const NOW = Date.UTC(2027, 0, 10, 11, 0); // 08:00 AR del 2027-01-10
const f = (o) => ({ cantidad: 3, item: { obra: "o1", titulo: "Algo", id: "x" }, dias: 2, vence: "2027-01-12", ...o });
const DB = {
  push_vapid: { pub: "x", priv: "y" }, ctcods: { items: [{ id: "ct1", obra: "o1" }] },
  push_dir: { subs: [{ endpoint: "https://sim/d" }] }, push_jefe_o1: { subs: [{ endpoint: "https://sim/j" }] }, push_est_o1: { subs: [{ endpoint: "https://sim/e" }] },
  push_prop_o1: { subs: [{ endpoint: "https://sim/p" }] }, push_ct_ct1: { subs: [{ endpoint: "https://sim/c" }] }, push_aud_o1: { subs: [{ endpoint: "https://sim/a" }] },
  devped_rec_dir: f({}), devped_rec_jefe_o1: f({ cantidad: 1, posponer_hasta: "2027-01-09" }), devped_rec_est_o1: f({ posponer_hasta: "2027-01-10" }),
  devped_rec_prop_o1: f({ posponer_hasta: "2027-01-11" }), devped_rec_aud_o1: f({ cantidad: 0 }), devped_rec_ct_ct1: f({ posponer_hasta: "" }),
};
let escrituras = [];
globalThis.fetch = async (url, o) => {
  const u = new URL(url); const c = u.searchParams.get("clave") || ""; let rows = [];
  if (o && o.method === "POST") { const j = JSON.parse(o.body); DB[j.clave] = j.valor; escrituras.push(j.clave); return { ok: true, status: 201, json: async () => [j], text: async () => "" }; }
  if (c.startsWith("eq.")) { const k = decodeURIComponent(c.slice(3)); if (DB[k] !== undefined) rows = [{ clave: k, valor: DB[k], actualizado: 1 }]; }
  else if (c.startsWith("like.")) { const p = c.slice(5).replace(/\*$/, ""); rows = Object.keys(DB).filter((k) => k.startsWith(p)).map((k) => ({ clave: k, valor: DB[k], actualizado: 1 })); }
  return { ok: true, status: 200, json: async () => rows, text: async () => JSON.stringify(rows) };
};
const pushes = []; const wp = (await import("web-push")).default; wp.sendNotification = async (s, p) => { pushes.push({ to: s.endpoint, ...JSON.parse(p) }); };
const { barridoRecordatorios } = await import("../api/nexo2.js"); let mal = 0;
const ok = (c, m) => { console.log((c ? "OK  " : "MAL ") + m); if (!c) mal++; };
const antes = JSON.stringify(DB);
delete process.env.REC_PUSH;
let r = await barridoRecordatorios(H, NOW);
ok(r.map((x) => x.rol).sort().join() === "ct,dir,jefe", "lista: dir, jefe (pospuesto ayer), ct; fuera: hoy, futuro, cantidad 0");
ok(pushes.length === 0 && escrituras.length === 0 && JSON.stringify(DB) === antes, "sin REC_PUSH: ni push ni escrituras");
process.env.REC_PUSH = "0"; await barridoRecordatorios(H, NOW); ok(pushes.length === 0 && escrituras.length === 0, "REC_PUSH distinto de 1: nada");
process.env.REC_PUSH = "1";
r = await barridoRecordatorios(H, NOW, { enviar: false }); ok(r.length === 3 && pushes.length === 0 && escrituras.length === 0, "enviar:false: sin push ni escrituras");
r = await barridoRecordatorios(H, NOW);
ok(pushes.length === 3 && pushes.map((x) => x.to).sort().join() === "https://sim/c,https://sim/d,https://sim/j", "un push por persona: " + pushes.map((x) => x.to).join());
const pj = pushes.find((x) => x.to === "https://sim/j"), pd = pushes.find((x) => x.to === "https://sim/d"), pc = pushes.find((x) => x.to === "https://sim/c");
ok(pj.body === "Tenés 1 pendiente para resolver" && pd.body === "Tenés 3 pendientes para resolver" && !/\$|\d{4,}|cosas/.test(pd.body + pj.body), "texto fijo, sin montos");
ok(pj.url === "/nexo2.html?ir=rec&o=o1" && pd.url === "/nexo2.html?ir=rec&o=o1" && pc.url === "/contratistas.html?ir=rec&o=o1", "urls con ir=rec&o=");
ok(DB.cid_recpush_jefe_o1 && DB.cid_recpush_jefe_o1.dia === "2027-01-10", "marca del dia escrita");
r = await barridoRecordatorios(H, NOW + 36e5); ok(pushes.length === 3, "mismo dia: no repite");
r = await barridoRecordatorios(H, NOW + 864e5); ok(pushes.length === 7, "dia siguiente: dir, jefe, est y ct vuelven a sonar; prop sigue pospuesto (" + pushes.length + ")");
process.exit(mal ? 1 : 0);
