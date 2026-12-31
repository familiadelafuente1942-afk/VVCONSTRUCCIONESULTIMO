// Prueba #142 punto 6b: iaCt para Jefatura no trae monto/precio/motivo del presupuesto (datos inventados).
import fs from "fs";
const h = fs.readFileSync(new URL("../public/nexo2.html", import.meta.url), "utf8");
const i = h.indexOf("function iaCt(o){"), j = h.indexOf("async function ctAsegura");
const src = h.slice(i, j);
let ROL = "jefe", mal = 0;
const ok = (c, m) => { console.log((c ? "OK  " : "MAL ") + m); if (!c) mal++; };
const mk = new Function("ROLE", "CTR", "CT_TIPO", "CT_EST", "fAR", "hAR", "ctAbierto", "ctDur", "ctReclInfo", "ctPedEst", "ctStats", "decAd",
  src + "; return iaCt;");
const CTR = { o1: { cts: [], items: [
  { id: "a", doc: true, tipo: "presupuesto", f7: true, ctNombre: "Uno", titulo: "Presupuesto: Bajada", desc: "INCLUYEMAT materiales\nDias de trabajo: 12", monto: 1250000, pres: { precio: 1250000, incluye: "SECRETO" }, creado: 3, res: { acc: "des", nom: "Seba", t: 5, cmt: "MOTIVOSECRETO" } },
  { id: "b", doc: true, tipo: "presupuesto", f7: true, ctNombre: "Dos", titulo: "Presupuesto: Techo", monto: 900000, creado: 2 },
  { id: "c", doc: true, tipo: "presupuesto", ctNombre: "Viejo", titulo: "Presupuesto $ 5.000", monto: 5000, creado: 1 },
] } };
const iaCt = mk(() => ROL, CTR, { presupuesto: "Presupuesto" }, {}, () => "d", () => "h", () => false, () => "", () => null, () => "", () => ({ abiertos: 0 }), a => ({ l: a === "des" ? "Desestimado" : "Aprobado" }));
const o = { id: "o1", nombre: "Obra" };
let js = JSON.stringify(iaCt(o)), d = iaCt(o).presupuestos_y_listados_de_materiales;
ok(!/1250000|900000|5000|SECRETO|monto|precio|motivo|Viejo|detalle|INCLUYEMAT|Dias/.test(js), "jefe: sin monto/precio/motivo ni presupuesto viejo");
ok(d.length === 2 && d[0].resultado_presupuesto.resultado === "Desestimado" && d[0].resultado_presupuesto.quien === "Seba" && d[1].resultado_presupuesto === "Pendiente de Dirección", "jefe: resultado y pendiente");
ROL = "direccion"; js = JSON.stringify(iaCt(o));
ok(/MOTIVOSECRETO/.test(js) && /INCLUYEMAT/.test(js) && /1250000/.test(js) && /Viejo/.test(js), "direccion: motivo, monto y todos");
process.exit(mal ? 1 : 0);
