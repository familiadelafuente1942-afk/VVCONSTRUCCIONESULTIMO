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
