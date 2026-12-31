// Prueba #142 punto 6: armarPDF de contratistas.html. PDF sinMonto de un adicional f7 sin monto/detalle/URL; el de Dirección completo.
// Servidor http local + Playwright; se extrae armarPDF del HTML real y se corre con jsPDF real (datos inventados, sin /api).
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { execFileSync } from "node:child_process"; import os from "node:os";
const { chromium } = await import(fs.existsSync("/opt/npm-tools/node_modules/playwright") ? "/opt/npm-tools/node_modules/playwright/index.mjs" : "playwright");
const root = path.resolve(import.meta.dirname, "../public");
const srv = http.createServer((q, r) => { const f = path.join(root, q.url === "/" ? "/vacio.html" : q.url.split("?")[0]); if (q.url === "/") { r.end("<html><body></body></html>"); return; } fs.readFile(f, (e, b) => { if (e) { r.statusCode = 404; r.end(); } else { r.setHeader("Content-Type", f.endsWith(".js") ? "text/javascript" : "text/html"); r.end(b); } }); }).listen(0);
const port = srv.address().port;
const html = fs.readFileSync(path.join(root, "contratistas.html"), "utf8");
const a = html.indexOf("async function armarPDF"), b = html.indexOf("async function pdfGo");
if (a < 0 || b < a) throw new Error("no se encontró armarPDF");
const src = html.slice(a, b);
const br = await chromium.launch(); const pg = await br.newPage(); await pg.goto(`http://localhost:${port}/`);
await pg.addScriptTag({ url: "/vendor/jspdf/jspdf.umd.min.js" });
const out = await pg.evaluate(async (src) => {
  const CT = { nombre: "Plomeria Uno", rubro: "Plomería" }, EST = { recibido: "Recibido" };
  const f2 = () => "01/01/2026", obNom = () => "Obra X", docNom = () => "Adicional", tipoNom = () => "Adicional", esCump = () => false, esDef = () => false, esImgArch = () => false;
  const certPDF = async () => { throw new Error("certPDF no debe usarse"); }, NC = {}; window.PK = { fotos: async () => {} }; const cargarJs = async () => {};
  const fn = new Function("CT", "EST", "f2", "obNom", "docNom", "tipoNom", "esCump", "esDef", "esImgArch", "certPDF", "NC", "cargarJs", src + "; return armarPDF;")(CT, EST, f2, obNom, docNom, tipoNom, esCump, esDef, esImgArch, certPDF, NC, cargarJs);
  const it = { id: "x1", tipo: "adicional", f7: true, obra: "o1", titulo: "Adicional: Rehacer pendiente", estado: "abierto", creado: 1, num: "0007", monto: 150000, tarea: "Baño",
    desc: "Se cobra $ 150.000 por el trabajo", adic: { hecho: "Contrapiso de cocina", porque: "Quedó mal nivelado", dias: 3, precio: 150000, detalle: "$ 150.000" },
    archivos: [{ u: "https://sim.local/storage/SECRETO-cotiz.pdf", n: "cotiz.pdf" }], hist: [{ t: 1, nom: "Plomeria Uno", tx: "Adicional enviado" }, { t: 2, nom: "Dir", tx: "Monto $ 150.000 aprobado" }, { t: 3, nom: "Dir", tx: "Total 1.250.000 acordado" }] };
  const tx = async (o) => { const bl = await fn(it, o), ab = await bl.arrayBuffer(); let s = ""; const u = new Uint8Array(ab); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); };
  const viejo = { ...it, f7: undefined, adic: undefined, tipo: "reclamo", desc: "detalle viejo", hist: [] };
  return { sm: await tx({ sinMonto: true }), dir: await tx(), pres: await (async () => { const bl = await fn({ ...it, tipo: "presupuesto" }); const u = new Uint8Array(await bl.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s) })(), viejo: await (async () => { const bl = await fn(viejo); const u = new Uint8Array(await bl.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s) })() };
}, src);
await br.close(); srv.close();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ctpdf-"));
const txt = (k) => { const f = path.join(dir, k + ".pdf"); fs.writeFileSync(f, Buffer.from(out[k], "base64")); return execFileSync("pdftotext", ["-layout", f, "-"]).toString(); };
let mal = 0; const ok = (c, m) => { console.log((c ? "OK  " : "MAL ") + m); if (!c) mal++; };
const sm = txt("sm"), di = txt("dir"), pr = txt("pres"), vi = txt("viejo");
ok(!/150\.000|\$/.test(sm) && !/1\.250\.000/.test(sm), "sinMonto: sin monto ni importes");
ok(!/Se cobra/.test(sm) && /Trabajo hecho: Contrapiso de cocina/.test(sm) && /Por qu/.test(sm) && /Días de más: 3/.test(sm), "sinMonto: detalle solo con hecho/por qué/días");
ok(!/SECRETO|https?:/.test(sm) && /cotiz\.pdf \(archivo reservado\)/.test(sm), "sinMonto: archivo sin URL, «archivo reservado»");
ok(/Adicional enviado/.test(sm) && !/aprobado|acordado/.test(sm), "sinMonto: Movimientos filtra líneas con importes");
ok(!/Precio|Adicional estimado/.test(sm), "sinMonto: sin fila de monto");
ok(/Precio\s+\$ 150\.000/.test(di) && /Se cobra \$ 150\.000/.test(di) && /SECRETO-cotiz\.pdf/.test(di) && /Monto \$ 150\.000 aprobado/.test(di) && !/archivo reservado/.test(di), "Dirección: PDF completo (Precio, detalle libre, URL, movimientos)");
ok(/Precio\s+\$ 150\.000/.test(pr), "presupuesto: rótulo «Precio»");
ok(!/Adicional estimado/.test(di), "f7 ya no dice «Adicional estimado»");
ok(!/cosas/i.test(sm + di), "sin la palabra «cosas»");
console.log(mal ? "FALLÓ " + mal : "TODO OK"); process.exit(mal ? 1 : 0);
