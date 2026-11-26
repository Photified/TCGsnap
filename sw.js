"use strict";
const prefix=`tcg-snap-shell-${new URL(self.registration.scope).pathname}-`;
const cacheName=prefix+"v13";
const assets=["./","./index.html","./style.css?v=10","./card-catalog.js?v=8","./cards.js?v=11","./card-source.js?v=7","./scene.js?v=11","./game.js?v=12","./manifest.webmanifest?v=4",
  "./icons/icon-192.png?v=2","./icons/icon-512.png?v=2","./icons/icon-maskable-512.png?v=2"];

self.addEventListener("install",event => {
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(assets)).then(()=>self.skipWaiting()));
});
self.addEventListener("activate",event => {
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith(prefix)&&key!==cacheName).map(key=>caches.delete(key))))
    .then(()=>self.clients.claim()));
});
self.addEventListener("fetch",event => {
  const request=event.request;
  if(request.method!=="GET"||!request.url.startsWith(self.registration.scope)) return;
  if(request.mode==="navigate") {
    event.respondWith(fetch(request).catch(()=>caches.match("./index.html")));
  } else {
    event.respondWith(caches.match(request).then(response=>response||fetch(request)));
  }
});
