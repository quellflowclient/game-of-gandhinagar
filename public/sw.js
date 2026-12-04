const CACHE='bro-shell-v1',ASSETS='bro-assets-v1';
const SHELL=['/offline.html','/manifest.webmanifest','/art/bro-icon-192.png','/art/bro-icon-512.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL))));
// A new worker activates after the current game closes; never reload a ride.
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('bro-')&&![CACHE,ASSETS].includes(key))await caches.delete(key);await self.clients.claim();})()));
self.addEventListener('fetch',event=>{
 const {request}=event,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/')||url.pathname.startsWith('/admin'))return;
 if(request.mode==='navigate'){
  event.respondWith((async()=>{try{return await fetch(request);}catch{return await caches.match('/offline.html');}})());return;
 }
 // Only content-hashed production JS/CSS; models use the HTTP cache, so the
 // worker never duplicates hundreds of MB of game data on a phone.
 if(!/^\/assets\/[^/]+-[\w-]+\.(js|css)$/.test(url.pathname))return;
 event.respondWith((async()=>{const cache=await caches.open(ASSETS),saved=await cache.match(request);if(saved)return saved;const response=await fetch(request);if(response.ok){await cache.put(request,response.clone());const keys=await cache.keys();for(const key of keys.slice(0,Math.max(0,keys.length-60)))await cache.delete(key);}return response;})());
});
const safeURL=value=>{try{const url=new URL(value||'/',self.location.origin);return url.origin===self.location.origin?url.href:self.location.origin+'/';}catch{return self.location.origin+'/';}};
self.addEventListener('push',event=>event.waitUntil((async()=>{
 let data={};try{data=event.data?.json()||{};}catch{}
 const tag=String(data.tag||'bro-update').slice(0,120);
 // userVisibleOnly subscriptions require every push to display a notification,
 // including when a game window happens to be open (especially on iOS).
 await self.registration.showNotification(String(data.title||'BRO').slice(0,80),{body:String(data.body||'There is a new update in your city.').slice(0,180),tag,icon:'/art/bro-icon-192.png',badge:'/art/bro-icon-192.png',data:{url:safeURL(data.url)},renotify:false});
})()));
self.addEventListener('notificationclick',event=>{event.notification.close();const url=safeURL(event.notification.data?.url);event.waitUntil((async()=>{const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});for(const client of windows){if('focus'in client){client.postMessage({type:'bro-notification-open',url});await client.focus();return;}}await self.clients.openWindow(url);})());});
