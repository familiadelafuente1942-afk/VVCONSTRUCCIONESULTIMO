/* Service worker de Livella: permite instalar la app y recibir avisos aunque esté cerrada (cotizaciones, reclamos, trabas) con el globito en el ícono. Además deja abrir NEXO 2 sin señal: red primero (siempre la versión nueva) y, si la red falla, la copia de la última carga buena. Nunca guarda /api/. */
const AK='nx-app-v2';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil((async()=>{try{const ks=await caches.keys();await Promise.all(ks.filter(k=>k.indexOf('nx-app-')===0&&k!==AK).map(k=>caches.delete(k)))}catch(x){}await self.clients.claim()})()));
/* Red primero con cache:'no-store' (nunca se queda con versión vieja); se guarda solo lo bueno y la clave ignora ?v=… */
function aKey(u){const x=new URL(u);return x.origin+x.pathname}
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;let u;try{u=new URL(r.url)}catch(x){return}
  if(u.origin!==self.location.origin)return;const p=u.pathname;
  if(p.indexOf('/api/')===0||p==='/nexo2-sw.js'||p==='/__nx_badge_n')return;
  const nav=r.mode==='navigate';
  if(nav){if(p!=='/nexo2.html')return}else if(!/\.(js|woff2?|png|jpe?g|svg|webp|ico|css)$/i.test(p))return;
  e.respondWith((async()=>{const k=aKey(r.url);let c=null;try{c=await caches.open(AK)}catch(x){}
    try{const ac=new AbortController(),t=setTimeout(()=>ac.abort(),8000);let res;try{res=await fetch(r,{cache:'no-store',signal:ac.signal})}finally{clearTimeout(t)}
      if(c&&res&&res.ok&&res.type==='basic'&&!res.redirected){try{await c.put(k,res.clone())}catch(x){}}return res}
    catch(err){const m=c&&await c.match(k);if(m)return m;throw err}})())});
const BK='nx-badge',BU='/__nx_badge_n';
async function nGet(){try{const c=await caches.open(BK),r=await c.match(BU);return r?(parseInt(await r.text(),10)||0):0}catch(x){return 0}}
async function nSet(n){try{const c=await caches.open(BK);await c.put(BU,new Response(String(n)))}catch(x){}}
async function globito(n){try{await nSet(n);const nv=self.navigator;if(n>0){if(nv&&nv.setAppBadge)await nv.setAppBadge(n)}else if(nv&&nv.clearAppBadge)await nv.clearAppBadge()}catch(x){}}
self.addEventListener('message',e=>{const d=e.data||{};if(d.tipo==='badge')e.waitUntil(globito(Math.max(0,Math.min(999,parseInt(d.n,10)||0))))});
self.addEventListener('push',e=>{let d={};try{d=e.data?e.data.json():{}}catch(x){d={body:e.data?e.data.text():''}}
  e.waitUntil((async()=>{const n=(await nGet())+1;await globito(n);
    await self.registration.showNotification(d.title||'Livella',{body:d.body||'',tag:d.tag||'nexo',icon:'/livella/icon-192.png',badge:'/livella/icon-192.png',data:{url:d.url||'/nexo2.html'}})})())});
self.addEventListener('notificationclick',e=>{e.notification.close();const url=(e.notification.data&&e.notification.data.url)||'/nexo2.html';
  const base=url.split('?')[0].split('#')[0];e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(cs=>{for(const c of cs){if(c.url.indexOf(base)>-1&&'focus' in c){const m=url.match(/[?&]adic=([^&#]*)/);if(m){try{c.postMessage({tipo:'abrirAdic',id:decodeURIComponent(m[1])})}catch(x){}}const mi=url.match(/[?&]ir=([A-Za-z0-9_]+)&o=([A-Za-z0-9_%-]+)/);if(mi){try{c.postMessage({tipo:'abrirIr',ir:mi[1],o:decodeURIComponent(mi[2])})}catch(x){}}return c.focus()}}return self.clients.openWindow(url)}))});
