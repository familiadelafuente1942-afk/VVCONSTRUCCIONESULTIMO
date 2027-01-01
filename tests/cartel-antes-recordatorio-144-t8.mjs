import fs from 'fs';import vm from 'vm';import assert from 'assert';
const h=fs.readFileSync(new URL('../public/nexo2.html',import.meta.url),'utf8');
const a=h.indexOf('/*NXPUSHC-INI*/'),b=h.indexOf('/*NXPUSHC-FIN*/');assert(a>0&&b>a);
const HOY='2027-01-01';
const mk=(o={})=>{const st=o.st||{};let draws=0;const ctx={S:{u:o.sinU?null:{id:'d'},tab:o.tab||'inicio'},ROLE:()=>o.rol||'direccion',
 rolPushOn:()=>!!o.on,rolPushOff:()=>st.apagado==='1'||st.snooze===HOY,pushOk:()=>o.ok!==false,
 navigator:{userAgent:o.ios?'iPhone':'x',platform:'x',maxTouchPoints:0},
 document:{querySelector:()=>o.form?{}:null},draw(){draws++}};
 vm.createContext(ctx);vm.runInContext(h.slice(a,b)+';this.P=nxPushCartelPendiente;this.L=nxPushLiberar;',ctx);return{ctx,draws:()=>draws}};
for(const r of ['direccion','jefe','estudio','auditor','cliente'])assert.strictEqual(mk({rol:r}).ctx.P(),true,r);
assert.strictEqual(mk({rol:'contratista'}).ctx.P(),false);
assert.strictEqual(mk({sinU:true}).ctx.P(),false);
assert.strictEqual(mk({on:true}).ctx.P(),false);
assert.strictEqual(mk({st:{snooze:HOY}}).ctx.P(),false);
assert.strictEqual(mk({st:{snooze:'2026-12-31'}}).ctx.P(),true);
assert.strictEqual(mk({st:{apagado:'1'}}).ctx.P(),false);
assert.strictEqual(mk({ok:false}).ctx.P(),false);
assert.strictEqual(mk({ok:false,ios:true}).ctx.P(),true);
// liberar: dibuja solo en inicio y sin formulario
{const m=mk();m.ctx.L();assert.strictEqual(m.draws(),1);}
{const m=mk({tab:'obras'});m.ctx.L();assert.strictEqual(m.draws(),0);}
{const m=mk({form:true});m.ctx.L();assert.strictEqual(m.draws(),0);}
// el html usa la función en banner, recuadro e intervalo
assert(h.includes("if(!nxPushCartelPendiente())return;const r=ROLE();"));
assert(h.includes("if(document.getElementById('nxpush')||nxPushCartelPendiente())return'';const rc=nxRecordatorio()"));
assert(h.includes("document.hidden||document.getElementById('nxpush'))return"));
assert(h.includes("if(n<60)setTimeout(()=>rolPushIntentar(n+1),3000)"));
console.log('OK cartel-antes-recordatorio-144-t8');
