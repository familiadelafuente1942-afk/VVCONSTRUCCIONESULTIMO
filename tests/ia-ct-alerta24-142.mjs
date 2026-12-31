// #142 T4c: iaCt marca alerta_24h_sin_respuesta solo si hay alerta24 viva sin primera respuesta.
import fs from "fs";
const h = fs.readFileSync(new URL("../public/nexo2.html", import.meta.url), "utf8");
const src = h.slice(h.indexOf("function iaCt(o){"), h.indexOf("async function ctAsegura"));
let mal = 0; const ok = (c, m) => { console.log((c ? "OK  " : "MAL ") + m); if (!c) mal++; };
const mk = new Function("ROLE", "CTR", "CT_TIPO", "CT_EST", "fAR", "hAR", "ctAbierto", "ctDur", "ctReclInfo", "ctPedEst", "ctStats", "decAd", src + "; return iaCt;");
const CTR = { o1: { cts: [], items: [
  { id: "a", tipo: "reclamo", creado: 5, alerta24: { t: 1 } },
  { id: "b", tipo: "reclamo", creado: 4, alerta24: { t: 1, off: true } },
  { id: "c", tipo: "reclamo", creado: 3, alerta24: { t: 1 }, primeraResp: 9 },
  { id: "d", tipo: "reclamo", creado: 2 },
] } };
const iaCt = mk(() => "jefe", CTR, {}, {}, () => "d", () => "h", () => true, () => "", () => null, () => "", () => ({}), () => ({}));
const av = iaCt({ id: "o1", nombre: "O" }).avisos_de_contratistas;
ok(av.length === 4 && av[0].alerta_24h_sin_respuesta && !av[1].alerta_24h_sin_respuesta && !av[2].alerta_24h_sin_respuesta && !av[3].alerta_24h_sin_respuesta, "solo el vivo y sin respuesta lleva la alerta");
ok(/iaCtOk=\(\)=>ROLE\(\)==='direccion'\|\|ROLE\(\)==='jefe'/.test(h), "iaCt solo para Dirección y Jefatura");
process.exit(mal ? 1 : 0);
