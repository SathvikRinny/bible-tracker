/* Offline support: the app shell is cached on install; Google Fonts are
 * cached the first time they load. Bump VERSION when you change any file. */
const VERSION = 'lamp-v11';
const SHELL = [
  './', 'index.html', 'css/styles.css', 'js/data.js', 'js/schedule.js', 'js/verses.js', 'js/sync.js', 'js/app.js',
  'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== 'lamp-fonts').map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Fonts: cache first, fill on first use.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open('lamp-fonts').then((c) =>
      c.match(req).then((hit) => hit || fetch(req).then((res) => { c.put(req, res.clone()); return res; }))
    ));
    return;
  }
  if (url.origin !== location.origin) return;

  // App files: network first so updates show up at once; the cache is the
  // offline fallback.
  e.respondWith(caches.open(VERSION).then((c) =>
    fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res.ok) c.put(req, res.clone());
      return res;
    }).catch(() => c.match(req, { ignoreSearch: true }))
  ));
});

// Tapping the reading reminder opens (or focuses) the app.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ('focus' in c) return c.focus(); }
    return self.clients.openWindow('./#today');
  }));
});
