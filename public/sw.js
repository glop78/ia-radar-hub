/* AI Radar Hub — service worker minimal (cache shell + dernier snapshot).
 * Ne met JAMAIS en cache : /api/*, /rss.xml, /img/*, requêtes non-GET, cross-origin.
 * Chemins relatifs pour fonctionner sous un sous-dossier GitHub Pages.
 */
const VERSION = 'ai-radar-v1';
const SHELL = ['./', './index.html', './favicon.svg', './manifest.webmanifest'];
const DATA = [
  './data/meta.json',
  './data/models.json',
  './data/providers.json',
  './data/news.json',
  './data/alerts.json',
  './data/changelog.json',
  './data/tips.json',
  './data/health.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(SHELL))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function isBypassed(url) {
  if (url.origin !== self.location.origin) return true;
  const p = url.pathname;
  return p.includes('/api/') || p.endsWith('/rss.xml') || p.includes('/img/') || p.includes('/admin');
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (isBypassed(url)) return;

  // Navigation : réseau d'abord, repli cache shell (SPA hash).
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put('./index.html', copy)).catch(() => undefined);
          return res;
        })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./'))),
    );
    return;
  }

  // Snapshots JSON : réseau d'abord (données fraîches), repli cache hors-ligne.
  if (url.pathname.endsWith('.json') && url.pathname.includes('/data/')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => undefined);
          }
          return res;
        })
        .catch(() => caches.match(req)),
    );
    return;
  }

  // Assets hachés et shell : cache d'abord, revalidation en arrière-plan.
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => undefined);
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
