const CACHE = 'nnp-v2';
const PRECACHE = ['/'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);

  // Skip everything that isn't a plain GET navigation/asset request
  if (e.request.method !== 'GET') return;

  // Skip Vite dev-server internals, HMR, WebSocket upgrades
  if (url.hostname === 'localhost') return;

  // Skip API calls
  if (url.pathname.startsWith('/api/')) return;

  // Skip Pusher, fonts, external resources
  if (!url.pathname.match(/\.(js|css|html|png|svg|ico|webp|woff2?)$/) && url.pathname !== '/') return;

  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(e.request);
      if (cached) return cached;

      try {
        const response = await fetch(e.request);
        // Only cache successful, non-opaque, same-origin responses
        if (response.ok && response.type === 'basic') {
          cache.put(e.request, response.clone());
        }
        return response;
      } catch {
        // Offline fallback for navigations
        if (e.request.mode === 'navigate') {
          const fallback = await cache.match('/');
          return fallback ?? Response.error();
        }
        return Response.error();
      }
    })
  );
});

// Push notifications
self.addEventListener('push', (e) => {
  const data = e.data?.json() ?? { title: 'New message', body: '' };
  e.waitUntil(
    self.registration.showNotification(data.title, {
      body:    data.body,
      icon:    '/icons/icon-192.svg',
      badge:   '/icons/icon-192.svg',
      vibrate: [200, 100, 200],
    })
  );
});
