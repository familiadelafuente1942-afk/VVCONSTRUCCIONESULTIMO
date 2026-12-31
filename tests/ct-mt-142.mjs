// Prueba #142 punto 7 tareas 1 y 2: «Más tiempo» de contratistas.html (selector de tarea, validación, doble toque, sin señal) + ct_new noconv/mt.
// Navegador local + Playwright: se extraen las funciones reales del HTML con stubs (datos inventados, sin /api).
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const { chromium } = await import(fs.existsSync("/opt/npm-tools/node_modules/playwright") ? "/opt/npm-tools/node_modules/playwright/index.mjs" : "playwright");
const root = path.resolve(import.meta.dirname, "../public");
const srv = http.createServer((q, r) => { r.setHeader("Content-Type", "text/html"); r.end("<html><body></body></html>"); }).listen(0);
const html = fs.readFileSync(path.join(root, "contratistas.html"), "utf8");
const a = html.indexOf("function dibujaRecl"), b = html.indexOf("window.ligaPed=");
if (a < 0 || b < a) throw new Error("no se encontró mtForm");
const src = html.slice(a, b);
const br = await chromium.launch(); const pg = await br.newPage(); await pg.goto(`http://localhost:${srv.address().port}/`);
const out = await pg.evaluate(async (src) => {
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const $ = (s) => document.querySelector(s);
  const E = { obras: [{ id: "oA" }, { id: "oB" }], llamadas: [], resp: null, avisos: [] };
  const TAREAS = { oA: [{ n: "Losa", e: Date.UTC(2026, 11, 20, 3) }], oB: [], oC: null };
  const mk = new Function("E", "esc", "$", `
    let NEW=null,ERR='',VISTA='nuevo',ITEMS=[],SEL=null,PDFS={},AUTOPDF={};
    const CT={get obra(){return E.obras[0].id}},NC={MOT:[['a','Lluvia'],['b','Material'],['c','Otro']]},gi=()=>'',OBS=()=>E.obras,locSrc=u=>u,cred=()=>({}),hoyISO=()=>'2026-12-31',aviso=m=>E.avisos.push(m),scrollTo=()=>{},pendAplicar=x=>x,abrirDictado=()=>{},fotosLocal=async()=>({ok:[]}),msgFotos=()=>'';
    const ncTareas=ob=>ob?E.T[ob]:null;
    const api=async b=>{E.llamadas.push(b);return E.resp?E.resp(b):{ok:true,rec:{id:'r'+E.llamadas.length}}};
    const draw=()=>{document.body.innerHTML=NEW?(NEW.esRecl?dibujaRecl():mtForm(NEW)):'<p id="fin">fin</p>';if(NEW){if(NEW.esRecl)ligaRecl();else ligaMt()}};
    ${src};
    return {abrirRecl:(o)=>abrirRecl(o),abrir:(obra)=>{NEW={obra,tipo:'noconv',esMt:true,fotos:[],mt:{tarea:'',motivos:[],dias:'',que:''}};ERR='';VISTA='nuevo';draw()},get:()=>({NEW,ERR,VISTA}),mtOb,mtFin,enviarMt};`);
  const R = {}; E.T = TAREAS; const S = mk(E, esc, $);
  const v = (id, x) => { const e = document.getElementById(id); e.value = x; e.dispatchEvent(new Event(e.tagName === "SELECT" ? "change" : "input", { bubbles: true })); };
  const clic = (sel) => document.querySelector(sel).click();
  // (a) varias obras sin elegir
  S.abrir(""); R.sinObra = document.body.innerHTML;
  v("mt-obra", "oA"); R.tras = document.getElementById("mt-tarea").tagName + "|" + document.getElementById("mt-tarea").disabled;
  R.opts = [...document.querySelectorAll("#mt-tarea option")].map((o) => o.textContent);
  v("mt-obra", "oB"); R.vacio = document.getElementById("mt-tarea").tagName; // sin tareas: texto libre
  E.obras = [{ id: "oC" }]; S.abrir(""); R.una = S.mtOb(S.get().NEW) + "|" + /Cargando/.test(document.body.innerHTML) + "|" + !document.getElementById("mt-obra");
  // (b)(c) selector con tareas: fecha Terminaría el dd/mm/aaaa
  E.obras = [{ id: "oA" }, { id: "oB" }]; S.abrir("oA"); v("mt-tarea", "Losa"); v("mt-dias", "10"); R.term = document.getElementById("mt-term").value;
  v("mt-dias", "1234"); R.diasTope = document.getElementById("mt-dias").value;
  const env = async (dias, tarea, obra) => { E.llamadas.length = 0; E.avisos.length = 0; E.resp = null; S.abrir(obra); const e = document.getElementById("mt-tarea"); if (e.tagName === "SELECT") { e.value = tarea; } else e.value = tarea; clic('[data-mt-mot="a"]'); v("mt-dias", dias); return document.getElementById("mt-enviar"); };
  let b = await env("0", "Losa", "oA"); b.click(); await new Promise((r) => setTimeout(r, 20)); R.cero = E.llamadas.length + "|" + S.get().ERR;
  b = await env("1000", "Losa", "oA"); document.getElementById("mt-dias").value = "1000"; b.click(); await new Promise((r) => setTimeout(r, 20)); R.mil = E.llamadas.length ? E.llamadas[0].rec.nc.mt.dias : 0;
  b = await env("999", "Losa", "oA"); b.click(); b.click(); await new Promise((r) => setTimeout(r, 30)); R.doble = E.llamadas.length; R.doc = JSON.stringify(E.llamadas[0] && E.llamadas[0].rec.nc.mt); R.tareaNom = E.llamadas[0] && E.llamadas[0].rec.nc.tareaNom;
  // sin señal
  b = await env("5", "Losa", "oA"); E.resp = () => ({ ok: true, pendiente: true, rec: { id: "p1" } }); b.click(); await new Promise((r) => setTimeout(r, 30)); R.pend = E.avisos.join() + "|" + (S.get().NEW === null);
  // texto libre (obra sin tareas) y obra única
  b = await env("3", "Pintar muro", "oB"); b.click(); await new Promise((r) => setTimeout(r, 30)); R.libre = E.llamadas.length + "|" + (E.llamadas[0] && E.llamadas[0].rec.nc.tareaNom + "|" + E.llamadas[0].rec.nc.tareaId + "|" + E.llamadas[0].obra);
  E.obras = [{ id: "oA" }]; b = await env("2", "Losa", ""); b.click(); await new Promise((r) => setTimeout(r, 30)); R.unica = E.llamadas.length + "|" + (E.llamadas[0] && E.llamadas[0].obra);
  // falla de red: queda reintentable
  E.obras = [{ id: "oA" }, { id: "oB" }]; b = await env("4", "Losa", "oA"); E.resp = () => { throw new Error("red"); }; b.click(); await new Promise((r) => setTimeout(r, 30)); R.falla = S.get().NEW && S.get().NEW.enviando === false && /No se pudo enviar/.test(S.get().ERR);
  // ---- Reclamo (mismo selector de tarea)
  const rc = () => document.getElementById("rc-tarea");
  E.obras = [{ id: "oA" }, { id: "oB" }]; S.abrirRecl("");
  R.rSin = rc().tagName + "|" + rc().disabled + "|" + /Elegí primero la obra/.test(document.body.innerHTML);
  v("rc-obra", "oA"); v("rc-tarea", "Losa"); R.rTar = rc().value;
  v("rc-obra", "oB"); R.rCambio = rc().tagName + "|" + S.get().NEW.recl.tarea; // obra nueva sin tareas: texto libre y tarea vaciada
  v("rc-obra", "oA"); R.rVuelta = rc().value;
  E.obras = [{ id: "oC" }]; E.T.oC = null; S.abrirRecl(""); R.rUna = S.get().NEW.obra + "|" + /Cargando/.test(document.body.innerHTML);
  E.T.oC = []; S.abrirRecl(""); R.rVacio = rc().tagName;
  E.T.oC = [{ n: "Losa", e: 1 }]; S.abrirRecl(""); document.querySelector('[data-rc-cat="otra"]').click(); v("rc-que", "falta"); E.llamadas.length = 0; E.resp = null; document.getElementById("rc-enviar").click(); await new Promise((r) => setTimeout(r, 30)); R.rEnv = E.llamadas.length + "|" + (E.llamadas[0] && E.llamadas[0].obra);
  E.obras = [{ id: "oA" }, { id: "oB" }]; S.abrirRecl(""); document.querySelector('[data-rc-cat="otra"]').click(); v("rc-que", "falta"); E.llamadas.length = 0; document.getElementById("rc-enviar").click(); await new Promise((r) => setTimeout(r, 20)); R.rSinEnv = E.llamadas.length + "|" + S.get().ERR;
  // falla de carga del cronograma: la pantalla pasa a texto libre (ncTareas devuelve [] al fallar)
  E.T.oB = []; S.abrirRecl("oB"); R.rFalla = rc().tagName + "|" + /Cargando/.test(document.body.innerHTML);
  return R;
}, src);
let mal = 0; const ok = (c, m) => { console.log((c ? "OK  " : "MAL ") + m); if (!c) mal++; };
ok(/Elegí primero la obra/.test(out.sinObra) && /id="mt-tarea"[^>]*disabled/.test(out.sinObra) && !/Cargando/.test(out.sinObra), "(a) varias obras sin elegir: «Elegí primero la obra» deshabilitado");
ok(out.tras === "SELECT|false" && out.opts.includes("Losa"), "(a) al elegir obra se redibuja con las tareas");
ok(out.vacio === "INPUT", "(b) sin tareas: texto libre");
ok(out.una === "oC|true|true", "(a) obra única preseleccionada (consulta en curso: «Cargando…», sin selector de obra)");
ok(out.term === "30/12/2026" && out.diasTope === "123", "(c) «Terminaría el» día/mes/año; días solo 3 dígitos");
ok(out.cero.startsWith("0|") && /1 a 999/.test(out.cero), "(c) 0 días no envía");
ok(out.mil <= 999, "(c) 1000 días no se puede mandar (se corta a 3 dígitos)");
ok(out.doble === 1 && out.tareaNom === "Losa" && JSON.parse(out.doc).dias === 999 && JSON.parse(out.doc).terminaria === "2029-09-14", "(c) doble toque = una sola constancia; 999 días válido");
ok(/Guardado/.test(out.pend) && out.pend.endsWith("true"), "(c) sin señal: queda guardado");
ok(out.libre === "1|Pintar muro||oB", "(b) tarea libre sin id");
ok(out.unica === "1|oA", "(a) obra única se envía sin elegir");
ok(out.falla === true, "(c) falla: datos siguen y se puede reintentar");
ok(/^SELECT\|true\|true$/.test(out.rSin), "(Reclamo) varias obras sin elegir: «Elegí primero la obra» deshabilitado");
ok(out.rTar === "Losa" && out.rCambio === "INPUT|" && out.rVuelta === "", "(Reclamo) al cambiar de obra se vacía la tarea");
ok(out.rUna === "oC|true", "(Reclamo) obra única preseleccionada (aquí consulta en curso: «Cargando…»)");
ok(out.rVacio === "INPUT", "(Reclamo) cronograma vacío: texto libre");
ok(out.rEnv === "1|oC" && out.rSinEnv.startsWith("0|"), "(Reclamo) obra única se envía; varias sin elegir no envía");
ok(out.rFalla === "INPUT|false", "(Reclamo) falla de carga: texto libre, sin «Cargando…»");
await br.close(); srv.close();
// ---- servidor: ct_new noconv/mt, constancias viejas intactas
process.env.SUPABASE_URL = "http://sim.local"; process.env.SUPABASE_SERVICE_KEY = "sim"; process.env.NEXO_DIR_CODE = "DIRSIM1";
const DB = { codigos: { v: JSON.stringify({ dir: "DIRSIM1", obras: { o1: { j: "JEFE1" } } }) }, ctcods: { items: [{ id: "ct1", cod: "CT-UNO", nombre: "Plomeria Uno", rubro: "Plomería", obra: "o1" }], nro: 5 }, ctrec_o1: { items: [{ id: "viejo1", tipo: "noconv", titulo: "Tarea no convencional · X", estado: "recibido", creado: 1, ctId: "ct1" }] } };
globalThis.fetch = async (url, o) => { const u = new URL(url); const c = u.searchParams.get("clave") || ""; let rows = [];
  if (o && o.method === "POST") { const j = JSON.parse(o.body); (Array.isArray(j) ? j : [j]).forEach((r) => { DB[r.clave] = r.valor; }); return { ok: true, status: 201, json: async () => [], text: async () => "" }; }
  if (c.startsWith("eq.")) { const k = decodeURIComponent(c.slice(3)); if (DB[k] !== undefined) rows = [{ clave: k, valor: DB[k], actualizado: 1 }]; }
  else if (c.startsWith("like.")) { const p = c.slice(5).replace(/\*$/, ""); rows = Object.keys(DB).filter((k) => k.startsWith(p)).map((k) => ({ clave: k, valor: DB[k], actualizado: 1 })); }
  return { ok: true, status: 200, json: async () => rows, text: async () => JSON.stringify(rows) }; };
const res = () => { const r = { code: 200, body: null, setHeader() { return r; }, status(x) { r.code = x; return r; }, json(x) { r.body = x; return r; }, send(x) { r.body = x; return r; }, end() { return r; } }; return r; };
const nexo2 = (await import("../api/nexo2.js")).default;
const nuevo = async (nc) => { const r = res(); await nexo2({ method: "POST", headers: { host: "x" }, query: {}, body: { op: "ct_new", obra: "o1", cred: { rol: "ct", codigo: "CT-UNO" }, rec: { tipo: "noconv", fecha: "2026-12-31", fotos: [], archivos: [], nc } } }, r); return r; };
const base = { tareaId: "", tareaNom: "Losa", otra: false, ubic: "", motivos: ["material"], otroTxt: "", desc: "Losa", hab: { n: 0, u: "d", p: 1 }, real: { n: 5, u: "d", p: 1 }, estadoT: "hacer", pideEcon: false, simple: true };
let r = await nuevo({ ...base, mt: { dias: 5, terminaria: "2027-01-05" } });
ok(r.body && r.body.ok && r.body.rec.nc.mt.dias === 5 && r.body.rec.nc.mt.terminaria === "2027-01-05" && r.body.rec.titulo === "Más tiempo · Losa", "servidor: Más tiempo válido, tarea sin id");
r = await nuevo({ ...base, mt: { dias: 0 } }); ok(r.code === 400, "servidor: 0 días 400");
r = await nuevo({ ...base, mt: { dias: 1000 } }); ok(r.code === 400, "servidor: 1000 días 400");
const gu = typeof DB.ctrec_o1 === "string" ? JSON.parse(DB.ctrec_o1) : DB.ctrec_o1;
ok(gu.items.some((x) => x.id === "viejo1" && x.titulo === "Tarea no convencional · X" && x.estado === "recibido" && !x.nc) && gu.items.some((x) => x.titulo === "Más tiempo · Losa"), "constancia vieja intacta junto a la nueva");
console.log(mal ? "FALLÓ " + mal : "TODO OK"); process.exit(mal ? 1 : 0);
