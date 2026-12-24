```javascript
const CACHE_NAME = 'cloudgo-pos-v1';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './js_core.js',
  './js_owner.js',
  './js_pos.js'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin === location.origin) {
    e.respondWith(
      caches.match(url.pathname).then((cached) => cached || fetch(e.request))
    );
  }
});
