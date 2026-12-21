// Vite fills in a revision of the complete static shell, including HTML,
// the public configuration, app icons, imagery and lazy modules.
const CACHE_NAME = 'iss-observer-__REVISION__';
const STATIC_ASSETS = [/* build assets */];

// Allow existing tabs to finish using their version, including lazy chunks.
// A failed update must not replace or clear the working offline app.
self.addEventListener('install', event => {
  const files = STATIC_ASSETS.map(url => new Request(url, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(files)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('iss-observer-') && key !== CACHE_NAME) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

const cached = async pathname => {
  const cache = await caches.open(CACHE_NAME);
  // Module and stylesheet requests can send Origin unlike the install fetch.
  // Only these public files are invariant across request headers.
  return cache.match(pathname, { ignoreVary: true });
};

const navigate = async request => {
  try {
    const response = await fetch(request);
    if (response.status < 500) return response;
    return await cached('/index.html') || response;
  } catch {
    return await cached('/index.html') || Response.error();
  }
};

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== 'GET') return;

  // Cache only the shell, never shared observer URLs or provider responses.
  if (request.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html')) {
    event.respondWith(navigate(request));
  } else if (STATIC_ASSETS.includes(url.pathname) && !url.search) {
    event.respondWith(cached(url.pathname).then(hit => hit || fetch(request)));
  }
});
