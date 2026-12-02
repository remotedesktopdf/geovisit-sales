const C='geovisit-v2';const F=['./','index.html','style.css','app.js','customers.js','lib/leaflet.js','lib/leaflet.css','lib/xlsx.full.min.js','icon-192.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F))));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(u.origin!==location.origin)return;e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)))});
