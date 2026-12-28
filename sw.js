// The site root's service worker, for browsers that installed the main game here before it moved to
// rpg/ (which has its own worker, rpg/sw.js). Nothing registers it any more; those browsers update to
// it by themselves. It keeps only the root page (the list of games), which sends an installed game
// on to rpg/, so one installed from the root still starts offline, and drops the copies of the game's files it used to keep.

const CACHE = 'space-game';
const SCOPE = new URL('./', self.location).href;

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.add(new Request(SCOPE, { cache: 'reload' }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    for (const req of await cache.keys()) if (req.url !== SCOPE) await cache.delete(req);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  // The root page only, under any query; every other page and file goes to the network as usual.
  const bare = e.request.url.split(/[?#]/)[0];
  if (e.request.mode !== 'navigate' || (bare !== SCOPE && bare !== `${SCOPE}index.html`)) return;
  e.respondWith(fetch(e.request).catch(async () => (await (await caches.open(CACHE)).match(SCOPE)) || Response.error()));
});
