/* SBDMA Ports & Clearance PWA — Service Worker
 * Strategy: App Shell + NetworkFirst for navigation, CacheFirst for static assets
 * Version: 0.2.0 — update CACHE_NAME on every deploy that changes shell
 * IMPORTANT: Operational data (IndexedDB) is NEVER cached here. Only shell/assets.
 */
const CACHE_NAME = 'sbdma-shell-v0.2.0';
const SHELL_URLS = [
  '/',
  '/offline',
  '/shipments',
  '/settings',
  '/manifest.json',
];

const STATIC_CACHE_PATTERNS = [
  /\/_next\/static\//,
  /\/icons\//,
  /\/fonts\//,
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // Only handle same-origin GET
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  // Exclusions: never cache API-like or backup endpoints, never cache .json data exports as authoritative
  if (url.pathname.startsWith('/api/')) return;

  // Navigation requests: NetworkFirst with offline fallback
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, clone));
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          if (cached) return cached;
          const offline = await caches.match('/offline');
          if (offline) return offline;
          return new Response('Offline — غير متصل', { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        })
    );
    return;
  }

  // Static assets: CacheFirst
  const isStatic = STATIC_CACHE_PATTERNS.some((re) => re.test(url.pathname)) || req.destination === 'style' || req.destination === 'script' || req.destination === 'image' || req.destination === 'font';
  if (isStatic) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, clone));
          }
          return res;
        });
      })
    );
    return;
  }

  // Default: NetworkFirst for other same-origin GET
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, clone));
        }
        return res;
      })
      .catch(() => caches.match(req).then((c) => c || Response.error()))
  );
});

// Allow app to trigger skipWaiting via postMessage
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
