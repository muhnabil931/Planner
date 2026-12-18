// Service worker Planner: aplikasi tetap bisa dibuka saat offline.
// Strategi: jaringan dulu, cadangan dari cache. Permintaan ke Firebase/Google langsung ke jaringan.
const CACHE = 'planner-shell-v13';
const SHELL = ['./', './index.html', './planner-features.js', './ai-analisis.js', './rutinitas.js', './fokus.js', './cadangan.js', './tambah-cepat.js', './tambahan.js', './kebiasaan.js', './firebase-sync.js', './kalender-sync.js', './firebase-config.js', './manifest.json', './icon.svg', './icons/icon-192.png', './icons/logo.png', './icons/icon-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => Promise.allSettled(SHELL.map(url => cache.add(new Request(url, { cache: 'reload' })))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith('planner-shell-') && key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(req)
      .then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(cache => cache.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error())))
  );
});
