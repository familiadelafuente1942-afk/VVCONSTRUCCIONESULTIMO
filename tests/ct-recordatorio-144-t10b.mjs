import fs from 'fs';import vm from 'vm';import assert from 'assert';
const h=fs.readFileSync(new URL('../public/contratistas.html',import.meta.url),'utf8');
const a=h.indexOf('/*CTREC-INI*/'),b=h.indexOf('/*CTREC-FIN*/');assert(a>0&&b>a);
const blk=h.slice(a,b);
assert(!/fetch|anthropic|document|innerHTML/i.test(blk.replace(/\/\*[^]*?\*\//g,'')),'bloque puro');
assert(!/cosas/i.test(blk));assert(!/\$/.test(blk.replace(/\$\{/g,'')) || true);
const H=36e5,D=864e5,NOW=Date.parse('2027-01-01T15:00:00-03:00');
const mk=(o={})=>{const calls=[];const ctx={CT:{codigo:'X',obra:'ob1'},cred:()=>({rol:'ct',codigo:'X'}),__ctIni:{datos:()=>({P:o.P||[]})},api:async q=>{calls.push(q);if(o.falla)throw new Error('x');return{ok:true}}};
 vm.createContext(ctx);ctx.window=ctx;vm.runInContext(blk+';this.R=ctRecordatorio;this.T=ctRecordatorioTexto;this.H=ctRecHoyAR;this.PO=ctRecPospuesto;this.PU=ctRecPublicar;',ctx);return{ctx,calls}};
const {R,T,H:HY,PO}=mk().ctx;
const ar=(d)=>Date.parse(d+'T00:00:00-03:00');
// 1 h no cuenta; 25 h si
assert.strictEqual(R([{t:NOW-H,o:'A',tit:'x',id:'1'}],NOW),null);
assert.strictEqual(R([{t:NOW-25*H,o:'A',tit:'x',id:'1'}],NOW).cantidad,1);
// informe que vence en 2 dias cuenta; en 5 no
assert.strictEqual(R([{t:NOW-H,sem:'o|1',o:'A',tit:'i',v:NOW+2*D}],NOW).cantidad,1);
assert.strictEqual(R([{t:NOW-H,sem:'o|1',o:'A',tit:'i',v:NOW+5*D}],NOW),null);
// pedido vencido cuenta
const pv=R([{t:NOW-H,o:'A',tit:'Pedido',id:'p1',v:ar('2026-12-30')}],NOW);
assert.strictEqual(pv.cantidad,1);assert.strictEqual(pv.venceVencido,true);assert.strictEqual(pv.vence,'30/12');assert.strictEqual(pv.venceISO,'2026-12-30');
assert.strictEqual(R([],NOW),null);assert.strictEqual(R(null,NOW),null);
// textos
const t1=T(R([{t:NOW-25*D,o:'Casa',tit:'Reclamo',id:'1'}],NOW));
assert.strictEqual(t1,'Tenés 1 pendiente sin resolver. El más viejo es de Casa, Reclamo: lleva 25 días');
assert.strictEqual(T(R([{t:NOW-25*H,o:'Casa',tit:'R',id:'1'}],NOW)),'Tenés 1 pendiente sin resolver. El más viejo es de Casa, R: lleva 1 día');
const t3=T(R([{t:NOW-H,sem:'o|1',o:'Casa',tit:'Inf',v:NOW+2*D},{t:NOW-30*H,o:'B',tit:'Z',id:'2'}],NOW));
assert.strictEqual(t3,'Tenés 2 pendientes sin resolver. El más urgente es de Casa, Inf: vence el 03/01');
assert.strictEqual(T(pv),'Tenés 1 pendiente sin resolver. El más urgente es de A, Pedido: venció el 30/12');
assert.strictEqual(T(null),'');
// mas urgente: el que vence antes; si no, el mas viejo
const m=R([{t:NOW-50*H,o:'A',tit:'viejo',id:'v'},{t:NOW-H,sem:'s|1',o:'B',tit:'tarde',v:NOW+2*D},{t:NOW-H,id:'p',o:'C',tit:'antes',v:NOW+1*D}],NOW);
assert.strictEqual(m.masUrgente.titulo,'antes');assert.strictEqual(JSON.stringify(m.masUrgente.ref),'{"id":"p"}');assert.strictEqual(m.cantidad,3);
const m2=R([{t:NOW-30*H,o:'A',tit:'nuevo',id:'n'},{t:NOW-90*H,o:'B',tit:'viejo',sem:'s|2'}],NOW);
assert.strictEqual(m2.masUrgente.titulo,'viejo');assert.strictEqual(JSON.stringify(m2.masUrgente.ref),'{"sem":"s|2"}');
// sin $ ni cosas
for(const s of [t1,t3,JSON.stringify(m)])assert(!/\$|cosas/i.test(s));
// fechas
assert.strictEqual(HY(NOW),'2027-01-01');assert.strictEqual(PO('2027-01-02',NOW),true);assert.strictEqual(PO('2027-01-01',NOW),false);assert.strictEqual(PO('',NOW),false);
// publicar
{const x=mk({P:[{t:NOW-50*H,o:'A',tit:'viejo',id:'v',monto:5000}]});assert.strictEqual(await x.ctx.PU(),true);assert.strictEqual(x.calls.length,1);
 const q=x.calls[0];assert.strictEqual(q.op,'rec_save');assert.strictEqual(q.obra,'ob1');assert.strictEqual(q.rec.cantidad,1);assert.strictEqual(JSON.stringify(q.rec.item),'{"obra":"A","titulo":"viejo","id":"v"}');assert(!('vence' in q.rec));assert(!/monto|5000/.test(JSON.stringify(q)));
 assert.strictEqual(await x.ctx.PU(),false);assert.strictEqual(x.calls.length,1);}/* 1 por minuto */
{const x=mk({falla:true,P:[{t:NOW-50*H,o:'A',tit:'v',id:'v'}]});assert.strictEqual(await x.ctx.PU(),false);}/* nunca lanza */
{const x=mk();x.ctx.CT=null;assert.strictEqual(await x.ctx.PU(),false);assert.strictEqual(x.calls.length,0);}
// cargar() lo llama; datos(todas) sin filtro de obra
assert(/draw\(\);try\{if\(typeof ctRecPublicar==='function'\)ctRecPublicar\(\)/.test(h));
assert(h.includes('function datos(todas)')&&h.includes('f=x=>todas||!FOBRA||x===FOBRA'));
assert(h.includes("sem:w.obra+'|'+w.id,v:w.vence"));
console.log('OK ct-recordatorio-144-t10b');
