/*
 * HearWell service worker.
 *
 * The previous version cached "/" and "/index.html" on first visit and then
 * served them cache-first forever, under a cache name that never changed.
 * After a deploy, returning visitors got the old page, which asked for build
 * files that no longer exist; the server answered those with HTML and the site
 * loaded without its CSS and JavaScript.
 *
 * Rules now:
 * - Pages (navigations) are network-first. The cache is only a fallback when
 *   the network is unavailable.
 * - Only files that never change under the same name are cache-first: the
 *   hashed build files in /assets/ and the sound recordings.
 * - A new version takes over at once and reloads open tabs a single time, so
 *   a visitor stuck on a broken page recovers without doing anything.
 */
const CACHE_NAME = 'hearwell-v2';
const PRECACHE = [
  '/favicon.png',
  '/sounds/rain.mp3',
  '/sounds/ocean.mp3',
  '/sounds/birds.mp3',
  '/sounds/cicadas.mp3',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(cache => cache.addAll(PRECACHE))
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      const hadOldCache = names.some(n => n !== CACHE_NAME);
      await Promise.all(
        names.filter(n => n !== CACHE_NAME).map(n => caches.delete(n))
      );
      await self.clients.claim();
      // Pages opened under the old worker may be broken: reload them once
      if (hadOldCache) {
        const tabs = await self.clients.matchAll({ type: 'window' });
        tabs.forEach(tab => tab.navigate(tab.url).catch(() => undefined));
      }
    })()
  );
});

const isImmutable = url =>
  url.origin === self.location.origin &&
  (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/sounds/'));

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          const copy = response.clone();
          caches
            .open(CACHE_NAME)
            .then(c => c.put('/index.html', copy))
            .catch(() => undefined);
          return response;
        })
        .catch(() =>
          caches.match('/index.html').then(r => r || Response.error())
        )
    );
    return;
  }

  if (isImmutable(url)) {
    event.respondWith(
      caches.match(request).then(
        cached =>
          cached ||
          fetch(request).then(response => {
            // Only keep real files, never an HTML fallback for a missing asset
            const type = response.headers.get('content-type') || '';
            if (response.ok && !type.includes('text/html')) {
              const copy = response.clone();
              caches
                .open(CACHE_NAME)
                .then(c => c.put(request, copy))
                .catch(() => undefined);
            }
            return response;
          })
      )
    );
  }
  // Everything else goes straight to the network
});
