const CACHE_PREFIX = 'hk-minibus-live-';
const CACHE_NAME = CACHE_PREFIX + 'v8';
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
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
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

  // Network-first (revalidating HTTP cache) so deploys take effect on the first refresh,
  // falling back to the precached shell when offline.
  let cacheUpdate = Promise.resolve();
  const responsePromise = fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
    .then((res) => {
      if (res && res.status === 200 && res.type === 'basic' && !res.redirected) {
        const clone = res.clone();
        cacheUpdate = cacheOpen.then((cache) => cache.put(req, clone)).catch(() => {});
      }
      return res;
    })
    .catch(() =>
      cacheOpen.then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          if (isNav) return cache.match('./').then((fb) => fb || new Response('Offline', { status: 503 }));
          return new Response('Offline', { status: 503 });
        })
      )
    );

  event.respondWith(responsePromise);
  event.waitUntil(responsePromise.then(() => cacheUpdate).catch(() => {}));
});
