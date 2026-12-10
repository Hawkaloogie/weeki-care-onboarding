// Weeki Care -- service worker (app shell cache for offline tablet use)
//
// Strategy: network-first, cache-fallback. Every request that has connectivity always
// goes to the network first, so a tablet online on the facility wifi always gets whatever
// index.html the support person most recently dropped onto a static host -- there is no stale-build window to
// worry about. The cache exists purely as an offline safety net: if the network fetch fails
// (wifi down), the last successfully-fetched copy is served instead.
//
// CACHE_NAME only needs bumping if the list of cached files (APP_SHELL) changes -- it is not
// tied to the app's own APP_VERSION, since the network-first strategy already guarantees fresh
// content on every online load.
// v2: the old cache may hold /api answers from before this fix; a new name makes activate() delete it.
const CACHE_NS = 'wcd-onboard:';   // this demo's own cache prefix; a second demo on the same origin has another
const CACHE_NAME = CACHE_NS + 'weeki-care-shell-v2';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-192-maskable.png',
  './icons/icon-512-maskable.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  self.skipWaiting(); // don't wait for old tabs to close -- take over as soon as possible
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .catch(() => {}) // best-effort pre-cache; fetch handler still fills the cache on first real load
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith(CACHE_NS) && n !== CACHE_NAME).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return; // never intercept cross-origin requests
  // R4: the server's answers (resident names, allergies, drug counts) are never cached and never replayed from cache.
  if (url.pathname.startsWith('/api/') || url.pathname === '/ws') return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        // Only cache successful, same-origin, basic responses.
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {});
        }
        return response;
      })
      .catch(() =>
        caches.match(event.request).then((cached) => cached || caches.match('./index.html'))
      )
  );
});
