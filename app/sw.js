// Keeps a copy of the game so it opens fast and plays without internet.
// `npm run web` fills in the list below with a fingerprint of every file, so each release is
// saved as one complete set. The page and the game code always come from the same release.
const FILES = {};
const NAME = 'touchdown-arcade';
const CACHE = `${NAME}-${Object.values(FILES).map((h) => h.slice(0, 8)).join('-')}`;

async function save(path, want) {
  const r = await fetch(path, { cache: 'reload' });
  const hash = await crypto.subtle.digest('SHA-256', await r.clone().arrayBuffer());
  const got = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
  // An error page, or a file from another release: keep the old set and try again next time.
  if (!r.ok || got !== want) throw new Error(`${path} doesn't match this release`);
  return [path, r];
}
self.addEventListener('install', (e) => e.waitUntil((async () => {
  const all = await Promise.all(Object.entries(FILES).map(([path, want]) => save(path, want)));
  const cache = await caches.open(CACHE);
  await Promise.all(all.map(([path, r]) => cache.put(path, r)));
  await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(NAME) && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true });
    return saved || fetch(e.request);
  })());
});
