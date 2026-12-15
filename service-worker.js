const CACHE_NAME = 'carbo-app-v32';
const STATIC_ASSETS = ['./', './index.html', './style.css?v=32', './script.js?v=32', './entry.js?v=32', './lib/installation.js?v=32', './lib/analysis.js?v=32', './lib/local-data.js?v=32', './lib/credits.js?v=32', './manifest.json', './icon-192.png', './icon-512.png',
  './handleiding/index.html', './handleiding/gids.css', './handleiding/gids.js', './handleiding/icoon.png',
  './handleiding/scherm1.png', './handleiding/scherm2.png', './handleiding/scherm3.png'];
const GUIDE = new URL('./handleiding/index.html', self.registration.scope);
const GUIDE_DIR = new URL('./handleiding/', self.registration.scope);
const FALLBACK_PAGE = new URL('./index.html', self.registration.scope).href;
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(STATIC_ASSETS)));
});
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('carbo-app-') && key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.includes('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      try {
        const response = await fetch(request, { signal: controller.signal });
        if (!response.ok) throw new Error('Navigation failed');
        // Keep the installed offline page paired with its own scripts until activation.
        return response;
      } catch {
        const cache = await caches.open(CACHE_NAME);
        const guide = url.pathname === GUIDE.pathname || url.pathname === GUIDE_DIR.pathname;
        return await cache.match(guide ? GUIDE.href : FALLBACK_PAGE) || new Response('Open de app opnieuw zodra u internet heeft.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      } finally { clearTimeout(timer); }
    })());
    return;
  }
  // Immutable assets are versioned together. Never cache API responses, photos or audio.
  event.respondWith(caches.open(CACHE_NAME).then(async cache => await cache.match(request) || fetch(request)));
});
