/* Armova service worker: push notifications only (no offline caching). */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  const title = d.title || 'آرمووا';
  e.waitUntil((async () => { (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).forEach((c) => c.postMessage({ push: true })); })());
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || '', icon: '/img/brand/icon-192.png', badge: '/favicon-32.png', tag: d.tag || undefined, renotify: !!d.tag,
    lang: d.lang || 'fa', dir: d.lang === 'en' ? 'ltr' : 'rtl', data: { url: d.url || '/' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin).href;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // pages are not controlled by this worker (narrow scope), so they cannot be navigated: focus the same page or open it
    const same = all.find((c) => c.url === url);
    if (same) { try { await same.focus(); return; } catch {} }
    await self.clients.openWindow(url);
  })());
});
