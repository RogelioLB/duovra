// Network only. No CacheStorage, no offline replay of authenticated HTML or API.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
// A service worker without a fetch handler cannot intercept/cache requests.

