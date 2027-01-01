// Prueba #143 T5: nexo2.html atiende ?ir=&o= y el mensaje abrirIr (stubs, sin red).
import { readFileSync } from "node:fs";
let mal = 0; const ok = (c, m) => { console.log((c ? "OK  " : "MAL ") + m); if (!c) mal++; };
const src = readFileSync(new URL("../public/nexo2.html", import.meta.url), "utf8");
const m = src.match(/const IR_OK=[^\n]*\n/); ok(!!m, "irAviso presente");
ok(/addEventListener\('message',e=>\{const d=e\.data\|\|\{\};if\(d\.tipo==='abrirIr'\)/.test(src), "escucha mensaje abrirIr");
ok(/get\('ir'\)[^\n]*history\.replaceState\(null,'',location\.pathname\);irAviso/.test(src), "limpia la URL y llama irAviso");
const mk = (S, OBRAS) => { const calls = []; const A = { irSup: (d) => calls.push(d.o) };
  const f = new Function("S", "OBRAS", "A", "findO", "draw", "scrollTo", "setTimeout", "window", m[0] + "return irAviso;");
  const t = []; const win = { nxRecordatorio: () => { calls.push("rec"); return { masUrgente: { id: "m" } }; }, nxRecAbrir: (i) => calls.push("abrir:" + (i && i.id)) };
  const ir = f(S, OBRAS, A, (id) => OBRAS.find((o) => o.id === id), () => calls.push("draw"), () => {}, (fn) => t.push(fn), win); return { ir, calls, t }; };
let x = mk({ u: 1, tab: "obras" }, [{ id: "casa_1" }]); x.ir("audit", "casa_1", 0); ok(x.calls[0] === "casa_1", "obra existente -> irSup(obra)");
x = mk({ u: 1, tab: "obras" }, [{ id: "casa_1" }]); x.ir("audit", "borrada", 0); ok(x.calls.join() === "draw", "obra inexistente -> Inicio"); 
x = mk({ u: 1, tab: "obras" }, [{ id: "a" }]); x.ir("audit", "borrada", 0); ok(x.calls.length === 1, "no abre pantalla vacía");
for (const [i, o] of [["xss", "a"], ["audit", "<img>"], ["audit", ""], ["audit", "a".repeat(90)]]) { x = mk({ u: 1 }, [{ id: "a" }]); x.ir(i, o, 0); ok(!x.calls.length && !x.t.length, "lista blanca rechaza " + i + "/" + o.slice(0, 8)); }
x = mk({ u: null }, []); x.ir("audit", "a", 0); ok(x.t.length === 1 && !x.calls.length, "sin sesión: reintenta");
x = mk({ u: null }, []); x.ir("audit", "a", 20); ok(!x.t.length, "tras 20 reintentos corta (sin timer permanente)");
x = mk({ u: 1 }, [{ id: "a" }]); x.ir("rec", "a", 0); ok(x.calls.join() === "rec,abrir:m", "ir=rec recalcula y abre el más urgente");
x = mk({ u: 1 }, [{ id: "a" }]); x.ir("rec", "<x>", 0); ok(!x.calls.length, "ir=rec con obra inválida se rechaza");
x = mk({ u: null }, []); x.ir("rec", "a", 0); ok(x.t.length === 1 && !x.calls.length, "ir=rec sin sesión: espera");
console.log(mal ? "FALLÓ " + mal : "TODO OK"); process.exit(mal ? 1 : 0);
