// Prueba #143 T7: fechas con año (iaRules/PDF), ventana de avisos de visitas, dos obras, mover/cancelar, Jefatura sin visitas, act:'obra'.
import fs from "fs";
const h = fs.readFileSync(new URL("../public/nexo2.html", import.meta.url), "utf8");
let mal = 0;
const ok = (c, m) => { console.log((c ? "OK  " : "MAL ") + m); if (!c) mal++; };
const DAY = 864e5, iso = t => new Date(t).toISOString().slice(0, 10);
const cut = (a, b) => { const i = h.indexOf(a), j = h.indexOf(b, i); if (i < 0 || j < 0) throw new Error("no encuentro " + a); return h.slice(i, j); };

// (1) año en textos: fmtLargoA(TODAY) con TODAY simulado
const fl = cut("const MESL=[", "const DIAC=") + cut("const fmtLargo=", "const ANIO=") + cut("const fmtLargoA=", "\n") ;
const iaSrc = cut("function iaRules(){", "\nfunction iaFormat");
for (const [fecha, txt] of [["2027-01-04", "lunes 4 de enero de 2027"], ["2027-01-10", "domingo 10 de enero de 2027"]]) {
  const TODAY = Date.parse(fecha);
  const g = new Function("TODAY", "S", "ROL_TXT", "ROLE", "verCostos", fl + iaSrc + "; return {ia:iaRules(), pdf:fmtLargoA(TODAY)}");
  const r = g(TODAY, { u: { name: "X" } }, { jefe: "Jefe" }, () => "jefe", () => true);
  ok(r.ia.includes("Hoy es " + txt + "."), `${fecha}: iaRules dice «${txt}»`);
  ok(r.pdf === txt && /2027/.test(r.pdf), `${fecha}: fecha del PDF con 2027`);
}
ok(/fecha:fmtLargoA\(TODAY\)/.test(h), "PDF de IA usa fmtLargoA(TODAY)");
ok((h.match(/Hoy es \$\{fmtLargoA\(TODAY\)\}/g) || []).length >= 4, "todas las iaRules usan fmtLargoA(TODAY)");

// (2)(3)(4) visAvisos
const vSrc = cut("function visAvisos(", "const visItems=visAvisos;");
let rol = "estudio", V = {}, vistas = new Set();
const T = Date.UTC(2027, 0, 4);
const mk = TODAY => new Function("visVistas", "ROLE", "visitasObra", "TODAY", "DAY", "esc", "iso", vSrc + "; return visAvisos;")(() => vistas, () => rol, o => (V[o.id] || []).slice().sort((a, b) => a.fecha - b.fecha), TODAY, DAY, x => x, iso);
const f = mk(T);
const oA = { id: "oA", nombre: "Obra A" }, oB = { id: "oB", nombre: "Obra B" };
V.oA = [8, 7, 3, 1, 0, -1].map((d, k) => ({ id: "v" + k, fecha: T + d * DAY, motivo: "m" + d, tipo: "sup" }));
let r = f([oA]);
ok(r.map(x => x.t).join() === "m0,m1,m3,m7", "visitas 8,7,3,1,0,-1: solo 0,1,3,7 (8 no, -1 ya no): " + r.map(x => x.t));
ok(!r.some(x => x.t === "m8" || x.t === "m-1"), "8 dias no aparece y -1 dia ya no");
ok(r.every(x => x.tags[0].includes("AUDITORÍA")), "etiqueta AUDITORÍA");
// cruce de año: hoy 2027-01-04, visita el 2027-01-10 → etiqueta con 10/01
V.oA = [{ id: "z", fecha: Date.UTC(2027, 0, 10), motivo: "z", tipo: "sup" }];
r = f([oA]); ok(r.length === 1 && /DOM 10\/01/.test(r[0].tags[0]), "etiqueta DOM 10/01 para 2027-01-10");
// TODAY 2027-01-10 con visita 2027-01-17
const f2 = mk(Date.UTC(2027, 0, 10)); V.oA = [{ id: "y", fecha: Date.UTC(2027, 0, 17), motivo: "y", tipo: "sup" }];
r = f2([oA]); ok(r.length === 1 && /DOM 17\/01/.test(r[0].tags[0]) && (r[0].fv - r[0].f) / DAY === 7, "TODAY 2027-01-10: visita a 7 dias sale (etapa 7)");
// (3) dos obras misma semana
V.oA = [{ id: "a1", fecha: T + 5 * DAY, motivo: "lejos", tipo: "sup" }]; V.oB = [{ id: "b1", fecha: T + 2 * DAY, motivo: "cerca", tipo: "sup" }];
rol = "estudio"; r = f([oA, oB]);
ok(r.length === 2 && r[0].t === "cerca" && r[1].t === "lejos", "dos obras: dos avisos, la mas cercana primero");
ok(r[0].a.act === "irSup" && r[0].a.o === "oB" && r[1].a.o === "oA" && r[0].vis === "oB" && r[1].vis === "oA", "cada aviso abre su obra");
ok(r[0].vid !== r[1].vid && r[0].dk !== r[1].dk, "vid/dk distintos por obra");
rol = "cliente"; r = f([oA, oB]); ok(r.length === 2 && r.every(x => x.a.act === "visAv"), "cliente: dos avisos visAv");
vistas = new Set(["oB|b1"]); r = f([oA, oB]); ok(r.length === 1 && r[0].a.o === "oA", "cliente: el visto no vuelve, el otro sigue");
vistas = new Set(); rol = "estudio";
// (4) mover y cancelar (la lista publicada manda; visEnviar: mover = v.orig + nueva fecha)
const mover = (L, id, fe) => { const v = L.find(z => z.id === id); if (!v) return false; if (!v.orig) v.orig = v.fecha; v.fecha = fe; return true; };
V.oA = [{ id: "a1", fecha: T + 5 * DAY, motivo: "M", tipo: "sup" }];
mover(V.oA, "a1", T + 1 * DAY); r = f([oA]);
ok(r.length === 1 && (r[0].fv - r[0].f) / DAY === 1 && r[0].fv === T + DAY, "mover 5→1 dia: aviso sigue con la fecha nueva (etapa 1)");
mover(V.oA, "a1", T + 20 * DAY); r = f([oA]); ok(r.length === 0, "mover a 20 dias: sale del aviso");
mover(V.oA, "a1", T + 3 * DAY); ok(V.oA[0].orig === T + 5 * DAY, "orig conserva la fecha original"); r = f([oA]); ok(r.length === 1, "mover de vuelta: vuelve");
V.oA = []; r = f([oA]); ok(r.length === 0, "cancelar (visita quitada de la lista): sin aviso");
V.oA = [{ id: "a1", fecha: T + 3 * DAY, motivo: "M", tipo: "sup" }]; V.oB = [{ id: "b1", fecha: T + 3 * DAY, motivo: "N", tipo: "sup" }];
V.oA = []; r = f([oA, oB]); ok(r.length === 1 && r[0].vis === "oB", "cancelar en una obra no toca la otra");
ok(!/A\.visCancelar|SUBMIT\.visCancelar|visBorrar/.test(h), "NOTA: la app no tiene accion 'cancelar visita' propia (solo mover/agregar)");

// (5) Jefatura: nada de visitas en «Para resolver», ni Tarjeta/Vencida
ok(/if\(r!=='jefe'\)visAvisos\(obras\)\.forEach\(x=>L\.push\(x\)\)/.test(h), "b3Items: jefe no recibe visAvisos");
const nr = cut("function nxResolver(){", "\n/* todo lo que pasó en sus obras");
const vis = mk(T); V.oA = [{ id: "a1", fecha: T + DAY, motivo: "Sup", tipo: "sup" }]; const avs = vis([oA]);
const tar = { u: 1, f: T, tags: ['<span class="b3-tag tg-x">TARJETA VENCIDA</span>'], t: "Tarjeta real", d: "Obra A", a: { act: "x" } };
const resolver = (role, b3) => new Function("ROLE", "dirItems", "b3Items", "nxCap", "window", nr + "; return nxResolver();")(() => role, () => [[], [], []], () => b3, s => s, {});
let R = resolver("jefe", [...avs, tar]);
ok(!R.some(x => /^vis\|/.test(x.vid || "") || /AUDITOR/.test(JSON.stringify(x.tags || []))), "jefe: ningun aviso de visita en Para resolver");
ok(!R.some(x => /^vis\|/.test(x.vid || "") && (x.og === "Tarjeta" || x.ty === "Vencida")), "jefe: ninguna visita con etiqueta Tarjeta/Vencida");
ok(R.some(x => x.t === "Tarjeta real" && x.og === "Tarjeta"), "jefe: la tarjeta real se mantiene");
R = resolver("estudio", [...avs]); ok(R.some(x => /^vis\|/.test(x.vid)) && R.find(x => /^vis\|/.test(x.vid)).og === "Auditoría", "estudio: la visita sale como Auditoría (no Tarjeta)");

// (6) act:'obra' restantes
const res = [...h.matchAll(/act:'obra'/g)].map(m => h.slice(0, m.index).split("\n").length);
console.log("INFO act:'obra' en lineas: " + res.join(","));
ok(res.length === 1 && /notify\(to,o,txt/.test(h.split("\n")[res[0] - 1]), "solo queda act:'obra' en el aviso generico de notify (sin reunion/visita)");
ok(!/act:"obra"/.test(h), "sin act:\"obra\"");
process.exit(mal ? 1 : 0);
