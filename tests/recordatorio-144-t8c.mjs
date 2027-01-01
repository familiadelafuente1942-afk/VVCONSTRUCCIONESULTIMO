import fs from 'fs';import vm from 'vm';import assert from 'assert';
const h=fs.readFileSync(new URL('../public/nexo2.html',import.meta.url),'utf8');
const a=h.indexOf('/*NXREC-INI*/'),b=h.indexOf('/*NXREC-FIN*/');assert(a>0&&b>a);
const D=864e5,now=Date.now();
const mk=(o={})=>{const st={},api=[];const role=o.role||'direccion';const ctx={window:{},S:{u:{id:'d',nombre:'Seba'},tab:'inicio'},ROLE:()=>role,dirAuthGet:()=>o.cred===false?'':'XX',
 localStorage:{getItem:k=>k in st?st[k]:null,setItem:(k,v)=>{st[k]=v}},A:{},nxResolver:()=>o.L||[],draw(){},scrollTo(){},
 codApi:async x=>{api.push(x);if(x.op==='rec_get')return{ok:true,rec:o.nube||null};if(o.falla)throw new Error('red');return{ok:true}},
 misObras:()=>o.obras||[],obrasPropPush:()=>o.obras||[],credProp:ob=>({rol:'prop',codigo:'P'}),credAv:ob=>({rol:'jefe',codigo:'J'}),credEst:()=>null,credAud:()=>null};
 vm.createContext(ctx);vm.runInContext(h.slice(a,b)+';this.P=nxRecPublicar;',ctx);return{ctx,st,api,saves:()=>api.filter(x=>x.op==='rec_save')}};
const L=[{f:now-25*D,obra:'Casa',t:'Plano',a:{act:'card',id:'p1'},monto:5000},{f:now-2*3600e3,fv:now+2*D,obra:'C',t:'Visita',a:{id:'v'}}];
// publica cantidad/item/dias/vence ISO; sin a ni montos
{const m=mk({L});assert.strictEqual(await m.ctx.P(),true);const s=m.saves();assert.strictEqual(s.length,1);const r=s[0].rec;
 assert.strictEqual(r.cantidad,2);assert.deepStrictEqual(JSON.parse(JSON.stringify(r.item)),{obra:'C',titulo:'Visita',id:'v'});assert.strictEqual(typeof r.dias,'number');assert(/^\d{4}-\d{2}-\d{2}$/.test(r.vence));
 assert.strictEqual(s[0].cred.rol,'dir');const j=JSON.stringify(s[0]);assert(!j.includes('"a"')&&!/monto|5000/.test(j));
 // mismo contenido = 1 llamada
 await m.ctx.P();await m.ctx.P();assert.strictEqual(m.saves().length,1);}
// conserva posponer_hasta de la nube y local
{const f=new Date(now+5*D).toISOString().slice(0,10);const m=mk({L:[],nube:{posponer_hasta:f}});await m.ctx.P();const s=m.saves();assert.strictEqual(s.length,1);assert.strictEqual(s[0].rec.posponer_hasta,f);assert.strictEqual(s[0].rec.cantidad,0);assert.deepStrictEqual(JSON.parse(JSON.stringify(s[0].rec.item)),{});
 const m2=mk({L});m2.st['nx_rec_posp_direccion_Seba']=f;await m2.ctx.P();assert.strictEqual(m2.saves()[0].rec.posponer_hasta,f);}
// sin cred no llama
{const m=mk({L,cred:false});assert.strictEqual(await m.ctx.P(),false);assert.strictEqual(m.api.length,0);
 const m2=mk({L,role:'jefe',obras:[]});assert.strictEqual(await m2.ctx.P(),false);assert.strictEqual(m2.api.length,0);}
// falla de red: no lanza
{const m=mk({L,falla:true});assert.strictEqual(await m.ctx.P(),false);}
// cliente: solo campos permitidos
{const m=mk({L:[],role:'cliente',obras:[{id:'o1'}]});await m.ctx.P();const s=m.saves()[0];assert.strictEqual(s.obra,'o1');assert.strictEqual(s.cred.rol,'prop');
 const OK=['cantidad','item','dias','vence','posponer_hasta'];assert(Object.keys(s.rec).every(k=>OK.includes(k)));assert(Object.keys(s.rec.item).every(k=>['obra','titulo','id'].includes(k)));}
console.log('OK recordatorio-144-t8c');
