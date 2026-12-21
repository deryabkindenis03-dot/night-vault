const CACHE_NAME = 'night-vault-pwa-v2';
const CORE_ASSETS = [
  './',
  './index.html',
  './vk_mini_app.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];
const OPTIONAL_AUDIO = [
  './calm_night.mp3',
  './grounding_voice.mp3'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.allSettled(
      CORE_ASSETS.map(async (url) => {
        try {
          const resp = await fetch(url, { cache: 'no-cache' });
          if (resp && resp.status === 200) await cache.put(url, resp);
        } catch (e) {}
      })
    );
    await Promise.allSettled(
      OPTIONAL_AUDIO.map(async (url) => {
        try {
          const resp = await fetch(url);
          if (resp && resp.status === 200) await cache.put(url, resp);
        } catch (e) {}
      })
    );
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept Range requests for audio streaming directly into cache.put (206 throws)
  if (req.headers.has('range')) {
    event.respondWith((async () => {
      try {
        return await fetch(req);
      } catch (e) {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(url.pathname);
        return cached || new Response('', { status: 404 });
      }
    })());
    return;
  }

  // Audio & icons: Cache-First with network fallback
  if (url.pathname.endsWith('.mp3') || url.pathname.endsWith('.png')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(req);
      if (cached) return cached;
      try {
        const resp = await fetch(req);
        if (resp && resp.status === 200) cache.put(req, resp.clone());
        return resp;
      } catch (e) {
        return new Response('', { status: 404, statusText: 'Offline' });
      }
    })());
    return;
  }

  // HTML & manifest: Network-First so GitHub updates arrive quickly, with seamless offline fallback
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const resp = await fetch(req);
      if (resp && resp.status === 200) cache.put(req, resp.clone());
      return resp;
    } catch (e) {
      const cached = await cache.match(req);
      if (cached) return cached;
      const fallback = await cache.match('./index.html');
      return fallback || new Response('Офлайн-режим: откройте приложение один раз при подключении к сети.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  })());
});
