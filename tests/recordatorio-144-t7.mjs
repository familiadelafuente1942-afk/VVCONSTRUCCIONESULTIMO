// Pedido #144 t7: el texto del recordatorio sale siempre de la app (texto fijo + números de la app); la IA no lo pisa y, si cae, el recuadro sale igual.
import fs from 'fs';import vm from 'vm';import assert from 'assert';
const h=fs.readFileSync(new URL('../public/nexo2.html',import.meta.url),'utf8');
const a=h.indexOf('/*NXREC-INI*/'),b=h.indexOf('/*NXREC-FIN*/');assert(a>0&&b>a);const blq=h.slice(a,b);const fa=blq.indexOf('function nxRecordatorio('),fb=blq.indexOf('function nxRecHoyAR');assert(fa>=0&&fb>fa);const fn=blq.slice(fa,fb);
// 1) el bloque que arma el texto no usa red ni IA
assert(!/fetch\(|XMLHttpRequest|codApi|iaAsk|anthropic|\/api\//i.test(fn),'el armado del texto no debe llamar a red ni a IA');
// 2) IA caída / tardando / sin red: fetch rechaza o nunca responde -> mismo texto, días correctos
const D=864e5,now=Date.UTC(2027,0,10,15,0);
const L=[{f:now-25*D,obra:'V+V',t:'los revoques interiores',a:{id:'p1'}},{f:now-3*D,obra:'B',t:'Otro'}];
const texto=fetchSim=>{const ctx={window:{},fetch:fetchSim};vm.createContext(ctx);vm.runInContext(blq+';this.R=nxRecordatorio;this.T=nxRecordatorioTexto;',ctx);return ctx.T(ctx.R(L,now))};
const esperado='Tenés 2 pendientes sin resolver. El más viejo es de V+V, los revoques interiores: lleva 25 días';
let llamadas=0;
assert.strictEqual(texto(()=>{llamadas++;return Promise.reject(new Error('sin red'))}),esperado);
assert.strictEqual(texto(()=>{llamadas++;return new Promise(()=>{})}),esperado);// nunca contesta
assert.strictEqual(texto(()=>{llamadas++;return Promise.resolve({ok:false,status:500})}),esperado);
assert.strictEqual(llamadas,0,'no debe consultar a la IA para armar el texto');
// 3) cifras o texto de la IA en el objeto: se ignoran, valen los de la app
const ctx={window:{}};vm.createContext(ctx);vm.runInContext(blq+';this.R=nxRecordatorio;this.T=nxRecordatorioTexto;',ctx);
const r=ctx.R(L,now);assert.strictEqual(r.cantidad,2);assert.strictEqual(r.dias,25);
const sucio=Object.assign({},r,{ia:'Tenés 9 pendientes, lleva 99 días',texto:'99 pendientes',cantidadIA:9,diasIA:99});
assert.strictEqual(ctx.T(sucio),esperado);
assert(!/cosas/i.test(esperado)&&!/\$|\d\.\d{3}/.test(esperado));
// 4) el push del servidor tampoco usa IA
const s=fs.readFileSync(new URL('../api/nexo2.js',import.meta.url),'utf8');const i=s.indexOf('barridoRecordatorios'),blqS=s.slice(i,i+6000);
const j=blqS.indexOf('\n}\n');assert(!/anthropic|claude-/i.test(j>0?blqS.slice(0,j):blqS));
console.log('OK recordatorio t7');
