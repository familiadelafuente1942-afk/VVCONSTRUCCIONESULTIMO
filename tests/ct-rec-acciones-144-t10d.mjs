// Pedido #144 t10d: rec_save conserva posponer_hasta + botones Abrir/Posponer + actualización sola (servidor con fetch simulado y navegador local con Playwright; códigos inventados).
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

// (1) servidor: rec_save sin posponer_hasta conserva el guardado; con él lo cambia
const rec = { cantidad: 3, item: { obra: "o1", titulo: "Aprobar", id: "ad_7" }, dias: 5, vence: "2027-01-10" };
let r = await op("rec_save", "o1", { rol: "dir", codigo: "DIRSIM1" }, { rec: { ...rec, posponer_hasta: "2027-01-05" } });
ok(r.code === 200 && DB.devped_rec_dir.posponer_hasta === "2027-01-05", "con posponer_hasta: se guarda");
r = await op("rec_save", "o1", { rol: "dir", codigo: "DIRSIM1" }, { rec: { ...rec, cantidad: 4 } });
ok(r.code === 200 && DB.devped_rec_dir.cantidad === 4 && DB.devped_rec_dir.posponer_hasta === "2027-01-05", "sin posponer_hasta: conserva el posponer de otro aparato");
r = await op("rec_save", "o1", { rol: "jefe", codigo: "JEFE1" }, { rec });
ok(r.code === 200 && DB.devped_rec_jefe_o1.posponer_hasta === "", "sin fila previa: queda vacío");
r = await op("rec_save", "o1", { rol: "dir", codigo: "DIRSIM1" }, { rec: { ...rec, posponer_hasta: "" } });
ok(r.code === 200 && DB.devped_rec_dir.posponer_hasta === "", "posponer_hasta vacío explícito: lo limpia");

// (2) páginas: bloques reales del HTML en un navegador con /api simulado
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const { chromium } = await import(fs.existsSync("/opt/npm-tools/node_modules/playwright") ? "/opt/npm-tools/node_modules/playwright/index.mjs" : "playwright");
const h = fs.readFileSync(path.resolve(import.meta.dirname, "../public/contratistas.html"), "utf8");
const sl = (a, b) => { const i = h.indexOf(a), j = h.indexOf(b, i); if (i < 0 || j < i) throw new Error("falta " + a); return h.slice(i, j); };
const src = sl("/*CTREC-INI*/", "/*CTRECACC-FIN*/");
ok(!/cosas/i.test(src) && !/setInterval/.test(sl("/*CTRECACC-INI*/", "/*CTRECACC-FIN*/")), "sin «cosas» y sin setInterval nuevos");
ok(/try\{ctRecActualizar\(\)\}catch\(e\)\{\}\}/.test(sl("async function semCargar", "window.semCtCargar")), "semCargar llama a ctRecActualizar");
ok(/function ligar\(a\)\{if\(window\.ctRecAcc\)ctRecAcc\(a\)/.test(h) && h.includes("abrir:abrirRef"), "el Inicio arma los botones y expone abrir");
const srv = http.createServer((q, s) => { s.setHeader("Content-Type", "text/html"); s.end("<html><body><div id='app'></div></body></html>"); }).listen(0);
const br = await chromium.launch(); const pg = await br.newPage(); await pg.goto(`http://localhost:${srv.address().port}/`);
const out = await pg.evaluate(async (src) => {
  const R = {}, NOW = Date.now(), esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const E = { P: [{ t: NOW - 50 * 36e5, o: "Casa", tit: "Reclamo grieta", id: "r1" }], llamadas: [], srvPos: "", abierto: null, sinIni: false };
  const f = new Function("E", "esc", `
    const CT={codigo:'X',obra:'ob1'},cred=()=>({rol:'ct',codigo:'X'}),ctPushCartelPendiente=()=>false;
    const api=async b=>{E.llamadas.push(b);if(b.op==='rec_get')return{ok:true,rec:E.srvPos?{posponer_hasta:E.srvPos}:null};return{ok:true}};
    window.__ctIni=E.sinIni?undefined:{datos:()=>({P:E.P}),abrir:r=>{E.abierto=r}};
    ${src};
    return {ctRecPublicar,ctRecActualizar,ctRecAcc,ctRecHtml,ctRecRefrescar,ctRecPosponer,ctRecFechaMas};`);
  const dib = (F) => { document.getElementById("app").innerHTML = '<div class="ctini" id="ctini">' + F.ctRecHtml() + "<div class='ctp'>Para resolver</div></div>"; F.ctRecAcc(document); };
  try { localStorage.removeItem("ctrec-pos"); } catch (e) {}
  // resguardo: sin __ctIni no hace nada ni rompe
  E.sinIni = true; let F = f(E, esc); R.sinIni = await F.ctRecPublicar() + "|" + E.llamadas.length; E.sinIni = false;
  // publica rec_save (punto 1) sin posponer_hasta
  F = f(E, esc); R.pub = await F.ctRecPublicar(); const g = E.llamadas.find((x) => x.op === "rec_save");
  R.pubRec = g ? g.rec.cantidad + "|" + g.rec.item.id + "|" + ("posponer_hasta" in g.rec) : "";
  // botones
  dib(F); R.btns = [...document.querySelectorAll(".ctrec-btns button")].map((b) => b.textContent).join(",");
  document.querySelectorAll(".ctrec-btns button")[0].click(); R.abrio = JSON.stringify(E.abierto);
  R.btnsTras = document.querySelectorAll(".ctrec-btns button").length;
  // posponer: menú, guarda local y servidor, y lo vencido sigue en Para resolver
  [...document.querySelectorAll(".ctrec-btns button")].find((b) => b.textContent === "Posponer").click();
  R.menu = [...document.querySelectorAll(".ctrec-btns button")].map((b) => b.textContent).join(",");
  E.llamadas.length = 0; [...document.querySelectorAll(".ctrec-btns button")].find((b) => b.textContent === "En 3 días").click(); await new Promise((r) => setTimeout(r, 30));
  const pos = localStorage.getItem("ctrec-pos"); R.pos = pos === F.ctRecFechaMas(3); R.tres = pos > F.ctRecFechaMas(1);
  const s = E.llamadas.find((x) => x.op === "rec_save"); R.srv = !!(s && s.rec.posponer_hasta === pos && s.rec.cantidad === 1);
  R.quita = !document.querySelector(".ctrec"); R.sigue = E.P.length === 1 && !!document.querySelector(".ctp");
  localStorage.setItem("ctrec-pos", F.ctRecFechaMas(1)); dib(F); R.oculto = !document.querySelector(".ctrec");
  // otro aparato pospuso más tarde: se toma el del servidor
  localStorage.removeItem("ctrec-pos"); E.srvPos = F.ctRecFechaMas(2); F = f(E, esc); await F.ctRecActualizar(); R.sinc = localStorage.getItem("ctrec-pos") === E.srvPos;
  // actualización sola: al resolver lo pendiente desaparece; al volver aparece con botones
  localStorage.removeItem("ctrec-pos"); E.srvPos = ""; const ini = document.getElementById("ctini"); ini.innerHTML = "<div class='ctp'>x</div>";
  F = f(E, esc); F.ctRecRefrescar(); R.aparece = !!document.querySelector(".ctrec") && document.querySelectorAll(".ctrec-btns button").length === 2;
  E.P = []; F.ctRecRefrescar(); R.desaparece = !document.querySelector(".ctrec");
  E.P = [{ t: NOW - 50 * 36e5, o: "Casa", tit: "Reclamo grieta", id: "r1" }, { t: NOW - 60 * 36e5, o: "Casa", tit: "Otro", id: "r2" }]; F.ctRecRefrescar();
  R.texto = document.querySelector(".ctrec-txt").textContent; E.P.pop(); F.ctRecRefrescar(); R.texto2 = document.querySelector(".ctrec-txt").textContent;
  // ref de Abrir para cada tipo de ítem
  E.P = [{ t: NOW - 50 * 36e5, o: "A", tit: "s", sem: "o|1" }]; document.querySelector(".ctrec").remove(); F.ctRecRefrescar(); document.querySelector(".ctrec-btns button").click(); R.abreSem = JSON.stringify(E.abierto);
  return R;
}, src);
console.log(JSON.stringify(out));
ok(out.sinIni === "false|0", "sin __ctIni: no hace nada ni rompe");
ok(out.pub === true && out.pubRec === "1|r1|false", "publica rec_save desde window.__ctIni, sin posponer_hasta");
ok(out.btns === "Abrir,Posponer" && out.abrio === '{"id":"r1"}' && out.btnsTras === 2, "Abrir lleva al ítem que nombra el recordatorio");
ok(out.menu === "Mañana,En 3 días", "Posponer ofrece Mañana y En 3 días");
ok(out.pos && out.tres && out.srv && out.quita && out.sigue, "Posponer guarda local y servidor, y no saca nada de Para resolver");
ok(out.oculto, "pospuesto: el recuadro no se dibuja");
ok(out.sinc, "toma el posponer del servidor (otro aparato)");
ok(out.aparece && out.desaparece, "se actualiza sola: aparece y desaparece sin recargar");
ok(/Tenés 2 pendientes/.test(out.texto) && /Tenés 1 pendiente /.test(out.texto2), "el texto se actualiza solo");
ok(out.abreSem === '{"sem":"o|1"}', "Abrir usa la referencia del ítem (informe)");
await br.close(); srv.close();
console.log(mal ? "FALLA ct-rec-acciones-144-t10d" : "OK ct-rec-acciones-144-t10d");
process.exit(mal ? 1 : 0);
