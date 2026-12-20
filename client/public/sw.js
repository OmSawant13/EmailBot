// EmailBot service worker: shows alerts pushed by the server, even when no EmailBot tab is open.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: 'EmailBot', body: event.data?.text() || '' }; }
  event.waitUntil(self.registration.showNotification(data.title || 'EmailBot', {
    body: data.body || '',
    tag: data.tag || undefined,
    icon: '/brand/logo-app.svg',
    badge: '/brand/logo-app.svg',
    data: { url: data.url || '/' },
  }));
});

// Click: focus an open EmailBot tab and open the mail there; otherwise open a new tab.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin);
  const open = url.searchParams.get('open');
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const tab = tabs.find((c) => new URL(c.url).origin === url.origin);
    if (tab) {
      await tab.focus();
      if (open) tab.postMessage({ type: 'open-thread', id: open });
      if (url.searchParams.has('brief')) tab.postMessage({ type: 'open-brief' });
      return;
    }
    await self.clients.openWindow(url.href);
  })());
});
