// Uses the newest version when there is internet, and the saved copy when there isn't.
const CACHE = 'touchdown-arcade';
const FILES = ['./', 'game.js', 'icon.png', 'manifest.webmanifest'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request, { cache: 'no-cache' }).then((r) => {
      if (r.ok) cache.put(e.request, r.clone());
      return r;
    });
    if (!saved) return fresh;
    // Don't hang on a weak connection.
    const wait = new Promise((r) => { setTimeout(r, 3000, saved); });
    return Promise.race([fresh.catch(() => saved), wait]);
  })());
});
