const CACHE='bro-shell-v4',ASSETS='bro-runtime-v4';
// The shell makes the installed app open without a network. The rest of the
// city is filled into ASSETS as it is used, including the map, models and
// audio, so a phone does not need to download the whole 50 MB+ city up front.
const SHELL=['/','/index.html','/offline.html','/manifest.webmanifest','/compat.js','/branding.css','/art/bro-icon.png','/art/bro-icon-192.png','/art/bro-icon-512.png'];
const MAX_RUNTIME_ENTRIES=240;
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL))));
// A new worker activates after the current game closes; never reload a ride.
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('bro-')&&![CACHE,ASSETS].includes(key))await caches.delete(key);await self.clients.claim();})()));
function runtimeAsset(request,url){
 if(request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/')||url.pathname.startsWith('/admin')||url.pathname.startsWith('/@vite/')||url.pathname.startsWith('/node_modules/'))return false;
 if(request.headers.has('range'))return false;
 return request.destination||url.pathname==='/'||url.pathname==='/index.html'||url.pathname==='/manifest.webmanifest'||
   url.pathname==='/compat.js'||url.pathname==='/branding.css'||/^\/(assets|art|audio|data|models|src)\//.test(url.pathname);
}
async function save(cache,request,response){
 if(!response?.ok)return response;
 try{await cache.put(request,response.clone());const keys=await cache.keys();for(const key of keys.slice(0,Math.max(0,keys.length-MAX_RUNTIME_ENTRIES)))await cache.delete(key);}catch{/* Storage pressure or an opaque stream is not fatal. */}
 return response;
}
async function networkFirst(request,cacheName){
 const cache=await caches.open(cacheName);
 try{return await save(cache,request,await fetch(request));}
 catch{return await caches.match(request)||await caches.match('/')||await caches.match('/offline.html');}
}
self.addEventListener('fetch',event=>{
 const {request}=event,url=new URL(request.url);
 if(request.mode==='navigate'){
  if(url.origin!==self.location.origin)return;
  event.respondWith(networkFirst(request,CACHE));return;
 }
 if(!runtimeAsset(request,url))return;
 // Network-first keeps a deployed build fresh while the cached response is a
 // real offline fallback after the user has opened that part of the city once.
 event.respondWith(networkFirst(request,ASSETS));
});
const safeURL=value=>{try{const url=new URL(value||'/',self.location.origin);return url.origin===self.location.origin?url.href:self.location.origin+'/';}catch{return self.location.origin+'/';}};
self.addEventListener('push',event=>event.waitUntil((async()=>{
 let data={};try{data=event.data?.json()||{};}catch{}
 const tag=String(data.tag||'bro-update').slice(0,120);
 // userVisibleOnly subscriptions require every push to display a notification,
 // including when a game window happens to be open (especially on iOS).
 const call=data.kind==='call'||tag.startsWith('bro-call:');
 await self.registration.showNotification(String(data.title||'BRO').slice(0,80),{body:String(data.body||'There is a new update in your city.').slice(0,180),tag,icon:'/art/bro-icon-192.png',badge:'/art/bro-icon-192.png',data:{url:safeURL(data.url)},silent:false,requireInteraction:call,vibrate:call?[500,250,500,250,1000]:[150,70,150],renotify:data.stage==='reminder',actions:[{action:'open',title:call?'Open call':'Open BRO'}]});
})()));
self.addEventListener('notificationclick',event=>{event.notification.close();const url=safeURL(event.notification.data?.url);event.waitUntil((async()=>{const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});for(const client of windows){if('focus'in client){client.postMessage({type:'bro-notification-open',url});await client.focus();return;}}await self.clients.openWindow(url);})());});
