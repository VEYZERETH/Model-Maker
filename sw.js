const CACHE='model-maker-studio-v10';
const CORE=['./','./index.html','./styles.css','./app.js','./rig.js','./trellis.js','./anatomy.js','./manifest.json','./icon.svg','./icon-192.png','./icon-512.png'];
self.addEventListener('install',event=>event.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(CORE);await self.skipWaiting();})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('model-maker-')&&key!==CACHE)await caches.delete(key);await self.clients.claim();})()));
self.addEventListener('fetch',event=>{if(event.request.method!=='GET')return;const url=new URL(event.request.url);if(url.origin!==location.origin)return;event.respondWith((async()=>{const cached=await caches.match(event.request);try{const fresh=await fetch(event.request);if(fresh.ok)(await caches.open(CACHE)).put(event.request,fresh.clone());return fresh;}catch{return cached||Response.error();}})());});
