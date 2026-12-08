/* Trends Hobby Wiki — offline support.
   Pages, code and the release list: always try the network first (so you always get the latest),
   and fall back to the last saved copy when there's no signal (e.g. at a show).
   Photos: kept once seen, so cars you've looked at still show offline. */
const VERSION = 'th-v1';
const SHELL = ['./', 'index.html', 'css/style.css', 'js/app.js', 'data/releases.json', 'manifest.webmanifest', 'img/icons/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== 'th-img').map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const isImg = req.destination === 'image' || /\/img\//.test(new URL(req.url).pathname);
  if (isImg) {
    // photos: from the cache if we have it, otherwise fetch and keep (only the small and medium ones add up)
    e.respondWith(caches.open('th-img').then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    }));
    return;
  }
  // everything else: network first, saved copy when offline
  e.respondWith(fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || caches.match('index.html'))));
});
