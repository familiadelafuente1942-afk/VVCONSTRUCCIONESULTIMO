// Prueba #143 puntos 4c/4.1/5: orden de Novedades (visitas primero por fv), sin repetir lo de Para resolver, cuadradito con mes corto, sin Próximas fechas en Jefatura.
import fs from "fs";
const h = fs.readFileSync(new URL("../public/nexo2.html", import.meta.url), "utf8");
let mal = 0;
const ok = (c, m) => { console.log((c ? "OK  " : "MAL ") + m); if (!c) mal++; };
const i0 = h.indexOf("function nxNovedades(){"), i1 = h.indexOf("\nconst nxPlain", i0);
const src = h.slice(i0, i1);
const D = 864e5, T0 = Date.UTC(2026, 5, 10);
function run(role, res) {
  const O = { id: "o1", nombre: "Obra" };
  const f = new Function("ROLE", "misObras", "OBRAS", "CTR", "CT_TIPO", "CT_EST", "nxCap", "b3Novs", "visAvisos", "findO", "nxPlain", "nxResolver", "jefePed", "hAR", "window", "nxCliente", "infLoad", "INFL", "hastaDe",
    src + "; return nxNovedades();");
  const ctr = { o1: { items: [
    { id: "c1", creado: Date.now() - 1000, titulo: "Revoques Interiores - Mampostería", ctNombre: "V+V", tipo: "noconv" },
    { id: "c2", creado: Date.now() - 2000, titulo: "Otro aviso", ctNombre: "V+V", tipo: "x" }] } };
  const vis = [{ f: T0 - 7 * D, fv: T0 + 5 * D, vis: "o1", vid: "vis|o1|b", t: "B", tags: ["x"] }, { f: T0 - 6 * D, fv: T0 + 2 * D, vis: "o1", vid: "vis|o1|a", t: "A", tags: ["x"] }];
  return f(() => role, () => [O], [O], ctr, { noconv: "Tarea no convencional", x: "Aviso" }, {}, s => s, () => [], () => vis, () => O, s => s, () => res, () => [], () => "", {}, () => ({ N: [] }), () => {}, {}, () => 0);
}
const A = run("jefe", [{ a: { act: "ctVer", o: "o1", id: "c1" }, t: "x" }]);
ok(A.length === 3, "jefe: 3 avisos (c1 sale por estar en Para resolver)");
ok(!A.some(x => /Revoques/.test(x.t)), "lo de Para resolver no se repite en Novedades");
ok(A[0].fv < A[1].fv && A[0].t === "A" && A[1].t === "B", "visitas primero, la mas cercana primero");
ok(A[2].t.includes("Otro aviso"), "despues el resto por f");
const B = run("jefe", []);
ok(B.length === 4 && B.some(x => /Revoques/.test(x.t)), "sin duplicado, el aviso se mantiene (no se borra dato)");
ok(/MES\[d\.getUTCMonth\(\)\]\.slice\(0,3\)\}<\/span><\/span><span class="nx-l1">/.test(h), "cuadradito de visita con mes corto");
ok(/\$\{r==='auditor'\|\|r==='jefe'\?'':proxFechasHTML\(obras\)\}/.test(h), "Jefatura sin Proximas fechas; Direccion/Estudio igual");
process.exit(mal ? 1 : 0);
