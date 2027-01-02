// Pedido #144 t10e.1: ?ir=rec abre lo más urgente de «Para resolver» (o Inicio si ya no está); sin ir no hace nada. Navegador local, sin red.
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const { chromium } = await import(fs.existsSync("/opt/npm-tools/node_modules/playwright") ? "/opt/npm-tools/node_modules/playwright/index.mjs" : "playwright");
const h = fs.readFileSync(path.resolve(import.meta.dirname, "../public/contratistas.html"), "utf8");
let mal = 0; const ok = (c, m) => { console.log((c ? "OK  " : "MAL ") + m); if (!c) mal++; };
const sl = (a, b) => { const i = h.indexOf(a), j = h.indexOf(b, i); if (i < 0 || j < i) throw new Error("falta " + a); return h.slice(i, j); };
const src = sl("/*CTREC-INI*/", "/*CTRECACC-FIN*/");
const lee = sl("try{const q0=new URLSearchParams", "const c=q0.get('c')");
ok(/ctRecIr\(\)/.test(sl("async function cargar(sil)", "function salir")), "cargar() llama a ctRecIr");
ok(!/setInterval|cosas/i.test(sl("function ctRecIr", "window.ctRecIr=")), "sin setInterval ni «cosas» nuevos");
const srv = http.createServer((q, s) => { s.setHeader("Content-Type", "text/html"); s.end("<html><body><div id='app'></div></body></html>"); }).listen(0);
const br = await chromium.launch(); const base = `http://localhost:${srv.address().port}/`;
async function caso(qs, P) {
  const pg = await br.newPage(); const errs = []; pg.on("pageerror", (e) => errs.push(e.message)); await pg.goto(base + qs);
  const r = await pg.evaluate(({ src, lee, P }) => {
    const E = { abierto: null, draws: 0 };
    const f = new Function("E", "P", `
      let CT={codigo:'X',obra:'ob1'},ADIC='',PREV=null,VISTA='x';const cred=()=>({}),ctPushCartelPendiente=()=>false,api=async()=>({ok:true}),draw=()=>{E.draws++},scrollTo=()=>{};
      window.__ctIni={datos:()=>({P}),abrir:r=>{E.abierto=r}};
      ${src};
      ${lee.replace(/^try\{/, "")}
      return {ir:()=>ctRecIr(),vista:()=>VISTA};`);
    const F = f(E, P); F.ir();
    return { abierto: E.abierto, flag: window.__ctIrRec || 0, vista: F.vista(), tab: window.CTAB, url: location.search, draws: E.draws };
  }, { src, lee, P });
  await pg.close(); return { ...r, errs };
}
const NOW = Date.now(), P1 = [{ t: NOW - 50 * 36e5, o: "Casa", tit: "Reclamo grieta", id: "r1", obra: "ob1" }];
let r = await caso("?ir=rec&o=ob1", P1);
ok(r.abierto && r.abierto.id === "r1", "ir=rec con pendiente abre lo que nombra: " + JSON.stringify(r.abierto));
ok(r.url === "" && r.flag === 0, "limpia el parámetro de la URL");
r = await caso("?ir=rec&o=ob1", []);
ok(!r.abierto && r.vista === "lista" && r.tab === "inicio" && r.draws === 1, "sin pendiente va a Inicio");
r = await caso("", P1);
ok(!r.abierto && r.draws === 0 && r.vista === "x", "sin ir no hace nada");
r = await caso("?otro=1", P1);
ok(!r.abierto && r.url === "?otro=1", "otros parámetros se respetan");
await br.close(); srv.close(); console.log(mal ? "FALLÓ" : "TODO OK"); process.exit(mal ? 1 : 0);
