import fs from 'fs';import vm from 'vm';import assert from 'assert';
const h=fs.readFileSync(new URL('../public/nexo2.html',import.meta.url),'utf8');
const a=h.indexOf('/*NXREC-INI*/'),b=h.indexOf('/*NXREC-FIN*/');assert(a>0&&b>a);
const ctx={window:{}};vm.createContext(ctx);vm.runInContext(h.slice(a,b)+';this.R=nxRecordatorio;this.T=nxRecordatorioTexto;',ctx);
const {R,T}=ctx,D=864e5,now=Date.UTC(2027,0,10,15,0);
assert.strictEqual(R([],now),null);
assert.strictEqual(R([{f:now-3600e3,t:'nuevo',obra:'X'}],now),null);// menos de 24 h
assert.strictEqual(R([{f:now-30*D,t:'p',obra:'X',posponer_hasta:now+D}],now),null);// pospuesto
const r=R([{f:now-25*D,obra:'Casa',t:'Plano',a:{id:'p1'}},{f:now-2*D,obra:'B',t:'Otro',a:{id:'p2'}},{f:now-2*3600e3,fv:now+2*D,obra:'C',t:'Visita',a:{id:'v'}},{f:now-50*D,obra:'Z',t:'Viejo pospuesto',posponer_hasta:now+D},{f:now-D/2,fv:now+9*D,obra:'L',t:'lejos'}],now);
assert.strictEqual(r.cantidad,3);assert.strictEqual(r.masUrgente.id,'v');assert.strictEqual(r.vence,'12/01');
const r2=R([{f:now-25*D,obra:'Casa',t:'Plano',a:{id:'p1'}},{f:now-5*D,obra:'B',t:'Otro'},{f:now-60*D,obra:'Y',t:'pasado',posponer_hasta:now-D}],now);
assert.strictEqual(r2.cantidad,3);assert.strictEqual(r2.masUrgente.obra,'Y');assert.strictEqual(r2.dias,60);
console.log(T(r2));assert.strictEqual(T({cantidad:2,masUrgente:{obra:'Casa',titulo:'Plano',id:'p1'},dias:25,vence:null}),'Tenés 2 pendientes sin resolver. El más viejo es de Casa, Plano: lleva 25 días');
assert(!/cosas/i.test(T(r)));assert.strictEqual(T(null),'');
console.log('OK',JSON.stringify(r));
// venceISO (hora Argentina) · pedido #144 t5
{const I=x=>R(x,now).venceISO;
 assert.strictEqual(r.venceISO,'2027-01-12');
 // cambio de año: vence 31/12 23:30 AR = 01/01 02:30 UTC
 const n2=Date.UTC(2027,11,30,15,0);assert.strictEqual(R([{f:n2-2*D,fv:Date.UTC(2028,0,1,2,30),obra:'A',t:'x'}],n2).venceISO,'2027-12-31');
 assert.strictEqual(R([{f:n2-2*D,fv:Date.UTC(2028,0,1,3,0),obra:'A',t:'x'}],n2).venceISO,'2028-01-01');
 assert.strictEqual(R([{f:n2-2*D,fv:Date.UTC(2028,0,1,3,0),obra:'A',t:'x'}],n2).vence,'01/01');
 assert.strictEqual(R([{f:now-25*D,obra:'Casa',t:'Plano'}],now).venceISO,null);
 assert.strictEqual(R([{f:now-25*D,fv:NaN,obra:'Casa',t:'Plano'}],now).venceISO,null);
 assert.strictEqual(R([{f:now-25*D,fv:1e20,obra:'Casa',t:'Plano'}],now).venceISO,null);
 assert.strictEqual(I([{f:now-5*D,vence:now-2*D,obra:'V',t:'vencido'}]),'2027-01-08');}
console.log('OK venceISO');
