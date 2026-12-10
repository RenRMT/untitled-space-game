// Perigee's service worker (registered by perigee/index.html; its scope is /perigee/): keeps a copy
// of every file Perigee loads, so the installed game (perigee/manifest.webmanifest) starts offline.
// - Install: fetches the whole list (FILES, written by `npm run perigee:sw`, tools/app-sw.js) past
//   the browser's cache, so a new version is cached whole.
// - Fetch: network first, so an online player always gets the files as served (never a mix of old
//   and new modules); the copy when the network fails, or is slower than SLOW ms and a copy is kept.
//   What it fetches it keeps. Only Perigee's own files: anything else goes to the network as usual.
// - Activate: drops copies of files no longer on the list, and takes over open pages at once.
// The list changes only when a file is added to or removed from Perigee; editing this file is what
// makes browsers install it again, so the list being in it is what updates the copies.

const CACHE = 'perigee', SLOW = 4000;
// precache:start
const FILES = [
  '../assets/fonts/b612-latin-400-normal.woff2',
  '../assets/fonts/b612-latin-700-normal.woff2',
  '../assets/fonts/b612-mono-latin-400-normal.woff2',
  '../assets/fonts/b612-mono-latin-700-normal.woff2',
  '../assets/fonts/barlow-semi-condensed-latin-400-normal.woff2',
  '../assets/fonts/barlow-semi-condensed-latin-500-normal.woff2',
  '../assets/fonts/barlow-semi-condensed-latin-600-normal.woff2',
  '../assets/fonts/barlow-semi-condensed-latin-700-normal.woff2',
  '../assets/fonts/ibm-plex-mono-latin-400-normal.woff2',
  '../assets/fonts/ibm-plex-mono-latin-500-normal.woff2',
  '../assets/fonts/ibm-plex-mono-latin-600-normal.woff2',
  '../assets/perigee-icon-180.png',
  '../assets/perigee-icon-192.png',
  '../assets/perigee-icon-512.png',
  '../assets/perigee-icon.svg',
  '../src/art/blueprints.js',
  '../src/art/bodies.js',
  '../src/art/culture.js',
  '../src/art/render.js',
  '../src/art/sprite-cache.js',
  '../src/art/util.js',
  '../src/core/display.js',
  '../src/core/feedback.js',
  '../src/core/math.js',
  '../src/core/rng.js',
  '../src/core/save.js',
  '../src/core/sound.js',
  '../src/core/store.js',
  '../src/perigee/career.js',
  '../src/perigee/config.js',
  '../src/perigee/draw.js',
  '../src/perigee/main.js',
  '../src/perigee/menu.js',
  '../src/perigee/perigee.css',
  '../src/perigee/run.js',
  '../src/perigee/world.js',
  '../src/rules/loot.js',
  '../src/ui/glyphs.js',
  '../src/ui/kit-line.css',
  '../src/ui/kit.css',
  '../src/ui/kit.js',
  '../src/ui/ui.js',
  './',
  'manifest.webmanifest',
];
// precache:end
const SCOPE = new URL('./', self.location).href;
const URLS = new Set(FILES.map((f) => new URL(f, SCOPE).href));

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll([...URLS].map((u) => new Request(u, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    for (const req of await cache.keys()) if (!URLS.has(req.url)) await cache.delete(req);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  // The page under any query (?biome=, ?seed=, ...) is the one page, kept as the scope.
  const key = req.mode === 'navigate' && req.url.startsWith(SCOPE) ? SCOPE : req.url.split('#')[0];
  if (!URLS.has(key)) return;
  e.respondWith(networkFirst(req, key));
});

async function networkFirst(req, key) {
  const cache = await caches.open(CACHE);
  const kept = await cache.match(key);
  const net = fetch(req).then((res) => {
    if (res.ok && !res.redirected) { // a redirect can't answer a page load
      const copy = res.clone();
      cache.put(key, copy).catch(() => {}); // storage full: still served
    }
    return res;
  });
  if (!kept) return net;
  const slow = new Promise((resolve) => setTimeout(() => resolve(kept), SLOW));
  return Promise.race([net.catch(() => kept), slow]);
}
