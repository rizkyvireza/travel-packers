// Keeps the app working without signal and shows reminders.
// Change VERSION whenever any file in this folder changes, or phones keep the old copy.
const VERSION = 'tp-3';
const FILES = ['/', '/app.css', '/app.js', '/data.js', '/icons.js', '/urbanist.ttf', '/manifest.webmanifest', '/icon-180.png', '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith(caches.open(VERSION).then(async (c) => (await c.match(e.request.mode === 'navigate' ? '/' : url.pathname)) || fetch(e.request)));
});
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(d.title || 'Travel Packers', { body: d.body || 'Time to check your packing list.', icon: '/icon-192.png', tag: d.tag, renotify: !!d.tag, data: { url: d.url || '/' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(async (ws) => {
    if (!ws[0]) return self.clients.openWindow(url);
    ws[0].postMessage({ go: new URL(url).hash });
    return ws[0].focus();
  }));
});
