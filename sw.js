/* Trends Hobby Wiki — offline support.
   Pages, code and the release list: always try the network first (so you always get the latest),
   and fall back to the last saved copy when there's no signal (e.g. at a show).
   Photos: kept once seen, so cars you've looked at still show offline. */
const VERSION = 'th-v2', IMAGES = 'th-img2';
const SHELL = ['./', 'index.html', 'css/style.css', 'js/app.js', 'data/releases.json', 'manifest.webmanifest', 'img/icons/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== IMAGES).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const isImg = req.destination === 'image' || /\/img\//.test(new URL(req.url).pathname);
  if (isImg) {
    // photos: show the saved copy at once and refresh it in the background, so a replaced photo appears on the next visit
    e.respondWith(caches.open(IMAGES).then(async c => {
      const hit = await c.match(req);
      const fresh = fetch(req.url, { cache: 'no-cache' }).then(res => { if (res.ok) c.put(req, res.clone()); return res; });
      if (!hit) return fresh;
      e.waitUntil(fresh.catch(() => {}));
      return hit;
    }));
    return;
  }
  // everything else: network first, saved copy when offline
  e.respondWith(fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || caches.match('index.html'))));
});
