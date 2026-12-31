// #142: avisos del cierre semanal incluyen pedidos y más tiempo; enviarRecl con guarda de doble toque (lectura de fuentes).
import fs from "fs";
const s = fs.readFileSync(new URL("../api/nexo2.js", import.meta.url), "utf8"), h = fs.readFileSync(new URL("../public/contratistas.html", import.meta.url), "utf8");
let mal = 0; const ok = (c, m) => { console.log((c ? "OK  " : "MAL ") + m); if (!c) mal++; };
const m = s.match(/const tipoAviso = (\(t\) => \[[^\]]*\]\.includes\(t\))/); const f = eval(m[1]);
ok(["material", "definicion", "retraso", "otro", "pedmat", "pedplano", "peddef", "noconv"].every(f), "helper cuenta los 8 tipos");
ok(!f("presupuesto") && !f("adicional") && !f("materiales") && !f("auditoria"), "sin presupuesto ni adicional");
ok((s.match(/tipoAviso\(r\.tipo\)/g) || []).length === 2 && !/\["material", "definicion", "retraso", "otro"\]\.includes/.test(s), "usado en los 2 lugares, sin lista repetida");
const T = h.match(/const TIPA=\{[^}]*\}/)[0];
ok(["pedmat:'Pedido de materiales'", "pedplano:'Pedido de plano'", "peddef:'Pedido de definición'", "noconv:'Más tiempo'"].every((x) => T.includes(x)), "etiquetas TIPA");
ok(/async function enviarRecl\(\)\{if\(!NEW\|\|NEW\.enviando\|\|NEW\.subiendo\)return;leerRecl\(\)/.test(h), "guarda al inicio de enviarRecl");
const fn = h.slice(h.indexOf("async function enviarRecl"), h.indexOf("/* ---- #142 · «Más tiempo»"));
ok(fn.indexOf("n.enviando=true") > 0 && fn.indexOf("n.enviando=true") < fn.indexOf("await"), "enviando=true antes del primer await");
process.exit(mal ? 1 : 0);
