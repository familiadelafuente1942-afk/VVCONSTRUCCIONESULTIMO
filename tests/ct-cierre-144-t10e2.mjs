// Pedido #144 t10e.2: cierre de Contratistas del recordatorio, de punta a punta (fetch simulado y navegador local; sin red ni obra real; códigos inventados).
process.env.SUPABASE_URL = "http://sim.local"; process.env.SUPABASE_SERVICE_KEY = "sim"; process.env.NEXO_DIR_CODE = "DIRSIM1";
const DB = {
  codigos: { v: JSON.stringify({ dir: "DIRSIM1", obras: { o1: { j: "JEFE1", a: "AUD1", clave: "PROP1" } } }) },
  ctcods: { items: [{ id: "c1", cod: "CT1", nombre: "Uno", obra: "o1", obraNombre: "O1" }], nro: 1 },
};
let IA = 0; // llamadas a la IA (debe fallar: el texto es fijo)
globalThis.fetch = async (url, o) => {
  if (String(url).includes("anthropic")) { IA++; throw new Error("IA caída"); }
  const u = new URL(url); const c = u.searchParams.get("clave") || ""; let rows = [];
  if (o && o.method === "POST") { const j = JSON.parse(o.body); (Array.isArray(j) ? j : [j]).forEach((r) => { DB[r.clave] = r.valor; }); return { ok: true, status: 201, json: async () => [], text: async () => "" }; }
  if (c.startsWith("eq.")) { const k = decodeURIComponent(c.slice(3)); if (DB[k] !== undefined) rows = [{ clave: k, valor: DB[k], actualizado: 1 }]; }
  else if (c.startsWith("like.")) { const p = c.slice(5).replace(/\*$/, ""); rows = Object.keys(DB).filter((k) => k.startsWith(p)).map((k) => ({ clave: k, valor: DB[k], actualizado: 1 })); }
  return { ok: true, status: 200, json: async () => rows, text: async () => JSON.stringify(rows) };
};
const res = () => { const r = { code: 200, body: null, setHeader() { return r; }, status(x) { r.code = x; return r; }, json(x) { r.body = x; return r; }, send(x) { r.body = x; return r; }, end() { return r; } }; return r; };
const { default: nexo2, barridoRecordatorios } = await import("../api/nexo2.js"); let mal = 0;
const ok = (c, m) => { console.log((c ? "OK  " : "MAL ") + m); if (!c) mal++; };
let nOk = 0, nTot = 0; const ck = (c, m) => { nTot++; if (c) nOk++; ok(c, m); };
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const { chromium } = await import(fs.existsSync("/opt/npm-tools/node_modules/playwright") ? "/opt/npm-tools/node_modules/playwright/index.mjs" : "playwright");
const h = fs.readFileSync(path.resolve(import.meta.dirname, "../public/contratistas.html"), "utf8");
const sl = (a, b) => { const i = h.indexOf(a), j = h.indexOf(b, i); if (i < 0 || j < i) throw new Error("falta " + a); return h.slice(i, j); };
const src = sl("/*CTREC-INI*/", "/*CTRECACC-FIN*/");
const lee = sl("try{const q0=new URLSearchParams", "const c=q0.get('c')");
const subExpr = sl("P.length?P.length+(P.length===1?' espera'", ",P,nvP,'Nada para resolver por ahora.'"); // subtítulo real de «Para resolver»
const htmlIni = sl("function html(){", "function abrirRef");
// (6) sin montos ni setInterval nuevos, y el orden real en el Inicio
ck(!/setInterval|cosas|\$\s*\d|monto|precio/i.test(src), "bloque del recordatorio: sin setInterval, sin «cosas», sin montos");
ck(htmlIni.indexOf("ctRecHtml()") > 0 && htmlIni.indexOf("ctRecHtml()") < htmlIni.indexOf("'Para resolver'"), "el Inicio dibuja el recordatorio ARRIBA de «Para resolver»");
ck(!/fetch|anthropic/i.test(src.replace(/\/\*[^]*?\*\//g, "")), "el recuadro no llama a la IA (texto fijo)");

const srv = http.createServer((q, s) => { s.setHeader("Content-Type", "text/html"); s.end("<html><body><div id='app'></div></body></html>"); }).listen(0);
const br = await chromium.launch(); const base = `http://localhost:${srv.address().port}/`;
const NOW = Date.now();
async function pagina(qs, P) {
  const pg = await br.newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(e.message)); await pg.goto(base + qs);
  const r = await pg.evaluate(async ({ src, lee, subExpr, P }) => {
    const R = {}, esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const E = { P, llamadas: [], abierto: null, draws: 0 };
    const f = new Function("E", "esc", `
      let CT={codigo:'X',obra:'ob1'},ADIC='',PREV=null,VISTA='x';const cred=()=>({rol:'ct',codigo:'X'}),ctPushCartelPendiente=()=>false,draw=()=>{E.draws++},scrollTo=()=>{};
      const api=async b=>{E.llamadas.push(b);return{ok:true}};
      window.__ctIni={datos:()=>({P:E.P}),abrir:r=>{E.abierto=r}};
      ${src};
      ${lee.replace(/^try\{/, "")}
      const sub=(P,nvP)=>${subExpr}
      return {ctRecHtml,ctRecAcc,ctRecRefrescar,ctRecFechaMas,ctRecIr,ctRecPublicar,ctRecordatorio,sub,vista:()=>VISTA};`);
    const F = f(E, esc);
    const dib = () => { const P2 = E.P; document.getElementById("app").innerHTML = '<div class="ctini" id="ctini">' + F.ctRecHtml() + '<div class="ctp"><span class="sub">' + F.sub(P2, 0) + "</span></div></div>"; F.ctRecAcc(document); };
    try { localStorage.removeItem("ctrec-pos"); } catch (e) {}
    dib();
    const ini = document.getElementById("ctini"), rec = ini.querySelector(".ctrec"), ctp = ini.querySelector(".ctp");
    R.hay = !!rec; R.arriba = !!rec && ini.firstElementChild === rec && rec.nextElementSibling === ctp;
    R.txt = rec ? rec.querySelector(".ctrec-txt").textContent : ""; R.sub = ctp.textContent;
    R.nRec = (R.txt.match(/Tenés (\d+)/) || [])[1]; R.nSub = (R.sub.match(/^(\d+)/) || [])[1];
    R.html = rec ? rec.outerHTML : "";
    R.btns = [...document.querySelectorAll(".ctrec-btns button")].map((b) => b.textContent).join(",");
    return R;
  }, { src, lee, subExpr, P });
  return { pg, r, errs };
}
const H = 36e5;
const Pviejo = [{ t: NOW - 50 * H, o: "Casa", tit: "Reclamo grieta", id: "r1", obra: "ob1", monto: 5000 }, { t: NOW - 30 * H, o: "Casa", tit: "Otro", id: "r2", monto: 7000 }, { t: NOW - 60 * H, o: "Casa", tit: "Informe", sem: "ob1|2" }];
// (1) algo >24 h: recordatorio arriba de «Para resolver» y con el mismo número
let { pg, r, errs } = await pagina("", Pviejo);
ck(r.hay && r.arriba, "(1) con pendiente de más de 24 h: el recordatorio está arriba de «Para resolver»");
ck(r.nRec === "3" && r.nSub === "3", "(1) mismo número que «Para resolver»: " + r.nRec + " y " + r.nSub);
ck(!/\$|5000|7000|5\.000|7\.000|cosas/i.test(r.html), "(6) el recuadro no muestra montos");
ck(r.btns === "Abrir,Posponer", "(1) trae Abrir y Posponer");
{ const m = await pagina("", [...Pviejo, { t: NOW - 3 * H, o: "Casa", tit: "Nuevo", id: "r9" }]); // uno reciente: el recordatorio cuenta solo lo de más de 24 h
  ck(m.r.hay && m.r.nRec === "3" && m.r.nSub === "4", "(1) con uno reciente: recordatorio 3 (solo >24 h), «Para resolver» 4 (diseño, no bug)"); await m.pg.close(); }
// (3) posponer Mañana / En 3 días
for (const [boton, dias] of [["Mañana", 1], ["En 3 días", 3]]) {
  const pg2 = await br.newPage(); await pg2.goto(base);
  const o = await pg2.evaluate(async ({ src, subExpr, P, boton, dias }) => {
    const E = { P, llamadas: [] }, esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const F = new Function("E", "esc", `const CT={codigo:'X',obra:'ob1'},cred=()=>({}),ctPushCartelPendiente=()=>false,api=async b=>{E.llamadas.push(b);return{ok:true}};
      window.__ctIni={datos:()=>({P:E.P}),abrir(){}};${src};return {ctRecHtml,ctRecAcc,ctRecRefrescar,ctRecFechaMas,ctRecPospuesto};`)(E, esc);
    localStorage.removeItem("ctrec-pos");
    document.getElementById("app").innerHTML = '<div class="ctini" id="ctini">' + F.ctRecHtml() + "<div class='ctp'>Para resolver</div></div>"; F.ctRecAcc(document);
    const b = (t) => [...document.querySelectorAll(".ctrec-btns button")].find((x) => x.textContent === t);
    b("Posponer").click(); b(boton).click(); await new Promise((r) => setTimeout(r, 30));
    const R = { pos: localStorage.getItem("ctrec-pos") === F.ctRecFechaMas(dias) };
    R.oculto = !document.querySelector(".ctrec") && F.ctRecHtml() === ""; R.sigue = !!document.querySelector(".ctp") && E.P.length === 3;
    R.guardo = E.llamadas.some((x) => x.op === "rec_save" && x.rec.posponer_hasta === F.ctRecFechaMas(dias) && x.rec.cantidad === 3);
    R.sinMonto = !/5000|7000|monto/.test(JSON.stringify(E.llamadas));
    const AHORA = Date.now(), pasado = F.ctRecFechaMas(dias, AHORA + dias * 864e5); // al llegar esa fecha vuelve
    R.vuelve = F.ctRecPospuesto(F.ctRecFechaMas(dias), AHORA) === true && F.ctRecPospuesto(F.ctRecFechaMas(dias), AHORA + dias * 864e5) === false;
    return R;
  }, { src, subExpr, P: Pviejo, boton, dias });
  ck(o.pos && o.oculto && o.sigue && o.guardo, `(3) Posponer «${boton}»: se oculta, se guarda en la nube y «Para resolver» sigue con sus 3`);
  ck(o.vuelve, `(3) «${boton}»: al llegar la fecha vuelve a mostrarse`);
  ck(o.sinMonto, `(6) «${boton}»: lo enviado a la nube no lleva montos`);
  await pg2.close();
}
// (2) sin nada que espere >24 h: no aparece
for (const [nom, P] of [["lista vacía", []], ["solo recientes", [{ t: NOW - 2 * H, o: "Casa", tit: "Nuevo", id: "r2" }]]]) {
  const x = await pagina("", P); ck(!x.r.hay && x.r.html === "", "(2) " + nom + ": no aparece el recordatorio"); await x.pg.close();
}
ck(errs.length === 0, "sin errores de página");
// (4) Abrir y ?ir=rec llevan a lo que nombra
{
  await pg.close();
  const pa = await br.newPage(); await pa.goto(base + "?ir=rec&o=ob1");
  const o = await pa.evaluate(({ src, lee, P }) => {
    const E = { abierto: null, draws: 0, P }; localStorage.removeItem("ctrec-pos"); const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const F = new Function("E", "esc", `let CT={codigo:'X',obra:'ob1'},ADIC='',PREV=null,VISTA='x';const cred=()=>({}),ctPushCartelPendiente=()=>false,api=async()=>({ok:true}),draw=()=>{E.draws++},scrollTo=()=>{};
      window.__ctIni={datos:()=>({P:E.P}),abrir:r=>{E.abierto=r}};${src};${lee.replace(/^try\{/, "")}
      return {ir:()=>ctRecIr(),ctRecHtml,ctRecAcc};`)(E, esc);
    document.getElementById("app").innerHTML = '<div class="ctini" id="ctini">' + F.ctRecHtml() + "</div>"; F.ctRecAcc(document);
    const flag = window.__ctIrRec; document.querySelector(".ctrec-btns button").click(); const viaAbrir = JSON.stringify(E.abierto); E.abierto = null;
    F.ir(); return { flag, viaAbrir, viaIr: JSON.stringify(E.abierto), url: location.search };
  }, { src, lee, P: Pviejo });
  ck(o.flag === 1 && o.viaAbrir === '{"sem":"ob1|2"}' && o.viaIr === o.viaAbrir, "(4) «Abrir» y ?ir=rec abren lo mismo que nombra el recordatorio (el más viejo): " + o.viaAbrir);
  ck(o.url === "", "(4) ?ir=rec limpia la URL");
  await pa.close();
}
await br.close(); srv.close();
// (5) la IA no responde: el texto es el fijo; (4) el aviso push apunta a ?ir=rec de Contratistas
const op = async (o, obra, cred, extra) => { const r = res(); await nexo2({ method: "POST", headers: { host: "x" }, query: {}, body: { op: o, obra, cred, ...extra } }, r); return r; };
const rr = await op("rec_save", "o1", { rol: "ct", codigo: "CT1" }, { rec: { cantidad: 3, item: { obra: "o1", titulo: "Reclamo", id: "r1" }, dias: 2, monto: 5000 } });
ck(rr.code === 200 && DB.devped_rec_ct_c1 && DB.devped_rec_ct_c1.cantidad === 3, "rec_save del contratista guarda el recordatorio");
delete process.env.REC_PUSH;
const av = await barridoRecordatorios({ apikey: "sim" }, Date.now(), { enviar: false });
const a = av.find((x) => x.rol === "ct");
ck(!!a && a.texto === "Tenés 3 pendientes para resolver" && a.titulo === "Livella · Para resolver", "(5) con la IA caída sale el texto fijo: " + (a && a.texto));
ck(IA === 0, "(5) no se llamó a la IA");
ck(!!a && /^\/contratistas\.html\?ir=rec/.test(a.url) && !/\$|5000|monto|cosas/i.test(JSON.stringify(a)), "(4)(6) el aviso lleva a /contratistas.html?ir=rec y no trae montos");
console.log(`${nOk}/${nTot}`);
console.log(mal ? "FALLA ct-cierre-144-t10e2" : "OK ct-cierre-144-t10e2");
process.exit(mal ? 1 : 0);
