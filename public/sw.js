const CACHE_NAME = 'iss-observer-v2.0.0-__ENTRY__';
const STATIC_ASSETS = [
  '/index.html',
  '/manifest.json',
  '/licenses.txt',
  '/config.js',
  '/iss-icon.svg',
  '/iss-icon-ios.svg',
  '/apple-touch-icon.png',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/favicon-96.png',
  '/favicon-32.png',
  '/favicon-16.png',
  /* build assets */
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(STATIC_ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('iss-observer-') && key !== CACHE_NAME) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== 'GET') return;

  // Cache only the shell, never shared coordinates or geocoder responses.
  if (request.mode === 'navigate' && !STATIC_ASSETS.includes(url.pathname)) {
    event.respondWith(fetch(request).catch(() => caches.match('/index.html')));
  } else if (STATIC_ASSETS.includes(url.pathname)) {
    // Module and stylesheet requests can send Origin unlike the install fetch.
    // Only these same-origin public files are invariant across request headers.
    event.respondWith(caches.match(request, { ignoreVary: true }).then(hit => hit || fetch(request)));
  }
});
