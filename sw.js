// Offline-Cache, network-first: online kommt immer die neueste Version (HTTP-Cache wird umgangen),
// offline oder bei schlechtem Netz (> 3 s) die Version aus dem Cache.
const CACHE = 'gym-v4';
const ASSETS = ['./', './index.html', './app.js', './db.js', './style.css', './manifest.webmanifest',
  './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const cached = () => cache.match(req, { ignoreSearch: true });
    const network = fetch(req.url, { cache: 'no-cache' }).then((res) => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    });
    const timeout = new Promise((resolve) => setTimeout(resolve, 3000));
    try {
      const res = await Promise.race([network, timeout.then(cached)]);
      if (res) return res;
      return await network; // nichts im Cache: auf das Netz warten
    } catch {
      return (await cached()) || Response.error();
    }
  }));
});
