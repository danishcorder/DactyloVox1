// DactyloVox service worker: offline app shell. Bump CACHE_VERSION on shell changes.
const CACHE_VERSION = 'dactylovox-v8';
const SHELL = [
  '/', '/index.html', '/privacy.html', '/pricing.html', '/institutions.html', '/manifest.webmanifest',
  '/style.css', '/rooms.css', '/voice.css',
  '/boot.js', '/app.js', '/room-ui.js', '/voice-ui.js',
  '/core.mjs', '/institution.mjs', '/institutions.js', '/hints.mjs', '/icons.mjs', '/roomclient.mjs', '/strings.mjs', '/voice.mjs',
  '/seed.json', '/img/icon.svg', '/img/logo.svg', '/img/hero.svg', '/img/icon-192.png', '/img/icon-512.png', '/img/icon-maskable-512.png', '/img/apple-touch-icon.png',
  '/install.js', '/appready.mjs', '/appready-ui.js', '/offline.html',
  '/vendor/qrcode-generator-1.4.4.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_VERSION)
    .then((c) => Promise.allSettled(SHELL.map((u) => c.add(u))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // never cache API/room/AI traffic

  if (e.request.mode === 'navigate') {
    // network-first so deploys land quickly; cached shell when offline
    e.respondWith(fetch(e.request)
      .then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE_VERSION).then((c) => c.put(url.pathname, copy)); } return r; })
      // each page is cached under its own path, so visiting /pricing.html never replaces the app at /
      .catch(() => caches.match(url.pathname).then((r) => r || caches.match('/offline.html'))));
    return;
  }
  // cache-first for static shell assets, refreshing in the background
  e.respondWith(caches.match(e.request).then((hit) => {
    const net = fetch(e.request).then((r) => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE_VERSION).then((c) => c.put(e.request, copy)); }
      return r;
    }).catch(() => hit);
    return hit || net;
  }));
});
