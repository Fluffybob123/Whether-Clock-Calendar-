/* Whether service worker. The build fills in the cache version and file list. */
const CACHE_PREFIX = 'whether-shell-';
const CACHE_NAME = 'whether-shell-__CACHE_VERSION__';
const PRECACHE_URLS = __PRECACHE_URLS__;
const SHELL_URL = '/index.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function handleNavigation(request) {
  const cache = await caches.open(CACHE_NAME);
  // Ignore Vary: proxies may add Vary: Origin, which would miss on reload.
  const cachedShell = await cache.match(SHELL_URL, { ignoreVary: true });
  try {
    const response = await fetch(request);
    if (response.ok) {
      const contentType = response.headers.get('content-type') ?? '';
      const fromThisApp = new URL(response.url).origin === self.location.origin;
      // Only an HTML page from this app can replace the saved shell.
      if (fromThisApp && contentType.includes('text/html')) {
        await cache.put(SHELL_URL, response.clone()).catch(() => {});
      }
      return response;
    }
    return cachedShell ?? response;
  } catch {
    return cachedShell ?? Response.error();
  }
}

async function handleAsset(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request, { ignoreSearch: true, ignoreVary: true });
  if (cached) return cached;
  return fetch(request);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
    return;
  }
  event.respondWith(handleAsset(request));
});

// A tap on an alarm or timer notification brings the open app to the front,
// or opens the Clock page when the app is not open.
self.addEventListener('notificationclick', (event) => {
  if (event.notification.data?.whether !== true) return;
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(([appWindow]) => {
      if (!appWindow) return self.clients.openWindow('/clock');
      return appWindow.focus().catch(() => self.clients.openWindow('/clock'));
    }),
  );
});
