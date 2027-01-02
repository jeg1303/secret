const CACHE = 'nnp-v4';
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

  // Skip: non-GET, extensions, localhost (dev), API calls, external domains
  if (e.request.method !== 'GET') return;
  if (url.protocol !== 'https:' && url.hostname !== 'localhost') return;
  if (url.hostname === 'localhost') return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/.netlify/')) return;
  if (!url.hostname.includes(self.location.hostname)) return;

  // Only cache same-origin static assets
  if (!url.pathname.match(/\.(js|css|html|png|svg|ico|webp|woff2?)$/) && url.pathname !== '/') return;

  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(e.request);
      if (cached) return cached;

      try {
        const response = await fetch(e.request);
        // Only cache same-origin, successful, non-opaque responses
        if (
          response.ok &&
          response.type === 'basic' &&
          e.request.url.startsWith(self.location.origin)
        ) {
          cache.put(e.request, response.clone());
        }
        return response;
      } catch {
        if (e.request.mode === 'navigate') {
          const fallback = await cache.match('/');
          return fallback ?? Response.error();
        }
        return Response.error();
      }
    })
  );
});

self.addEventListener('push', (e) => {
  const data = e.data?.json() ?? { title: 'New message', body: '' };
  e.waitUntil(
    self.registration.showNotification(data.title, {
      body:    data.body,
      icon:    '/icons/icon-192.svg',
      badge:   '/icons/icon-192.svg',
      vibrate: [200, 100, 200],
      data:    data.data ?? {},
    })
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const payload = e.notification.data || {};
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({ type: 'nnp-notification-click', payload });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow('/');
      }
    })
  );
});
