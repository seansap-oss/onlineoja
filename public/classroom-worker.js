const offlineCache = 'onlineoja-offline-v1';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(offlineCache).then(cache => cache.add('/offline.html')));
});

self.addEventListener('fetch', event => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(() => caches.match('/offline.html', { cacheName: offlineCache })));
});

self.addEventListener('push', event => {
  let path;
  try { path = event.data.json().url; } catch { return; }
  if (!/^\/live\?session=[0-9a-f-]{36}$/i.test(path || '')) return;
  event.waitUntil(self.registration.showNotification('Your OnlineOja class has started', {
    body: 'Tap to open the classroom.',
    icon: '/classroom-icon/192',
    tag: 'onlineoja-' + path,
    data: { path }
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const path = event.notification.data?.path;
  if (!/^\/live\?session=[0-9a-f-]{36}$/i.test(path || '')) return;
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const url = new URL(path, self.location.origin);
    const lobby = tabs.find(tab => new URL(tab.url).pathname === '/live');
    if (lobby) {
      await lobby.focus();
      lobby.postMessage({ type: 'onlineoja-class-link', classId: url.searchParams.get('session') });
    } else {
      await self.clients.openWindow(url.href);
    }
  })());
});
