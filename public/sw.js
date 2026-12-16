const CACHE_NAME = '__VELDSCHAAK_CACHE_NAME__';

const BUILD_PRECACHE = ["__VELDSCHAAK_PRECACHE__"];
const PRECACHE_URLS =
  BUILD_PRECACHE.length === 1 && BUILD_PRECACHE[0] === '__VELDSCHAAK_PRECACHE__'
    ? ['/', '/favicon.svg', '/manifest.webmanifest']
    : BUILD_PRECACHE;
const ASSETS = new Set(PRECACHE_URLS);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Keep an installed offline game usable if this update is incomplete.
    await cache.addAll(PRECACHE_URLS.map((url) => new Request(url, { cache: 'reload', credentials: 'omit' })));
    // Do not change versions while an older tab may still be playing.
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith('schakentheresia-standalone-') && key !== CACHE_NAME)
      .map((key) => caches.delete(key)));
    // First install may claim uncontrolled tabs; updates wait for old tabs to close.
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') || url.pathname.startsWith('/ws/')) return;

  // Only install-time code can write the app shell. A navigation with a query
  // (including old room links) must never be stored as the offline homepage.
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () =>
      (await (await caches.open(CACHE_NAME)).match('/')) || Response.error()));
    return;
  }

  // Never cache arbitrary requests, API data or URLs containing query strings.
  if (url.search || !ASSETS.has(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    return (await cache.match(request)) || fetch(request);
  })());
});
