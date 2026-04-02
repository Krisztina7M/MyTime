// ═══════════════════════════════════════════════════════════════
// Zeittracker – Service Worker
// Strategie: Cache-First für App-Shell, Network-First für externe
// ═══════════════════════════════════════════════════════════════

const CACHE_NAME = 'zeittracker-v1';
const CACHE_VERSION = 1;

// Dateien die beim Installieren gecacht werden (App Shell)
const APP_SHELL = [
  './zeittracker.html',
  './manifest.json',
  // SheetJS (xlsx) – wird beim ersten Load gecacht
  'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
  // Google Fonts
  'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@300;400;500;600;700&family=IBM+Plex+Sans:wght@300;400;500;600&display=swap'
];

// ── Install: App Shell cachen ─────────────────────────────────
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        // Haupt-Dateien zwingend cachen
        return cache.addAll(['./zeittracker.html', './manifest.json'])
          .then(() => {
            // Externe Ressourcen optional cachen (kein Fehler wenn offline)
            return Promise.allSettled(
              ['https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
               'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@300;400;500;600;700&family=IBM+Plex+Sans:wght@300;400;500;600&display=swap'
              ].map(url => cache.add(url).catch(() => {}))
            );
          });
      })
      .then(() => self.skipWaiting())
  );
});

// ── Activate: Alte Caches löschen ────────────────────────────
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
          .map(key => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

// ── Fetch: Cache-First für lokale Dateien ────────────────────
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);

  // Suchmaschinen-Crawler & externe Tracker blockieren
  const blockedHosts = [
    'googletagmanager.com',
    'google-analytics.com',
    'analytics.google.com',
    'doubleclick.net',
    'googlesyndication.com',
    'facebook.com',
    'connect.facebook.net',
    'hotjar.com',
    'clarity.ms',
    'bing.com',
    'yahoo.com',
    'baidu.com',
    'yandex.com'
  ];
  if (blockedHosts.some(h => url.hostname.includes(h))) {
    event.respondWith(new Response('', { status: 204 }));
    return;
  }

  // Nur GET-Requests abfangen
  if (event.request.method !== 'GET') return;

  // Cache-First für App-eigene Dateien und bekannte CDN-Assets
  const isLocal = url.origin === self.location.origin;
  const isCDN   = url.hostname.includes('cdnjs.cloudflare.com') ||
                  url.hostname.includes('fonts.googleapis.com') ||
                  url.hostname.includes('fonts.gstatic.com');

  if (isLocal || isCDN) {
    event.respondWith(
      caches.match(event.request).then(cached => {
        if (cached) return cached;
        // Nicht im Cache → Netzwerk und dann cachen
        return fetch(event.request).then(response => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
          }
          return response;
        }).catch(() => {
          // Offline-Fallback für HTML
          if (event.request.destination === 'document') {
            return caches.match('./zeittracker.html');
          }
        });
      })
    );
    return;
  }

  // Alle anderen Requests: einfach durchlassen (Network-only)
  // Keine Logs, keine Tracking-Anfragen werden gespeichert
});

// ── Message: Manuelles Cache-Update ──────────────────────────
self.addEventListener('message', event => {
  if (event.data === 'skipWaiting') {
    self.skipWaiting();
  }
  if (event.data === 'clearCache') {
    caches.delete(CACHE_NAME).then(() => {
      event.ports[0]?.postMessage('Cache geleert');
    });
  }
});
