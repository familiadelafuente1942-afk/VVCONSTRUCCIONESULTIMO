// Prueba #143 punto 2.4: barridoVisitas (fetch simulado, sin red, datos inventados).
import { register } from "node:module";
// web-push puede no estar instalado en local: se reemplaza por un doble que deja la misma instancia para espiar los envíos
register("data:text/javascript," + encodeURIComponent("export async function resolve(s,c,n){ if(s==='web-push') return {url:'data:text/javascript,'+encodeURIComponent('const wp={setVapidDetails(){},generateVAPIDKeys(){return{publicKey:\"p\",privateKey:\"q\"}},async sendNotification(){}};globalThis.__wp=wp;export default wp;'),shortCircuit:true}; return n(s,c); }"));
process.env.SUPABASE_URL = "http://sim.local"; process.env.SUPABASE_SERVICE_KEY = "sim";
const H = { apikey: "sim" }; const DAY = 864e5, HOY = Date.UTC(2026, 5, 10), NOW = HOY + 15 * 36e5; // 12:00 hora Argentina
const vis = (id, d, tipo) => ({ id, fecha: HOY + d * DAY, tipo: tipo || "sup", motivo: "m" + id });
const DB = {
  codigos: { obras: { o1: { nombre: "Casa Uno" }, o2: { nombre: "Casa Dos" } } }, push_vapid: { pub: "x", priv: "y" },
  push_jefe_o1: { subs: [{ endpoint: "https://sim/j" }] }, push_dir: { subs: [{ endpoint: "https://sim/d" }] }, push_est_o1: { subs: [{ endpoint: "https://sim/e" }] },
  vis_o1: { visitas: [vis("s7", 7), vis("s3", 3), vis("s1", 1), vis("s0", 0), vis("s2", 2), vis("s8", 8), vis("sp", -1), vis("c1", 1, "cert"), vis("p3", 3, "prev")] },
  vis_o2: { visitas: [vis("t3", 3)] },
};
let escrituras = [];
globalThis.fetch = async (url, o) => {
  const u = new URL(url); const c = u.searchParams.get("clave") || ""; let rows = [];
  if (o && o.method === "POST") { const j = JSON.parse(o.body); DB[j.clave] = j.valor; escrituras.push(j.clave); return { ok: true, status: 201, json: async () => [j], text: async () => "" }; }
  if (c.startsWith("eq.")) { const k = decodeURIComponent(c.slice(3)); if (DB[k] !== undefined) rows = [{ clave: k, valor: DB[k], actualizado: 1 }]; }
  return { ok: true, status: 200, json: async () => rows, text: async () => JSON.stringify(rows) };
};
const pushes = []; const wp = (await import("web-push")).default; wp.sendNotification = async (s, p) => { pushes.push({ to: s.endpoint, ...JSON.parse(p) }); };
const { barridoVisitas } = await import("../api/nexo2.js"); let mal = 0;
const ok = (c, m) => { console.log((c ? "OK  " : "MAL ") + m); if (!c) mal++; };
const antes = JSON.stringify(DB);
// bandera apagada (por defecto): devuelve la lista, no manda ni escribe
delete process.env.VIS_PUSH;
let r = await barridoVisitas(H, NOW);
ok(r.filter((x) => x.obra === "o1").map((x) => x.visitaId + ":" + x.etapa).join() === "s7:7,s3:3,s1:1,s0:0", "lista o1: 7/3/1/0; 2, 8, pasada, cert y prev afuera");
ok(r.length === 5 && r.some((x) => x.obra === "o2" && x.visitaId === "t3"), "incluye la otra obra");
ok(pushes.length === 0 && escrituras.length === 0 && JSON.stringify(DB) === antes, "bandera apagada: ni push ni escrituras");
const x0 = r.find((x) => x.visitaId === "s0"), x1 = r.find((x) => x.visitaId === "s1"), x3 = r.find((x) => x.visitaId === "s3");
ok(x3.titulo === "Livella · Casa Uno" && x3.texto === "Supervisión de obra · Faltan 3 días" && x1.texto === "Supervisión de obra · Mañana" && x0.texto === "Supervisión de obra · Hoy" && x0.url === "/nexo2.html?ir=audit&o=o1", "titulo, textos y url");
process.env.VIS_PUSH = "0"; await barridoVisitas(H, NOW); ok(pushes.length === 0 && escrituras.length === 0, "VIS_PUSH distinto de 1: nada");
process.env.VIS_PUSH = "1";
r = await barridoVisitas(H, NOW, { enviar: false }); ok(r.length === 5 && pushes.length === 0 && escrituras.length === 0, "enviar:false con bandera: lista sin escribir ni mandar");
// hora argentina: 01:00 UTC del 11 todavia es 10 (22:00 AR); 03:00 UTC del 11 ya es 11 (00:00 AR)
r = await barridoVisitas(H, HOY + DAY + 1 * 36e5, { enviar: false }); ok(r.filter((x) => x.obra === "o1").map((x) => x.etapa).join() === "7,3,1,0", "01:00 UTC = 22:00 AR del mismo dia");
r = await barridoVisitas(H, HOY + DAY + 3 * 36e5, { enviar: false });
ok(r.map((x) => x.obra + ":" + x.visitaId + ":" + x.etapa).join() === "o1:s1:0,o1:s2:1,o1:s8:7", "00:00 AR ya es el dia siguiente");
// con bandera: manda a jefe, dir y est, una sola vez
const n0 = pushes.length; r = await barridoVisitas(H, NOW);
ok(r.length === 5, "1ra corrida devuelve 5");
const p = pushes.slice(n0), s3 = p.filter((q) => q.tag === "vis-o1-s3");
ok(s3.length === 3 && ["https://sim/j", "https://sim/d", "https://sim/e"].every((e) => s3.some((q) => q.to === e)), "s3 llega a jefe, dir y est de la obra");
ok(s3[0].title === "Livella · Casa Uno" && s3[0].body === "Supervisión de obra · Faltan 3 días" && s3[0].url === "/nexo2.html?ir=audit&o=o1", "payload");
ok(DB.cid_visaviso_o1 && DB.cid_visaviso_o1["s7|7"] === NOW && DB.cid_visaviso_o1["s0|0"] === NOW && Object.keys(DB.cid_visaviso_o1).length === 4 && DB.cid_visaviso_o2["t3|3"] === NOW, "marcas por visitaId|etapa");
ok(escrituras.indexOf("cid_visaviso_o1") >= 0 && !escrituras.some((k) => /^vis_/.test(k)), "solo escribe cid_visaviso_*");
// segunda corrida seguida: nada nuevo
const n1 = pushes.length; escrituras = []; r = await barridoVisitas(H, NOW + 36e5); ok(r.length === 0 && pushes.length === n1 && escrituras.length === 0, "2da corrida: ni push ni escrituras");
// visita movida: s7 pasa a 3 dias -> etapa nueva (s7|3) avisa una vez; la marca vieja s7|7 queda
DB.vis_o1.visitas.find((q) => q.id === "s7").fecha = HOY + 3 * DAY; r = await barridoVisitas(H, NOW + 2 * 36e5);
ok(r.length === 1 && r[0].visitaId === "s7" && r[0].etapa === 3 && pushes.length === n1 + 3 && DB.cid_visaviso_o1["s7|7"] === NOW && DB.cid_visaviso_o1["s7|3"] === NOW + 2 * 36e5, "visita movida: etapa nueva avisa una vez, marca vieja intacta");
r = await barridoVisitas(H, NOW + 3 * 36e5); ok(r.length === 0 && pushes.length === n1 + 3, "y no se repite");
// tipo cert / prev nunca avisan; sin vis_ o con datos raros no rompe
DB.vis_o2 = { visitas: "mal" }; DB.vis_o3 = null; DB.codigos.obras.o3 = {}; ok(Array.isArray(await barridoVisitas(H, NOW)), "datos raros: no lanza");
ok(!pushes.some((q) => /c1|p3/.test(q.tag)), "cert y prev sin push");
process.exit(mal ? 1 : 0);
