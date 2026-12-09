/* Cache the visited app shell. Account API responses must bypass the cache. */
const CACHE = 'moaon-shell-v1';
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const response = await fetch('/', { cache: 'reload' });
    if (!response.ok) throw new Error('App shell unavailable');
    const html = await response.clone().text();
    await cache.put('/', response);
    const assets = [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"?]+(?:\?[^\"]*)?)"/g)].map((match) => match[1]);
    await Promise.all([...new Set([...assets, '/yuri-app-mark.svg', '/yuri-briefing.webp', '/manifest.webmanifest'])].map(async (url) => {
      try { const result = await fetch(url); if (result.ok) await cache.put(url, result); } catch {}
    }));
  })());
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('moaon-shell-') && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/ffmpeg/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(async (response) => {
      if (response.ok && url.pathname === '/') (await caches.open(CACHE)).put('/', response.clone());
      return response;
    }).catch(async () => (await caches.match(request)) || (url.pathname === '/' && await caches.match('/')) || Response.error()));
  } else if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/yuri-')) {
    event.respondWith(caches.match(request).then((cached) => cached || fetch(request).then(async (response) => {
      if (response.ok) (await caches.open(CACHE)).put(request, response.clone());
      return response;
    })));
  }
});
