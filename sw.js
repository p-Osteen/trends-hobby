const VERSION = 'th-v3', IMAGES = 'th-img2';
const SHELL = ['./', 'css/style.css', 'js/app.js', 'data/releases.json', 'manifest.webmanifest', 'img/th_logo.jxl', 'img/icons/icon-192.png'];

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

    e.respondWith(caches.open(IMAGES).then(async c => {
      const hit = await c.match(req);
      const fresh = fetch(req.url, { cache: 'no-cache' }).then(res => { if (res.ok) c.put(req, res.clone()); return res; });
      if (!hit) return fresh;
      e.waitUntil(fresh.catch(() => {}));
      return hit;
    }));
    return;
  }

  e.respondWith(fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || caches.match('index.html'))));
});
