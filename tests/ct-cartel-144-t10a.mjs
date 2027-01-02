import fs from 'fs';import vm from 'vm';import assert from 'assert';
const h=fs.readFileSync(new URL('../public/contratistas.html',import.meta.url),'utf8');
const a=h.indexOf('/*CTPUSHC-INI*/'),b=h.indexOf('/*CTPUSHC-FIN*/');assert(a>0&&b>a);
const HOY='2027-01-01';
const mk=(o={})=>{const st=o.st||{};const tm=[];let draws=0,banners=0,act=null;
 const ctx={CT:o.sinCT?null:{codigo:'X'},VISTA:o.vista||'lista',ctPushOn:()=>!!o.on,ctPushOff:()=>st.apagado==='1'||st.snooze===HOY,ctPushHoy:()=>HOY,
 pushOk:()=>o.ok!==false,navigator:{userAgent:o.ios?'iPhone':'x',platform:'x',maxTouchPoints:0},
 document:{get activeElement(){return o.foco?{tagName:'INPUT'}:{tagName:'BODY'}},querySelector:()=>o.hoja?{}:null,getElementById:()=>null,hidden:false},
 localStorage:{setItem(k,v){st.snooze=v}},draw(){draws++},setTimeout:(f,ms)=>{tm.push(ms);ctx.__f=f},Notification:{permission:'default'},
 window:{matchMedia:()=>({matches:false})},matchMedia:()=>({matches:false})};
 vm.createContext(ctx);vm.runInContext(h.slice(a,b)+';this.P=ctPushCartelPendiente;this.L=ctPushLiberar;this.I=ctPushIntentar;this.S=ctPushSnooze;this.B=ctPushBanner;',ctx);return{ctx,draws:()=>draws,tm}};
assert.strictEqual(mk().ctx.P(),true);
assert.strictEqual(mk({sinCT:true}).ctx.P(),false);
assert.strictEqual(mk({on:true}).ctx.P(),false);
assert.strictEqual(mk({st:{apagado:'1'}}).ctx.P(),false);
assert.strictEqual(mk({st:{snooze:HOY}}).ctx.P(),false);
assert.strictEqual(mk({st:{snooze:'2026-12-31'}}).ctx.P(),true);
assert.strictEqual(mk({ok:false}).ctx.P(),false);
assert.strictEqual(mk({ok:false,ios:true}).ctx.P(),true);
// campo enfocado u hoja con campos: no abre y reintenta cada 3 s
for(const o of [{foco:true},{hoja:true},{vista:'nuevo'}]){const m=mk(o);m.ctx.I(0);assert.deepStrictEqual(m.tm,[3000],JSON.stringify(o));}
{const m=mk({foco:true});m.ctx.I(59);assert.strictEqual(m.tm.length,1);const n=mk({foco:true});n.ctx.I(60);assert.strictEqual(n.tm.length,0);}
// liberar
{const m=mk();m.ctx.L();assert.strictEqual(m.draws(),1);}
{const m=mk({vista:'det'});m.ctx.L();assert.strictEqual(m.draws(),0);}
{const m=mk({hoja:true});m.ctx.L();assert.strictEqual(m.draws(),0);}
// «Ahora no» (snooze) guarda y libera
{const m=mk();m.ctx.S({remove(){}});assert.strictEqual(m.draws(),1);assert.strictEqual(m.ctx.P(),false);}
// el HTML llama a liberar en Activar, Ahora no y Entendido
assert(h.includes("ctPushActivar().finally(ctPushLiberar)"));
assert((h.match(/ctpe'\)\.onclick=\(\)=>ctPushSnooze\(b\)/g)||[]).length===2);
assert(!h.includes('setInterval(()=>ctPushIntentar'));
console.log('OK ct-cartel-144-t10a');
