/* Service worker de Livella: permite instalar la app y recibir avisos aunque esté cerrada (cotizaciones, reclamos, trabas) con el globito en el ícono. No guarda nada más en caché. */
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',()=>{});
const BK='nx-badge',BU='/__nx_badge_n';
async function nGet(){try{const c=await caches.open(BK),r=await c.match(BU);return r?(parseInt(await r.text(),10)||0):0}catch(x){return 0}}
async function nSet(n){try{const c=await caches.open(BK);await c.put(BU,new Response(String(n)))}catch(x){}}
async function globito(n){try{await nSet(n);const nv=self.navigator;if(n>0){if(nv&&nv.setAppBadge)await nv.setAppBadge(n)}else if(nv&&nv.clearAppBadge)await nv.clearAppBadge()}catch(x){}}
self.addEventListener('message',e=>{const d=e.data||{};if(d.tipo==='badge')e.waitUntil(globito(Math.max(0,Math.min(999,parseInt(d.n,10)||0))))});
self.addEventListener('push',e=>{let d={};try{d=e.data?e.data.json():{}}catch(x){d={body:e.data?e.data.text():''}}
  e.waitUntil((async()=>{const n=(await nGet())+1;await globito(n);
    await self.registration.showNotification(d.title||'Livella',{body:d.body||'',tag:d.tag||'nexo',icon:'/livella/icon-192.png',badge:'/livella/icon-192.png',data:{url:d.url||'/nexo2.html'}})})())});
self.addEventListener('notificationclick',e=>{e.notification.close();const url=(e.notification.data&&e.notification.data.url)||'/nexo2.html';
  const base=url.split('?')[0].split('#')[0];e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(cs=>{for(const c of cs){if(c.url.indexOf(base)>-1&&'focus' in c)return c.focus()}return self.clients.openWindow(url)}))});
