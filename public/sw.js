// KS Tech Leads service worker: makes the dashboard installable.
// It does not cache pages, so you always see live data.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => {})
