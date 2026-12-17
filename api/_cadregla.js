// CAD Check · la ÚNICA regla de qué observaciones cuentan. La usan: el panel (api/cad.js cad_list), Nexo IA (mcp-nexo.js) y,
// copiada igual en el cliente (nexo2.html, cadObs/cadResumen), el panel y el PDF. Si se cambia acá, cambiar allá.
//   v: CONFIRMADA (verificada) · DUDOSA (mirar a mano) · SIN_VERIFICAR (la verificación falló) · DESCARTADA · (vacío = revisión con el motor anterior)
// Una observación sin «v» solo se acepta si la hoja es del motor anterior (motor !== 2); en el motor 2 sin «v» es SIN_VERIFICAR, nunca válida.
export const estadoV = (o, motor) => (o && (o.v === "CONFIRMADA" || o.v === "DESCARTADA" || o.v === "DUDOSA" || o.v === "SIN_VERIFICAR") ? o.v : motor === 2 ? "SIN_VERIFICAR" : "CONFIRMADA");
export const esValida = (o, motor) => estadoV(o, motor) === "CONFIRMADA";
// v = proyecto con v.docs y v.rev { porDoc, cruce } ya armado (conRev). Devuelve las observaciones con su estado y los conteos.
export function resumenObs(v) {
  const rv = (v && v.rev) || null; const lista = [];
  if (rv) {
    for (const d of (v.docs || [])) { const r = (rv.porDoc || {})[d.id]; if (!r) continue; for (const o of (r.obs || [])) if (o && typeof o === "object") lista.push({ ...o, plano: d.n, hoja: o.hoja, sv: estadoV(o, r.motor) }); }
    for (const o of ((rv.cruce && rv.cruce.obs) || [])) if (o && typeof o === "object") lista.push({ ...o, plano: "Entre planos", sv: estadoV(o, 0) });
  }
  const pend = lista.filter((o) => o.e === "p" && o.sv !== "DESCARTADA");
  const validas = pend.filter((o) => o.sv === "CONFIRMADA");
  return {
    lista, validas,
    dudosas: pend.filter((o) => o.sv === "DUDOSA"), sinVerificar: pend.filter((o) => o.sv === "SIN_VERIFICAR"),
    pendientes: validas.length, frenan: validas.filter((o) => o.grav === "FRENA").length,
    descartadas: lista.filter((o) => o.sv === "DESCARTADA").length,
  };
}
// cantidades chicas: hasta 2 decimales (menos de 10), 1 decimal (menos de 100), sin decimales desde 100
export const numCant = (n) => { const x = Number(n) || 0; const d = Math.abs(x) < 10 ? 2 : Math.abs(x) < 100 ? 1 : 0; return x.toLocaleString("es-AR", { maximumFractionDigits: d }); };
