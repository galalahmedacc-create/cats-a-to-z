/* Cats A to Z service worker — offline shell + cached results/media */
const SHELL = 'cats-shell-v2';
const MEDIA = 'cats-media-v2';
const API_CACHE = 'cats-api-v2';
const SHELL_FILES = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-180.png',
  './icons/favicon-32.png',
  './fonts/fredoka.woff2',
  './fonts/arabic.woff2'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(SHELL).then(c => c.addAll(SHELL_FILES).catch(() => {})).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(k => ![SHELL, MEDIA, API_CACHE].includes(k)).map(k => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= max) return;
  for (const k of keys.slice(0, keys.length - max)) await cache.delete(k);
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // App shell: network first, fall back to cache, then index
  if (url.origin === location.origin) {
    e.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(SHELL);
        cache.put(req, fresh.clone());
        return fresh;
      } catch (err) {
        const cached = await caches.match(req);
        if (cached) return cached;
        if (req.mode === 'navigate') {
          return (await caches.match('./index.html')) || Response.error();
        }
        return Response.error();
      }
    })());
    return;
  }

  // Gemini API is never cached (private, POST, keyed)
  if (url.hostname === 'generativelanguage.googleapis.com') return;

  // Wikimedia API: network first with cache fallback
  if (url.hostname.endsWith('wikimedia.org') && (url.pathname.includes('/api/') || url.pathname.includes('/rest.php/'))) {
    e.respondWith((async () => {
      const cache = await caches.open(API_CACHE);
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.status === 200) {
          cache.put(req, fresh.clone());
          trim(API_CACHE, 60);
        }
        return fresh;
      } catch (err) {
        const cached = await cache.match(req);
        if (cached) return cached;
        throw err;
      }
    })());
    return;
  }

  // Media (thumbnails, videos): cache first
  if (/wikimedia\.org$|wikimedia\.org$/.test(url.hostname) || url.hostname.endsWith('wikimedia.org')) {
    e.respondWith((async () => {
      const cache = await caches.open(MEDIA);
      const hit = await cache.match(req);
      if (hit) return hit;
      try {
        const fresh = await fetch(req);
        if (fresh && (fresh.status === 200 || fresh.type === 'opaque')) {
          cache.put(req, fresh.clone());
          trim(MEDIA, 220);
        }
        return fresh;
      } catch (err) {
        return hit || Response.error();
      }
    })());
  }
});
