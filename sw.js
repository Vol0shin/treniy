'use strict';
const root = new URL(self.registration.scope);
const cachePrefix = 'podhod:' + root.pathname + ':';
const cacheName = cachePrefix + '3a00544c3d817f83';
const assets = ['index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'cloud.js', 'theme.css', 'manrope.ttf', 'sport.webp', 'pod.webp']
  .map(asset => new URL(asset, root).href);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName)
    .then(cache => cache.addAll(assets.map(url => new Request(url, {cache:'reload'}))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(names => Promise.all(names.filter(name => name.startsWith(cachePrefix) && name !== cacheName)
      .map(name => caches.delete(name))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) return;
  const matchesHome = url.pathname === root.pathname || url.pathname === new URL('index.html', root).pathname;
  const asset = request.mode === 'navigate' && matchesHome ? assets[0] : url.origin+url.pathname;
  if (!assets.includes(asset)) return;
  event.respondWith(caches.open(cacheName).then(cache => cache.match(asset)).then(hit => hit || fetch(request)));
});
