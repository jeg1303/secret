const CACHE = 'nnp-v6';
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

  // Skip non-GET, extensions, dev localhost, API calls, external domains
  if (e.request.method !== 'GET') return;
  if (url.protocol !== 'https:') return;
  if (url.hostname === 'localhost') return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/.netlify/')) return;
  if (url.origin !== self.location.origin) return;

  // Navigation: network-first so fresh deployments load immediately, fallback to cache offline
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          if (res.ok && res.type === 'basic') {
            const clone = res.clone();
            caches.open(CACHE).then((c) => c.put(e.request, clone));
          }
          return res;
        })
        .catch(() => caches.match('/'))
    );
    return;
  }

  // Static hashed assets: cache-first for instant repeat loads
  if (url.pathname.match(/\.(js|css|png|svg|ico|webp|woff2?)$/)) {
    e.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const cached = await cache.match(e.request);
        if (cached) return cached;
        const response = await fetch(e.request);
        if (response.ok && response.type === 'basic') {
          cache.put(e.request, response.clone());
        }
        return response;
      })
    );
  }
});

// Real Web Push notifications (delivers to Android & iOS PWA even when app is closed!)
self.addEventListener('push', (e) => {
  let data = { title: 'Naanga Naalu Peru', body: 'You have a new notification', icon: '/icons/icon-192.png', tag: undefined, requireInteraction: false, data: {} };
  try {
    if (e.data) data = { ...data, ...e.data.json() };
  } catch {
    if (e.data) data.body = e.data.text();
  }

  const options = {
    body: data.body,
    icon: data.icon || '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: data.tag,
    renotify: Boolean(data.tag),
    requireInteraction: Boolean(data.requireInteraction),
    vibrate: data.requireInteraction ? [300, 150, 300, 150, 300] : [150, 80, 150],
    data: data.data || {},
  };

  e.waitUntil(self.registration.showNotification(data.title, options));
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
