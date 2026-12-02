const C='geovisit-v10';
const F=['./','index.html','style.css','core.js','app.js','config.js','customers.js','manifest.webmanifest','icon-192.png','icon-512.png','lib/leaflet.js','lib/leaflet.css','lib/xlsx.full.min.js','lib/firebase-app-compat.js','lib/firebase-auth-compat.js','lib/firebase-firestore-compat.js','lib/images/marker-icon.png','lib/images/marker-icon-2x.png','lib/images/marker-shadow.png'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(F)))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
// network-first untuk file aplikasi (update cepat), fallback cache saat offline
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(u.origin!==location.origin||e.request.method!=='GET')return;
 e.respondWith(fetch(e.request).then(r=>{const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp));return r}).catch(()=>caches.match(e.request).then(r=>r||caches.match('index.html'))))});
