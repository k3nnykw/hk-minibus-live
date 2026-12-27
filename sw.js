const CACHE_PREFIX = 'hk-minibus-live-';
const CACHE_NAME = CACHE_PREFIX + 'v4';
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
  './src/shell.css',
  './src/data.js',
  './src/app.js',
  './src/views/my-expanded.css',
  './src/views/my-expanded.js',
  './src/views/my-condensed.css',
  './src/views/my-condensed.js',
  './src/views/route-timeline.css',
  './src/views/route-timeline.js',
  './src/views/route-map.css',
  './src/views/route-map.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Scope strictly to this PWA subpath; never cache live HK Transport Dept eGMB APIs,
  // HK TD traffic XML, Google Maps JS API, or Esri map tiles.
  if (url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;

  const isNav = req.mode === 'navigate';
  const cacheOpen = caches.open(CACHE_NAME);
  const netPromise = fetch(req)
    .then((res) => {
      if (res && res.status === 200 && res.type === 'basic' && !res.redirected) {
        return cacheOpen
          .then((cache) => cache.put(req, res.clone()).catch(() => {}))
          .then(() => res);
      }
      return res;
    })
    .catch(() => null);

  const responsePromise = cacheOpen.then((cache) =>
    cache.match(req).then((cached) => {
      if (cached) return cached;
      return netPromise.then((res) => {
        if (res && res.ok) return res;
        if (isNav) {
          return cache.match('./').then((fb) => fb || res || new Response('Offline', { status: 503 }));
        }
        return res || new Response('Offline', { status: 503 });
      });
    })
  );

  // Register both promises synchronously during the fetch event dispatch turn.
  event.respondWith(responsePromise);
  event.waitUntil(netPromise);
});
