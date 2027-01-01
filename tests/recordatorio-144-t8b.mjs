import fs from 'fs';import vm from 'vm';import assert from 'assert';
const h=fs.readFileSync(new URL('../public/nexo2.html',import.meta.url),'utf8');
const a=h.indexOf('/*NXREC-INI*/'),b=h.indexOf('/*NXREC-FIN*/');assert(a>0&&b>a);
const mk=(over={})=>{const st={};const calls=[],api=[];const ctx={window:{},S:{u:{id:'d',nombre:'Seba',rol:'direccion'},tab:'obras'},ROLE:()=>'direccion',dirAuthGet:()=>'XXX',
  localStorage:{getItem:k=>k in st?st[k]:null,setItem:(k,v)=>{st[k]=v}},A:{},nxResolver:()=>[],draw:()=>calls.push('draw'),scrollTo:()=>calls.push('scroll'),
  codApi:async x=>{api.push(x);return x.op==='rec_get'?{ok:true,rec:over.nube||null}:{ok:true}},misObras:()=>[],...over};
  vm.createContext(ctx);vm.runInContext(h.slice(a,b)+';this.R=nxRecordatorio;this.H=nxRecPosponerHasta;this.P=nxRecPospuesto;this.Po=nxRecPosponer;this.Ca=nxRecPosponerCargar;this.Ab=nxRecAbrir;',ctx);return{ctx,st,calls,api}};
const D=864e5;
// fechas cerca de medianoche AR (UTC-3): 23:59 AR = 02:59 UTC del día siguiente
{const {ctx}=mk();const {H,P}=ctx;
 const a1=Date.UTC(2027,0,11,2,59),a2=Date.UTC(2027,0,11,3,0);// 10/01 23:59 AR y 11/01 00:00 AR
 assert.strictEqual(H('man',a1),'2027-01-11');assert.strictEqual(H('tres',a1),'2027-01-13');
 assert.strictEqual(H('man',a2),'2027-01-12');assert.strictEqual(H('tres',a2),'2027-01-14');
 assert.strictEqual(H('man',Date.UTC(2027,0,31,12)),'2027-02-01');assert.strictEqual(H('tres',Date.UTC(2027,11,30,12)),'2028-01-02');assert.strictEqual(H('x',a1),'');
 // bordes de nxRecPospuesto
 assert.strictEqual(P('2027-01-11',a1),true);// hoy AR 10/01 < 11/01
 assert.strictEqual(P('2027-01-11',a2),false);// hoy AR 11/01: ya no
 assert.strictEqual(P('2027-01-11',a2-1),true);
 assert.strictEqual(P('',a1),false);assert.strictEqual(P(null,a1),false);assert.strictEqual(P('mañana',a1),false);assert.strictEqual(P('2027-01-10',a1),false);}
// masUrgente.a presente; no cambia cantidad ni textos
{const {ctx}=mk();const now=Date.UTC(2027,0,10,15,0);
 const L=[{f:now-25*D,obra:'Casa',t:'Plano',a:{act:'card',id:'p1'}},{f:now-5*D,obra:'B',t:'Otro'}];
 const r=ctx.R(L,now);assert.deepStrictEqual(JSON.parse(JSON.stringify(r.masUrgente.a)),{act:'card',id:'p1'});assert.strictEqual(r.cantidad,2);
 const r2=ctx.R([{f:now-5*D,obra:'B',t:'Otro'}],now);assert(!('a' in r2.masUrgente));}
// posponer: guarda local, manda rec_save sin a, no toca nxResolver
{let res=[{f:1,obra:'Casa',t:'Plano',a:{act:'card',id:'p1'}}];const n0=JSON.stringify(res);const now=Date.now();
 const {ctx,st,api}=mk({nxResolver:()=>res});
 ctx.window.x=1;const f=await ctx.Po('man');assert.strictEqual(f,ctx.H('man'));assert.strictEqual(st['nx_rec_posp_direccion_Seba'],f);
 const s=api.find(x=>x.op==='rec_save');assert(s&&s.cred.rol==='dir'&&s.rec.posponer_hasta===f);assert(!JSON.stringify(s).includes('"a"'),'sin a en rec_save');assert.strictEqual(JSON.stringify(res),n0);assert.strictEqual(ctx.nxResolver().length,1);}
// falla de red: queda la marca local sin error
{const {ctx,st}=mk({codApi:async()=>{throw new Error('red')}});const f=await ctx.Po('tres');assert.strictEqual(st['nx_rec_posp_direccion_Seba'],f);}
{const {ctx,st}=mk({localStorage:{getItem(){throw 1},setItem(){throw 1}}});const f=await ctx.Po('man');assert(f);}
// cargar: máximo local/nube
{let m=mk({nube:{posponer_hasta:'2027-03-05'}});m.st['nx_rec_posp_direccion_Seba']='2027-03-01';assert.strictEqual(await m.ctx.Ca(),'2027-03-05');assert.strictEqual(m.st['nx_rec_posp_direccion_Seba'],'2027-03-05');
 m=mk({nube:{posponer_hasta:'2027-03-01'}});m.st['nx_rec_posp_direccion_Seba']='2027-03-09';assert.strictEqual(await m.ctx.Ca(),'2027-03-09');
 m=mk({nube:null});assert.strictEqual(await m.ctx.Ca(),'');}
// nxRecAbrir
{const hit=[];const a={act:'card',id:'p1'};let m=mk({nxResolver:()=>[{a}],A:{card:(d,el)=>hit.push(d)}});
 assert.strictEqual(m.ctx.Ab({a}),true);assert.strictEqual(JSON.stringify(hit),JSON.stringify([{act:'card',id:'p1'}]));assert.strictEqual(m.calls.length,0);
 m=mk({nxResolver:()=>[],A:{card:d=>hit.push('no')}});assert.strictEqual(m.ctx.Ab({a}),false);assert.strictEqual(m.ctx.S.tab,'inicio');assert.deepStrictEqual(m.calls,['draw','scroll']);
 m=mk();assert.strictEqual(m.ctx.Ab({obra:'x'}),false);assert.strictEqual(m.ctx.S.tab,'inicio');m=mk();m.ctx.Ab(null);assert.strictEqual(m.ctx.S.tab,'inicio');assert.strictEqual(hit.length,1);}
assert(!/cosas/i.test(h.slice(a,b)));
console.log('OK recordatorio-144-t8b');
