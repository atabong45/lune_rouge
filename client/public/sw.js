/* Service worker de Lune Rouge : met en cache les fichiers statiques pour que le mode solo marche hors ligne.
   Ne touche jamais au jeu en ligne : /ws, /api et /admin passent toujours par le réseau. */
const CACHE = 'lune-rouge-v2';
const CORE = ['./', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/icon.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE);
    // les fichiers construits portent une empreinte dans leur nom : on les lit dans la page d'accueil
    try {
      const html = await (await fetch('./', { cache: 'no-store' })).text();
      const assets = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => m[1]);
      await cache.addAll(assets);
    } catch (err) { /* hors ligne pendant l'installation : le cache se remplira à l'usage */ }
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (/^\/(api|ws|admin|healthz)(\/|$)/.test(url.pathname)) return;
  // page : réseau d'abord (pour recevoir les mises à jour), cache en secours hors ligne
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try { const res = await fetch(req); if (res.ok) (await caches.open(CACHE)).put('./', res.clone()); return res; }
      catch (err) { return (await caches.match('./')) || new Response('Hors ligne', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } }); }
    })());
    return;
  }
  // fichiers statiques : cache d'abord, puis réseau (et mise en cache)
  e.respondWith((async () => {
    const hit = await caches.match(req); if (hit) return hit;
    try { const res = await fetch(req); if (res.ok && res.type === 'basic') (await caches.open(CACHE)).put(req, res.clone()); return res; }
    catch (err) { return new Response('', { status: 504 }); }
  })());
});
