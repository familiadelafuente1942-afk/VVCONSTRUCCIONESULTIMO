// Prueba con datos simulados (sin red): números autorizados, herramientas por rol y respuesta por WhatsApp.
process.env.LIVELLA_WA_TOKEN = "x"; process.env.LIVELLA_WA_PHONE_ID = "1"; process.env.ANTHROPIC_API_KEY = "k"; process.env.SUPABASE_SERVICE_KEY = "s";
const { recibir } = await import("../api/_wa_livella.js");
const llamadas = { graph: [], ia: [] }; const db = { wa_autorizados: { items: [{ tel: "+54 9 11 1111-1111", nombre: "Jefe Uno", rol: "jefe", obras: ["Golf 293"] }, { tel: "5491122222222", nombre: "Seba", rol: "dir", obras: [] }] } };
let paso = {};
globalThis.fetch = async (u, o) => {
  u = String(u); const j = (x, st = 200) => ({ ok: st < 300, status: st, json: async () => x });
  if (u.includes("graph.facebook.com")) { llamadas.graph.push(JSON.parse(o.body)); return j({}); }
  if (u.includes("api.anthropic.com")) { const b = JSON.parse(o.body); llamadas.ia.push(b); const n = llamadas.ia.filter((x) => x.system === b.system).length;
    if (paso[b.system]) return j({ stop_reason: "end_turn", content: [{ type: "text", text: "Listo, hay 2 ítems." }] });
    paso[b.system] = 1; return j({ stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: b.tools.some((t) => t.name === "buscar") ? "buscar" : "obra", input: { nombre: "Otra Obra" } }] }); }
  if (u.includes("nexo2_estado")) { const m = u.match(/clave=eq\.([^&]+)/); const k = m && decodeURIComponent(m[1]);
    if (o && o.method === "POST") { const b = JSON.parse(o.body); if (/^wa_msg_/.test(b.clave)) { if (db[b.clave]) return j([]); db[b.clave] = 1; return j([b]); } db[b.clave] = b.valor; return j([]); }
    if (k && db[k] !== undefined) return j([{ valor: db[k] }]); return j([]); }
  return j([]);
};
const H = { apikey: "s" };
const msg = (id, from, txt) => ({ object: "whatsapp_business_account", entry: [{ changes: [{ value: { messages: [{ id, from, type: "text", text: { body: txt } }] } }] }] });
await recibir(H, msg("m1", "5491111111111", "como va Otra Obra?"));
await recibir(H, msg("m1", "5491111111111", "como va Otra Obra?")); // duplicado: no se contesta dos veces
await recibir(H, msg("m2", "5491199999999", "hola")); // no autorizado
const jefeTools = llamadas.ia[0].tools.map((t) => t.name);
console.assert(!jefeTools.includes("buscar") && !jefeTools.includes("novedades"), "el jefe no debe tener buscar/novedades", jefeTools);
console.assert(llamadas.graph.length === 2, "2 respuestas (jefe + no autorizado), hubo " + llamadas.graph.length);
console.assert(/ítems/.test(llamadas.graph[0].text.body), "respuesta del jefe");
console.assert(/no está habilitado/.test(llamadas.graph[1].text.body), "no autorizado");
console.log("OK jefe tools:", jefeTools.join(","), "· respuestas:", llamadas.graph.length);

// ===== pedido #106: subida de fotos y obra por rol =====
const { subirFotoWa, obraParaWa } = await import("../api/_wa_livella.js");
const subidas = []; let bucketCreado = 0, fallar = 0;
const fetchBase = globalThis.fetch;
const snaps = { snap_o1: { nombre: "Golf 293" }, snap_o2: { nombre: "Otra Obra" }, snap_o3: { nombre: "Barracas Norte" }, snap_o4: { nombre: "Barracas Sur" } };
globalThis.fetch = async (u, o) => {
  u = String(u); const j = (x, st = 200) => ({ ok: st < 300, status: st, json: async () => x });
  if (u.includes("/storage/v1/bucket")) { bucketCreado++; fallar = 0; return j({}); }
  if (u.includes("/storage/v1/object/nexo2-fotos/")) { subidas.push({ u, h: o.headers, n: o.body.length }); return fallar ? j({}, 404) : j({}); }
  if (u.includes("clave=like.snap_")) return j(Object.entries(snaps).map(([clave, valor]) => ({ clave, valor })));
  return j([]);
};
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(20)]), png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(20)]);
let url = await subirFotoWa(jpg, "image/jpeg", "o1");
console.assert(/\/storage\/v1\/object\/public\/nexo2-fotos\/o1\/wa-\d+-[a-z0-9]+\.jpg$/.test(url), "url jpg", url);
console.assert(subidas[0].h["x-upsert"] === "true" && subidas[0].h["Content-Type"] === "image/jpeg", "headers de subida");
url = await subirFotoWa(png, "image/png", "o1"); console.assert(/\.png$/.test(url), "url png", url);
console.assert(await subirFotoWa(Buffer.from("no soy una imagen"), "image/jpeg", "o1") === "", "bytes inválidos rechazados");
console.assert(await subirFotoWa(jpg, "image/jpeg", "") === "", "sin obra");
const antes = subidas.length; fallar = 1; url = await subirFotoWa(jpg, "image/jpeg", "o1");
console.assert(bucketCreado === 1 && subidas.length === antes + 2 && url, "reintento creando el bucket", bucketCreado, url);
const dirA = { rol: "dir", obras: [] }, jefeA = { rol: "jefe", obras: ["Golf 293"] };
let r = await obraParaWa(H, dirA, "Otra Obra"); console.assert(r.obra && r.obra.id === "o2", "Dirección: cualquier obra", JSON.stringify(r));
r = await obraParaWa(H, jefeA, "golf"); console.assert(r.obra && r.obra.id === "o1", "jefe: su obra", JSON.stringify(r));
r = await obraParaWa(H, jefeA, "Otra Obra"); console.assert(r.error === "no_permitida", "jefe: obra ajena", JSON.stringify(r));
r = await obraParaWa(H, jefeA, "zzzz"); console.assert(r.error === "no_encontrada", "obra inexistente", JSON.stringify(r));
r = await obraParaWa(H, dirA, "Barracas"); console.assert(r.ambigua && r.ambigua.length === 2, "ambigua para Dirección", JSON.stringify(r));
console.log("OK #106 subida y obra por rol");
globalThis.fetch = fetchBase;
