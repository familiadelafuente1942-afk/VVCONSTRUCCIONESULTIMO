import fs from 'fs';import vm from 'vm';import assert from 'assert';
const h=fs.readFileSync(new URL('../public/nexo2.html',import.meta.url),'utf8');
const a=h.indexOf('/*NXREC-INI*/'),b=h.indexOf('/*NXREC-FIN*/');assert(a>0&&b>a);const c=h.indexOf('/*NXREC6-INI*/'),d=h.indexOf('/*NXREC6-FIN*/');assert(c>b&&d>c);
const D=864e5,now=Date.now();
const mk=(L,role='direccion')=>{const st={},api=[],calls=[];const ctx={window:{},S:{u:{id:'d',nombre:'S'},tab:'obra',chat:[]},ROLE:()=>role,dirAuthGet:()=>'XX',document:{hidden:true,querySelector:()=>null},setInterval(){},setTimeout(){},
 localStorage:{getItem:k=>k in st?st[k]:null,setItem:(k,v)=>{st[k]=v}},A:{irSup:ds=>calls.push(['irSup',ds])},nxResolver:()=>L,draws:0,draw(){ctx.draws++},scrollTo(){},
 codApi:async x=>{api.push(x);return{ok:true}},misObras:()=>[],obrasPropPush:()=>[],credProp(){},credAv(){},credEst(){},credAud(){}};
 vm.createContext(ctx);vm.runInContext(h.slice(a,b)+h.slice(c,d),ctx);return{ctx,api,calls}};
const L=[{f:now-25*D,obra:'Casa',t:'Plano',a:{act:'irSup',o:'x'}}];
{const m=mk(L);m.ctx.A.nxRecAbrir();assert.strictEqual(m.calls.length,1);assert.strictEqual(m.calls[0][0],'irSup');}
{const m=mk([]);m.ctx.A.nxRecAbrir();assert.strictEqual(m.ctx.S.tab,'inicio');}
{const m=mk(L);await m.ctx.A.nxRecPosponer({});assert.strictEqual(m.ctx.S.recPos,true);assert.strictEqual(m.ctx.draws,1);await m.ctx.A.nxRecPosponer({});assert.strictEqual(m.ctx.S.recPos,false);}
for(const op of['man','tres']){const m=mk(L);m.ctx.S.recPos=true;await m.ctx.A.nxRecPosponer({op});assert.strictEqual(m.ctx.S.recPos,false);assert.strictEqual(m.ctx.draws,1);
 const s=m.api.find(x=>x.op==='rec_save');assert(s&&/^\d{4}-\d{2}-\d{2}$/.test(s.rec.posponer_hasta));assert(!/monto/.test(JSON.stringify(s)));
 assert.strictEqual(m.ctx.nxRecPospuesto(m.ctx.localStorage.getItem('nx_rec_posp_direccion_S')),true);}
{const m=mk([],'cliente');assert.strictEqual(m.ctx.nxRecordatorio(),null);m.ctx.A.nxRecAbrir();}
console.log('OK rec-botones-144-t6');
