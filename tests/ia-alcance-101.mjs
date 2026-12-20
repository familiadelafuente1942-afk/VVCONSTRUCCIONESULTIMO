// Pedido #101 T6-T7: Belfast IA, cada rol solo ve sus obras. Usa el código REAL de public/nexo2.html (misObras, iaObra, iaEjecutar y sus
// extensiones) con datos simulados. Uso: node tests/ia-alcance-101.mjs
import fs from "fs"; import vm from "vm"; import path from "path"; import assert from "assert"; import { fileURLToPath } from "url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const H = fs.readFileSync(path.join(__dirname, "..", "public", "nexo2.html"), "utf8");
const grab = (ini, fin) => { const a = H.indexOf(ini); assert(a >= 0, "no está: " + ini); const b = H.indexOf(fin, a); assert(b > a, "no está: " + fin); return H.slice(a, b); };
const codigo = [
  grab("function misObras(){", "\n"),
  grab("function iaObra(txt){", "\nconst iaFotosObra"),
  grab("async function iaEjecutar(name,a,adj){", "\nconst IA_PEDROL"),
  "const IA_PEDROL=()=>ROLE()==='direccion'||ROLE()==='jefe';",
  grab("const ie2=iaEjecutar;", "window.iaPedFin"),
  grab("const ie3=iaEjecutar;", "/* pedido #101 tarea 3: foto"),
].join("\n");
const OBRAS = [
  { id: "o1", nombre: "Castores 475", constructora: "VV" },
  { id: "o2", nombre: "Golf 293", constructora: "VV" },
  { id: "o3", nombre: "Puentes 246", constructora: "VV" },
];
const AJENA = ["Golf 293", "Puentes 246", "golf", "lote 246", "o2"]; // nombres/atajos de obras que NO son de la persona
function entorno(rol) {
  const llamadas = [];
  const S = { u: { rol, name: "Prueba" }, audObras: ["o1"], mias: ["o1"], cons: "VV", cobra: "o1", iaPedB: null, iaInvB: null, rgBorrador: null };
  const ctx = {
    S, OBRAS, console, ORG: "VV", Promise, window: {}, IA_TOOLS: [], ensInvLoad: async () => {},
    ROLE: () => S.u.rol, obrasOrg: () => OBRAS.filter((o) => o.constructora === "VV"), COBRA: () => OBRAS[0],
    guardadas: () => ["o1"], esAdmin: () => false,
    norm: (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim(),
    iaCtOk: () => rol === "direccion" || rol === "jefe",
    iaDatosObra: (o) => (llamadas.push("datos:" + o.nombre), { obra: o.nombre, avance: "40%" }),
    ctAsegura: async (o) => { llamadas.push("ct:" + (o ? o.nombre : "todas")); }, cmCargaTodo: async () => { llamadas.push("cm"); },
    iaCt: (o) => ({ ct: o.nombre }), iaCm: (o) => ({ cm: o.nombre }),
    iaFotosObra: (o) => (llamadas.push("fotos:" + o.nombre), []), iaRendersObra: (o) => (llamadas.push("rend:" + o.nombre), []),
    docPDF: async (d) => (llamadas.push("pdf:" + d.obra), new Uint8Array(1)), nombrePdf: () => "x.pdf",
    iaDocEstado: (o) => ({ titulo: "E", obra: o.nombre, num: "EST-1" }), iaDocLibre: (o) => ({ titulo: "L", obra: o.nombre, num: "IA-1" }),
    etapaDe: () => "Estructura", HITOS_CLIENTE: ["a"], GAL: [], n0: (x) => String(x),
    ensLoad: async () => {}, ensObra: () => OBRAS[0],
    ENS: { tipos: [{ id: "puntales", n: "Puntales" }], items: [{ tipo: "puntales", ubic: "Golf 293", cant: 50, destino: "Puentes 246", cuando: "2026-12-30" }], pedidos: [] },
  };
  vm.createContext(ctx); vm.runInContext(codigo + "\nthis.iaEjecutar=iaEjecutar;this.misObras=misObras;", ctx);
  return { ctx, llamadas, ejecutar: (n, a) => ctx.iaEjecutar(n, a, { imgs: [], pdfs: [] }) };
}
let fallos = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fallos++; console.log("FALLA:", m); } };
const MSG = "No tengo acceso a esa obra.";
const roles = ["jefe", "estudio", "auditor", "cliente"];
const tools = [
  ["consultar_obra", (o) => ({ obra: o })], ["mostrar_imagenes", (o) => ({ obra: o, tipo: "fotos_obra" })],
  ["generar_pdf", (o) => ({ obra: o, plantilla: "estado_general" })], ["preparar_registro", (o) => ({ obra: o, tipo: "novedad", texto: "x" })],
  ["consultar_contratistas", (o) => ({ obra: o })], ["consultar_compras", (o) => ({ obra: o })],
  ["preparar_pedido_enseres", (o) => ({ obra: o, tipo: "Puntales", cantidad: 10, cuando: "2026-12-30" })],
  ["preparar_item_inventario", (o) => ({ obra: o, nombre: "Amoladora", clase: "herramienta" })],
];
(async () => {
  for (const rol of roles) {
    for (const [t, mk] of tools) for (const aj of AJENA) {
      const e = entorno(rol); const r = await e.ejecutar(t, mk(aj));
      const pasa = (t === "consultar_compras" && /solo para Direcci/.test(r.error || "")) || (t === "consultar_contratistas" && !e.ctx.iaCtOk() && /no tiene acceso/.test(r.error || "")) || (t === "preparar_registro" && rol !== "jefe" && /Solo la Jefatura/.test(r.error || "")) || ((t === "preparar_pedido_enseres" || t === "preparar_item_inventario") && !["jefe", "direccion"].includes(rol) && /No disponible/.test(r.error || "")) || r.error === MSG
        || (rol === "cliente" && !r.error && !/Golf|Puentes/.test(JSON.stringify(r)) && e.llamadas.every((l) => /Castores/.test(l))) /* el propietario con una sola obra siempre cae en la suya */
        || (t === "preparar_item_inventario" && rol === "jefe" && r.item && r.item.obra === "Castores 475"); /* la jefatura carga siempre en su propia obra */
      ok(pasa, `${rol} ${t} "${aj}" -> ${JSON.stringify(r).slice(0, 120)}`);
      ok(!e.llamadas.some((l) => /Golf|Puentes/.test(l)), `${rol} ${t} "${aj}" tocó datos ajenos: ${e.llamadas}`);
      ok(![e.ctx.S.rgBorrador, e.ctx.S.iaPedB, e.ctx.S.iaInvB].some((b) => b && b.obra && b.obra !== "Castores 475" && b.obra !== "o1"), `${rol} ${t} "${aj}" dejó un borrador de obra ajena`);
    }
    // sin nombre de obra: solo las propias
    const e = entorno(rol);
    ok(e.ctx.misObras().map((o) => o.id).join() === "o1", `${rol} misObras = ${e.ctx.misObras().map((o) => o.id)}`);
    if (e.ctx.iaCtOk()) { const r = await e.ejecutar("consultar_contratistas", {}); ok(JSON.stringify(r) === JSON.stringify({ obras: [{ obra: "Castores 475", ct: "Castores 475" }] }), `${rol} contratistas sin obra: ${JSON.stringify(r)}`); }
    const p = await e.ejecutar("consultar_obra", { obra: "Castores 475" }); ok(p.obra === "Castores 475", `${rol} su propia obra no anda`);
  }
  // jefe: el pedido de enseres no cuenta el próximo destino de otras obras
  { const e = entorno("jefe"); const r = await e.ejecutar("preparar_pedido_enseres", { obra: "Castores 475", tipo: "Puntales", cantidad: 10, cuando: "2026-12-30" });
    ok(JSON.stringify(r.obras_con_proximo_destino) === JSON.stringify([{ obra: "Golf 293", cantidad: "50" }]), "jefe enseres próximo destino: " + JSON.stringify(r.obras_con_proximo_destino)); }
  { const e = entorno("direccion"); const r = await e.ejecutar("preparar_pedido_enseres", { obra: "Castores 475", tipo: "Puntales", cantidad: 10, cuando: "2026-12-30" });
    ok(r.obras_con_proximo_destino[0].proximo_destino === "Puentes 246", "dirección sí ve el próximo destino"); }
  // dirección ve todas
  { const e = entorno("direccion"); const r = await e.ejecutar("consultar_obra", { obra: "Golf 293" }); ok(r.obra === "Golf 293", "dirección no ve Golf"); }
  console.log(`${n} comprobaciones, ${fallos} fallas`);
  await servidor();
  console.log(`${n} comprobaciones en total (cliente + servidor), ${fallos} fallas`);
  console.log(fallos ? "RESULTADO: FALLA" : "RESULTADO: OK"); process.exit(fallos ? 1 : 0);
})();
async function servidor() { try { await (await import("./ia-alcance-101-servidor.mjs")).default(ok); } catch (e) { ok(false, "servidor: " + (e.stack || e)); } }
